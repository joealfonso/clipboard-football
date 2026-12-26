// M5 training and stat lines (docs/specs/m5-your-guy-systems.md): T1.1 to T1.6, T2.1 and T2.2.
// T2.3, the save size, is in test/franchise/training.heavy.test.ts. Most of the training rules need a
// season's weeks and not its scores, so those tests pass weeks with copies of one real result.

import { beforeAll, describe, expect, it } from "vitest";
import type { Position } from "../../../shared/src/engine";
import type { FranchiseData, FranchiseState, PoolPlayer, SeasonResult, StoredPlayerLine, TeamId, TrainingEntry } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import {
  aiProjectPick,
  beginUserGame,
  completeCurrentUserGame,
  createFranchise,
  currentPlayers,
  currentProject,
  currentUserGame,
  depthChart,
  franchiseKit,
  gameSetup,
  openWeek,
  playerIndex,
  proposeTrade,
  recordDigest,
  restoreFranchise,
  rosterLimits,
  runDraft,
  seasonLine,
  setAutoDraft,
  setProject,
  simFranchiseGame,
  simFranchiseTo,
  simFranchiseWeek,
  starRatings,
  standings,
  stateKit,
  teamPool,
  teamSummary,
  trainingView,
  trainProject,
  trainWeek,
} from "../../src/franchise/index";
import { playerBoxScore } from "../../src/loop/player-box";
import { playGame } from "../../src/loop/play";
import type { GameRecord } from "../../src/loop/play";
import { sessionRecord } from "../../src/loop/session";
import { Rng } from "../../src/rng";
import { playSession, scriptedBot } from "../../../../test/m2/support";
import { evaluateTrade } from "./public-trade";
import { BUILD_A, OTHER_BUILDS } from "./spec-save-support";
import { loadFranchiseData, must } from "./support";

const SEED = 9902;
const USER: TeamId = "T00";
const LONG = 300_000;
let data: FranchiseData;
/** The same drafted league, with training on and without a training object. */
let on: FranchiseState;
let off: FranchiseState;
let template: SeasonResult;

function draft(training: boolean): FranchiseState {
  const made = must(createFranchise(data, { seed: SEED, userTeam: USER, standouts: true, ...(training ? { training } : {}) }));
  return must(runDraft(must(setAutoDraft(made, true)), data)).state;
}

const player = (s: FranchiseState, id: string): PoolPlayer => playerIndex(currentPlayers(s)).get(id) as PoolPlayer;
const rating = (s: FranchiseState, id: string, r: string): number => ((player(s, id).ratings as Record<string, number>)[r] ?? player(s, id).skills[r]) as number;
const first = (s: FranchiseState, position: Position, team = USER): string => (depthChart(s, data, team)[position][0] as { id: string }).id;
const log = (s: FranchiseState): readonly TrainingEntry[] => s.training?.log ?? [];
const mine = (s: FranchiseState): TrainingEntry[] => log(s).filter((e) => e.teamId === USER);
const code = (r: { ok: boolean; error?: { code: string } }): string | null => (r.ok ? null : (r.error as { code: string }).code);

/** The state with a drafted rating replaced, for a chosen start. */
function drafted(s: FranchiseState, id: string, ratings: Record<string, number>): FranchiseState {
  return {
    ...s,
    players: s.players.map((p) => {
      if (p.id !== id) return p;
      const pick = (have: Readonly<Record<string, number>>): Record<string, number> => Object.fromEntries(Object.entries(have).map(([k, v]) => [k, ratings[k] ?? v]));
      return { ...p, ratings: pick(p.ratings) as PoolPlayer["ratings"], skills: pick(p.skills) };
    }),
  };
}

/** The open week settled and passed: every game final, with a copy of one real result. */
function passWeek(s: FranchiseState): FranchiseState {
  const settled = trainWeek(s, data);
  const week = openWeek(settled);
  const results = settled.season.schedule.filter((g) => g.week === week).map((g) => ({ ...template, gameId: g.id, week: g.week, home: g.home, away: g.away }));
  return { ...settled, season: { ...settled.season, results: [...settled.season.results, ...results] } };
}

beforeAll(() => {
  data = loadFranchiseData();
  on = draft(true);
  off = draft(false);
  template = must(simFranchiseGame(off, data, (off.season.schedule[0] as { id: string }).id)).result;
}, LONG);

