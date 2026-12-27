// Spec-derived tests for T1.2, T1.4, T1.6, the save checks and "Code that must change" (trade)
// of docs/specs/m5-your-guy-systems.md.

import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type { FranchiseData, FranchiseState, SeasonResult, TrainingEntry, TradeOffer } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import { beginUserGame, createFranchise, currentPlayers, evaluateTrade, gameSetup, proposeTrade, recordDigest, restoreFranchise, runDraft, setAutoDraft, setProject, simFranchiseTo, simFranchiseWeek, stateKit, teamPool, trainProject } from "../../src/franchise";
import { playGame } from "../../src/loop/play";
import { Rng } from "../../src/rng";
import { withoutClockSense } from "../../../../scripts/franchise/data";
import { beforeStats } from "./season-stats-support";
import { BUILD_A, finishUserGame, load, OTHER_BUILDS, startUserGamePartly } from "./spec-save-support";
import { draftedRoster, randomOffer, specGap } from "./spec-trades-support";
import { errorCode, prng, shippedData, specOverall, value } from "./spec-support";
import { atPosition, best, drafted, league, logOf, now, otherGame, playWeek, playWeeks, ratingIn, simOne, specNow, teamLog, USER, withRatings } from "./training-spec-support";

let data: FranchiseData;
beforeAll(() => {
  data = shippedData();
});

const sha = (x: unknown): string => createHash("sha256").update(JSON.stringify(x)).digest("hex");
const start = (seed: number): { s: FranchiseState; wr: string; rb: string } => {
  const s = league(data, seed, { closeCalls: true });
  const wr = best(s, data, "WR");
  const rb = best(s, data, "RB");
  return { s: withRatings(withRatings(s, wr, { speed: 88, hands: 70 }), rb, { speed: 84, elusiveness: 70 }), wr, rb };
};

describe("T1.2: the same seed and choices give the same bytes", () => {
  it("with and without a save and load after every step, mid-week and mid-game included", () => {
    function run(through: (s: FranchiseState) => FranchiseState): string[] {
      const { s: s0, wr, rb } = start(8841);
      const out: string[] = [];
      let s = s0;
      const step = (f: (s: FranchiseState) => FranchiseState): void => {
        s = through(f(s));
        out.push(JSON.stringify(s));
      };
      step((x) => value(setProject(x, data, wr)));
      step((x) => value(trainProject(x, data, "hands")));
      step((x) => value(trainProject(x, data, "speed")));
      step((x) => simOne(x, data, otherGame(x)));
      step((x) => startUserGamePartly(x, data, BUILD_A));
      step((x) => finishUserGame(x, data, BUILD_A));
      step((x) => value(simFranchiseWeek(x, data, { includeUser: true })).state);
      step((x) => value(simFranchiseTo(x, data, 4)).state);
      step((x) => value(setProject(x, data, rb)));
      step((x) => simOne(x, data, otherGame(x)));
      step((x) => value(simFranchiseWeek(x, data, { includeUser: true })).state);
      return out;
    }
    const plain = run((s) => s);
    const again = run((s) => s);
    const saved = run((s) => load(s, data, BUILD_A).state);
    for (const [i, text] of plain.entries()) {
      expect(sha(again[i]), `step ${i}`).toBe(sha(text));
      expect(JSON.parse(saved[i] as string), `step ${i} after a load`).toEqual(JSON.parse(text));
      expect(sha(saved[i]), `step ${i} after a load, bytes`).toBe(sha(text));
    }
    expect(teamLog(JSON.parse(plain.at(-1) as string) as FranchiseState, USER).map((e) => [e.week, e.rating])).toEqual([[1, "speed"], [2, "speed"], [3, "speed"], [4, "speed"]]);
  });

  it("simming week by week, game by game or straight to a week trains the same", () => {
    const { s, wr } = start(8842);
    const named = value(setProject(s, data, wr));
    const straight = value(simFranchiseTo(named, data, 3)).state;
    let weekly = named;
    for (let i = 0; i < 2; i++) weekly = value(simFranchiseWeek(weekly, data, { includeUser: true })).state;
    let single = named;
    for (const g of named.season.schedule.filter((x) => x.week <= 2)) single = simOne(single, data, g.id);
    expect(sha(weekly)).toBe(sha(straight));
    expect(sha(single)).toBe(sha(straight));
  });
});

