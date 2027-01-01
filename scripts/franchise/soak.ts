// The franchise soak (M4 milestone I, I2 and I5): all-AI franchises from the draft to the champion,
// every invariant of milestones A to G checked along the way, and the season report.
//
//   node --import ./scripts/engine/register.mjs scripts/franchise/soak.ts [--first 1] [--count 100] [--report <file.md>] [--digests <file.json>]
//   node --import ./scripts/engine/register.mjs scripts/franchise/soak.ts --all-on [--first <seed>] [--count <n>] [--reload <n>]
//
// `--all-on` (M5 milestone E5): depth, rotation, injuries, training and standouts on, T00's project
// the AI rule's pick. `--reload n`: the first n franchises are also saved before week 11 (after the
// trade deadline), loaded with freshly read data and played out, and must end the same. It writes no
// report file and no digests.
//
// Every game is played with clock sense on, as the app plays it. `--no-clock-sense` plays with it
// off, as franchises played before it, and can't be combined with --report or --digests. Coach styles
// are off, as the committed report and digests have them; `--coach-styles` plays with them on, as the
// app's new franchises do, with the same limits. The printed report says when either is not the default.
//
// Each franchise is sim:season's (scripts/franchise/season.ts: user team T00 on auto-draft, every
// game simmed headless, createFranchise's default kit settings), plus one scripted trade offer
// from the user's team whenever the trade window is open before a week (designed, DECISIONS.md
// "Franchise soak"), so G's checks see accepted and refused trades, and one more the first week
// after the deadline, which must be refused windowClosed (G1). The offers come from the
// script's own generator, seeded from the franchise seed; nothing in the franchise layer reads it.
//
// The checks are written from the spec's criteria against the public API and the stored state,
// not by calling the code that builds them where the spec gives a rule (the schedule formula, the
// roster limits, the box scores). Every problem is collected with the franchise seed; the soak never
// stops at the first. `--digests` writes the sha256 of each franchise's state after the draft,
// after the regular season and at the end (the CI slice, test/fixtures/franchise-season-digests.json).
//
// The report (I5) is reported, not gated, and nothing is tuned toward it. The NFL figure is read
// from data/reference/nfl-win-pct.json, which the pipeline writes (uv run --project pipeline python
// -m pipeline.franchise); without that file the report says it is a gap.

import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { jerseyNumberAllowed, POSITIONS } from "../../packages/shared/src/engine";
import type { Position } from "../../packages/shared/src/engine";
import type { FranchiseBuild, FranchiseData, FranchiseState, PoolPlayer, ScheduleKind, TeamId, TradeOffer } from "../../packages/shared/src/franchise";
import { parseFranchiseSave } from "../../packages/shared/src/franchise-schema";
import { aiProjectPick, bracket, checkDraft, createFranchise, depthChart, evaluateTrade, openWeek, poolCounts, proposeTrade, restoreFranchise, rosterLimits, runDraft, setAutoDraft, setProject, simFranchiseTo, standings, tradeWindow } from "../../packages/sim/src/franchise/index";
import { Rng } from "../../packages/sim/src/rng";
import { REPO } from "../game/data";
import { coachNote, loadFranchiseFor } from "./data";
import { draftFranchise, must, playPlayoffs, playRegularSeason, USER_TEAM } from "./season";

/** I2: the soak's franchise seeds are FIRST to FIRST + COUNT - 1; the CI slice is the first CI_SLICE of them. */
export const SOAK_FIRST_SEED = 1;
export const SOAK_COUNT = 100;
export const CI_SLICE = 3;
export const DIGESTS_FILE = "test/fixtures/franchise-season-digests.json";
export const NFL_REFERENCE_FILE = "data/reference/nfl-win-pct.json";

/** A fixed build for the load check: the soak's states carry none, so restoreFranchise reports every rule check as a warning, and the soak requires none. */
const SOAK_BUILD: FranchiseBuild = { dataHash: "soak", franchiseDataHash: "soak", codeHash: "soak" };

export interface FranchiseDigests {
  readonly seed: number;
  readonly drafted: string;
  readonly regularSeason: string;
  readonly final: string;
  /** The same two states with the season stats (`lines`, `linesFrom`) taken out: the digests from before stats were kept, so a change to stats alone shows as one. */
  readonly withoutStats: { readonly regularSeason: string; readonly final: string };
}

export interface SoakTeamSeason {
  readonly teamId: TeamId;
  readonly pct: number;
  readonly wins: number;
  readonly losses: number;
  readonly ties: number;
}

export interface SoakFranchise {
  readonly seed: number;
  readonly digests: FranchiseDigests;
  readonly problems: readonly string[];
  readonly teams: readonly SoakTeamSeason[];
  /** Home score minus away score, every regular-season game. */
  readonly margins: readonly number[];
  /** B14's measure after the draft: SD across the teams of the unrounded mean overall of each team's projected starters, and the best and worst team's mean. */
  readonly spread: { readonly sd: number; readonly best: number; readonly worst: number };
  readonly champion: TeamId;
  /** The champion's seed in its conference. */
  readonly championSeed: number;
  readonly offers: number;
  readonly accepted: number;
  /** G1: offers made with the trade window closed (one a franchise, after the deadline), each required to be refused windowClosed. */
  readonly closedOffers: number;
}

/**
 * Every finite number to the nearest 1e-6, -0 as 0, before hashing: the same rule as the motion
 * references (packages/app/test/stable-digest.ts), so a one-ulp difference in V8's C++ math between
 * arm64 and x64 doesn't change a digest. A change of 1e-6 or more still does.
 */
const roundFloats = (_key: string, value: unknown): unknown => {
  if (typeof value !== "number" || !Number.isFinite(value)) return value;
  const r = Math.round(value * 1e6) / 1e6;
  return Object.is(r, -0) ? 0 : r;
};
const sha = (state: FranchiseState): string => createHash("sha256").update(JSON.stringify(state, roundFloats)).digest("hex");

const withoutStats = (state: FranchiseState): FranchiseState => {
  const out = { ...state };
  Reflect.deleteProperty(out, "lines");
  Reflect.deleteProperty(out, "linesFrom");
  return out;
};

