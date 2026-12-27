// The front office (docs/specs/m6a-screens-build.md): the hub's Front office row, the Front office
// screen, the free agents, and the cut sheet. Every word and number they show comes from the worker's
// replies only. Pure: no DOM, no storage, no timers, no sim. Nothing here allows a move: the worker's
// evaluateMove and makeMove do; this file only words their answers.

import type { FranchisePhase, FreeAgent, MoveAnswer, MovePreview, PlayerView, Position, TeamId, TeamSummary } from "@clipboard-football/shared";
import type { LeagueFacts, RosterFacts, SeasonView } from "../engine/protocol";
import { DRAFT_POSITIONS, positionName, positionPlural, shortName } from "./draftRoom";
import { ordinal } from "./franchiseMenu";
import { depthText, hurtOf, hurtText, outText } from "./lineup";
import type { HubOffice, HubTrades, ScreenModel, ScreenRow } from "./screens";
import { resultsById, weekGames } from "./season";
import { afterParts, tradeClosedReason, type OfferDraft } from "./trade";
import { surname } from "./training";

/** A reason as a status line: "Finish this week's games first." */
export const sentence = (reason: string): string => `${reason.charAt(0).toUpperCase()}${reason.slice(1)}.`;

const men = (n: number, p: Position): string => `${n} ${n === 1 ? positionName(p) : positionPlural(p)}`;

// ---------------------------------------------------------------- the switch

/** The league's facts without the open franchise's switch, so another franchise's can't stay. */
export function leagueOnly(league: LeagueFacts): LeagueFacts {
  const facts: { -readonly [K in keyof LeagueFacts]: LeagueFacts[K] } = { ...league };
  delete facts.movesOn;
  return facts;
}

/** Whether a stored franchise has roster moves on; anything unreadable is off. */
export function savedMovesOn(save: unknown): boolean {
  const s = save as { readonly settings?: { readonly office?: { readonly moves?: unknown } | null } | null } | null | undefined;
  return s?.settings?.office?.moves === true;
}

// ---------------------------------------------------------------- when moves are open

const LOADING = "loading the season";
const DRAFT = "the draft isn't over";
const PLAYOFFS = "closed for the playoffs";
const COMPLETE = "the season is complete";
const IN_GAME = "finish or quit your game first";
const MID_WEEK = "finish this week's games first";

/** Why signings and cuts are closed now, or null, in the order the worker checks. It only decides what is drawn off. */
export function movesClosed(view: SeasonView | null): string | null {
  if (view === null) return LOADING;
  if (view.phase === "draft") return DRAFT;
  if (view.phase === "playoffs") return PLAYOFFS;
  if (view.phase === "complete") return COMPLETE;
  if (view.inProgress !== null) return IN_GAME;
  const games = weekGames(view);
  const done = resultsById(view);
  const final = games.filter((g) => done.has(g.id)).length;
  return final > 0 && final < games.length ? MID_WEEK : null;
}

// ---------------------------------------------------------------- the worker's answers in words

/** What an answer's words need beyond it: the phase tells the playoffs from a complete season. */
export interface MoveWords {
  readonly nick: (id: TeamId) => string;
  readonly phase: FranchisePhase | null;
}

function windowOff(reason: Extract<MoveAnswer, { code: "windowClosed" }>["reason"], phase: FranchisePhase | null): string {
  switch (reason) {
    case "draft":
      return DRAFT;
    case "postseason":
      return phase === "complete" ? COMPLETE : PLAYOFFS;
    case "weekInProgress":
      return MID_WEEK;
  }
}

/** A move's answer as an off row's reason, or null when it is accepted. */
export function moveOff(a: MoveAnswer, ctx: MoveWords): string | null {
  switch (a.code) {
    case "accepted":
      return null;
    case "movesOff":
      return "this franchise has no signings or cuts";
    case "windowClosed":
      return windowOff(a.reason, ctx.phase);
    case "gameInProgress":
      return IN_GAME;
    case "badMove":
    case "unknownPlayer":
    case "notYourPlayer":
      return "this move can't be made";
    case "notFree":
      return `he's with the ${ctx.nick(a.teamId)} now`;
    case "cutThisSeason":
      return "you cut him this season";
    case "rosterFull":
      return `you'd have ${a.count} players, the most is ${a.rosterSize}`;
    case "positionMax":
      return `you'd have ${men(a.count, a.position)}, the most is ${a.max}`;
    case "positionMin":
      return shortOf(a.position, a.min);
    case "noJerseyNumber":
      return "no free number for him";
  }
}