describe("T1.1: a session a week adds one point, ten a season", () => {
  it.each([
    [80, 10],
    [83, 7],
    [85, 5],
    [86, 4],
  ])("speed %i reaches 90 in week %i, with a drill chosen each week or only the first", (start, week) => {
    const wr = first(on, "WR");
    for (const everyWeek of [true, false]) {
      let s = must(setProject(drafted(on, wr, { speed: start, hands: 60 }), data, wr));
      for (let w = 1; w <= week; w++) {
        expect(rating(s, wr, "speed")).toBe(start + w - 1);
        if (everyWeek) s = must(trainProject(s, data, "speed"));
        s = passWeek(s);
      }
      expect(rating(s, wr, "speed")).toBe(90);
    }
  });

  it("speed 79 ends the season at 89, with the cap spent in week 10 and no session after", () => {
    const wr = first(on, "WR");
    let s = must(setProject(drafted(on, wr, { speed: 79, hands: 60 }), data, wr));
    while (openWeek(s) !== null) s = passWeek(s);
    expect(rating(s, wr, "speed")).toBe(89);
    expect(mine(s).map((e) => e.week)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(mine(s).every((e) => e.points === 1 && e.source === "training" && e.playerId === wr)).toBe(true);
  });

  it("the cap covers whoever gets the points", () => {
    const [wr, rb] = [first(on, "WR"), first(on, "RB")];
    let s = must(setProject(on, data, wr));
    for (let w = 1; w <= 4; w++) s = passWeek(s);
    s = must(setProject(s, data, rb));
    while (openWeek(s) !== null) s = passWeek(s);
    expect(mine(s).filter((e) => e.playerId === wr)).toHaveLength(4);
    expect(mine(s).filter((e) => e.playerId === rb)).toHaveLength(6);
  });
});

describe("T1.2: the same seed and choices give the same bytes, saved and loaded mid-week or not", () => {
  it(
    "two weeks played, a save and load after the first game of week 2",
    () => {
      const run = (reload: boolean): string => {
        let s = must(setProject(on, data, first(on, "WR")));
        s = must(trainProject(s, data, "hands"));
        s = must(simFranchiseWeek(s, data, { includeUser: true })).state;
        const other = s.season.schedule.find((g) => g.week === 2 && g.home !== USER && g.away !== USER);
        s = must(simFranchiseGame(s, data, (other as { id: string }).id)).state;
        if (reload) {
          const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(s)));
          if (!parsed.ok) throw new Error(parsed.message);
          s = must(restoreFranchise(parsed.state, data, BUILD_A)).state;
        }
        return JSON.stringify(must(simFranchiseWeek(s, data, { includeUser: true })).state);
      };
      const plain = run(false);
      expect(run(false)).toBe(plain);
      expect(run(true)).toBe(plain);
    },
    LONG,
  );
});