function sampleSd(xs: readonly number[]): number {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

// ---------------------------------------------------------------- invariants

type Problems = string[];

/** A2 and A4: the league's shape and the pool. */
function checkLeagueAndPool(s: FranchiseState, data: FranchiseData, out: Problems): void {
  const teams = data.league.conferences.length * data.league.divisions.length * data.league.teamsPerDivision;
  if (s.teams.length !== teams) out.push(`A2: ${s.teams.length} teams, want ${teams}`);
  if (new Set(s.teams.map((t) => t.id)).size !== s.teams.length) out.push("A2: two teams share an id");
  if (new Set(s.teams.map((t) => `${t.place} ${t.nickname}`)).size !== s.teams.length) out.push("A2: two teams share a name");
  for (const c of data.league.conferences) {
    for (const d of data.league.divisions) {
      const n = s.teams.filter((t) => t.conference === c.id && t.division === d).length;
      if (n !== data.league.teamsPerDivision) out.push(`A2: ${c.id} ${d} has ${n} teams`);
    }
  }
  const want = poolCounts(data);
  for (const p of POSITIONS) {
    const n = s.players.filter((x) => x.position === p).length;
    if (n !== want[p]) out.push(`A4: the pool has ${n} ${p}, want ${want[p]}`);
  }
  if (new Set(s.players.map((x) => x.id)).size !== s.players.length) out.push("A4: two pool players share an id");
  if (new Set(s.players.map((x) => x.name)).size !== s.players.length) out.push("A4: two pool players share a full name");
  for (const x of s.players) {
    for (const v of [...Object.values(x.ratings), ...Object.values(x.skills)]) {
      if (!Number.isInteger(v) || v < 0 || v > 99) {
        out.push(`A4: ${x.id} has a rating ${v}`);
        break;
      }
    }
  }
}

/** B3 and B9, and after every accepted trade G6: every roster full, inside its limits, no player twice, unique legal numbers. */
function checkRosters(s: FranchiseState, data: FranchiseData, tag: string, out: Problems): void {
  const limits = rosterLimits(data);
  const index = new Map(s.players.map((x) => [x.id, x]));
  const seen = new Set<string>();
  for (const t of s.teams) {
    const ids = s.rosters[t.id] ?? [];
    if (ids.length !== data.roster.rosterSize) out.push(`${tag}: ${t.id} has ${ids.length} players`);
    const counts: Partial<Record<Position, number>> = {};
    const worn = new Set<number>();
    for (const id of ids) {
      if (seen.has(id)) out.push(`${tag}: ${id} is on two rosters`);
      seen.add(id);
      const p = index.get(id);
      if (p === undefined) {
        out.push(`${tag}: ${t.id} holds unknown player ${id}`);
        continue;
      }
      counts[p.position] = (counts[p.position] ?? 0) + 1;
      const n = s.numbers[id];
      if (n === undefined || !jerseyNumberAllowed(data.game.engine.rules, p.position, n)) out.push(`${tag}: ${id} (${p.position}) wears ${String(n)}`);
      else if (worn.has(n)) out.push(`${tag}: two players on ${t.id} wear ${n}`);
      else worn.add(n);
    }
    for (const p of POSITIONS) {
      const c = counts[p] ?? 0;
      if (c < limits[p].min || c > limits[p].max) out.push(`${tag}: ${t.id} has ${c} ${p}, limits ${limits[p].min} to ${limits[p].max}`);
    }
  }
}

/** B1 and B3: the order and the picks. */
function checkDraftDone(s: FranchiseState, data: FranchiseData, out: Problems): void {
  const teams = s.teams.length;
  const total = teams * data.roster.rosterSize;
  if (s.phase !== "regularSeason") out.push(`B3: after the draft the phase is ${s.phase}`);
  if (s.draft.slots.length !== total || s.draft.picks.length !== total) out.push(`B1: ${s.draft.slots.length} slots and ${s.draft.picks.length} picks, want ${total}`);
  const round1 = s.draft.slots.slice(0, teams);
  if (new Set(round1).size !== teams) out.push("B1: round 1 does not hold every team once");
  for (let r = 0; r * teams < s.draft.slots.length; r++) {
    const round = s.draft.slots.slice(r * teams, (r + 1) * teams);
    const want = r % 2 === 0 ? round1 : [...round1].reverse();
    if (!isDeepStrictEqual(round, want)) out.push(`B1: round ${r + 1} is not the snake order`);
  }
  const checked = checkDraft(s, data);
  if (!checked.ok) out.push(`B3: checkDraft ${JSON.stringify(checked.error)}`);
  checkRosters(s, data, "B3/B9", out);
}

const KIND_COUNTS: Readonly<Record<ScheduleKind, { readonly games: number; readonly home: number }>> = {
  division: { games: 6, home: 3 },
  conferenceRotation: { games: 4, home: 2 },
  otherConferenceRotation: { games: 4, home: 2 },
  samePlace: { games: 2, home: 1 },
  extra: { games: 1, home: -1 },
};

/** C1, C2 and C4 on the stored schedule. */
function checkSchedule(s: FranchiseState, data: FranchiseData, out: Problems): void {
  const { schedule } = s.season;
  const cfg = data.schedule;
  const teams = new Map(s.teams.map((t) => [t.id, t]));
  if (schedule.length !== (s.teams.length * cfg.gamesPerTeam) / 2) out.push(`C1: ${schedule.length} games`);
  if (new Set(schedule.map((g) => g.id)).size !== schedule.length) out.push("C1: two games share an id");
  const hostConf = data.league.conferences[cfg.extraGameHost[s.season.index % cfg.extraGameHost.length] as number]?.id;
  for (const t of s.teams) {
    const mine = schedule.filter((g) => g.home === t.id || g.away === t.id);
    if (mine.length !== cfg.gamesPerTeam) out.push(`C1: ${t.id} has ${mine.length} games`);
    for (const [kind, want] of Object.entries(KIND_COUNTS) as [ScheduleKind, (typeof KIND_COUNTS)[ScheduleKind]][]) {
      const k = mine.filter((g) => g.kind === kind);
      if (k.length !== want.games) out.push(`C1: ${t.id} has ${k.length} ${kind} games`);
      const home = k.filter((g) => g.home === t.id).length;
      if (want.home >= 0 && home !== want.home) out.push(`C1: ${t.id} hosts ${home} of its ${kind} games`);
      for (const g of k) {
        const o = teams.get(g.home === t.id ? g.away : g.home);
        if (o === undefined) continue;
        const sameConf = o.conference === t.conference;
        const sameDiv = sameConf && o.division === t.division;
        const ok = kind === "division" ? sameDiv : kind === "conferenceRotation" || kind === "samePlace" ? sameConf && !sameDiv : !sameConf;
        if (!ok) out.push(`C1: ${g.id} is a ${kind} game between ${t.id} and ${o.id}`);
      }
    }
    const division = mine.filter((g) => g.kind === "division");
    for (const o of s.teams.filter((x) => x.id !== t.id && x.conference === t.conference && x.division === t.division)) {
      if (!division.some((g) => g.home === t.id && g.away === o.id) || !division.some((g) => g.away === t.id && g.home === o.id)) out.push(`C1: ${t.id} does not meet ${o.id} home and away`);
    }
    const extra = mine.find((g) => g.kind === "extra");
    if (extra !== undefined) {
      const o = extra.home === t.id ? extra.away : extra.home;
      if (mine.filter((g) => g.home === o || g.away === o).length !== 1) out.push(`C1: ${t.id}'s extra game is against ${o}, whom it also plays otherwise`);
      if (teams.get(extra.home)?.conference !== hostConf) out.push(`C2: extra game ${extra.id} is not hosted by ${String(hostConf)}`);
    }
    const homes = mine.filter((g) => g.home === t.id).length;
    const wantHomes = t.conference === hostConf ? 9 : 8;
    if (homes !== wantHomes) out.push(`C2: ${t.id} has ${homes} home games, want ${wantHomes}`);
    const weeks = new Set(mine.map((g) => g.week));
    if (weeks.size !== mine.length) out.push(`C4: ${t.id} plays twice in a week`);
    const byes = Array.from({ length: cfg.weeks }, (_, i) => i + 1).filter((w) => !weeks.has(w));
    if (byes.length !== 1 || (byes[0] as number) < cfg.byes.firstWeek || (byes[0] as number) > cfg.byes.lastWeek) out.push(`C4: ${t.id} rests in weeks ${byes.join(", ")}`);
  }
  for (let w = 1; w <= cfg.weeks; w++) {
    const n = schedule.filter((g) => g.week === w).length;
    const resting = s.teams.length - 2 * n;
    if (w < cfg.byes.firstWeek || w > cfg.byes.lastWeek) {
      if (resting !== 0) out.push(`C4: week ${w} has ${n} games`);
    } else if (resting % 2 !== 0 || resting > cfg.byes.maxPerWeek) out.push(`C4: ${resting} teams rest in week ${w}`);
  }
  if (schedule.some((g) => g.week < 1 || g.week > cfg.weeks)) out.push("C4: a game outside the weeks");
}

/** D, E8 and E9 at the end of the regular season. */
function checkRegularSeason(s: FranchiseState, data: FranchiseData, out: Problems): void {
  const { schedule, results } = s.season;
  if (results.length !== schedule.length) out.push(`E8: ${results.length} results for ${schedule.length} games`);
  const sameGames = results.every((r, i) => r.gameId === schedule[i]?.id);
  if (!sameGames) out.push("E8: the results are not the schedule's games in schedule order");
  let wins = 0;
  let losses = 0;
  let ties = 0;
  for (const r of results) {
    if (r.box.home.points !== r.score.home || r.box.away.points !== r.score.away) out.push(`E9: ${r.gameId}'s box points are not its score`);
    if (r.box.home.byPeriod.reduce((a, b) => a + b, 0) !== r.score.home || r.box.away.byPeriod.reduce((a, b) => a + b, 0) !== r.score.away) out.push(`E9: ${r.gameId}'s line score does not add up`);
    if (r.touchdowns.home * 6 > r.score.home || r.touchdowns.away * 6 > r.score.away) out.push(`E9: ${r.gameId} has more touchdowns than its score allows`);
    if (r.score.home === r.score.away) ties++;
    else {
      wins++;
      losses++;
    }
  }
  const st = standings(s, data);
  if (!st.ok) {
    out.push(`D: standings ${JSON.stringify(st.error)}`);
    return;
  }
  const v = st.value;
  const sum = (k: "wins" | "losses" | "ties"): number => v.teams.reduce((a, t) => a + t[k], 0);
  if (sum("wins") !== wins || sum("losses") !== losses || sum("ties") !== 2 * ties) out.push(`E8: standings count ${sum("wins")}-${sum("losses")}-${sum("ties")}, the results ${wins}-${losses}-${2 * ties}`);
  for (const t of v.teams) if (t.wins + t.losses + t.ties !== data.schedule.gamesPerTeam) out.push(`E8: ${t.teamId} has ${t.wins + t.losses + t.ties} games`);
  for (const d of v.divisions) {
    const ids = d.order.map((p) => p.teamId);
    const want = s.teams.filter((t) => t.conference === d.conference && t.division === d.division).map((t) => t.id);
    if (ids.length !== want.length || new Set(ids).size !== ids.length || ids.some((id) => !want.includes(id))) out.push(`D: ${d.conference} ${d.division}'s order is not its teams once each`);
    if (d.order.some((p, i) => p.place !== i + 1)) out.push(`D: ${d.conference} ${d.division}'s places are not 1 to ${d.order.length}`);
    const byId = new Map(v.teams.map((t) => [t.teamId, t.pct]));
    for (let i = 1; i < ids.length; i++) if ((byId.get(ids[i] as string) as number) > (byId.get(ids[i - 1] as string) as number)) out.push(`D: ${ids[i]} is placed under a team with a worse percentage`);
  }
  const winners = new Set(v.divisions.map((d) => d.order[0]?.teamId));
  for (const c of v.conferences) {
    if (c.seeds.length !== data.playoffs.seedsPerConference) out.push(`F1: ${c.conference} has ${c.seeds.length} seeds`);
    const divs = data.league.divisions.length;
    c.seeds.forEach((sd, i) => {
      if (sd.seed !== i + 1) out.push(`F1: ${c.conference}'s seed ${i + 1} is numbered ${sd.seed}`);
      if (sd.divisionWinner !== i < divs || winners.has(sd.teamId) !== i < divs) out.push(`F1: ${c.conference}'s seed ${sd.seed} (${sd.teamId}) is in the wrong group`);
    });
  }
}

/** F: the playoffs at the end, and the bracket. */
function checkPlayoffs(s: FranchiseState, data: FranchiseData, out: Problems): { champion: TeamId; seed: number } {
  const { games, results } = s.season.playoffs;
  const perConf = data.playoffs.seedsPerConference;
  const want = data.league.conferences.length * (perConf - 1) + 1;
  if (s.phase !== "complete") out.push(`F4: the phase is ${s.phase}`);
  if (games.length !== want || results.length !== want) out.push(`F4: ${games.length} playoff games and ${results.length} results, want ${want}`);
  for (const r of results) {
    if (r.score.home === r.score.away) out.push(`F4: ${r.gameId} is tied`);
    if (!r.gameId.startsWith("post")) out.push(`F4: ${r.gameId} is not a postseason id`);
    if (r.box.home.points !== r.score.home || r.box.away.points !== r.score.away) out.push(`E9: ${r.gameId}'s box points are not its score`);
  }
  const b = bracket(s, data);
  if (!b.ok) {
    out.push(`F5: bracket ${JSON.stringify(b.error)}`);
    return { champion: "", seed: 0 };
  }
  if (b.value.provisional) out.push("F5: the bracket is provisional after the playoffs");
  const title = games.find((g) => g.conference === null);
  const titleResult = results.find((r) => r.gameId === title?.id);
  const winner = titleResult === undefined ? null : titleResult.score.home > titleResult.score.away ? titleResult.home : titleResult.away;
  if (b.value.champion === null || b.value.champion !== winner) out.push(`F4: champion ${String(b.value.champion)}, the title game's winner ${String(winner)}`);
  // F2: first round 2-7, 3-6, 4-5 at the higher seed; seed 1 does not play.
  for (const c of b.value.seeds) {
    const seedOf = new Map(c.seeds.map((x) => [x.teamId, x.seed]));
    const first = games.filter((g) => g.round === 1 && g.conference === c.conference).map((g) => [seedOf.get(g.home), seedOf.get(g.away)].join("-"));
    if (!isDeepStrictEqual([...first].sort(), ["2-7", "3-6", "4-5"])) out.push(`F2: ${c.conference}'s first round is ${first.join(", ")}`);
    for (const g of games.filter((x) => x.conference === c.conference)) {
      const h = seedOf.get(g.home) as number;
      const a = seedOf.get(g.away) as number;
      if (!(h < a)) out.push(`F2: ${g.id} is hosted by seed ${h} against seed ${a}`);
    }
  }
  const seed = b.value.seeds.flatMap((c) => c.seeds).find((x) => x.teamId === b.value.champion)?.seed ?? 0;
  return { champion: b.value.champion ?? "", seed };
}

/** H: the state is a valid save under this build (every structural and rule check) and survives JSON. */
function checkSave(s: FranchiseState, data: FranchiseData, tag: string, out: Problems): void {
  const json = JSON.parse(JSON.stringify(s)) as unknown;
  if (!isDeepStrictEqual(json, s)) out.push(`${tag}: the state does not survive a JSON round trip`);
  const parsed = parseFranchiseSave(json);
  if (!parsed.ok) {
    out.push(`${tag}: the save schema refuses it: ${parsed.message}`);
    return;
  }
  const loaded = restoreFranchise(parsed.state, data, SOAK_BUILD);
  if (!loaded.ok) out.push(`${tag}: restoreFranchise ${JSON.stringify(loaded.error)}`);
  else if (loaded.value.warnings.length > 0) out.push(`${tag}: load warnings ${JSON.stringify(loaded.value.warnings)}`);
}

// ---------------------------------------------------------------- trades

/** A scripted offer: 1 or 2 players each way, each pair at one position, between the user and a random AI team. */
function randomOffer(s: FranchiseState, data: FranchiseData, rng: Rng): TradeOffer {
  const user = s.settings.userTeam;
  const others = s.teams.filter((t) => t.id !== user);
  const partner = (others[Math.floor(rng.nextFloat() * others.length)] as (typeof others)[number]).id;
  const index = new Map(s.players.map((x) => [x.id, x]));
  const at = (team: TeamId, p: Position): string[] => (s.rosters[team] ?? []).filter((id) => (index.get(id) as PoolPlayer).position === p);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rng.nextFloat() * xs.length)] as T;
  const pairs = rng.nextFloat() < 0.75 ? 1 : Math.min(2, data.tradeAi.maxPerSide);
  const give: string[] = [];
  const get: string[] = [];
  for (let i = 0; i < pairs; i++) {
    const p = pick(POSITIONS);
    const mine = at(user, p).filter((id) => !give.includes(id));
    const theirs = at(partner, p).filter((id) => !get.includes(id));
    if (mine.length === 0 || theirs.length === 0) continue;
    give.push(pick(mine));
    get.push(pick(theirs));
  }
  return { partner, give, get };
}