/** Answers the screens should never get: logged as app faults. */
export function moveFault(a: MoveAnswer): boolean {
  return a.code === "movesOff" || a.code === "badMove" || a.code === "unknownPlayer" || a.code === "notYourPlayer";
}

const shortOf = (p: Position, min: number): string => `you need ${men(min, p)}`;

// ---------------------------------------------------------------- the hub and Front office

/** The hub's row 5: off only when both its rows would be closed for good or the season is loading. */
export function hubOffice(view: SeasonView | null, players: number | null, rounds: number): HubOffice {
  if (view === null) return { open: false, reason: LOADING };
  if (view.phase !== "regularSeason") return { open: false, reason: movesClosed(view) ?? COMPLETE };
  const spots = players === null ? 0 : rounds - players;
  const shut = tradeClosedReason(view.tradeClosed, view.phase, view.afterWeek);
  return { open: true, note: [...(spots > 0 ? [`${spots} open roster ${spots === 1 ? "spot" : "spots"}.`] : []), shut === null ? `Trades open until after week ${view.afterWeek}.` : sentence(shut)].join(" ") };
}

/** "52 of 53 on your roster" */
export const rosterCount = (players: number, rounds: number): string => `${players} of ${rounds} on your roster`;

const row = (key: string, label: string, action: string, extra: Partial<ScreenRow> = {}): ScreenRow => ({ key, label, on: true, action, ...extra });

/** Front office: Trades as the hub had it, and Free agents, which can always be read. */
export function officeScreen(o: { readonly trades: HubTrades; readonly count: string | null }): ScreenModel {
  return {
    id: "office",
    title: "Front office",
    rows: [row("1", "Trades", "hubTrades", o.trades.open ? { note: o.trades.note } : { on: false, reason: o.trades.reason }), row("2", "Free agents", "officeFree", o.count === null ? {} : { note: o.count }), row("Esc", "Back", "back")],
  };
}

// ---------------------------------------------------------------- free agents

export const FREE_TABS: readonly string[] = ["All", ...DRAFT_POSITIONS];
export const FREE_SORTS = ["overall", "place"] as const;
export type FreeSort = (typeof FREE_SORTS)[number];
export const FREE_SORT_LABEL: Readonly<Record<FreeSort, string>> = { overall: "Overall", place: "Place on your team" };

/** The user's team as its last teamSummary reply gave it. */
export interface MyTeam {
  readonly summary: TeamSummary;
  readonly facts?: RosterFacts;
  /** The user's stored order at the positions he has changed (savedOrder), for where a newcomer goes. */
  readonly stored?: StoredOrder;
}

export type StoredOrder = Readonly<Partial<Record<Position, readonly string[]>>>;

/** The user's own orders as a stored franchise has them; anything unreadable is none. */
export function savedOrder(save: unknown): StoredOrder {
  const depth = (save as { readonly depth?: unknown } | null | undefined)?.depth;
  if (typeof depth !== "object" || depth === null) return {};
  return Object.fromEntries(Object.entries(depth).filter(([, ids]) => Array.isArray(ids))) as StoredOrder;
}

/** The men at his position with him signed, by the user's own order: the sim's depth.ts rule. A man the order lists has his place in it; anyone else goes ahead of the first listed man with a lower overall, else last, several best first. */
function orderWith(p: FreeAgent, players: readonly PlayerView[], stored: readonly string[] | undefined): string[] {
  if (stored === undefined) {
    const i = players.findIndex((x) => x.overall < p.overall);
    const ids = players.map((x) => x.id);
    return i < 0 ? [...ids, p.id] : [...ids.slice(0, i), p.id, ...ids.slice(i)];
  }
  const here = new Map([...players, p].map((x) => [x.id, x.overall]));
  const listed = stored.filter((id) => here.has(id));
  const added = [...players, p].filter((x) => !listed.includes(x.id)).sort((a, b) => b.overall - a.overall || (a.id < b.id ? -1 : 1));
  const anchor = new Map(added.map((x) => [x.id, listed.find((id) => (here.get(id) ?? 0) < x.overall)]));
  const at = (id: string | undefined): string[] => added.filter((x) => anchor.get(x.id) === id).map((x) => x.id);
  return [...listed.flatMap((id) => [...at(id), id]), ...at(undefined)];
}

