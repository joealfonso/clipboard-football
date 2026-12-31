// The headless season (M4 milestone I, I1): one franchise from the draft to the champion, every
// team drafted by the computer (the user's team by auto-draft) and every game simmed headless,
// printed as text.
//
//   pnpm sim:season -- --seed <n> [--no-clock-sense]
//
// Prints the seed, the draft's first round, each team's summary after the draft, the final
// standings by division, the playoff seeds, the bracket with scores and the champion. Same seed,
// same data and code, same output, byte for byte: nothing here reads a clock. The user's team is
// T00 and the kit settings are createFranchise's defaults (standouts and close calls off).
// Every game plays with clock sense on, as in the app; --no-clock-sense plays with it off. The third
// line says which.
//
// The play functions here (draftFranchise, playRegularSeason, playPlayoffs) are also what the soak
// drives (scripts/franchise/soak.ts). They only call the franchise API and stop on any typed error
// or failed game.

import type { Bracket, FranchiseData, FranchiseResult, FranchiseState, FranchiseTeam, Standings, TeamSummary } from "../../packages/shared/src/franchise";
import { bracket, createFranchise, draftLog, leagueSummaries, runDraft, setAutoDraft, simFranchiseTo, simFranchiseWeek, standings } from "../../packages/sim/src/franchise/index";
import { loadFranchiseFor } from "./data";

export const DEFAULT_SEED = 1;
/** The team the (scripted) user holds. Auto-draft makes his picks; every game of his is simmed. */
export const USER_TEAM = "T00";

/** The value of an API call, or an error naming what failed and the typed error. */
export function must<T>(r: FranchiseResult<T>, what: string): T {
  if (!r.ok) throw new Error(`${what}: ${JSON.stringify(r.error)}`);
  return r.value;
}

/** A new franchise drafted to the end, auto-draft on for the user's team. */
export function draftFranchise(data: FranchiseData, seed: number, userTeam: string = USER_TEAM): FranchiseState {
  const made = must(createFranchise(data, { seed, userTeam }), `seed ${seed}: createFranchise`);
  const auto = must(setAutoDraft(made, true), `seed ${seed}: setAutoDraft`);
  return must(runDraft(auto, data), `seed ${seed}: runDraft`).state;
}

/**
 * The regular season week by week, the user's games included. `beforeWeek`, when given, runs while
 * the week is open and no game of it is final (the soak offers trades there) and returns the state
 * to play the week from.
 */
export function playRegularSeason(state: FranchiseState, data: FranchiseData, beforeWeek?: (state: FranchiseState, week: number) => FranchiseState): FranchiseState {
  let s = state;
  for (let week = 1; week <= data.schedule.weeks; week++) {
    if (beforeWeek !== undefined) s = beforeWeek(s, week);
    const run = must(simFranchiseWeek(s, data, { includeUser: true }), `seed ${s.seed}: week ${week}`);
    if (run.failed !== null) throw new Error(`seed ${s.seed}: week ${week}, game ${run.failed.gameId} threw: ${run.failed.message}`);
    s = run.state;
  }
  if (s.phase !== "playoffs") throw new Error(`seed ${s.seed}: after week ${data.schedule.weeks} the phase is ${s.phase}`);
  return s;
}

/** Every playoff round through the title game. */
export function playPlayoffs(state: FranchiseState, data: FranchiseData): FranchiseState {
  // simFranchiseTo takes a playoff round's week: the schedule's weeks plus the round; one past the title game's round plays it.
  const throughTitle = data.schedule.weeks + data.playoffs.rounds.length + 2;
  const run = must(simFranchiseTo(state, data, throughTitle), `seed ${state.seed}: playoffs`);
  if (run.failed !== null) throw new Error(`seed ${state.seed}: playoff game ${run.failed.gameId} threw: ${run.failed.message}`);
  if (run.state.phase !== "complete") throw new Error(`seed ${state.seed}: after the playoffs the phase is ${run.state.phase}`);
  return run.state;
}

export interface PlayedSeason {
  readonly drafted: FranchiseState;
  readonly final: FranchiseState;
}

