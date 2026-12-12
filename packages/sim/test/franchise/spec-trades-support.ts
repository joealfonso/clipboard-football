// Helpers for the spec-derived trade tests (docs/specs/m4-franchise-core.md, "Trades (G)" and criteria
// G1 to G8). Written from the spec and from data/franchise/trade-ai.json's note, not from
// packages/sim/src/franchise/trade*.ts: an independent trade model (value = positionWeight x the
// value curve at the overall x the need factor of his role on the roster he is valued on; in on the
// roster after, out on the roster now; accept at gap >= requiredMargin unless a position's projected
// starters fall by more than maxStarterDrop), an independent window, an independent validity check,
// window fixtures built from hand-made results on the real schedule, and a seeded offer generator.
//
// Overall is the spec's formula (specOverall), minimums the engine's slot needs (specLimits), the
// curve the straight-line reading of the points (specCurve). Nothing here calls the trade code.

import { jerseyNumberAllowed } from "../../../shared/src/engine";
import type { FranchiseData, FranchiseState, PoolPlayer, ScheduledGame, TeamId, TradeOffer } from "../../../shared/src/franchise";
import { fabricated } from "./spec-playoffs-support";
import { POSITIONS, specCurve, specLimits, specOverall } from "./spec-support";
import type { Limit, Position } from "./spec-support";

/** The franchise seeds of the trade tests. Not tuning seeds (100001 to 100800, 500001 to 500800). */
export const G_SEED = 7501;
/** G5's chains in the default suite: one drafted league each. */
export const G5_SEEDS = [7511, 7512, 7513, 7514] as const;
/** G5: valid offers in all, over the chains. */
export const G5_OFFERS = 1000;
/** G6's heavy run: proposals in all, over these leagues. */
export const G6_HEAVY_SEEDS = [7521, 7522, 7523, 7524, 7525, 7526, 7527, 7528, 7529, 7530] as const;
export const G6_HEAVY_TRADES = 10_000;
/** G8's report: leagues, and offers the user makes in each before the deadline. */
export const G8_SEEDS = [7541, 7542, 7543, 7544, 7545, 7546, 7547, 7548, 7549, 7550, 7551, 7552, 7553, 7554, 7555, 7556, 7557, 7558, 7559, 7560] as const;
export const G8_OFFERS_PER_SEASON = 300;

// ---------------------------------------------------------------- the model, written from the note

export interface SpecRated {
  readonly id: string;
  readonly position: Position;
  readonly overall: number;
}

export interface SpecPlayerValue extends SpecRated {
  readonly role: "starter" | "bench";
  readonly base: number;
  readonly factor: number;
  readonly value: number;
}

export interface SpecSide {
  readonly teamId: TeamId;
  readonly incoming: SpecPlayerValue[];
  readonly outgoing: SpecPlayerValue[];
  readonly valueIn: number;
  readonly valueOut: number;
  readonly gap: number;
}

const cmpId = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const byOverallThenId = (a: SpecRated, b: SpecRated): number => b.overall - a.overall || cmpId(a.id, b.id);

const ratedCache = new WeakMap<readonly PoolPlayer[], Map<string, SpecRated>>();
/** Every pool player's id, position and the spec's overall (cached per players array; a trade keeps the array). */
export function ratedIndex(state: FranchiseState, data: FranchiseData): Map<string, SpecRated> {
  let m = ratedCache.get(state.players);
  if (m === undefined) {
    m = new Map(state.players.map((p) => [p.id, { id: p.id, position: p.position, overall: specOverall(p, data.overallWeights) }]));
    ratedCache.set(state.players, m);
  }
  return m;
}

export function rosterOf(state: FranchiseState, teamId: TeamId, rated: ReadonlyMap<string, SpecRated>): SpecRated[] {
  return (state.rosters[teamId] ?? []).map((id) => rated.get(id) as SpecRated);
}

/** The projected starters: the top `min` at each position by overall, ties by id (Team views). */
export function specStarters(roster: readonly SpecRated[], limits: Readonly<Record<Position, Limit>>): Set<string> {
  const out = new Set<string>();
  for (const pos of POSITIONS) {
    for (const p of roster.filter((x) => x.position === pos).sort(byOverallThenId).slice(0, limits[pos].min)) out.add(p.id);
  }
  return out;
}

export function specValue(p: SpecRated, roster: readonly SpecRated[], data: FranchiseData, limits: Readonly<Record<Position, Limit>>): SpecPlayerValue {
  const cfg = data.tradeAi;
  const role = specStarters(roster, limits).has(p.id) ? "starter" : "bench";
  const base = cfg.positionWeight[p.position] * specCurve(cfg.valueCurve, p.overall);
  const factor = role === "starter" ? cfg.need.starter : cfg.need.bench;
  return { ...p, role, base, factor, value: base * factor };
}

