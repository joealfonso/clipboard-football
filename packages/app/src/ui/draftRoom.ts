// The draft room and its neighbours (docs/specs/m4-franchise-screens.md, slice 2: F5, F5b, F5c, F5d,
// F6, F9): every word and number they show, derived from the worker's replies only. Pure: no DOM, no
// storage, no timers, no sim. The board's other sorts mirror the sim's sortAvailable (a test checks
// them against it); nothing here computes the snake, a legality rule or an auto-pick.

import { draftThemeById, evaluateThemeFit, type AutoPickPreview, type AutoPickReason, type AvailablePlayer, type DraftPickEntry, type DraftRule, type DraftThemeId, type DraftUse, type DraftView, type FranchiseTeam, type PlayerView, type Position, type PositionSummary, type TeamId, type TeamSummary, type ThemeFitSummary } from "@clipboard-football/shared";
import { ordinal } from "./franchiseMenu";
import type { SpeedSetting } from "./screens";
import { speedFactor } from "./speed";

/** The tracker's fixed order (QB RB WR TE OL, DL LB CB S, K P) and the units it is spaced into. */
export const DRAFT_POSITIONS: readonly Position[] = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "CB", "S", "K", "P"];
export const POSITION_GROUPS: readonly (readonly Position[])[] = [
  ["QB", "RB", "WR", "TE", "OL"],
  ["DL", "LB", "CB", "S"],
  ["K", "P"],
];
/** The four base ratings every player has, in the board's column order. */
export const BASE: readonly string[] = ["speed", "strength", "agility", "awareness"];

/** The tab strip (A3): All, Targets, then the 11 positions. One control with 13 values. */
export const DRAFT_TABS: readonly string[] = ["All", "Targets", ...DRAFT_POSITIONS];

const NAMES: Readonly<Record<Position, readonly [string, string]>> = {
  QB: ["quarterback", "quarterbacks"],
  RB: ["running back", "running backs"],
  WR: ["wide receiver", "wide receivers"],
  TE: ["tight end", "tight ends"],
  OL: ["offensive lineman", "offensive linemen"],
  DL: ["defensive lineman", "defensive linemen"],
  LB: ["linebacker", "linebackers"],
  CB: ["cornerback", "cornerbacks"],
  S: ["safety", "safeties"],
  K: ["kicker", "kickers"],
  P: ["punter", "punters"],
};

/** "wide receiver", spoken and written in full (Accessibility: positions are spoken in full). */
export function positionName(p: Position): string {
  return NAMES[p][0];
}
export function positionPlural(p: Position): string {
  return NAMES[p][1];
}
const cap = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
/** "Wide receiver". */
export function positionTitle(p: Position): string {
  return cap(positionName(p));
}

export const RATING_LABEL: Readonly<Record<string, string>> = {
  speed: "Speed", strength: "Strength", agility: "Agility", awareness: "Awareness", throwPower: "Throw power", accuracy: "Accuracy", ballSecurity: "Ball security", elusiveness: "Elusiveness",
  hands: "Hands", routeRunning: "Route running", runBlock: "Run block", passBlock: "Pass block", passRush: "Pass rush", runStop: "Run stop", tackling: "Tackling", coverage: "Coverage", ballSkills: "Ball skills", kickPower: "Kick power", kickAccuracy: "Kick accuracy",
};
/** Column headings (type.small): three letters, the full name in the heading's title and the row's accessible name. */
export const RATING_ABBR: Readonly<Record<string, string>> = {
  overall: "OVR", speed: "SPD", strength: "STR", agility: "AGI", awareness: "AWR", throwPower: "THP", accuracy: "ACC", ballSecurity: "BSC", elusiveness: "ELU",
  hands: "HND", routeRunning: "RTE", runBlock: "RBK", passBlock: "PBK", passRush: "PRU", runStop: "RST", tackling: "TAK", coverage: "COV", ballSkills: "BSK", kickPower: "KPW", kickAccuracy: "KAC",
};
/** Sort key that puts players matching the active draft themes first. */
export const THEME_SORT_KEY = "themeFit";

export function ratingLabel(k: string): string {
  if (k === "overall") return "Overall";
  if (k === THEME_SORT_KEY) return "Theme fit";
  return RATING_LABEL[k] ?? k;
}

/** "J. Smith": first initial and last name, for tables and lines (the full name is in the pane and the accessible name). */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length < 2) return name;
  return `${(parts[0] as string).charAt(0)}. ${parts.slice(1).join(" ")}`;
}

/** 1,696. */
export function count(n: number): string {
  return n.toLocaleString("en-US");
}

/** "1,502 yds", "1 yd", "-1 yd". `unit` "yard" for the words said aloud. */
export function yardsText(n: number, unit: "yd" | "yard" = "yd"): string {
  return `${count(n)} ${unit}${Math.abs(n) === 1 ? "" : "s"}`;
}

