// The front office (docs/specs/m6a-screens-build.md): the hub's Front office row, the Front office
// screen, the free agents, and the cut sheet. Every word and number they show comes from the worker's
// replies only. Pure: no DOM, no storage, no timers, no sim. Nothing here allows a move: the worker's
// evaluateMove and makeMove do; this file only words their answers.

import type { FranchisePhase, FreeAgent, MoveAnswer, MovePreview, PlayerView, Position, TeamId, TeamSummary } from "@clipboard-football/shared";
import type { LeagueFacts, RosterFacts, SeasonView } from "../engine/protocol";
import { DRAFT_POSITIONS, positionName, positionPlural, shortName } from "./draftRoom";
import { ordinal } from "./franchiseMenu";
import { hurtOf, hurtText, outText } from "./lineup";
import type { HubOffice, HubTrades, ScreenModel, ScreenRow } from "./screens";
import { resultsById, weekGames } from "./season";
import { afterParts, tradeClosedReason } from "./trade";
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
}

/** How long a free agent is out, or null when he can play. */
export function freeAbsence(p: FreeAgent): { readonly gamesLeft: number; readonly outForSeason: boolean } | null {
  return p.gamesLeft === undefined ? null : { gamesLeft: p.gamesLeft, outForSeason: p.outForSeason === true };
}

/**
 * Where he would stand among the men who can play at his position, him included, once signed. A
 * position in the user's own order takes a newcomer ahead of the first man with a lower overall, else
 * last (the sim's depth.ts); any other goes by overall, which is `depthRank`.
 */
export function placeOn(p: FreeAgent, team: MyTeam): { readonly place: number; readonly of: number } {
  const players = team.summary.positions[p.position].players;
  const byUser = team.facts?.order?.byUser.includes(p.position) === true;
  const lower = players.findIndex((x) => x.overall < p.overall);
  const ahead = byUser ? (lower < 0 ? players.length : lower) : p.depthRank - 1;
  const plays = (xs: readonly PlayerView[]): number => xs.filter((x) => hurtOf(team.facts, x.id) === undefined).length;
  return { place: plays(players.slice(0, ahead)) + 1, of: plays(players) + 1 };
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

/** What the list says instead of rows: none at the position, or the reply was an error. */
export function noFreeText(tab: string, failed: boolean): string {
  if (failed) return "Couldn't load free agents. Go back and try again.";
  return tab === "All" ? "No free agents." : `No free ${positionPlural(tab as Position)}.`;
}

export const FREE_LOADING = "Loading free agents...";

/** "Signings are closed: finish this week's games first." */
export const signingsClosed = (reason: string): string => `Signings are closed: ${reason}.`;

/** Free agents: Position, Sort, Esc. The list is one more choice, moved by the arrows. */
export function freeAgentsScreen(o: { readonly tab: string; readonly sort: FreeSort; readonly state: "ready" | "waiting" | "failed"; readonly empty: boolean }): ScreenModel {
  const off = o.state === "waiting" ? "loading free agents" : o.state === "failed" ? "no free agents to show" : o.empty ? "no one to sort" : null;
  return { id: "freeAgents", title: "Free agents", rows: [row("1", "Position", "faPosition", { note: o.tab }), row("S", "Sort", "faSort", { note: FREE_SORT_LABEL[o.sort], ...(off === null ? {} : { on: false, reason: off }) }), row("Esc", "Back", "back")] };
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

/** The cut sheet. */
export function cutSheetScreen(o: { readonly cut: PlayerView; readonly off: string | null; readonly body: readonly string[] }): ScreenModel {
  return { id: "moveSheet", title: `Cut ${shortName(o.cut.name)}?`, body: o.body, rows: [row("1", "Cut him", "moveDo", o.off === null ? {} : { on: false, reason: o.off }), row("Esc", "Keep him", "back")] };
}

const plays = (s: TeamSummary, p: Position, facts: RosterFacts | undefined): readonly PlayerView[] => s.positions[p].players.filter((x) => hurtOf(facts, x.id) === undefined);

/** "You'd have 3 running backs. Offense 80.1 to 79.6." from the preview's teams before and after; only the unit averages that change. */
export function changeLine(preview: MovePreview, p: Position): string | null {
  if (preview.before === null || preview.after === null) return null;
  return [`You'd have ${men(preview.after.positions[p].count, p)}`, ...afterParts(preview.before, preview.after, [])].map((x) => `${x}.`).join(" ");
}

/** The sheet's lines: who he is, who has his place then, what the team's numbers do, and what can't be undone. `guy`: his name when he is your guy. */
export function cutLines(o: { readonly cut: PlayerView; readonly team: MyTeam; readonly preview: MovePreview | null; readonly guy: string | null }): string[] {
  const { cut, team, preview } = o;
  const p = cut.position;
  const who = `${p} ${cut.overall}`;
  const hurt = hurtOf(team.facts, cut.id);
  const at = plays(team.summary, p, team.facts).findIndex((x) => x.id === cut.id);
  const next = preview?.after == null || hurt !== undefined ? undefined : (plays(preview.after, p, team.facts)[at] ?? null);
  const change = preview === null ? null : changeLine(preview, p);
  return [
    hurt === undefined ? `${who}, ${ordinal(at + 1)} at ${p}.` : `${who}. ${hurtText(hurt)}.`,
    ...(next === undefined ? [] : [next === null ? `He was last at ${p}.` : `${shortName(next.name)}, ${next.overall}, moves up to ${ordinal(at + 1)}.`]),
    ...(change === null ? [] : [change]),
    "You can't sign him back this season.",
    ...(o.guy === null ? [] : [`${surname(o.guy)} is your guy. If you cut him, you'll pick another.`]),
  ];
}

/** What a cut's save says while it is out and when it fails. */
export const cutSave = (p: PlayerView): { readonly waiting: string; readonly failed: string } => ({ waiting: "Saving the move.", failed: `Couldn't save. ${shortName(p.name)} wasn't cut.` });

/** "T. Nash is cut." */
export const cutDone = (p: PlayerView): string => `${shortName(p.name)} is cut.`;