describe("T1.4: drafted ratings are never rewritten", () => {
  it("over a season the players are unchanged, the next game's pool holds the trained ratings, results stay as stored", () => {
    const { s, wr } = start(8843);
    const players = JSON.stringify(s.players);
    let cur = value(setProject(s, data, wr));
    const early: SeasonResult[] = [];
    for (let w = 1; w <= data.schedule.weeks; w++) {
      const g = cur.season.schedule.find((x) => x.week === w && (x.home === USER || x.away === USER));
      if (g !== undefined) {
        const { setup, side } = value(beginUserGame(cur, data, BUILD_A)).game;
        const pool = setup[side].pool.players.find((p) => p.id === wr);
        expect(pool?.ratings.speed, `week ${w}`).toBe(88 + Math.min(w, 10));
        if (w === 1) {
          // Stored under the ratings of its own week.
          const record = playGame(setup, stateKit(cur, data), Rng.fromSeed(setup.seed));
          cur = simOne(cur, data, g.id);
          early.push(...structuredClone(cur.season.results));
          expect(cur.season.results[0]?.digest).toBe(recordDigest(record));
        }
      }
      cur = playWeek(cur, data);
    }
    expect(cur.phase).toBe("playoffs");
    expect(JSON.stringify(cur.players)).toBe(players);
    expect(early.length).toBe(1);
    for (const r of early) expect(cur.season.results.find((x) => x.gameId === r.gameId)).toEqual(r);
    // Every trained player, AI teams' too: drafted plus his points, in his team's pool.
    for (const e of logOf(cur)) {
      const p = teamPool(cur, data, e.teamId).players.find((x) => x.id === e.playerId);
      expect(ratingIn(p as NonNullable<typeof p>, e.rating)).toBe(specNow(cur, e.playerId, e.rating));
    }
    expect(now(cur, wr, "speed")).toBe(98);
    expect(ratingIn(drafted(cur, wr), "speed")).toBe(88);
  });
});

