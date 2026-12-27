// The franchise save (M4 milestone H). The save is the FranchiseState as plain JSON: everything a
// later code or data change could otherwise alter is stored, and everything derived (standings,
// seeds, the bracket, summaries, trade values, game seeds, team pools, AI draft profiles) is worked
// out again from it. No clock and no generator state are stored.
//
// Loading is two steps. The shape is checked by the shared schema (franchiseSaveSchema and
// parseFranchiseSave in packages/shared, which the sim never imports). Then restoreFranchise here
// checks that the parts hang together and applies the hash rule (H4): a franchise loads under any
// build whose schema version it matches, and only the user's game in progress is tied to the build
// it was played under. Under another build that one game restarts from kickoff (its answer log is
// dropped), and the load result says so.

import { jerseyNumberAllowed } from "../../../shared/src/engine";
import type { CreateFranchiseOptions, FranchiseBuild, FranchiseData, FranchiseLoad, FranchiseLoadWarning, FranchiseResult, FranchiseState, PlayerInjury, PoolPlayer } from "../../../shared/src/franchise";
import { checkDraft } from "./draft";
import { err, ok } from "./errors";
import { movesOn } from "./fill";
import { mostGames } from "./injuries";
import { createFranchise } from "./league";
import { rosterDataProblem } from "./loop";
import { movesProblem } from "./moves";
import { currentUserGame, sameBuild } from "./play";
import { withPlayoffField } from "./playoffs";
import { scheduleCovers } from "./schedule";
import { openWeek } from "./season";
import { seasonStatsProblem } from "./season-stats";
import { standings } from "./standings";
import { draftedBy, outOfLimits } from "./trade";
import { trainingMismatch, trainingProblem } from "./training";

/** A new franchise that records the build it was created under. */
export function createFranchiseSave(data: FranchiseData, options: CreateFranchiseOptions, build: FranchiseBuild): FranchiseResult<FranchiseState> {
  const made = createFranchise(data, options);
  return made.ok ? ok({ ...made.value, createdWith: build }) : made;
}

// Two kinds of load check (lead's ruling, 2026-11-29). Structural checks never depend on tunable
// data or rules, and refuse a save that fails one (badSave): ids resolve, rosters, picks, numbers
// and results agree, and the playoff games form a bracket from the stored games themselves.
// Rule-dependent checks re-derive what this build's data and rules would give (the bracket's
// pairings and hosts, position limits, roster size with moves on, jersey-number ranges, the schedule's shape, training's points, cap and choices). A franchise must
// load under a later build (H4), so those refuse only when the save was written under this build;
// under another build each mismatch comes back as a warning in the load result.

/** Rosters as the draft and trades leave them, by the stored draft alone: no limit or rule from the data. */
function rosterShapeProblem(state: FranchiseState): string | null {
  const inDraft = state.phase === "draft";
  if (inDraft && Object.keys(state.numbers).length > 0) return "numbers are given before the draft ends";
  for (const t of state.teams) {
    const ids = state.rosters[t.id] ?? [];
    if (inDraft) {
      const picked = draftedBy(state, t.id);
      const held = new Set(ids);
      if (picked.length !== ids.length || picked.some((id) => !held.has(id))) return `${t.id}'s roster is not the players its picks took`;
      continue;
    }
    const owned = state.draft.slots.filter((s) => s === t.id).length;
    if (!movesOn(state) && ids.length !== owned) return `${t.id} has ${ids.length} players, it drafted ${owned}`;
    const worn = new Set<number>();
    for (const id of ids) {
      const n = state.numbers[id];
      if (n === undefined) return `${id} on ${t.id} has no number`;
      if (worn.has(n)) return `two players on ${t.id} wear ${n}`;
      worn.add(n);
    }
  }
  return null;
}

/**
 * The phase, the schedule's games and the playoff games against the stored results alone. The
 * playoff games must form a bracket by themselves: rounds 1 to R in one week each after the season,
 * every conference round's teams from that conference, one title game last between the two
 * conferences, no team twice in a round, a round only after the one before it is final, and a team
 * in a later round either a winner of the round before or a team that had not played yet (a bye).
 * Who is seeded where and who hosts is this build's to say (bracketMismatch).
 */
