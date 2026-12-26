// Player-for-player trades (M4 milestone G). The user offers 1 to maxPerSide of his players for the
// same number from one AI team. evaluateTrade previews the answer, both sides' values and both
// teams' summaries after the trade without changing anything; proposeTrade gives the same answer
// and, when it is `accepted`, applies the trade and logs it with the week. Any other answer leaves
// the state as it was (Locked 8). The AI never offers a trade and AI teams never trade with each
// other (open question 5's default): the only way in is the user's offer.
//
// Window, from the stored results only (the open week is E's: the lowest week with a game not yet
// final). Closed during the draft; closed while some week has a final game and not all; closed for
// good once a game after tradeDeadline.afterWeek is final, and in the playoffs. So it is open after
// the draft, between weeks, and through the gap after the deadline week until the first game of the
// next week is final. Closed with `gameInProgress` while the state holds the user's game in
// progress (`userGameInProgress`, which milestone H sets and clears; nothing before H does).
//
// Answer order: windowClosed for the draft, the deadline or the playoffs; gameInProgress;
// windowClosed for a week in progress; badOffer; notYourPlayer; invalidRoster (the user's team
// first); noJerseyNumber; then the AI's answer (trade-ai.ts).
//
// Numbers: a player keeps his number if it is legal for his position and no player staying on the
// new team wears it; otherwise he gets a seeded draw from the free legal numbers (stream
// `tradeNumbers`, counters the trade's place in the log and the team's place in league order).
// Trades change rosters only: stored results are never touched, and the next game reads the new
// rosters (G7).

import { jerseyNumberAllowed, POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import type { FranchiseData, FranchiseState, TeamId, TeamSummary, TradeAnswer, TradeOffer, TradePreview, TradeRecord, TradeWindowReason } from "../../../shared/src/franchise";
import { currentPlayers } from "./current";
import { gamesLeft } from "./injuries";
import { rosterLimits } from "./limits";
import { needModel } from "./need";
import { assignRosterNumbers } from "./numbers";
import { overalls } from "./overall";
import { playerIndex } from "./pool";
import { openWeek } from "./season";
import { STREAMS, stream } from "./streams";
import { leagueSummaries } from "./summary";
import { aiAnswer, sideValue, starterMeans } from "./trade-ai";
import type { RatedPlayer } from "./trade-ai";
import { withTradedProject } from "./training";

/** Why trading is closed now, or null when it is open. `gameInProgress` comes between the permanent reasons and a week in progress. */
export function tradeWindow(state: FranchiseState, data: FranchiseData): Extract<TradeAnswer, { code: "windowClosed" | "gameInProgress" }> | null {
  const { afterWeek } = data.tradeAi.tradeDeadline;
  const closed = (reason: TradeWindowReason): Extract<TradeAnswer, { code: "windowClosed" }> => ({ code: "windowClosed", reason, openWeek: openWeek(state), afterWeek });
  if (state.phase === "draft") return closed("draft");
  if (state.phase !== "regularSeason") return closed("postseason");
  const { schedule, results } = state.season;
  if (results.some((r) => r.week > afterWeek)) return closed("deadlinePassed");
  const inProgress = state.userGameInProgress;
  if (inProgress !== undefined && inProgress !== null) return { code: "gameInProgress", gameId: inProgress.gameId };
  const final = new Map<number, number>();
  for (const r of results) final.set(r.week, (final.get(r.week) ?? 0) + 1);
  const scheduled = new Map<number, number>();
  for (const g of schedule) scheduled.set(g.week, (scheduled.get(g.week) ?? 0) + 1);
  for (const [week, n] of final) if (n < (scheduled.get(week) ?? 0)) return closed("weekInProgress");
  return null;
}

/**
 * The players a team drafted, in pick order: its roster at the end of the draft, the baseline
 * createsNeed measures against. Derived from the stored picks, which never change after the draft,
 * so it is not stored a second time.
 */
export function draftedBy(state: FranchiseState, teamId: TeamId): string[] {
  return state.draft.picks.filter((p) => state.draft.slots[p.overallPick - 1] === teamId).map((p) => p.playerId);
}

interface Built {
  readonly preview: TradePreview;
  /** The state after the trade, when the answer is accepted. */
  readonly next: FranchiseState | null;
}

const sortedIds = (ids: readonly string[]): string[] => [...ids].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));

