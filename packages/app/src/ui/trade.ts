// The trade screen (docs/specs/m4-franchise-screens.md, slice 4: F10 Trade and the hub's Trades row):
// every word and number it shows, derived from the worker's replies only. Pure: no DOM, no storage,
// no timers, no sim. Nothing here values a player or decides an answer: the trade model does
// (evaluateTrade, proposeTrade); this file only builds the offer and words the replies. The AI's
// margin is never read here (N1, FR20).

import type { FranchisePhase, MoveRecord, OpinionTradePreview, PlayerView, Position, TeamId, TeamSummary, TradeAnswer, TradeOffer, TradePreview } from "@clipboard-football/shared";
import type { LeagueFacts, RosterFacts, SeasonView } from "../engine/protocol";
import { depthText, hurtOf } from "./lineup";
import { positionName, positionPlural, shortName } from "./draftRoom";

/** The two rosters on the screen: the user's ("user") and the partner's ("partner"). */
export type TradeSide = "user" | "partner";

/** The roster units in tab order, as LeagueFacts.units keys and as words. */
export const TRADE_UNITS = ["offense", "defense", "specialTeams"] as const;
export const TRADE_UNIT_WORD: Readonly<Record<(typeof TRADE_UNITS)[number], string>> = { offense: "Offense", defense: "Defense", specialTeams: "Special teams" };

// ---------------------------------------------------------------- the window (F7 Trades row, F10 header)

/**
 * Why trading is closed, as the hub's Trades row note (F7's table, one per code) and the trade
 * screen's Propose reason; null when it is open. `phase` splits `postseason` into the playoffs and
 * the complete season. `draft` never shows on the hub (it opens after the draft).
 */
export function tradeClosedReason(closed: SeasonView["tradeClosed"], phase: FranchisePhase, afterWeek: number): string | null {
  if (closed === null) return null;
  if (closed.code === "gameInProgress") return "finish or quit your game first";
  switch (closed.reason) {
    case "draft":
      return "the draft isn't over";
    case "weekInProgress":
      return "finish this week's games first";
    case "deadlinePassed":
      return `trading closed after week ${afterWeek}`;
    case "postseason":
      return phase === "complete" ? "the season is complete" : "closed for the playoffs";
  }
}

/** The hub's Trades row note while trading is open: "Open until after week 9" (W1). */
export function tradeOpenNote(afterWeek: number): string {
  return `Open until after week ${afterWeek}`;
}

/** F10's header at the right: "Trading closes after week 9" while open, else the closed reason as a sentence. */
export function tradeHeaderLine(view: Pick<SeasonView, "tradeClosed" | "phase" | "afterWeek">): string {
  const r = tradeClosedReason(view.tradeClosed, view.phase, view.afterWeek);
  return r === null ? `Trading closes after week ${view.afterWeek}` : `${r.charAt(0).toUpperCase()}${r.slice(1)}.`;
}

// ---------------------------------------------------------------- the offer

/** The offer as built on screen: the user's players he gives and the partner's he gets, in the order added. */
export interface OfferDraft {
  readonly partner: TeamId | null;
  readonly give: readonly string[];
  readonly get: readonly string[];
  /** Roster moves on (M6 A): his men marked to go, in the order marked. */
  readonly cuts?: readonly string[];
}

export function emptyOffer(partner: TeamId | null): OfferDraft {
  return { partner, give: [], get: [] };
}

export function offerEmpty(o: OfferDraft): boolean {
  return o.give.length === 0 && o.get.length === 0;
}

/** The offer as the worker takes it, or null with no partner. */
export function tradeOffer(o: OfferDraft): TradeOffer | null {
  return o.partner === null ? null : { partner: o.partner, give: [...o.give], get: [...o.get], ...(o.cuts === undefined || o.cuts.length === 0 ? {} : { cuts: [...o.cuts] }) };
}

/** "At most 3 players a side." (LeagueFacts.maxPerSide, W2; TradeOfferProblem tooManyPlayers). */
export function maxPerSideText(max: number): string {
  return `At most ${max} ${max === 1 ? "player" : "players"} a side.`;
}