describe("T1.3: one session a week, and refusals change nothing", () => {
  it("a second choice replaces the first, and is measured from before it", () => {
    const wr = first(on, "WR");
    const s0 = must(setProject(on, data, wr));
    const s1 = must(trainProject(s0, data, "speed"));
    const s2 = must(trainProject(s1, data, "hands"));
    expect(rating(s2, wr, "speed")).toBe(rating(s0, wr, "speed"));
    expect(rating(s2, wr, "hands")).toBe(rating(s0, wr, "hands") + 1);
    expect(must(trainProject(s1, data, "speed"))).toEqual(s1);
    expect(mine(s2)).toHaveLength(1);
  });

  it("a week with no choice repeats the last drill once; the first time, the star rating closest to 90", () => {
    const wr = first(on, "WR");
    const start = drafted(on, wr, { speed: 70, hands: 84 });
    let s = passWeek(must(setProject(start, data, wr)));
    expect(mine(s)).toEqual([{ week: 1, teamId: USER, playerId: wr, rating: "hands", points: 1, source: "training" }]);
    s = passWeek(must(trainProject(s, data, "routeRunning")));
    const settled = trainWeek(s, data);
    expect(mine(settled).at(-1)).toMatchObject({ week: 3, rating: "routeRunning" });
    expect(trainWeek(settled, data)).toBe(settled);
  });

  it("switching projects takes back a week that can still change, and gives it to the new one", () => {
    const [wr, rb] = [first(on, "WR"), first(on, "RB")];
    const trained = must(trainProject(must(setProject(on, data, wr)), data, "speed"));
    const switched = must(setProject(trained, data, rb));
    expect(mine(switched)).toEqual([]);
    expect(mine(trainWeek(switched, data)).map((e) => e.playerId)).toEqual([rb]);
    expect(currentProject(must(setProject(switched, data, null)))).toBeNull();
  });

  it("an accepted trade of the project clears it; his points go with him and the week stays spent", () => {
    const partner = "T05";
    let s = on;
    let give = "";
    let get = "";
    // His best for their last at some position, until the AI accepts one.
    for (const p of ["WR", "RB", "DL", "CB", "TE"] as const) {
      give = first(on, p);
      get = (depthChart(on, data, partner)[p].at(-1) as { id: string }).id;
      s = must(trainProject(must(setProject(on, data, give)), data, (starRatings(data, p)[0] as string)));
      if (evaluateTrade(s, data, { partner, give: [give], get: [get] }).answer.code === "accepted") break;
    }
    const traded = proposeTrade(s, data, { partner, give: [give], get: [get] });
    expect(traded.answer.code).toBe("accepted");
    expect(currentProject(traded.state)).toBeNull();
    expect(log(traded.state)).toEqual(log(s));
    expect(player(traded.state, give)).toEqual(player(s, give));
    expect(trainingView(traded.state, data).tradedAway?.playerId).toBe(give);
    const next = first(traded.state, "RB");
    expect(code(trainProject(must(setProject(traded.state, data, next)), data, "speed"))).toBe("weekTrained");
  });

  it("refuses with a typed error, the state untouched", () => {
    const wr = first(on, "WR");
    const named = must(setProject(on, data, wr));
    const fresh = must(createFranchise(data, { seed: 1, userTeam: USER, training: true }));
    const refuse = (s: FranchiseState, act: (s: FranchiseState) => { ok: boolean; error?: { code: string } }, want: string): void => {
      const before = JSON.stringify(s);
      expect(code(act(s))).toBe(want);
      expect(JSON.stringify(s)).toBe(before);
    };
    const speed = (s: FranchiseState): ReturnType<typeof trainProject> => trainProject(s, data, "speed");
    refuse(fresh, (s) => setProject(s, data, (s.players[0] as PoolPlayer).id), "notRegularSeason");
    refuse(on, speed, "noProject");
    refuse(on, (s) => setProject(s, data, first(on, "WR", "T01")), "notYourPlayer");
    for (const p of ["QB", "OL", "LB", "P"] as const) refuse(on, (s) => setProject(s, data, first(on, p)), "noStarRating");
    refuse(named, (s) => trainProject(s, data, "ballSkills"), "ratingNotOffered");
    refuse(named, (s) => trainProject(s, data, "strength"), "ratingNotOffered");
    refuse(must(trainProject(drafted(named, wr, { speed: 99 }), data, "hands")), speed, "ratingAtMax");

    const g = on.season.schedule.find((x) => x.week === 1 && x.home !== USER && x.away !== USER) as { id: string };
    refuse(must(simFranchiseGame(named, data, g.id)).state, speed, "weekStarted");
    const begun = must(beginUserGame(named, data, BUILD_A)).state;
    refuse(begun, speed, "gameInProgress");
    refuse(begun, (s) => setProject(s, data, first(on, "RB")), "gameInProgress");

    let spent = named;
    for (let w = 1; w <= 10; w++) spent = passWeek(spent);
    refuse(spent, speed, "trainingCapReached");
  });

  it("the user's game starts with the week settled, and an abandoned one can still change the user's drill", () => {
    const wr = first(on, "WR");
    const begun = must(beginUserGame(must(setProject(on, data, wr)), data, BUILD_A));
    expect(mine(begun.state)).toHaveLength(1);
    const side = begun.game.side === "home" ? begun.game.setup.home : begun.game.setup.away;
    expect(side.pool.players.find((p) => p.id === wr)?.ratings).toEqual(player(begun.state, wr).ratings);
    expect(must(beginUserGame(begun.state, data, BUILD_A)).state).toBe(begun.state);
  });
});