/**
 * G6: the trade moved exactly the named players. Every given player went from the user's team to the
 * partner and every received one the other way; every other player is on the team it was on; the
 * two rosters differ from before only by those players; no third team's roster changed.
 */
function checkTradeMoves(s: FranchiseState, next: FranchiseState, offer: TradeOffer, tag: string, out: Problems): void {
  const user = s.settings.userTeam;
  const owners = (st: FranchiseState): Map<string, TeamId> => new Map(st.teams.flatMap((t) => (st.rosters[t.id] ?? []).map((id) => [id, t.id] as const)));
  const was = owners(s);
  const now = owners(next);
  const want = new Map(was);
  for (const id of offer.give) want.set(id, offer.partner);
  for (const id of offer.get) want.set(id, user);
  for (const id of new Set([...was.keys(), ...now.keys()])) {
    if (now.get(id) !== want.get(id)) out.push(`G6: ${id} is on ${String(now.get(id))}, want ${String(want.get(id))} (was ${String(was.get(id))}) (${tag})`);
  }
  const sameSet = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && isDeepStrictEqual([...a].sort(), [...b].sort());
  const minusPlus = (ids: readonly string[], minus: readonly string[], plus: readonly string[]): string[] => [...ids.filter((id) => !minus.includes(id)), ...plus];
  if (!sameSet(next.rosters[user] ?? [], minusPlus(s.rosters[user] ?? [], offer.give, offer.get))) out.push(`G6: ${user}'s roster is not its old roster less ${offer.give.join(", ")} plus ${offer.get.join(", ")} (${tag})`);
  if (!sameSet(next.rosters[offer.partner] ?? [], minusPlus(s.rosters[offer.partner] ?? [], offer.get, offer.give))) out.push(`G6: ${offer.partner}'s roster is not its old roster less ${offer.get.join(", ")} plus ${offer.give.join(", ")} (${tag})`);
  for (const t of s.teams) {
    if (t.id === user || t.id === offer.partner) continue;
    if (!isDeepStrictEqual(next.rosters[t.id], s.rosters[t.id])) out.push(`G6: a trade between ${user} and ${offer.partner} changed ${t.id}'s roster (${tag})`);
  }
  if (!isDeepStrictEqual(Object.keys(next.rosters).sort(), Object.keys(s.rosters).sort())) out.push(`G6: a trade changed the set of rosters (${tag})`);
}

