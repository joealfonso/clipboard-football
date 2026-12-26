// Spec-derived tests for M5 milestone B, rotation and stamina, sim side
// (docs/specs/m5-rosters-systems.md: "Rules for every milestone", section B criteria B1 to B6, and
// B7, B8, "Level of play", and the stamina parts of "Save change"; docs/DECISIONS.md, M5 milestone B,
// for the scaled slot shares).
//
// B2 here is a small version (1 league, 128 games, slots that at least 8 teams have, tolerance
// 0.03); the full one (8 leagues) is test/franchise/spec-m5-rotation.heavy.test.ts. Level of play is
// checked on the same games here (within 0.75 points a position) and there (within 0.5).

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, TeamId } from "../../../shared/src/franchise";
import { ROTATING_POSITIONS } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import {
  beginUserGame,
  completeCurrentUserGame,
  createFranchise,
  evaluateTrade,
  overall,
  positionPlan,
  rotationLineup,
  teamSummary,
  type OutHook,
  currentUserGame,
  franchiseKit,
  gameLineup,
  gameSetup,
  moveUpDepth,
  playFranchiseGame,
  playWithLineup,
  playoffKit,
  recordDigest,
  recordUserGameLog,
  restoreFranchise,
  rotationData,
  setDepthOrder,
  simFranchiseGame,
  simFranchiseTo,
  simFranchiseWeek,
  simGame,
  slotShares,
  teamDepth,
  tiredPoints,
} from "../../src/franchise";
import { gamePlayers, playGame, recordOf, startGame, stepGame, type GameSetup } from "../../src/loop/play";
import { replaySession, type LineupHook } from "../../src/loop/session";
import { Rng } from "../../src/rng";
import type { Players } from "../../src/engine/resolve";
import { scriptedBot } from "../../../../test/m2/support";
import { playAndLevel, sized, type Level, allStamina, count, DEFENSE, drafted, drive, lineupCheck, onFieldOf, recordFor, rosterData, satStarters, tally, twoPointBot, withoutRoster, type SlotTally } from "./spec-m5-rotation-support";
import { finishRound, fixtureSeason, endSeason, openPlayoffGames, F_SEED } from "./spec-playoffs-support";
import { BUILD_A, load, OTHER_BUILDS } from "./spec-save-support";
import { deepFreeze, errorCode, POSITIONS, roundTrip, shippedData, SPEC_MIN, value } from "./spec-support";
import type { Position } from "./spec-support";
import { userGameIn } from "./spec-weeks-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

/** Not a tuning seed (those are 100001 and up). */
const SEED = 7801;
const USER: TeamId = "T08";
const B2_GAMES = 128;
const B2_TOLERANCE = 0.03;
const B2_MIN_TEAMS = 8;
/** Level of play, rating points a position, 1 league and 128 games. Set before the first run. */
const LEVEL_TOLERANCE = 0.75;

let data: FranchiseData;
/** Rotation and depth on. */
let on: FranchiseState;
/** The same franchise as one from before M5. */
let old: FranchiseState;
let userGame: string;

beforeAll(() => {
  data = rosterData();
  on = deepFreeze(drafted(data, SEED, USER, { depth: true, rotation: true }));
  old = deepFreeze(drafted(data, SEED, USER));
  userGame = userGameIn(on, 1) as string;
});

const gameOf = (state: FranchiseState, id: string): FranchiseState["season"]["schedule"][number] => state.season.schedule.find((g) => g.id === id) as FranchiseState["season"]["schedule"][number];
const todayRecord = (state: FranchiseState, id: string) => {
  const setup = gameSetup(state, data, gameOf(state, id));
  return playGame(setup, franchiseKit(data, state.settings), Rng.fromSeed(setup.seed));
};
const simmed = (state: FranchiseState, id: string) => playFranchiseGame(state, data, gameSetup(state, data, gameOf(state, id)), franchiseKit(data, state.settings));
const json = JSON.stringify;

// ---------------------------------------------------------------- switches and stamina

describe("switches: rotation off or absent is today's game", () => {
  it("creation: the same league and draft with rotation on; stamina stored only when it is on", () => {
    expect(on.settings.roster).toEqual({ depth: true, rotation: true, injuries: false });
    expect(on.players).toEqual(old.players);
    expect(on.rosters).toEqual(old.rosters);
    expect(on.season.schedule).toEqual(old.season.schedule);
    expect("stamina" in old).toBe(false);
    const depthOnly = value(createFranchise(data, { seed: SEED, userTeam: USER, roster: { depth: true } }));
    expect("stamina" in depthOnly).toBe(false);
    const opts = { seed: SEED, userTeam: USER } as const;
    expect(json(value(createFranchise(data, { ...opts, roster: { rotation: false } })))).toBe(json(value(createFranchise(data, opts))));
    // Without rotation the two files are not needed.
    expect(json(value(createFranchise(shippedData(), opts)))).toBe(json(value(createFranchise(data, opts))));
  });

  it("stamina: a whole number 0 to 99 for every pool player, fixed by the seed, spread out", () => {
    const stamina = on.stamina as Record<string, number>;
    expect(Object.keys(stamina).sort()).toEqual(on.players.map((p) => p.id).sort());
    const xs = Object.values(stamina);
    expect(xs.every((x) => Number.isInteger(x) && x >= 0 && x <= 99)).toBe(true);
    expect(xs.filter((x) => x >= 80).length).toBeGreaterThan(20);
    expect(xs.filter((x) => x <= 20).length).toBeGreaterThan(20);
    const again = value(createFranchise(data, { seed: SEED, userTeam: "T00", roster: { rotation: true } }));
    expect(again.stamina).toEqual(on.stamina);
    const other = value(createFranchise(data, { seed: SEED + 1, userTeam: USER, roster: { rotation: true } }));
    expect(other.stamina).not.toEqual(on.stamina);
  });

  it("simmed games with the switch off or absent are playGame's, with or without the roster files", () => {
    const off: FranchiseState = { ...on, settings: { ...on.settings, roster: { depth: true, rotation: false, injuries: false } } };
    const games = on.season.schedule.filter((g) => g.week === 1).slice(0, 4);
    for (const state of [old, off, withoutRoster(on)]) {
      for (const d of [data, shippedData()]) {
        for (const g of games) {
          const got = value(simFranchiseGame(deepFreeze({ ...state }), d, g.id)).result;
          expect(got.digest, g.id).toBe(recordDigest(todayRecord(state, g.id)));
        }
      }
    }
    expect(gameLineup(off, data, gameSetup(off, data, gameOf(off, userGame)), franchiseKit(data, off.settings))).toBeUndefined();
    expect(value(currentUserGame(off, data))?.lineup).toBeUndefined();
    expect(value(currentUserGame(old, data))?.lineup).toBeUndefined();
    expect(value(currentUserGame(on, data))?.lineup).toBeDefined();
  });

  it("switched on it is not today's game (the control)", () => {
    expect(recordDigest(simmed(on, userGame))).not.toBe(recordDigest(todayRecord(on, userGame)));
    expect(value(simFranchiseGame(on, data, userGame)).result.digest).toBe(recordDigest(simmed(on, userGame)));
  });
});