function badShape(state: FranchiseState, data: FranchiseData, offer: TradeOffer): TradeAnswer | null {
  const give = Array.isArray(offer?.give) ? offer.give : [];
  const get = Array.isArray(offer?.get) ? offer.get : [];
  const maxPerSide = data.tradeAi.maxPerSide;
  const bad = (reason: Extract<TradeAnswer, { code: "badOffer" }>["reason"]): TradeAnswer => ({ code: "badOffer", reason, give: give.length, get: get.length, maxPerSide });
  if (!state.teams.some((t) => t.id === offer?.partner)) return bad("unknownTeam");
  if (offer.partner === state.settings.userTeam) return bad("ownTeam");
  if (give.length === 0 || get.length === 0) return bad("noPlayers");
  if (give.length !== get.length) return bad("unequalCounts");
  if (give.length > maxPerSide) return bad("tooManyPlayers");
  const all = [...give, ...get];
  if (all.some((id) => typeof id !== "string") || new Set(all).size !== all.length) return bad("duplicatePlayer");
  return null;
}

/** The first position outside its limits, in POSITIONS order (trades, and loading a save). */
export function outOfLimits(roster: readonly { readonly position: Position }[], data: FranchiseData): { readonly position: Position; readonly count: number; readonly min: number; readonly max: number } | null {
  const limits = rosterLimits(data);
  for (const position of POSITIONS) {
    const count = roster.filter((p) => p.position === position).length;
    const { min, max } = limits[position];
    if (count < min || count > max) return { position, count, min, max };
  }
  return null;
}

/** Numbers for a team after the trade: the rest keep theirs, each newcomer keeps his if free and legal, the others draw. */
function renumber(state: FranchiseState, data: FranchiseData, teamId: TeamId, staying: readonly string[], incoming: readonly RatedPlayer[], numbers: Record<string, number>): TradeAnswer | null {
  const rules = data.game.engine.rules;
  const taken = new Set<number>();
  for (const id of staying) {
    const n = state.numbers[id];
    if (n !== undefined) taken.add(n);
  }
  const draw: RatedPlayer[] = [];
  for (const p of incoming) {
    const n = state.numbers[p.id];
    if (n !== undefined && jerseyNumberAllowed(rules, p.position, n) && !taken.has(n)) {
      taken.add(n);
      numbers[p.id] = n;
    } else draw.push(p);
  }
  if (draw.length === 0) return null;
  const team = state.teams.findIndex((t) => t.id === teamId);
  const made = assignRosterNumbers(draw, rules, stream(state.seed, STREAMS.tradeNumbers, state.trades.length, team), taken);
  if (!made.ok) return { code: "noJerseyNumber", teamId, playerId: made.playerId, position: made.position };
  Object.assign(numbers, made.numbers);
  return null;
}