export function playSeason(data: FranchiseData, seed: number): PlayedSeason {
  const drafted = draftFranchise(data, seed);
  return { drafted, final: playPlayoffs(playRegularSeason(drafted, data), data) };
}

// ---------------------------------------------------------------- text

const label = (t: FranchiseTeam): string => `${t.place} ${t.nickname}`;
const pad = (s: string | number, n: number): string => String(s).padEnd(n);
const lpad = (s: string | number, n: number): string => String(s).padStart(n);
const avg = (x: number | null): string => (x === null ? "-" : x.toFixed(1));
const pct = (x: number): string => x.toFixed(3).replace(/^0/, "");

function conferenceName(data: FranchiseData, id: string): string {
  return data.league.conferences.find((c) => c.id === id)?.name ?? id;
}

function draftRound(state: FranchiseState, data: FranchiseData, teams: ReadonlyMap<string, FranchiseTeam>): string[] {
  const out = ["Draft, round 1 (pick, team, player, position, overall, made by)"];
  for (const p of draftLog(state, data).slice(0, state.teams.length)) {
    out.push(`  ${lpad(p.overallPick, 2)}  ${pad(`${p.teamId} ${label(teams.get(p.teamId) as FranchiseTeam)}`, 30)} ${pad(p.name, 24)} ${pad(p.position, 3)} ${lpad(p.overall, 2)}  ${p.by}`);
  }
  return out;
}

function teamSummaries(summaries: readonly TeamSummary[], teams: ReadonlyMap<string, FranchiseTeam>, data: FranchiseData): string[] {
  const out = ["Teams after the draft (mean overall of the projected starters, rank among 32 in brackets; roster: all 53)"];
  out.push(`  ${pad("team", 30)} ${pad("division", 26)} ${pad("team", 11)} ${pad("offense", 11)} ${pad("defense", 11)} ${pad("special", 11)} roster`);
  for (const s of summaries) {
    const t = teams.get(s.teamId) as FranchiseTeam;
    const cell = (k: "team" | "offense" | "defense" | "specialTeams"): string => pad(`${avg(s.averages[k])} (${s.ranks[k] ?? "-"})`, 11);
    out.push(`  ${pad(`${s.teamId} ${label(t)}`, 30)} ${pad(`${conferenceName(data, t.conference)} ${t.division}`, 26)} ${cell("team")} ${cell("offense")} ${cell("defense")} ${cell("specialTeams")} ${avg(s.averages.roster)}`);
  }
  return out;
}

function finalStandings(st: Standings, teams: ReadonlyMap<string, FranchiseTeam>, data: FranchiseData): string[] {
  const out = ["Final standings (W-L-T, pct, points for and against, division and conference records, how the place was decided)"];
  const byId = new Map(st.teams.map((t) => [t.teamId, t]));
  let conf = "";
  for (const d of st.divisions) {
    if (d.conference !== conf) {
      conf = d.conference;
      out.push(`  ${conferenceName(data, conf)}`);
    }
    out.push(`    ${d.division}`);
    for (const p of d.order) {
      const t = byId.get(p.teamId);
      if (t === undefined) continue;
      const rec = `${t.wins}-${t.losses}-${t.ties}`;
      const why = p.decidedBy.by === "record" ? "" : `  tiebreak: ${p.decidedBy.step}`;
      out.push(`      ${p.place}  ${pad(label(teams.get(p.teamId) as FranchiseTeam), 26)} ${pad(rec, 7)} ${pct(t.pct)}  PF ${lpad(t.pointsFor, 3)}  PA ${lpad(t.pointsAgainst, 3)}  div ${t.divisionRecord.wins}-${t.divisionRecord.losses}-${t.divisionRecord.ties}  conf ${t.conferenceRecord.wins}-${t.conferenceRecord.losses}-${t.conferenceRecord.ties}${why}`);
    }
  }
  return out;
}

