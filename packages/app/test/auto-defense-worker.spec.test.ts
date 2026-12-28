// Defense on Auto, the worker's side (docs/specs/m2-auto-defense.md): who owns a request (AD2), legal
// paths over 50 games, a timeout only when asked before the run-off (AD3), the same answer after a reload and a log that replays
// (AD4), the session's Rng untouched (AD5), the verdict never read (AD6), the save's schema (AD7) and
// the summary's drive against the box score (AD10). The expected answers are worked out here from the
// spec's "How it answers" (its own SHA-256, Node's), not read back from the build.

import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { Rng, applyPlay, boxScore, checkPath, coachView, stateValue, toSituation, type GameSetup, type RngState, type Session as EngineSession } from "@clipboard-football/sim";
import type { PlayResult } from "@clipboard-football/shared";
import { autoOwns } from "../src/engine/autoOwner";
import { isToWorker } from "../src/engine/messages";
import type { FromWorker } from "../src/engine/protocol";
import { SAVE_SCHEMA_VERSION, Session, autoDefenseAnswer, type SaveData } from "../src/engine/session";
import type { ContinueAbout, DecisionAnswer, DecisionRequest, GameState, RequestState, Team } from "../src/engine/types";
import { askedBeforeRunoff, game, isStep, other, playsOf, specOwns, type Step, type Walked } from "./auto-defense-support";
import { prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000 });

const GAMES = 50;
const games: Walked[] = [];
beforeAll(() => {
  for (let i = 1; i <= GAMES; i++) games.push(game(i));
}, 300_000);

interface Held {
  readonly setup: GameSetup;
  readonly session: EngineSession;
}
/** A worker Session resumed at a save, with the engine's session it holds. */
function resumed(save: SaveData): { s: Session; out: FromWorker[]; held: () => Held } {
  const out: FromWorker[] = [];
  const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
  s.handle({ t: "resume", save });
  return { s, out, held: () => (s as unknown as { game: Held }).game };
}
const lastStep = (out: readonly FromWorker[]): Step => out.filter(isStep).at(-1) as Step;

/** Every request of the walked games that Auto answered, with the save it was asked at and the answer logged. */
function* autoRequests(gs: readonly Walked[]): Generator<{ g: Walked; i: number; req: DecisionRequest; save: SaveData; answer: DecisionAnswer }> {
  for (const g of gs)
    for (let i = 1; i < g.steps.length; i++) {
      if (g.auto[i] !== true) continue;
      const asked = g.steps[i - 1] as Step;
      yield { g, i, req: asked.request as DecisionRequest, save: asked.save as SaveData, answer: ((g.steps[i] as Step).save as SaveData).log.at(-1) as DecisionAnswer };
    }
}

/** The spec's random stream for a request. */
function specStream(seed: number, seq: number): Rng {
  const d = createHash("sha256").update(`auto-defense:${seed}:${seq}`).digest();
  return Rng.fromState([d.readUInt32BE(0), d.readUInt32BE(4), d.readUInt32BE(8), d.readUInt32BE(12)] as unknown as RngState);
}

/** The spec's answer to a request, as the final option it picks. */
function specPick(h: Held, req: DecisionRequest): string {
  const { kit } = prepared();
  const rules = kit.data.engine.rules;
  const coach = h.setup[req.team].coach;
  const state = { ...(h.session.run as { state: GameState }).state, ...(req.state as RequestState) };
  if (req.kind === "defenseCall") {
    // docs/specs/m2-defensive-timeouts.md, Auto defense: the timeout first, then the call, from one stream.
    const rng = specStream(h.setup.seed, req.seq);
    if (askedBeforeRunoff(req) && coach.timeout(coachView(state, rules, h.session.run?.lastSnap ?? null), "defense", rng)) return "timeout";
    return coach.defenseCall(toSituation(state, rules), rng);
  }
  if (req.kind === "continue") return "continue";
  if (req.kind === "penalty") {
    const options = req.outcomes.map((o) => ({ option: o.option.startsWith("accept:") ? { kind: "accept" as const, foul: Number(o.option.slice(7)) } : { kind: o.option as "decline" | "offset" }, after: o.after }));
    const p = coach.penalty(options as Parameters<typeof coach.penalty>[0], req.team);
    return p.kind === "accept" ? `accept:${p.foul}` : p.kind;
  }
  if (req.kind !== "challenge") throw new Error(`the table has no answer to ${req.kind}`);
  const alternative = ((req.play.detail as Record<string, unknown>)["closeCall"] as { alternative: PlayResult }).alternative;
  const worth = (p: PlayResult): number => stateValue(applyPlay(state, rules, p), req.team, kit.data.tables, kit.data.config.dimensions);
  const reversalRate = (kit.data.engine.closeCalls.kinds[req.closeCall.kind]?.reversalPer10000 ?? Number.NaN) / 10000;
  const flag = coach.challenge?.({ kind: req.closeCall.kind, question: req.closeCall.question, reversalRate, valueSwing: worth(alternative) - worth(req.play), timeoutsLeft: req.timeoutsLeft, challengesLeft: req.challengesLeft });
  return flag === true ? "throwFlag" : "letStand";
}

