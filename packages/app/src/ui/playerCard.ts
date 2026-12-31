// The player card (card.panel, docs/specs/m2-player-cards.md): one model and one builder for the
// in-game mark card and both roster cards. Pure but for `playerCard` and `fitPlayerCards`, which make
// and measure DOM. Every number is the worker's; nothing here works one out.

import type { PlayerLine, SeasonLine } from "@clipboard-football/shared";
import { tableOver } from "./denseTable";
import { h, markRoad } from "./dom";
import type { PlayerGrid } from "./playerGrids";
import { PLAYER_GRIDS } from "./playerGrids";
import { buildOf, figurePx, figureScale, resolvePalette, spritePixels, type FigureInk } from "./sprites";
import { NOT_KEPT, startsText, type StatsState } from "./stats";
import { darkTier } from "./tokens";

// ---------------------------------------------------------------- the stats

/** The stat groups a game's line and a season's line share. */
export type StatLine = Partial<Pick<PlayerLine, "passing" | "rushing" | "receiving" | "defense" | "kicking" | "punting">>;
type Group = keyof StatLine;
const GROUPS: readonly Group[] = ["passing", "rushing", "receiving", "defense", "kicking", "punting"];

/** A column: its heading, the words a screen reader says for it, and the line's field. */
export interface StatColumn {
  readonly head: string;
  readonly name: string;
  readonly field: string;
}
const col = (head: string, name: string, field: string): StatColumn => ({ head, name, field });
const COLUMNS: Readonly<Record<Group, readonly StatColumn[]>> = {
  passing: [col("CMP", "Completions", "completions"), col("ATT", "Attempts", "attempts"), col("YDS", "Yards", "yards"), col("TD", "Touchdowns", "touchdowns"), col("INT", "Interceptions", "interceptions"), col("SCK", "Times sacked", "sacked")],
  rushing: [col("CAR", "Carries", "attempts"), col("YDS", "Yards", "yards"), col("TD", "Touchdowns", "touchdowns"), col("LNG", "Longest run", "long")],
  receiving: [col("TGT", "Targets", "targets"), col("REC", "Catches", "catches"), col("YDS", "Yards", "yards"), col("TD", "Touchdowns", "touchdowns"), col("LNG", "Longest catch", "long")],
  defense: [col("TKL", "Tackles", "tackles"), col("SCK", "Sacks", "sacks"), col("INT", "Interceptions", "interceptions"), col("FF", "Forced fumbles", "forcedFumbles"), col("FR", "Fumble recoveries", "recoveries")],
  kicking: [col("FGM", "Field goals made", "fieldGoalsMade"), col("FGA", "Field goal attempts", "fieldGoalAttempts"), col("LNG", "Longest field goal", "long"), col("XPM", "Extra points made", "extraPointsMade"), col("XPA", "Extra point attempts", "extraPointAttempts")],
  punting: [col("NO", "Punts", "punts"), col("YDS", "Yards", "yards"), col("AVG", "Average yards", "average")],
};
const POSITION_GROUP: Readonly<Record<string, Group>> = { QB: "passing", RB: "rushing", WR: "receiving", TE: "receiving", DL: "defense", LB: "defense", CB: "defense", S: "defense", K: "kicking", P: "punting" };

/** The table's columns for a position; none for an offensive lineman. */
export function statColumns(position: string): readonly StatColumn[] {
  const g = POSITION_GROUP[position];
  return g === undefined ? [] : COLUMNS[g];
}

/** What `long` is the longest of: with none of them there is no longest. */
const LONG_OF: Partial<Readonly<Record<Group, string>>> = { rushing: "attempts", receiving: "catches", kicking: "fieldGoalsMade" };
/** 4,643. `+ 0`: never "-0". */
const num = (n: number): string => (n + 0).toLocaleString("en-US");

/** A line's cells under `statColumns`: "-" for every one when he has nothing in his position's group. */
export function statCells(position: string, line: StatLine): string[] {
  const g = POSITION_GROUP[position];
  if (g === undefined) return [];
  const stats = line[g] as Readonly<Record<string, number | undefined>> | undefined;
  return COLUMNS[g].map(({ field }) => {
    const v = stats?.[field];
    if (stats === undefined || v === undefined || (field === "long" && stats[LONG_OF[g] ?? ""] === 0)) return "-";
    return field === "average" ? v.toFixed(1) : num(v);
  });
}