function playoffSeeds(st: Standings, teams: ReadonlyMap<string, FranchiseTeam>, data: FranchiseData): string[] {
  const out = ["Playoff seeds"];
  const byId = new Map(st.teams.map((t) => [t.teamId, t]));
  for (const c of st.conferences) {
    out.push(`  ${conferenceName(data, c.conference)}`);
    for (const s of c.seeds) {
      const t = byId.get(s.teamId);
      const rec = t === undefined ? "" : `${t.wins}-${t.losses}-${t.ties}`;
      const why = s.decidedBy.by === "record" ? "" : `  tiebreak: ${s.decidedBy.step}`;
      out.push(`    ${s.seed}  ${pad(label(teams.get(s.teamId) as FranchiseTeam), 26)} ${pad(rec, 7)} ${s.divisionWinner ? "division winner" : "wild card"}${why}`);
    }
  }
  return out;
}

function bracketText(b: Bracket, teams: ReadonlyMap<string, FranchiseTeam>, data: FranchiseData): string[] {
  const out = ["Playoffs (away at home, seeds in brackets)"];
  const name = (id: string): string => label(teams.get(id) as FranchiseTeam);
  for (const r of b.rounds) {
    out.push(`  ${r.name} (week ${r.week})`);
    for (const bye of r.byes) out.push(`    ${conferenceName(data, bye.conference)}: (${bye.seed}) ${name(bye.teamId)} has a bye`);
    for (const g of r.games) {
      if (g.home === null || g.away === null) {
        out.push("    not played");
        continue;
      }
      const where = g.conference === null ? (g.neutralSite ? "neutral site" : "") : conferenceName(data, g.conference);
      const away = `(${g.away.seed}) ${name(g.away.teamId)}`;
      const home = `(${g.home.seed}) ${name(g.home.teamId)}`;
      const line = g.result === null ? `${away} at ${home}, not played` : `${away} ${g.result.score.away} at ${home} ${g.result.score.home}${g.result.overtime ? " (OT)" : ""}`;
      out.push(`    ${where}: ${line}`);
    }
  }
  return out;
}

export function renderSeason(played: PlayedSeason, data: FranchiseData): string {
  const { drafted, final } = played;
  const teams = new Map(final.teams.map((t) => [t.id, t]));
  const st = must(standings(final, data), "standings");
  const b = must(bracket(final, data), "bracket");
  const user = teams.get(final.settings.userTeam) as FranchiseTeam;
  const champion = b.champion === null ? null : (teams.get(b.champion) as FranchiseTeam);
  const champSeed = b.champion === null ? null : b.seeds.flatMap((c) => c.seeds).find((s) => s.teamId === b.champion);
  const lines = [
    `seed ${final.seed}`,
    `user team ${user.id} ${label(user)} (auto-draft on, every game simmed headless), season ${final.season.index}`,
    `standouts ${final.settings.standouts ? "on" : "off"}, close calls ${final.settings.closeCalls ? "on" : "off"}, clock sense ${data.clockSense === "off" ? "off" : "on"}`,
    "",
    ...draftRound(drafted, data, teams),
    "",
    ...teamSummaries(leagueSummaries(drafted, data), teams, data),
    "",
    ...finalStandings(st, teams, data),
    "",
    ...playoffSeeds(st, teams, data),
    "",
    ...bracketText(b, teams, data),
    "",
    champion === null ? "Champion: none" : `Champion: ${label(champion)} (${conferenceName(data, champion.conference)}, seed ${champSeed?.seed ?? "?"}), winners of the ${data.league.titleGame}`,
  ];
  return lines.join("\n") + "\n";
}

function seedArg(args: readonly string[]): number {
  const i = args.indexOf("--seed");
  if (i < 0) return DEFAULT_SEED;
  const v = args[i + 1];
  const n = Number(v);
  if (v === undefined || !Number.isSafeInteger(n) || n < 0) throw new Error(`--seed must be a whole number 0 or more, got ${String(v)}`);
  return n;
}

export function simSeason(args: readonly string[], data: FranchiseData = loadFranchiseFor(args)): string {
  return renderSeason(playSeason(data, seedArg(args)), data);
}

if (import.meta.main) {
  try {
    process.stdout.write(simSeason(process.argv.slice(2).filter((a) => a !== "--")));
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    process.exit(1);
  }
}
