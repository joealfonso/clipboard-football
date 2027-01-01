// Spec-derived tests for M5 milestone C, injuries, sim side (docs/specs/m5-rosters-systems.md:
// "Rules for every milestone", section C criteria C1 to C7, the injury parts of "Save change", the
// edge cases, and the "starter out" half of A6). Who is out is read from the on-field lists of the
// records, never from the module that decides it (see spec-m5-injuries-support.ts).
//
// C1 and C7 over 20 seasons are in test/franchise/spec-m5-injuries.heavy.test.ts. Here they are
// smaller: one season to the champion with every rate x4 (C1: each position within 25% of x4 fitted,
// all positions within 8%, same-game return within 8 points; set before the first run), and C7 on one
// team's games. PR 53's training project is not in the build, so franchise/project.ts is mocked.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, InjuryNotice, PlayerInjury, TeamId } from "../../../shared/src/franchise";
import { INJURY_POSITIONS } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import {
  expectedSnapShares,
  beginUserGame,
  completeCurrentUserGame,
  createFranchise,
  currentUserGame,
  franchiseKit,
  gameInjuryNotices,
  gameLineup,
  gameSetup,
  gamesLeft,
  mostGames,
  playFranchiseGame,
  proposeTrade,
  recordDigest,
  recordUserGameLog,
  restoreFranchise,
  setDepthOrder,
  simFranchiseGame,
  simFranchiseWeek,
  teamDepth,
  teamHurt,
  teamSummary,
} from "../../src/franchise";
import { gamePlayers, playGame, startGame, stepGame, type GameRecord, type GameSetup } from "../../src/loop/play";
import { replaySession, type LineupHook } from "../../src/loop/session";
import { Rng } from "../../src/rng";
import { scriptedBot } from "../../../../test/m2/support";
import {
  ALL_ON,
  best,
  countRates,
  draftedWith,
  injuryBundle,
  leftByPlayer,
  missing,
  newRates,
  noInjuries,
  noticeProblems,
  onPlay,
  orderOf,
  outProblems,
  plays,
  playWeek,
  rateReport,
  room,
  SNAP_KINDS,
  storedProblems,
  timesRates,
  withRates,
  fieldFor,
  type Played,
} from "./spec-m5-injuries-support";
import { evaluateTrade } from "./public-trade";
import { allStamina, drive, recordFor } from "./spec-m5-rotation-support";
import { acceptedOffer, BUILD_A, load, OTHER_BUILDS } from "./spec-save-support";
import { specBaseline } from "./spec-trades-support";
import { deepFreeze, errorCode, POSITIONS, roundTrip, shippedData, SPEC_MIN, specOverall, value } from "./spec-support";
import type { Position } from "./spec-support";
import { userGameIn } from "./spec-weeks-support";

const spy = vi.hoisted(() => ({ records: [] as unknown[], project: null as string | null }));

vi.mock("../../src/loop/play", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../src/loop/play")>();
  return {
    ...actual,
    recordOf: (...args: Parameters<typeof actual.recordOf>) => {
      const record = actual.recordOf(...args);
      spy.records.push(record);
      return record;
    },
  };
});
/** PR 53's seam: the user's training project. */
vi.mock("../../src/franchise/project", () => ({ trainingProject: () => spy.project }));

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const SEED = 7901;
const USER: TeamId = "T08";
const RATE_UP = 4;
const json = JSON.stringify;
const records = spy.records as GameRecord[];

let data: FranchiseData;
/** Every switch on, week 1 open. */
let on: FranchiseState;
let userGame: string;

beforeAll(() => {
  data = injuryBundle();
  on = deepFreeze(draftedWith(data, SEED, ALL_ON, USER));
  userGame = userGameIn(on, 1) as string;
});

const gameOf = (state: FranchiseState, id: string) => state.season.schedule.find((g) => g.id === id) as FranchiseState["season"]["schedule"][number];
const setupFor = (state: FranchiseState, d: FranchiseData, id: string): GameSetup => gameSetup(state, d, gameOf(state, id));
const simmed = (state: FranchiseState, d: FranchiseData, id: string): { record: GameRecord; notices: InjuryNotice[]; setup: GameSetup } => {
  const setup = setupFor(state, d, id);
  const kit = franchiseKit(d, state.settings);
  const record = playFranchiseGame(state, d, setup, kit);
  return { setup, record, notices: value(gameInjuryNotices(state, d, setup, kit, record)) };
};
const injuriesOf = (s: FranchiseState): readonly PlayerInjury[] => s.injuries ?? [];
const switched = (s: FranchiseState, roster: Partial<NonNullable<FranchiseState["settings"]["roster"]>>): FranchiseState => ({
  ...s,
  settings: { ...s.settings, roster: { depth: false, rotation: false, injuries: false, ...roster } },
});

/** The users' next game whatever the week: skips a bye. */
function nextUserGame(state: FranchiseState, d: FranchiseData): FranchiseState {
  let s = state;
  while (value(currentUserGame(s, d)) === null) s = value(simFranchiseWeek(s, d)).state;
  return s;
}

/** Puts injuries in by hand against the week's games already final. */
function hurtBy(state: FranchiseState, week: number, list: readonly (readonly [string, number])[]): FranchiseState {
  const teamOf = new Map(Object.entries(state.rosters).flatMap(([t, ids]) => ids.map((id) => [id, t] as const)));
  const injuries = list.map(([playerId, gamesOut]) => {
    const team = teamOf.get(playerId) as string;
    const g = state.season.schedule.find((x) => x.week === week && (x.home === team || x.away === team));
    if (g === undefined) throw new Error(`${team} has no game in week ${week}`);
    return { playerId, gameId: g.id, week, gamesOut };
  });
  return { ...state, injuries };
}

// ---------------------------------------------------------------- C2