const some = (n: number, one: string, many = `${one}s`): string => `${num(n)} ${n === 1 ? one : many}`;
const nonzero = (n: number, one: string, many?: string): string[] => (n === 0 ? [] : [some(n, one, many)]);
const WORDS: { readonly [G in Group]: (l: NonNullable<StatLine[G]>) => string[] } = {
  passing: (l) => [`${num(l.completions)} of ${some(l.attempts, "pass", "passes")}`, some(l.yards, "yard"), ...nonzero(l.touchdowns, "TD"), ...nonzero(l.interceptions, "interception"), ...(l.sacked === 0 ? [] : [`sacked ${some(l.sacked, "time")}`])],
  rushing: (l) => [some(l.attempts, "carry", "carries"), some(l.yards, "yard"), ...nonzero(l.touchdowns, "TD")],
  receiving: (l) => (l.catches === 0 ? [some(l.targets, "target"), "0 catches"] : [some(l.catches, "catch", "catches"), some(l.yards, "yard"), ...nonzero(l.touchdowns, "TD")]),
  defense: (l) => [...nonzero(l.tackles, "tackle"), ...nonzero(l.sacks, "sack"), ...nonzero(l.interceptions, "interception"), ...nonzero(l.forcedFumbles, "forced fumble"), ...nonzero(l.recoveries, "fumble recovery", "fumble recoveries")],
  kicking: (l) => [...(l.fieldGoalAttempts === 0 ? [] : [`${num(l.fieldGoalsMade)} of ${some(l.fieldGoalAttempts, "field goal")}`]), ...(l.extraPointAttempts === 0 ? [] : [`${num(l.extraPointsMade)} of ${some(l.extraPointAttempts, "extra point")}`])],
  punting: (l) => [some(l.punts, "punt"), some(l.yards, "yard")],
};

/** What he did outside his position's columns, in words ("3 carries, 14 yards, 1 TD"); "" with nothing. */
export function otherStats(position: string, line: StatLine): string {
  const say = <G extends Group>(g: G): string[] => {
    const l = line[g];
    return l === undefined || g === POSITION_GROUP[position] ? [] : WORDS[g](l as NonNullable<StatLine[G]>);
  };
  return GROUPS.flatMap(say).join(", ");
}

/** Why a row has no numbers: no stat, the reply is on its way, a play is running, the request failed. `working`: Roster's word for a reply on its way. */
export type NoLine = "none" | "loading" | "working" | "after" | "failed";
const NO_LINE: Readonly<Record<NoLine, string>> = { none: "No stats yet", loading: "Loading...", working: "Working...", after: "Shown after the play", failed: "Couldn't load season stats." };

/** A line with a stat in it, else "none": a start alone is no stat. */
export function lineOrNone<T extends StatLine>(line: T | undefined): T | "none" {
  return line === undefined || GROUPS.every((g) => line[g] === undefined) ? "none" : line;
}

/** This season's part of the card. `kept` false: nothing to put in a row, only the caption. */
export interface SeasonPart {
  readonly line: StatLine | NoLine;
  /** The first week counted, when that isn't the season's first: the row is "Since week 6", not "This season". */
  readonly from?: number;
  readonly kept: boolean;
  readonly caption: string;
}

const late = (from: number | null): { readonly from?: number } => (from === null ? {} : { from });

/** What the season row needs from a teamStats reply. */
export interface SeasonReply {
  readonly from: number | null;
  readonly kept: boolean;
  readonly players: Readonly<Record<string, SeasonLine>>;
}

/**
 * The season's row and caption for one man. `before`: his team's regular-season game is being played,
 * so the numbers stop before it. `reply` null: on its way, or held back
 * because it already counts the play that is running.
 */
export function seasonPart(id: string, reply: SeasonReply | "failed" | null, before: boolean): SeasonPart {
  if (reply === "failed") return { line: "failed", kept: true, caption: "" };
  if (reply === null) return { line: "loading", kept: true, caption: `Regular season${before ? " before this game" : ""}.` };
  if (!reply.kept) return { line: "none", kept: false, caption: NOT_KEPT };
  const line = reply.players[id];
  const starts = line?.starts ?? 0;
  const span = reply.from === null ? (before ? " before this game" : "") : ` since week ${reply.from}${before ? ", before this game" : ""}`;
  return { line: lineOrNone(line), ...late(reply.from), kept: true, caption: `Regular season${span}.${starts === 0 ? "" : ` ${some(starts, "start")}.`}` };
}