/**
 * G1 (the window closed for good once a week 10 game is final): the window first reads closed after
 * week afterWeek + 1, and an offer then is refused by evaluateTrade and proposeTrade with windowClosed, reason deadlinePassed, and leaves the
 * state as it was. The expected answer is built here from the spec, not read from tradeWindow.
 */
function offerClosed(s: FranchiseState, data: FranchiseData, offer: TradeOffer, out: Problems): void {
  const lastWeek = s.season.results.reduce((a, r) => Math.max(a, r.week), 0);
  const tag = `after week ${lastWeek}, window closed, offer ${JSON.stringify(offer)}`;
  const { afterWeek } = data.tradeAi.tradeDeadline;
  if (lastWeek !== afterWeek + 1) {
    out.push(`G1: the window first read closed after week ${lastWeek}, want the week after the deadline, ${afterWeek + 1} (${tag})`);
    return;
  }
  const done = new Set(s.season.results.map((r) => r.gameId));
  const unplayed = s.season.schedule.filter((g) => !done.has(g.id)).map((g) => g.week);
  const want = { code: "windowClosed", reason: "deadlinePassed", openWeek: unplayed.length === 0 ? null : Math.min(...unplayed), afterWeek };
  const before = JSON.stringify(s);
  const preview = evaluateTrade(s, data, offer);
  if (JSON.stringify(s) !== before) out.push(`G4: evaluateTrade changed the state (${tag})`);
  const r = proposeTrade(s, data, offer);
  if (!isDeepStrictEqual(preview.answer, want)) out.push(`G1: evaluateTrade answered ${JSON.stringify(preview.answer)}, want ${JSON.stringify(want)} (${tag})`);
  if (!isDeepStrictEqual(r.answer, want)) out.push(`G1: proposeTrade answered ${JSON.stringify(r.answer)}, want ${JSON.stringify(want)} (${tag})`);
  if (r.state !== s || JSON.stringify(s) !== before) out.push(`G1: an offer with the window closed changed the state (${tag})`);
}

