// Independent tests for docs/specs/m3-recommendations.md milestone F, over what recommend-worker.test.ts
// leaves out: repeated and out-of-order messages, the game's ends, switching modes, defense on Auto, a
// resume in a second process, staffs of other league seeds, strict schemas and what advice may read.
// The harness runs the real worker module (engine/worker.ts).

import { createHash } from "node:crypto";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { recommendationSchema, staffSchema } from "@clipboard-football/shared";
import type { Recommendation, StaffData } from "@clipboard-football/shared";
import { Rng, sessionRecord, staffFor } from "@clipboard-football/sim";
import { autoOwns } from "../src/engine/autoOwner";
import { loadData } from "../src/engine/data";
import { Session, prepare } from "../src/engine/session";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest, Team } from "../src/engine/types";
import { loadStaffData } from "../../../scripts/recommend/data";
import { openFranchise, repoFetch, savedFranchise, startWorker, type Held } from "./worker-harness";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

let w: Awaited<ReturnType<typeof startWorker>>;
let staffData: StaffData;
const warned = vi.spyOn(console, "warn");
afterEach(() => {
  expect(warned.mock.calls).toEqual([]);
});
beforeAll(async () => {
  w = await startWorker();
  staffData = loadStaffData();
});

type Step = Extract<FromWorker, { t: "step" }>;
const stepOf = (sent: FromWorker[]): Step => {
  const s = sent.find((m) => m.t === "step");
  if (s === undefined) throw new Error(`no step: ${JSON.stringify(sent).slice(0, 300)}`);
  return s as Step;
};
const start = (seed: number, human: Team, leagueSeed = 2026): Step => stepOf(w.send({ t: "newGame", leagueSeed, seed, human }));
const answer = (s: Step, salt: number): Step => stepOf(w.send({ t: "answer", answer: scriptedAnswer(s.request as DecisionRequest, salt) }));
const seqOf = (s: Step): number => (s.request as DecisionRequest).seq;
function until(s: Step, salt: number, done: (r: DecisionRequest) => boolean): Step {
  while (s.request !== null && !done(s.request)) s = answer(s, salt);
  if (s.request === null) throw new Error("the game ended first");
  return s;
}
/** The first seed whose scripted home team scores a touchdown and is asked for its try. Found by playing, so a change to the sim can't leave a pinned seed without one. */
function seedWithTry(): number {
  for (let seed = 1; seed <= 40; seed++) {
    let s = start(seed, "home");
    while (s.request !== null && s.request.kind !== "try") s = answer(s, seed);
    if (s.request !== null) return seed;
  }
  throw new Error("no try in 40 games");
}
const nth = (kind: DecisionRequest["kind"], n: number) => {
  let seen = 0;
  return (r: DecisionRequest): boolean => r.kind === kind && ++seen === n;
};

describe("repeated and out-of-order recommend", () => {
  it("asking ahead, behind and again changes no reply", () => {
    const s = until(start(41, "home"), 41, nth("offenseCall", 8));
    const seq = seqOf(s);
    for (const other of [seq + 1, seq - 1, 1, 1_000_000]) expect(w.recommend(other), `seq ${other}`).toBeNull();
    const first = w.recommend(seq) as Recommendation;
    expect(first.plays.length).toBeGreaterThan(0);
    for (const other of [seq + 1, seq - 1]) expect(w.recommend(other)).toBeNull();
    for (let i = 0; i < 5; i++) expect(w.recommend(seq)).toEqual(first);
  });

  it("a seq asked before it was pending gets its advice once it is, and every answered seq stays null", () => {
    let s = until(start(42, "away"), 42, nth("offenseCall", 3));
    let compared = 0;
    for (let i = 0; i < 25; i++) {
      const early = seqOf(s) + 1;
      expect(w.recommend(early)).toBeNull();
      s = answer(s, 42);
      expect(seqOf(s)).toBe(early);
      const advice = w.recommend(early);
      // The same game replayed from its save knows nothing of the early asking.
      expect(stepOf(w.send({ t: "resume", save: s.save })).request).toEqual(s.request);
      expect(w.recommend(early)).toEqual(advice);
      if (advice !== null) compared++;
      for (const old of [early - 1, early - 2, 1]) expect(w.recommend(old), `answered seq ${old}`).toBeNull();
    }
    expect(compared).toBeGreaterThan(5);
  });

  it("a refused answer leaves the advice as it was", () => {
    const s = until(start(43, "home"), 43, nth("offenseCall", 4));
    const before = w.recommend(seqOf(s));
    expect(before).not.toBeNull();
    expect(w.send({ t: "answer", answer: { seq: seqOf(s), path: ["nothing"] } })[0]?.t).toBe("answerError");
    expect(w.send({ t: "answer", answer: { seq: seqOf(s) - 1, path: ["nothing"] } })[0]?.t).toBe("answerError");
    expect(w.recommend(seqOf(s))).toEqual(before);
  });
});