function build(state: FranchiseState, data: FranchiseData, offer: TradeOffer): Built {
  const shut = tradeWindow(state, data);
  const permanent = shut !== null && shut.code === "windowClosed" && shut.reason !== "weekInProgress" ? shut : null;
  const none = (answer: TradeAnswer): Built => ({ preview: { answer, values: null, after: null }, next: null });
  if (permanent !== null) return none(permanent);
  const shape = badShape(state, data, offer);
  if (shape !== null) return none(shut ?? shape);

  const userTeam = state.settings.userTeam;
  const partner = offer.partner;
  const players = currentPlayers(state);
  const index = playerIndex(players);
  const ovr = overalls(players, data.overallWeights);
  const rated = (id: string): RatedPlayer | null => {
    const p = index.get(id);
    return p === undefined ? null : { id, position: p.position, overall: ovr.get(id) ?? 0 };
  };
  const give = sortedIds(offer.give);
  const get = sortedIds(offer.get);
  const userRoster = state.rosters[userTeam] ?? [];
  const partnerRoster = state.rosters[partner] ?? [];
  for (const [ids, roster, teamId] of [
    [offer.give, userRoster, userTeam],
    [offer.get, partnerRoster, partner],
  ] as const) {
    for (const id of ids) if (!roster.includes(id) || rated(id) === null) return none(shut ?? { code: "notYourPlayer", playerId: id, teamId });
  }

  const giveSet = new Set(give);
  const getSet = new Set(get);
  const userStays = userRoster.filter((id) => !giveSet.has(id));
  const partnerStays = partnerRoster.filter((id) => !getSet.has(id));
  const userAfterIds = [...userStays, ...get];
  const partnerAfterIds = [...partnerStays, ...give];
  const ratedAll = (ids: readonly string[]): RatedPlayer[] => ids.map((id) => rated(id) as RatedPlayer);
  // The createsNeed baseline is the end of the draft, so it reads drafted ratings.
  const drafted = overalls(state.players, data.overallWeights);
  const asDrafted = (ids: readonly string[]): RatedPlayer[] => ratedAll(ids).map((p) => ({ ...p, overall: drafted.get(p.id) ?? 0 }));
  const limits = rosterLimits(data);
  const userBefore = ratedAll(userRoster);
  const partnerBefore = ratedAll(partnerRoster);
  const userAfter = ratedAll(userAfterIds);
  const partnerAfter = ratedAll(partnerAfterIds);
  const moved = { ...state, rosters: { ...state.rosters, [userTeam]: userAfterIds, [partner]: partnerAfterIds } };
  const models = { user: needModel(state, data, userTeam), partner: needModel(state, data, partner) };
  // Games left count his present team's games, so a newcomer's are counted with his new team.
  const withOut = (roster: readonly RatedPlayer[], at: FranchiseState): readonly RatedPlayer[] => (models.partner === null ? roster : roster.map((p) => ({ ...p, out: gamesLeft(at, p.id) })));
  const [partnerNow, partnerThen] = [withOut(partnerBefore, state), withOut(partnerAfter, moved)];
  const values = {
    user: sideValue(userTeam, withOut(userBefore, state), withOut(userAfter, moved), limits, data.tradeAi, models.user),
    partner: sideValue(partner, partnerNow, partnerThen, limits, data.tradeAi, models.partner),
  };

  const numbers: Record<string, number> = { ...state.numbers };
  const unnumbered = renumber(state, data, userTeam, userStays, ratedAll(get), numbers) ?? renumber(state, data, partner, partnerStays, ratedAll(give), numbers);
  const after = { ...moved, numbers };
  let summaries: { readonly user: TeamSummary; readonly partner: TeamSummary } | null = null;
  if (unnumbered === null) {
    const all = leagueSummaries(after, data);
    summaries = { user: all.find((s) => s.teamId === userTeam) as TeamSummary, partner: all.find((s) => s.teamId === partner) as TeamSummary };
  }

  const userOut = outOfLimits(userAfter, data);
  const partnerOut = outOfLimits(partnerAfter, data);
  const invalid: TradeAnswer | null = userOut !== null ? { code: "invalidRoster", teamId: userTeam, ...userOut } : partnerOut !== null ? { code: "invalidRoster", teamId: partner, ...partnerOut } : null;
  const answer: TradeAnswer = shut ?? invalid ?? unnumbered ?? aiAnswer(values.partner, partnerNow, partnerThen, starterMeans(asDrafted(draftedBy(state, partner)), limits), limits, data.tradeAi, models.partner);
  if (answer.code !== "accepted") return { preview: { answer, values, after: summaries }, next: null };
  const record: TradeRecord = { seasonIndex: state.season.index, week: openWeek(state), partner, give, get, answer };
  return { preview: { answer, values, after: summaries }, next: withTradedProject({ ...after, trades: [...state.trades, record] }) };
}

/** The answer proposeTrade would give, both sides' values and both teams' summaries after the trade. Changes nothing. */
export function evaluateTrade(state: FranchiseState, data: FranchiseData, offer: TradeOffer): TradePreview {
  return build(state, data, offer).preview;
}

export interface TradeOutcome {
  /** The state after the trade when accepted; otherwise the state given, unchanged. */
  readonly state: FranchiseState;
  readonly answer: TradeAnswer;
  /** The logged trade, when accepted. */
  readonly trade: TradeRecord | null;
}

/** Offers the trade: an accepted one is applied and logged with the week; any other answer changes nothing. */
export function proposeTrade(state: FranchiseState, data: FranchiseData, offer: TradeOffer): TradeOutcome {
  const { preview, next } = build(state, data, offer);
  if (next === null) return { state, answer: preview.answer, trade: null };
  return { state: next, answer: preview.answer, trade: next.trades[next.trades.length - 1] as TradeRecord };
}