function seasonShapeProblem(state: FranchiseState): string | null {
  const { schedule, results, playoffs } = state.season;
  for (const g of schedule) if (g.home === g.away) return `scheduled game ${g.id} has ${g.home} playing itself`;
  const noPostseason = playoffs.games.length === 0 && playoffs.results.length === 0;
  if (state.phase === "draft") return schedule.length === 0 && results.length === 0 && noPostseason ? null : "the draft is not over but the season has started";
  if (schedule.length === 0) return state.phase === "regularSeason" && results.length === 0 && noPostseason ? null : `phase ${state.phase} with no schedule`;
  const open = openWeek(state);
  for (const r of results) if (open !== null && r.week > open) return `result ${r.gameId} is in week ${r.week}, after the open week ${open}`;
  if (results.length < schedule.length) return state.phase === "regularSeason" && noPostseason ? null : `phase ${state.phase} with ${results.length} of ${schedule.length} regular-season games final`;
  if (state.phase === "regularSeason") return "every regular-season game is final but the phase is still the regular season";
  // The last regular-season game creates the first round in every build, so a postseason with no game is stuck.
  if (playoffs.games.length === 0) return `phase ${state.phase} with no playoff game`;

  const conference = new Map(state.teams.map((t) => [t.id, t.conference]));
  const final = new Map(playoffs.results.map((r) => [r.gameId, r]));
  for (const r of playoffs.results) if (r.score.home === r.score.away) return `playoff result ${r.gameId} is tied`;
  const rounds = [...new Set(playoffs.games.map((g) => g.round))].sort((x, y) => x - y);
  if (rounds.some((r, i) => r !== i + 1)) return `the playoff rounds are ${rounds.join(", ")}, not 1 to ${rounds.length}`;
  const offset = (playoffs.games[0] as (typeof playoffs.games)[number]).week - 1;
  const lost = new Set<string>();
  const played = new Set<string>();
  let winners = new Set<string>();
  let titleFinal = false;
  for (const round of rounds) {
    const games = playoffs.games.filter((g) => g.round === round);
    const inRound = new Set<string>();
    const won = new Set<string>();
    for (const g of games) {
      if (g.week - g.round !== offset) return `playoff game ${g.id} is in week ${g.week}, the other rounds put round ${g.round} in week ${offset + g.round}`;
      if (g.home === g.away) return `playoff game ${g.id} has ${g.home} playing itself`;
      for (const t of [g.home, g.away]) {
        if (inRound.has(t)) return `${t} plays twice in playoff round ${round}`;
        inRound.add(t);
        if (lost.has(t)) return `${t} plays in round ${round} after losing`;
        if (round > 1 && !winners.has(t) && played.has(t)) return `${t} plays in round ${round} without winning round ${round - 1}`;
      }
      if (g.conference === null) {
        if (round !== rounds.length || games.length !== 1) return `the title game ${g.id} is not the one game of the last round`;
        if (conference.get(g.home) === conference.get(g.away)) return `the title game ${g.id} pairs two teams of one conference`;
      } else if (conference.get(g.home) !== g.conference || conference.get(g.away) !== g.conference) return `playoff game ${g.id} has a team outside conference ${g.conference}`;
      const r = final.get(g.id);
      if (r !== undefined) {
        const w = r.score.home > r.score.away ? g.home : g.away;
        won.add(w);
        lost.add(w === g.home ? g.away : g.home);
        if (g.conference === null) titleFinal = true;
      }
    }
    if (round < rounds.length && won.size < games.length) return `playoff round ${round + 1} exists before round ${round} is final`;
    for (const t of inRound) played.add(t);
    winners = won;
  }
  if (titleFinal !== (state.phase === "complete")) return titleFinal ? `the title game is final but the phase is ${state.phase}` : "phase complete before the title game is final";
  if (state.phase === "playoffs" && playoffs.results.length === playoffs.games.length) return "phase playoffs with every playoff game final and no game to play";
  return null;
}