/**
 * Enter on a roster line: adds the player to his side of the offer, or removes him. One more than
 * `max` on a side changes nothing and says so (F10).
 */
export function toggleOffer(o: OfferDraft, side: TradeSide, playerId: string, max: number): { readonly offer: OfferDraft; readonly note: string | null } {
  const key = side === "user" ? "give" : "get";
  const list = o[key];
  if (list.includes(playerId)) return { offer: { ...o, [key]: list.filter((id) => id !== playerId) }, note: null };
  if (list.length >= max) return { offer: o, note: maxPerSideText(max) };
  return { offer: { ...o, [key]: [...list, playerId] }, note: null };
}

/** A new partner: his side of the offer is cleared, and the status line says so when it held anyone. */
export function changePartner(o: OfferDraft, partner: TeamId, nickname: string): { readonly offer: OfferDraft; readonly note: string | null } {
  if (o.partner === partner) return { offer: o, note: null };
  return { offer: { ...o, partner, get: [] }, note: o.get.length > 0 ? `Trading with the ${nickname} now. Their side of the offer is cleared.` : null };
}

/** Drops offer players no longer on their roster (F10 States); `gone` names them for the status line. */
export function keepOnRoster(o: OfferDraft, user: TeamSummary | null, partner: TeamSummary | null): { readonly offer: OfferDraft; readonly gone: readonly string[] } {
  const ids = (s: TeamSummary | null): Set<string> | null => (s === null ? null : new Set(Object.values(s.positions).flatMap((p) => p.players.map((x) => x.id))));
  const u = ids(user);
  const p = ids(partner);
  const give = u === null ? o.give : o.give.filter((id) => u.has(id));
  const get = p === null ? o.get : o.get.filter((id) => p.has(id));
  const gone = [...o.give.filter((id) => !give.includes(id)), ...o.get.filter((id) => !get.includes(id))];
  const cuts = o.cuts === undefined || u === null ? o.cuts : o.cuts.filter((id) => u.has(id));
  return { offer: gone.length === 0 && cuts?.length === o.cuts?.length ? o : { ...o, give, get, ...(cuts === undefined ? {} : { cuts }) }, gone };
}

// ---------------------------------------------------------------- uneven trades (M6 A, docs/specs/m6a-screens-build.md 4.7)

/** How many of his men must go for the offer to fit his roster. */
export function overBy(o: OfferDraft, user: TeamSummary | null, rounds: number): number {
  return user === null ? 0 : Math.max(0, user.playerCount - o.give.length + o.get.length - rounds);
}

/** The offer with no more marks than it needs, none on a man he gives. The newest marks go first. */
export function fitCuts(o: OfferDraft, over: number): OfferDraft {
  if (o.cuts === undefined) return o;
  const cuts = o.cuts.filter((id) => !o.give.includes(id)).slice(0, over);
  return cuts.length === o.cuts.length ? o : { ...o, cuts };
}

/** Marks a man to go, or takes his mark off. One more than `over` replaces the oldest mark. */
export function markCut(o: OfferDraft, id: string, over: number): OfferDraft {
  const cuts = o.cuts ?? [];
  if (cuts.includes(id)) return { ...o, cuts: cuts.filter((x) => x !== id) };
  return over === 0 ? o : { ...o, cuts: [...cuts, id].slice(-over) };
}