describe("T1.5: AI teams", () => {
  it("each trains the starter whose best star rating under 90 is highest, 86 or lower, and stops at 90", () => {
    const want = new Map<TeamId, { playerId: string; rating: string; start: number } | null>();
    for (const t of on.teams) {
      if (t.id === USER) continue;
      let best: { playerId: string; rating: string; start: number } | null = null;
      for (const [p, limit] of Object.entries(rosterLimits(data)) as [Position, { min: number }][]) {
        for (const v of depthChart(on, data, t.id)[p].slice(0, limit.min)) {
          const under = starRatings(data, p).map((r) => ({ rating: r, start: rating(on, v.id, r) })).filter((x) => x.start < 90).sort((a, b) => b.start - a.start)[0];
          if (under === undefined || under.start > 86) continue;
          if (best === null || under.start > best.start || (under.start === best.start && v.id < best.playerId)) best = { playerId: v.id, ...under };
        }
      }
      want.set(t.id, best);
    }
    let s = on;
    while (openWeek(s) !== null) s = passWeek(s);
    expect(mine(s)).toEqual([]);
    for (const [team, pick] of want) {
      const entries = log(s).filter((e) => e.teamId === team);
      if (pick === null) continue;
      expect(new Set(entries.map((e) => `${e.playerId}/${e.rating}`))).toEqual(new Set([`${pick.playerId}/${pick.rating}`]));
      expect(entries).toHaveLength(Math.min(10, 90 - pick.start));
      expect(rating(s, pick.playerId, pick.rating)).toBe(Math.min(90, pick.start + 10));
    }
  });

  it("picks again when its project is traded away before 90, and not after", () => {
    const team = "T07";
    const { playerId } = aiProjectPick(on, data, team) as { playerId: string };
    const swap = (s: FranchiseState): FranchiseState => {
      const back = s.rosters["T08"]?.find((id) => player(s, id).position === player(s, playerId).position && id !== first(s, player(s, id).position, "T08")) as string;
      const move = (ids: readonly string[], a: string, b: string): string[] => ids.map((id) => (id === a ? b : id));
      return { ...s, rosters: { ...s.rosters, [team]: move(s.rosters[team] ?? [], playerId, back), T08: move(s.rosters["T08"] ?? [], back, playerId) } };
    };
    const early = trainWeek(swap(passWeek(on)), data);
    const again = log(early).filter((e) => e.teamId === team).at(-1);
    expect(again?.week).toBe(2);
    expect(again?.playerId).not.toBe(playerId);
    let late = on;
    for (let w = 1; w <= 12; w++) late = passWeek(late);
    const done = log(late).filter((e) => e.teamId === team);
    late = trainWeek(swap(late), data);
    expect(log(late).filter((e) => e.teamId === team)).toEqual(done);
  });
});

describe("T1.5: a project another team trained past 90", () => {
  it("is not trained again when he comes back", () => {
    const team = "T01";
    const { playerId, rating: r } = aiProjectPick(on, data, team) as { playerId: string; rating: string };
    let s = passWeek(on);
    // Another team takes him to 91 and he comes back: the log says so, the roster is as it was.
    const entries: TrainingEntry[] = Array.from({ length: 91 - rating(s, playerId, r) }, () => ({ week: 1, teamId: USER, playerId, rating: r, points: 1, source: "training" }));
    s = { ...s, training: { project: null, lines: [], log: [...log(s), ...entries] } };
    expect(rating(s, playerId, r)).toBe(91);
    const settled = trainWeek(s, data);
    expect(log(settled).length).toBeGreaterThan(log(s).length);
    expect(log(settled).filter((e) => e.teamId === team)).toHaveLength(1);
    expect(rating(settled, playerId, r)).toBe(91);
  });
});

describe("T1.6: without training, nothing changes", () => {
  it(
    "an old save loads, names no project and plays the same games; naming one starts every team",
    () => {
      expect(Object.hasOwn(off, "training")).toBe(false);
      const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(off)));
      if (!parsed.ok) throw new Error(parsed.message);
      const old = must(restoreFranchise(parsed.state, data, BUILD_A)).state;
      expect(currentPlayers(old)).toBe(old.players);
      expect(trainWeek(old, data)).toBe(old);
      expect(stateKit(old, data)).toBe(franchiseKit(data, off.settings));
      expect(stateKit(on, data)).not.toBe(stateKit(old, data));
      const played = must(simFranchiseWeek(old, data, { includeUser: true })).state;
      expect(Object.hasOwn(played, "training")).toBe(false);
      for (const r of played.season.results) {
        const g = off.season.schedule.find((x) => x.id === r.gameId) as (typeof off.season.schedule)[number];
        const setup = gameSetup(off, data, g);
        expect(recordDigest(playGame(setup, franchiseKit(data, off.settings), Rng.fromSeed(setup.seed)))).toBe(r.digest);
      }
      const named = trainWeek(must(setProject(played, data, first(played, "WR"))), data);
      expect(new Set(log(named).map((e) => e.week))).toEqual(new Set([2]));
      expect(new Set(log(named).map((e) => e.teamId)).size).toBeGreaterThan(20);
    },
    LONG,
  );
});