/** The men at his position he would join: all of them, or at a position at its most all but the last, whose place he'd take. */
function staying(p: FreeAgent, team: MyTeam): readonly PlayerView[] {
  const { players, count, max } = team.summary.positions[p.position];
  return count >= max ? players.slice(0, max - 1) : players;
}

/** How long a free agent is out, or null when he can play. */
export function freeAbsence(p: FreeAgent): { readonly gamesLeft: number; readonly outForSeason: boolean } | null {
  return p.gamesLeft === undefined ? null : { gamesLeft: p.gamesLeft, outForSeason: p.outForSeason === true };
}

/**
 * Where he would stand among the men who can play at his position, him included, once signed: by the
 * user's own order where he has one (orderWith), else by overall, which is `depthRank`. A position at
 * its most, hurt men counted as the sim's limit counts them, has him in the last man's place: "of" is
 * then the most allowed.
 */
export function placeOn(p: FreeAgent, team: MyTeam): { readonly place: number; readonly of: number } {
  const players = staying(p, team);
  const ps = team.summary.positions[p.position];
  const byUser = team.facts?.order?.byUser.includes(p.position) === true;
  const ids = byUser ? orderWith(p, players, team.stored?.[p.position]) : players.map((x) => x.id);
  const ahead = ids.slice(0, byUser ? ids.indexOf(p.id) : p.depthRank - 1);
  const healthy = (xs: readonly string[]): number => xs.filter((id) => hurtOf(team.facts, id) === undefined).length;
  return { place: healthy(ahead) + 1, of: ps.count >= ps.max ? ps.max : healthy(players.map((x) => x.id)) + 1 };
}

export interface FreeLine {
  readonly p: FreeAgent;
  /** The On your team column: "2nd of 5", "Out 3 games", "You cut him", or "" until the user's roster is in. */
  readonly team: string;
}

/** The list for a position tab, in the order shown. All leaves out kickers and punters, as the draft room's does (FR25). The worker's board order holds inside each place and at the bottom, where the men who are out and those he cut go. */
export function freeLines(players: readonly FreeAgent[], team: MyTeam | null, tab: string, sort: FreeSort): FreeLine[] {
  const lines = players
    .filter((p) => (tab === "All" ? p.position !== "K" && p.position !== "P" : p.position === tab))
    .map((p) => {
      const out = freeAbsence(p);
      const at = team === null ? null : placeOn(p, team);
      const last = p.cutThisSeason || out !== null;
      return { p, team: p.cutThisSeason ? "You cut him" : out !== null ? outText(out) : at === null ? "" : `${ordinal(at.place)} of ${at.of}`, key: last ? Number.POSITIVE_INFINITY : sort === "place" ? (at?.place ?? 0) : 0 };
    });
  // Infinity less Infinity is not a number: compare, don't subtract.
  return lines.sort((a, b) => (a.key === b.key ? 0 : a.key < b.key ? -1 : 1)).map((l) => ({ p: l.p, team: l.team }));
}

/** A line's accessible name: "Leo Moss, running back, overall 71, 2nd of 5 on your team." */
export function freeLineName(l: FreeLine): string {
  const at = l.team === "" ? "" : `, ${/^\d/.test(l.team) ? `${l.team} on your team` : l.team}`;
  return `${l.p.name}, ${positionName(l.p.position)}, overall ${l.p.overall}${at}.`;
}

/** What the list says instead of rows: none at the position, or the reply was an error. `specialists`: only kickers and punters are free, and All leaves them out. */
export function noFreeText(tab: string, failed: boolean, specialists = false): string {
  if (failed) return "Couldn't load free agents. Go back and try again.";
  if (tab === "All" && specialists) return "Only kickers and punters are free. They're on the K and P tabs.";
  return tab === "All" ? "No free agents." : `No free ${positionPlural(tab as Position)}.`;
}

export const FREE_LOADING = "Loading free agents...";

