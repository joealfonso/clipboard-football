// Helpers for the spec-derived training tests (docs/specs/m5-your-guy-systems.md). Written from the
// spec: the star ratings, the choices, the numbers and the AI project rule below are its tables and
// sentences, typed again here, never read from data/franchise/training.json or training.ts.
//
// Weeks pass by `playWeek`: the week's first and last games are played for real through the public
// calls (so the code under test settles the week and moves the phase on), and the ones between get
// hand-made results. No test that uses it reads a score.

import type { FranchiseData, FranchiseState, PoolPlayer, SeasonResult, TeamId, TrainingEntry } from "../../../shared/src/franchise";
import { createFranchise, currentPlayers, runDraft, setAutoDraft, simFranchiseGame } from "../../src/franchise";
import { fabricated, openPlayoffGames } from "./spec-playoffs-support";
import { POSITIONS, specLimits, specOverall, value } from "./spec-support";
import type { Position } from "./spec-support";
import { specOpenWeek } from "./spec-weeks-support";

export const USER: TeamId = "T00";
export const STAR = 90;
export const CAP = 10;
export const AI_MAX_START = 86;

/** Spec, "Project": the star ratings by position. OL, LB and P have none; QBs trained from the deep ball on (docs/specs/m5-qb-star-play.md). */
export const STAR_RATINGS: Readonly<Partial<Record<Position, readonly string[]>>> = {
  QB: ["accuracy", "throwPower"],
  RB: ["speed", "elusiveness"],
  WR: ["speed", "hands"],
  TE: ["speed", "hands"],
  DL: ["passRush"],
  CB: ["ballSkills"],
  S: ["ballSkills"],
  K: ["kickPower"],
};

/** Spec, "Training": the choices table. */
export const CHOICES: Readonly<Partial<Record<Position, readonly string[]>>> = {
  QB: ["accuracy", "throwPower", "awareness"],
  RB: ["speed", "elusiveness", "ballSecurity"],
  WR: ["speed", "hands", "routeRunning"],
  TE: ["speed", "hands", "runBlock"],
  DL: ["passRush", "runStop", "strength"],
  CB: ["ballSkills", "coverage", "speed"],
  S: ["ballSkills", "coverage", "speed"],
  K: ["kickPower", "kickAccuracy"],
};

export interface LeagueOptions {
  readonly training?: boolean;
  readonly standouts?: boolean;
  readonly closeCalls?: boolean;
  readonly user?: TeamId;
}

/** A league drafted with auto-draft on, week 1 open. */
export function league(data: FranchiseData, seed: number, o: LeagueOptions = {}): FranchiseState {
  const made = value(createFranchise(data, { seed, userTeam: o.user ?? USER, draftSlot: "random", standouts: o.standouts ?? true, closeCalls: o.closeCalls ?? false, ...((o.training ?? true) ? { training: true } : {}) }));
  return value(runDraft(value(setAutoDraft(made, true)), data)).state;
}

/** The league with some drafted ratings replaced, for a chosen start. */
export function withRatings(s: FranchiseState, id: string, set: Readonly<Record<string, number>>): FranchiseState {
  const swap = <T extends Readonly<Record<string, number>>>(have: T): T => Object.fromEntries(Object.entries(have).map(([k, v]) => [k, set[k] ?? v])) as unknown as T;
  return { ...s, players: s.players.map((p) => (p.id === id ? { ...p, ratings: swap(p.ratings), skills: swap(p.skills) } : p)) };
}

export const ratingIn = (p: Pick<PoolPlayer, "ratings" | "skills">, r: string): number => ((p.ratings as Record<string, number>)[r] ?? p.skills[r]) as number;

export function drafted(s: FranchiseState, id: string): PoolPlayer {
  const p = s.players.find((x) => x.id === id);
  if (p === undefined) throw new Error(`no player ${id}`);
  return p;
}

/** The rating the product shows now. */
export function now(s: FranchiseState, id: string, r: string): number {
  return ratingIn(currentPlayers(s).find((x) => x.id === id) as PoolPlayer, r);
}

/** The rating by the spec: drafted plus the log's points. */
export function specNow(s: FranchiseState, id: string, r: string): number {
  return ratingIn(drafted(s, id), r) + logOf(s).filter((e) => e.playerId === id && e.rating === r).reduce((t, e) => t + e.points, 0);
}