/**
 * The playoffs re-derived under this build: from an empty postseason the stored results are
 * committed one by one the way playoffs.ts commits them (withPlayoffField pairs each round from
 * standings and playoffs.json), and the games created and the phase reached must be the stored ones.
 */
function bracketMismatch(state: FranchiseState, data: FranchiseData): string | null {
  const { playoffs } = state.season;
  if (state.phase === "draft" || state.phase === "regularSeason") return null;
  let cur: FranchiseState = withPlayoffField({ ...state, phase: "playoffs", season: { ...state.season, playoffs: { games: [], results: [] } } }, data);
  for (const r of playoffs.results) {
    const live = cur.season.playoffs;
    if (cur.phase !== "playoffs" || !live.games.some((g) => g.id === r.gameId) || live.results.some((x) => x.gameId === r.gameId)) return `playoff result ${r.gameId} is not for a game this build's bracket had open`;
    cur = withPlayoffField({ ...cur, season: { ...cur.season, playoffs: { games: live.games, results: [...live.results, r] } } }, data);
  }
  const want = cur.season.playoffs.games;
  const same = want.length === playoffs.games.length && want.every((g, i) => {
    const h = playoffs.games[i];
    return h !== undefined && g.id === h.id && g.week === h.week && g.round === h.round && g.conference === h.conference && g.home === h.home && g.away === h.away;
  });
  if (!same) return "the stored playoff games are not the ones this build's bracket pairs from the results";
  if (cur.phase !== state.phase) return `phase ${state.phase}, this build's bracket reaches ${cur.phase}`;
  return null;
}

/** Every rule-dependent check the save fails under this build's data and rules, in a fixed order. */
function ruleMismatches(state: FranchiseState, data: FranchiseData): FranchiseLoadWarning[] {
  const out: FranchiseLoadWarning[] = [];
  const { schedule } = state.season;
  if (state.phase !== "draft") {
    // Only a league the schedule formula does not cover (small test leagues) leaves the draft without one.
    if (schedule.length === 0 && scheduleCovers(data.league)) out.push({ check: "schedule", reason: "the draft is over and there is no schedule" });
    const late = schedule.find((g) => g.week > data.schedule.weeks);
    if (late !== undefined) out.push({ check: "schedule", reason: `scheduled game ${late.id} is in week ${late.week}, the season has ${data.schedule.weeks}` });
  }
  const bracket = bracketMismatch(state, data);
  if (bracket !== null) out.push({ check: "playoffBracket", reason: bracket });
  const training = trainingMismatch(state, data);
  if (training !== null) out.push({ check: "training", reason: training });
  // "Out for the season" is stored as every game this build's season can hold, so a shorter season in a later build is a mismatch, not damage.
  const long = state.injuries?.find((i) => i.gamesOut > mostGames(data));
  if (long !== undefined) out.push({ check: "injuries", reason: `${long.playerId} is out ${long.gamesOut} games, more than the ${mostGames(data)} a season holds` });
  if (state.phase !== "draft") {
    const index = new Map(state.players.map((p) => [p.id, p]));
    const rules = data.game.engine.rules;
    for (const t of state.teams) {
      const ids = state.rosters[t.id] ?? [];
      const outside = outOfLimits(ids.map((id) => index.get(id) as PoolPlayer), data);
      if (outside !== null) out.push({ check: "positionLimits", reason: `${t.id} has ${outside.count} ${outside.position}, the limits are ${outside.min} to ${outside.max}` });
      if (movesOn(state) && (t.id === state.settings.userTeam ? ids.length > data.roster.rosterSize : ids.length !== data.roster.rosterSize)) out.push({ check: "rosterSize", reason: `${t.id} has ${ids.length} players, a roster holds ${data.roster.rosterSize}` });
      const wrong = ids.find((id) => !jerseyNumberAllowed(rules, (index.get(id) as PoolPlayer).position, state.numbers[id] as number));
      if (wrong !== undefined) out.push({ check: "jerseyNumbers", reason: `${wrong} (${(index.get(wrong) as PoolPlayer).position}) wears ${String(state.numbers[wrong])}` });
    }
  }
  return out;
}