/** "Signings are closed: finish this week's games first." */
export const signingsClosed = (reason: string): string => `Signings are closed: ${reason}.`;

/** Free agents: Position, Sort, the list (Enter opens his card), Esc. */
export function freeAgentsScreen(o: { readonly tab: string; readonly sort: FreeSort; readonly state: "ready" | "waiting" | "failed"; readonly empty: boolean }): ScreenModel {
  const off = o.state === "waiting" ? "loading free agents" : o.state === "failed" ? "no free agents to show" : o.empty ? "no one to sort" : null;
  return { id: "freeAgents", title: "Free agents", rows: [row("1", "Position", "faPosition", { note: o.tab }), row("S", "Sort", "faSort", { note: FREE_SORT_LABEL[o.sort], ...(off === null ? {} : { on: false, reason: off }) }), row("Enter", "Player card", "faCard", off === null ? {} : { on: false, reason: o.empty && o.state === "ready" ? "no players" : off }), row("Esc", "Back", "back")] };
}

// ---------------------------------------------------------------- cutting a player

/** Why this man can't be cut now, or null: moves are closed, or his position would be short. */
export function cutOff(view: SeasonView | null, summary: TeamSummary, p: PlayerView): string | null {
  const ps = summary.positions[p.position];
  return movesClosed(view) ?? (ps.count - 1 < ps.min ? shortOf(p.position, ps.min) : null);
}

/** Row 1 of the sheet while its preview is out: null once it is accepted. */
export function sheetOff(preview: MovePreview | null, ctx: MoveWords): string | null {
  return preview === null ? "checking" : moveOff(preview.answer, ctx);
}

/** The cut sheet; with `sign`, the sheet of a cut and a signing made as one move. */
export function cutSheetScreen(o: { readonly cut: PlayerView; readonly sign?: FreeAgent | null; readonly off: string | null; readonly body: readonly string[] }): ScreenModel {
  const sign = o.sign ?? null;
  return {
    id: "moveSheet",
    title: `Cut ${shortName(o.cut.name)}${sign === null ? "" : ` and sign ${shortName(sign.name)}`}?`,
    body: o.body,
    rows: [row("1", sign === null ? "Cut him" : "Cut and sign", "moveDo", o.off === null ? {} : { on: false, reason: o.off }), row("Esc", sign === null ? "Keep him" : "Back", "back")],
  };
}

const plays = (s: TeamSummary, p: Position, facts: RosterFacts | undefined): readonly PlayerView[] => s.positions[p].players.filter((x) => hurtOf(facts, x.id) === undefined);

/** "You'd have 3 running backs. Offense 80.1 to 79.6." from the preview's teams before and after: the positions whose count changes, then the unit averages that do. Null when none does. */
export function changeLine(preview: MovePreview, positions: readonly Position[]): string | null {
  const { before, after } = preview;
  if (before === null || after === null) return null;
  const counts = positions.filter((p) => before.positions[p].count !== after.positions[p].count).map((p) => men(after.positions[p].count, p));
  const parts = [...(counts.length === 0 ? [] : [`You'd have ${counts.join(" and ")}`]), ...afterParts(before, after, [])];
  return parts.length === 0 ? null : parts.map((x) => `${x}.`).join(" ");
}

const lower = (s: string): string => `${s.charAt(0).toLowerCase()}${s.slice(1)}`;

/** Who has the place the cut man leaves: "J. Smith, 71, moves up to 2nd.", "drops to" when the new man went in ahead of him, or that he was last. Null when the new man has it (his own line says so). */
function placeLine(cut: PlayerView, sign: FreeAgent | null, team: MyTeam, after: TeamSummary): string | null {
  const p = cut.position;
  const was = plays(team.summary, p, team.facts);
  const at = was.findIndex((x) => x.id === cut.id);
  // The facts are from before the move: they don't say that the new man is hurt.
  const next = plays(after, p, team.facts).filter((x) => x.id !== sign?.id || freeAbsence(sign) === null)[at];
  if (next === undefined) return `He was last at ${p}.`;
  if (next.id === sign?.id) return null;
  return `${shortName(next.name)}, ${next.overall}, ${was.findIndex((x) => x.id === next.id) > at ? "moves up" : "drops"} to ${ordinal(at + 1)}.`;
}