/** One decimal, or the words for a missing average. */
export function avg(v: number | null, none = "none yet"): string {
  return v === null ? none : v.toFixed(1);
}

/** "9th of 32", or "" without a rank. */
export function rankOf(rank: number | null, of: number): string {
  return rank === null ? "" : `${ordinal(rank)} of ${of}`;
}

// ---------------------------------------------------------------- the board

/** A player's value for a sort key: overall, a base rating or a skill; -1 without it (sorts last). */
export function sortValue(p: Pick<AvailablePlayer, "overall" | "ratings" | "skills">, by: string): number {
  if (by === "overall") return p.overall;
  return (p.ratings as Readonly<Record<string, number>>)[by] ?? p.skills[by] ?? -1;
}

/**
 * The board in another order: that value descending, then overall descending, then id, the sim's
 * sortAvailable rule (a total order, so ranks never flicker). Overall keeps the worker's order.
 */
export function sortBoard<T extends Pick<AvailablePlayer, "id" | "overall" | "ratings" | "skills">>(players: readonly T[], by: string): T[] {
  return [...players].sort((a, b) => sortValue(b, by) - sortValue(a, by) || b.overall - a.overall || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** A position's skills in the order of their weight in overallWeights (ties keep the file's order), base ratings left out. */
export function positionSkills(p: Position, weights: Readonly<Record<string, Readonly<Record<string, number>>>>): string[] {
  const w = weights[p] ?? {};
  return Object.entries(w)
    .filter(([k]) => !BASE.includes(k))
    .map(([k, v], i) => ({ k, v, i }))
    .sort((a, b) => b.v - a.v || a.i - b.i)
    .map((x) => x.k);
}

/**
 * The board's rating columns: with All or Targets the four base ratings; with a position tab its
 * skills first (up to three, by weight), then the base ratings as far as `max` columns allow,
 * dropping from the right. The sorted column is never dropped.
 */
export function ratingColumns(tab: string, weights: Readonly<Record<string, Readonly<Record<string, number>>>>, max: number, sortBy: string): string[] {
  if (tab === "All" || tab === "Targets") return [...BASE];
  const all = [...positionSkills(tab as Position, weights).slice(0, 3), ...BASE];
  const cols = all.slice(0, Math.max(1, max));
  if (sortBy !== "overall" && sortBy !== THEME_SORT_KEY && all.includes(sortBy) && !cols.includes(sortBy)) cols[cols.length - 1] = sortBy;
  return cols;
}

/** The rating columns less `n` from the right (the sorted column kept), at least two. */
export function dropColumns(columns: readonly string[], n: number, sortBy: string): string[] {
  const cols = [...columns];
  for (let k = 0; k < n && cols.length > 2; k++) {
    const at = cols.length - 1 - (cols[cols.length - 1] === sortBy ? 1 : 0);
    cols.splice(at, 1);
  }
  return cols;
}

/** The sort cycle (S forward, Shift+S back): Overall, Theme fit (when themes are active), the visible skill columns, then the base ratings. */
export function sortKeys(columns: readonly string[], themes?: readonly DraftThemeId[]): string[] {
  const theme = themes !== undefined && themes.length > 0 ? [THEME_SORT_KEY] : [];
  return ["overall", ...theme, ...columns.filter((c) => !BASE.includes(c)), ...BASE];
}

/** Positions the All tab leaves out (2026-12-12): a specialist's overall is on his own scale. They keep their own tabs. */
export const OFF_ALL: readonly Position[] = ["K", "P"];

/**
 * The board's rows under a tab, in the chosen order (the tab filters after the sort). All: every
 * available player but kickers and punters. Targets: exactly user.targetsAvailable's players, K and P
 * included. A position tab: that position.
 */
export function boardRows(view: DraftView, tab: string, sortBy: string, themes?: readonly DraftThemeId[]): AvailablePlayer[] {
  let rows: readonly AvailablePlayer[] = view.available;
  if (tab === "Targets") {
    const t = new Set(view.user.targetsAvailable);
    rows = rows.filter((p) => t.has(p.id));
  } else if (tab === "All") rows = rows.filter((p) => !OFF_ALL.includes(p.position));
  else rows = rows.filter((p) => p.position === tab);
  if (sortBy === THEME_SORT_KEY && themes !== undefined && themes.length > 0) {
    const scored = rows.map((p) => ({ p, s: evaluateThemeFit(p, themes)?.score ?? -1 }));
    return scored.sort((a, b) => b.s - a.s || b.p.overall - a.p.overall || (a.p.id < b.p.id ? -1 : a.p.id > b.p.id ? 1 : 0)).map((x) => x.p);
  }
  return sortBy === "overall" || sortBy === THEME_SORT_KEY ? [...rows] : sortBoard(rows, sortBy);
}

/**
 * The count at the sort line's right: the rows this tab lists, from the fields the worker sends.
 * All: availableCount less the available kickers and punters; a position: its `available`; Targets:
 * targetsAvailable's length.
 */
export function tabCount(view: Pick<DraftView, "availableCount" | "user">, tab: string): number {
  if (tab === "Targets") return view.user.targetsAvailable.length;
  if (tab === "All") return view.availableCount - OFF_ALL.reduce((n, p) => n + view.user.positions[p].available, 0);
  return view.user.positions[tab as Position].available;
}

/** The All tab's accessible name: its visible label stays "All". */
export const ALL_TAB_NAME = "All but kickers and punters";

/** The sort line's note on All: where kickers and punters are. */
export const ALL_TAB_NOTE = "Kickers and punters are on the K and P tabs.";

/**
 * The only-K-or-P state (2026-12-12): every row on All is off and a kicker or punter is legal. The line
 * above the table, or null. The tab never changes by itself.
 */
export function onlySpecialistsLine(view: Pick<DraftView, "user">, tab: string, rows: readonly Pick<AvailablePlayer, "legal">[]): string | null {
  if (tab !== "All" || rows.length === 0 || rows.some((p) => p.legal)) return null;
  const k = view.user.positions.K.legal;
  const pl = view.user.positions.P.legal;
  if (k && pl) return "You can only draft a kicker or punter now. They're on the K and P tabs.";
  if (k) return "You can only draft a kicker now. He's on the K tab.";
  if (pl) return "You can only draft a punter now. He's on the P tab.";
  return null;
}

/**
 * "He's on the K tab." when the preview names a kicker or punter the current tab doesn't list; else
 * "". From the tab rule alone (boardRows): his own tab lists him, Targets lists him when he is a
 * target (`targetsAvailable`), All and the other positions never do.
 */
export function previewTabHint(p: Pick<AutoPickPreview, "playerId" | "position"> | null | undefined, tab: string, targetsAvailable: readonly string[]): string {
  if (p === null || p === undefined || !OFF_ALL.includes(p.position) || tab === p.position) return "";
  if (tab === "Targets" && targetsAvailable.includes(p.playerId)) return "";
  return `He's on the ${p.position} tab.`;
}

/** The Use column in words ("Starter", "Depth", "Extra"), or the short reason a pick is off (C8). */
export function useText(p: Pick<AvailablePlayer, "use" | "legal" | "blockedBy">): string {
  if (!p.legal && p.blockedBy !== null) return BLOCKED_SHORT[p.blockedBy];
  return USE_WORD[p.use];
}
export const USE_WORD: Readonly<Record<DraftUse, string>> = { starter: "Starter", depth: "Depth", extra: "Extra" };
const BLOCKED_SHORT: Readonly<Record<DraftRule, string>> = { positionMax: "Full", minimumsReachable: "Need elsewhere", poolCoversMinimums: "Held back", completionExists: "Held back" };

/** The sentence for an off row's rule, one per DraftRule (C8). */
export function blockedSentence(rule: DraftRule, position: Position): string {
  switch (rule) {
    case "positionMax":
      return `You have the most ${positionPlural(position)} a roster can carry.`;
    case "minimumsReachable":
      return "Every pick you have left must fill an open starting spot.";
    case "poolCoversMinimums":
      return `The league needs the ${positionPlural(position)} left to fill its starting spots.`;
    case "completionExists":
      return "Taking him would leave a team unable to finish its roster.";
  }
}

/** Decision 6: the first Enter on an `extra` player: "You have 4 of 4 tight ends. Enter again to draft a 5th." */
export function extraGuard(rule: { readonly position: Position; readonly count: number; readonly target: number }, touch = false): string {
  return `You have ${rule.count} of ${rule.target} ${positionPlural(rule.position)}. ${touch ? "Tap Draft again" : "Enter again"} to draft a ${ordinal(rule.count + 1)}.`;
}

/**
 * What Enter does with the highlighted row (Decision 6, FR6): draft at once (starter or depth and
 * legal), guard first (extra and legal, the guard not yet armed for him), or refuse with the rule's
 * sentence (not legal).
 */
export function enterAction(p: Pick<AvailablePlayer, "id" | "use" | "legal" | "blockedBy" | "position">, armedFor: string | null): { readonly t: "pick" } | { readonly t: "guard" } | { readonly t: "off"; readonly text: string } {
  if (!p.legal) return { t: "off", text: p.blockedBy === null ? "He can't be drafted now." : blockedSentence(p.blockedBy, p.position) };
  if (p.use === "extra" && armedFor !== p.id) return { t: "guard" };
  return { t: "pick" };
}

const REASON: Readonly<Record<AutoPickReason, string>> = { target: "your target", needStarter: "fills an open starting spot", needDepth: "fills an open depth spot", bestAvailable: "no open spot, the top of his board" };

/** The status line's default: "Auto-pick would take CB T. Reyes, 84: fills an open starting spot." (AutoPickReason, plus active theme when one boosted it). */
export function autoPickLine(p: AutoPickPreview | null): string {
  if (p === null) return "Auto-pick isn't available.";
  const theme = p.themeId === undefined ? "" : ` (${draftThemeById(p.themeId).label})`;
  return `Auto-pick would take ${p.position} ${shortName(p.name)}, ${p.overall}: ${REASON[p.reason]}${theme}.`;
}

/** Detail-pane readout of which active draft theme(s) a player fits and the key rating(s) driving the fit. */
export function themeFitLine(fit: ThemeFitSummary | null): string | null {
  if (fit === null || fit.matches.length === 0) return null;
  const parts = fit.matches.map((m) => {
    const stats = m.highlights.map((x) => `${RATING_ABBR[x.key] ?? x.key} ${x.value}`).join(", ");
    return stats === "" ? m.label : `${m.label} (${stats})`;
  });
  return `Theme fit: ${parts.join(", ")}.`;
}

/** Live-region announcement when the user toggles or clears draft themes. */
export function themeAnnouncement(themes: readonly DraftThemeId[]): string {
  if (themes.length === 0) return "Draft themes cleared.";
  return `Draft themes: ${themes.map((id) => draftThemeById(id).label).join(", ")}.`;
}

/** "You drafted WR J. Smith, 84, with pick 71." */
export function draftedLine(e: Pick<DraftPickEntry, "position" | "name" | "overall" | "overallPick">): string {
  return `You drafted ${e.position} ${shortName(e.name)}, ${e.overall}, with pick ${count(e.overallPick)}.`;
}

/** "K, P, OL 2": positions still short, with how many when more than one. */
export function mustFillText(mustFill: readonly { readonly position: Position; readonly count: number }[]): string {
  return mustFill.map((m) => (m.count > 1 ? `${m.position} ${m.count}` : m.position)).join(", ");
}

/** The overall number of the user's last pick, 0 before his first. */
export function lastUserPick(view: Pick<DraftView, "picks" | "userTeam">): number {
  for (let i = view.picks.length - 1; i >= 0; i--) if ((view.picks[i] as DraftPickEntry).teamId === view.userTeam) return (view.picks[i] as DraftPickEntry).overallPick;
  return 0;
}

/** The targets other teams drafted after pick `since`, in pick order. */
export function targetsTaken(view: Pick<DraftView, "picks" | "userTeam" | "user">, since: number): DraftPickEntry[] {
  const t = new Set(view.user.targets);
  return view.picks.slice(since).filter((e) => e.teamId !== view.userTeam && t.has(e.playerId));
}

/**
 * The digest line, built only from the pick log since the user's last pick (`picks.slice(n)`):
 * "Since your last pick: 12 picks. Targets taken: WR D. Hale (Comets)." At the first pick, "The draft
 * is open. You pick 7th." (or how many went before). Every-pick-must-fill adds its sentence.
 */
export function digestLine(view: DraftView, nickname: (id: TeamId) => string): string {
  const since = lastUserPick(view);
  const gone = view.picks.length - since;
  const taken = targetsTaken(view, since);
  const named = taken.slice(0, 3).map((e) => `${e.position} ${shortName(e.name)} (${nickname(e.teamId)})`);
  const targets = taken.length === 0 ? "No targets taken." : `Targets taken: ${named.join(", ")}${taken.length > 3 ? ` and ${taken.length - 3} more` : ""}.`;
  let first: string;
  if (since > 0) first = `Since your last pick: ${gone} ${gone === 1 ? "pick" : "picks"}. ${targets}`;
  else if (view.picks.length === 0) first = view.done ? "The draft is complete." : `The draft is open. You pick ${ordinal(view.pickInRound ?? 1)}.`;
  else first = `The draft is open. ${view.picks.length} ${view.picks.length === 1 ? "pick was" : "picks were"} made before yours.${taken.length === 0 ? "" : ` ${targets}`}`;
  return view.user.everyPickMustFill ? `${first} Every pick left must fill a starting spot: ${mustFillText(view.user.mustFill)}.` : first;
}

/** The polite announcement on the user's turn: "Pick 71. You're on the clock. 12 picks since your last. Targets taken: D. Hale." */
export function turnAnnouncement(view: DraftView): string {
  if (view.done) return "";
  const since = lastUserPick(view);
  const taken = targetsTaken(view, since);
  const n = view.picks.length - since;
  return [`Pick ${count(view.overallPick)}. You're on the clock.`, since > 0 ? `${n} ${n === 1 ? "pick" : "picks"} since your last.` : "", taken.length > 0 ? `Targets taken: ${taken.map((e) => shortName(e.name)).join(", ")}.` : ""].filter((x) => x !== "").join(" ");
}

/** The ticker's entries, newest first: "70 Comets WR D. Hale 86". */
export function tickerEntries(picks: readonly DraftPickEntry[], max: number): DraftPickEntry[] {
  return picks.slice(Math.max(0, picks.length - max)).reverse();
}

// ---------------------------------------------------------------- the draft bug

export interface BugText {
  readonly round: string;
  readonly pick: string;
  readonly of: string;
  readonly team: TeamId | null;
  readonly you: boolean;
  readonly next: string;
  readonly nextSmall: string;
}

/**
 * The draft bug's segments (A6). Live: the view's round, pick and team on the clock, and the user's
 * next pick after this one ("NEXT: PICK 122, RD 4", "50 picks away"; "you pick again" back to back;
 * "Your last pick"). During the Picks in beat `at` is the pick being revealed: its round, number and
 * team, and the user's pick it leads to ("YOUR PICK: 122", "38 away").
 */
export function bugText(view: DraftView, at?: { readonly overallPick: number; readonly round: number; readonly teamId: TeamId } | null): BugText {
  const of = `of ${count(view.totalPicks)}`;
  if (at !== undefined && at !== null) {
    const mine = view.done ? null : view.userOnClock ? view.overallPick : view.userNextPick?.overallPick ?? null;
    const away = mine === null ? 0 : mine - at.overallPick;
    return { round: String(at.round), pick: count(at.overallPick), of, team: at.teamId, you: at.teamId === view.userTeam, next: mine === null ? "Your last pick" : `YOUR PICK: ${count(mine)}`, nextSmall: mine === null ? "" : away <= 0 ? "on the clock" : `${away} away` };
  }
  if (view.done) return { round: String(view.rounds), pick: count(view.totalPicks), of, team: null, you: false, next: "Draft complete", nextSmall: "" };
  const n = view.userNextPick;
  const next = n === null ? "Your last pick" : n.backToBack ? `NEXT: PICK ${count(n.overallPick)}, you pick again` : `NEXT: PICK ${count(n.overallPick)}, RD ${n.round}`;
  const nextSmall = n === null || n.backToBack ? "" : `${n.picksAway} ${n.picksAway === 1 ? "pick" : "picks"} away`;
  return { round: String(view.round), pick: count(view.overallPick), of, team: view.onClockTeam, you: view.userOnClock, next, nextSmall };
}

// ---------------------------------------------------------------- the Picks in beat

/**
 * Decision 4: each revealed pick shows for revealMs at 1x, shrunk so the whole beat never runs
 * longer than revealMaxMs, both divided by the speed step; Skip or reduced motion: no beat (0).
 */
export function revealStep(picks: number, speed: SpeedSetting, reduced: boolean, motion: { readonly revealMs: number; readonly revealMaxMs: number }): number {
  if (speed === "skip" || reduced || picks <= 0) return 0;
  const k = speedFactor(speed);
  return Math.min(motion.revealMs / k, motion.revealMaxMs / k / picks);
}

// ---------------------------------------------------------------- tracker, detail pane

export interface SlotCell {
  /** A filled slot's overall, or null for an open one. */
  readonly overall: number | null;
  /** The slot is one of the starting slots (index under min). */
  readonly starting: boolean;
}

/** A position's slot strip (A4): one cell per target slot in depth order, then the players past it ("+" cells). */
export function slotStrip(s: Pick<PositionSummary, "players" | "min" | "target">): { readonly cells: readonly SlotCell[]; readonly extra: readonly number[] } {
  const cells: SlotCell[] = [];
  for (let i = 0; i < s.target; i++) cells.push({ overall: s.players[i]?.overall ?? null, starting: i < s.min });
  return { cells, extra: s.players.slice(s.target).map((p) => p.overall) };
}

/** The tracker's starter/backup progress across the whole roster. */
export interface RosterProgress {
  readonly startersFilled: number;
  readonly startersTotal: number;
  readonly startersOpen: number;
  readonly backupsFilled: number;
  readonly backupsTotal: number;
  readonly backupsOpen: number;
  readonly extraCount: number;
  readonly phase: "starters" | "backups" | "complete";
}

/** Per-position starter vs backup counts and backup average. */
export interface PositionNeeds {
  readonly startersFilled: number;
  readonly startersTotal: number;
  readonly startersOpen: number;
  readonly backupsFilled: number;
  readonly backupsTotal: number;
  readonly backupsOpen: number;
  readonly backupAverage: number | null;
}

export type PlayerTier = "Superstar" | "Pro Bowler" | "Starter" | "Backup" | "Depth";

/** Pro-league player caliber tier derived from overall rating (display only). */
export function playerTier(overall: number): PlayerTier {
  if (overall >= 92) return "Superstar";
  if (overall >= 85) return "Pro Bowler";
  if (overall >= 76) return "Starter";
  if (overall >= 67) return "Backup";
  return "Depth";
}

/** Starter vs backup breakdown for one position. */
export function positionNeeds(s: Pick<PositionSummary, "players" | "count" | "min" | "target" | "neededToStart">): PositionNeeds {
  const startersTotal = s.min;
  const startersFilled = Math.min(s.count, s.min);
  const startersOpen = Math.max(0, s.neededToStart);
  const backupsTotal = Math.max(0, s.target - s.min);
  const backupsFilled = Math.max(0, Math.min(s.count - s.min, backupsTotal));
  const backupsOpen = Math.max(0, backupsTotal - backupsFilled);
  const bks = s.players.slice(s.min);
  const backupAverage = bks.length === 0 ? null : Math.round((bks.reduce((acc, p) => acc + p.overall, 0) / bks.length) * 10) / 10;
  return { startersFilled, startersTotal, startersOpen, backupsFilled, backupsTotal, backupsOpen, backupAverage };
}

/** Starter vs backup progress across all 11 positions on a team summary. */
export function rosterProgress(summary: TeamSummary): RosterProgress {
  let startersFilled = 0;
  let startersTotal = 0;
  let backupsFilled = 0;
  let backupsTotal = 0;
  let extraCount = 0;
  for (const p of DRAFT_POSITIONS) {
    const s = summary.positions[p];
    const n = positionNeeds(s);
    startersFilled += n.startersFilled;
    startersTotal += n.startersTotal;
    backupsFilled += n.backupsFilled;
    backupsTotal += n.backupsTotal;
    extraCount += Math.max(0, s.count - s.target);
  }
  const startersOpen = Math.max(0, startersTotal - startersFilled);
  const backupsOpen = Math.max(0, backupsTotal - backupsFilled);
  const phase: RosterProgress["phase"] = startersOpen > 0 ? "starters" : backupsOpen > 0 ? "backups" : "complete";
  return { startersFilled, startersTotal, startersOpen, backupsFilled, backupsTotal, backupsOpen, extraCount, phase };
}

/** How drafting this player affects your current roster at his position. */
export function rosterImpactLine(
  p: Pick<AvailablePlayer, "position" | "overall" | "depthRank">,
  pos: Pick<PositionSummary, "players" | "count" | "min" | "target" | "neededToStart" | "neededToTarget">,
): string {
  if (pos.neededToStart > 0) {
    if (pos.count === 0) return `Fills your #1 starting ${p.position} spot.`;
    return `Fills open starting ${p.position} spot (${ordinal(p.depthRank)} on depth chart).`;
  }
  if (p.depthRank <= pos.min) {
    const displaced = pos.players[pos.min - 1];
    if (displaced !== undefined && p.overall > displaced.overall) {
      return `Upgrades starter ${shortName(displaced.name)} (${displaced.overall} -> ${p.overall}, +${p.overall - displaced.overall} OVR).`;
    }
    return `Starts at ${p.position} (${ordinal(p.depthRank)} on depth chart).`;
  }
  if (pos.neededToTarget > 0) return `Fills backup ${p.position} spot (${ordinal(p.depthRank)} of ${pos.target}).`;
  return `Extra depth at ${p.position} (${ordinal(p.depthRank)}; target ${pos.target} met).`;
}

/** Banner note when all starting spots are filled and the team is drafting backups. */
export function backupPhaseNote(progress: Pick<RosterProgress, "startersTotal" | "startersOpen">, left: number): string | null {
  if (progress.startersOpen > 0 || left <= 0) return null;
  return `All ${progress.startersTotal} starters filled — drafting backups (${left} ${left === 1 ? "pick" : "picks"} left; Esc to auto-draft backups).`;
}

/** "Starters open: 22", or in words once five or fewer positions are short: "Starters open: OL 2, CB, K". */
export function startersOpenText(user: Pick<DraftView["user"], "requiredLeft" | "mustFill">): string {
  return user.mustFill.length > 0 && user.mustFill.length <= 5 ? `Starters open: ${mustFillText(user.mustFill)}` : `Starters open: ${user.requiredLeft}`;
}

/** The one-column needs line (responsive step 3): "Open: QB 2, RB 3, WR 6 ... Starters open: 22". */
export function needsLine(summary: TeamSummary, user: Pick<DraftView["user"], "requiredLeft" | "mustFill">): string {
  const open = DRAFT_POSITIONS.map((p) => summary.positions[p]).filter((s) => s.neededToTarget > 0).map((s) => `${s.position} ${s.neededToTarget}`);
  return `${open.length === 0 ? "Open: none" : `Open: ${open.join(", ")}`}. ${startersOpenText(user)}.`;
}

/** A tracker row's accessible name: "Wide receiver, 0 of 6, 4 starting spots open." */
export function trackerRowName(s: Pick<PositionSummary, "position" | "count" | "target" | "neededToStart">): string {
  return `${positionTitle(s.position)}, ${s.count} of ${s.target}, ${s.neededToStart} starting ${s.neededToStart === 1 ? "spot" : "spots"} open.`;
}

/**
 * "Lines up in 4 of 5 formations." (the team select spec's rule): for the k-th player at a position,
 * the formations (offense) or packages (defense) whose slots for it are k or more. Null for K and P:
 * the UI data carries no kick units.
 */
export function linesUpIn(position: Position, k: number, personnel: { readonly offense: Readonly<Record<string, Readonly<Partial<Record<string, number>>>>>; readonly packages: Readonly<Record<string, Readonly<Partial<Record<string, number>>>>> }): string | null {
  const offense = POSITION_GROUPS[0]?.includes(position) === true;
  const defense = POSITION_GROUPS[1]?.includes(position) === true;
  if (!offense && !defense) return null;
  const units = Object.values(offense ? personnel.offense : personnel.packages);
  const n = units.filter((u) => (u[position] ?? 0) >= k).length;
  return `Lines up in ${n} of ${units.length} ${offense ? "formations" : "packages"}.`;
}

/** A board row's accessible name: "Jalen Smith, wide receiver, overall 84, speed 91, strength 62, agility 88, awareness 79. Starter. Target." */
export function rowName(p: AvailablePlayer, target: boolean, fit: ThemeFitSummary | null = null): string {
  const r = BASE.map((k) => `${ratingLabel(k).toLowerCase()} ${(p.ratings as Readonly<Record<string, number>>)[k] ?? ""}`);
  const theme = fit === null ? "" : ` Fits ${fit.matches.map((m) => m.label).join(", ")}.`;
  return `${p.name}, ${positionName(p.position)}, overall ${p.overall}, ${r.join(", ")}. ${useText(p)}.${target ? " Target." : ""}${theme}`;
}

/** The sort and position announcement: "Wide receivers, sorted by speed, 212 available." */
export function boardAnnouncement(tab: string, sortBy: string, n: number): string {
  const what = tab === "All" ? ALL_TAB_NAME : tab === "Targets" ? "Targets" : cap(positionPlural(tab as Position));
  return `${what}, sorted by ${ratingLabel(sortBy).toLowerCase()}, ${count(n)} available.`;
}

/** What an empty board under a tab says. All with only kickers and punters left (`specialistsLeft`) points to their tabs. */
export function emptyBoardText(tab: string, specialistsLeft = false, touch = false): string {
  if (tab === "Targets") return touch ? "No targets yet. Tap a player, then Target, to mark him." : "No targets yet. Press T on a player to mark him.";
  if (tab === "All") return specialistsLeft ? "Only kickers and punters are left. They're on the K and P tabs." : "No players left.";
  return `No ${positionPlural(tab as Position)} left.`;
}

// ---------------------------------------------------------------- F5d compare, F6 recap, F9 roster

export const COMPARE_SORTS = ["team", "offense", "defense", "specialTeams", "name"] as const;
export type CompareSort = (typeof COMPARE_SORTS)[number];
export const COMPARE_SORT_LABEL: Readonly<Record<CompareSort, string>> = { team: "Team average", offense: "Offense", defense: "Defense", specialTeams: "Special teams", name: "Name" };

/** F5d's table order: the average descending (a missing one last), or the name; ties keep league order. */
export function compareOrder(summaries: readonly TeamSummary[], teams: readonly FranchiseTeam[], by: CompareSort): TeamSummary[] {
  const league = new Map(teams.map((t, i) => [t.id, i]));
  const name = new Map(teams.map((t) => [t.id, t.nickname]));
  const li = (s: TeamSummary): number => league.get(s.teamId) ?? 0;
  return [...summaries].sort((a, b) => {
    if (by === "name") return (name.get(a.teamId) ?? a.teamId).localeCompare(name.get(b.teamId) ?? b.teamId) || li(a) - li(b);
    const x = a.averages[by];
    const y = b.averages[by];
    if (x === y) return li(a) - li(b);
    if (x === null) return 1;
    if (y === null) return -1;
    return y - x || li(a) - li(b);
  });
}

/** Which of two averages is higher, for F5d's weight-600 and the screen reader's "higher" or "level". */
export function higher(a: number | null, b: number | null): "a" | "b" | "level" | null {
  if (a === null && b === null) return null;
  if (a === b) return "level";
  if (b === null) return "a";
  if (a === null) return "b";
  return a > b ? "a" : "b";
}

/**
 * The core's shared-rank rule (TeamSummary.ranks): 1 is best, teams level on the one-decimal value
 * share a rank and the next is skipped (1, 2, 2, 4); null stays null.
 */
export function sharedRanks(values: readonly (number | null)[]): (number | null)[] {
  const r = values.map((v) => (v === null ? null : Math.round(v * 10)));
  return r.map((v) => (v === null ? null : 1 + r.filter((x) => x !== null && x > v).length));
}

export interface RecapRow {
  readonly position: Position;
  readonly starters: readonly number[];
  readonly depth: readonly number[];
  readonly average: number | null;
  readonly rank: number | null;
}

/** F6's position table: starters (the first min), depth (the rest), the starters' average and its rank among every team at that position (app-side). */
export function recapRows(teamId: TeamId, summaries: readonly TeamSummary[]): RecapRow[] {
  const mine = summaries.find((s) => s.teamId === teamId);
  if (mine === undefined) return [];
  return DRAFT_POSITIONS.map((p) => {
    const s = mine.positions[p];
    const ranks = sharedRanks(summaries.map((t) => t.positions[p].startersAverage));
    const at = summaries.indexOf(mine);
    return { position: p, starters: s.players.slice(0, s.min).map((x) => x.overall), depth: s.players.slice(s.min).map((x) => x.overall), average: s.startersAverage, rank: ranks[at] ?? null };
  });
}

/** "Strongest: QB, 3rd of 32.   Thinnest: OL, 22nd of 32." Ties broken by the fixed position order. */
export function strongestThinnest(rows: readonly RecapRow[], teams: number): string {
  const ranked = rows.filter((r) => r.rank !== null);
  if (ranked.length === 0) return "";
  let best = ranked[0] as RecapRow;
  let worst = ranked[0] as RecapRow;
  for (const r of ranked) {
    if ((r.rank as number) < (best.rank as number)) best = r;
    if ((r.rank as number) > (worst.rank as number)) worst = r;
  }
  return `Strongest: ${best.position}, ${rankOf(best.rank, teams)}.   Thinnest: ${worst.position}, ${rankOf(worst.rank, teams)}.`;
}

/** F6: how many of the user's picks were auto-drafted (DraftView.picks with his team and by "auto"). */
export function autoDraftedCount(view: Pick<DraftView, "picks" | "userTeam">): number {
  return view.picks.filter((e) => e.teamId === view.userTeam && e.by === "auto").length;
}

/** F9's Depth column: "Starter" for the first min players at a position, then "2nd", "3rd" by depth place. */
export function depthLabel(index: number, min: number): string {
  return index < min ? "Starter" : ordinal(index + 1);
}

/** F9's Skills column: "Accuracy 91, Throw power 86", in the position's weight order. */
export function skillsText(p: Pick<PlayerView, "skills" | "position">, weights: Readonly<Record<string, Readonly<Record<string, number>>>>): string {
  const order = positionSkills(p.position, weights);
  const keys = [...order.filter((k) => k in p.skills), ...Object.keys(p.skills).filter((k) => !order.includes(k))];
  return keys.map((k) => `${ratingLabel(k)} ${p.skills[k]}`).join(", ");
}

/** The log (F5c3) by round, newest round first, each round in pick order; My picks keeps only the user's. */
export function draftLogRounds(picks: readonly DraftPickEntry[], userTeam: TeamId, mine: boolean): { readonly round: number; readonly picks: readonly DraftPickEntry[] }[] {
  const out = new Map<number, DraftPickEntry[]>();
  for (const e of picks) {
    if (mine && e.teamId !== userTeam) continue;
    const list = out.get(e.round) ?? [];
    list.push(e);
    out.set(e.round, list);
  }
  return [...out.entries()].sort((a, b) => b[0] - a[0]).map(([round, list]) => ({ round, picks: list }));
}

/** The F5c and F5c2 counts: the user's picks still to make. */
export function picksLeft(view: Pick<DraftView, "userPicksTotal" | "userPicksMade">): number {
  return view.userPicksTotal - view.userPicksMade;
}

/**
 * The room's fit steps (F5 Responsive), from the window and the text size: one column under the
 * one-column width or at 150% text and above; else the detail pane only while the board keeps its
 * least width (scaled by the text size). `ratingCols`: how many rating columns a position tab fits.
 */
export function draftLayout(width: number, height: number, textSize: number, d: { readonly frameMax: number; readonly gutter: number; readonly tracker: number; readonly detail: number; readonly gap: number; readonly boardMin: number; readonly oneColumnUnder: number; readonly boardFixed: number; readonly boardCol: number; readonly trackerFullHeight: number; readonly tickerHeight: number }): { readonly columns: 1 | 2 | 3; readonly board: number; readonly ratingCols: number; readonly compactTracker: boolean; readonly ticker: boolean } {
  const s = textSize / 100;
  const frame = Math.min(d.frameMax, width - d.gutter);
  const fit = (board: number): number => Math.max(3, Math.min(7, Math.floor((board - d.boardFixed * s) / (d.boardCol * s))));
  const tickerOn = height >= d.tickerHeight * s;
  if (frame < d.oneColumnUnder || textSize >= 150) return { columns: 1, board: frame, ratingCols: fit(frame), compactTracker: true, ticker: false };
  const three = frame - d.tracker - d.detail - 2 * d.gap;
  const compactTracker = height < d.trackerFullHeight * s;
  if (three >= d.boardMin * s) return { columns: 3, board: three, ratingCols: fit(three), compactTracker, ticker: tickerOn };
  const two = frame - d.tracker - d.gap;
  return { columns: 2, board: two, ratingCols: fit(two), compactTracker, ticker: tickerOn };
}