/** G4, G5, G6, G7 around one offer while the window is open, and Locked 8 (a refused offer, valid or not, leaves the state as it was). Returns the state after it. */
function offerTrade(s: FranchiseState, data: FranchiseData, offer: TradeOffer, out: Problems): { state: FranchiseState; accepted: boolean } {
  const tag = `week ${String(openWeek(s))} offer ${JSON.stringify(offer)}`;
  const before = JSON.stringify(s);
  const preview = evaluateTrade(s, data, offer);
  if (JSON.stringify(s) !== before) out.push(`G4: evaluateTrade changed the state (${tag})`);
  const r = proposeTrade(s, data, offer);
  if (!isDeepStrictEqual(r.answer, preview.answer)) out.push(`G4: evaluateTrade answered ${preview.answer.code}, proposeTrade ${r.answer.code} (${tag})`);
  if (r.answer.code !== "accepted") {
    if (r.state !== s || JSON.stringify(s) !== before) out.push(`Locked 8: a refused offer changed the state (${tag})`);
    return { state: s, accepted: false };
  }
  const a = r.answer;
  if (!("gap" in a)) out.push(`G5: accepted without its numbers, which only opinions leave out (${tag})`);
  else if (!(a.valueAfter >= a.valueBefore) || !(a.gap >= a.margin)) out.push(`G5: accepted with value ${a.valueBefore} -> ${a.valueAfter}, gap ${a.gap}, margin ${a.margin} (${tag})`);
  const next = r.state;
  if (!isDeepStrictEqual(next.season.results, s.season.results) || !isDeepStrictEqual(next.season.schedule, s.season.schedule)) out.push(`G7: a trade changed stored results or the schedule (${tag})`);
  if (!isDeepStrictEqual(next.players, s.players)) out.push(`G6: a trade changed the players (${tag})`);
  checkTradeMoves(s, next, offer, tag, out);
  checkRosters(next, data, `G6 (${tag})`, out);
  return { state: next, accepted: true };
}

// ---------------------------------------------------------------- M5 switches on (--all-on, --reload)

/** The week a reload check saves before: past the trade deadline, so no later offer changes the state. */
const RELOAD_WEEK = 11;

export interface SoakOptions {
  readonly allOn?: boolean;
  /** Every team calls through its coordinators, as in the app's new franchises. */
  readonly coachStyles?: boolean;
  /** Data read again, to load and play out the mid-season save with. Absent: no reload check. */
  readonly reload?: FranchiseData;
  /** Sees the state each regular-season week is played from, then the state after the regular season. */
  readonly watch?: (state: FranchiseState) => void;
}

/** draftFranchise with every M5 switch, training and standouts on, and a project named for the user's team so all 32 train. */
function draftAllOn(data: FranchiseData, seed: number): FranchiseState {
  const made = must(createFranchise(data, { seed, userTeam: USER_TEAM, standouts: true, roster: { depth: true, rotation: true, injuries: true }, training: true }), `seed ${seed}: createFranchise`);
  const state = must(runDraft(must(setAutoDraft(made, true), `seed ${seed}: setAutoDraft`), data), `seed ${seed}: runDraft`).state;
  const pick = aiProjectPick(state, data, USER_TEAM);
  return pick === null ? state : must(setProject(state, data, pick.playerId), `seed ${seed}: setProject`);
}

