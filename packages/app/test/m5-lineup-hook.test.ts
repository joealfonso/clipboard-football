// E7 (docs/specs/m5-rosters-systems.md): every session call of a franchise game takes the lineup hook,
// so the men who play and the injuries are the same however the game is reached: started, answered by
// him or by Auto, taken back from Auto, peeked at from the hub, resumed after a reload or restarted
// from kickoff. Quick play, and a franchise from before M5, pass none. The three session functions are
// watched, so one call without its hook fails here.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FranchiseState, InjuryNotice, PoolPlayer, Position } from "@clipboard-football/shared";
import { beginUserGame, currentUserGame, gameInjuryNotices, overall } from "@clipboard-football/sim";
import type { GameRun } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";
import { Session } from "../src/engine/session";
import { prepared as quick, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

/** Every session call since the last reset: which function, and its last argument when it is a hook. */
const calls = vi.hoisted(() => [] as { fn: string; hook: unknown }[]);
vi.mock("@clipboard-football/sim", async (original) => {
  const real = await original<Record<string, unknown>>();
  const watched = (fn: string, at: number) => (...args: unknown[]): unknown => {
    calls.push({ fn, hook: args[at] });
    return (real[fn] as (...a: unknown[]) => unknown)(...args);
  };
  return { ...real, startSession: watched("startSession", 3), answerSession: watched("answerSession", 4), replaySession: watched("replaySession", 4) };
});
beforeEach(() => void calls.splice(0));

const FNS = ["startSession", "answerSession", "replaySession"] as const;
const data = loadFranchise();
const franchise = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

type Reply<O extends FranchiseReply["op"]> = Extract<FranchiseReply, { op: O }>;

class Page {
  private readonly out: FromWorker[] = [];
  readonly session = new FranchiseSession(franchise, (m) => this.out.push(structuredClone(m)));
  want<O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Reply<O> {
    this.session.handle(structuredClone(req));
    const m = this.out.pop();
    if (m?.t !== "franchise" || m.res.op !== op) throw new Error(`${req.op}: ${JSON.stringify(m).slice(0, 300)}`);
    return m.res as Reply<O>;
  }
  get state(): FranchiseState {
    return this.session.current as FranchiseState;
  }
}

let season: FranchiseState;
/** Seed 31's league, drafted, with week 1 ahead. */
beforeAll(() => {
  const p = new Page();
  p.want({ op: "create", seed: 31, userTeam: "T00", draftSlot: "random", standouts: true, closeCalls: true }, "opened");
  p.want({ op: "setAutoDraft", on: true }, "draft");
  p.want({ op: "runDraft" }, "draft");
  season = structuredClone(p.state);
});

function open(save: FranchiseState = season): Page {
  const p = new Page();
  p.want({ op: "load", save: structuredClone(save) }, "opened");
  return p;
}

/** Plays on from a step, `auto` letting Auto answer what it may, until `stop` or the end of the game. */
function play(p: Page, from: Reply<"userGame">, o: { readonly auto?: boolean; readonly stop?: (r: Reply<"userGame">, n: number) => boolean } = {}): { last: Reply<"userGame">; steps: Reply<"userGame">[] } {
  let last = from;
  const steps = [from];
  for (let n = 1; last.request !== null && o.stop?.(last, n) !== true; n++) {
    const req = last.request;
    last = p.want(o.auto === true && req.kind === "defenseCall" ? { op: "autoAnswerUserGame", seq: req.seq } : { op: "answerUserGame", answer: scriptedAnswer(req) }, "userGame");
    steps.push(last);
  }
  return { last, steps };
}

/** Which functions were called since the last check, after asserting that every one had its hook (or, `none`, that none had). */
function hooked(none = false): Set<string> {
  const seen = calls.splice(0);
  expect(seen.length).toBeGreaterThan(0);
  for (const c of seen) expect(typeof c.hook, c.fn).toBe(none ? "undefined" : "function");
  return new Set(seen.map((c) => c.fn));
}

describe("E7: the lineup hook reaches every session call", () => {
  it("a new franchise has depth, rotation and injuries on", () => {
    expect(season.settings.roster).toEqual({ depth: true, rotation: true, injuries: true });
  });

  it("start, his answers, Auto's answers, a take over, the hub's peek, a reload and a restart", () => {
    const p = open();
    const kickoff = p.want({ op: "startUserGame" }, "userGame");
    expect(hooked()).toEqual(new Set(["startSession"]));
    // Before the first answer the peek opens the game from kickoff.
    p.want({ op: "peekUserGame" }, "userGamePeek");
    expect(hooked()).toEqual(new Set(["startSession"]));
    // Auto has the defense for a while, then he takes it back.
    const auto = play(p, kickoff, { auto: true, stop: (r, n) => n > 40 && r.request?.kind === "defenseCall" });
    expect(hooked()).toEqual(new Set(["answerSession"]));
    p.want({ op: "answerUserGame", answer: scriptedAnswer(auto.last.request as NonNullable<typeof auto.last.request>) }, "userGame");
    expect(hooked()).toEqual(new Set(["answerSession"]));
    p.want({ op: "peekUserGame" }, "userGamePeek");
    expect(hooked()).toEqual(new Set(["replaySession"]));
    // A reload mid-game.
    const again = open(p.state);
    expect(again.want({ op: "startUserGame" }, "userGame").resumed).toBe(true);
    expect(hooked()).toEqual(new Set(["replaySession"]));
    // A log this build can't replay: tried, then the game starts from kickoff.
    const held = p.state.userGameInProgress as NonNullable<FranchiseState["userGameInProgress"]>;
    const damaged = open({ ...p.state, userGameInProgress: { ...held, log: held.log.map((a) => ({ seq: a.seq, path: ["nonsense"] })) } });
    calls.splice(0);
    expect(damaged.want({ op: "startUserGame" }, "userGame").restarted).toBe(true);
    expect(hooked()).toEqual(new Set(["replaySession", "startSession"]));
  });

  it("the franchise worker calls each session function in one place, and no other app file calls them but quick play's", () => {
    const src = join(import.meta.dirname, "../src");
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).map((f) => f.replaceAll("\\", "/")).filter((f) => /\.tsx?$/.test(f));
    expect(files).toEqual(expect.arrayContaining(["main.ts", "engine/worker.ts", "ui/app.ts"]));
    const text = new Map(files.map((f) => [f, readFileSync(join(src, f), "utf8")]));
    for (const fn of FNS) {
      // Every file that names it, so a call under another name is caught at its import.
      const named = files.filter((f) => new RegExp(`\\b${fn}\\b`).test(text.get(f) as string)).sort();
      expect(named, fn).toEqual(["engine/deadBall.ts", "engine/franchise.ts", "engine/session.ts"]);
      // deadBall.ts wraps the sim's (one timeout a dead ball) with every argument passed on, the hook included; the other two call its.
      const importers = files.filter((f) => new RegExp(`import \\{[^}]*\\b${fn}\\b[^}]*\\} from "@clipboard-football/sim"`).test(text.get(f) as string));
      expect(importers, fn).toEqual(["engine/deadBall.ts"]);
      expect(text.get("engine/deadBall.ts"), fn).toMatch(new RegExp(`\\bsim${fn.replace("Session", "").replace(/^./, (c) => c.toUpperCase())}\\(\\.\\.\\.a\\)`));
      for (const f of named) if (f !== "engine/deadBall.ts") expect((text.get(f) as string).match(new RegExp(`\\b${fn}\\(`, "g")), `${fn} in ${f}`).toHaveLength(1);
    }
  });

  it("quick play passes no hook, and neither does a franchise from before M5", () => {
    let last: FromWorker | undefined;
    const s = new Session(quick(), (m) => void (m.t === "step" && (last = m)));
    s.handle({ t: "newGame", leagueSeed: 2026, seed: 4, human: "home" });
    for (let i = 0; i < 12; i++) if (last?.t === "step" && last.request !== null) s.handle({ t: "answer", answer: scriptedAnswer(last.request) });
    if (last?.t === "step") s.handle({ t: "resume", save: last.save });
    expect(hooked(true)).toEqual(new Set(FNS));

    const old = structuredClone(season) as FranchiseState & { settings: { roster?: unknown }; stamina?: unknown };
    delete old.settings.roster;
    delete old.stamina;
    const p = open(old);
    const step = play(p, p.want({ op: "startUserGame" }, "userGame"), { stop: (_r, n) => n > 12 });
    expect(step.steps.every((r) => r.injuries === undefined)).toBe(true);
    p.want({ op: "peekUserGame" }, "userGamePeek");
    expect(hooked(true)).toEqual(new Set(FNS));
  });

  it("a game reloaded after every few answers shows the same lineups and injuries and ends the same", () => {
    const straight = open();
    const whole = play(straight, straight.want({ op: "startUserGame" }, "userGame")).steps;
    let p = open();
    let step = p.want({ op: "startUserGame" }, "userGame");
    const told = [...(step.injuries ?? [])];
    for (let i = 1; i < whole.length; i++) {
      const req = step.request as NonNullable<typeof step.request>;
      step = p.want({ op: "answerUserGame", answer: scriptedAnswer(req) }, "userGame");
      told.push(...(step.injuries ?? []));
      expect(step.request).toEqual((whole[i] as Reply<"userGame">).request);
      if (i % 9 !== 0 || step.request === null) continue;
      p = open(p.state);
      const resumed = p.want({ op: "startUserGame" }, "userGame");
      expect(resumed.request).toEqual(step.request);
      // A resumed step brings every notice of the game so far.
      expect(resumed.injuries).toEqual(told);
      step = resumed;
    }
    expect(told).toEqual(whole.flatMap((r) => r.injuries ?? []));
    expect(step.result?.digest).toBe(whole.at(-1)?.result?.digest);
    expect(p.state.injuries).toEqual(straight.state.injuries);
  });

  it("the injuries come from the setup the game is played with, after the week's training, never the one before it", () => {
    // Two receivers a training apart: the drill he gets on starting the game puts the second man first.
    const before = structuredClone(season) as FranchiseState & { players: PoolPlayer[] };
    const order = (s: FranchiseState): string[] => open(s).want({ op: "teamSummary", teamId: "T00" }, "teamSummary").summary.positions.WR.players.map((p) => p.id);
    const [x, y] = order(before).slice(0, 2).sort() as [string, string];
    // Ties go to the lower id, so x needs only to draw level.
    const model = before.players.find((p) => p.id === y) as PoolPlayer;
    const rate = (p: PoolPlayer): number => overall(p, data.overallWeights);
    const made = { ...structuredClone(model), id: x, skills: { ...model.skills, hands: 85, routeRunning: 70 } };
    const rival = { ...structuredClone(model), skills: { ...model.skills, hands: 85, routeRunning: 70 } };
    const trained = (p: PoolPlayer): PoolPlayer => ({ ...p, skills: { ...p.skills, hands: (p.skills["hands"] as number) + 1 } });
    for (const p of [made, rival]) (p.ratings as unknown as Record<string, number>)["speed"] = 70;
    for (let r = 70; r > 40 && rate(made) === rate(rival); r--) (made.skills as Record<string, number>)["routeRunning"] = r;
    expect([rate(made) < rate(rival), rate(trained(made)) >= rate(rival)]).toEqual([true, true]);
    before.players = before.players.map((p) => (p.id === x ? { ...made, name: p.name } : p.id === y ? { ...rival, name: p.name } : p));

    const setUp = open(before);
    setUp.want({ op: "setProject", playerId: x }, "training");
    const chosen = structuredClone(setUp.state);
    const place = (ids: readonly string[]): number[] => [ids.indexOf(x), ids.indexOf(y)];
    expect(place(order(chosen))[0]).toBeGreaterThan(place(order(chosen))[1] as number);

    let told = 0;
    for (let p = open(chosen), week = 1; week <= 6 && told === 0; week++) {
      const first = p.want({ op: "startUserGame" }, "userGame");
      const held = structuredClone(p.state);
      if (week === 1) {
        expect(held.training?.log.some((e) => e.playerId === x && e.rating === "hands")).toBe(true);
        expect(place(order({ ...held, userGameInProgress: null }))[0]).toBeLessThan(place(order({ ...held, userGameInProgress: null }))[1] as number);
      }
      const got: InjuryNotice[] = [...(first.injuries ?? [])];
      let run: GameRun | null = null;
      for (let step = first; step.request !== null; ) {
        run = (p.session as unknown as { game: { session: { run: GameRun | null } } }).game.session.run;
        step = p.want({ op: "answerUserGame", answer: scriptedAnswer(step.request) }, "userGame");
        if (step.request !== null) got.push(...(step.injuries ?? []));
      }
      // The run as it stood at the last call, against the sim's own answer for the game as it was begun.
      const cur = currentUserGame(held, data);
      if (!cur.ok || cur.value === null || run === null) throw new Error("no game");
      const want = gameInjuryNotices(held, data, cur.value.setup, cur.value.kit, run);
      expect(want.ok && want.value).toEqual(got);
      const side = cur.value.side;
      const pool = (position: Position): string[] => (cur.value as NonNullable<typeof cur.value>).setup[side].pool.players.filter((m) => m.position === position).map((m) => m.id);
      if (week === 1) {
        const [a, b] = place(pool("WR"));
        expect(a).toBeLessThan(b as number);
        // The same begun from the state before training: beginUserGame trains first, so it is the same game.
        const again = beginUserGame(chosen, data, held.userGameInProgress?.build as NonNullable<typeof held.userGameInProgress>["build"]);
        expect(again.ok && again.value.game.setup).toEqual(cur.value.setup);
      }
      told = got.length;
      p.want({ op: "simWeek", includeUser: true }, "sim");
    }
    expect(told).toBeGreaterThan(0);
  });
});
