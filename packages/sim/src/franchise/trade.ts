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
//
// With roster moves on (M6 A, docs/specs/m6a-roster-moves-build.md) the counts may differ. The user
// names the players he cuts to stay at the roster size (`needsCuts` otherwise, checked after
// notYourPlayer), and the partner's roster is brought back to size by the fill rule (fill.ts) from
// the free players. What the partner decides on is another roster: its own after the trade, brought
// back to its old count the same way with replacement-level men, so its answer never depends on who
// is free. The cuts and signings are applied and logged with the trade, and the preview and the
// outcome carry them as `moves`. With the switch off none of this runs and no key is added.
//
// With opinions on too (M6 B, docs/specs/m6b-trade-answers-build.md) the partner's cuts and its
// decision go by its own eye (opinion.ts), evaluateTrade answers `notAsked` where its judgment would
// come, and no number of the partner's leaves here but the logged trade's, worked out on public overalls.

import { jerseyNumberAllowed, POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import type { FranchiseData, FranchiseState, MoveRecord, OpinionTradePreview, TeamId, TeamSummary, TradeAnswer, TradeOffer, TradePreview, TradeRecord, TradeWindowReason } from "../../../shared/src/franchise";
import { currentPlayers } from "./current";
import { fillRoster, freeMen, injuriesOn, moveRecords, movesOn, numberSigned, replacementMen, shortOfHealthy, withMoves, withReplacements } from "./fill";
import type { FilledRoster } from "./fill";
import { gamesLeft } from "./injuries";
import { rosterLimits } from "./limits";
import { needModel } from "./need";
import { assignRosterNumbers } from "./numbers";
import { opinionsOn, teamEye } from "./opinion";
import { judgeOffer, publicNumbers } from "./opinion-answer";
import type { Deal } from "./opinion-answer";
import { overalls } from "./overall";
import { playerIndex } from "./pool";
import { openWeek } from "./season";
import { STREAMS, stream } from "./streams";
import { leagueSummaries } from "./summary";
import { aiAnswer, publicEye, sideValue, starterMeans } from "./trade-ai";
import type { RatedPlayer } from "./trade-ai";
import { withTradedProject } from "./training";

/** Why rosters can't change now, or null when they can: the same times trading is closed, but for its deadline (moves.ts reads it too). */
export function rosterWindow(state: FranchiseState): { readonly code: "windowClosed"; readonly reason: Exclude<TradeWindowReason, "deadlinePassed"> } | { readonly code: "gameInProgress"; readonly gameId: string } | null {
  if (state.phase === "draft") return { code: "windowClosed", reason: "draft" };
  if (state.phase !== "regularSeason") return { code: "windowClosed", reason: "postseason" };
  const { schedule, results } = state.season;
  const inProgress = state.userGameInProgress;
  if (inProgress !== undefined && inProgress !== null) return { code: "gameInProgress", gameId: inProgress.gameId };
  const final = new Map<number, number>();
  for (const r of results) final.set(r.week, (final.get(r.week) ?? 0) + 1);
  const scheduled = new Map<number, number>();
  for (const g of schedule) scheduled.set(g.week, (scheduled.get(g.week) ?? 0) + 1);
  for (const [week, n] of final) if (n < (scheduled.get(week) ?? 0)) return { code: "windowClosed", reason: "weekInProgress" };
  return null;
}

/** Why trading is closed now, or null when it is open. `gameInProgress` comes between the permanent reasons and a week in progress. */
export function tradeWindow(state: FranchiseState, data: FranchiseData): Extract<TradeAnswer, { code: "windowClosed" | "gameInProgress" }> | null {
  const { afterWeek } = data.tradeAi.tradeDeadline;
  const closed = (reason: TradeWindowReason): Extract<TradeAnswer, { code: "windowClosed" }> => ({ code: "windowClosed", reason, openWeek: openWeek(state), afterWeek });
  if (state.phase === "regularSeason" && state.season.results.some((r) => r.week > afterWeek)) return closed("deadlinePassed");
  const shut = rosterWindow(state);
  return shut === null || shut.code === "gameInProgress" ? shut : closed(shut.reason);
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
  readonly preview: TradePreview | OpinionTradePreview;
  /** The state after the trade, when the answer is accepted. */
  readonly next: FranchiseState | null;
  /** True when the partner's real roster is left short of healthy men (injuries on). */
  readonly short?: boolean;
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
  const on = movesOn(state);
  if (!on && give.length !== get.length) return bad("unequalCounts");
  if (Math.max(give.length, get.length) > maxPerSide) return bad("tooManyPlayers");
  const all = [...give, ...get];
  if (all.some((id) => typeof id !== "string") || new Set(all).size !== all.length) return bad("duplicatePlayer");
  const cuts: unknown = offer.cuts ?? [];
  if (!on) return Array.isArray(cuts) && cuts.length === 0 ? null : bad("cutsNotAllowed");
  if (!Array.isArray(cuts) || cuts.some((id) => typeof id !== "string") || new Set(cuts).size !== cuts.length) return bad("duplicatePlayer");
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

/**
 * A filled roster that still isn't legal at the roster size: its first position outside its limits,
 * or, when it is only short (nobody free to sign), its first position under its target.
 */
function unfilled(filled: FilledRoster, data: FranchiseData): ReturnType<typeof outOfLimits> {
  const out = outOfLimits(filled.roster, data);
  if (out !== null || filled.roster.length === data.roster.rosterSize) return out;
  const limits = rosterLimits(data);
  const counts = POSITIONS.map((position) => ({ position, count: filled.roster.filter((p) => p.position === position).length, min: limits[position].min, max: limits[position].max }));
  return counts.find((c) => c.count < limits[c.position].target) ?? counts[0] ?? null;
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

/**
 * `asked`: the offer is being made, so with opinions on the partner says what it thinks.
 *
 * With injuries on the partner's real roster signs injury replacements too (fill.ts), and they never
 * change the answer: it is worked out without them, and the trade is made again with them only when it
 * is legal and numbered both ways. When it isn't with them, the next week's fill signs whom it can.
 */
function build(state: FranchiseState, data: FranchiseData, offer: TradeOffer, asked: boolean): Built {
  const illegal = ({ preview }: Built): boolean => preview.answer.code === "invalidRoster" || preview.answer.code === "noJerseyNumber";
  const plain = buildWith(state, data, offer, asked, false);
  if (plain.short !== true || illegal(plain)) return plain;
  const replaced = buildWith(state, data, offer, asked, true);
  return illegal(replaced) ? plain : replaced;
}

function buildWith(state: FranchiseState, data: FranchiseData, offer: TradeOffer, asked: boolean, replaceHurt: boolean): Built {
  const shut = tradeWindow(state, data);
  const permanent = shut !== null && shut.code === "windowClosed" && shut.reason !== "weekInProgress" ? shut : null;
  const on = movesOn(state);
  const logged = (moves: readonly MoveRecord[]): Pick<TradePreview, "moves"> => (on ? { moves } : {});
  const none = (answer: TradeAnswer): Built => ({ preview: { answer, values: null, after: null, ...logged([]) }, next: null });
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
  const cuts = sortedIds(offer.cuts ?? []);
  const userRoster = state.rosters[userTeam] ?? [];
  const partnerRoster = state.rosters[partner] ?? [];
  for (const [ids, roster, teamId] of [
    [offer.give, userRoster, userTeam],
    [offer.get, partnerRoster, partner],
    [cuts, userRoster.filter((id) => !give.includes(id)), userTeam],
  ] as const) {
    for (const id of ids) if (!roster.includes(id) || rated(id) === null) return none(shut ?? { code: "notYourPlayer", playerId: id, teamId });
  }

  if (on) {
    const count = Math.max(0, userRoster.length - give.length + get.length - data.roster.rosterSize);
    if (cuts.length !== count) return none(shut ?? { code: "needsCuts", count, named: cuts.length });
  }

  const giveSet = new Set([...give, ...cuts]);
  const getSet = new Set(get);
  const userStays = userRoster.filter((id) => !giveSet.has(id));
  const partnerStays = partnerRoster.filter((id) => !getSet.has(id));
  const userAfterIds = [...userStays, ...get];
  const partnerGetsIds = [...partnerStays, ...give];
  const ratedAll = (ids: readonly string[]): RatedPlayer[] => ids.map((id) => rated(id) as RatedPlayer);
  // The createsNeed baseline is the end of the draft, so it reads drafted ratings.
  const drafted = overalls(state.players, data.overallWeights);
  const asDrafted = (ids: readonly string[]): RatedPlayer[] => ratedAll(ids).map((p) => ({ ...p, overall: drafted.get(p.id) ?? 0 }));
  const limits = rosterLimits(data);
  const userBefore = ratedAll(userRoster);
  const partnerBefore = ratedAll(partnerRoster);
  const userAfter = ratedAll(userAfterIds);
  // The rosters with the trade made and nobody cut or signed yet by the partner.
  const moved = { ...state, rosters: { ...state.rosters, [userTeam]: userAfterIds, [partner]: partnerGetsIds } };
  const models = { user: needModel(state, data, userTeam), partner: needModel(state, data, partner) };
  // Games left count his present team's games, so a newcomer's are counted with his new team.
  const withOut = (roster: readonly RatedPlayer[], at: FranchiseState): readonly RatedPlayer[] => (models.partner === null ? roster : roster.map((p) => ({ ...p, out: gamesLeft(at, p.id) })));
  const partnerNow = withOut(partnerBefore, state);
  const partnerGets = withOut(ratedAll(partnerGetsIds), moved);
  // The partner's real roster after the trade, and the one it decides on: the same roster with moves off.
  const opinions = opinionsOn(state);
  const eye = opinions ? teamEye(state, data, partner) : publicEye(data.tradeAi);
  const spare = on ? replacementMen(state.players, data.office) : null;
  const filled = on ? fillRoster(partnerGets, data.roster.rosterSize, freeMen(state, data, partner), limits, data.tradeAi, eye, replaceHurt) : { roster: partnerGets, moves: [] };
  const short = on && injuriesOn(state) && shortOfHealthy(filled.roster, limits);
  const partnerThen = spare === null ? partnerGets : fillRoster(partnerGets, partnerNow.length, spare.men, limits, data.tradeAi, eye).roster;
  const partnerValue = sideValue(partner, partnerNow, partnerThen, limits, data.tradeAi, models.partner, eye);
  const values = {
    user: sideValue(userTeam, withOut(userBefore, state), withOut(userAfter, moved), limits, data.tradeAi, models.user),
    partner: spare === null ? partnerValue : withReplacements(partnerValue, spare.isReplacement),
  };
  const deal: Deal | null = opinions && spare !== null ? { state, data, partner, model: models.partner, before: partnerNow, gets: partnerGets, give: ratedAll(give), get: ratedAll(get), men: spare.men } : null;
  const partnerAfterIds = filled.roster.map((p) => p.id);
  const partnerSigned = filled.moves.filter((m) => m.kind === "sign").map((m) => m.player);
  const partnerCut = filled.moves.filter((m) => m.kind === "cut").map((m) => m.player.id);
  const week = openWeek(state);
  const moves = [...moveRecords(state, week, userTeam, ratedAll(cuts).map((player) => ({ kind: "cut", player }))), ...moveRecords(state, week, partner, filled.moves)];

  const numbers: Record<string, number> = { ...state.numbers };
  const gone = new Set([...cuts, ...partnerCut]);
  for (const id of gone) Reflect.deleteProperty(numbers, id);
  const kept = (ids: readonly string[]): string[] => ids.filter((id) => !gone.has(id));
  const traded = renumber(state, data, userTeam, userStays, ratedAll(get), numbers) ?? renumber(state, data, partner, kept(partnerStays), ratedAll(kept(give)), numbers);
  const without = traded === null ? numberSigned(state, data, partner, partnerAfterIds, partnerSigned, numbers) : null;
  const unnumbered: TradeAnswer | null = without === null ? traded : { code: "noJerseyNumber", teamId: partner, playerId: without.id, position: without.position };
  const after = { ...moved, rosters: { ...moved.rosters, [partner]: partnerAfterIds }, numbers };
  let summaries: { readonly user: TeamSummary; readonly partner: TeamSummary } | null = null;
  if (unnumbered === null) {
    const all = leagueSummaries(after, data);
    summaries = { user: all.find((s) => s.teamId === userTeam) as TeamSummary, partner: all.find((s) => s.teamId === partner) as TeamSummary };
  }

  const userOut = outOfLimits(userAfter, data);
  const partnerOut = on ? unfilled(filled, data) : outOfLimits(partnerGets, data);
  const invalid: TradeAnswer | null = userOut !== null ? { code: "invalidRoster", teamId: userTeam, ...userOut } : partnerOut !== null ? { code: "invalidRoster", teamId: partner, ...partnerOut } : null;
  const baseline = starterMeans(asDrafted(draftedBy(state, partner)), limits);
  const judged = (): TradeAnswer => {
    if (deal === null) return aiAnswer(values.partner, partnerNow, partnerThen, baseline, limits, data.tradeAi, models.partner);
    return asked ? judgeOffer(deal, { side: partnerValue, after: partnerThen }, baseline) : { code: "notAsked" };
  };
  const answer: TradeAnswer = shut ?? invalid ?? unnumbered ?? judged();
  const preview = deal === null ? { answer, values, after: summaries, ...logged(moves) } : { answer, values: { user: values.user, partner: null }, after: summaries, ...logged(moves) };
  if (answer.code !== "accepted") return { preview, next: null, short };
  const record: TradeRecord = { seasonIndex: state.season.index, week, partner, give, get, answer: "gap" in answer ? answer : { code: "accepted", ...publicNumbers(deal as Deal) } };
  return { preview, next: withMoves(withTradedProject({ ...after, trades: [...state.trades, record] }), moves), short };
}

/**
 * The answer proposeTrade would give, both sides' values and both teams' summaries after the trade. Changes nothing.
 * With opinions on an offer only the partner could refuse answers `notAsked`, and the preview is an
 * OpinionTradePreview: `values.partner` is null.
 */
export function evaluateTrade(state: FranchiseState, data: FranchiseData, offer: TradeOffer): TradePreview | OpinionTradePreview {
  return build(state, data, offer, false).preview;
}

export interface TradeOutcome {
  /** The state after the trade when accepted; otherwise the state given, unchanged. */
  readonly state: FranchiseState;
  readonly answer: TradeAnswer;
  /** The logged trade, when accepted. */
  readonly trade: TradeRecord | null;
  /** Present only with roster moves on (M6): the moves logged with it, empty when the answer is not accepted. */
  readonly moves?: readonly MoveRecord[];
}

/** Offers the trade: an accepted one is applied and logged with the week; any other answer changes nothing. */
export function proposeTrade(state: FranchiseState, data: FranchiseData, offer: TradeOffer): TradeOutcome {
  const { preview, next } = build(state, data, offer, true);
  if (next === null) return { state, answer: preview.answer, trade: null, ...(preview.moves === undefined ? {} : { moves: [] }) };
  return { state: next, answer: preview.answer, trade: next.trades[next.trades.length - 1] as TradeRecord, ...(preview.moves === undefined ? {} : { moves: preview.moves }) };
}