describe("save checks", () => {
  it("refuses a log that does not hang together, and keeps stored points under another cap", () => {
    const wr = first(on, "WR");
    const good = passWeek(must(setProject(on, data, wr)));
    const reason = (entry: Partial<TrainingEntry>, extra: readonly TrainingEntry[] = []): string => {
      const [head, ...rest] = mine(good);
      const s = { ...on, training: { project: wr, log: [{ ...(head as TrainingEntry), ...entry }, ...rest, ...extra], lines: [] } };
      const r = restoreFranchise(s, data, BUILD_A);
      return r.ok ? "" : r.error.code === "badSave" ? r.error.reason : r.error.code;
    };
    expect(reason({})).toBe("");
    expect(reason({ points: 40 })).toBe("");
    expect(reason({ playerId: "P9999" })).toMatch(/unknown player/);
    expect(reason({ teamId: "T99" })).toMatch(/unknown team/);
    expect(reason({ rating: "coverage" })).toMatch(/does not have/);
    expect(reason({ week: 2 })).toMatch(/after the open week 1/);
    expect(reason({}, [mine(good)[0] as TrainingEntry])).toMatch(/trained twice in week 1/);
    const other = restoreFranchise({ ...on, training: { project: first(on, "WR", "T01"), log: [], lines: [] } }, data, BUILD_A);
    expect(other.ok).toBe(false);
  });
});