/** The mid-season save, loaded and played out, ends as the season that never stopped did. */
function checkReload(json: string, final: FranchiseState, champion: TeamId, data: FranchiseData, out: Problems): void {
  const tag = `H reload before week ${RELOAD_WEEK}`;
  const parsed = parseFranchiseSave(JSON.parse(json) as unknown);
  if (!parsed.ok) {
    out.push(`${tag}: the save schema refuses it: ${parsed.message}`);
    return;
  }
  const loaded = restoreFranchise(parsed.state, data, SOAK_BUILD);
  if (!loaded.ok) {
    out.push(`${tag}: restoreFranchise ${JSON.stringify(loaded.error)}`);
    return;
  }
  const run = must(simFranchiseTo(loaded.value.state, data, data.schedule.weeks + 1), `${tag}: simFranchiseTo`);
  if (run.failed !== null) throw new Error(`${tag}: ${run.failed.gameId} threw: ${run.failed.message}`);
  const end = playPlayoffs(run.state, data);
  const winner = must(bracket(end, data), "bracket").champion;
  if (winner !== champion) out.push(`${tag}: champion ${String(winner)}, without the reload ${champion}`);
  if (!isDeepStrictEqual(end.injuries ?? [], final.injuries ?? [])) out.push(`${tag}: the injuries differ`);
  if (sha(end) !== sha(final)) out.push(`${tag}: the final state differs`);
}

// ---------------------------------------------------------------- one franchise

function spread(s: FranchiseState, data: FranchiseData): SoakFranchise["spread"] {
  const limits = rosterLimits(data);
  const means = s.teams.map((t) => {
    const chart = depthChart(s, data, t.id);
    const xs = POSITIONS.flatMap((p) => chart[p].slice(0, limits[p].min).map((x) => x.overall));
    return xs.reduce((a, b) => a + b, 0) / xs.length;
  });
  return { sd: sampleSd(means), best: Math.max(...means), worst: Math.min(...means) };
}

export function soakFranchise(data: FranchiseData, seed: number, options: SoakOptions = {}): SoakFranchise {
  const out: Problems = [];
  let s: FranchiseState;
  let drafted: FranchiseState;
  try {
    const league = options.allOn === true ? draftAllOn(data, seed) : draftFranchise(data, seed);
    drafted = options.coachStyles === true ? { ...league, settings: { ...league.settings, coachStyles: true } } : league;
  } catch (e) {
    return failed(seed, `draft: ${(e as Error).message}`);
  }
  checkLeagueAndPool(drafted, data, out);
  checkDraftDone(drafted, data, out);
  checkSchedule(drafted, data, out);
  checkSave(drafted, data, "H after the draft", out);
  const rng = Rng.fromSeed(seed);
  let offers = 0;
  let accepted = 0;
  let closedOffers = 0;
  let midSeason = "";
  try {
    const beforeWeek = (cur: FranchiseState): FranchiseState => {
      if (tradeWindow(cur, data) !== null) {
        // G1: once a franchise, the first week the window is closed, offer anyway; offerClosed
        // requires that week to be the one after the deadline. An empty draw is offered too:
        // windowClosed comes before badOffer in the answer order.
        if (closedOffers > 0) return cur;
        const offer = randomOffer(cur, data, rng);
        closedOffers++;
        offerClosed(cur, data, offer, out);
        return cur;
      }
      const lastWeek = cur.season.results.reduce((a, r) => Math.max(a, r.week), 0);
      if (lastWeek > data.tradeAi.tradeDeadline.afterWeek) out.push(`G1: the trade window is open after week ${lastWeek}, past the deadline (after week ${data.tradeAi.tradeDeadline.afterWeek})`);
      const offer = randomOffer(cur, data, rng);
      if (offer.give.length === 0) return cur;
      offers++;
      const r = offerTrade(cur, data, offer, out);
      if (r.accepted) accepted++;
      return r.state;
    };
    s = playRegularSeason(drafted, data, (cur, week) => {
      const next = beforeWeek(cur);
      if (options.reload !== undefined && week === RELOAD_WEEK) midSeason = JSON.stringify(next);
      options.watch?.(next);
      return next;
    });
  } catch (e) {
    return failed(seed, `regular season: ${(e as Error).message}`, out);
  }
  const regular = s;
  options.watch?.(regular);
  if (closedOffers === 0) out.push("G1: no offer was made with the trade window closed");
  checkRegularSeason(regular, data, out);
  checkSave(regular, data, "H after the regular season", out);
  try {
    s = playPlayoffs(regular, data);
  } catch (e) {
    return failed(seed, `playoffs: ${(e as Error).message}`, out);
  }
  const { champion, seed: championSeed } = checkPlayoffs(s, data, out);
  checkRosters(s, data, "end", out);
  checkSave(s, data, "H at the end", out);
  if (options.reload !== undefined) {
    try {
      checkReload(midSeason, s, champion, options.reload, out);
    } catch (e) {
      out.push((e as Error).message);
    }
  }
  const st = must(standings(regular, data), "standings");
  return {
    seed,
    digests: { seed, drafted: sha(drafted), regularSeason: sha(regular), final: sha(s), withoutStats: { regularSeason: sha(withoutStats(regular)), final: sha(withoutStats(s)) } },
    problems: out.map((p) => `seed ${seed}: ${p}`),
    teams: st.teams.map((t) => ({ teamId: t.teamId, pct: t.pct, wins: t.wins, losses: t.losses, ties: t.ties })),
    margins: regular.season.results.map((r) => r.score.home - r.score.away),
    spread: spread(drafted, data),
    champion,
    championSeed,
    offers,
    accepted,
    closedOffers,
  };
}

function failed(seed: number, why: string, out: Problems = []): SoakFranchise {
  return {
    seed,
    digests: { seed, drafted: "", regularSeason: "", final: "", withoutStats: { regularSeason: "", final: "" } },
    problems: [...out, why].map((p) => `seed ${seed}: ${p}`),
    teams: [],
    margins: [],
    spread: { sd: Number.NaN, best: Number.NaN, worst: Number.NaN },
    champion: "",
    championSeed: 0,
    offers: 0,
    accepted: 0,
    closedOffers: 0,
  };
}

