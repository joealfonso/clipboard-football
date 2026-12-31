// Independent tests of H5 (docs/specs/m3-recommendations.md) and CR8, PR6 and X2
// (docs/specs/m3-m4-reconciliation.md), through the real worker module: which games have coach styles,
// what happens to saves from before, and when the advice may speak of the other team.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, Recommendation, Situation, StaffData } from "@clipboard-football/shared";
import { Rng, averageCoachFor, staffFor, type CoachPolicies } from "@clipboard-football/sim";
import { loadData } from "../src/engine/data";
import { Session, prepare, type SaveData } from "../src/engine/session";
import type { FromWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { loadStaffData } from "../../../scripts/recommend/data";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";
import { openFranchise, repoFetch, savedFranchise, startWorker, type Held } from "./worker-harness";
import { prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

type Step = Extract<FromWorker, { t: "step" }>;
let w: Awaited<ReturnType<typeof startWorker>>;
let staffData: StaffData;
beforeAll(async () => {
  w = await startWorker();
  staffData = loadStaffData();
});

const LEAGUE = 2026;
const stepOf = (sent: readonly FromWorker[]): Step => {
  const s = sent.find((m) => m.t === "step");
  if (s === undefined) throw new Error(JSON.stringify(sent).slice(0, 300));
  return s as Step;
};
const start = (seed: number): Step => stepOf(w.send({ t: "newGame", leagueSeed: LEAGUE, seed, human: "home" }));
const answer = (s: Step, salt: number): Step => stepOf(w.send({ t: "answer", answer: scriptedAnswer(s.request as DecisionRequest, salt) }));
function after(seed: number, answers: number): Step {
  let s = start(seed);
  for (let i = 0; i < answers; i++) s = answer(s, seed);
  return s;
}

const PASSES = new Set(["shortPass", "intermediatePass", "deepPass", "screenPass", "playAction"]);
const BLITZES = new Set(["nickelCover1Blitz", "dimeCover0Blitz"]);
const view: Situation = { phase: "scrimmage", down: 1, yardsToGo: 10, yardLine100: 60, quarter: 2, secondsLeftInHalf: 900, secondsLeftInGame: 2700, scoreDiff: 0, offenseTimeouts: 3, defenseTimeouts: 3, clockRunning: 1, otBothPossessed: 0 };
/** How often a coach passes and blitzes on one ordinary first down, over a grid of draws. */
function habits(c: CoachPolicies): { pass: number; blitz: number } {
  const N = 1000;
  let [pass, blitz] = [0, 0];
  for (let i = 0; i < N; i++) {
    const at = (): Rng => {
      let n = 0;
      const rng = Rng.fromSeed(1);
      rng.nextFloat = () => (n++ === 0 ? (i + 0.5) / N : 0.5);
      return rng;
    };
    if (PASSES.has(c.offenseCall(view, at()).call)) pass++;
    if (BLITZES.has(c.defenseCall(view, at()))) blitz++;
  }
  return { pass: pass / N, blitz: blitz / N };
}
const average = (): { pass: number; blitz: number } => habits(averageCoachFor(prepared().data));

/** Each side of the game calls as its own two coordinators would: more than the average coach on a plus, less on a minus, the same at 0. Returns how many leans were not 0. */
function expectOwnCoordinators({ setup }: Held): number {
  const avg = average();
  let leans = 0;
  for (const side of [setup.home, setup.away]) {
    const staff = staffFor(setup.leagueSeed as number, side.name, staffData);
    const h = habits(side.coach);
    const [p, b] = [staff.offense.style.passLean, staff.defense.style.blitzLean];
    expect(Math.sign(h.pass - avg.pass), `${side.name}: pass lean ${p}`).toBe(Math.sign(p));
    expect(Math.sign(h.blitz - avg.blitz), `${side.name}: blitz lean ${b}`).toBe(Math.sign(b));
    leans += Number(p !== 0) + Number(b !== 0);
  }
  return leans;
}

describe("H5: quick play", () => {
  it("each side's calls are its own coordinators', home and away", () => {
    let leans = 0;
    for (let seed = 201; seed <= 212; seed++) {
      start(seed);
      leans += expectOwnCoordinators(w.quick() as Held);
    }
    expect(leans).toBeGreaterThan(10);
  });

  it("the save records the setting and its version is one up; it resumes to the same game", () => {
    const s = after(202, 40);
    expect(s.save).toMatchObject({ schemaVersion: 7, coachStyles: true });
    let [t, live] = [stepOf(w.send({ t: "resume", save: structuredClone(s.save) })), [] as unknown[]];
    expect(t.request).toEqual(s.request);
    const played: unknown[] = [];
    for (let i = 0; i < 40 && t.request !== null; i++) played.push((t = answer(t, 202)).request);
    let u = after(202, 40);
    for (let i = 0; i < 40 && u.request !== null; i++) (live = live.concat([(u = answer(u, 202)).request]));
    expect(played).toEqual(live);
  });

  it("a save from before is refused as older, is offered nowhere, and the screen says so in words", () => {
    const { coachStyles: _, ...rest } = after(203, 25).save as SaveData;
    void _;
    const old = { ...rest, schemaVersion: 6 };
    // Whatever the build it was played under, this one included.
    for (const save of [old, { ...old, codeHash: "a".repeat(64) }, { ...old, dataHash: "b".repeat(64) }]) {
      expect(w.send({ t: "resume", save })).toEqual([{ t: "saveError", reason: "older" }]);
      expect(w.send({ t: "peekSave", save })).toEqual([{ t: "savePeek", peek: null }]);
    }
    installFakeDom(1280, 720);
    const g = simGame(1, "away");
    const hh = appHarness({ matchup: g.matchup, human: g.human, settings: {} });
    Object.assign(hh.app, { stack: [{ id: "title" }], pressed: null, render: () => undefined, renderStatus: () => undefined });
    hh.call("onWorker", { t: "saveError", reason: "older" });
    expect(hh.call<FakeEl>("menuFrame").textContent).toContain("This save is from an older version and can't be resumed.");
  });

  it("no save resumes under the other setting, either way round", async () => {
    vi.stubGlobal("fetch", repoFetch());
    const l = await loadData(() => {});
    const session = (staff: typeof l.staff | null) => {
      const sent: FromWorker[] = [];
      const s = new Session(prepare(l.data, l.clockSense, l.dataHash, "c".repeat(64), l.teamCodes, l.wp, l.recommend, staff), (m) => void sent.push(structuredClone(m)));
      return (m: Parameters<Session["handle"]>[0]): FromWorker[] => {
        s.handle(m);
        return sent.splice(0);
      };
    };
    const [styled, plain] = [session(l.staff), session(null)];
    const saveOf = (send: ReturnType<typeof session>): SaveData => {
      let s = stepOf(send({ t: "newGame", leagueSeed: LEAGUE, seed: 204, human: "home" }));
      for (let i = 0; i < 20; i++) s = stepOf(send({ t: "answer", answer: scriptedAnswer(s.request as DecisionRequest, 204) }));
      return s.save as SaveData;
    };
    const [on, off] = [saveOf(styled), saveOf(plain)];
    expect([on.coachStyles, off.coachStyles]).toEqual([true, false]);
    // Alike in everything else the check reads, so only the setting can refuse them.
    expect([off.schemaVersion, off.dataHash, off.codeHash]).toEqual([on.schemaVersion, on.dataHash, on.codeHash]);
    expect(plain({ t: "resume", save: on })).toEqual([{ t: "saveError", reason: "older" }]);
    expect(styled({ t: "resume", save: off })).toEqual([{ t: "saveError", reason: "older" }]);
    expect(stepOf(styled({ t: "resume", save: on })).save).toEqual(on);
    expect(stepOf(plain({ t: "resume", save: off })).save).toEqual(off);
    const { coachStyles: _, ...unsaid } = on;
    void _;
    for (const save of [unsaid, { ...on, coachStyles: "true" }, { ...on, coachStyles: 1 }]) expect(styled({ t: "resume", save }).map((m) => m.t)).toEqual(["saveError"]);
  });
});

/** A franchise as the version before H left it: `coachStyles` false, another build, weeks played, a game under way, written out and read back. */
function fromBefore(): FranchiseState {
  const made = openFranchise(w, 14);
  const build = { dataHash: "d".repeat(64), franchiseDataHash: "e".repeat(64), codeHash: "f".repeat(64) };
  const old = { ...made, settings: { ...made.settings, coachStyles: false }, createdWith: build, lastBuild: build };
  expect(w.franchise({ op: "load", save: old }).op).toBe("opened");
  w.franchise({ op: "simWeek", includeUser: true });
  let r = w.franchise({ op: "startUserGame" });
  for (let i = 0; i < 20 && r.op === "userGame" && r.request !== null; i++) r = w.franchise({ op: "answerUserGame", answer: scriptedAnswer(r.request, 14) });
  const now = savedFranchise(w);
  if (now.userGameInProgress == null) throw new Error("no game under way");
  return JSON.parse(JSON.stringify({ ...now, lastBuild: build, userGameInProgress: { ...now.userGameInProgress, build } })) as FranchiseState;
}

describe("H5 and X2: franchises", () => {
  it("a new one has styles on, in its save and in both teams' calls, week after week", () => {
    const s = openFranchise(w, 13);
    expect(s.settings.coachStyles).toBe(true);
    let leans = 0;
    for (let week = 0; week < 5; week++) {
      const r = w.franchise({ op: "startUserGame" });
      if (r.op === "userGame") leans += expectOwnCoordinators(w.franchiseGame() as Held);
      w.franchise({ op: "simWeek", includeUser: true });
    }
    expect(leans).toBeGreaterThan(3);
    expect(savedFranchise(w).settings.coachStyles).toBe(true);
  });

  it("one from before loads, keeps average coaches, and stays so in every later save", () => {
    const opened = w.franchise({ op: "load", save: fromBefore() });
    // Its game under way was another build's, so it starts again. That is no reason to refuse the franchise.
    expect(opened).toMatchObject({ op: "opened", userGame: "restarted", warnings: [] });
    for (let week = 0; week < 3; week++) {
      if (w.franchise({ op: "startUserGame" }).op === "userGame") {
        const { setup } = w.franchiseGame() as Held;
        for (const side of [setup.home, setup.away]) expect(habits(side.coach)).toEqual(average());
      }
      w.franchise({ op: "simWeek", includeUser: true });
      expect(savedFranchise(w).settings.coachStyles).toBe(false);
    }
  });

  it("the setting reaches the other teams' games: the same league simmed with and without it differs", () => {
    const on = openFranchise(w, 15);
    const week = (coachStyles: boolean) => {
      expect(w.franchise({ op: "load", save: { ...on, settings: { ...on.settings, coachStyles } } }).op).toBe("opened");
      w.franchise({ op: "simWeek", includeUser: true });
      return savedFranchise(w).season.results.map((r) => r.score);
    };
    const [styled, plain] = [week(true), week(false)];
    expect(styled.length).toBeGreaterThan(10);
    expect(styled).not.toEqual(plain);
    expect(week(true)).toEqual(styled);
  });
});

type Factor = Recommendation["plays"][number]["factors"][number];
const factors = (a: Recommendation | null): Factor[] => (a?.plays ?? []).flatMap((p) => [...p.factors]);
const OPPONENT = new Set(["opponentTendency", "opponentStyle"]);

describe("CR8: the advice speaks of the other team only when it has a style to speak of", () => {
  it("styles off: no such factor and no such reason in three games' advice", () => {
    expect(w.franchise({ op: "load", save: fromBefore() }).op).toBe("opened");
    let advised = 0;
    for (let game = 0; game < 3; ) {
      let r = w.franchise({ op: "startUserGame" });
      if (r.op === "userGame") game++;
      while (r.op === "userGame" && r.request !== null) {
        const a = w.recommend(r.request.seq);
        if (a !== null && a.plays.length > 0) advised++;
        expect(factors(a).filter((f) => OPPONENT.has(f.id))).toEqual([]);
        expect(JSON.stringify(a)).not.toMatch(/opponentTendency|opponentStyle/);
        r = w.franchise({ op: "answerUserGame", answer: scriptedAnswer(r.request, 14) });
      }
      w.franchise({ op: "simWeek", includeUser: true });
    }
    expect(advised).toBeGreaterThan(150);
  });

  it("styles on: a tendency only once they have called plays, and a style only for a coordinator who has one", () => {
    const seen = { styled: 0, neutral: 0, tendency: 0 };
    for (let seed = 221; seed <= 228; seed++) {
      let s = start(seed);
      const { setup } = w.quick() as Held;
      const them = staffFor(LEAGUE, setup.away.name, staffData);
      const asked = new Set<string>();
      while (s.request !== null) {
        const { kind } = s.request;
        if (kind === "offenseCall" || kind === "defenseCall") {
          const f = factors(w.recommend(s.request.seq));
          // On my offense the other side is their defense, and the other way round.
          const lean = kind === "offenseCall" ? them.defense.style.blitzLean : them.offense.style.passLean;
          const style = f.some((x) => x.id === "opponentStyle");
          const tendency = f.some((x) => x.id === "opponentTendency");
          if (kind === "offenseCall" && lean === 0) expect(style, `seed ${seed}: a style where there is none`).toBe(false);
          if (!asked.has(kind)) expect(tendency, `seed ${seed}: a tendency before a snap`).toBe(false);
          asked.add(kind);
          if (tendency) seen.tendency++;
          if (style) seen.styled++;
          else if (lean === 0) seen.neutral++;
        }
        s = answer(s, seed);
      }
    }
    expect(seen.tendency).toBeGreaterThan(50);
    expect(seen.styled).toBeGreaterThan(50);
    expect(seen.neutral).toBeGreaterThan(0);
  });
});
