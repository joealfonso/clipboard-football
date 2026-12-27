// Engineer's tests for the worker's side of Sim ahead (docs/specs/m3-sim-through-and-speed.md, milestone
// B): in a stretch the coach answers every request. The headless report of B5 is
// scripts/game/stretch-report.ts.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { answerSession, checkPath, replaySession, startSession, type GameSetup, type Session as EngineSession } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { autoOwns } from "../src/engine/autoOwner";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FromWorker } from "../src/engine/protocol";
import { SAVE_SCHEMA_VERSION, Session, autoDefenseAnswer, coachAnswer, matchupOf } from "../src/engine/session";
import type { DecisionAnswer, DecisionRequest, Team } from "../src/engine/types";
import { prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000 });

const GAMES = 200;
interface Asked {
  readonly session: EngineSession;
  readonly answer: DecisionAnswer;
}
interface Game {
  readonly setup: GameSetup;
  readonly team: Team;
  readonly end: EngineSession;
  /** The requests the later tests look at: all of the first 3 games', and every rare kind of the rest. */
  readonly kept: readonly Asked[];
  readonly refused: readonly string[];
}
const RARE = new Set(["overtimeToss", "runoff", "challenge", "penalty"]);
/** "challenge his": the request's kind, a continue's subject, and whose snap it is. */
const kindOf = (r: DecisionRequest): string => `${r.kind === "continue" ? r.about.what : r.kind} ${r.state?.possession === r.team ? "his" : "theirs"}`;
const seen = new Map<string, number>();
const games: Game[] = [];

/** One game from the opening toss's end to Final, every request answered as a stretch's. */
function sim(seed: number): Game {
  const { kit } = prepared();
  const setup = matchupOf(prepared(), 2026, seed, seed % 4 === 0 ? "postseason" : "regularSeason");
  const team: Team = seed % 2 === 0 ? "home" : "away";
  let s = startSession(setup, kit, team);
  const kept: Asked[] = [];
  const refused: string[] = [];
  const take = (answer: DecisionAnswer): void => {
    const r = answerSession(s, setup, kit, answer);
    if (!r.ok) throw new Error(`seed ${seed}: ${r.error.message}`);
    s = r.session;
  };
  take(scriptedAnswer(s.request as DecisionRequest));
  while (s.request !== null) {
    const req = s.request;
    const answer = coachAnswer(s, setup, kit, req.seq, true);
    const bad = checkPath(req, answer.path);
    if (bad !== null) refused.push(`${kindOf(req)}: ${bad.message}`);
    seen.set(kindOf(req), (seen.get(kindOf(req)) ?? 0) + 1);
    if (seed <= 3 || RARE.has(req.kind)) kept.push({ session: s, answer });
    take(answer);
  }
  return { setup, team, end: s, kept, refused };
}

beforeAll(() => {
  for (let seed = 1; seed <= GAMES; seed++) games.push(sim(seed));
}, 300_000);

describe("B1, B2: whole games", () => {
  it("every path is legal, every game ends, and every kind of request came up", () => {
    expect(games.flatMap((g) => g.refused)).toEqual([]);
    expect(games.every((g) => g.end.run?.state.phase === "final")).toBe(true);
    for (const kind of ["offenseCall his", "try his", "kickoff his", "runoff his", "challenge his", "penalty his", "defenseCall theirs", "challenge theirs", "penalty theirs", "theyKickOff theirs", "theyLineUp theirs", "underReview his", "reviewResult his"])
      expect(seen.get(kind) ?? 0, kind).toBeGreaterThan(0);
    // The toss belongs to nobody yet: its possession is whichever side the last play left it with.
    expect((seen.get("overtimeToss his") ?? 0) + (seen.get("overtimeToss theirs") ?? 0)).toBeGreaterThan(0);
  });

  it("each game's log replays to identical events", () => {
    for (const g of games) expect(replaySession(g.setup, prepared().kit, g.team, g.end.inputs).run?.events).toEqual(g.end.run?.events);
  });
});