describe("after the final whistle", () => {
  it("every seq is null, live and after a resume of the finished game", () => {
    let s = start(44, "home");
    let last = 0;
    while (s.request !== null) {
      last = s.request.seq;
      s = answer(s, 44);
    }
    expect(s.state?.phase).toBe("final");
    const all = Array.from({ length: last + 2 }, (_, i) => i + 1);
    for (const seq of all) expect(w.recommend(seq), `seq ${seq}`).toBeNull();
    const back = stepOf(w.send({ t: "resume", save: s.save }));
    expect(back.request).toBeNull();
    for (const seq of all) expect(w.recommend(seq), `seq ${seq} resumed`).toBeNull();
  });
});

describe("F3: a resume in a second sim, with its own data and caches", () => {
  it("gives the same advice at the save and at every request after it", async () => {
    let s = until(start(45, "away"), 45, nth("offenseCall", 30));
    const save = structuredClone(s.save);
    const kept: (Recommendation | null)[] = [];
    const requests: number[] = [];
    while (s.request !== null) {
      requests.push(s.request.seq);
      kept.push(w.recommend(s.request.seq));
      s = answer(s, 45);
    }
    vi.stubGlobal("fetch", repoFetch());
    const l = await loadData(() => {});
    const sent: FromWorker[] = [];
    const other = new Session(prepare(l.data, l.clockSense, l.dataHash, save.codeHash, l.teamCodes, l.wp, l.recommend, l.staff), (m) => void sent.push(structuredClone(m)));
    const send = (m: ToWorker): FromWorker[] => {
      other.handle(m);
      return sent.splice(0);
    };
    let t = stepOf(send({ t: "resume", save }));
    const again: (Recommendation | null)[] = [];
    for (const seq of requests) {
      expect(t.request?.seq).toBe(seq);
      const [m] = send({ t: "recommend", seq });
      again.push(m?.t === "recommendation" ? m.recommendation : null);
      t = stepOf(send({ t: "answer", answer: scriptedAnswer(t.request as DecisionRequest, 45) }));
    }
    expect(kept.filter((a) => a !== null).length).toBeGreaterThan(20);
    expect(again).toEqual(kept);
  });
});

/** A game with every request Auto may take answered by `autoAnswer`; with `advise`, advice around each. */
function autoGame(first: FromWorker[], asked: (sent: FromWorker[]) => DecisionRequest | null, next: (r: DecisionRequest) => FromWorker[], held: () => Held, advise: boolean): { stream: string; auto: number; advised: number } {
  const stream = createHash("sha256");
  let [auto, advised] = [0, 0];
  let sent = first;
  for (;;) {
    stream.update(JSON.stringify(sent));
    const r = asked(sent);
    if (r === null) return { stream: stream.digest("hex"), auto, advised };
    if (advise) {
      const h = held();
      // The whole checkpoint and both rosters, not the generator alone.
      const was = JSON.stringify([h.session, h.setup]);
      if (w.recommend(r.seq) !== null) advised++;
      if (r.seq > 1) w.recommend(r.seq - 1);
      w.recommend(r.seq);
      expect(JSON.stringify([held().session, held().setup]) === was, `recommend ${r.seq} moved the game`).toBe(true);
    }
    if (autoOwns(r)) auto++;
    sent = next(r);
  }
}

describe("F2: defense on Auto, with and without advice", () => {
  it.each([[51, "home"], [52, "away"], [53, "home"]] as const)("quick play seed %i, %s", (seed, human) => {
    const play = (advise: boolean) => {
      const run = autoGame(
        w.send({ t: "newGame", leagueSeed: 2026, seed, human }),
        (sent) => stepOf(sent).request,
        (r) => w.send(autoOwns(r) ? { t: "autoAnswer", seq: r.seq } : { t: "answer", answer: scriptedAnswer(r, seed) }),
        () => w.quick() as Held,
        advise,
      );
      const h = w.quick() as Held;
      return { ...run, record: JSON.stringify(sessionRecord(h.session, h.setup, h.kit)) };
    };
    const plain = play(false);
    const asked = play(true);
    expect(plain.auto).toBeGreaterThan(30);
    expect(asked.advised).toBeGreaterThan(50);
    expect(asked.stream).toBe(plain.stream);
    expect(asked.record === plain.record, "the record").toBe(true);
  });

  it("a franchise game, down to the whole save", () => {
    const saved = openFranchise(w, 9);
    const userGame = (sent: FromWorker[]): DecisionRequest | null => {
      const m = sent[0];
      if (m?.t !== "franchise" || m.res.op !== "userGame") throw new Error(JSON.stringify(sent).slice(0, 300));
      return m.res.request;
    };
    const play = (advise: boolean) => {
      expect(w.franchise({ op: "load", save: saved }).op).toBe("opened");
      const run = autoGame(
        w.send({ t: "franchise", req: { op: "startUserGame" } }),
        userGame,
        (r) => w.send({ t: "franchise", req: autoOwns(r) ? { op: "autoAnswerUserGame", seq: r.seq } : { op: "answerUserGame", answer: scriptedAnswer(r, 9) } }),
        () => w.franchiseGame() as Held,
        advise,
      );
      return { ...run, record: JSON.stringify(savedFranchise(w)) };
    };
    const plain = play(false);
    const asked = play(true);
    expect(plain.auto).toBeGreaterThan(30);
    expect(asked.advised).toBeGreaterThan(50);
    expect(asked.stream).toBe(plain.stream);
    expect(asked.record === plain.record, "the save").toBe(true);
  });
});