/** One player's joining (n 1) or leaving (n -1) a team, by trade, signing or cut. `week` is the first week it holds for, null when it was made with no regular-season week open. */
interface TeamChange {
  readonly season: number;
  readonly week: number | null;
  readonly teamId: string;
  readonly n: 1 | -1;
}

/** Every player's changes of team since the draft. */
function teamChanges(state: FranchiseState): Map<string, TeamChange[]> {
  const out = new Map<string, TeamChange[]>();
  const add = (playerId: string, change: TeamChange): void => {
    const his = out.get(playerId);
    if (his === undefined) out.set(playerId, [change]);
    else his.push(change);
  };
  const { userTeam } = state.settings;
  for (const { seasonIndex: season, week, partner, give, get } of state.trades) {
    for (const [ids, from, to] of [[give, userTeam, partner], [get, partner, userTeam]] as const) {
      for (const id of ids) {
        add(id, { season, week, teamId: from, n: -1 });
        add(id, { season, week, teamId: to, n: 1 });
      }
    }
  }
  for (const { season, week, teamId, playerId, kind } of state.moves ?? []) add(playerId, { season, week, teamId, n: kind === "sign" ? 1 : -1 });
  return out;
}

/**
 * Whether a player was on one of these teams for a week's games. Trades and moves are two logs, and
 * two entries of one week don't say which came first, so each team's joinings and leavings up to that
 * week are added up instead, as movesProblem does: 1 is on it. An entry with no week was made when the
 * regular season's games were all final, so it holds for the playoffs only.
 */
function wasOn(state: FranchiseState, drafted: string | undefined, changes: readonly TeamChange[], injury: PlayerInjury, teams: readonly string[]): boolean {
  const { index, playoffs } = state.season;
  const inPlayoffs = playoffs.results.some((r) => r.gameId === injury.gameId);
  const holds = changes.filter((c) => c.season < index || (c.week === null ? inPlayoffs : c.week <= injury.week));
  return teams.some((t) => holds.filter((c) => c.teamId === t).reduce((n, c) => n + c.n, drafted === t ? 1 : 0) === 1);
}

/** M5: the first stored injury that can't have happened, or null: an unknown player, a position that is never hurt, a game not final or not his team's at the time, no game missed, or the same injury twice. */
function injuryProblem(state: FranchiseState): string | null {
  const injuries = state.injuries ?? [];
  if (injuries.length === 0) return null;
  const final = new Map([...state.season.results, ...state.season.playoffs.results].map((r) => [r.gameId, r]));
  const drafted = new Map(state.draft.picks.map((p) => [p.playerId, state.draft.slots[p.overallPick - 1]]));
  const positions = new Map(state.players.map((p) => [p.id, p.position]));
  const seen = new Set<string>();
  const moved = teamChanges(state);
  for (const i of injuries) {
    const position = positions.get(i.playerId);
    if (position === undefined) return `an injury is stored for unknown player ${i.playerId}`;
    if (position === "K" || position === "P") return `${i.playerId}, a ${position}, has an injury`;
    const game = final.get(i.gameId);
    if (game === undefined) return `${i.playerId} was hurt in ${i.gameId}, which is not final`;
    if (i.week !== game.week) return `${i.playerId} was hurt in week ${i.week}, ${i.gameId} is in week ${game.week}`;
    if (!(Number.isInteger(i.gamesOut) && i.gamesOut >= 1)) return `${i.playerId} is out ${i.gamesOut} games`;
    if (!wasOn(state, drafted.get(i.playerId), moved.get(i.playerId) ?? [], i, [game.home, game.away])) return `${i.playerId} was hurt in ${i.gameId}, which his team did not play`;
    const key = `${i.playerId} ${i.gameId}`;
    if (seen.has(key)) return `${i.playerId}'s injury in ${i.gameId} is stored twice`;
    seen.add(key);
  }
  return null;
}