/** The season's part of a franchise roster's card, in the words Roster's season stats use for each state. */
export function rosterSeason(s: StatsState, line: SeasonLine | undefined): SeasonPart {
  if (s.shown) return { line: lineOrNone(line), ...late(s.from), kept: true, caption: `${s.covers}.${(line?.starts ?? 0) === 0 ? "" : ` ${startsText(line)}.`}` };
  return s.loading ? { line: "working", kept: true, caption: "" } : { line: "none", kept: false, caption: s.words };
}

// ---------------------------------------------------------------- the portrait

/** The portrait's box, CSS px, and its grid's side in source pixels. */
export const PORTRAIT = { box: 60, size: 10 } as const;

/** Head and shoulders of his front view: rows 0 to 9, the 10 middle columns. */
export function portraitGrid(position: string): PlayerGrid {
  const grid = PLAYER_GRIDS[buildOf(position)].S.set;
  const left = ((grid[0] ?? "").length - PORTRAIT.size) / 2;
  return grid.slice(0, PORTRAIT.size).map((row) => row.slice(left, left + PORTRAIT.size));
}

/** The portrait's canvas at `bs` device pixels per CSS px: each source pixel a whole square of them. */
export function portraitCanvas(position: string, ink: FigureInk, bs: number): HTMLCanvasElement {
  const el = h("canvas", { class: "pc-face" }) as HTMLCanvasElement;
  // figureScale allows 2 px over its mark (D4); the box here is exact.
  const k = figureScale(PORTRAIT.box - 2, bs, PORTRAIT.size);
  const px = spritePixels(portraitGrid(position), resolvePalette(ink), k);
  el.width = px.width;
  el.height = px.height;
  const css = figurePx(k, bs, PORTRAIT.size);
  el.style.width = `${css}px`;
  el.style.height = `${css}px`;
  const g = el.getContext("2d");
  if (g !== null) {
    const img = g.createImageData(px.width, px.height);
    img.data.set(px.data);
    g.putImageData(img, 0, 0);
  }
  return el;
}

// ---------------------------------------------------------------- the card

export interface CardRating {
  readonly label: string;
  readonly value: number;
  /** "11th"; absent while ranks load, and always in a franchise. */
  readonly rank?: string;
}

export interface PlayerCardModel {
  readonly name: string;
  readonly position: string;
  /** Null until numbers are assigned. */
  readonly number: number | null;
  /** Null until the weights load. */
  readonly overall: number | null;
  /** Null: no team known, so a plain header and no portrait. `block` is the header's and band's ink, `figure` the portrait's. */
  readonly team: { readonly nickname: string; readonly block: { readonly fill: string; readonly ring: string }; readonly figure: FigureInk } | null;
  /** Injury and snaps lines, under the header. */
  readonly facts: readonly string[];
  /** Absent: no such row (a franchise roster has no game, quick play no season). */
  readonly game?: StatLine | NoLine;
  readonly season?: SeasonPart;
  /** The last play's line, in a game's mark card only. */
  readonly lastPlay?: string;
  readonly ratingsHead: string;
  readonly ratings: readonly CardRating[];
  /** A line under the ratings (stamina's). */
  readonly help?: string;
}

/** Paints an element as a team block: the fill and its outline color, and the class its tier's ring comes from. */
function teamBlock(el: HTMLElement, ink: { readonly fill: string; readonly ring: string }): HTMLElement {
  el.style.setProperty("--team-fill", ink.fill);
  el.style.color = ink.ring;
  if (darkTier(ink.fill)) el.classList.add("dark");
  markRoad(el, ink.fill, ink.ring);
  return el;
}

function header(m: PlayerCardModel, bs: number): HTMLElement {
  const who = `${m.number === null ? "" : `#${m.number} `}${m.position}${m.team === null ? "" : ` ${m.team.nickname}`}${m.overall === null ? "" : `, ${m.overall} overall`}`;
  const words = h("div", { class: "pc-who" }, h("span", { class: "name" }, m.name), h("span", { class: "pc-meta" }, who));
  if (m.team === null) return h("div", { class: "card-head" }, words);
  return teamBlock(h("div", { class: "card-head team-band" }, h("div", { class: "pc-tile", "aria-hidden": "true" }, portraitCanvas(m.position, m.team.figure, bs)), words), m.team.block);
}