describe("two modes in one worker", () => {
  let saved: ReturnType<typeof openFranchise>;
  beforeAll(() => {
    saved = openFranchise(w, 5);
  });

  it("opening, loading and peeking a franchise leaves quick play's advice", () => {
    const s = until(start(46, "home"), 46, nth("offenseCall", 5));
    const mine = w.recommend(seqOf(s));
    expect(mine).not.toBeNull();
    openFranchise(w, 6);
    expect(w.recommend(seqOf(s))).toEqual(mine);
    expect(w.franchise({ op: "load", save: saved }).op).toBe("opened");
    w.franchise({ op: "peekUserGame" });
    expect(w.recommend(seqOf(s))).toEqual(mine);
    // And it goes on from there.
    expect(seqOf(answer(s, 46))).toBeGreaterThan(seqOf(s));
  });

  it("quick play's matchup, rematch and peek leave the franchise game's advice; loading a franchise drops it", () => {
    const quick = until(start(47, "home"), 47, nth("offenseCall", 5));
    expect(w.franchise({ op: "load", save: saved }).op).toBe("opened");
    let r = w.franchise({ op: "startUserGame" });
    while (r.op === "userGame" && r.request !== null && r.request.kind !== "offenseCall") r = w.franchise({ op: "answerUserGame", answer: scriptedAnswer(r.request, 5) });
    if (r.op !== "userGame" || r.request === null) throw new Error(r.op);
    const seq = r.request.seq;
    const franchise = w.recommend(seq);
    expect(franchise).not.toBeNull();
    w.send({ t: "matchup", leagueSeed: 2026, seed: 90 });
    w.send({ t: "rematch", leagueSeed: 2026, seed: 90 });
    w.send({ t: "peekSave", save: quick.save });
    expect(w.recommend(seq)).toEqual(franchise);
    expect(w.franchise({ op: "load", save: savedFranchise(w) }).op).toBe("opened");
    expect(w.recommend(seq)).toBeNull();
  });
});

describe("staffs belong to the game's league seed", () => {
  const LEAGUES = [7, 2026, 90210];
  const expectStaffs = (m: { leagueSeed: number; home: Step["matchup"]["home"]; away: Step["matchup"]["away"] }, leagueSeed: number): void => {
    expect(m.leagueSeed).toBe(leagueSeed);
    for (const t of [m.home, m.away]) expect(t.staff).toEqual(staffFor(leagueSeed, t.name, staffData));
  };

  it("new game, matchup, rematch and resume, across leagues", () => {
    const saves: Step["save"][] = [];
    for (const league of LEAGUES) {
      const s = start(61, "home", league);
      saves.push(s.save);
      expectStaffs(s.matchup, league);
      for (const t of ["matchup", "rematch"] as const) {
        const [m] = w.send({ t, leagueSeed: league, seed: 62 });
        if (m?.t !== "matchup") throw new Error("no matchup");
        expectStaffs(m.matchup, league);
      }
    }
    // Resumed after another league's games, each save keeps its own.
    LEAGUES.forEach((league, i) => expectStaffs(stepOf(w.send({ t: "resume", save: saves[i] })).matchup, league));
    const names = LEAGUES.map((l) => staffFor(l, "any", staffData).offense.name);
    expect(new Set(names).size, "the leagues' staffs differ").toBe(LEAGUES.length);
  });

  it.each(["offenseCall", "defenseCall"] as const)("the coordinator speaking on a %s is the user's, of this league", (kind) => {
    for (const league of [7, 90210]) {
      const s = until(start(63, "away", league), 63, nth(kind, 2));
      const { judgedBy, ...coach } = (w.recommend(seqOf(s)) as Recommendation).coach;
      expect(judgedBy).toBeTruthy();
      expect(coach).toEqual(staffFor(league, s.matchup.away.name, staffData)[kind === "offenseCall" ? "offense" : "defense"]);
    }
  });
});