describe("B3, B4: one answer function, and what it reads", () => {
  it("a request Auto owns gets Auto's answer in a stretch; Auto refuses every other", () => {
    const { kit } = prepared();
    let [owned, his] = [0, 0];
    for (const g of games)
      for (const { session, answer } of g.kept) {
        const req = session.request as DecisionRequest;
        if (autoOwns(req)) {
          owned++;
          expect(autoDefenseAnswer(session, g.setup, kit, req.seq)).toEqual(answer);
        } else {
          his++;
          expect(() => autoDefenseAnswer(session, g.setup, kit, req.seq)).toThrow(RangeError);
        }
      }
    expect(owned).toBeGreaterThan(100);
    expect(his).toBeGreaterThan(100);
  });

  it("asking twice gives the same answer and leaves the session, its Rng included, as it was", () => {
    const { kit } = prepared();
    for (const g of games.slice(0, 3))
      for (const { session, answer } of g.kept) {
        const before = structuredClone(session);
        expect(coachAnswer(session, g.setup, kit, answer.seq, true)).toEqual(answer);
        expect(structuredClone(session)).toEqual(before);
      }
  });

  it("a challenge's answer is the same whichever way the verdict goes, his snaps included", () => {
    const { kit } = prepared();
    const sides = new Set<string>();
    for (const g of games)
      for (const { session, answer } of g.kept) {
        const req = session.request as DecisionRequest;
        if (req.kind !== "challenge") continue;
        sides.add(kindOf(req));
        const detail = req.play.detail as Record<string, unknown>;
        for (const verdict of ["stands", "reversed"]) {
          const play = { ...req.play, detail: { ...detail, closeCall: { ...(detail["closeCall"] as object), verdict } } };
          expect(coachAnswer({ run: session.run, pending: session.pending, request: { ...req, play } as DecisionRequest }, g.setup, kit, req.seq, true)).toEqual(answer);
        }
      }
    expect([...sides].sort()).toEqual(["challenge his", "challenge theirs"]);
  });

  it("the opening toss and its result aren't the coach's, even in a stretch", () => {
    const { kit } = prepared();
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 8; seed++) {
      const setup = matchupOf(prepared(), 2026, seed);
      const s = startSession(setup, kit, "home");
      kinds.add((s.request as DecisionRequest).kind);
      expect(() => coachAnswer(s, setup, kit, 1, true)).toThrow(RangeError);
    }
    expect(kinds.size).toBe(2);
  });
});

it("B6: after Hurry up or Run the clock, the coach's first offensive answer sets Normal, before anything else", () => {
  const { kit } = prepared();
  const g = games[0] as Game;
  const asked = g.kept.find((k) => k.session.request?.kind === "offenseCall") as Asked;
  for (const tempo of ["hurryUp", "runClock"]) {
    const seq = asked.answer.seq;
    const hurried = answerSession(asked.session, g.setup, kit, { seq, path: ["clock", tempo] });
    if (!hurried.ok) throw new Error(hurried.error.message);
    expect(hurried.session.request).toMatchObject({ kind: "offenseCall", tempo });
    const a = coachAnswer(hurried.session, g.setup, kit, seq + 1, true);
    expect(a.path).toEqual(["clock", "normal"]);
    const next = answerSession(hurried.session, g.setup, kit, a);
    if (!next.ok) throw new Error(next.error.message);
    expect(next.session.request).toMatchObject({ kind: "offenseCall", tempo: "normal" });
    expect(coachAnswer(next.session, g.setup, kit, seq + 2, true).path).not.toContain("normal");
  }
});