/** The table, what is outside its columns in words, and the season's caption. */
function stats(m: PlayerCardModel): (HTMLElement | null)[] {
  const cols = statColumns(m.position);
  const season = m.season;
  const rows = [...(m.game === undefined ? [] : [{ label: "game", line: m.game, from: undefined }]), ...(season === undefined || !season.kept ? [] : [{ label: "season", line: season.line, from: season.from }])];
  // The band marks the row that applies now, so with one row there is nothing to tell apart.
  const band = rows.length === 2 && m.team !== null ? m.team.block : null;
  // Roles by hand: the narrow form's display values would drop the table's own (PC16).
  const tr = ({ label, line, from }: (typeof rows)[number]): HTMLElement => {
    const el = h(
      "tr",
      { role: "row", class: band !== null && label === "game" ? "band" : undefined },
      h("th", { class: "pc-row", scope: "row", role: "rowheader" }, ...(from === undefined ? [h("span", { class: "pc-this" }, "This "), h("span", { class: "pc-span" }, label)] : ["Since ", h("span", { class: "pc-week" }, `week ${from}`)])),
      ...(typeof line === "string" ? [h("td", { role: "cell", class: "pc-none", colspan: String(cols.length) }, NO_LINE[line])] : statCells(m.position, line).map((c, i) => h("td", { role: "cell", "data-h": cols[i]?.head }, c))),
    );
    return band !== null && label === "game" ? teamBlock(el, band) : el;
  };
  const table =
    cols.length === 0 || rows.length === 0
      ? null
      : h(
          "div",
          { class: "pc-stats" },
          h(
            "table",
            { class: "pc-table", role: "table" },
            h("caption", { class: "sr-only" }, "Stats"),
            h("thead", { role: "rowgroup" }, h("tr", { role: "row" }, h("td", { role: "cell" }), ...cols.map((c) => h("th", { scope: "col", role: "columnheader", "aria-label": c.name }, c.head)))),
            h("tbody", { role: "rowgroup" }, ...rows.map(tr)),
          ),
        );
  const also = rows.map(({ label, line, from }) => {
    const words = typeof line === "string" ? "" : otherStats(m.position, line);
    return words === "" ? null : h("p", { class: "pc-also" }, `Also ${from === undefined ? `this ${label}` : `since week ${from}`}: ${words}.`);
  });
  return [
    table,
    cols.length === 0 && rows.length > 0 ? h("p", { class: "pc-also" }, "Blocking stats aren't kept.") : null,
    ...also,
    // A lineman has no season row to say it in.
    cols.length === 0 && (season?.line === "failed" || season?.line === "working") ? h("p", { class: "pc-also" }, NO_LINE[season.line]) : null,
    season === undefined || season.caption === "" ? null : h("p", { class: "pc-note" }, season.caption),
  ];
}

/** The card's content, for the mark card's dialog and the roster cards' block alike. `bs`: device pixels per CSS px. */
export function playerCard(m: PlayerCardModel, bs: number): HTMLElement[] {
  return [
    header(m, bs),
    ...m.facts.map((f) => h("p", { class: "card-fact pc-also" }, f)),
    ...stats(m),
    m.lastPlay === undefined ? null : h("p", { class: "pc-last" }, h("span", { class: "pc-label" }, "Last play"), " ", m.lastPlay),
    h("h3", {}, m.ratingsHead),
    h("dl", { class: "ratings" }, ...m.ratings.map((r) => h("div", {}, h("dt", {}, r.label), h("dd", { class: "val" }, String(r.value)), r.rank === undefined ? null : h("dd", { class: "rank" }, r.rank)))),
    m.help === undefined ? null : h("p", { class: "pc-note" }, m.help),
  ].filter((x): x is HTMLElement => x !== null);
}

/** The stat table's fit steps, measured on the live DOM: full, "Game" and "Season" for labels, then pairs that wrap (always at `large` text). */
export function fitPlayerCards(root: HTMLElement, large: boolean): void {
  for (const box of root.querySelectorAll<HTMLElement>(".pc-stats")) {
    const table = box.querySelector<HTMLElement>("table");
    if (table === null) continue;
    box.classList.remove("short", "pairs");
    if (large) box.classList.add("pairs");
    else if (tableOver(table)) {
      box.classList.add("short");
      if (tableOver(table)) {
        box.classList.remove("short");
        box.classList.add("pairs");
      }
    }
  }
}