describe("C2: a quarterback hurt on play N is out on N+1 and the backup is in", () => {
  it("never coming back: one snap each down the depth chart, then the starter plays hurt, 8 points down, cards unchanged", () => {
    const d = withRates(data, (r, p) => (p === "QB" ? missing(1000, 0, 1) : { ...r, injuriesPer1000Snaps: 0 }));
    const state = deepFreeze(switched(on, { injuries: true }));
    const { record, notices, setup } = simmed(state, d, userGame);
    for (const side of ["home", "away"] as const) {
      const qbs = best(state, d, gameOf(state, userGame)[side], "QB");
      const snapped = plays(record).filter(({ e }) => SNAP_KINDS.has(e.play.kind) && e.before.possession === side);
      const order = snapped.map(({ e }) => (fieldFor(e, side)?.QB as readonly string[])[0]);
      expect(order.slice(0, qbs.length), side).toEqual(qbs);
      expect([...new Set(order.slice(qbs.length))], side).toEqual([qbs[0]]);
      const mine = notices.filter((n) => n.kind === "hurt" && n.side === side);
      expect(mine.slice(0, qbs.length).map((n) => [n.play, n.left?.playerId])).toEqual(qbs.map((id, k) => [snapped[k]?.i, id]));
      expect(mine.slice(0, qbs.length - 1).map((n) => n.cameIn?.playerId)).toEqual(qbs.slice(1));
    }
    // Ratings on the dead balls after every quarterback is hurt.
    const kit = franchiseKit(d, state.settings);
    const hook = gameLineup(state, d, setup, kit) as LineupHook;
    const base = gamePlayers(setup, kit.data);
    const rng = Rng.fromSeed(setup.seed);
    let run = startGame(setup, kit.data, rng);
    let checked = 0;
    const homeQbs = best(state, d, gameOf(state, userGame).home, "QB");
    while (run.state.phase !== "final") {
      const players = hook(run);
      expect(players.cards?.home).toEqual(setup.home.pool);
      const snaps = run.events.filter((e) => e.t === "play" && SNAP_KINDS.has(e.play.kind) && e.before.possession === "home").length;
      if (snaps >= homeQbs.length) {
        const now = players.home.players.find((p) => p.position === "QB") as (typeof base.home.players)[number];
        const was = base.home.players.find((p) => p.id === now.id) as typeof now;
        expect(now.id).toBe(homeQbs[0]);
        for (const [r, v] of Object.entries({ ...now.ratings, ...now.skills })) expect(v, r).toBe(({ ...was.ratings, ...was.skills } as Record<string, number>)[r]! - 8);
        checked++;
      }
      run = stepGame(run, setup, kit, players, rng);
    }
    expect(checked).toBeGreaterThan(50);
    expect(state.players).toEqual(on.players);
    // Every man hurt and not back is stored for one game, the longer absence if twice.
    const stored = value(simFranchiseGame(state, d, userGame)).state.injuries ?? [];
    expect(stored.every((i) => i.gamesOut === 1 && i.gameId === userGame && i.week === 1)).toBe(true);
    expect(new Set(stored.map((i) => i.playerId)).has(homeQbs[0] as string)).toBe(true);
  });

  it("coming back: out for the next 4 dead balls with the backup in, then in again", () => {
    // Only quarterbacks get hurt, 30 per 1,000 snaps, and all of them come back. With the switch for
    // rotation off, the backup on the field means the starter was hurt on the quarterback snap before.
    const d = withRates(data, (r, p) => (p === "QB" ? missing(30, 1, 0) : { ...r, injuriesPer1000Snaps: 0 }));
    const state = deepFreeze(switched(on, { injuries: true }));
    let windows = 0;
    let backupSeen = 0;
    const problems: string[] = [];
    for (const g of on.season.schedule.slice(0, 24)) {
      const { record, notices } = simmed(state, d, g.id);
      const all = plays(record);
      for (const side of ["home", "away"] as const) {
        const [qb1, qb2] = best(state, d, g[side], "QB") as [string, string];
        const qbAt = (k: number) => (fieldFor((all[k] as (typeof all)[number]).e, side)?.QB ?? [])[0];
        let last = -1;
        let clear = -1;
        for (let k = 0; k < all.length; k++) {
          const qb = qbAt(k);
          if (qb === undefined) continue;
          if (qb !== qb1 && last >= 0 && qbAt(last) === qb1 && last > clear) {
            // QB1 was hurt on play `last`: play N.
            const n = last;
            windows++;
            clear = n + 4;
            if (qb !== qb2) problems.push(`${g.id} ${side}: ${qb} replaces the starter, not ${qb2}`);
            for (let j = n + 1; j <= n + 4 && j < all.length; j++) {
              if (qbAt(j) === qb2) backupSeen++;
              // The backup can be hurt too; with every other quarterback hurt the starter has to play.
              if (onPlay((all[j] as (typeof all)[number]).e, qb1) && notices.filter((x) => x.kind === "hurt" && x.side === side && x.play > (all[n] as (typeof all)[number]).i && x.play < (all[j] as (typeof all)[number]).i).length < best(state, d, g[side], "QB").length - 1) {
                problems.push(`${g.id} ${side}: starter on ${j - n} dead balls after he was hurt`);
              }
            }
            const again = all.findIndex((_, j) => j > n + 4 && qbAt(j) !== undefined);
            if (again >= 0 && qbAt(again) !== qb1) problems.push(`${g.id} ${side}: starter not back at dead ball ${again - n}`);
            const hurt = notices.find((x) => x.kind === "hurt" && x.play === (all[n] as (typeof all)[number]).i && x.left?.playerId === qb1);
            if (hurt?.cameIn?.playerId !== qb2) problems.push(`${g.id} ${side}: no notice of ${qb1} out and ${qb2} in at play ${n}`);
            const other = notices.some((x) => x.kind === "hurt" && x.side === side && x.position === "QB" && x.play > (all[n] as (typeof all)[number]).i && x.play <= (all[Math.min(n + 4, all.length - 1)] as (typeof all)[number]).i);
            // With the backup hurt too, the starter is already playing (hurt): nothing to come back from.
            const back = notices.find((x) => x.kind === "back" && x.cameIn?.playerId === qb1 && x.play > (all[n] as (typeof all)[number]).i);
            if (!other && all[n + 5] !== undefined && back?.play !== (all[n + 4] as (typeof all)[number]).i) problems.push(`${g.id} ${side}: back notice at ${back?.play}, four dead balls after is ${(all[n + 4] as (typeof all)[number]).i}`);
          }
          last = k;
        }
      }
      // Nothing that was only a same-game injury is stored.
      if (g.week === 1) expect(value(simFranchiseGame(state, d, g.id)).state.injuries ?? []).toEqual([]);
    }
    expect(windows).toBeGreaterThan(15);
    expect(backupSeen).toBeGreaterThan(15);
    expect(problems.slice(0, 5)).toEqual([]);
  });

  it("done for the season: stored past any season, shown out for the season, on no field again", () => {
    const d = withRates(data, (r, p) => (p === "QB" ? missing(1000, 0, "season") : { ...r, injuriesPer1000Snaps: 0 }));
    const state = switched(on, { injuries: true });
    const after = value(simFranchiseGame(state, d, userGame)).state;
    const [qb1] = best(state, d, USER, "QB") as [string];
    const mine = injuriesOf(after).find((i) => i.playerId === qb1) as PlayerInjury;
    expect(mine.gamesOut).toBeGreaterThanOrEqual(mostGames(d));
    expect(mostGames(d)).toBe(17 + data.playoffs.rounds.length + 1);
    const shown = value(teamHurt(after, d, USER)).find((h) => h.playerId === qb1);
    expect(shown?.outForSeason).toBe(true);
  });
});