export interface SpecTrade {
  readonly userBefore: SpecRated[];
  readonly userAfter: SpecRated[];
  readonly partnerBefore: SpecRated[];
  readonly partnerAfter: SpecRated[];
  readonly give: SpecRated[];
  readonly get: SpecRated[];
}

/** The rosters before and after an offer whose players are on the stated teams. */
export function specTrade(state: FranchiseState, data: FranchiseData, offer: TradeOffer): SpecTrade {
  const rated = ratedIndex(state, data);
  const user = state.settings.userTeam;
  const giveSet = new Set(offer.give);
  const getSet = new Set(offer.get);
  const userBefore = rosterOf(state, user, rated);
  const partnerBefore = rosterOf(state, offer.partner, rated);
  const give = offer.give.map((id) => rated.get(id) as SpecRated);
  const get = offer.get.map((id) => rated.get(id) as SpecRated);
  return {
    userBefore,
    partnerBefore,
    give,
    get,
    userAfter: [...userBefore.filter((p) => !giveSet.has(p.id)), ...get],
    partnerAfter: [...partnerBefore.filter((p) => !getSet.has(p.id)), ...give],
  };
}

function side(teamId: TeamId, before: readonly SpecRated[], after: readonly SpecRated[], incoming: readonly SpecRated[], outgoing: readonly SpecRated[], data: FranchiseData): SpecSide {
  const limits = specLimits(data);
  const inV = incoming.map((p) => specValue(p, after, data, limits));
  const outV = outgoing.map((p) => specValue(p, before, data, limits));
  const valueIn = inV.reduce((s, x) => s + x.value, 0);
  const valueOut = outV.reduce((s, x) => s + x.value, 0);
  return { teamId, incoming: inV, outgoing: outV, valueIn, valueOut, gap: valueIn - valueOut };
}

/** Both sides by the model: the AI team's decides, the user's is the same model for comparison. */
export function specSides(state: FranchiseState, data: FranchiseData, offer: TradeOffer): { user: SpecSide; partner: SpecSide; trade: SpecTrade } {
  const t = specTrade(state, data, offer);
  return {
    trade: t,
    user: side(state.settings.userTeam, t.userBefore, t.userAfter, t.get, t.give, data),
    partner: side(offer.partner, t.partnerBefore, t.partnerAfter, t.give, t.get, data),
  };
}

function startersMean(roster: readonly SpecRated[], pos: Position, min: number): number | null {
  const top = roster.filter((x) => x.position === pos).sort(byOverallThenId).slice(0, min);
  return top.length === 0 ? null : top.reduce((s, x) => s + x.overall, 0) / top.length;
}

/** The position drops of the AI team's projected-starter means, every position (before minus after). */
export function starterDrops(before: readonly SpecRated[], after: readonly SpecRated[], data: FranchiseData): { position: Position; before: number; after: number; drop: number }[] {
  const limits = specLimits(data);
  const out: { position: Position; before: number; after: number; drop: number }[] = [];
  for (const pos of POSITIONS) {
    const b = startersMean(before, pos, limits[pos].min);
    const a = startersMean(after, pos, limits[pos].min);
    if (b === null || a === null) continue;
    out.push({ position: pos, before: b, after: a, drop: b - a });
  }
  return out;
}

/**
 * Rounding to 6 decimals (spec, Trades (G), revised 2026-11-29: "Totals and the gap are rounded to 6
 * decimals and the rounded gap is compared"). Written here, not imported from trade-ai.ts: half away
 * from zero is not specified, so this is the plain nearest millionth.
 */
export const SPEC_DECIMALS = 6;
export function round6(x: number): number {
  const f = 10 ** SPEC_DECIMALS;
  return Math.round(x * f) / f;
}

/** A roster's whole model value: every player at the role he holds on that roster, summed in player-id order, rounded to 6 decimals. */
export function specTeamValue(roster: readonly SpecRated[], data: FranchiseData): number {
  const limits = specLimits(data);
  const starters = specStarters(roster, limits);
  const cfg = data.tradeAi;
  let sum = 0;
  for (const p of [...roster].sort((a, b) => cmpId(a.id, b.id))) sum += cfg.positionWeight[p.position] * specCurve(cfg.valueCurve, p.overall) * (starters.has(p.id) ? cfg.need.starter : cfg.need.bench);
  return round6(sum);
}