const listed = (names: readonly string[]): string => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1] as string}`);

interface MoveWords {
  readonly cut: string;
  readonly sign: string;
}
export const THEY_WOULD: MoveWords = { cut: "They'd cut", sign: "They'd sign" };
export const THEY_DID: MoveWords = { cut: "They cut", sign: "They signed" };
export const YOU_DID: MoveWords = { cut: "You cut", sign: "You signed" };

/** One team's moves in a trade: "They'd cut J. Hale." "They'd sign K. Dunn." */
export function movesText(moves: readonly MoveRecord[], nameOf: (id: string) => string, words: MoveWords): string[] {
  return (["cut", "sign"] as const).flatMap((kind) => {
    const names = moves.filter((m) => m.kind === kind).map((m) => nameOf(m.playerId));
    return names.length === 0 ? [] : [`${words[kind]} ${listed(names)}.`];
  });
}

/** "You cut: R. Pell, WR 58" */
export const cutsLine = (men: readonly PlayerView[]): string => `You cut: ${men.map((p) => `${shortName(p.name)}, ${p.position} ${p.overall}`).join("; ")}`;

/** The Who goes row's note: "1 to cut", "R. Pell, 1 to cut", then "R. Pell". */
export function cutsNote(men: readonly PlayerView[], over: number): string {
  const left = over - men.length;
  return [...men.map((p) => shortName(p.name)), ...(left > 0 ? [`${left} to cut`] : [])].join(", ");
}

/** Whether a preview hides the partner's side: with opinions on, his roster after the trade and the moves he'd make change with what he thinks. */
export function partnerHidden(preview: TradePreview | OpinionTradePreview | null | undefined): boolean {
  return preview?.values?.partner === null;
}

// ---------------------------------------------------------------- the rosters

/** One roster line: the player, his depth word, whether he is in the offer. */
export interface TradeLine {
  readonly p: PlayerView;
  readonly depth: string;
  readonly inOffer: boolean;
  /** He is marked to go (M6 A). */
  readonly cut?: boolean;
  /** `depth` says how long he is out, or that he plays hurt. */
  readonly hurt?: boolean;
}

/** A roster's lines for one unit: positions from LeagueFacts.units in order, players in depth order (F9's rule). `facts` (M5): the franchise's depth wording and who is out. */
export function tradeLines(s: TeamSummary | null, league: LeagueFacts | null, unit: number, offered: readonly string[], facts?: RosterFacts, cuts: readonly string[] = []): TradeLine[] {
  if (s === null || league === null) return [];
  const key = TRADE_UNITS[unit] ?? "offense";
  return (league.units[key] ?? []).flatMap((pos) => {
    const ps = s.positions[pos];
    return ps === undefined ? [] : ps.players.map((p, i) => ({ p, depth: depthText(ps.players, i, ps.min, facts), inOffer: offered.includes(p.id), ...(cuts.includes(p.id) ? { cut: true } : {}), ...(hurtOf(facts, p.id) === undefined ? {} : { hurt: true }) }));
  });
}

/** Every player on a roster by id (the offer lists name players on any unit). */
export function playersById(s: TeamSummary | null): Map<string, PlayerView> {
  return new Map(s === null ? [] : Object.values(s.positions).flatMap((ps) => ps.players.map((p) => [p.id, p] as const)));
}

/** A roster line's accessible name: "Jalen Smith, wide receiver, overall 84, Starter. In the offer." */
export function tradeLineName(l: TradeLine): string {
  return `${l.p.name}, ${positionName(l.p.position)}, overall ${l.p.overall}, ${l.depth}.${l.inOffer ? " In the offer." : ""}${l.cut === true ? " You cut him." : ""}`;
}

// ---------------------------------------------------------------- the meter and the after lines

/** A value change, signed, one decimal: "+3.4", "-1.8", "0.0" (C4: values.user.gap, values.partner.gap). */
export function gapText(gap: number): string {
  // Halves round away from zero, so a change and its opposite print the same digits.
  const r = Math.round(Math.abs(gap) * 10) / 10;
  if (r === 0) return "0.0";
  return `${gap > 0 ? "+" : "-"}${r.toFixed(1)}`;
}

/** "minus 1.8", "plus 3.4", "zero": the user's change as the meter's accessible name speaks it. */
export function spokenGap(gap: number): string {
  const t = gapText(gap);
  if (t === "0.0") return "zero";
  return `${t.startsWith("-") ? "minus" : "plus"} ${t.slice(1)}`;
}

/**
 * The partner's end of the meter (2026-12-12, N1, FR27): one word from the sign of his gap rounded to
 * one decimal, never a number. "No change" when it rounds to 0.0.
 */
export type PartnerWord = "They gain" | "They lose" | "No change";
export function partnerWord(gap: number): PartnerWord {
  const t = gapText(gap);
  return t === "0.0" ? "No change" : t.startsWith("-") ? "They lose" : "They gain";
}

/** The meter's two gaps (the user's to print, the partner's for its word and FR18's log only), or null when the preview lacks one (badOffer, notYourPlayer, still asked, or opinions on: the partner's is never given). */
export function meterValues(preview: TradePreview | OpinionTradePreview | null | undefined): { readonly user: number; readonly partner: number } | null {
  const v = preview?.values ?? null;
  return v === null || v.partner === null ? null : { user: v.user.gap, partner: v.partner.gap };
}

/** The meter with opinions on: the user's gap alone. Null when the preview has none, or gives the partner's too. */
export function ownGap(preview: TradePreview | OpinionTradePreview | null | undefined): number | null {
  const v = preview?.values ?? null;
  return v === null || v.partner !== null ? null : v.user.gap;
}

/**
 * The bars' lengths, 0 to 1 of each half: each team's |gap| against one designed scale, `max`
 * (motion.json trade.meterMax), so a small change looks small; a gap past it fills its half. The
 * two gaps are independent. Decorative: the signed values are always printed (A7).
 */
export function meterFill(m: { readonly user: number; readonly partner: number }, max: number): { readonly user: number; readonly partner: number } {
  const f = (g: number): number => (max > 0 ? Math.min(1, Math.abs(g) / max) : 0);
  return { user: f(m.user), partner: f(m.partner) };
}

/**
 * One team's need impact in words (F10): only the positions the offer changes, as count of target
 * ("WR 5/6", "short a starter" under its starting slots), then the unit averages that move ("Offense
 * 80.1 to 79.2"). From TradePreview.after against the current summary. Empty when nothing changes.
 */
export function afterParts(before: TeamSummary, after: TeamSummary, positions: readonly Position[]): string[] {
  const pos = positions.map((p) => {
    const a = after.positions[p];
    if (a === undefined) return "";
    return `${p} ${a.count}/${a.target}${a.count < a.min ? ", short a starter" : ""}`;
  });
  const units = TRADE_UNITS.flatMap((u) => {
    const b = before.averages[u];
    const a = after.averages[u];
    if (b === a) return [];
    return [`${TRADE_UNIT_WORD[u]} ${b === null ? "none" : b.toFixed(1)} to ${a === null ? "none" : a.toFixed(1)}`];
  });
  return [...pos.filter((x) => x !== ""), ...units];
}

/** The positions an offer moves, in LeagueFacts.units order then any other, each once. */
export function offerPositions(ids: readonly string[], players: ReadonlyMap<string, PlayerView>, league: LeagueFacts | null): Position[] {
  const set = new Set(ids.map((id) => players.get(id)?.position).filter((p): p is Position => p !== undefined));
  const order = league === null ? [] : TRADE_UNITS.flatMap((u) => league.units[u] ?? []);
  return [...order.filter((p) => set.has(p)), ...[...set].filter((p) => !order.includes(p))].filter((p, i, a) => a.indexOf(p) === i);
}

/** "After the trade, you: WR 5/6, CB 6/5. Offense 80.1 to 79.2." The parts joined; null when none. */
export function afterLine(who: string, parts: readonly string[]): string | null {
  if (parts.length === 0) return null;
  const pos = parts.filter((p) => /^[A-Z]+ \d+\/\d+/.test(p));
  const units = parts.filter((p) => !pos.includes(p));
  const sentences = [pos.join(", "), ...units].filter((s) => s !== "").map((s) => `${s}.`);
  return `After the trade, ${who}: ${sentences.join(" ")}`;
}

// ---------------------------------------------------------------- Propose and the answer

/** Answer codes that leave Propose on (the answer is shown only after Propose, FC9(b), FR13). */
export const PROPOSABLE: ReadonlySet<TradeAnswer["code"]> = new Set(["accepted", "valueTooLow", "createsNeed", "notAsked", "refused"]);

/** Answer codes the screen should never produce: logged as app faults when a preview carries one. */
export function appFault(a: TradeAnswer): boolean {
  return a.code === "noJerseyNumber" || a.code === "notYourPlayer" || (a.code === "badOffer" && (a.reason === "duplicatePlayer" || a.reason === "unknownTeam" || a.reason === "ownTeam" || a.reason === "cutsNotAllowed"));
}

/**
 * Why Propose is off, as a sentence, or null when it is on. In order: no partner, trading closed
 * (the hub's sentence), an empty offer, a preview still asked, then the preview's legality code.
 * `nick` names a team; `rounds` is LeagueFacts.rounds (a roster's size).
 */
export function proposeOff(o: {
  readonly offer: OfferDraft;
  readonly closed: string | null;
  readonly preview: TradePreview | OpinionTradePreview | null | undefined;
  readonly userTeam: TeamId;
  readonly nick: (id: TeamId) => string;
  readonly rounds: number;
}): string | null {
  if (o.offer.partner === null) return "Choose a team to trade with.";
  if (o.closed !== null) return `${o.closed.charAt(0).toUpperCase()}${o.closed.slice(1)}.`;
  if (offerEmpty(o.offer)) return "Add players from each roster.";
  if (o.preview === undefined) return "Checking the offer...";
  if (o.preview === null) return "This offer can't be checked. Change it and try again.";
  return answerOff(o.preview.answer, o.userTeam, o.nick, o.rounds);
}

/** A preview answer's sentence when it keeps Propose off; null for accepted, valueTooLow and createsNeed. */
export function answerOff(a: TradeAnswer, userTeam: TeamId, nick: (id: TeamId) => string, rounds: number): string | null {
  switch (a.code) {
    case "accepted":
    case "valueTooLow":
    case "createsNeed":
    case "notAsked":
    case "refused":
      return null;
    case "badOffer":
      if (a.reason === "noPlayers") return "Add a player from each side.";
      if (a.reason === "unequalCounts") return `Rosters must stay at ${rounds}: trade the same number of players.`;
      if (a.reason === "tooManyPlayers") return maxPerSideText(a.maxPerSide);
      return "This offer can't be made.";
    case "invalidRoster": {
      const who = a.teamId === userTeam ? "You would" : `The ${nick(a.teamId)} would`;
      return `${who} have ${a.count} ${a.count === 1 ? positionName(a.position) : positionPlural(a.position)}. A roster carries ${a.min} to ${a.max}.`;
    }
    case "windowClosed":
      return a.reason === "weekInProgress" ? "Finish this week's games first." : a.reason === "deadlinePassed" ? `Trading closed after week ${a.afterWeek}.` : a.reason === "draft" ? "The draft isn't over." : "Trading is closed for the season.";
    case "gameInProgress":
      return "Finish or quit your game first.";
    case "notYourPlayer":
      return "A player in this offer isn't on that roster.";
    case "needsCuts":
      return a.count === 0 ? "This offer needs no cuts." : `Choose ${a.count} ${a.count === 1 ? "player" : "players"} to cut to stay at ${rounds}.`;
    case "noJerseyNumber":
      return "This trade can't be made: a player has no free number.";
  }
}

/** The answer after Propose (FR13, FR27): the result line and the body line, built only from its code (and createsNeed's position); no partner number. `extra`: what an accepted trade did beside the swap (movesText, his own cuts). A refusal's reason is never read (M6 A, section 7). */
export function answerLines(a: TradeAnswer, partnerNick: string, extra: readonly string[] = []): { readonly result: string; readonly body: string } | null {
  switch (a.code) {
    // No partner number after the answer either (2026-12-12): a "no" with its number would turn
    // Propose into a probe that reports the gap.
    case "accepted":
      return { result: `The ${partnerNick} accept.`, body: [...("gap" in a ? ["Their roster value rises."] : []), "The trade is made.", ...extra].join(" ") };
    case "valueTooLow":
    case "refused":
      return { result: `The ${partnerNick} say no.`, body: "It doesn't add enough value for them." };
    case "createsNeed":
      return { result: `The ${partnerNick} say no.`, body: `It leaves them short at ${positionName(a.position)}.` };
    default:
      return null;
  }
}