// ---------------------------------------------------------------- C3

describe("C3: played, replayed and simmed give the same injuries", () => {
  it("with rotation and without", () => {
    const d = timesRates(data, 8);
    for (const state of [on, deepFreeze(switched(on, { injuries: true }))]) {
      const b = value(beginUserGame(state, d, BUILD_A));
      const { setup, kit, side, lineup } = b.game;
      const played = drive(setup, kit, side, lineup, scriptedBot(3));
      const record = recordFor(played.session, setup, kit);
      const handed = value(completeCurrentUserGame(b.state, d, record));
      expect(injuriesOf(handed).length).toBeGreaterThan(0);
      const replayed = recordFor(replaySession(setup, kit, side, played.session.inputs, lineup), setup, kit);
      expect(json(value(completeCurrentUserGame(b.state, d, replayed)).injuries)).toBe(json(handed.injuries));
      // Rebuilt from the record alone, after a JSON round trip.
      expect(json(value(completeCurrentUserGame(b.state, d, roundTrip(record))).injuries)).toBe(json(handed.injuries));
      // No human seat is the simmed game, and it stores the same.
      const none = drive(setup, kit, null, lineup, scriptedBot(3));
      const noHuman = value(completeCurrentUserGame(b.state, d, recordFor(none.session, setup, kit)));
      const sim = value(simFranchiseGame(state, d, userGame)).state;
      expect(json(noHuman.injuries)).toBe(json(sim.injuries));
      // The session's notices part way are the start of the whole game's.
      const half = drive(setup, kit, side, lineup, scriptedBot(3), undefined, Math.floor(played.asked.length / 2));
      const sofar = value(gameInjuryNotices(state, d, setup, kit, half.session.run as NonNullable<typeof half.session.run>));
      const whole = value(gameInjuryNotices(state, d, setup, kit, record));
      const same = (n: InjuryNotice) => json([n.kind, n.play, n.side, n.position, n.left, n.kind === "back" ? n.cameIn : null]);
      expect(sofar.length).toBeGreaterThan(0);
      expect(sofar.map(same)).toEqual(whole.slice(0, sofar.length).map(same));
    }
  });

  it("a week simmed forwards, backwards or at once stores the same injuries", () => {
    const d = timesRates(data, 4);
    const ids = on.season.schedule.filter((g) => g.week === 1).map((g) => g.id);
    const run = (order: readonly string[]) => order.reduce((s, id) => value(simFranchiseGame(s, d, id)).state, on as FranchiseState);
    const forwards = run(ids).injuries;
    expect((forwards ?? []).length).toBeGreaterThan(5);
    expect(json(run([...ids].reverse()).injuries)).toBe(json(forwards));
    expect(json(value(simFranchiseWeek(on, d, { includeUser: true })).state.injuries)).toBe(json(forwards));
  });
});

// ---------------------------------------------------------------- C1, C4, C6, notices: one season