// ---------------------------------------------------------------- B1 and the session hook

describe("B1: a do-nothing lineup is playGame; the session takes the hook", () => {
  const nothing = (setup: GameSetup, kit = franchiseKit(data, old.settings)): LineupHook => {
    const players = gamePlayers(setup, kit.data);
    return () => players;
  };

  it("playWithLineup with a do-nothing lineup gives playGame's record", () => {
    const kit = franchiseKit(data, old.settings);
    for (const g of old.season.schedule.slice(0, 3)) {
      const setup = gameSetup(old, data, g);
      expect(json(playWithLineup(setup, kit, Rng.fromSeed(setup.seed), nothing(setup)))).toBe(json(playGame(setup, kit, Rng.fromSeed(setup.seed))));
    }
  });

  it("a session with no hook and one with a do-nothing hook ask and record the same", () => {
    const { setup, kit, side } = value(beginUserGame(old, data, BUILD_A)).game;
    const plain = drive(setup, kit, side, undefined, scriptedBot(3));
    const hooked = drive(setup, kit, side, nothing(setup, kit), scriptedBot(3));
    expect(json(hooked.asked.map((a) => a.request))).toBe(json(plain.asked.map((a) => a.request)));
    expect(json(recordFor(hooked.session, setup, kit))).toBe(json(recordFor(plain.session, setup, kit)));
  });

  it("the hook is what plays and what is shown, through start, answer and replay", () => {
    const { setup, kit, side } = value(beginUserGame(old, data, BUILD_A)).game;
    const base = gamePlayers(setup, kit.data);
    const [qb1, qb2] = base[side].players.filter((p) => p.position === "QB");
    // The user's first two quarterbacks swapped.
    const swapped = base[side].players.map((p) => (p === qb1 ? qb2 : p === qb2 ? qb1 : p)) as typeof base.home.players;
    const hook: LineupHook = () => ({ ...base, [side]: { ...base[side], players: swapped } });
    const live = drive(setup, kit, side, hook, scriptedBot(3));
    const record = recordFor(live.session, setup, kit);
    const shown = live.asked.flatMap((a) => ("lineups" in a.request && a.request.lineups !== undefined && a.request.kind !== "defenseCall" ? Object.values(a.request.lineups as Record<string, { QB?: readonly string[] }>) : []));
    expect(shown.length).toBeGreaterThan(30);
    expect(new Set(shown.flatMap((l) => l.QB ?? []))).toEqual(new Set([qb2?.id]));
    const snapped = record.events.flatMap((e) => (e.t === "play" ? [...(onFieldOf(e)?.offense.QB ?? []), ...(onFieldOf(e)?.defense.QB ?? [])] : []));
    expect(snapped).toContain(qb2?.id);
    expect(snapped).not.toContain(qb1?.id);
    const replayed = replaySession(setup, kit, side, live.session.inputs, hook);
    expect(json(replayed)).toBe(json(live.session));
  });

  it("with rotation on, a session with no human seat is the simmed game", () => {
    const setup = gameSetup(on, data, gameOf(on, userGame));
    const kit = franchiseKit(data, on.settings);
    const s = drive(setup, kit, null, gameLineup(on, data, setup, kit), scriptedBot(1));
    expect(s.asked).toHaveLength(0);
    expect(json(recordFor(s.session, setup, kit))).toBe(json(simmed(on, userGame)));
  });
});

// ---------------------------------------------------------------- B4

/** Plays the user's open game with rotation and checks what was shown against what snapped. */
function userGameCheck(state: FranchiseState, seed: number) {
  const begun = value(beginUserGame(state, data, BUILD_A));
  const { setup, kit, side, lineup } = begun.game;
  expect(lineup).toBeDefined();
  const played = drive(setup, kit, side, lineup, twoPointBot(seed));
  const record = recordFor(played.session, setup, kit);
  return { begun, side, record, asked: played.asked, check: lineupCheck(data, record, played.asked), session: played.session };
}