export function runSoak(data: FranchiseData, first: number, count: number, onFranchise?: (f: SoakFranchise) => void, options: (seed: number) => SoakOptions = () => ({})): SoakFranchise[] {
  const out: SoakFranchise[] = [];
  for (let seed = first; seed < first + count; seed++) {
    const f = soakFranchise(data, seed, options(seed));
    out.push(f);
    onFranchise?.(f);
  }
  return out;
}

// ---------------------------------------------------------------- report (I5)

export interface NflReference {
  readonly seasons: readonly number[];
  readonly teamSeasons: number;
  readonly winPctSd: number;
  readonly source: string;
}

export function nflReference(): NflReference | null {
  const path = join(REPO, NFL_REFERENCE_FILE);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, "utf8")) as NflReference;
}

export interface SoakReport {
  readonly franchises: number;
  readonly failed: number;
  readonly problems: number;
  readonly teamSeasons: number;
  /** SD of team win percentage over every team-season (sample SD), and the mean of each season's own SD. */
  readonly winPctSd: number;
  readonly winPctSdWithinSeason: number;
  readonly marginSd: number;
  readonly games: number;
  /** B14's measure, averaged over the leagues, and the mean best and worst team. */
  readonly spreadSd: number;
  readonly spreadBest: number;
  readonly spreadWorst: number;
  /** Share of seasons the champion was a conference's 1 seed, and the champions by seed (index = seed). */
  readonly topSeedTitles: number;
  readonly championSeeds: readonly number[];
  readonly winless: number;
  readonly unbeaten: number;
  readonly fewestWins: number;
  readonly mostWins: number;
  readonly offers: number;
  readonly accepted: number;
  readonly closedOffers: number;
  /** The user's seat (T00, auto-draft): mean regular-season win percentage over the franchises, and its wins and losses with ties. */
  readonly userPct: number;
  readonly userWins: number;
  readonly userLosses: number;
  readonly userTies: number;
}

export function soakReport(rows: readonly SoakFranchise[]): SoakReport {
  const ok = rows.filter((r) => r.teams.length > 0);
  const pcts = ok.flatMap((r) => r.teams.map((t) => t.pct));
  const margins = ok.flatMap((r) => [...r.margins]);
  const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
  const seeds: number[] = [];
  for (const r of ok) seeds[r.championSeed] = (seeds[r.championSeed] ?? 0) + 1;
  const wins = ok.flatMap((r) => r.teams.map((t) => t.wins));
  const user = ok.flatMap((r) => r.teams.filter((t) => t.teamId === USER_TEAM));
  return {
    franchises: rows.length,
    failed: rows.length - ok.length,
    problems: rows.reduce((a, r) => a + r.problems.length, 0),
    teamSeasons: pcts.length,
    winPctSd: sampleSd(pcts),
    winPctSdWithinSeason: mean(ok.map((r) => sampleSd(r.teams.map((t) => t.pct)))),
    marginSd: sampleSd(margins),
    games: margins.length,
    spreadSd: mean(ok.map((r) => r.spread.sd)),
    spreadBest: mean(ok.map((r) => r.spread.best)),
    spreadWorst: mean(ok.map((r) => r.spread.worst)),
    topSeedTitles: ok.filter((r) => r.championSeed === 1).length / ok.length,
    championSeeds: Array.from({ length: 8 }, (_, i) => seeds[i] ?? 0).slice(1),
    winless: ok.reduce((a, r) => a + r.teams.filter((t) => t.wins === 0 && t.ties === 0).length, 0),
    unbeaten: ok.reduce((a, r) => a + r.teams.filter((t) => t.losses === 0 && t.ties === 0).length, 0),
    fewestWins: Math.min(...wins),
    mostWins: Math.max(...wins),
    offers: ok.reduce((a, r) => a + r.offers, 0),
    accepted: ok.reduce((a, r) => a + r.accepted, 0),
    closedOffers: ok.reduce((a, r) => a + r.closedOffers, 0),
    userPct: mean(user.map((t) => t.pct)),
    userWins: user.reduce((a, t) => a + t.wins, 0),
    userLosses: user.reduce((a, t) => a + t.losses, 0),
    userTies: user.reduce((a, t) => a + t.ties, 0),
  };
}

const f2 = (x: number): string => x.toFixed(2);
const f3 = (x: number): string => x.toFixed(3);