describe("AD2: who owns each request", () => {
  const state = (phase: RequestState["phase"], possession: Team): RequestState => ({ period: 1, clock: 600, clockRunning: false, phase, possession, spot: 40, down: 2, distance: 6, goalToGo: false, score: { home: 0, away: 0 }, timeouts: { home: 3, away: 3 }, safetyKick: false });
  const abouts: Partial<ContinueAbout>[] = [
    { what: "tossResult" }, { what: "theyKickOff" }, { what: "theyLineUp", call: "punt" }, { what: "underReview" }, { what: "reviewResult" },
  ];
  const kinds = ["toss", "overtimeToss", "kickoff", "try", "offenseCall", "defenseCall", "penalty", "runoff", "challenge"].map((kind) => ({ kind }) as object).concat(abouts.map((about) => ({ kind: "continue", about })));

  it("every kind and about.what, for each side, possession and phase", () => {
    let autos = 0;
    for (const k of kinds)
      for (const team of ["home", "away"] as const) {
        expect(autoOwns({ ...k, team, seq: 1, state: null, events: [], screens: [] } as unknown as DecisionRequest)).toBe(false);
        for (const possession of ["home", "away"] as const)
          for (const phase of ["kickoff", "scrimmage", "try", "overtimeToss", "final"] as const) {
            const want = possession !== team && (phase === "scrimmage" || phase === "try");
            expect(autoOwns({ ...k, team, seq: 1, state: state(phase, possession), events: [], screens: [] } as unknown as DecisionRequest), `${JSON.stringify(k)} ${team} ${possession} ${phase}`).toBe(want);
            if (want) autos++;
          }
      }
    expect(autos).toBe(kinds.length * 4);
  });

  it("in real games: tosses, their results, his offense, kicks, tries, run-offs and their kickoffs are his; the table's kinds are Auto's", () => {
    const his = new Set<string>();
    const autos = new Set<string>();
    for (const g of games)
      for (const s of g.steps) {
        const r = s.request;
        if (r === null) continue;
        const name = r.kind === "continue" ? r.about.what : r.kind;
        (autoOwns(r) ? autos : his).add(name);
        if (["toss", "overtimeToss", "tossResult", "offenseCall", "kickoff", "try", "runoff", "theyKickOff"].includes(name)) expect(autoOwns(r), name).toBe(false);
        if (["defenseCall", "theyLineUp"].includes(name)) expect(autoOwns(r), name).toBe(true);
      }
    expect([...autos].sort()).toEqual(["challenge", "defenseCall", "penalty", "reviewResult", "theyLineUp", "underReview"]);
    for (const k of ["toss", "tossResult", "offenseCall", "kickoff", "try", "theyKickOff", "penalty"]) expect(his.has(k), k).toBe(true);
  });

  it("the worker refuses Auto on a request that is his, and the game doesn't move", () => {
    const g = games[0] as Walked;
    const mine = g.steps.findIndex((s) => s.request?.kind === "offenseCall");
    const r = resumed((g.steps[mine] as Step).save as SaveData);
    const before = structuredClone(r.held().session);
    r.s.handle({ t: "autoAnswer", seq: (g.steps[mine] as Step).request?.seq as number });
    expect(r.out.at(-1)?.t).toBe("answerError");
    expect(structuredClone(r.held().session)).toEqual(before);
  });
});