export const logOf = (s: FranchiseState): readonly TrainingEntry[] => s.training?.log ?? [];
export const teamLog = (s: FranchiseState, team: TeamId): TrainingEntry[] => logOf(s).filter((e) => e.teamId === team);

/** A team's players at a position by the spec's order (overall, then id), from the spec's current ratings. */
export function atPosition(s: FranchiseState, data: FranchiseData, team: TeamId, position: Position): string[] {
  const mine = new Set(s.rosters[team] ?? []);
  const byId = new Map(currentPlayers(s).map((p) => [p.id, p]));
  const ovr = (id: string): number => specOverall(byId.get(id) as PoolPlayer, data.overallWeights);
  return s.players
    .filter((p) => p.position === position && mine.has(p.id))
    .map((p) => p.id)
    .sort((a, b) => ovr(b) - ovr(a) || (a < b ? -1 : 1));
}

export const best = (s: FranchiseState, data: FranchiseData, position: Position, team: TeamId = USER): string => atPosition(s, data, team, position)[0] as string;

export interface SpecProject {
  readonly playerId: string;
  /** His highest star rating under 90, and the ratings that have that value (two on a tie). */
  readonly start: number;
  readonly ratings: readonly string[];
}

/** Spec, "AI teams": the starter whose highest below-90 star rating is highest, no higher than 86, ties by id. */
export function specProject(s: FranchiseState, data: FranchiseData, team: TeamId): SpecProject | null {
  const limits = specLimits(data);
  let out: SpecProject | null = null;
  for (const position of POSITIONS) {
    const stars = STAR_RATINGS[position];
    if (stars === undefined) continue;
    for (const id of atPosition(s, data, team, position).slice(0, limits[position].min)) {
      const under = stars.map((r) => [r, now(s, id, r)] as const).filter(([, v]) => v < STAR);
      if (under.length === 0) continue;
      const start = Math.max(...under.map(([, v]) => v));
      if (start > AI_MAX_START) continue;
      if (out === null || start > out.start || (start === out.start && id < out.playerId)) out = { playerId: id, start, ratings: under.filter(([, v]) => v === start).map(([r]) => r) };
    }
  }
  return out;
}

const isFinal = (s: FranchiseState): Set<string> => new Set([...s.season.results, ...s.season.playoffs.results].map((r) => r.gameId));

/** The open regular-season week's games not yet final. */
export function openGames(s: FranchiseState): readonly { readonly id: string; readonly week: number; readonly home: TeamId; readonly away: TeamId }[] {
  const week = specOpenWeek(s);
  const done = isFinal(s);
  return s.season.schedule.filter((g) => g.week === week && !done.has(g.id));
}

export const simOne = (s: FranchiseState, data: FranchiseData, id: string): FranchiseState => value(simFranchiseGame(s, data, id)).state;

/** Passes the open week. `keep` names games to play for real too. */
export function playWeek(s: FranchiseState, data: FranchiseData, keep: (g: { readonly home: TeamId; readonly away: TeamId }) => boolean = () => false): FranchiseState {
  const games = openGames(s);
  const first = games[0];
  const last = games.at(-1);
  if (first === undefined || last === undefined) throw new Error("no open week");
  let cur = simOne(s, data, first.id);
  if (first === last) return cur;
  const middle = games.slice(1, -1);
  for (const g of middle.filter(keep)) cur = simOne(cur, data, g.id);
  const order = new Map(cur.season.schedule.map((g, i) => [g.id, i]));
  const made: SeasonResult[] = middle.filter((g) => !keep(g)).map((g) => fabricated(g, g.home));
  const results = [...cur.season.results, ...made].sort((a, b) => (order.get(a.gameId) as number) - (order.get(b.gameId) as number));
  cur = { ...cur, season: { ...cur.season, results } };
  return simOne(cur, data, last.id);
}

export function playWeeks(s: FranchiseState, data: FranchiseData, n: number): FranchiseState {
  let cur = s;
  for (let i = 0; i < n; i++) cur = playWeek(cur, data);
  return cur;
}

/** The first open game that is not the user's. */
export function otherGame(s: FranchiseState): string {
  const user = s.settings.userTeam;
  const open = s.phase === "playoffs" ? openPlayoffGames(s) : openGames(s);
  const g = open.find((x) => x.home !== user && x.away !== user);
  if (g === undefined) throw new Error("no other game open");
  return g.id;
}