/** The soak's report followed by the sections of the old file that the soak doesn't write. */
export function keepOtherSections(text: string, old: string): string {
  const ours = new Set(text.match(/^## [A-Z]\d+:/gm));
  const others = old.split(/^(?=## )/m).filter((s) => s.startsWith("## ") && !ours.has(s.match(/^## [A-Z]\d+:/)?.[0] ?? ""));
  return others.length === 0 ? text : `${text.trimEnd()}\n\n${others.join("")}`;
}

export function renderReport(rep: SoakReport, first: number, nfl: NflReference | null, allOn = false, coaches = ""): string {
  const last = first + rep.franchises - 1;
  const nflLine = nfl === null
    ? `- NFL, for comparison: gap. ${NFL_REFERENCE_FILE} is missing; the pipeline writes it (\`uv run --project pipeline python -m pipeline.franchise\`).`
    : `- NFL, for comparison: ${f3(nfl.winPctSd)} over ${nfl.teamSeasons} team-seasons, regular seasons ${nfl.seasons[0]} to ${nfl.seasons[nfl.seasons.length - 1]} (${nfl.source}; ${NFL_REFERENCE_FILE}). The soak figure is ${f2(rep.winPctSd / nfl.winPctSd)} times it.`;
  const lines = [
    "# Franchise soak report",
    "",
    "Generated by `node --import ./scripts/engine/register.mjs scripts/franchise/soak.ts --report docs/FRANCHISE_REPORT.md` (docs/specs/m4-franchise-core.md, milestone I, I2 and I5). Do not edit by hand.",
    "",
    `${rep.franchises} all-AI franchises, seeds ${first} to ${last}: user team T00 on auto-draft, every game simmed headless, ${allOn ? "depth, rotation, injuries, training and standouts on, close calls off" : "standouts and close calls off (createFranchise's defaults)"}, one scripted trade offer from T00 before each week while the window is open, and one more the first week after the deadline (designed, docs/DECISIONS.md, Franchise soak). Simulated leagues only.`,
    ...(coaches === "" ? [] : ["", `Not the committed report's coaches: ${coaches}.`]),
    "",
    "## I2: invariants",
    "",
    `- Franchises that did not reach a champion: ${rep.failed}.`,
    `- Invariant violations (A to H, listed in scripts/franchise/soak.ts): ${rep.problems}.`,
    `- Trade offers made while the window was open: ${rep.offers}, accepted: ${rep.accepted} (${(100 * rep.accepted / rep.offers).toFixed(1)}%). Offers after the deadline, each required to be refused windowClosed with the state unchanged (G1): ${rep.closedOffers}.`,
    "",
    "## I5: the league's spread (reported, not gated, not tuned toward)",
    "",
    `- SD of team win percentage over ${rep.teamSeasons} team-seasons (regular season, a tie half a win, sample SD): ${f3(rep.winPctSd)}. Mean of each season's own SD across its 32 teams: ${f3(rep.winPctSdWithinSeason)}.`,
    nflLine,
    `- Margin SD (home score minus away score) over ${rep.games} regular-season games: ${f2(rep.marginSd)} points. The quick-play and NFL figures are in docs/GAME_REPORT.md (\`margin.sd\`).`,
    `- Team spread after the draft (B14's measure: SD across the 32 teams of the unrounded mean overall of each team's projected starters, averaged over the leagues): ${f2(rep.spreadSd)}. Mean best team ${f2(rep.spreadBest)}, mean worst team ${f2(rep.spreadWorst)}.`,
    `- The champion was a conference's 1 seed in ${(100 * rep.topSeedTitles).toFixed(0)}% of seasons. Champions by seed, 1 to 7: ${rep.championSeeds.join(", ")}.`,
    `- Records: fewest wins ${rep.fewestWins}, most ${rep.mostWins}; winless teams ${rep.winless}, unbeaten ${rep.unbeaten}.`,
    `- The user's seat, ${USER_TEAM} on auto-draft: mean win percentage ${f3(rep.userPct)} (${rep.userWins}-${rep.userLosses}-${rep.userTies} over ${rep.franchises - rep.failed} seasons), against .500 for the league. Auto-draft reads every overall exactly (autoPick errorSd 0 in data/franchise/draft-ai.json), as a balanced team would. Most AI teams misread the overalls (each draws an error from its style's range). The sharp style's teams read them nearly exactly and fill starting slots first, so they usually draft better than auto-draft, and auto-draft usually drafts better than the other AI teams. ${USER_TEAM}'s trades are the soak's random offers, not chosen to help it.`,
    "",
  ];
  return lines.join("\n");
}

// ---------------------------------------------------------------- CLI

function numArg(args: readonly string[], name: string, fallback: number): number {
  const i = args.indexOf(name);
  if (i < 0) return fallback;
  const n = Number(args[i + 1]);
  if (!Number.isSafeInteger(n) || n < 0) throw new Error(`${name} must be a whole number, got ${String(args[i + 1])}`);
  return n;
}

function strArg(args: readonly string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args[i + 1];
}

if (import.meta.main) {
  const args = process.argv.slice(2).filter((a) => a !== "--");
  const first = numArg(args, "--first", SOAK_FIRST_SEED);
  const count = numArg(args, "--count", SOAK_COUNT);
  const data = loadFranchiseFor(args);
  const allOn = args.includes("--all-on");
  const coachStyles = args.includes("--coach-styles");
  const reloads = numArg(args, "--reload", 0);
  const report = strArg(args, "--report");
  const digests = strArg(args, "--digests");
  if (args.includes("--no-clock-sense") && (report !== undefined || digests !== undefined)) throw new Error("--no-clock-sense writes no report file and no digests: the committed ones are the app's games");
  if (args.includes("--coach-styles") && (report !== undefined || digests !== undefined)) throw new Error("--coach-styles writes no report file and no digests: the committed ones play without styles");
  if (allOn && (report !== undefined || digests !== undefined)) throw new Error("--all-on writes no report file and no digests");
  if (!allOn && reloads > 0) throw new Error("--reload needs --all-on");
  const again = reloads > 0 ? loadFranchiseFor(args) : undefined;
  const t0 = performance.now();
  const rows = runSoak(data, first, count, (f) => {
    process.stderr.write(`seed ${f.seed}${coachNote(args)}: ${f.problems.length === 0 ? "ok" : `${f.problems.length} problems`}, champion ${f.champion} (seed ${f.championSeed}), ${f.accepted}/${f.offers} trades\n`);
  }, (seed) => ({ allOn, coachStyles, ...(again !== undefined && seed < first + reloads ? { reload: again } : {}) }));
  const ms = performance.now() - t0;
  for (const p of rows.flatMap((r) => r.problems)) process.stderr.write(`${p}\n`);
  const rep = soakReport(rows);
  const text = renderReport(rep, first, nflReference(), allOn, coachNote(args).replace(/^, /, ""));
  process.stdout.write(text);
  process.stderr.write(`${count} franchises in ${(ms / 1000).toFixed(1)} s, ${(ms / count / 1000).toFixed(2)} s per franchise\n`);
  if (report !== undefined) {
    // Sections other scripts write (scripts/franchise/training-report.ts, stats-report.ts) follow the soak's own and are kept.
    const path = resolve(REPO, report);
    writeFileSync(path, keepOtherSections(text, existsSync(path) ? readFileSync(path, "utf8") : ""));
  }
  if (digests !== undefined) writeFileSync(resolve(REPO, digests), JSON.stringify({ note: "sha256 of JSON.stringify(state), every number rounded to 1e-6, after the draft, after the regular season and at the end, for the soak's first franchises (scripts/franchise/soak.ts); withoutStats leaves out the season stats (lines, linesFrom). Regenerate with --count 3 --digests; a change means the franchise plays differently.", franchises: rows.map((r) => r.digests) }, null, 2) + "\n");
  if (rep.problems > 0 || rep.failed > 0) process.exit(1);
}