describe(`AD3: over ${GAMES} seeded games on Auto`, () => {
  it("every Auto path is legal, and a timeout only answers a defense call asked before the run-off; defenses, tries, line-ups, penalties, reviews and challenges all came up", () => {
    const seen = new Map<string, number>();
    for (const { req, answer, g } of autoRequests(games)) {
      expect(answer.seq).toBe(req.seq);
      expect(checkPath(req, answer.path), `seed ${g.seed} seq ${req.seq} ${answer.path.join(">")}`).toBeNull();
      if (answer.path.includes("timeout")) expect(askedBeforeRunoff(req), `seed ${g.seed} seq ${req.seq}`).toBe(true);
      const k = req.kind === "continue" ? req.about.what : req.kind === "defenseCall" && req.onTry ? "try defense" : req.kind;
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    for (const k of ["defenseCall", "try defense", "theyLineUp", "penalty", "underReview", "reviewResult", "challenge"]) expect(seen.get(k) ?? 0, k).toBeGreaterThan(0);
  });

  it("each answer is the average coach's, from the spec's state and stream (challenges over every game, penalties over 20, the rest over 4)", () => {
    const flags = new Set<string>();
    let calls = 0;
    for (const x of autoRequests(games)) {
      if ((x.req.kind === "defenseCall" || x.req.kind === "continue") && x.g.seed > 4) continue;
      if (x.req.kind === "penalty" && x.g.seed > 20) continue;
      const pick = specPick(resumed(x.save).held(), x.req);
      expect(x.answer.path.at(-1), `seed ${x.g.seed} seq ${x.req.seq} ${x.req.kind}`).toBe(pick);
      if (x.req.kind === "challenge") flags.add(pick);
      if (x.req.kind === "defenseCall") calls++;
    }
    expect(calls).toBeGreaterThan(100);
    expect(flags.size).toBeGreaterThan(0);
  });
});

describe("AD4: a reload gives the same answer and the log replays", () => {
  it("a session resumed at each Auto request of a game answers it the same way", () => {
    for (const { req, save, answer } of autoRequests([games[2] as Walked])) {
      const r = resumed(save);
      expect(lastStep(r.out).request).toEqual(req);
      r.s.handle({ t: "autoAnswer", seq: req.seq });
      expect((lastStep(r.out).save as SaveData).log.at(-1)).toEqual(answer);
    }
  });

  it("the saved log, answered by hand, gives identical requests and events; so does a resume of the finished game", () => {
    for (const g of games.slice(0, 8)) {
      const log = ((g.steps.at(-1) as Step).save as SaveData).log;
      const out: FromWorker[] = [];
      const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
      s.handle({ t: "newGame", leagueSeed: 2026, seed: g.seed, human: g.human });
      for (const a of log) s.handle({ t: "answer", answer: a });
      const steps = out.filter(isStep);
      expect(steps.map((x) => x.request)).toEqual(g.steps.map((x) => x.request));
      expect(steps.flatMap((x) => x.events)).toEqual(g.events);
      expect(lastStep(resumed((g.steps.at(-1) as Step).save as SaveData).out).events).toEqual(g.events);
    }
  });
});

describe("AD5: choosing never moves the session's Rng", () => {
  it("choosing leaves the engine's session as it was, and taking the answer leaves it as the same path sent by hand does", () => {
    const { kit } = prepared();
    let n = 0;
    let k = 0;
    for (const { req, save } of autoRequests(games.slice(3, 5))) {
      // Every penalty, and one in three of the rest: each one replays its game twice.
      if (k++ % 3 !== 0 && req.kind !== "penalty") continue;
      const a = resumed(save);
      const before = structuredClone(a.held().session);
      const answer = autoDefenseAnswer(a.held().session, a.held().setup, kit, req.seq);
      // Asked twice, the same: nothing it draws from is carried over.
      expect(autoDefenseAnswer(a.held().session, a.held().setup, kit, req.seq)).toEqual(answer);
      expect(structuredClone(a.held().session)).toEqual(before);
      a.s.handle({ t: "autoAnswer", seq: req.seq });
      const b = resumed(save);
      b.s.handle({ t: "answer", answer });
      expect(a.held().session.rng).toEqual(b.held().session.rng);
      expect(structuredClone(a.held().session)).toEqual(structuredClone(b.held().session));
      n++;
    }
    expect(n).toBeGreaterThan(25);
  });
});

describe("AD6: the challenge answer never depends on the verdict", () => {
  it("the same with the verdict either way, and with one that throws when read", () => {
    const { kit } = prepared();
    let n = 0;
    for (const { req, save, answer } of autoRequests(games)) {
      if (req.kind !== "challenge") continue;
      n++;
      const { session, setup } = resumed(save).held();
      const detail = req.play.detail as Record<string, unknown>;
      const withVerdict = (verdict: PropertyDescriptor): EngineSession => {
        const closeCall = Object.defineProperty({ ...(detail["closeCall"] as object) }, "verdict", { enumerable: false, ...verdict });
        return { ...session, request: { ...req, play: { ...req.play, detail: { ...detail, closeCall } } } as DecisionRequest };
      };
      const cases: PropertyDescriptor[] = [
        { value: "stands" }, { value: "reversed" },
        { get: () => { throw new Error("the verdict was read"); } },
      ];
      for (const c of cases) expect(autoDefenseAnswer(withVerdict(c), setup, kit, req.seq).path).toEqual(answer.path);
    }
    expect(n).toBeGreaterThan(0);
  });
});

describe("AD7: saves from before still load", () => {
  // The hashes themselves are checked against the commit before the build, not pinned here.
  // Auto itself moved neither. Coach styles did later: version 7 and `coachStyles` (m3-recommendations.md H5).
  it("SAVE_SCHEMA_VERSION is 7, and a save carries no field of Auto's", () => {
    expect(SAVE_SCHEMA_VERSION).toBe(7);
    const save = (games[0]?.steps.at(-1) as Step).save as SaveData;
    expect(Object.keys(save).sort()).toEqual(["closeCalls", "coachStyles", "codeHash", "dataHash", "gameType", "human", "leagueSeed", "log", "schemaVersion", "seed", "standouts"]);
  });
});

describe("AD10, the worker's half: endedDrive is the other team's box score drive that step closed", () => {
  it("over 50 games: each of their drives once, on the step that holds its last play or the half's end; null on every other step", () => {
    const rules = prepared().data.engine.rules;
    for (const g of games) {
      const final = (g.steps.at(-1) as Step).state;
      const want = boxScore({ events: g.events, final } as unknown as Parameters<typeof boxScore>[0], rules).drives.filter((d) => d.team === other(g.human));
      const got = g.steps.flatMap((s) => (s.endedDrive == null ? [] : [{ d: s.endedDrive, s }]));
      expect(got.map((x) => x.d), `seed ${g.seed}`).toEqual(want);
      for (const s of g.steps) expect(s.endedDrive, "sent on every step, null when nothing closed").not.toBeUndefined();
      for (const { d, s } of got) {
        const last = playsOf(s.events).at(-1);
        if (d.result === "touchdown") expect(last?.after.score[d.team] ?? 0).toBeGreaterThan(last?.before.score[d.team] ?? 0);
        if (d.result === "punt") expect(s.events.some((e) => e.t === "play" && e.play.kind === "punt")).toBe(true);
      }
    }
  });
});

describe("the messages", () => {
  it("autoAnswer and autoAnswerUserGame carry a request's seq", () => {
    expect(isToWorker({ t: "autoAnswer", seq: 12 })).toBe(true);
    expect(isToWorker({ t: "franchise", req: { op: "autoAnswerUserGame", seq: 12 } })).toBe(true);
    for (const seq of [undefined, null, "12", 1.5, Number.NaN]) {
      expect(isToWorker({ t: "autoAnswer", seq })).toBe(false);
      expect(isToWorker({ t: "franchise", req: { op: "autoAnswerUserGame", seq } })).toBe(false);
    }
  });

  it("a hand-answered game never gets an answer from Auto: each request waits for its own", () => {
    const g = games[1] as Walked;
    const k = g.steps.findIndex((s) => s.request !== null && specOwns(s.request));
    const r = resumed((g.steps[k] as Step).save as SaveData);
    const req = lastStep(r.out).request as DecisionRequest;
    r.s.handle({ t: "answer", answer: scriptedAnswer(req, 1) });
    expect(lastStep(r.out).request?.seq).toBe(req.seq + 1);
  });
});