/** The AI team's gain by its own model: its whole roster's value after the trade minus before. */
export function specGap(state: FranchiseState, data: FranchiseData, offer: TradeOffer): { before: number; after: number; gap: number } {
  const t = specTrade(state, data, offer);
  const before = specTeamValue(t.partnerBefore, data);
  const after = specTeamValue(t.partnerAfter, data);
  return { before, after, gap: round6(after - before) };
}

/** A team's roster at the end of the draft, from the draft log (slot owner of each pick). */
export function draftedRoster(state: FranchiseState, teamId: TeamId): string[] {
  return state.draft.picks.filter((p) => state.draft.slots[p.overallPick - 1] === teamId).map((p) => p.playerId);
}

/** The baseline: each position's projected-starter mean overall on the team's end-of-draft roster. */
export function specBaseline(state: FranchiseState, data: FranchiseData, teamId: TeamId): Partial<Record<Position, number>> {
  const rated = ratedIndex(state, data);
  const roster = draftedRoster(state, teamId).map((id) => rated.get(id) as SpecRated);
  const limits = specLimits(data);
  const out: Partial<Record<Position, number>> = {};
  for (const pos of POSITIONS) {
    const m = startersMean(roster, pos, limits[pos].min);
    if (m !== null) out[pos] = m;
  }
  return out;
}

/** Positions that would end more than maxStarterDrop below the baseline and got worse in this trade. */
export function needBreaks(state: FranchiseState, data: FranchiseData, offer: TradeOffer): { position: Position; baseline: number; before: number; after: number }[] {
  const t = specTrade(state, data, offer);
  const base = specBaseline(state, data, offer.partner);
  const limits = specLimits(data);
  const out: { position: Position; baseline: number; before: number; after: number }[] = [];
  for (const pos of POSITIONS) {
    const b = startersMean(t.partnerBefore, pos, limits[pos].min);
    const a = startersMean(t.partnerAfter, pos, limits[pos].min);
    const z = base[pos];
    if (a === null || b === null || z === undefined) continue;
    if (round6(z - a) > data.tradeAi.need.maxStarterDrop && a < b) out.push({ position: pos, baseline: z, before: b, after: a });
  }
  return out;
}

export type SpecAiCode = "accepted" | "valueTooLow" | "createsNeed";

/**
 * The AI's answer to a valid offer in an open window, by the lead's ruling of 2026-11-29: the gain is
 * the whole roster's model value after minus before; under requiredMargin it is valueTooLow (checked
 * first, as in the note); else createsNeed when a position breaks the baseline rule; else accepted.
 */
export function specAiAnswer(state: FranchiseState, data: FranchiseData, offer: TradeOffer): { code: SpecAiCode; gap: number; margin: number; needs: Position[] } {
  const { gap } = specGap(state, data, offer);
  const margin = data.tradeAi.requiredMargin;
  const needs = needBreaks(state, data, offer).map((x) => x.position);
  const code: SpecAiCode = gap < margin ? "valueTooLow" : needs.length > 0 ? "createsNeed" : "accepted";
  return { code, gap, margin, needs };
}

/** Every AI team's positions now more than maxStarterDrop below their baseline (an invariant of the ruling). */
export function baselineBreaks(state: FranchiseState, data: FranchiseData): string[] {
  const rated = ratedIndex(state, data);
  const limits = specLimits(data);
  const out: string[] = [];
  for (const t of state.teams) {
    if (t.id === state.settings.userTeam) continue;
    const base = specBaseline(state, data, t.id);
    const roster = rosterOf(state, t.id, rated);
    for (const pos of POSITIONS) {
      const m = startersMean(roster, pos, limits[pos].min);
      const z = base[pos];
      if (m !== null && z !== undefined && round6(z - m) > data.tradeAi.need.maxStarterDrop) out.push(`${t.id} ${pos}: ${m.toFixed(2)} against baseline ${z.toFixed(2)}`);
    }
  }
  return out;
}

// ---------------------------------------------------------------- validity and the window, from the spec

export interface LimitBreak {
  readonly teamId: TeamId;
  readonly position: Position;
  readonly count: number;
  readonly min: number;
  readonly max: number;
}

/** Every position of either team outside min or max after the trade. */
export function limitBreaks(state: FranchiseState, data: FranchiseData, offer: TradeOffer): LimitBreak[] {
  const t = specTrade(state, data, offer);
  const limits = specLimits(data);
  const out: LimitBreak[] = [];
  for (const [teamId, roster] of [
    [state.settings.userTeam, t.userAfter],
    [offer.partner, t.partnerAfter],
  ] as const) {
    for (const pos of POSITIONS) {
      const count = roster.filter((p) => p.position === pos).length;
      const { min, max } = limits[pos];
      if (count < min || count > max) out.push({ teamId, position: pos, count, min, max });
    }
  }
  return out;
}