/** The sheet's lines: who he is, who has his place then, the man signed with him, what the team's numbers do, and what can't be undone. `guy`: his name when he is your guy. */
export function cutLines(o: { readonly cut: PlayerView; readonly sign?: FreeAgent | null; readonly team: MyTeam; readonly preview: MovePreview | null; readonly guy: string | null }): string[] {
  const { cut, team, preview } = o;
  const sign = o.sign ?? null;
  const p = cut.position;
  const who = `${p} ${cut.overall}`;
  const hurt = hurtOf(team.facts, cut.id);
  const at = plays(team.summary, p, team.facts).findIndex((x) => x.id === cut.id);
  const after = preview?.after ?? null;
  return [
    hurt === undefined ? `${who}, ${ordinal(at + 1)} at ${p}.` : `${who}. ${hurtText(hurt)}.`,
    after === null || hurt !== undefined ? null : placeLine(cut, sign, team, after),
    sign === null || after === null ? null : signedLine(sign, team, after),
    preview === null ? null : changeLine(preview, sign === null || sign.position === p ? [p] : [p, sign.position]),
    `You can't sign ${sign === null ? "him" : shortName(cut.name)} back this season.`,
    o.guy === null ? null : `${surname(o.guy)} is your guy. If you cut him, you'll pick another.`,
  ].filter((x): x is string => x !== null);
}

/** "L. Moss, RB 71, would be 2nd at RB.", or how long he is out. */
function signedLine(p: FreeAgent, team: MyTeam, after: TeamSummary): string {
  const out = freeAbsence(p);
  const who = `${shortName(p.name)}, ${p.position} ${p.overall}`;
  return out === null ? `${who}, would be ${ordinal(standing(p, team, after).place)} at ${p.position}.` : `${who}. ${outText(out)}.`;
}

/** What a move's save says while it is out and when it fails. */
export function moveSave(cut: PlayerView | null, sign: PlayerView | FreeAgent | null): { readonly waiting: string; readonly failed: string } {
  const failed = cut !== null && sign !== null ? "Nothing changed." : cut !== null ? `${shortName(cut.name)} wasn't cut.` : sign !== null ? `${shortName(sign.name)} wasn't signed.` : "Nothing changed.";
  return { waiting: "Saving the move.", failed: `Couldn't save. ${failed}` };
}

/** "T. Nash is cut. L. Moss is signed. He's 2nd at RB." `after`: the team with the move made. */
export function moveDone(cut: PlayerView | null, sign: FreeAgent | null, team: MyTeam | null, after: TeamSummary | null): string {
  const out = sign === null ? null : freeAbsence(sign);
  const where = sign === null || team === null || after === null ? null : out === null ? `He's ${ordinal(standing(sign, team, after).place)} at ${sign.position}.` : `He's ${lower(outText(out))}.`;
  return [cut === null ? null : `${shortName(cut.name)} is cut.`, sign === null ? null : `${shortName(sign.name)} is signed.`, where].filter((x) => x !== null).join(" ");
}

// ---------------------------------------------------------------- signing a player

/** His place among the men who can play, him included, and the next of them: from the team with him on it when there is one, else worked out from the team as it is. */
function standing(p: FreeAgent, team: MyTeam, after: TeamSummary | null): { readonly place: number; readonly of: number; readonly behind: PlayerView | null } {
  if (after === null) {
    const { place, of } = placeOn(p, team);
    return { place, of, behind: staying(p, team).filter((x) => hurtOf(team.facts, x.id) === undefined)[place - 1] ?? null };
  }
  const men = after.positions[p.position].players.filter((x) => x.id === p.id || hurtOf(team.facts, x.id) === undefined);
  const at = men.findIndex((x) => x.id === p.id);
  return { place: at + 1, of: men.length, behind: men[at + 1] ?? null };
}

/** Whether he needs a man cut to make room: his position is full, or the roster is. Null when he doesn't. */
export function roomNeeded(p: FreeAgent, summary: TeamSummary, rounds: number): "position" | "roster" | null {
  const ps = summary.positions[p.position];
  return ps.count >= ps.max ? "position" : summary.playerCount >= rounds ? "roster" : null;
}