describe("save checks against training.json", () => {
  it("refuses a broken rule under the build that wrote the save, and only warns under another", () => {
    const wr = first(on, "WR");
    let good = must(setProject(on, data, wr));
    for (let w = 1; w <= 12; w++) good = passWeek(good);
    const head = mine(good)[0] as TrainingEntry;
    const base: FranchiseState = { ...good, lastBuild: BUILD_A };
    const edit = (change: Partial<TrainingEntry>): FranchiseState => ({ ...base, training: { project: wr, lines: [], log: log(good).map((e) => (e === head ? { ...e, ...change } : e)) } });
    expect(must(restoreFranchise(base, data, BUILD_A)).warnings).toEqual([]);
    const eleven: TrainingEntry = { ...head, week: 11, playerId: first(on, "RB"), rating: "speed" };
    const bad: [FranchiseState, RegExp][] = [
      [edit({ points: 2 }), /adds 2 points, this build gives 1/],
      [edit({ rating: "strength" }), /may not train/],
      [{ ...base, training: { project: first(on, "OL"), log: log(good), lines: [] } }, /can't be one/],
      [{ ...base, training: { project: wr, log: [...log(good), eleven], lines: [] } }, /11 points, the cap is 10/],
    ];
    for (const [s, reason] of bad) {
      const same = restoreFranchise(s, data, BUILD_A);
      expect(same.ok ? "" : same.error.code === "badSave" ? same.error.reason : same.error.code).toMatch(reason);
      const other = must(restoreFranchise(s, data, OTHER_BUILDS.franchiseDataHash));
      expect(other.state).toEqual(s);
      expect(other.warnings.find((w) => w.check === "training")?.reason).toMatch(reason);
    }
  });
});

describe("trades read current ratings, and the createsNeed baseline drafted ones", () => {
  it("summaries and values move with training", () => {
    const wr = first(on, "WR");
    const s: FranchiseState = { ...on, training: { project: wr, lines: [], log: [{ week: 1, teamId: USER, playerId: wr, rating: "hands", points: 10, source: "training" }] } };
    const at = (x: FranchiseState): number => must(teamSummary(x, data, USER)).positions.WR.players.find((p) => p.id === wr)?.overall as number;
    expect(at(s)).toBeGreaterThan(at(on));
    const offer = { partner: "T05", give: [wr], get: [first(on, "WR", "T05")] };
    const value = (x: FranchiseState): number => evaluateTrade(x, data, offer).values?.partner.changes.find((c) => c.playerId === wr)?.after?.overall as number;
    expect(value(s)).toBe(at(s));
    // T05's kicker trained up: what T05 has now moves, the end-of-draft baseline it is judged against does not.
    const kicker = first(on, "K", "T05");
    const poor = depthChart(on, data, USER).K.at(-1)?.id as string;
    const star = first(on, "QB");
    const swapped = drafted(drafted(on, kicker, { kickPower: 88, kickAccuracy: 90 }), poor, { kickPower: 40, kickAccuracy: 40 });
    const kicks = drafted(swapped, star, { accuracy: 99, throwPower: 99, awareness: 99, agility: 99 });
    const up: FranchiseState = { ...kicks, training: { project: null, lines: [], log: [{ week: 1, teamId: "T05", playerId: kicker, rating: "kickPower", points: 5, source: "training" }] } };
    const need = (x: FranchiseState): { baseline: number; startersBefore: number } => {
      const { answer } = evaluateTrade(x, data, { partner: "T05", give: [star, poor], get: [depthChart(x, data, "T05").QB.at(-1)?.id as string, kicker] });
      if (answer.code !== "createsNeed" || !("baseline" in answer)) throw new Error(`expected createsNeed with its numbers, got ${answer.code}`);
      return answer;
    };
    expect(need(up).startersBefore).toBeGreaterThan(need(kicks).startersBefore);
    expect(need(up).baseline).toBe(need(kicks).baseline);
  });
});

/** The lines and star plays a record gives one side, worked out here from playerBoxScore and the events. */
function linesOf(record: GameRecord, side: "home" | "away"): Record<string, StoredPlayerLine> {
  const box = playerBoxScore(record, data.game.engine.rules).players;
  const stars = (id: string): number => record.events.filter((e) => e.t === "play" && e.standout?.player === id).length;
  return Object.fromEntries(Object.entries(box).filter(([, l]) => l.team === side).map(([id, l]) => [id, { ...l, starPlays: stars(id) }]));
}

describe("a whole season with training on", () => {
  let end: FranchiseState;
  let wr: string;
  /** Each of the user's games' lines, from a record this test plays or is handed. */
  const want = new Map<string, Record<string, StoredPlayerLine>>();
  const pools: { week: number; speed: number }[] = [];

  beforeAll(() => {
    // T00 makes the playoffs with this seed (asserted below), so its postseason games are covered.
    wr = first(on, "WR");
    let s = must(setProject(drafted(on, wr, { speed: 88, hands: 70 }), data, wr));
    let byHand = 0;
    while (s.phase !== "complete") {
      const settled = trainWeek(s, data);
      const cur = currentUserGame(settled, data);
      if (cur.ok && cur.value !== null) {
        const g = cur.value;
        const pool = teamPool(settled, data, USER);
        pools.push({ week: openWeek(s) ?? 99, speed: pool.players.find((p) => p.id === wr)?.ratings.speed as number });
        if (byHand < 2) {
          byHand++;
          const begun = must(beginUserGame(s, data, BUILD_A));
          const { session } = playSession(begun.game.setup, begun.game.kit, begun.game.side, scriptedBot(5 + byHand));
          const record = sessionRecord(session, begun.game.setup, begun.game.kit);
          want.set(g.gameId, linesOf(record, g.side));
          s = must(completeCurrentUserGame(begun.state, data, record));
        } else {
          const record = playGame(g.setup, g.kit, Rng.fromSeed(g.setup.seed));
          want.set(g.gameId, linesOf(record, g.side));
        }
      }
      s = must(simFranchiseWeek(s, data, { includeUser: true })).state;
    }
    end = s;
  }, LONG);

  it("T1.4: drafted ratings stay, the next game's pool holds the trained ones, results are untouched", () => {
    expect(end.players).toEqual(drafted(on, wr, { speed: 88, hands: 70 }).players);
    expect(pools.slice(0, 3)).toEqual([1, 2, 3].map((week) => ({ week, speed: 88 + week })));
    const g = end.season.schedule.find((x) => x.week === 1 && x.home !== USER && x.away !== USER) as { id: string };
    const early = must(simFranchiseTo(must(setProject(drafted(on, wr, { speed: 88, hands: 70 }), data, wr)), data, 2)).state;
    const same = (s: FranchiseState): SeasonResult | undefined => s.season.results.find((r) => r.gameId === g.id);
    expect(same(end)?.playedBy).toBe("sim");
    expect(same(end)).toEqual(same(early));
  });

  it("T2.1 and T2.2: the lines kept are the records' lines and star plays, sim, played and playoffs", () => {
    const kept = Object.fromEntries((end.training?.lines ?? []).map((g) => [g.gameId, g.players]));
    expect(kept).toEqual(Object.fromEntries(want));
    const finals = [...end.season.results, ...end.season.playoffs.results].filter((r) => r.home === USER || r.away === USER);
    expect(end.training?.lines.map((g) => g.gameId)).toEqual(finals.map((r) => r.gameId));
    expect(end.season.playoffs.results.filter((r) => r.home === USER || r.away === USER).length).toBeGreaterThan(0);
    expect(finals.filter((r) => r.playedBy === "user")).toHaveLength(2);
    expect(Object.values(kept).flatMap((p) => Object.values(p)).some((l) => l.starPlays > 0)).toBe(true);
  });

  it("the season line is the sum of his game lines, and the view agrees", () => {
    const lines = [...want.values()].map((p) => p[wr]).filter((l) => l !== undefined);
    const sum = (f: (l: StoredPlayerLine) => number | undefined): number => lines.reduce((t, l) => t + (f(l) ?? 0), 0);
    const season = seasonLine(end, wr);
    expect(season.games).toBe(lines.length);
    expect(season.starPlays).toBe(sum((l) => l.starPlays));
    expect(season.receiving?.yards).toBe(sum((l) => l.receiving?.yards));
    expect(season.receiving?.catches).toBe(sum((l) => l.receiving?.catches));
    expect(season.receiving?.long).toBe(Math.max(...lines.map((l) => l.receiving?.long ?? 0)));
    const p = first(on, "P");
    const punting = seasonLine(end, p).punting;
    expect(punting?.average).toBeCloseTo((punting?.yards as number) / (punting?.punts as number), 10);
    const view = trainingView(end, data).project;
    expect(view?.season).toEqual(season);
    expect(view?.games).toHaveLength(lines.length);
    expect(view?.linesSince).toBeNull();
    const made = end.training?.lines.find((g) => (g.players[wr]?.starPlays ?? 0) > 0);
    expect(view?.firstStarPlay.made?.gameId).toBe(made?.gameId);
  });

  it("the finished franchise saves and loads", () => {
    const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(end)));
    if (!parsed.ok) throw new Error(parsed.message);
    expect(must(restoreFranchise(parsed.state, data, BUILD_A)).state).toEqual(end);
    expect(code(setProject(end, data, first(end, "RB")))).toBe("notRegularSeason");
  });
});