/** The spec's validity rules, apart from the window: equal counts, 1 to maxPerSide, distinct players on the stated teams, an AI partner, both rosters in limits. */
export function specValid(state: FranchiseState, data: FranchiseData, offer: TradeOffer): boolean {
  const user = state.settings.userTeam;
  if (offer.partner === user || !state.teams.some((t) => t.id === offer.partner)) return false;
  const n = offer.give.length;
  if (n < 1 || n > data.tradeAi.maxPerSide || offer.get.length !== n) return false;
  if (new Set([...offer.give, ...offer.get]).size !== 2 * n) return false;
  const mine = new Set(state.rosters[user] ?? []);
  const theirs = new Set(state.rosters[offer.partner] ?? []);
  if (!offer.give.every((id) => mine.has(id)) || !offer.get.every((id) => theirs.has(id))) return false;
  return limitBreaks(state, data, offer).length === 0;
}

export type SpecWindow = { open: true } | { open: false; code: "windowClosed"; reason: "draft" | "weekInProgress" | "deadlinePassed" | "postseason" } | { open: false; code: "gameInProgress"; gameId: string };

/**
 * The window, from the spec: closed in the draft and after the regular season; closed for good once
 * a game after the deadline week is final; closed with gameInProgress while the user's game is in
 * progress; closed while some week has a final game and not all; open otherwise.
 */
export function specWindow(state: FranchiseState, data: FranchiseData): SpecWindow {
  if (state.phase === "draft") return { open: false, code: "windowClosed", reason: "draft" };
  if (state.phase !== "regularSeason") return { open: false, code: "windowClosed", reason: "postseason" };
  const after = data.tradeAi.tradeDeadline.afterWeek;
  const final = new Set(state.season.results.map((r) => r.gameId));
  if (state.season.schedule.some((g) => g.week > after && final.has(g.id))) return { open: false, code: "windowClosed", reason: "deadlinePassed" };
  const g = state.userGameInProgress;
  if (g !== undefined && g !== null) return { open: false, code: "gameInProgress", gameId: g.gameId };
  const weeks = new Set(state.season.schedule.map((x) => x.week));
  for (const w of weeks) {
    const games = state.season.schedule.filter((x) => x.week === w);
    const done = games.filter((x) => final.has(x.id)).length;
    if (done > 0 && done < games.length) return { open: false, code: "windowClosed", reason: "weekInProgress" };
  }
  return { open: true };
}

// ---------------------------------------------------------------- window fixtures from hand-made results

/** The schedule's games in schedule order, weeks 1..full all final, then the first `partial` games of week full + 1. */
export function withResults(state: FranchiseState, full: number, partial = 0): FranchiseState {
  const sched = state.season.schedule;
  const chosen: ScheduledGame[] = [];
  for (const g of sched) if (g.week <= full) chosen.push(g);
  chosen.push(...sched.filter((g) => g.week === full + 1).slice(0, partial));
  const order = new Map(sched.map((g, i) => [g.id, i]));
  chosen.sort((a, b) => (order.get(a.id) as number) - (order.get(b.id) as number));
  const results = chosen.map((g, i) => fabricated(g, i % 2 === 0 ? g.home : g.away));
  return { ...state, season: { ...state.season, results } };
}

export function gamesInWeek(state: FranchiseState, week: number): ScheduledGame[] {
  return state.season.schedule.filter((g) => g.week === week);
}

// ---------------------------------------------------------------- offers

export function pick<T>(xs: readonly T[], rand: () => number): T {
  return xs[Math.floor(rand() * xs.length)] as T;
}

function sample<T>(xs: readonly T[], k: number, rand: () => number): T[] {
  const pool = [...xs];
  const out: T[] = [];
  for (let i = 0; i < k && pool.length > 0; i++) out.push(pool.splice(Math.floor(rand() * pool.length), 1)[0] as T);
  return out;
}

/**
 * A seeded random offer: a random AI partner, 1 to maxPerSide players a side, either drawn from the
 * whole rosters or position for position (so counts stay in limits and more offers are valid).
 */