/** Whether evaluateMove is worth asking for him alone: only that answer can turn Sign on. */
export function signAsks(p: FreeAgent, view: SeasonView | null, team: MyTeam | null, rounds: number): boolean {
  return movesClosed(view) === null && !p.cutThisSeason && team !== null && roomNeeded(p, team.summary, rounds) === null;
}

/** The Sign row: why it is off, or null with its note when it opens Who goes. */
export function signRow(o: { readonly p: FreeAgent; readonly view: SeasonView | null; readonly team: MyTeam | null; readonly rounds: number; readonly preview: MovePreview | null }, ctx: MoveWords): { readonly off: string | null; readonly note?: string } {
  const { p, team } = o;
  const shut = movesClosed(o.view) ?? (p.cutThisSeason ? moveOff({ code: "cutThisSeason", playerId: p.id }, ctx) : null);
  if (shut !== null) return { off: shut };
  const room = team === null ? null : roomNeeded(p, team.summary, o.rounds);
  if (team !== null && room === "position") return { off: null, note: `You have ${men(team.summary.positions[p.position].count, p.position)}, the most allowed. You'll pick which one to cut.` };
  if (room === "roster") return { off: null, note: "You'll pick who to cut." };
  return { off: sheetOff(o.preview, ctx) };
}

/** The free agent card. */
export function freeCardScreen(o: { readonly hasPrev: boolean; readonly hasNext: boolean; readonly sign: { readonly off: string | null; readonly note?: string } }): ScreenModel {
  const { off, note } = o.sign;
  return {
    id: "faCard",
    title: "Free agent",
    rows: [
      row("Left", "Previous player", "faPrev", o.hasPrev ? {} : { on: false, reason: "first player" }),
      row("Right", "Next player", "faNext", o.hasNext ? {} : { on: false, reason: "last player" }),
      row("S", "Sign him", "moveSign", off === null ? (note === undefined ? {} : { note }) : { on: false, reason: off }),
      row("Esc", "Back", "back"),
    ],
  };
}

/** What signing him does, under his card: where he'd stand, then the numbers that change. `preview`: evaluateMove's answer for him alone. */
export function signLines(p: FreeAgent, team: MyTeam | null, preview: MovePreview | null): string[] {
  if (team === null || p.cutThisSeason) return [];
  const at = standing(p, team, preview?.after ?? null);
  const place = `${ordinal(at.place)} of ${at.of} at ${p.position}`;
  const out = freeAbsence(p);
  const change = preview === null ? null : changeLine(preview, [p.position]);
  return [out === null ? `He'd be ${place}${at.behind === null ? "" : `, ahead of ${shortName(at.behind.name)}`}.` : `He's ${lower(outText(out))}. Healthy, he'd be ${place}.`, ...(change === null ? [] : [change])];
}

// ---------------------------------------------------------------- who goes

export interface WhoLine {
  readonly p: PlayerView;
  readonly depth: string;
  /** Why he can't go for this signing or trade, or null. */
  readonly off: string | null;
  /** A trade's: he is marked to go. */
  readonly cut?: boolean;
}

/** Why cutting `cut` doesn't make room for `sign`, or null, in the order the worker checks. */
export function whoOff(summary: TeamSummary, sign: FreeAgent, cut: PlayerView): string | null {
  if (cut.position === sign.position) return null;
  const [his, theirs] = [summary.positions[cut.position], summary.positions[sign.position]];
  if (theirs.count + 1 > theirs.max) return `you'd have ${men(theirs.count + 1, sign.position)}, the most is ${theirs.max}`;
  return his.count - 1 < his.min ? shortOf(cut.position, his.min) : null;
}

const SPOT_OPEN = "you have a spot open, so nobody has to go";

/** The whole roster, lowest overall first, ties by id. Nobody can go for a man who fits as it is. */
export function whoLines(team: MyTeam | null, sign: FreeAgent, rounds: number): WhoLine[] {
  if (team === null) return [];
  const fits = roomNeeded(sign, team.summary, rounds) === null;
  return Object.values(team.summary.positions)
    .flatMap((ps) => ps.players.map((p, i): WhoLine => ({ p, depth: depthText(ps.players, i, ps.min, team.facts), off: fits ? SPOT_OPEN : whoOff(team.summary, sign, p) })))
    .sort((a, b) => a.p.overall - b.p.overall || (a.p.id < b.p.id ? -1 : 1));
}