describe("B4: the lineup shown is the lineup that snaps", () => {
  it("every call request of whole user games, tries and two-point tries included", () => {
    let twoPoint = 0;
    let tries = 0;
    let state: FranchiseState = on;
    for (let i = 0; i < 3; i++) {
      const g = userGameCheck(state, 5 + i);
      expect(g.check.problems).toEqual([]);
      expect(g.check.compared.offenseCall).toBeGreaterThan(30);
      expect(g.check.compared.defenseCall).toBeGreaterThan(30);
      twoPoint += g.check.twoPoint;
      tries += g.check.compared.try ?? 0;
      // Rotation really changed who was shown: one formation, more than one lineup.
      const shown = g.asked.flatMap((a) => (a.request.kind === "offenseCall" ? [json((a.request.lineups as Record<string, unknown>).shotgun)] : []));
      expect(new Set(shown).size).toBeGreaterThan(5);
      const mine = gameOf(state, g.begun.game.gameId);
      expect(satStarters(state, data, mine, g.record).problems).toEqual([]);
      state = deepFreeze(value(completeCurrentUserGame(g.begun.state, data, g.record)));
      state = deepFreeze(value(simFranchiseWeek(state, data)).state);
      // Skip a bye.
      while (value(currentUserGame(state, data)) === null) state = deepFreeze(value(simFranchiseWeek(state, data)).state);
    }
    expect(tries).toBeGreaterThan(0);
    expect(twoPoint).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- B5

describe("B5: save and load mid-game; week results don't depend on order", () => {
  it("the user's game saved part way, early and late, ends in the same record", () => {
    const whole = userGameCheck(on, 5);
    const full = json(whole.record);
    const total = whole.asked.length;
    for (const cut of [3, Math.floor(total / 2), total - 5]) {
      const b = value(beginUserGame(on, data, BUILD_A));
      const bot = twoPointBot(5);
      const part = drive(b.game.setup, b.game.kit, b.game.side, b.game.lineup, bot, undefined, cut);
      const loaded = load(value(recordUserGameLog(b.state, part.session.inputs)), data, BUILD_A);
      expect(loaded.userGame).toBe("kept");
      expect(loaded.state.stamina).toEqual(on.stamina);
      const again = value(beginUserGame(loaded.state, data, BUILD_A));
      const { setup, kit, side, lineup } = again.game;
      const resumed = replaySession(setup, kit, side, again.log, lineup);
      expect(json(resumed.request)).toBe(json(part.session.request));
      const rest = drive(setup, kit, side, lineup, bot, resumed);
      const record = recordFor(rest.session, setup, kit);
      expect(json(record), `cut at ${cut} of ${total}`).toBe(full);
      const handed = value(completeCurrentUserGame(again.state, data, record));
      expect(handed.season.results.find((r) => r.gameId === again.game.gameId)?.digest).toBe(recordDigest(whole.record));
    }
  });

  it("a week simmed forwards, backwards or at once gives the same results", () => {
    const ids = on.season.schedule.filter((g) => g.week === 1).map((g) => g.id);
    const run = (order: readonly string[]) => order.reduce((s, id) => value(simFranchiseGame(s, data, id)).state, on as FranchiseState);
    const sorted = (s: FranchiseState) => json([...s.season.results].sort((a, b) => (a.gameId < b.gameId ? -1 : 1)));
    const forwards = sorted(run(ids));
    expect(sorted(run([...ids].reverse()))).toBe(forwards);
    expect(sorted(value(simFranchiseWeek(on, data, { includeUser: true })).state)).toBe(forwards);
  });
});

// ---------------------------------------------------------------- playoffs and the title game

describe("playoffs and the title game rotate too", () => {
  it("the user's playoff games to the title game: simmed with rotation, shown lineups match, QB, K and P never sit", () => {
    const base = drafted(data, F_SEED, USER, { rotation: true, depth: true });
    let state = endSeason(fixtureSeason(base, data), data, franchiseKit(data, base.settings));
    const title = data.playoffs.rounds.length + 1;
    const checkRound = (s: FranchiseState) => {
      const mine = openPlayoffGames(s).find((g) => g.home === USER || g.away === USER);
      expect(mine, "the user's team is still in").toBeDefined();
      const game = mine as NonNullable<typeof mine>;
      const kit = playoffKit(data, franchiseKit(data, s.settings), game);
      const setup = gameSetup(s, data, game, "postseason");
      const record = playFranchiseGame(s, data, setup, kit);
      expect(value(simFranchiseGame(s, data, game.id)).result.digest).toBe(recordDigest(record));
      expect(recordDigest(record)).not.toBe(recordDigest(playGame(setup, kit, Rng.fromSeed(setup.seed))));
      expect(satStarters(s, data, game, record).problems).toEqual([]);
      const g = userGameCheck(s, 9);
      expect(g.check.problems, `round ${game.round}`).toEqual([]);
      expect(g.check.compared.offenseCall).toBeGreaterThan(30);
      expect(g.check.compared.defenseCall).toBeGreaterThan(30);
      expect(satStarters(s, data, game, g.record).problems).toEqual([]);
    };
    // Round 1, then on to the title game with the user's team winning.
    checkRound(state);
    for (let round = 1; round < title; round++) {
      const open = openPlayoffGames(state);
      const real = open.find((g) => g.home !== USER && g.away !== USER) as (typeof open)[number];
      state = finishRound(state, data, franchiseKit(data, state.settings), (g) => (g.away === USER ? g.away : g.home), real.id);
    }
    expect(openPlayoffGames(state).map((g) => g.round)).toEqual([title]);
    checkRound(state);
    // The title game handed in ends the season.
    const g = userGameCheck(state, 9);
    expect(value(completeCurrentUserGame(g.begun.state, data, g.record)).phase).toBe("complete");
  });
});

// ---------------------------------------------------------------- B2 (small) and B3

describe("B2 (small) and B3: who plays how much", () => {
  /** Filled by B2's games. */
  const level: Level = new Map();

  it(`B2: over ${B2_GAMES} games each depth slot's mean share is within ${B2_TOLERANCE} of target; QB, K, P never sit`, () => {
    const slots = new Map<string, SlotTally>();
    const checked = { QB: 0, K: 0, P: 0 };
    const kit = franchiseKit(data, on.settings);
    for (const g of on.season.schedule.slice(0, B2_GAMES)) {
      const record = playAndLevel(on, data, g, kit, level);
      tally(slots, on, data, g, record);
      const sat = satStarters(on, data, g, record);
      expect(sat.problems).toEqual([]);
      for (const p of ["QB", "K", "P"] as const) checked[p] += sat.checked[p];
    }
    expect(Math.min(checked.QB, checked.K, checked.P)).toBeGreaterThan(500);
    const measured = [...slots].filter(([, t]) => t.teams.size >= B2_MIN_TEAMS);
    for (const p of ROTATING_POSITIONS) expect(measured.filter(([k]) => k.replace(/\d+$/, "") === p).length, p).toBeGreaterThanOrEqual(3);
    const off = measured.filter(([, t]) => Math.abs(t.got - t.target) / t.n > B2_TOLERANCE).map(([k, t]) => `${k}: ${(t.got / t.n).toFixed(3)} target ${(t.target / t.n).toFixed(3)}`);
    expect(off).toEqual([]);
  });

  it(`level of play: over the same games each position's mean on-field engine rating is within ${LEVEL_TOLERANCE} of no rotation`, () => {
    const changes = [...level].map(([p, l]) => ({ p, change: l.sum / l.n, n: l.n }));
    expect(changes).toHaveLength(8);
    expect(Math.min(...changes.map((c) => c.n))).toBeGreaterThan(5000);
    expect(changes.filter((c) => Math.abs(c.change) > LEVEL_TOLERANCE)).toEqual([]);
  });

  it("B3: in one slot, the men with stamina 90 play more than the men with 10, either side of the slot share", () => {
    // One slot a position (the first whose share is well inside 0 to 1), so the positions don't
    // push each other; everyone else at 50. Half the teams get 90 there and half 10.
    const rotation = value(rotationData(data));
    const slotOf = new Map(
      ROTATING_POSITIONS.flatMap((p) => {
        const i = slotShares(rotation, p, teamDepth(on, data, "T00")[p].order.length).findIndex((x) => x >= 0.25 && x <= 0.85);
        return i < 0 ? [] : [[p, i] as const];
      }),
    );
    expect(slotOf.size).toBeGreaterThanOrEqual(5);
    const high = new Set(on.teams.filter((_, i) => i % 2 === 0).map((t) => t.id));
    const stamina: Record<string, number> = { ...allStamina(on, 50).stamina };
    for (const t of on.teams) {
      const depth = teamDepth(on, data, t.id);
      for (const [p, i] of slotOf) stamina[depth[p].order[i] as string] = high.has(t.id) ? 90 : 10;
    }
    const state = deepFreeze({ ...on, stamina });
    const groups = { high: new Map<string, SlotTally>(), low: new Map<string, SlotTally>() };
    for (const g of on.season.schedule.slice(0, 48)) {
      const record = simmed(state, g.id);
      for (const id of [g.home, g.away]) tally(high.has(id) ? groups.high : groups.low, state, data, g, record, id);
    }
    for (const [p, i] of slotOf) {
      const key = `${p}${i + 1}`;
      const [h, l] = [groups.high.get(key) as SlotTally, groups.low.get(key) as SlotTally];
      expect(h.got / h.n, `${key} stamina 90 against 10`).toBeGreaterThan(l.got / l.n);
      expect(h.got / h.n, `${key} stamina 90 against his slot`).toBeGreaterThan(h.target / h.n);
      expect(l.got / l.n, `${key} stamina 10 against his slot`).toBeLessThan(l.target / l.n);
    }
  });
});

// ---------------------------------------------------------------- the user's depth order

describe("the user's depth order decides who gets starter snaps", () => {
  const worstFirst = (state: FranchiseState): FranchiseState => {
    let s = state;
    for (const p of POSITIONS) {
      const order = teamDepth(s, data, USER)[p].order;
      if (order.length > 1) s = value(setDepthOrder(s, data, p, [...order].reverse()));
    }
    return s;
  };

  it("reversed order, everyone at stamina 50: each listed slot gets that slot's share over the user's season", () => {
    const state = deepFreeze(worstFirst(allStamina(on, 50)));
    const mine = on.season.schedule.filter((g) => g.home === USER || g.away === USER);
    expect(mine.length).toBeGreaterThanOrEqual(16);
    const slots = new Map<string, SlotTally>();
    for (const g of mine) {
      const record = simmed(state, g.id);
      tally(slots, state, data, g, record, USER);
      expect(satStarters(state, data, g, record).problems).toEqual([]);
    }
    // One team, about 1,100 snaps a side: 0.06 is about four standard errors.
    const off = [...slots].filter(([, t]) => Math.abs(t.got - t.target) / t.n > 0.06).map(([k, t]) => `${k}: ${(t.got / t.n).toFixed(3)} target ${(t.target / t.n).toFixed(3)}`);
    expect(off).toEqual([]);
    for (const p of ["RB", "TE", "WR", "DL"] as const) expect(teamDepth(state, data, USER)[p].order[0]).not.toBe(teamDepth(on, data, USER)[p].order[0]);
  });

  it("a backup quarterback moved up takes every quarterback snap", () => {
    const [starter, backup] = teamDepth(on, data, USER).QB.order as [string, string];
    const state = deepFreeze(value(moveUpDepth(on, data, "QB", backup)));
    const { played } = count(simmed(state, userGame));
    expect(played.get(backup) ?? 0).toBeGreaterThan(30);
    expect(played.get(starter) ?? 0).toBe(0);
  });
});

// ---------------------------------------------------------------- exactly enough men

describe("positions with exactly the needed number of men", () => {
  it("every snap still fields the formation and package in full, with no error", () => {
    const byId = new Map(on.players.map((p) => [p.id, p]));
    const rosters = Object.fromEntries(
      Object.entries(on.rosters).map(([team, ids]) => {
        const have: Partial<Record<Position, number>> = {};
        return [team, ids.filter((id) => {
          const p = (byId.get(id) as (typeof on.players)[number]).position;
          have[p] = (have[p] ?? 0) + 1;
          return (have[p] as number) <= SPEC_MIN[p];
        })];
      }),
    );
    const state = deepFreeze({ ...on, rosters } as FranchiseState);
    const personnel = data.game.engine.personnel;
    const problems: string[] = [];
    let snaps = 0;
    for (const g of state.season.schedule.slice(0, 8)) {
      for (const e of simmed(state, g.id).events) {
        if (e.t !== "play" || e.defense === null) continue;
        const field = onFieldOf(e);
        const formation = (e.offense as { formation?: string }).formation;
        if (field === undefined || formation === undefined) continue;
        snaps++;
        const want = { ...personnel.offense[formation], ...personnel.packages[personnel.presetPackage[e.defense] as string] } as Partial<Record<Position, number>>;
        for (const p of POSITIONS) {
          const ids = (DEFENSE.has(p) ? field.defense[p] : field.offense[p]) ?? [];
          if (ids.length !== (want[p] ?? 0) || new Set(ids).size !== ids.length) problems.push(`${g.id} ${formation} ${p}: ${ids.join()} wanted ${want[p] ?? 0}`);
        }
      }
    }
    expect(snaps).toBeGreaterThan(500);
    expect(problems.slice(0, 5)).toEqual([]);
  });
});

// ---------------------------------------------------------------- B6

describe("B6: the tired dip", () => {
  it("tiredPoints: nothing before snap 30 + stamina / 3, then up to 3 points, more stamina never worse", () => {
    const { play } = value(rotationData(data));
    for (const stamina of [0, 30, 50, 99]) {
      const start = 30 + stamina / 3;
      let last = 0;
      for (let n = 0; n <= 120; n++) {
        const points = tiredPoints(n, stamina, play);
        if (n < start) expect(points).toBe(0);
        expect(Number.isInteger(points)).toBe(true);
        expect(points).toBeGreaterThanOrEqual(last);
        expect(points).toBeLessThanOrEqual(3);
        expect(points).toBeGreaterThanOrEqual(tiredPoints(n, stamina === 99 ? 99 : stamina + 1, play));
        last = points;
      }
      expect(tiredPoints(Math.ceil(start) + 10, stamina, play)).toBeGreaterThanOrEqual(1);
      expect(tiredPoints(Math.ceil(start) + 40, stamina, play)).toBe(3);
    }
  });

  it("over games: card ratings are the setup's, engine ratings dip, and the mean change on the field is 0 within 0.03", () => {
    const kit = franchiseKit(data, on.settings);
    const before = json(on.players);
    let sum = 0;
    let n = 0;
    let dipped = 0;
    const cardProblems: string[] = [];
    for (const g of on.season.schedule.slice(0, 64)) {
      const setup = gameSetup(on, data, g);
      const hook = gameLineup(on, data, setup, kit) as LineupHook;
      const base = gamePlayers(setup, kit.data);
      const ratings = { home: new Map(base.home.players.map((p) => [p.id, p])), away: new Map(base.away.players.map((p) => [p.id, p])) };
      const rng = Rng.fromSeed(setup.seed);
      let run = startGame(setup, kit.data, rng);
      while (run.state.phase !== "final") {
        const players = hook(run);
        for (const side of ["home", "away"] as const) {
          const cards = players.cards?.[side];
          const byId = new Map(cards?.players.map((p) => [p.id, p]));
          if (setup[side].pool.players.some((p) => json(byId.get(p.id)?.ratings) !== json(p.ratings) || json(byId.get(p.id)?.skills) !== json(p.skills))) cardProblems.push(`${g.id} ${side}`);
        }
        const length = run.events.length;
        run = stepGame(run, setup, kit, players, rng);
        const snap = count({ ...recordOf(run, setup, kit.data), events: run.events.slice(length) });
        for (const side of ["home", "away"] as const) {
          for (const p of players[side].players) {
            if (!snap.played.has(p.id)) continue;
            const was = ratings[side].get(p.id) as (typeof p);
            const keys = Object.keys(p.ratings) as (keyof typeof p.ratings)[];
            // The league-wide level offset (spec B, Level of play; ruling 2026-12-25) is its own thing, so it is taken out: this is the tired dip alone.
            const level = (data.rosterPlay?.level as Readonly<Record<string, Readonly<Record<string, number>>>> | undefined)?.[p.position] ?? {};
            const change = keys.reduce((a, k) => a + p.ratings[k] - was.ratings[k] - (level[k] ?? 0), 0) / keys.length;
            sum += change;
            n++;
            if (change <= -0.5) dipped++;
          }
        }
      }
    }
    expect(cardProblems.slice(0, 3)).toEqual([]);
    expect(json(on.players)).toBe(before);
    expect(n).toBeGreaterThan(100_000);
    expect(dipped / n).toBeGreaterThan(0.02);
    expect(Math.abs(sum / n)).toBeLessThan(0.03);
  });
});

// ---------------------------------------------------------------- level of play

describe("level of play: one offset a position, engine ratings only", () => {
  it("at kickoff every man at a position, on both teams and in every game, has moved by the same points on each rating", () => {
    const kit = franchiseKit(data, on.settings);
    const moves = new Map<string, number>();
    const problems: string[] = [];
    let moved = 0;
    for (const g of on.season.schedule.slice(0, 8)) {
      const setup = gameSetup(on, data, g);
      const hook = gameLineup(on, data, setup, kit) as LineupHook;
      const players = hook(startGame(setup, kit.data, Rng.fromSeed(setup.seed)));
      const base = gamePlayers(setup, kit.data);
      for (const side of ["home", "away"] as const) {
        const was = new Map(base[side].players.map((p) => [p.id, p]));
        expect(players[side].players).toHaveLength(base[side].players.length);
        expect(players.cards?.[side]).toEqual(setup[side].pool);
        for (const p of players[side].players) {
          const b = was.get(p.id) as typeof p;
          const before: Readonly<Record<string, number>> = { ...b.ratings, ...b.skills };
          for (const [r, v] of Object.entries({ ...p.ratings, ...p.skills } as Record<string, number>)) {
            const key = `${p.position} ${r}`;
            const d = v - (before[r] as number);
            if (Math.abs(d) > 0.5) moved++;
            const first = moves.get(key);
            if (first === undefined) moves.set(key, d);
            else if (Math.abs(first - d) > 1e-9) problems.push(`${g.id} ${side} ${p.id} ${key}: ${d}, others ${first}`);
          }
        }
      }
    }
    expect(problems.slice(0, 5)).toEqual([]);
    expect(moved).toBeGreaterThan(0);
  });

  it("cards, overalls, team views and who is a 90 are what they are without rotation, after games too; trade answers are the same with depth alone", () => {
    const after = value(simFranchiseWeek(on, data)).state;
    const overallsOf = (s: FranchiseState) => s.players.map((p) => [p.id, overall(p, data.overallWeights)] as const);
    const ninety = (s: FranchiseState) => overallsOf(s).filter(([, o]) => o >= 90);
    expect(ninety(old).length).toBeGreaterThan(0);
    for (const state of [on, after]) {
      expect(state.players).toEqual(old.players);
      expect(overallsOf(state)).toEqual(overallsOf(old));
      expect(ninety(state)).toEqual(ninety(old));
      for (const t of old.teams) expect(value(teamSummary(state, data, t.id))).toEqual(value(teamSummary(old, data, t.id)));
    }
    const mine = value(teamSummary(old, data, USER)).positions;
    // Trade values read rotation (M5 milestone D), so this claim is for depth on alone.
    const depthOnly: FranchiseState = { ...old, settings: { ...old.settings, roster: { depth: true, rotation: false, injuries: false } } };
    let offers = 0;
    for (const t of old.teams) {
      if (t.id === USER) continue;
      const theirs = value(teamSummary(old, data, t.id)).positions;
      for (const p of POSITIONS) {
        const offer = { partner: t.id, give: [(mine[p].players[0] as { id: string }).id], get: [(theirs[p].players.at(-1) as { id: string }).id] };
        expect(evaluateTrade(depthOnly, data, offer)).toEqual(evaluateTrade(old, data, offer));
        offers++;
      }
    }
    expect(offers).toBeGreaterThan(300);
  });
});

// ---------------------------------------------------------------- B7

describe("B7: every roster size from the engine's minimum to the maximum", () => {
  const GAMES = 24;
  const sizes = () => Math.max(...ROTATING_POSITIONS.map((p) => data.roster.positions[p].max - SPEC_MIN[p]));

  it(`each man's share is within 0.05 of his slot's at that size (all stamina 50; ${GAMES} games a size)`, () => {
    const rotation = value(rotationData(data));
    const seen = new Set<string>();
    const off: string[] = [];
    for (let extra = 0; extra <= sizes(); extra++) {
      const state = deepFreeze(sized(allStamina(on, 50), data, extra));
      const slots = new Map<string, SlotTally>();
      for (const g of on.season.schedule.slice(0, GAMES)) tally(slots, state, data, g, simmed(state, g.id));
      for (const p of ROTATING_POSITIONS) {
        const men = Math.min(SPEC_MIN[p] + extra, data.roster.positions[p].max);
        expect(teamDepth(state, data, "T00")[p].order).toHaveLength(men);
        seen.add(`${p} ${men}`);
        slotShares(rotation, p, men).forEach((target, i) => {
          const t = slots.get(`${p}${i + 1}`) as SlotTally;
          if (Math.abs(t.got / t.n - target) > 0.05) off.push(`${p} with ${men}, man ${i + 1}: ${(t.got / t.n).toFixed(3)} target ${target.toFixed(3)}`);
        });
      }
    }
    for (const p of ROTATING_POSITIONS) for (let n = SPEC_MIN[p]; n <= data.roster.positions[p].max; n++) expect(seen.has(`${p} ${n}`), `${p} ${n}`).toBe(true);
    expect([...new Set(off)]).toEqual([]);
  });

  it("stamina still moves the plan's shares at every size with more men than the common formations field", () => {
    // Most of a position on the field on at least a tenth of snaps (the engine's usual formations).
    const usual: Record<string, number> = { RB: 1, WR: 3, TE: 2, OL: 5, DL: 4, LB: 3, CB: 3, S: 2 };
    const rotation = value(rotationData(data));
    const stuck: string[] = [];
    let checked = 0;
    for (const p of ROTATING_POSITIONS) {
      for (let men = Math.max(SPEC_MIN[p], (usual[p] as number) + 1); men <= data.roster.positions[p].max; men++) {
        slotShares(rotation, p, men).forEach((target, i) => {
          if (target < 0.05 || target > 0.9) return;
          const at = (x: number) => positionPlan(rotation, p, Array.from({ length: men }, (_, j) => (j === i ? x : 50))).share[i] as number;
          checked++;
          if (!(at(90) > at(50) && at(50) > at(10))) stuck.push(`${p} with ${men}, man ${i + 1}: ${at(10).toFixed(3)} ${at(50).toFixed(3)} ${at(90).toFixed(3)}`);
        });
      }
    }
    expect(checked).toBeGreaterThan(40);
    expect(stuck).toEqual([]);
  });

  it("and in games at the engine's minimum, where the bench is thinnest, stamina 90 plays more than 10", () => {
    const state0 = sized(allStamina(on, 50), data, 0);
    const rotation = value(rotationData(data));
    // RB has one man at the minimum, so no share to move.
    const slotOf = new Map(
      ROTATING_POSITIONS.filter((p) => p !== "RB").map((p) => {
        const shares = slotShares(rotation, p, SPEC_MIN[p]);
        const i = shares.findIndex((x) => x >= 0.05 && x <= 0.85);
        return [p, i] as const;
      }),
    );
    expect([...slotOf.values()].every((i) => i >= 0)).toBe(true);
    const high = new Set(on.teams.filter((_, i) => i % 2 === 0).map((t) => t.id));
    const stamina: Record<string, number> = { ...state0.stamina };
    for (const t of on.teams) {
      const depth = teamDepth(state0, data, t.id);
      for (const [p, i] of slotOf) stamina[depth[p].order[i] as string] = high.has(t.id) ? 90 : 10;
    }
    const state = deepFreeze({ ...state0, stamina });
    const groups = { high: new Map<string, SlotTally>(), low: new Map<string, SlotTally>() };
    // The whole season: the sixth lineman's stamina is worth only about 0.014 of the snaps.
    for (const g of on.season.schedule) {
      const record = simmed(state, g.id);
      for (const id of [g.home, g.away]) tally(high.has(id) ? groups.high : groups.low, state, data, g, record, id);
    }
    const share = (m: Map<string, SlotTally>, k: string) => (m.get(k) as SlotTally).got / (m.get(k) as SlotTally).n;
    const flat = [...slotOf].map(([p, i]) => `${p}${i + 1}`).filter((k) => !(share(groups.high, k) > share(groups.low, k))).map((k) => `${k}: 90 ${share(groups.high, k).toFixed(3)}, 10 ${share(groups.low, k).toFixed(3)}`);
    expect(flat).toEqual([]);
  });
});

// ---------------------------------------------------------------- B8

describe("B8: a man out mid-game (OutHook) moves no other position", () => {
  const rig = () => {
    const rotation = value(rotationData(data));
    const kit = franchiseKit(data, on.settings);
    const setup = gameSetup(on, data, gameOf(on, userGame));
    const base = gamePlayers(setup, kit.data);
    const hook = (out?: OutHook) => rotationLineup(setup.seed, base, rotation, on, out);
    return { kit, setup, base, hook };
  };
  const roomOf = (players: Players, side: "home" | "away", p: Position) => players[side].players.filter((x) => x.position === p);

  it("every other room on both teams is unchanged while he is out, and everything once he is back", () => {
    const { kit, setup, base, hook } = rig();
    let ball = 0;
    const gone = () => Math.floor(ball / 8) % 2 === 1;
    const cases = (["home", "away"] as const).flatMap((side) =>
      (["QB", ...ROTATING_POSITIONS] as Position[]).flatMap((p) => {
        const men = roomOf(base, side, p);
        const who = p === "QB" ? [men[0]] : [men[0], men[1]];
        return who.map((man) => {
          const id = (man as (typeof men)[number]).id;
          return { side, p, id, hook: hook(() => new Set(gone() ? [id] : [])) };
        });
      }),
    );
    const never = hook();
    const problems: string[] = [];
    const rng = Rng.fromSeed(setup.seed);
    let run = startGame(setup, kit.data, rng);
    let returns = 0;
    for (; run.state.phase !== "final"; ball++) {
      const full = never(run);
      if (ball > 0 && ball % 16 === 0) returns++;
      for (const c of cases) {
        const got = c.hook(run);
        for (const side of ["home", "away"] as const) {
          for (const p of POSITIONS) {
            const want = roomOf(full, side, p);
            const have = roomOf(got, side, p);
            if (gone() && side === c.side && p === c.p) {
              if (have.some((x) => x.id === c.id) || have.length !== want.length - 1) problems.push(`ball ${ball}: ${c.id} not taken out`);
            } else if (json(have) !== json(want)) problems.push(`ball ${ball}, ${c.id} ${gone() ? "out" : "back"}: ${side} ${p} is ${have.map((x) => x.id).join()}, without him leaving ${want.map((x) => x.id).join()}`);
          }
        }
      }
      expect(problems.slice(0, 5)).toEqual([]);
      run = stepGame(run, setup, kit, full, rng);
    }
    expect(returns).toBeGreaterThan(5);
    expect(cases).toHaveLength(34);
  });

  it("with every room cut to the engine's minimum, starters first, every unit still takes the field in full", () => {
    const { kit, setup, base, hook } = rig();
    const out = new Set(
      (["home", "away"] as const).flatMap((side) =>
        ROTATING_POSITIONS.flatMap((p) => {
          const men = roomOf(base, side, p);
          return men.slice(0, men.length - SPEC_MIN[p]).map((x) => x.id);
        }),
      ),
    );
    expect(out.size).toBeGreaterThan(20);
    const personnel = data.game.engine.personnel;
    // Cut at kickoff, and cut part way through.
    for (const from of [0, 60]) {
      const record = playWithLineup(setup, kit, Rng.fromSeed(setup.seed), hook((run) => (run.inputs >= from ? out : new Set())));
      const problems: string[] = [];
      let scrimmage = 0;
      let kicks = 0;
      let seen = 0;
      for (const e of record.events) {
        if (e.t !== "play") continue;
        const field = onFieldOf(e);
        const formation = (e.offense as { formation?: string }).formation;
        if (field === undefined) continue;
        seen++;
        // Until the cut has certainly happened (an event is at least an input), skip.
        if (from > 0 && seen <= from) continue;
        const onIds = [...Object.values(field.offense), ...Object.values(field.defense)].flat() as string[];
        if (onIds.some((id) => out.has(id))) problems.push(`${e.play.kind}: a man who is out is on the field`);
        let want: Partial<Record<Position, number>> | undefined;
        let got: Partial<Record<Position, number>> = {};
        const sizes = (s: typeof field.offense) => Object.fromEntries(Object.entries(s).map(([p, ids]) => [p, (ids as readonly string[]).length]));
        if (formation !== undefined && e.defense !== null) {
          scrimmage++;
          want = { ...personnel.offense[formation], ...personnel.packages[personnel.presetPackage[e.defense] as string] };
          got = { ...sizes(field.offense), ...sizes(field.defense) };
        } else if (e.play.kind in personnel.kick) {
          kicks++;
          want = (personnel.kick as Record<string, Partial<Record<Position, number>>>)[e.play.kind];
          got = sizes(field.offense);
        }
        if (want === undefined) continue;
        for (const p of POSITIONS) if ((got[p] ?? 0) !== (want[p] ?? 0)) problems.push(`${e.play.kind} ${formation ?? ""} ${p}: ${got[p] ?? 0} on the field, wanted ${want[p] ?? 0}`);
      }
      expect(scrimmage).toBeGreaterThan(40);
      expect(kicks).toBeGreaterThan(5);
      expect(problems.slice(0, 5), `cut from input ${from}`).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------- refusals

describe("missing data files and bad stamina are refused, state unchanged", () => {
  const without = (...keys: ("snapShares" | "rosterPlay")[]): FranchiseData => Object.fromEntries(Object.entries(data).filter(([k]) => !(keys as string[]).includes(k))) as unknown as FranchiseData;

  it("every way to create, load or play a rotation franchise answers rosterDataMissing", () => {
    const state = deepFreeze(roundTrip(on));
    const before = json(state);
    for (const bare of [without("snapShares"), without("rosterPlay"), without("snapShares", "rosterPlay")]) {
      expect(errorCode(createFranchise(bare, { seed: SEED, userTeam: USER, roster: { rotation: true } }))).toBe("rosterDataMissing");
      expect(errorCode(restoreFranchise(state, bare, BUILD_A))).toBe("rosterDataMissing");
      expect(errorCode(currentUserGame(state, bare))).toBe("rosterDataMissing");
      expect(errorCode(beginUserGame(state, bare, BUILD_A))).toBe("rosterDataMissing");
      expect(errorCode(simFranchiseGame(state, bare, userGame))).toBe("rosterDataMissing");
      expect(errorCode(simGame(state, bare, franchiseKit(bare, state.settings), userGame))).toBe("rosterDataMissing");
      expect(errorCode(simFranchiseWeek(state, bare, { includeUser: true }))).toBe("rosterDataMissing");
      expect(errorCode(simFranchiseTo(state, bare, 3))).toBe("rosterDataMissing");
    }
    expect(json(state)).toBe(before);
  });

  it("loading refuses a rotation franchise with missing or bad stamina, under any build", () => {
    const id = (on.players[7] as { id: string }).id;
    type Raw = Record<string, unknown> & { stamina?: Record<string, unknown> };
    const cases: [string, (s: Raw) => void][] = [
      ["no stamina at all", (s) => void delete s.stamina],
      ["one player without", (s) => void delete (s.stamina as Record<string, unknown>)[id]],
      ["below 0", (s) => void ((s.stamina as Record<string, unknown>)[id] = -1)],
      ["above 99", (s) => void ((s.stamina as Record<string, unknown>)[id] = 100)],
      ["not whole", (s) => void ((s.stamina as Record<string, unknown>)[id] = 50.5)],
      ["a string", (s) => void ((s.stamina as Record<string, unknown>)[id] = "50")],
      ["null", (s) => void ((s.stamina as Record<string, unknown>)[id] = null)],
      ["an unknown player", (s) => void ((s.stamina as Record<string, unknown>)["nobody"] = 50)],
    ];
    for (const [name, edit] of cases) {
      const raw = roundTrip(on) as unknown as Raw;
      edit(raw);
      const before = json(raw);
      const parsed = parseFranchiseSave(raw);
      if (parsed.ok) {
        for (const build of [BUILD_A, OTHER_BUILDS.codeHash]) expect(errorCode(restoreFranchise(parsed.state, data, build)), name).toBe("badSave");
      } else expect(typeof parsed.message, name).toBe("string");
      expect(json(raw), name).toBe(before);
    }
    // The controls: the untouched save loads, its stamina as stored; an off franchise needs none.
    expect(load(on, data, BUILD_A).state).toEqual(on);
    expect(load(old, data, BUILD_A).state).toEqual(old);
    expect(load(old, shippedData(), BUILD_A).state).toEqual(old);
  });
});