describe("T1.6: an old save", () => {
  // Made by the code before training existed (commit bf0390d) with these same calls: seed 8801, user
  // T03, slot 5, standouts and close calls on; the sha256 of the state's JSON after the draft, after
  // the regular season and after the title game. Played with clock sense off, which came later. The
  // season stats came later too, so the last two are compared without them.
  const BEFORE = {
    drafted: "1994667300cc50b2a8b2638beec2b22a81cb08d7a01978d0e23affb2b13da5a6",
    regular: "59b70e8dbeca03146c5613e01521073dfa7ff660a486498d17a0b1b03213e502",
    complete: "5b7b28f782f8700ca84a9703fbcd1333611113b405f0ed582227bc69e445d44c",
  };

  it("loads, and with no project named plays to the champion exactly as the code before training did", () => {
    // That code had no deep ball for quarterbacks (docs/specs/m5-qb-star-play.md). A game's digest reads the
    // hashes of its data files, so the two files the deep ball changed keep the hashes they had.
    const shipped = shippedData();
    const { standouts } = shipped.game.engine;
    const off = withoutClockSense({ ...shipped, game: { ...shipped.game, dataHashes: { ...shipped.game.dataHashes, "data/engine/standouts.json": "12f2b2c27c467dafe68f7fb06524e8538fcda8f065f81dfa69362fbdc1372d79", "data/engine/why.json": "59454bc0d8f1d1c251fc02953d6aa13fff1b3b789a457a22cf1b220834fdfd27" }, engine: { ...shipped.game.engine, standouts: { ...standouts, kinds: standouts.kinds.filter((k) => k.id !== "deepBall") } } } });
    let s = value(runDraft(value(setAutoDraft(value(createFranchise(off, { seed: 8801, userTeam: "T03", draftSlot: 5, standouts: true, closeCalls: true })), true)), off)).state;
    expect(sha(s)).toBe(BEFORE.drafted);
    s = load(s, off, OTHER_BUILDS.franchiseDataHash).state;
    expect(s).not.toHaveProperty("training");
    s = value(simFranchiseTo(s, off, data.schedule.weeks + 1)).state;
    expect(sha(beforeStats(s))).toBe(BEFORE.regular);
    s = value(simFranchiseTo(s, off, data.schedule.weeks + data.playoffs.rounds.length + 2)).state;
    expect(s.phase).toBe("complete");
    expect(sha(beforeStats(s))).toBe(BEFORE.complete);
  });

  it("naming a project turns training on, for AI teams too, from the next week that has not started", () => {
    const old = playWeek(league(data, 8844, { training: false }), data);
    const wr = best(old, data, "WR");
    const between = playWeek(value(setProject(old, data, wr)), data);
    expect(teamLog(between, USER).map((e) => e.week)).toEqual([2]);
    expect(new Set(logOf(between).map((e) => e.teamId)).size).toBeGreaterThan(20);
    expect(new Set(logOf(between).map((e) => e.week))).toEqual(new Set([2]));

    // Named with the week under way: ratings may not change between its games.
    const mid = simOne(old, data, otherGame(old));
    const named = setProject(mid, data, wr);
    if (named.ok) {
      const s = playWeeks(named.value, data, 2);
      expect(new Set(logOf(s).map((e) => e.week))).toEqual(new Set([3]));
    }
  });

  it("with a game in progress it can't be named: the answers still replay the same game", () => {
    const old = startUserGamePartly(league(data, 8844, { training: false }), data, BUILD_A);
    expect(errorCode(setProject(load(old, data, BUILD_A).state, data, best(old, data, "WR")))).toBe("gameInProgress");
  });
});

describe("save checks on the training object", () => {
  let good: FranchiseState;
  let wr: string;
  beforeAll(() => {
    const x = start(8845);
    wr = x.wr;
    good = playWeeks(value(setProject(x.s, data, wr)), data, 3);
  });
  const withLog = (log: readonly unknown[]): FranchiseState => ({ ...good, training: { ...(good.training as NonNullable<FranchiseState["training"]>), log: log as TrainingEntry[] } });
  /** Refused by the schema or by restoreFranchise. */
  function refused(s: FranchiseState): boolean {
    const p = parseFranchiseSave(JSON.parse(JSON.stringify(s)));
    return !p.ok || !restoreFranchise(p.state, data, BUILD_A).ok;
  }

  it("ids, one session per team per week, no future week, known sources", () => {
    const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(good)));
    if (!parsed.ok) throw new Error(parsed.message);
    const reason = restoreFranchise(parsed.state, data, BUILD_A);
    const log = logOf(good);
    const e = teamLog(good, USER).at(-1) as TrainingEntry;
    const rest = log.filter((x) => x !== e);
    const only = (x: TrainingEntry): FranchiseState => withLog([...rest, x]);
    // The hand-made results between real ones may be refused on their own; then this test proves nothing.
    expect(reason.ok ? null : reason.error).toBeNull();
    expect(refused(only(e))).toBe(false);
    expect(refused(only({ ...e, playerId: "nobody" }))).toBe(true);
    expect(refused(only({ ...e, teamId: "T99" }))).toBe(true);
    expect(refused(only({ ...e, week: 9 }))).toBe(true);
    expect(refused(withLog([...log, { ...e, rating: "hands" }]))).toBe(true);
    expect(refused(withLog([...rest, { ...e, source: "aging" }]))).toBe(true);
    expect(refused({ ...good, training: { ...(good.training as NonNullable<FranchiseState["training"]>), project: "nobody" } })).toBe(true);
  });

  it("stored points survive a lower cap and another points per session", () => {
    const other: FranchiseData = { ...data, training: { ...data.training, teamSeasonCap: 2, pointsPerSession: 3 } };
    const s = load(good, other, OTHER_BUILDS.franchiseDataHash).state;
    expect(s.training).toEqual(good.training);
    expect(now(s, wr, "speed")).toBe(91);
    expect(errorCode(trainProject(s, other, "speed"))).toBe("trainingCapReached");
  });
});

