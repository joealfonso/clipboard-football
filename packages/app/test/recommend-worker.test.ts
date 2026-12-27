// The coordinator's advice over the worker protocol (docs/specs/m3-recommendations.md milestone F: F1 to
// F4), through the real worker module. F2 plays a few games here; the 200 are in
// test/recommend/worker.heavy.test.ts.

import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { recommendationSchema, staffSchema } from "@clipboard-football/shared";
import type { Recommendation, StaffData } from "@clipboard-football/shared";
import { staffFor } from "@clipboard-football/sim";
import { RECOMMEND_FILES, loadData, loadRecommendFiles } from "../src/engine/data";
import { isFromWorker, isToWorker } from "../src/engine/messages";
import { Session, prepare } from "../src/engine/session";
import type { FromWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { loadStaffConfig, loadStaffData } from "../../../scripts/recommend/data";
import { openFranchise, playFranchise, playQuick, repoFetch, savedFranchise, startWorker, type TestWorker } from "./worker-harness";
import { prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

let w: Awaited<ReturnType<typeof startWorker>>;
let staffData: StaffData;
/** A failure costs the advice and is only warned about, so no test may see a warning it didn't cause. */
const warned = vi.spyOn(console, "warn");
afterEach(() => {
  expect(warned.mock.calls).toEqual([]);
});

beforeAll(async () => {
  w = await startWorker([{ t: "recommend", seq: 1 }]);
  staffData = loadStaffData();
});

const LEAGUE = 2026;
type Step = Extract<FromWorker, { t: "step" }>;
const stepOf = (sent: FromWorker[]): Step => sent.find((m) => m.t === "step") as Step;
const start = (worker: TestWorker, seed: number, human: "home" | "away"): Step => stepOf(worker.send({ t: "newGame", leagueSeed: LEAGUE, seed, human }));

/** Answers until `done` holds for the pending request. */
function playUntil(step: Step, salt: number, done: (r: DecisionRequest) => boolean): Step {
  let s = step;
  while (s.request !== null && !done(s.request)) s = stepOf(w.send({ t: "answer", answer: scriptedAnswer(s.request, salt) }));
  if (s.request === null) throw new Error("the game ended first");
  return s;
}
const seqOf = (s: Step): number => (s.request as DecisionRequest).seq;

describe("F1: one recommend, one recommendation", () => {
  it("asked before the data loaded or with no game: null, and no error", () => {
    expect(w.early.filter((m) => m.t !== "progress" && m.t !== "ready")).toEqual([{ t: "recommendation", seq: 1, recommendation: null }]);
    expect(w.recommend(7)).toBeNull();
  });

  it("the pending request gets advice, a stale or future seq null, the toss null", () => {
    const first = start(w, 11, "home");
    const toss = playUntil(first, 11, (r) => r.kind === "toss" || r.kind === "offenseCall");
    if (toss.request?.kind === "toss") expect(w.recommend(seqOf(toss))).toBeNull();
    const s = playUntil(toss, 11, (r) => r.kind === "offenseCall");
    const seq = seqOf(s);
    expect(w.recommend(seq - 1)).toBeNull();
    expect(w.recommend(seq + 1)).toBeNull();
    const advice = w.recommend(seq) as Recommendation;
    expect(advice.plays.length).toBeGreaterThan(0);
    expect(w.recommend(seq)).toEqual(advice);
    // The advice's own path is an answer the game takes, and the seq is stale after it.
    expect(w.send({ t: "answer", answer: { seq, path: [...(advice.plays[0] as Recommendation["plays"][number]).path] } })[0]?.t).toBe("step");
    expect(w.recommend(seq)).toBeNull();
  });

  it("a malformed recommend is dropped, a malformed recommendation refused", () => {
    for (const m of [{ t: "recommend" }, { t: "recommend", seq: "3" }, { t: "recommend", seq: 0 }]) expect(isToWorker(m)).toBe(false);
    expect(isFromWorker({ t: "recommendation", seq: 3, recommendation: null })).toBe(true);
    for (const m of [{ t: "recommendation", recommendation: null }, { t: "recommendation", seq: 3 }, { t: "recommendation", seq: 3, recommendation: {} }]) expect(isFromWorker(m)).toBe(false);
  });
});

describe("F2: advice changes nothing (a slice; the 200 seeds are a heavy test)", () => {
  it.each([[1, "home"], [2, "away"], [3, "home"], [4, "away"]] as const)("seed %i, %s", (seed, human) => {
    const plain = playQuick(w, seed, human, null, false);
    const asked = playQuick(w, seed, human, plain.log, true);
    expect(asked.asked).toBe(plain.log.length);
    expect(asked.advised).toBeGreaterThan(50);
    expect(asked.record).toBe(plain.record);
    expect(asked.stream).toBe(plain.stream);
  });
});

describe("Franchise mode", () => {
  let saved: ReturnType<typeof openFranchise>;
  beforeAll(() => {
    saved = openFranchise(w, 5);
  });
  const reload = (save: unknown): void => expect(w.franchise({ op: "load", save }).op).toBe("opened");

  it("F2: the user's game, its result and the save are the same with and without advice", () => {
    const plain = playFranchise(w, null, 5, false);
    reload(saved);
    const asked = playFranchise(w, plain.log, 5, true);
    expect(asked.advised).toBeGreaterThan(50);
    expect(asked.stream).toBe(plain.stream);
    expect(asked.record).toBe(plain.record);
    // The game is handed in: nothing is pending.
    expect(w.recommend((plain.log.at(-1)?.seq ?? 0) + 1)).toBeNull();
  });

  it("F3: the same advice after a save and a load, with the staff of the franchise's seed", () => {
    reload(saved);
    let r = w.franchise({ op: "startUserGame" });
    for (let i = 0; i < 40; i++) {
      if (r.op !== "userGame" || r.request === null) throw new Error(r.op);
      r = w.franchise({ op: "answerUserGame", answer: scriptedAnswer(r.request, 5) });
    }
    while (r.op === "userGame" && r.request !== null && r.request.kind !== "offenseCall") r = w.franchise({ op: "answerUserGame", answer: scriptedAnswer(r.request, 5) });
    if (r.op !== "userGame" || r.request === null) throw new Error(r.op);
    const before = w.recommend(r.request.seq) as Recommendation;
    const { judgedBy, ...coach } = before.coach;
    expect(judgedBy).toBeTruthy();
    expect(coach).toEqual(staffFor(saved.seed, r.human === "home" ? r.home : r.away, staffData).offense);
    const save = savedFranchise(w);
    reload(save);
    expect(w.recommend(r.request.seq), "no game open yet").toBeNull();
    expect(w.franchise({ op: "startUserGame" })).toMatchObject({ resumed: true, request: { seq: r.request.seq } });
    expect(w.recommend(r.request.seq)).toEqual(before);
  });

  it("names only men of ours who are on the field for the call, with rotation and injuries on", () => {
    reload(saved);
    expect(saved.settings.roster).toMatchObject({ rotation: true, injuries: true });
    let r = w.franchise({ op: "startUserGame" });
    let named = 0;
    while (r.op === "userGame" && r.request !== null) {
      const { request } = r;
      if (request.kind === "offenseCall") {
        // The lineups the game shows its player are the ones that play.
        const lineups = request.lineups as NonNullable<typeof request.lineups>;
        for (const play of (w.recommend(request.seq) as Recommendation).plays) {
          if (play.call.side !== "offense") throw new Error("a defense call on offense");
          const field = Object.values(lineups[play.call.formation as string] ?? {}).flat();
          for (const f of play.factors) {
            if (f.details.kind !== "personnel") continue;
            const men = f.details.rows.flatMap((row) => (row.kind === "effect" ? (row.leaders.mine === null ? [] : [row.leaders.mine]) : row.kind === "standout" ? [...row.players] : []));
            for (const man of men) {
              if (man.side !== "mine") continue;
              expect(field, `request ${request.seq}, ${play.call.formation}`).toContain(man.id);
              named++;
            }
          }
        }
      }
      r = w.franchise({ op: "answerUserGame", answer: scriptedAnswer(request, 5) });
    }
    expect(named).toBeGreaterThan(100);
  });

  it("advice is about the game the last step came from", () => {
    const quick = playUntil(start(w, 12, "home"), 12, (r) => r.kind === "offenseCall");
    const mine = w.recommend(seqOf(quick)) as Recommendation;
    reload(saved);
    let r = w.franchise({ op: "startUserGame" });
    while (r.op === "userGame" && r.request !== null && r.request.seq < seqOf(quick)) r = w.franchise({ op: "answerUserGame", answer: scriptedAnswer(r.request, 5) });
    expect(w.quick()?.session.request?.seq, "both games wait on the same seq").toBe(w.franchiseGame()?.session.request?.seq);
    expect(w.recommend(seqOf(quick))?.coach.name).not.toBe(mine.coach.name);
    expect(stepOf(w.send({ t: "resume", save: quick.save })).resumed).toBe(true);
    expect(w.recommend(seqOf(quick))).toEqual(mine);
  });
});

describe("F3: resume gives the same advice", () => {
  it.each(["offenseCall", "defenseCall", "try", "continue"] as const)("on a pending %s", (kind) => {
    // A seed whose home team scores a touchdown.
    const seed = kind === "try" ? 2 : 21;
    let n = 0;
    const s = playUntil(start(w, seed, "home"), seed, (r) => r.kind === kind && ++n === (kind === "try" ? 1 : 6));
    const before = w.recommend(seqOf(s));
    if (kind !== "continue") expect(before).not.toBeNull();
    start(w, 22, "away");
    const back = stepOf(w.send({ t: "resume", save: s.save }));
    expect(back.request).toEqual(s.request);
    expect(w.recommend(seqOf(s))).toEqual(before);
    expect(JSON.stringify(back.save), "advice is never saved").not.toMatch(/recommend|staff/);
  });
});

describe("F4: checked before it crosses", () => {
  it("both teams carry their league's staff, which its schema takes", () => {
    const [m] = w.send({ t: "matchup", leagueSeed: LEAGUE, seed: 31 });
    if (m?.t !== "matchup") throw new Error("no matchup");
    for (const t of [m.matchup.home, m.matchup.away]) {
      expect(t.staff).toEqual(staffFor(LEAGUE, t.name, staffData));
      expect(staffSchema.safeParse(t.staff).success).toBe(true);
    }
    const bad = structuredClone(m.matchup.home.staff) as unknown as { offense: { ratings: { scouting: number }; style: { tempo: number } } };
    bad.offense.ratings.scouting = 100;
    expect(staffSchema.safeParse(bad).success).toBe(false);
    bad.offense.ratings.scouting = 50;
    bad.offense.style.tempo = 3;
    expect(staffSchema.safeParse(bad).success).toBe(false);
  });

  it("the schema takes a game's advice and refuses a broken copy", () => {
    let s = start(w, 13, "home");
    let seen = 0;
    while (s.request !== null) {
      const advice = w.recommend(s.request.seq);
      if (advice !== null) {
        seen++;
        expect(recommendationSchema.safeParse(advice).error).toBeUndefined();
      }
      s = stepOf(w.send({ t: "answer", answer: scriptedAnswer(s.request, 13) }));
    }
    expect(seen).toBeGreaterThan(50);
    s = playUntil(start(w, 13, "home"), 13, (r) => r.kind === "offenseCall");
    const good = w.recommend(seqOf(s)) as Recommendation;
    type Loose = { plays: { confidence: number; score: number; path: string[]; reason: { parts: Record<string, unknown> }; factors: { label: string }[] }[]; extra?: number };
    const broken: ((r: Loose) => void)[] = [
      (r) => ((r.plays[0] as Loose["plays"][number]).confidence = 4),
      (r) => ((r.plays[0] as Loose["plays"][number]).score = Number.NaN),
      (r) => ((r.plays[0] as Loose["plays"][number]).path = []),
      (r) => ((r.plays[0] as Loose["plays"][number]).reason.parts["extra"] = { type: "count", value: 1 }),
      (r) => (((r.plays[0] as Loose["plays"][number]).factors[0] as { label: string }).label = "mixed"),
      (r) => (r.extra = 1),
    ];
    for (const breakIt of broken) {
      const copy = structuredClone(good) as unknown as Loose;
      breakIt(copy);
      expect(recommendationSchema.safeParse(copy).success, breakIt.toString()).toBe(false);
    }
  });
});

describe("the data's own bundle", () => {
  const withFetch = async <T>(patch: Readonly<Record<string, string>>, run: () => Promise<T>): Promise<T> => {
    const was = globalThis.fetch;
    vi.stubGlobal("fetch", repoFetch(patch));
    try {
      return await run();
    } finally {
      vi.stubGlobal("fetch", was);
    }
  };
  // The staff file is game data since AI teams call through it (coach-styles.test.ts).
  const files = [RECOMMEND_FILES.config, RECOMMEND_FILES.reasons].map(([f]) => f);

  it("is in no hash, so a change makes no save read as older", async () => {
    const base = await withFetch({}, () => loadData(() => {}));
    expect(base.recommend).not.toBeNull();
    for (const f of files) expect(Object.keys(base.data.dataHashes)).not.toContain(f);
    warned.mockImplementationOnce(() => {});
    const changed = await withFetch(Object.fromEntries(files.map((f) => [f, "{}"])), () => loadData(() => {}));
    expect(changed.recommend).toBeNull();
    expect(changed.dataHash).toBe(base.dataHash);
    if (base.franchise.ok && changed.franchise.ok) expect(changed.franchise.franchiseDataHash).toBe(base.franchise.franchiseDataHash);
    else throw new Error("franchise data failed to load");
    warned.mockClear();
  });

  it.each(files)("%s broken: a warning that names it, and null", async (file) => {
    warned.mockImplementationOnce(() => {});
    expect(await withFetch({ [file]: "{}" }, () => loadRecommendFiles(prepared().data, loadStaffConfig()))).toBeNull();
    expect(warned).toHaveBeenCalledTimes(1);
    expect(String(warned.mock.calls[0]?.[0])).toContain(file);
    warned.mockClear();
  });

  it("without it the game plays on: no staffs, null advice", () => {
    const sent: FromWorker[] = [];
    const s = new Session(prepare(prepared().data, prepared().clockSense, "d", "c"), (m) => sent.push(m));
    s.handle({ t: "newGame", leagueSeed: LEAGUE, seed: 3, human: "home" });
    const step = sent[0] as Step;
    expect(step.matchup.home).not.toHaveProperty("staff");
    s.handle({ t: "recommend", seq: seqOf(step) });
    expect(sent.at(-1)).toEqual({ t: "recommendation", seq: seqOf(step), recommendation: null });
  });
});