/** A line's accessible name: "Ray Pell, wide receiver, overall 58, 7th. Can't go: you need 5 wide receivers." */
export function whoLineName(l: WhoLine, guy: boolean): string {
  return `${l.p.name}, ${positionName(l.p.position)}, overall ${l.p.overall}, ${l.depth}.${guy ? " Your guy." : ""}${l.off === null ? "" : ` Can't go: ${l.off}.`}`;
}

/** Who goes: the list (Enter picks him, or for a trade takes his mark off), Esc. `off`: why the man under the highlight can't go. */
export function whoGoesScreen(o: { readonly off: string | null; readonly marked?: boolean }): ScreenModel {
  return { id: "whoGoes", title: "Who goes?", rows: [row("Enter", o.marked === true ? "Keep him" : "Cut him", "whoPick", o.off === null ? {} : { on: false, reason: o.off }), row("Esc", "Back", "back")] };
}

const NOBODY_GOES = "nobody has to go";

/**
 * Who goes for a trade: his whole roster but the men he gives, lowest overall first. A man can't go when
 * it would leave his position short, or when the cuts left after him couldn't bring a position back under
 * its most; counts are after the trade and the marks (less the oldest, when his mark would replace it).
 */
export function tradeWhoLines(team: MyTeam | null, o: OfferDraft, gets: readonly PlayerView[], over: number): WhoLine[] {
  if (team === null) return [];
  const { positions } = team.summary;
  const all = Object.values(positions);
  const place = new Map(all.flatMap((ps) => ps.players.map((p) => [p.id, p.position] as const)));
  const cuts = o.cuts ?? [];
  const off = (p: PlayerView): string | null => {
    if (over === 0) return NOBODY_GOES;
    if (cuts.includes(p.id)) return null;
    const gone = [...o.give, ...cuts.slice(cuts.length >= over ? 1 : 0), p.id];
    const count = (at: Position): number => positions[at].count + gets.filter((x) => x.position === at).length - gone.filter((id) => place.get(id) === at).length;
    if (count(p.position) < positions[p.position].min) return shortOf(p.position, positions[p.position].min);
    const spare = over - (gone.length - o.give.length);
    const full = all.filter((ps) => count(ps.position) > ps.max);
    const extra = full.reduce((n, ps) => n + count(ps.position) - ps.max, 0);
    const at = full[0];
    return at === undefined || extra <= spare ? null : `you'd have ${men(count(at.position), at.position)}, the most is ${at.max}`;
  };
  return all
    .flatMap((ps) => ps.players.map((p, i): WhoLine => ({ p, depth: cuts.includes(p.id) ? "You cut him" : depthText(ps.players, i, ps.min, team.facts), off: off(p), ...(cuts.includes(p.id) ? { cut: true } : {}) })))
    .filter((l) => !o.give.includes(l.p.id))
    .sort((a, b) => a.p.overall - b.p.overall || (a.p.id < b.p.id ? -1 : 1));
}

/** "You'd have 55 players. Pick 2 to cut to stay at 53. 1 picked." */
export function tradeWhoText(over: number, picked: number, rounds: number): string {
  if (over === 0) return "Nobody has to go.";
  return `You'd have ${rounds + over} players. Pick ${over} to cut to stay at ${rounds}.${picked === 0 ? "" : ` ${picked} picked.`}`;
}

/** What marking a man did: "R. Pell goes if they accept. Pick 1 more.", "R. Pell stays." */
export function markedText(p: PlayerView, marked: boolean, left: number): string {
  return marked ? `${shortName(p.name)} goes if they accept.${left > 0 ? ` Pick ${left} more.` : ""}` : `${shortName(p.name)} stays.`;
}

/** "53 of 53. Pick 1 to cut for L. Moss.", or that he fits without a cut. */
export function whoGoesLine(team: MyTeam | null, rounds: number, sign: FreeAgent): string {
  const fits = team !== null && roomNeeded(sign, team.summary, rounds) === null;
  return `${team?.summary.playerCount ?? 0} of ${rounds}. ${fits ? "You have a spot open." : `Pick 1 to cut for ${shortName(sign.name)}.`}`;
}