describe("advice reads nothing of the coming snap", () => {
  it.each(["offenseCall", "defenseCall", "try", "continue"] as const)("on a %s, other dice and no opposing coach give the same reply", (kind) => {
    const seed = kind === "try" ? seedWithTry() : 64;
    let s = start(seed, "home");
    const wanted = kind === "try" ? 1 : 5;
    for (let n = 1; n <= wanted; n++) {
      s = until(s, seed, (r) => r.kind === kind);
      const before = w.recommend(seqOf(s));
      const { session, setup } = w.quick() as Held;
      const real = { rng: session.rng, coach: setup.away.coach };
      const trap = new Proxy({}, { get: (_, key) => { throw new Error(`advice read the opposing coach's ${String(key)}`); } });
      try {
        for (const dice of [1, 2, 3]) {
          Object.assign(session, { rng: Rng.fromSeed(dice).getState() });
          Object.assign(setup.away, { coach: trap });
          expect(w.recommend(seqOf(s))).toEqual(before);
        }
      } finally {
        Object.assign(session, { rng: real.rng });
        Object.assign(setup.away, { coach: real.coach });
      }
      if (kind === "offenseCall" || kind === "defenseCall" || kind === "try") expect(before).not.toBeNull();
      if (n < wanted) s = answer(s, seed);
    }
  });
});

/** Every distinct kind of object inside `value`, each with one field added to it. */
function withExtraField(value: unknown): { at: string; copy: unknown }[] {
  const found = new Map<string, (string | number)[]>();
  const walk = (v: unknown, path: (string | number)[]): void => {
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, [...path, i]));
    if (typeof v !== "object" || v === null) return;
    const o = v as Record<string, unknown>;
    const at = `${path.map((p) => (typeof p === "number" ? "*" : p)).join(".")}|${String(o["kind"] ?? o["type"] ?? "")}`;
    if (!found.has(at)) found.set(at, path);
    for (const [k, x] of Object.entries(o)) walk(x, [...path, k]);
  };
  walk(value, []);
  return [...found].map(([at, path]) => {
    const copy = structuredClone(value);
    let o = copy as Record<string | number, unknown>;
    for (const p of path) o = o[p] as Record<string | number, unknown>;
    o["opponentCall"] = "powerRun";
    return { at, copy };
  });
}

describe("F4: strict schemas", () => {
  it("no object in a game's advice or staffs takes an extra field", () => {
    const tried = new Set<string>();
    for (const [seed, human] of [[65, "home"], [1, "home"]] as const) {
      let s = start(seed, human);
      for (const t of [s.matchup.home, s.matchup.away]) {
        for (const { at, copy } of withExtraField(t.staff)) expect(staffSchema.safeParse(copy).success, `staff ${at}`).toBe(false);
      }
      while (s.request !== null) {
        const advice = w.recommend(s.request.seq);
        if (advice !== null) {
          for (const { at, copy } of withExtraField(advice)) {
            if (tried.has(at)) continue;
            tried.add(at);
            expect(recommendationSchema.safeParse(copy).success, at).toBe(false);
          }
        }
        s = answer(s, seed);
      }
    }
    // The walk reached the nested shapes, not only the top.
    for (const at of ["|", "plays.*|", "plays.*.call|", "plays.*.reason|", "plays.*.factors.*|", "plays.*.factors.*.details|situation", "plays.*.factors.*.details|personnel", "decision|", "decision.options.*|", "clock|", "coach|"]) {
      expect([...tried]).toContain(at);
    }
  });

  it("advice its schema rejects crosses as null, with a warning and no error", () => {
    const s = until(start(66, "home"), 66, nth("offenseCall", 2));
    const spy = vi.spyOn(recommendationSchema, "safeParse").mockReturnValueOnce({ success: false, error: { message: "rejected here" } } as never);
    warned.mockImplementationOnce(() => {});
    expect(w.recommend(seqOf(s))).toBeNull();
    expect(String(warned.mock.calls[0]?.[0])).toContain("rejected here");
    warned.mockClear();
    spy.mockRestore();
    expect(w.recommend(seqOf(s))).not.toBeNull();
  });

  it("a staff its schema rejects is left off its team", () => {
    const spy = vi.spyOn(staffSchema, "safeParse").mockReturnValue({ success: false, error: { message: "rejected here" } } as never);
    warned.mockImplementation(() => {});
    const [m] = w.send({ t: "matchup", leagueSeed: 2026, seed: 67 });
    spy.mockRestore();
    expect(warned).toHaveBeenCalledTimes(2);
    warned.mockReset();
    if (m?.t !== "matchup") throw new Error("no matchup");
    for (const t of [m.matchup.home, m.matchup.away]) expect(t).not.toHaveProperty("staff");
  });
});