describe("the playoffs", () => {
  it(
    "teams still in train, byes included; a team that is out is refused",
    () => {
      const s = must(simFranchiseTo(on, data, data.schedule.weeks + 1)).state;
      expect(s.phase).toBe("playoffs");
      const inField = new Set(s.season.playoffs.games.flatMap((g) => [g.home, g.away]));
      const named = (user: TeamId): FranchiseState => {
        const seat: FranchiseState = { ...s, settings: { ...s.settings, userTeam: user }, training: { project: null, log: [], lines: [] } };
        return must(setProject(seat, data, first(seat, "WR", user)));
      };
      const standing = new Set(trainWeek({ ...s, training: { project: null, log: [], lines: [] } }, data).training?.log.map((e) => e.teamId));
      const out = s.teams.map((t) => t.id).filter((t) => !standing.has(t) && t !== USER && !inField.has(t));
      expect(out.length).toBeGreaterThan(0);
      expect(code(trainProject(named(out[0] as TeamId), data, "speed"))).toBe("teamEliminated");
      expect(code(trainProject(named([...inField][0] as TeamId), data, "speed"))).toBeNull();
      // One seed per conference has a bye and is not in a game yet.
      const byes = [...standing].filter((t) => !inField.has(t));
      const seeded = new Set(must(standings(s, data)).conferences.map((c) => c.seeds[0]?.teamId));
      expect(byes.length).toBeGreaterThan(0);
      for (const t of byes) expect(seeded.has(t)).toBe(true);
      expect(code(trainProject(named(byes[0] as TeamId), data, "speed"))).toBeNull();
      const after = must(simFranchiseWeek(s, data, { includeUser: true })).state;
      const lost = after.season.playoffs.results.map((r) => (r.score.home > r.score.away ? r.away : r.home))[0] as TeamId;
      const loser = { ...after, settings: { ...after.settings, userTeam: lost }, training: { project: null, log: [], lines: [] } };
      expect(code(trainProject(must(setProject(loser, data, first(loser, "WR", lost))), data, "speed"))).toBe("teamEliminated");
    },
    LONG,
  );
});

