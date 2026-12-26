// Spec tests for your guy in his games (docs/specs/m5-your-guy-design.md, Screens 4 "In your games",
// YG4 and YG5): whole franchise games played through the App and a real
// FranchiseSession. Who a play credits is read from the sim's own box score of that one play and the
// engine's participants, never from the build's text.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, PlayerLine, TrainingCandidate, TrainingProjectView, TrainingView } from "@clipboard-football/shared";
import { playerBoxScore } from "../../sim/src/loop/player-box";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest, PlayEvent } from "../src/engine/types";
import { placeNumbers, type MarkPx } from "../src/ui/marks";
import { appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
});

const last = (name: string): string => name.split(" ").slice(1).join(" ");
const nothing = (): unknown => new Proxy({}, { get: (_t, p) => (p === "then" ? undefined : () => (p === "play" ? Promise.resolve() : p === "marks" ? [] : p === "shown" ? null : undefined)) });

type Game = { franchise?: string; request: DecisionRequest | null; events: { t: string }[]; matchup: { home: { pool: { players: { id: string; name: string; position: string }[] } }; away: { pool: { players: { id: string; name: string; position: string }[] } } } } & Record<string, unknown>;

class Rig {
  readonly quick = simGame(1, "away");
  readonly hh = appHarness({ matchup: this.quick.matchup, human: this.quick.human, settings: {} });
  readonly fs = new FranchiseSession(prepared, (m: FromWorker) => this.hh.call("onWorker", structuredClone(m)));
  private readonly held: { id?: number; req: FranchiseRequest }[] = [];
  readonly spoken: string[] = [];

  constructor() {
    const send = (m: ToWorker): void => {
      if (m.t === "franchise") this.held.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req });
    };
    Object.assign(this.hh.app, {
      game: null, stack: [{ id: "title" }], client: { send }, storage: false, hasSave: false, checking: false, pressed: null, queue: Promise.resolve(),
      render: () => undefined, renderStatus: () => undefined, renderTopBar: () => undefined, renderRail: () => undefined, applyMode: () => undefined, wait: () => Promise.resolve(), persist: () => undefined,
      say: (t: string) => void this.spoken.push(t),
      intro: null, flights: nothing(), animator: nothing(), screenTrail: { open: () => undefined, close: () => 0 }, reducedQuery: { matches: true },
    });
  }
  async settle(): Promise<void> {
    do {
      for (let q = this.held.shift(); q !== undefined; q = this.held.shift()) this.fs.handle(structuredClone(q.req), q.id);
      await (this.hh.app as unknown as { queue: Promise<void> }).queue;
    } while (this.held.length > 0);
  }
  async key(k: string): Promise<void> {
    this.hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    await this.settle();
  }
  async load(save: FranchiseState): Promise<void> {
    this.fs.handle({ op: "load", save: structuredClone(save) });
    this.hh.call("storeFranchise", structuredClone(save));
    this.hh.call("openHub");
    await this.settle();
  }
  get state(): FranchiseState {
    return this.fs.current as FranchiseState;
  }
  get season(): { training: TrainingView } {
    return (this.hh.app["fr"] as unknown as { season: { training: TrainingView } }).season;
  }
  get game(): Game {
    return this.hh.app["game"] as unknown as Game;
  }
  get plays(): PlayEvent[] {
    return this.game.events.filter((e) => e.t === "play") as unknown as PlayEvent[];
  }
  /** The hub's Play this game, then Kick off. */
  async start(): Promise<void> {
    await this.key("1");
    await this.key("1");
    expect(this.game?.franchise).toBeDefined();
  }
  async play(until: () => boolean = () => false, salt = 5): Promise<void> {
    for (let i = 0; i < 900 && this.game.request !== null && !until(); i++) {
      this.hh.call("sendAnswer", this.game, scriptedAnswer(this.game.request, salt));
      await this.settle();
    }
  }
  /** The short result as Last play has it, with this training view (null: nobody picked). */
  short(ev: PlayEvent, project: TrainingProjectView | null = this.season.training.project): string | null {
    const now = this.season.training;
    this.season.training = { ...now, project };
    try {
      return this.hh.call<string | null>("shortOf", this.game, ev);
    } finally {
      this.season.training = now;
    }
  }
}

/** A drafted league, week 1 open. */
function league(seed: number): FranchiseState {
  const fs = new FranchiseSession(prepared, () => undefined);
  fs.handle({ op: "create", seed, userTeam: "T00", draftSlot: "random", standouts: true, closeCalls: false });
  fs.handle({ op: "setAutoDraft", on: true });
  fs.handle({ op: "runDraft" });
  return structuredClone(fs.current as FranchiseState);
}