describe("one season to the champion, rates x4 (C1 small, C4, C6, notices)", () => {
  let d: FranchiseData;
  const games: Played[] = [];
  let midway: FranchiseState;
  let done: FranchiseState;

  beforeAll(() => {
    d = timesRates(data, RATE_UP);
    let state: FranchiseState = on;
    while (state.phase !== "complete") {
      const step = playWeek(state, d, records);
      games.push(...step.games);
      state = step.state;
      if (midway === undefined && step.games[0] !== undefined && orderOf(state, step.games[0].game.id) === 14) midway = state;
    }
    done = state;
  }, 300_000);

  it(`C1 (small): injuries per 1,000 snaps within 25% at each position and 8% overall of x${RATE_UP} fitted; return within 8 points`, () => {
    const rates = newRates();
    for (const g of games) countRates(rates, g);
    const report = rateReport(d, rates);
    expect(report.filter((r) => Math.abs(r.off) > 0.25)).toEqual([]);
    const got = report.reduce((a, r) => a + r.events, 0);
    const want = report.reduce((a, r) => a + r.events / (1 + r.off), 0);
    expect(Math.abs(got / want - 1)).toBeLessThan(0.08);
    expect(Math.abs(report.returnGap)).toBeLessThan(0.08);
    for (const g of games) for (const n of g.notices) expect(["K", "P"]).not.toContain(n.position);
  });

  it("notices name the right play, side, man out and man in", () => {
    const total = { hurt: 0, back: 0, cameIn: 0, onPenalty: 0 };
    const problems: string[] = [];
    for (const g of games) {
      const c = noticeProblems(d, g);
      problems.push(...c.problems);
      for (const k of Object.keys(total) as (keyof typeof total)[]) total[k] += c[k];
    }
    expect(problems.slice(0, 8)).toEqual([]);
    expect(total.hurt).toBeGreaterThan(1000);
    expect(total.back).toBeGreaterThan(300);
    expect(total.cameIn).toBeGreaterThan(800);
    // An injury on a play a flag wiped out or moved still happens.
    expect(total.onPenalty).toBeGreaterThan(0);
  });

  it("every stored injury is one of the game's, for a man who was done for the day; none for K or P", () => {
    const stored = injuriesOf(done);
    expect(stored.length).toBeGreaterThan(300);
    const problems = games.flatMap((g) => storedProblems(d, g, stored.filter((i) => i.gameId === g.game.id)));
    expect(problems.slice(0, 5)).toEqual([]);
    const position = new Map(done.players.map((p) => [p.id, p.position]));
    expect(stored.filter((i) => position.get(i.playerId) === "K" || position.get(i.playerId) === "P")).toEqual([]);
    expect(stored.every((i) => i.week === (games.find((g) => g.game.id === i.gameId) !== undefined ? i.week : -1))).toBe(true);
    // Stored in schedule order.
    const order = stored.map((i) => orderOf(done, i.gameId));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("C4: a man out is on no field for his games out, byes not counted, playoffs included", () => {
    const problems: string[] = [];
    let checked = 0;
    let forced = 0;
    let playoffAbsences = 0;
    for (const g of games) {
      const c = outProblems(d, g);
      problems.push(...c.problems);
      checked += c.checked;
      forced += c.forced;
      if (orderOf(done, g.game.id) > 100) playoffAbsences += [...leftByPlayer(g.before).keys()].filter((id) => [g.game.home, g.game.away].some((t) => (g.before.rosters[t] as readonly string[]).includes(id))).length;
    }
    expect(problems.slice(0, 5)).toEqual([]);
    expect(checked).toBeGreaterThan(50_000);
    expect(forced).toBeGreaterThan(0);
    expect(playoffAbsences).toBeGreaterThan(10);
    // Byes really fell inside absences.
    const teamOf = new Map(Object.entries(done.rosters).flatMap(([t, ids]) => ids.map((id) => [id, t] as const)));
    const spansBye = injuriesOf(done).filter((i) => {
      const t = teamOf.get(i.playerId);
      const weeks = new Set(done.season.schedule.filter((g) => g.home === t || g.away === t).map((g) => g.week));
      const bye = Array.from({ length: 18 }, (_, w) => w + 1).find((w) => !weeks.has(w)) as number;
      return i.week < bye && [...weeks].filter((w) => w > i.week && w < bye).length < i.gamesOut;
    });
    expect(spansBye.length).toBeGreaterThan(10);
  });

  it("gamesLeft and teamHurt agree with the count from the stored injuries, week by week", () => {
    const problems: string[] = [];
    const starts = [...new Set(games.map((g) => g.before))];
    for (const state of starts.filter((_, i) => i % 3 === 0)) {
      const left = leftByPlayer(state);
      for (const i of injuriesOf(state)) if (gamesLeft(state, i.playerId) !== Math.max(0, left.get(i.playerId) ?? 0)) problems.push(`${i.playerId}: ${gamesLeft(state, i.playerId)} against ${left.get(i.playerId) ?? 0}`);
      const shown = value(teamHurt(state, d, USER));
      const want = POSITIONS.flatMap((p) => {
        const r = room(state, d, USER, p, left);
        const need = Math.max(0, SPEC_MIN[p] - r.healthy.length);
        return r.hurt.map((id) => `${id} ${left.get(id)} ${r.hurt.indexOf(id) < need}`);
      });
      const got = shown.map((h) => `${h.playerId} ${h.gamesLeft} ${h.playsHurt}`);
      if (json([...got].sort()) !== json([...want].sort())) problems.push(`teamHurt ${got.join("; ")} against ${want.join("; ")}`);
    }
    expect(problems.slice(0, 5)).toEqual([]);
  });

  it("C6: saved mid-season, loaded and played out: the same injuries and champion", () => {
    expect(midway).toBeDefined();
    let state = load(midway, d, BUILD_A).state;
    expect(state.injuries).toEqual(midway.injuries);
    while (state.phase !== "complete") state = value(simFranchiseWeek(state, d, { includeUser: true })).state;
    expect(json(state.injuries)).toBe(json(done.injuries));
    expect(json(state.season)).toBe(json(done.season));
  });
});

describe("C6: saved mid-game and resumed", () => {
  it("the same record and injuries, early and late, with rotation and without", () => {
    const d = timesRates(data, 8);
    const start = nextUserGame(value(simFranchiseWeek(on, d, { includeUser: true })).state, d);
    expect(injuriesOf(start).length).toBeGreaterThan(0);
    for (const state of [start, switched(start, { injuries: true })]) {
      const b = value(beginUserGame(state, d, BUILD_A));
      const whole = drive(b.game.setup, b.game.kit, b.game.side, b.game.lineup, scriptedBot(7));
      const full = recordFor(whole.session, b.game.setup, b.game.kit);
      const want = json(value(completeCurrentUserGame(b.state, d, full)).injuries);
      for (const cut of [Math.floor(whole.asked.length / 3), whole.asked.length - 4]) {
        const part = drive(b.game.setup, b.game.kit, b.game.side, b.game.lineup, scriptedBot(7), undefined, cut);
        const loaded = load(value(recordUserGameLog(b.state, part.session.inputs)), d, BUILD_A);
        expect(loaded.userGame).toBe("kept");
        const again = value(beginUserGame(loaded.state, d, BUILD_A));
        const { setup, kit, side, lineup } = again.game;
        const resumed = replaySession(setup, kit, side, again.log, lineup);
        const rest = drive(setup, kit, side, lineup, scriptedBot(7), resumed);
        const record = recordFor(rest.session, setup, kit);
        expect(json(record)).toBe(json(full));
        expect(json(value(completeCurrentUserGame(again.state, d, record)).injuries)).toBe(want);
      }
    }
  });
});

// ---------------------------------------------------------------- C5

describe("C5: enough men hurt, nobody missing", () => {
  let quiet: FranchiseData;
  /** Week 1 played with nobody hurt. */
  let week2: FranchiseState;

  beforeAll(() => {
    quiet = noInjuries(data);
    week2 = deepFreeze(value(simFranchiseWeek(on, quiet, { includeUser: true })).state);
  });

  /** Every man of one team at every position that can be hurt, the deeper he is the sooner back. */
  const allHurt = (state: FranchiseState, team: TeamId): FranchiseState =>
    hurtBy(state, 1, INJURY_POSITIONS.flatMap((p) => best(state, data, team, p).map((id, i, all) => [id, all.length - i + 1] as const)));

  const nextGame = (state: FranchiseState, team: TeamId) => state.season.schedule.find((g) => g.week === 2 && (g.home === team || g.away === team)) as FranchiseState["season"]["schedule"][number];

  it("all four safeties hurt (3 needed): the three with the fewest games left play, at 8 points down, cards unchanged", () => {
    const team = week2.season.schedule.find((g) => g.week === 2)?.home as TeamId;
    const s = best(week2, data, team, "S");
    expect(s.length).toBeGreaterThanOrEqual(4);
    const out = [9, 2, 5, 3, ...s.slice(4).map(() => 7)];
    const state = deepFreeze(hurtBy(week2, 1, s.map((id, i) => [id, out[i] as number])));
    const expected = [...s].sort((a, b) => (out[s.indexOf(a)] as number) - (out[s.indexOf(b)] as number)).slice(0, 3);
    const game = nextGame(state, team);
    for (const variant of [state, switched(state, { injuries: true })]) {
      const { record } = simmed(variant, quiet, game.id);
      const seen = new Set(plays(record).flatMap(({ e }) => [...(fieldFor(e, "home")?.S ?? [])]));
      expect([...seen].sort()).toEqual([...expected].sort());
      const setup = setupFor(variant, quiet, game.id);
      const kit = franchiseKit(quiet, variant.settings);
      const at = (st: FranchiseState) => (gameLineup(st, quiet, setup, kit) as LineupHook)(startGame(setup, kit.data, Rng.fromSeed(setup.seed)));
      const [hurt, fit] = [at(variant), at({ ...variant, injuries: [] })];
      expect(hurt.cards?.home).toEqual(setup.home.pool);
      for (const id of expected) {
        const a = hurt.home.players.find((p) => p.id === id) as (typeof hurt.home.players)[number];
        const b = fit.home.players.find((p) => p.id === id) as typeof a;
        for (const [r, v] of Object.entries({ ...a.ratings, ...a.skills })) expect(v - ({ ...b.ratings, ...b.skills } as Record<string, number>)[r]!, `${id} ${r}`).toBeCloseTo(-8, 9);
      }
      expect(value(teamHurt(variant, quiet, team)).filter((h) => h.playsHurt).map((h) => h.playerId).sort()).toEqual([...expected].sort());
    }
  });

  it("a man who plays hurt is on the field only when every healthy man at his position is (review, 2026-12-26)", () => {
    const team = week2.season.schedule.find((g) => g.week === 2)?.home as TeamId;
    for (const position of ["S", "TE", "CB", "WR"] as const) {
      const men = best(week2, data, team, position);
      // One man fewer healthy than the engine needs, so exactly one plays hurt: the best of them, back soonest.
      const need = { S: 3, TE: 3, CB: 4, WR: 4 }[position];
      const hurtMen = men.slice(0, men.length - need + 1);
      const healthy = men.slice(men.length - need + 1);
      const state = deepFreeze(hurtBy(week2, 1, hurtMen.map((id, i) => [id, i + 1])));
      const { record } = simmed(state, quiet, nextGame(state, team).id);
      const ailing = hurtMen[0] as string;
      const snaps = plays(record).filter(({ e }) => SNAP_KINDS.has(e.play.kind)).map(({ e }) => fieldFor(e, "home")?.[position] ?? []);
      expect(snaps.filter((ids) => ids.includes(ailing) && healthy.some((id) => !ids.includes(id))), position).toEqual([]);
      const played = snaps.filter((ids) => ids.includes(ailing)).length;
      const share = value(expectedSnapShares(state, quiet, team))[ailing] as number;
      expect(Math.abs(played / snaps.filter((ids) => ids.length > 0).length - share), position).toBeLessThan(0.25);
    }
  });

  it("every man at every position hurt before kickoff: no error, every unit full", () => {
    const team = nextGame(week2, USER) === undefined ? (week2.season.schedule.find((g) => g.week === 2)?.home as TeamId) : USER;
    const state = deepFreeze(allHurt(week2, team));
    const game = nextGame(state, team);
    const side = game.home === team ? "home" : "away";
    for (const variant of [state, switched(state, { injuries: true })]) {
      const { record } = simmed(variant, quiet, game.id);
      const problems = fullUnits(record, quiet);
      expect(problems).toEqual([]);
      const left = leftByPlayer(variant);
      const allowed = new Set(INJURY_POSITIONS.flatMap((p) => room(variant, quiet, team, p, left).hurt.slice(0, SPEC_MIN[p])));
      const position = new Map(variant.players.map((p) => [p.id, p.position]));
      const used = new Set(plays(record).flatMap(({ e }) => Object.values(fieldFor(e, side) ?? {}).flat() as string[]));
      expect([...used].filter((id) => position.get(id) !== "K" && position.get(id) !== "P" && !allowed.has(id))).toEqual([]);
    }
  });

  it("every man on both teams hurt on his first snap: no error mid-game, nobody missing, men who must play play hurt", () => {
    for (const back of [0, 1]) {
      const d = withRates(data, () => missing(1000, back, 2));
      for (const state of [week2, deepFreeze(switched(week2, { injuries: true }))]) {
        const game = state.season.schedule.find((g) => g.week === 2) as FranchiseState["season"]["schedule"][number];
        const { record, notices } = simmed(state, d, game.id);
        expect(record.final.phase).toBe("final");
        expect(fullUnits(record, d)).toEqual([]);
        expect(notices.filter((n) => n.kind === "hurt").length).toBeGreaterThan(30);
        const after = value(simFranchiseGame(state, d, game.id)).state;
        const position = new Map(after.players.map((p) => [p.id, p.position]));
        for (const i of injuriesOf(after)) expect(["K", "P"]).not.toContain(position.get(i.playerId));
      }
    }
  });

  it("a man already out who is hurt again keeps the longer absence", () => {
    const team = week2.season.schedule.find((g) => g.week === 2)?.home as TeamId;
    // Every safety is out, so three of them play hurt, and every snap hurts them again.
    const state = deepFreeze(hurtBy(week2, 1, best(week2, data, team, "S").map((id) => [id, 10])));
    const d = withRates(data, (r, p) => (p === "S" ? missing(1000, 0, 1) : { ...r, injuriesPer1000Snaps: 0 }));
    const after = value(simFranchiseGame(state, d, nextGame(state, team).id)).state;
    for (const id of best(state, data, team, "S")) expect(gamesLeft(after, id), id).toBe(9);
  });
});

/** Every run and pass play fields the formation and package in full, with no man twice. */
function fullUnits(record: GameRecord, d: FranchiseData): string[] {
  const personnel = d.game.engine.personnel;
  const problems: string[] = [];
  let snaps = 0;
  for (const { e, i } of plays(record)) {
    const formation = (e.offense as { formation?: string }).formation;
    if (formation === undefined || e.defense === null || !SNAP_KINDS.has(e.play.kind)) continue;
    snaps++;
    const want = { ...personnel.offense[formation], ...personnel.packages[personnel.presetPackage[e.defense] as string] } as Partial<Record<Position, number>>;
    const offense = fieldFor(e, e.before.possession);
    const defense = fieldFor(e, e.before.possession === "home" ? "away" : "home");
    const ids = [...Object.values(offense ?? {}), ...Object.values(defense ?? {})].flat() as string[];
    if (new Set(ids).size !== ids.length) problems.push(`play ${i}: a man twice`);
    for (const p of POSITIONS) {
      const got = ((["DL", "LB", "CB", "S"].includes(p) ? defense : offense)?.[p] ?? []).length;
      if (got !== (want[p] ?? 0)) problems.push(`play ${i} ${formation} ${p}: ${got} on the field, wanted ${want[p] ?? 0}`);
    }
  }
  if (snaps < 60) problems.push(`only ${snaps} snaps`);
  return problems.slice(0, 5);
}

// ---------------------------------------------------------------- C7

describe("C7: the training project is protected", () => {
  it("he is never hurt, and every other draw is what it would have been", () => {
    const d = withRates(data, (r, p) => ({ ...r, injuriesPer1000Snaps: p === "WR" ? 40 : r.injuriesPer1000Snaps * 3 }));
    expect(d.rosterPlay?.injuries.projectProtected).toBe(true);
    const unprotected: FranchiseData = { ...d, rosterPlay: { ...(d.rosterPlay as NonNullable<FranchiseData["rosterPlay"]>), injuries: { ...(d.rosterPlay as NonNullable<FranchiseData["rosterPlay"]>).injuries, projectProtected: false } } };
    const project = best(on, data, USER, "WR")[0] as string;
    spy.project = project;
    try {
      let exposed = 0;
      let untouched = 0;
      let others = 0;
      for (const g of on.season.schedule.filter((x) => x.home === USER || x.away === USER)) {
        const setup = gameSetup(on, d, g);
        const kit = franchiseKit(d, on.settings);
        const safe = playFranchiseGame(on, d, setup, kit);
        const open = playFranchiseGame(on, unprotected, setup, kit);
        const mine = value(gameInjuryNotices(on, d, setup, kit, safe));
        expect(mine.filter((n) => n.left?.playerId === project)).toEqual([]);
        // Only the open week can be committed; the heavy run commits whole seasons.
        if (g.week === 1) expect(injuriesOf(value(simFranchiseGame(on, d, g.id)).state).filter((i) => i.playerId === project)).toEqual([]);
        // The same record read without protection: every other man is hurt on the same plays.
        const theirs = value(gameInjuryNotices(on, unprotected, setup, kit, safe));
        const key = (n: InjuryNotice) => json([n.kind, n.play, n.side, n.position, n.left?.playerId ?? n.cameIn?.playerId]);
        // His own room is one man shorter without protection, so who there is forced back early (and gets
        // no "back" line) can differ. Every injury, and every return elsewhere, must be the same.
        const side = g.home === USER ? "home" : "away";
        const compared = (n: InjuryNotice) => n.left?.playerId !== project && !(n.kind === "back" && n.side === side && n.position === "WR");
        const notHim = theirs.filter(compared);
        const hisFirst = theirs.find((n) => n.left?.playerId === project)?.play;
        if (hisFirst === undefined) {
          expect(json(safe)).toBe(json(open));
          untouched++;
        } else {
          exposed++;
          expect(json(safe.events.slice(0, hisFirst + 1))).toBe(json(open.events.slice(0, hisFirst + 1)));
        }
        expect(mine.filter(compared).map(key)).toEqual(notHim.map(key));
        others += mine.length;
      }
      expect(exposed).toBeGreaterThan(5);
      expect(others).toBeGreaterThan(200);
      expect(untouched + exposed).toBe(17);
    } finally {
      spy.project = null;
    }
  });

  it("a project already hurt stays out and heals as anyone does", () => {
    const quiet = noInjuries(data);
    const week2 = value(simFranchiseWeek(on, quiet, { includeUser: true })).state;
    const project = best(week2, data, USER, "WR")[0] as string;
    spy.project = project;
    try {
      const state = nextUserGame(hurtBy(week2, 1, [[project, 2]]), quiet);
      expect(gamesLeft(state, project)).toBeGreaterThan(0);
      const game = value(currentUserGame(state, quiet));
      const { record } = simmed(state, quiet, game?.gameId as string);
      expect(plays(record).filter(({ e }) => onPlay(e, project))).toEqual([]);
      const after = value(simFranchiseWeek(state, quiet, { includeUser: true })).state;
      expect(gamesLeft(after, project)).toBe(gamesLeft(state, project) - 1);
    } finally {
      spy.project = null;
    }
  });
});

// ---------------------------------------------------------------- games out across a trade

describe("a traded man stays hurt, counted on his new team", () => {
  it("through a real trade, save and load", () => {
    const quiet = noInjuries(data);
    const week2 = value(simFranchiseWeek(on, quiet, { includeUser: true })).state;
    const offer = acceptedOffer(week2, data);
    const given = offer.give[0] as string;
    const traded = proposeTrade(hurtBy(week2, 1, [[given, 3]]), quiet, offer);
    expect(traded.answer.code).toBe("accepted");
    let state = load(traded.state, quiet, BUILD_A).state;
    expect(state.rosters[offer.partner]).toContain(given);
    expect(state.injuries).toEqual(traded.state.injuries);
    let missed = 0;
    for (let week = 2; week <= 6; week++) {
      const g = state.season.schedule.find((x) => x.week === week && (x.home === offer.partner || x.away === offer.partner));
      expect(gamesLeft(state, given), `week ${week}`).toBe(Math.max(0, 3 - missed));
      if (g !== undefined) {
        const { record } = simmed(state, quiet, g.id);
        const on1 = plays(record).some(({ e }) => onPlay(e, given));
        if (missed < 3) expect(on1, `week ${week}`).toBe(false);
        missed++;
      }
      state = value(simFranchiseWeek(state, quiet, { includeUser: true })).state;
    }
    expect(missed).toBeGreaterThan(3);
  });
});

// ---------------------------------------------------------------- A6, starter out

describe("A6: averages fall while a starter is out and come back; the trade baseline does not move", () => {
  const overallIn = (state: FranchiseState, id: string) => specOverall(state.players.find((p) => p.id === id) as FranchiseState["players"][number], data.overallWeights);
  const mean = (xs: readonly number[]) => Math.round((10 * xs.reduce((a, b) => a + b, 0)) / xs.length) / 10;

  it("position and team averages are of the men who will start this week", () => {
    const quiet = noInjuries(data);
    const week2 = value(simFranchiseWeek(on, quiet, { includeUser: true })).state;
    const before = value(teamSummary(week2, data, USER));
    // The best at a position whose next man in is worse, at three positions.
    const out = (["QB", "WR", "CB"] as const).map((p) => best(week2, data, USER, p)[0] as string);
    const hurt = hurtBy(week2, 1, out.map((id) => [id, 1]));
    const during = value(teamSummary(hurt, quiet, USER));
    const left = leftByPlayer(hurt);
    for (const p of POSITIONS) {
      const r = room(hurt, data, USER, p, left);
      const starters = [...r.healthy, ...r.hurt].slice(0, SPEC_MIN[p]);
      expect(during.positions[p].startersAverage, p).toBe(mean(starters.map((id) => overallIn(hurt, id))));
    }
    expect(during.averages.team as number).toBeLessThan(before.averages.team as number);
    expect(during.averages.offense as number).toBeLessThan(before.averages.offense as number);
    expect(during.averages.roster).toBe(before.averages.roster);
    const after = value(simFranchiseWeek(nextUserGame(hurt, quiet), quiet, { includeUser: true })).state;
    expect(value(teamSummary(after, quiet, USER)).averages).toEqual(before.averages);
  });

  it("a man playing hurt counts at his card rating", () => {
    const s = best(on, data, USER, "S");
    const quiet = noInjuries(data);
    const week2 = value(simFranchiseWeek(on, quiet, { includeUser: true })).state;
    const hurt = hurtBy(week2, 1, s.map((id, i) => [id, i + 1]));
    expect(value(teamSummary(hurt, quiet, USER)).positions.S.startersAverage).toBe(mean(s.slice(0, SPEC_MIN.S).map((id) => overallIn(hurt, id))));
  });

  it("the trade baseline is as if nobody were hurt, and a hurt man is worth less by the games he misses", () => {
    const quiet = noInjuries(data);
    const week2 = value(simFranchiseWeek(on, quiet, { includeUser: true })).state;
    const everyStarter = week2.teams.flatMap((t) => INJURY_POSITIONS.map((p) => [best(week2, data, t.id, p)[0] as string, 8] as const));
    const teamPlays = (t: TeamId) => week2.season.schedule.some((g) => g.week === 1 && (g.home === t || g.away === t));
    expect(week2.teams.every((t) => teamPlays(t.id))).toBe(true);
    const hurt = hurtBy(week2, 1, everyStarter);
    const anyValue: FranchiseData = { ...quiet, tradeAi: { ...quiet.tradeAi, requiredMargin: -1e9, rotation: { ...quiet.tradeAi.rotation, requiredMargin: -1e9 } } };
    let needs = 0;
    let fell = 0;
    let n = 0;
    // Every third club.
    for (const t of week2.teams.filter((_, i) => i % 3 === 0)) {
      if (t.id === USER) continue;
      for (const p of POSITIONS) {
        const offer = { partner: t.id, give: [best(week2, data, USER, p)[0] as string], get: [best(week2, data, t.id, p).at(-1) as string] };
        // The baseline is read off createsNeed answers, with the value margin out of the way, on the
        // offer the other way round (their best for your last), which is the one that can leave a need.
        const weakening = { partner: t.id, give: [best(week2, data, USER, p).at(-1) as string], get: [best(week2, data, t.id, p)[0] as string] };
        for (const state of [week2, hurt]) {
          const answer = evaluateTrade(state, anyValue, weakening).answer;
          if (answer.code !== "createsNeed") continue;
          if (!("baseline" in answer)) throw new Error("the answer has no numbers with opinions off");
          expect(answer.baseline).toBeCloseTo(specBaseline(week2, data, t.id)[answer.position] as number, 9);
          if (state === hurt) needs++;
        }
        n++;
        // A hurt man's value is the fraction of the games left that he can play (spec D): your best
        // at the position, hurt for 8, valued on his new team.
        if (!(INJURY_POSITIONS as readonly Position[]).includes(p)) continue;
        const [healthy, injured] = [week2, hurt].map((state) => evaluateTrade(state, quiet, offer).values?.partner.changes.find((c) => c.playerId === offer.give[0])?.after);
        const left = week2.season.schedule.filter((g) => g.home === t.id || g.away === t.id).length - week2.season.results.filter((r) => r.home === t.id || r.away === t.id).length;
        expect(injured?.available, `${t.id} ${p}`).toBeCloseTo((left - 8) / left, 12);
        if ((healthy?.value as number) > 0) expect(injured?.value, `${t.id} ${p}`).toBeLessThan(healthy?.value as number);
        fell++;
      }
    }
    expect(n).toBeGreaterThan(100);
    expect(needs).toBeGreaterThan(0);
    expect(fell).toBeGreaterThan(80);
  });

  it("the user's order: a starter out is skipped, and returns to his place", () => {
    const quiet = noInjuries(data);
    let state = value(simFranchiseWeek(on, quiet, { includeUser: true })).state;
    const order = [...teamDepth(state, data, USER).QB.order].reverse();
    state = value(setDepthOrder(state, data, "QB", order));
    state = nextUserGame(hurtBy(state, 1, [[order[0] as string, 1]]), quiet);
    const qbs = (s: FranchiseState) => new Set(plays(simmed(s, quiet, value(currentUserGame(s, quiet))?.gameId as string).record).flatMap(({ e }) => [...(fieldFor(e, "home")?.QB ?? []), ...(fieldFor(e, "away")?.QB ?? [])]).filter((id) => (s.rosters[USER] as readonly string[]).includes(id)));
    expect([...qbs(state)]).toEqual([order[1]]);
    const after = nextUserGame(value(simFranchiseWeek(state, quiet, { includeUser: true })).state, quiet);
    expect(after.depth?.QB).toEqual(order);
    expect([...qbs(after)]).toEqual([order[0]]);
  });
});

// ---------------------------------------------------------------- switches, stamina, saves

describe("switches, old saves and missing data", () => {
  const combos = [false, true].flatMap((depth) => [false, true].flatMap((rotation) => [false, true].map((injuries) => ({ depth, rotation, injuries }))));

  it("each switch combination: injuries only with injuries on, the rest of the game untouched without one", () => {
    const quiet = noInjuries(data);
    const loud = timesRates(data, 4);
    const base = draftedWith(data, SEED, undefined, USER);
    const gameIds = base.season.schedule.filter((g) => g.week === 1).slice(0, 2).map((g) => g.id);
    const digests = (s: FranchiseState, d: FranchiseData) => gameIds.map((id) => value(simFranchiseGame(s, d, id)).result.digest);
    const byRotation = new Map<boolean, string>();
    for (const roster of combos) {
      const made = value(createFranchise(data, { seed: SEED, userTeam: USER, roster }));
      expect(made.injuries, json(roster)).toBeUndefined();
      expect(made.stamina !== undefined, json(roster)).toBe(roster.rotation);
      // Training is off: a franchise with every switch on trains its AI teams from week 1, which changes ratings and centering (spec E). Here only injuries and rotation are asked about.
      const state = draftedWith(data, SEED, roster, USER, false);
      expect(state.rosters).toEqual(base.rosters);
      const calm = digests(state, roster.injuries ? quiet : data);
      // With nobody hurt, or no injuries switch, only rotation changes the game.
      const known = byRotation.get(roster.rotation);
      if (known === undefined) byRotation.set(roster.rotation, json(calm));
      else expect(json(calm), json(roster)).toBe(known);
      const after = gameIds.reduce((s, id) => value(simFranchiseGame(s, loud, id)).state, state);
      expect(injuriesOf(after).length > 0, json(roster)).toBe(roster.injuries);
      if (!roster.injuries) {
        expect("injuries" in after).toBe(false);
        expect(digests(state, loud)).toEqual(calm);
      }
    }
    // Everything off is playGame, as before M5, with or without the new files.
    const off = digests(base, data);
    expect(off).toEqual(gameIds.map((id) => recordDigest(todayRecord(base, id))));
    expect(digests(base, shippedData())).toEqual(off);
    expect(byRotation.get(false)).toBe(json(off));
    expect(load(base, shippedData(), BUILD_A).state).toEqual(base);
  });

  const todayRecord = (s: FranchiseState, id: string): GameRecord => {
    const setup = setupFor(s, data, id);
    return playGame(setup, franchiseKit(data, s.settings), Rng.fromSeed(setup.seed));
  };

  it("without the injury rates or roster-play file, an injuries franchise is refused everywhere, state unchanged", () => {
    const state = deepFreeze(roundTrip(switched(on, { injuries: true })));
    const before = json(state);
    for (const key of ["injuryRates", "rosterPlay"]) {
      const bare = Object.fromEntries(Object.entries(data).filter(([k]) => k !== key)) as unknown as FranchiseData;
      expect(errorCode(createFranchise(bare, { seed: SEED, userTeam: USER, roster: { injuries: true } }))).toBe("rosterDataMissing");
      expect(errorCode(restoreFranchise(state, bare, BUILD_A))).toBe("rosterDataMissing");
      expect(errorCode(currentUserGame(state, bare))).toBe("rosterDataMissing");
      expect(errorCode(beginUserGame(state, bare, BUILD_A))).toBe("rosterDataMissing");
      expect(errorCode(simFranchiseGame(state, bare, userGame))).toBe("rosterDataMissing");
      expect(errorCode(simFranchiseWeek(state, bare, { includeUser: true }))).toBe("rosterDataMissing");
    }
    expect(json(state)).toBe(before);
  });

  it("more games out than a season holds: refused under the same build, a warning under a later one (H4)", () => {
    const after = value(simFranchiseWeek(on, timesRates(data, 4), { includeUser: true })).state;
    const [first, ...rest] = injuriesOf(after);
    const state: FranchiseState = { ...after, lastBuild: BUILD_A, injuries: [{ ...(first as PlayerInjury), gamesOut: mostGames(data) + 1 }, ...rest] };
    expect(errorCode(restoreFranchise(state, data, BUILD_A))).toBe("badSave");
    // Judged as a save another build wrote: it loads, and says so.
    const later = value(restoreFranchise(state, data, OTHER_BUILDS.codeHash));
    expect(later.state.injuries).toEqual(state.injuries);
    expect(later.warnings.map((w) => w.check)).toEqual(["injuries"]);
  });

  it("loading refuses bad saved injuries, under any build", () => {
    const after = value(simFranchiseWeek(on, timesRates(data, 4), { includeUser: true })).state;
    expect(injuriesOf(after).length).toBeGreaterThan(3);
    expect(load(after, data, BUILD_A).state).toEqual(after);
    type Raw = Record<string, unknown> & { injuries: Record<string, unknown>[] };
    const open = after.season.schedule.find((g) => g.week === 2) as FranchiseState["season"]["schedule"][number];
    const cases: [string, (first: Record<string, unknown>, all: Raw) => void][] = [
      ["unknown player", (i) => void (i["playerId"] = "nobody")],
      ["unknown game", (i) => void (i["gameId"] = "X@Y")],
      ["game not final", (i) => void ((i["gameId"] = open.id), (i["week"] = 2), (i["playerId"] = (after.rosters[open.home] as string[])[0]))],
      ["a kicker hurt", (i) => void (i["playerId"] = best(after, data, i["gameId"] === undefined ? USER : (after.season.schedule.find((g) => g.id === i["gameId"])?.home as TeamId), "K")[0])],
      ["no games out", (i) => void (i["gamesOut"] = 0)],
      ["negative games out", (i) => void (i["gamesOut"] = -1)],
      ["half a game", (i) => void (i["gamesOut"] = 1.5)],
      ["games out a string", (i) => void (i["gamesOut"] = "2")],
      ["week 0", (i) => void (i["week"] = 0)],
      ["no player", (i) => void delete i["playerId"]],
      ["no games out field", (i) => void delete i["gamesOut"]],
      ["an extra field", (i) => void (i["part"] = "knee")],
      ["injuries not a list", (_i, all) => void ((all as Record<string, unknown>)["injuries"] = {})],
    ];
    for (const [name, edit] of cases) {
      const raw = roundTrip(after) as unknown as Raw;
      edit(raw.injuries[0] as Record<string, unknown>, raw);
      const text = json(raw);
      const parsed = parseFranchiseSave(raw);
      if (parsed.ok) for (const build of [BUILD_A, OTHER_BUILDS.codeHash]) expect(errorCode(restoreFranchise(parsed.state, data, build)), name).toBe("badSave");
      expect(json(raw), name).toBe(text);
    }
  });

  it("stamina: at 0 a man is hurt 1.5 times as often as at 99 (rates x4, 48 games, 1.2 to 1.8)", () => {
    const d = timesRates(data, 4);
    const count = (stamina: number) => {
      const s = allStamina(on, stamina);
      return on.season.schedule.slice(0, 48).reduce((n, g) => n + simmed(s, d, g.id).notices.filter((x) => x.kind === "hurt").length, 0);
    };
    const ratio = count(0) / count(99);
    expect(ratio).toBeGreaterThan(1.2);
    expect(ratio).toBeLessThan(1.8);
  });
});