describe("the messages", () => {
  it("the boundary takes `stretch` as a boolean or not at all", () => {
    for (const stretch of [true, false, undefined]) {
      expect(isToWorker({ t: "autoAnswer", seq: 3, stretch })).toBe(true);
      expect(isToWorker({ t: "franchise", req: { op: "autoAnswerUserGame", seq: 3, stretch } })).toBe(true);
    }
    for (const stretch of [1, "true", null]) {
      expect(isToWorker({ t: "autoAnswer", seq: 3, stretch })).toBe(false);
      expect(isToWorker({ t: "franchise", req: { op: "autoAnswerUserGame", seq: 3, stretch } })).toBe(false);
    }
  });

  it("quick play: a stretch's answers go in the ordinary log and save (B7: no new field, the same version); the same request without `stretch` is refused", () => {
    const g = games[1] as Game;
    const out: FromWorker[] = [];
    const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
    s.handle({ t: "newGame", leagueSeed: 2026, seed: 2, human: g.team });
    const step = (): Extract<FromWorker, { t: "step" }> => {
      const m = out.filter((x) => x.t !== "winProbability").at(-1);
      if (m?.t !== "step") throw new Error(JSON.stringify(m)?.slice(0, 200));
      return m;
    };
    const saveKeys = Object.keys(step().save as object).sort();
    s.handle({ t: "answer", answer: scriptedAnswer(step().request as DecisionRequest) });
    let refusals = 0;
    for (let req = step().request; req !== null; req = step().request) {
      if (!autoOwns(req) && refusals < 3) {
        refusals++;
        s.handle({ t: "autoAnswer", seq: req.seq });
        expect(out.pop()).toMatchObject({ t: "answerError", code: "autoFailed" });
      }
      s.handle({ t: "autoAnswer", seq: req.seq, stretch: true });
    }
    expect(refusals).toBe(3);
    expect((step().save as { log: unknown }).log).toEqual(g.end.inputs);
    expect(Object.keys(step().save as object).sort()).toEqual(saveKeys);
    expect((step().save as { schemaVersion: number }).schemaVersion).toBe(SAVE_SCHEMA_VERSION);
    // 7 is the base's, from before Sim ahead was merged with it; a stretch adds none.
    expect(SAVE_SCHEMA_VERSION).toBe(7);
  });

  it("franchise: the same message plays the user's game to Final, and a reload partway gives the same rest", () => {
    const data = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
    const open = (): { fs: FranchiseSession; last: () => FranchiseReply; game: () => Extract<FranchiseReply, { op: "userGame" }> } => {
      const out: FromWorker[] = [];
      const last = (): FranchiseReply => (out.filter((m) => m.t === "franchise").at(-1) as Extract<FromWorker, { t: "franchise" }>).res;
      return { fs: new FranchiseSession(data, (m) => out.push(structuredClone(m))), last, game: () => {
        const r = last();
        if (r.op !== "userGame") throw new Error(JSON.stringify(r).slice(0, 200));
        return r;
      } };
    };
    const a = open();
    a.fs.handle({ op: "teams", seed: 7 });
    const teams = a.last();
    if (teams.op !== "teams") throw new Error(teams.op);
    a.fs.handle({ op: "create", seed: 7, userTeam: teams.teams[0]?.id as string, draftSlot: 1, standouts: true, closeCalls: true });
    a.fs.handle({ op: "setAutoDraft", on: true });
    a.fs.handle({ op: "runDraft", through: "end" });
    a.fs.handle({ op: "startUserGame" });
    a.fs.handle({ op: "answerUserGame", answer: scriptedAnswer(a.game().request as DecisionRequest) });
    const finish = (x: ReturnType<typeof open>, stopAt = Infinity): void => {
      for (let i = 0; i < stopAt && x.game().request !== null; i++) x.fs.handle({ op: "autoAnswerUserGame", seq: (x.game().request as DecisionRequest).seq, stretch: true });
    };
    finish(a, 60);
    const saved = structuredClone(a.fs.current);
    finish(a);
    expect(a.game().state?.phase).toBe("final");
    const b = open();
    b.fs.handle({ op: "load", save: saved });
    b.fs.handle({ op: "startUserGame" });
    finish(b);
    expect(b.game().state).toEqual(a.game().state);
  });
});