/** The first way the parts of a parsed save fail to hang together, or null. */
function inconsistency(state: FranchiseState): string | null {
  const teamIds = new Set(state.teams.map((t) => t.id));
  if (teamIds.size !== state.teams.length) return "two teams share an id";
  if (!teamIds.has(state.settings.userTeam)) return `the user's team ${state.settings.userTeam} is not in the league`;
  if (state.settings.draftSlot !== null && state.settings.draftSlot > state.teams.length) return `draft slot ${state.settings.draftSlot} is past the last team`;

  if (state.settings.office?.opinions === true && !movesOn(state)) return "opinions are on and roster moves, which they need, are off";

  const playerIds = new Set(state.players.map((p) => p.id));
  if (playerIds.size !== state.players.length) return "two players share an id";

  const rankKeys = Object.keys(state.season.priorRanks);
  if (rankKeys.length !== teamIds.size || rankKeys.some((t) => !teamIds.has(t))) return "the prior division places are not one per team";
  const rosterKeys = Object.keys(state.rosters);
  if (rosterKeys.length !== teamIds.size || rosterKeys.some((t) => !teamIds.has(t))) return "the rosters are not one per team";
  const rostered = new Set<string>();
  for (const [team, ids] of Object.entries(state.rosters)) {
    for (const id of ids) {
      if (!playerIds.has(id)) return `${team}'s roster holds unknown player ${id}`;
      if (rostered.has(id)) return `${id} is on two rosters`;
      rostered.add(id);
    }
  }
  for (const id of Object.keys(state.numbers)) if (!rostered.has(id)) return `${id} has a number and no team`;

  // M5: an order may still list a player traded away, so only his id and position are checked.
  if (state.depth !== undefined) {
    const positions = new Map(state.players.map((p) => [p.id, p.position]));
    for (const [position, ids] of Object.entries(state.depth)) {
      const listed = new Set<string>();
      for (const id of ids) {
        const plays = positions.get(id);
        if (plays === undefined) return `the ${position} depth order holds unknown player ${id}`;
        if (plays !== position) return `the ${position} depth order holds ${id}, a ${plays}`;
        if (listed.has(id)) return `the ${position} depth order lists ${id} twice`;
        listed.add(id);
      }
    }
  }

  if (state.stamina !== undefined) for (const id of Object.keys(state.stamina)) if (!playerIds.has(id)) return `stamina is stored for unknown player ${id}`;
  if (state.settings.roster?.rotation === true) {
    const without = state.players.find((p) => state.stamina?.[p.id] === undefined);
    if (without !== undefined) return `rotation is on and ${without.id} has no stamina`;
  }

  const injured = injuryProblem(state);
  if (injured !== null) return injured;

  const { slots, picks, targets } = state.draft;
  if (slots.some((t) => !teamIds.has(t))) return "a draft slot belongs to no team";
  if (picks.length > slots.length) return "more picks than draft slots";
  const { draftSlot } = state.settings;
  if (draftSlot !== null && slots[draftSlot - 1] !== state.settings.userTeam) return `the user chose slot ${draftSlot} but does not own it`;
  const picked = new Set<string>();
  for (const [i, p] of picks.entries()) {
    if (p.overallPick !== i + 1) return `pick ${i + 1} is stored as pick ${p.overallPick}`;
    if (!playerIds.has(p.playerId)) return `pick ${p.overallPick} is unknown player ${p.playerId}`;
    if (picked.has(p.playerId)) return `${p.playerId} was picked twice`;
    picked.add(p.playerId);
  }
  // Trades move players between rosters, so the rostered players are exactly the picked ones. With
  // roster moves on the ledger below says who is where instead (movesProblem).
  if (!movesOn(state) && (picked.size !== rostered.size || [...picked].some((id) => !rostered.has(id)))) return "the rosters do not hold exactly the drafted players";
  for (const id of targets) if (!playerIds.has(id)) return `target ${id} is not a pool player`;
  const done = picks.length === slots.length;
  if ((state.phase === "draft") === done) return `phase ${state.phase} with ${picks.length} of ${slots.length} picks made`;

  const { schedule, results, playoffs } = state.season;
  const scheduled = new Map(schedule.map((g) => [g.id, g]));
  if (scheduled.size !== schedule.length) return "two scheduled games share an id";
  for (const g of schedule) if (!teamIds.has(g.home) || !teamIds.has(g.away)) return `scheduled game ${g.id} names a team not in the league`;
  for (const r of results) {
    const g = scheduled.get(r.gameId);
    if (g === undefined) return `result ${r.gameId} is for no scheduled game`;
    if (g.week !== r.week || g.home !== r.home || g.away !== r.away) return `result ${r.gameId} does not match its scheduled game`;
  }
  const playoffGames = new Map(playoffs.games.map((g) => [g.id, g]));
  if (playoffGames.size !== playoffs.games.length) return "two playoff games share an id";
  for (const r of playoffs.results) {
    const g = playoffGames.get(r.gameId);
    if (g === undefined) return `playoff result ${r.gameId} is for no playoff game`;
    if (g.week !== r.week || g.home !== r.home || g.away !== r.away) return `playoff result ${r.gameId} does not match its game`;
  }
  for (const t of state.trades) {
    if (!teamIds.has(t.partner)) return "a trade names a team not in the league";
    for (const id of [...t.give, ...t.get]) if (!playerIds.has(id)) return `a trade names unknown player ${id}`;
  }
  return movesProblem(state);
}