export function randomOffer(state: FranchiseState, data: FranchiseData, rand: () => number): TradeOffer {
  const user = state.settings.userTeam;
  const partner = pick(state.teams.filter((t) => t.id !== user).map((t) => t.id), rand);
  const k = 1 + Math.floor(rand() * data.tradeAi.maxPerSide);
  const mine = state.rosters[user] ?? [];
  const theirs = state.rosters[partner] ?? [];
  if (rand() < 0.3) return { partner, give: sample(mine, k, rand), get: sample(theirs, k, rand) };
  const pos = new Map(state.players.map((p) => [p.id, p.position]));
  const give: string[] = [];
  const get: string[] = [];
  for (let i = 0; i < k; i++) {
    const position = pick(POSITIONS, rand);
    const a = mine.filter((id) => pos.get(id) === position && !give.includes(id));
    const b = theirs.filter((id) => pos.get(id) === position && !get.includes(id));
    if (a.length === 0 || b.length === 0) continue;
    give.push(pick(a, rand));
    get.push(pick(b, rand));
  }
  if (give.length === 0) return { partner, give: sample(mine, 1, rand), get: sample(theirs, 1, rand) };
  return { partner, give, get };
}

/** The same offer the other way: what the user got goes back for what he gave. */
export function reverse(offer: TradeOffer): TradeOffer {
  return { partner: offer.partner, give: [...offer.get], get: [...offer.give] };
}

// ---------------------------------------------------------------- roster checks after a trade (G6)

/** Every way a team's roster breaks G6, as text: size, limits, unique and legal numbers, every id a pool player. */
export function rosterProblems(state: FranchiseState, data: FranchiseData, teamId: TeamId): string[] {
  const out: string[] = [];
  const ids = state.rosters[teamId] ?? [];
  const byId = new Map<string, PoolPlayer>(state.players.map((p) => [p.id, p]));
  if (ids.length !== data.roster.rosterSize) out.push(`${teamId}: ${ids.length} players`);
  if (new Set(ids).size !== ids.length) out.push(`${teamId}: a player listed twice`);
  const limits = specLimits(data);
  for (const pos of POSITIONS) {
    const n = ids.filter((id) => byId.get(id)?.position === pos).length;
    if (n < limits[pos].min || n > limits[pos].max) out.push(`${teamId}: ${n} at ${pos}`);
  }
  const worn = new Set<number>();
  for (const id of ids) {
    const p = byId.get(id);
    if (p === undefined) {
      out.push(`${teamId}: ${id} is not a pool player`);
      continue;
    }
    const n = state.numbers[id];
    if (n === undefined) out.push(`${teamId}: ${id} has no number`);
    else {
      if (!jerseyNumberAllowed(data.game.engine.rules, p.position, n)) out.push(`${teamId}: ${id} (${p.position}) wears ${n}`);
      if (worn.has(n)) out.push(`${teamId}: ${n} worn twice`);
      worn.add(n);
    }
  }
  return out;
}

/** No player is on two teams, and every team's roster holds 53 (league-wide). */
export function leagueProblems(state: FranchiseState, data: FranchiseData): string[] {
  const out: string[] = [];
  const seen = new Map<string, TeamId>();
  for (const t of state.teams) {
    for (const id of state.rosters[t.id] ?? []) {
      const was = seen.get(id);
      if (was !== undefined) out.push(`${id} on ${was} and ${t.id}`);
      seen.set(id, t.id);
    }
    out.push(...rosterProblems(state, data, t.id));
  }
  return out;
}

/**
 * The spec's numbering rule for one accepted trade: a traded player keeps his number when it is free
 * (no player who stayed on his new team wears it) and legal for his position; the rest of each roster
 * keep theirs. Returns problems as text.
 */
export function numberingProblems(before: FranchiseState, after: FranchiseState, data: FranchiseData, offer: TradeOffer): string[] {
  const out: string[] = [];
  const user = before.settings.userTeam;
  const pos = new Map(before.players.map((p) => [p.id, p.position]));
  for (const [teamId, outgoing, incoming] of [
    [user, offer.give, offer.get],
    [offer.partner, offer.get, offer.give],
  ] as const) {
    const staying = (before.rosters[teamId] ?? []).filter((id) => !outgoing.includes(id));
    const stayingNumbers = new Set(staying.map((id) => before.numbers[id]));
    for (const id of staying) if (after.numbers[id] !== before.numbers[id]) out.push(`${id} stayed on ${teamId} and changed number`);
    for (const id of incoming) {
      const old = before.numbers[id] as number;
      const legal = jerseyNumberAllowed(data.game.engine.rules, pos.get(id) as string, old);
      if (legal && !stayingNumbers.has(old) && after.numbers[id] !== old) out.push(`${id} could keep ${old} on ${teamId} but got ${after.numbers[id]}`);
    }
  }
  return out;
}