describe("trades: values on current ratings, the createsNeed baseline on drafted ones", () => {
  /** The same state with the trained ratings written in, for the spec-trades oracle, which reads state.players. */
  const written = (s: FranchiseState): FranchiseState => ({ ...s, players: currentPlayers(s) });

  it("the values are the spec's with trained ratings", () => {
    const { s, wr } = start(8846);
    const cur = playWeeks(value(setProject(s, data, wr)), data, 8);
    const rand = prng(8846);
    let trained = 0;
    let checked = 0;
    const touched = new Set(logOf(cur).map((e) => e.playerId));
    for (let i = 0; i < 400; i++) {
      const offer: TradeOffer = randomOffer(cur, data, rand);
      const { values } = evaluateTrade(cur, data, offer);
      if (values === null) continue;
      const want = specGap(written(cur), data, offer);
      expect(values.partner.valueBefore).toBeCloseTo(want.before, 5);
      expect(values.partner.valueAfter).toBeCloseTo(want.after, 5);
      expect(values.partner.gap).toBeCloseTo(want.gap, 5);
      checked++;
      if ([...offer.give, ...offer.get].some((id) => touched.has(id))) trained++;
    }
    expect(checked).toBeGreaterThan(100);
    expect(trained).toBeGreaterThan(3);
  });

  it("a team that trained its kicker can sell him for one near his drafted level", () => {
    // Drafted 80, trained to 90 kick power. The kicker that comes back is 2 under the drafted level and
    // more than maxStarterDrop under the trained one, so only the drafted baseline lets the trade through.
    const team = "T06";
    const base = league(data, 8847);
    const kicker = best(base, data, "K", team);
    expect(draftedRoster(base, team)).toContain(kicker);
    const flat = (s: FranchiseState, id: string, v: number): FranchiseState => {
      const p = drafted(s, id);
      return withRatings(s, id, Object.fromEntries([...Object.keys(p.ratings), ...Object.keys(p.skills)].map((r) => [r, v])));
    };
    const mine = best(base, data, "K");
    const log: TrainingEntry[] = Array.from({ length: 10 }, (_, i) => ({ week: i + 1, teamId: team, playerId: kicker, rating: "kickPower", points: 1, source: "training" as const }));
    const s: FranchiseState = { ...flat(flat(base, kicker, 80), mine, 78), training: { project: null, log, lines: [] } };
    const ovr = (id: string): number => specOverall(currentPlayers(s).find((p) => p.id === id) as ReturnType<typeof drafted>, data.overallWeights);
    expect(ovr(kicker) - ovr(mine)).toBeGreaterThan(data.tradeAi.need.maxStarterDrop);
    // A better receiver than theirs goes along, so the value is there.
    const theirs = atPosition(s, data, team, "WR").at(-1) as string;
    const offer: TradeOffer = { partner: team, give: [mine, best(s, data, "WR")], get: [kicker, theirs] };
    expect(evaluateTrade(s, data, offer).answer.code).toBe("accepted");
    expect(proposeTrade(s, data, offer).state.rosters[USER]).toContain(kicker);
  });

  it("a user's game setup reads the same ratings as the trade does", () => {
    const { s, wr } = start(8848);
    const t = value(trainProject(value(setProject(s, data, wr)), data, "speed"));
    const g = t.season.schedule.find((x) => x.home === USER || x.away === USER) as { id: string; home: string; away: string };
    const setup = gameSetup(t, data, g);
    expect((g.home === USER ? setup.home : setup.away).pool.players.find((p) => p.id === wr)?.ratings.speed).toBe(89);
  });
});