/**
 * The state to save under `build`: `lastBuild` becomes `build` only when the state meets every
 * rule-dependent check of this build. A franchise loaded with warnings keeps its earlier
 * `lastBuild` (or `createdWith`), so the next load under this build still shows the warnings
 * rather than refusing the same old-rules state as damaged. Once the offending part has been made
 * again under this build's rules (a new bracket, new rosters), the next save stamps this build.
 */
export function stampBuild(state: FranchiseState, data: FranchiseData, build: FranchiseBuild): FranchiseState {
  return ruleMismatches(state, data).length === 0 ? { ...state, lastBuild: build } : state;
}

/**
 * A parsed save, checked and ready to play under this build. `badSave` when a structural check
 * fails; the draft's and standings' own typed errors when the stored draft can't finish or a stored
 * result can't be counted under this data. Rule-dependent checks refuse only a save written under
 * this build (`lastBuild`, else `createdWith`, equal to `build`); under another build, or with no recorded build, the
 * franchise loads and each mismatch is a warning. The user's game in progress must be his game in
 * the open week or round; written under another build it restarts from kickoff (H4).
 */
export function restoreFranchise(state: FranchiseState, data: FranchiseData, build: FranchiseBuild): FranchiseResult<FranchiseLoad> {
  const bad = inconsistency(state) ?? rosterShapeProblem(state) ?? seasonShapeProblem(state) ?? seasonStatsProblem(state) ?? trainingProblem(state);
  if (bad !== null) return err({ code: "badSave", reason: bad });
  const missing = rosterDataProblem(state, data);
  if (missing !== null) return err(missing);
  const draft = checkDraft(state, data);
  if (!draft.ok) return draft;
  const st = standings(state, data);
  if (!st.ok) return st;
  // The build the save was last written under, or for a save from before lastBuild the one it was created under.
  const written = state.lastBuild ?? state.createdWith;
  const sameAsSave = written !== undefined && sameBuild(written, build);
  const mismatches = ruleMismatches(state, data);
  const first = mismatches[0];
  if (sameAsSave && first !== undefined) return err({ code: "badSave", reason: first.reason });
  const warnings = sameAsSave ? [] : mismatches;
  const held = state.userGameInProgress;
  if (held === undefined || held === null) return ok({ state, userGame: "none", warnings });
  const cur = currentUserGame(state, data);
  if (!cur.ok || cur.value === null || cur.value.gameId !== held.gameId) return err({ code: "badSave", reason: `the game in progress ${held.gameId} is not the user's open game` });
  if (sameBuild(held.build, build)) return ok({ state, userGame: "kept", warnings });
  return ok({ state: { ...state, userGameInProgress: { gameId: held.gameId, log: [], build } }, userGame: "restarted", warnings });
}