function ask(save: FranchiseState, ...reqs: FranchiseRequest[]): { state: FranchiseState; last: FranchiseReply } {
  const out: FranchiseReply[] = [];
  const fs = new FranchiseSession(prepared, (m) => void (m.t === "franchise" && out.push(m.res)));
  fs.handle({ op: "load", save: structuredClone(save) });
  expect(out.at(-1)?.op).toBe("opened");
  for (const r of reqs) fs.handle(r);
  return { state: structuredClone(fs.current as FranchiseState), last: out.at(-1) as FranchiseReply };
}

const partsOf = (ev: PlayEvent): Record<string, unknown> => (ev.play.detail as { participants?: Record<string, unknown> }).participants ?? {};
/** Each player's box score line from this play alone: who the engine credits, by the sim's own count. */
const linesOf = (ev: PlayEvent): Readonly<Record<string, PlayerLine>> => playerBoxScore({ events: [ev] } as never, data.game.engine.rules).players;
const words = (t: string): string[] => t.split(/[^A-Za-z'-]+/);

describe("YG4 and YG5: whole games, every pickable player on the field as the project", () => {
  it("his name follows the result on every play that credits him, says what he did, and is on no other; no other name ever is", async () => {
    let checked = 0;
    const said = new Set<string>();
    const missed: string[] = [];
    const SAYS = ["catch", "run", "pass", "sack", "tackle", "interception", "kick"];
    for (const seed of [1, 2, 3, 4]) {
      if (SAYS.every((w) => said.has(w))) break;
      const r = new Rig();
      await r.load(league(seed));
      const own = r.season.training.candidates.filter((c): c is TrainingCandidate => c.star !== null);
      const base = ask(r.state, { op: "setProject", playerId: (own[0] as TrainingCandidate).playerId }).state;
      await r.load(base);
      const any = r.season.training.project as TrainingProjectView;
      await r.start();
      await r.play();
      expect(r.game.request).toBeNull();
      expect(r.plays.length).toBeGreaterThan(120);
      const both = [...r.game.matchup.home.pool.players, ...r.game.matchup.away.pool.players];
      const everyone = both.map((p) => last(p.name));
      // Both teams' players take the project's place in turn, so one game shows every kind of credit.
      const candidates = both.filter((p) => !["OL", "LB", "P"].includes(p.position)).map((p) => ({ playerId: p.id, name: p.name }));
      for (const ev of r.plays) {
        const plain = r.short(ev, null);
        const lines = linesOf(ev);
        const ids = new Set(Object.values(partsOf(ev)).filter((x) => typeof x === "string"));
        for (const n of everyone) if (plain !== null) expect(words(plain), plain).not.toContain(n);
        for (const c of candidates) {
          const text = r.short(ev, { ...any, ...c });
          const line = lines[c.playerId];
          if (line !== undefined) {
            checked++;
            if (text === null || !text.includes(last(c.name))) missed.push(`${ev.play.kind} ${JSON.stringify(partsOf(ev))} ${c.playerId}: ${text}`);
          }
          if (text === plain) continue;
          // Named: the result first, then "Okafor catch."; and only when the engine has him in the play.
          expect(ids.has(c.playerId), `${text} ${JSON.stringify(partsOf(ev))}`).toBe(true);
          const m = new RegExp(`^${last(c.name).replace(/[.*+?^$()|[\]\\]/g, "\\$&")} ([a-z ]+)\\.$`).exec((text as string).slice((plain ?? "").length).trim());
          expect(text?.startsWith(plain as string)).toBe(true);
          expect(m, text ?? "").not.toBeNull();
          const did = (m as RegExpExecArray)[1] as string;
          said.add(did);
          for (const n of everyone) if (n !== last(c.name)) expect(words(text as string)).not.toContain(n);
          if (line === undefined) continue;
          if (did === "catch") expect(line.receiving?.catches).toBe(1);
          if (did === "sack") expect(line.defense?.sacks).toBeGreaterThan(0);
          if (did === "interception") expect(line.defense?.interceptions).toBe(1);
          if (did === "tackle") expect(line.defense?.tackles).toBeGreaterThan(0);
          if (did === "run") expect(line.rushing?.attempts).toBe(1);
          if (did === "pass") expect(line.passing?.attempts).toBe(1);
        }
      }
    }
    expect(checked).toBeGreaterThan(150);
    expect(missed).toEqual([]);
    for (const w of SAYS) expect([...said], w).toContain(w);
  });

  it("the field names him alone, in franchise only; with nobody picked, and in quick play, nobody", async () => {
    const names = (r: Rig): unknown => r.hh.call<{ names?: unknown }>("frameOpts").names;
    const save = league(1);
    const r = new Rig();
    await r.load(save);
    await r.start();
    expect(names(r)).toBeUndefined();

    const q = new Rig();
    await q.load(save);
    const c = q.season.training.candidates.find((x) => x.star !== null && x.starter) as TrainingCandidate;
    await q.load(ask(save, { op: "setProject", playerId: c.playerId }).state);
    await q.start();
    expect(names(q)).toEqual({ [c.playerId]: last(c.name).toUpperCase() });
    // Quick play in the same session, the franchise's project still loaded.
    const g = { ...q.game };
    delete g.franchise;
    Object.assign(q.hh.app, { game: g });
    expect(names(q)).toBeUndefined();
    const plays = q.quick.plays;
    for (const ev of plays) for (const p of Object.values(partsOf(ev))) if (typeof p === "string") Object.assign(q.season.training, { project: { ...(q.season.training.project as TrainingProjectView), playerId: p } });
    for (const ev of plays) expect(q.hh.call<string | null>("shortOf", g, ev)?.includes(last(c.name)) ?? false).toBe(false);
  });

  it("his label: his name when it covers nobody, his number when it would, nothing while labels are off", () => {
    const R = 14;
    const px = 12;
    const w = 58;
    /** The label's box reaches into the player's circle. */
    const covers = (b: { x: number; y: number; w: number; h: number }, m: MarkPx, r: number): boolean => Math.hypot(Math.max(0, Math.abs(m.x - b.x) - b.w / 2), Math.max(0, Math.abs(m.y - b.y) - b.h / 2)) < r;
    let named = 0;
    let numbered = 0;
    let x = 7;
    const rnd = (n: number): number => (x = (x * 48271) % 2147483647) % n;
    for (let i = 0; i < 400; i++) {
      const marks: MarkPx[] = Array.from({ length: 11 }, (_, k): MarkPx => ({ id: `p${k}`, side: k % 2 === 0 ? "O" : "X", x: 60 + rnd(260), y: 60 + rnd(200), ringed: false, named: false, number: 20 + k, show: k !== 0 || i % 5 !== 0, ...(k === 0 ? { name: { text: "OKAFOR", w } } : {}) }));
      const boxes = placeNumbers(marks, R, px);
      const his = boxes.find((b) => b.id === "p0");
      for (const b of boxes) if (b.id !== "p0") expect(b.number).toBe(String(20 + Number(b.id.slice(1))));
      if (i % 5 === 0) {
        expect(his).toBeUndefined();
        continue;
      }
      if (his === undefined) continue;
      expect(["OKAFOR", "20"]).toContain(his.number);
      if (his.number === "20") numbered++;
      else {
        named++;
        for (const m of marks) if (m.id !== "p0") expect(covers(his, m, R / 2), `name over ${m.id} in ${i}`).toBe(false);
      }
    }
    expect(named).toBeGreaterThan(50);
    expect(numbered).toBeGreaterThan(10);
  });
});

describe("after his own game", () => {
  it("week results have his training and game lines after a played game too", async () => {
    const save = league(1);
    const r = new Rig();
    await r.load(save);
    const c = r.season.training.candidates.find((x) => x.starter && ["WR", "RB"].includes(x.position) && x.star !== null) as TrainingCandidate;
    await r.load(ask(save, { op: "setProject", playerId: c.playerId }).state);
    await r.start();
    await r.play();
    const top = (): string => (r.hh.app["stack"] as unknown as { id: string }[]).at(-1)?.id ?? "";
    for (let i = 0; i < 6 && top() !== "weekResults"; i++) {
      const on = r.hh.call<{ rows: readonly { key: string; label: string }[] }>("screenModel").rows.find((x) => x.label.startsWith("Continue"));
      expect(on, `no Continue on ${top()}`).toBeDefined();
      await r.key(on?.key === "Space" ? " " : (on?.key as string));
    }
    expect(top()).toBe("weekResults");
    const text = r.hh.call<{ textContent: string }>("menuFrame").textContent;
    expect(text).toMatch(new RegExp(`${last(c.name)} trained [a-z ]+: \\d+, now \\d+\\.`));
    const line = Object.values(r.state.training?.lines[0]?.players ?? {}).find((l) => l.id === c.playerId);
    expect(text.includes(`${last(c.name)}: `)).toBe(line !== undefined);
  });
});