describe("the view", () => {
  it(
    "trainings left: the cap or the weeks still to come, whichever is smaller, and none once the team is out",
    () => {
      const left = (s: FranchiseState): number => trainingView(s, data).trainingsLeft;
      expect(left(on)).toBe(data.training.teamSeasonCap);
      const s = must(simFranchiseTo(on, data, data.schedule.weeks + 1)).state;
      const seat = (user: TeamId): FranchiseState => ({ ...s, settings: { ...s.settings, userTeam: user }, training: { project: null, log: [], lines: [] } });
      const seeds = new Set(must(standings(s, data)).conferences.flatMap((c) => c.seeds.map((x) => x.teamId)));
      const rounds = data.playoffs.rounds.length;
      expect(rounds).toBeLessThan(data.training.teamSeasonCap);
      // Nothing is spent, so only the weeks to the title game are left to a team still in.
      const alive = seat([...seeds][0] as TeamId);
      const last = Math.max(0, left(alive));
      expect(last).toBeGreaterThan(0);
      expect(last).toBeLessThan(data.training.teamSeasonCap);
      expect(left(must(trainProject(must(setProject(alive, data, first(alive, "WR", alive.settings.userTeam))), data, "speed")))).toBe(last - 1);
      expect(left(seat(s.teams.map((t) => t.id).find((t) => !seeds.has(t)) as TeamId))).toBe(0);
    },
    LONG,
  );

  it("counts down, and says when 90 is out of reach", () => {
    const wr = first(on, "WR");
    const s = must(setProject(drafted(on, wr, { speed: 80, hands: 60 }), data, wr));
    const v = trainingView(s, data);
    expect(v).toMatchObject({ on: true, starThreshold: 90, cap: 10, trainingsLeft: 10, week: 1, tradedAway: null });
    expect(v.project?.star).toEqual({ rating: "speed", value: 80, trainingsToGo: 10, reachable: true });
    expect(v.project?.ifNotChosen).toBe("speed");
    const [speed, hands] = v.project?.choices ?? [];
    expect(speed).toEqual({ rating: "speed", star: true, from: 80, to: 81, chosen: false, putsStarOutOfReach: false, blocked: null });
    expect(hands?.putsStarOutOfReach).toBe(true);
    const t = trainingView(must(trainProject(s, data, "hands")), data);
    expect(t.project?.star).toMatchObject({ trainingsToGo: 10, reachable: false });
    expect(t.project?.choices[0]).toMatchObject({ from: 80, to: 81, chosen: false });
    expect(t.project?.choices[1]).toMatchObject({ from: 60, to: 61, chosen: true });
    expect(t.sessions).toEqual([{ week: 1, playerId: wr, name: player(on, wr).name, rating: "hands", from: 60, to: 61 }]);
    const star = trainingView(must(setProject(drafted(on, wr, { speed: 91 }), data, wr)), data).project?.star;
    expect(star).toEqual({ rating: "speed", value: 91, trainingsToGo: 0, reachable: true });
    expect(v.candidates.filter((c) => c.star === null).every((c) => ["QB", "OL", "LB", "P"].includes(c.position))).toBe(true);
    expect(v.candidates.filter((c) => c.position === "QB").every((c) => c.star === null)).toBe(true);
    expect(trainingView(off, data)).toMatchObject({ on: false, project: null });
  });

  it("the first star play seen is the one in the game in progress, then the played game's", () => {
    const wr = first(on, "WR");
    const s = must(setProject(on, data, wr));
    const star = { t: "play", standout: { player: wr } };
    const live = { gameId: "g", events: [{ t: "play" }, star, star] } as unknown as Parameters<typeof trainingView>[2];
    expect(trainingView(s, data, live).project?.firstStarPlay).toEqual({ made: null, shown: { gameId: "g", event: 1 } });
    expect(trainingView(s, data).project?.firstStarPlay).toEqual({ made: null, shown: null });
  });
});
