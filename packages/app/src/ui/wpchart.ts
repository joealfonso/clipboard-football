// The post-game win probability chart (docs/specs/m3-win-probability-chart.md; DESIGN.md "Win
// probability chart"). It reads one WinProbabilitySeries (docs/specs/m3-win-probability.md, Data
// contract) and draws it; it never computes, fills in or changes a number. The words and numbers are
// pure functions here; the section is DOM built from them, with its selection changed in place (no
// rebuild, no motion) so a drag keeps its pointer.

import type { WinProbabilityReply, WinProbabilitySeries, WpPoint } from "@clipboard-football/shared";
import { h, markRoad } from "./dom";
import { sideGlyphSvg } from "./marks";
import { PHONE_GLYPH } from "./scrubbar";
import { clockText, periodText } from "./text";
import { darkTier } from "./tokens";

// ---------------------------------------------------------------- the game the chart belongs to

export interface WpSide {
  readonly nickname: string;
  /** The team's fill and lettering color in this game, from matchupInk: the same as that game's bug. */
  readonly fill: string;
  readonly ring: string;
  readonly you: boolean;
}

export interface WpGame {
  readonly away: WpSide;
  readonly home: WpSide;
  /** Regulation periods, for periodText ("OT", "OT2"). */
  readonly regulation: number;
  /** The final score as the screen shows it; a series that ends elsewhere is not this game's. */
  readonly score: { readonly home: number; readonly away: number };
  /** For the console warning when a series is refused. */
  readonly seed: number;
}

type Side = "home" | "away";
const otherSide = (s: Side): Side => (s === "home" ? "away" : "home");

// ---------------------------------------------------------------- checking a reply (States, Unavailable)

/**
 * Why a chart isn't shown, as its words need it: a save from before the feature ("notStored"), a game
 * whose series was never made (the model didn't load, or the record gave none: "notRecorded"), or
 * anything else, an unknown reason or a malformed series included ("other").
 */
export type WpWhy = "notStored" | "notRecorded" | "other";

export type WpCheck = { readonly ok: true; readonly series: WinProbabilitySeries } | { readonly ok: false; readonly why: WpWhy; readonly cause: string };

/** The worker's reasons that mean the game was played but its series was never made (shared WpUnavailableReason, plus names it may grow). */
const NOT_RECORDED: ReadonlySet<string> = new Set(["noModel", "noSeries", "buildSkipped", "notRecorded"]);

/** A worker reason as the chart words it; a reason it doesn't know reads as the generic line. */
export function wpWhy(reason: unknown): WpWhy {
  if (reason === "notStored") return "notStored";
  return typeof reason === "string" && NOT_RECORDED.has(reason) ? "notRecorded" : "other";
}

const terminal = (r: WinProbabilitySeries["result"]): number => (r === "home" ? 1000 : r === "away" ? 0 : 500);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => Number.isSafeInteger(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isScore = (v: unknown): v is WpPoint["score"] => isObj(v) && isInt(v["home"]) && isInt(v["away"]) && v["home"] >= 0 && v["away"] >= 0;

/**
 * What is wrong with point i against the contract (docs/specs/m3-win-probability.md, Data contract), or
 * null: every field the chart reads, with its type and range. `text` may be absent (the storage fallback).
 */
function pointFault(p: unknown, i: number, last: number): string | null {
  if (!isObj(p)) return "not an object";
  if (p["index"] !== i) return `index ${String(p["index"])} (an index gap)`;
  const start = i === 0;
  if (p["kind"] !== (start ? "start" : "play")) return `kind ${String(p["kind"])}`;
  if (!isNum(p["elapsed"]) || p["elapsed"] < 0) return `elapsed ${String(p["elapsed"])}`;
  if (!isInt(p["period"]) || p["period"] < 1) return `period ${String(p["period"])}`;
  if (!isNum(p["clock"]) || p["clock"] < 0) return `clock ${String(p["clock"])}`;
  const wp = p["wp"];
  if (!isInt(wp) || wp < 0 || wp > 1000) return `wp ${String(wp)} out of range`;
  if (i < last && (wp < 1 || wp > 999)) return `wp ${wp} before the last point`;
  if (start ? p["possession"] !== null : p["possession"] !== "home" && p["possession"] !== "away") return `possession ${String(p["possession"])}`;
  if (!isInt(p["down"]) || (start ? p["down"] !== 0 : p["down"] < 1 || p["down"] > 4)) return `down ${String(p["down"])}`;
  if (!isNum(p["distance"]) || p["distance"] < 0) return `distance ${String(p["distance"])}`;
  if (!isNum(p["spot"]) || p["spot"] < 0 || p["spot"] > 100) return `spot ${String(p["spot"])}`;
  if (typeof p["goalToGo"] !== "boolean") return `goalToGo ${String(p["goalToGo"])}`;
  if (!isScore(p["score"])) return "no score";
  if (p["text"] !== undefined && typeof p["text"] !== "string") return "text is not a string";
  return null;
}

/**
 * Whether a reply can be drawn, all or nothing: the series, or why not. Refused: a reply that says
 * unavailable, anything that isn't a series object, an unknown version or result, fewer than two
 * points, any point that breaks the contract (pointFault: a missing or mistyped field, an index gap,
 * a start point anywhere but first, a wp that is not an integer from 1 to 999 before the last point),
 * a last point that is not terminal for the result, or a series whose result or final score is not
 * this game's. Reads nothing it hasn't checked, so a malformed reply never throws.
 */
export function checkSeries(reply: unknown, game: Pick<WpGame, "score">): WpCheck {
  const no = (cause: string): WpCheck => ({ ok: false, why: "other", cause });
  if (!isObj(reply)) return no("the reply is not an object");
  if ("unavailable" in reply) return { ok: false, why: wpWhy(reply["unavailable"]), cause: `the worker said ${String(reply["unavailable"])}` };
  if (reply["version"] !== 1) return no(`version ${String(reply["version"])}`);
  const result = reply["result"];
  if (result !== "home" && result !== "away" && result !== "tie") return no(`result ${String(result)}`);
  const pts: unknown = reply["points"];
  if (!Array.isArray(pts) || pts.length < 2) return no("fewer than two points");
  const last = pts.length - 1;
  for (let i = 0; i <= last; i++) {
    const fault = pointFault(pts[i], i, last);
    if (fault !== null) return no(`point ${i}: ${fault}`);
  }
  const s = reply as unknown as WinProbabilitySeries;
  const end = s.points[last] as WpPoint;
  if (end.wp !== terminal(s.result)) return no(`the last point is not terminal (wp ${end.wp}, result ${s.result})`);
  const won: Side | "tie" = game.score.home > game.score.away ? "home" : game.score.home < game.score.away ? "away" : "tie";
  if (s.result !== won || end.score.home !== game.score.home || end.score.away !== game.score.away) return no(`it ends ${end.score.away}-${end.score.home} (${s.result}), the game ${game.score.away}-${game.score.home}`);
  return { ok: true, series: s };
}

// ---------------------------------------------------------------- numbers (decisions 4, 6, 9)

/** Decision 9: whole percents that add to 100, "<1%" and ">99%" at the clamps; only the last point shows 100, 0 or a tie's 50 by result. */
export function wpPercents(wp: number, last: boolean): { readonly home: string; readonly away: string } {
  if (last) {
    const home = Math.round(wp / 10);
    return { home: `${home}%`, away: `${100 - home}%` };
  }
  const p = wp / 10;
  if (p < 1) return { home: "<1%", away: ">99%" };
  if (p > 99) return { home: ">99%", away: "<1%" };
  const home = Math.floor(p + 0.5);
  return { home: `${home}%`, away: `${100 - home}%` };
}

/**
 * Which side's displayed percentage is higher, or null when they read the same ("50%" and "50%", as
 * at any wp from 495 to 504): the trailing side's readout is chalkSoft, both chalk when they match.
 * Read from the words shown, never from wp, so the dimming never disagrees with the numbers.
 */
export function pctLead(pc: { readonly home: string; readonly away: string }): Side | null {
  const n = (t: string): number => (t === "<1%" ? 0.5 : t === ">99%" ? 99.5 : Number(t.replace("%", "")));
  const h = n(pc.home);
  const a = n(pc.away);
  return h === a ? null : h > a ? "home" : "away";
}

/**
 * Whether point i may be a biggest swing. The last point jumps to 100, 0 or 50 because the game is
 * over, so it counts only when the score changed on it (a walk-off score); a clock-out play is never
 * the swing (lead's ruling 2026-12-20, from the playtest: 17 of 200 games opened on a kneel or a stop).
 */
function swingCandidate(points: readonly WpPoint[], i: number): boolean {
  if (i < 1) return false;
  if (i < points.length - 1) return true;
  const a = (points[i - 1] as WpPoint).score;
  const b = (points[i] as WpPoint).score;
  return a.home !== b.home || a.away !== b.away;
}

/** The swing into point i: |wp[i] - wp[i-1]|. */
const swingAt = (points: readonly WpPoint[], i: number): number => Math.abs((points[i] as WpPoint).wp - (points[i - 1] as WpPoint).wp);

/**
 * Decision 6: the play point with the largest |wp[i] - wp[i-1]|, i from 1, the later on a tie. The last
 * point is a candidate only when the score changed on it (swingCandidate); with no other play point
 * (a start and a last point only) it is the last point.
 */
export function biggestSwing(points: readonly WpPoint[]): number {
  let at = points.length - 1;
  let best = -1;
  for (let i = 1; i < points.length; i++) {
    if (!swingCandidate(points, i)) continue;
    const d = swingAt(points, i);
    if (d >= best) {
      best = d;
      at = i;
    }
  }
  return at;
}

/** Decision 4: point i sits at i / last of the plot's width. */
export function xFraction(i: number, last: number): number {
  return last <= 0 ? 0 : i / last;
}

/** The point nearest a pointer at `fraction` of the plot's width. */
export function nearestIndex(fraction: number, last: number): number {
  return Math.round(Math.max(0, Math.min(1, fraction)) * last);
}

/** Each period in the series and its first snap's index (period 1's span starts at the kickoff point). */
export function periodStarts(points: readonly WpPoint[]): { readonly period: number; readonly first: number }[] {
  const out: { period: number; first: number }[] = [];
  for (const p of points) if (p.kind === "play" && !out.some((o) => o.period === p.period)) out.push({ period: p.period, first: p.index });
  return out;
}

/**
 * Decision 11: the selected point after a key, or null for a key the chart doesn't take. Left and
 * Right step, Home and End go to the kickoff point and the last play, Page Up and Page Down to the
 * first snap of the previous and next period; Up and Down step only with the chart focused.
 */
export function wpKeyTarget(key: string, sel: number, points: readonly WpPoint[], focused: boolean): number | null {
  const last = points.length - 1;
  const clamp = (i: number): number => Math.max(0, Math.min(last, i));
  switch (key) {
    case "ArrowLeft":
      return clamp(sel - 1);
    case "ArrowRight":
      return clamp(sel + 1);
    case "ArrowDown":
      return focused ? clamp(sel - 1) : null;
    case "ArrowUp":
      return focused ? clamp(sel + 1) : null;
    case "Home":
      return 0;
    case "End":
      return last;
    case "PageUp":
    case "PageDown": {
      const starts = periodStarts(points);
      const period = (points[sel] as WpPoint).period;
      const at = starts.findIndex((s) => s.period === period);
      if (key === "PageUp") return at <= 0 ? (sel === 0 ? 0 : (starts[0]?.first ?? 0)) : (starts[at - 1] as { first: number }).first;
      return at < 0 ? (starts[0]?.first ?? last) : at + 1 < starts.length ? (starts[at + 1] as { first: number }).first : last;
    }
    default:
      return null;
  }
}

/**
 * Period labels: lefts (px) for labels of `widths` centered at `centers` in a row `total` wide, pushed
 * apart to at least `gap` px and kept inside the row; a label never hides.
 */
export function spreadLabels(centers: readonly number[], widths: readonly number[], total: number, gap = 4): number[] {
  const n = centers.length;
  const left = centers.map((c, i) => c - (widths[i] ?? 0) / 2);
  for (let i = 0; i < n; i++) left[i] = Math.max(left[i] as number, i === 0 ? 0 : (left[i - 1] as number) + (widths[i - 1] ?? 0) + gap);
  for (let i = n - 1; i >= 0; i--) left[i] = Math.min(left[i] as number, i === n - 1 ? total - (widths[i] ?? 0) : (left[i + 1] as number) - gap - (widths[i] ?? 0));
  return left.map((l) => Math.max(0, l));
}

/** Plot coordinates: a 1000 by 1000 box, home's 100% at the top (decision 5). */
export const WP_BOX = 1000;
const yOf = (wp: number): number => WP_BOX - wp;

/**
 * The line and the two areas between it and the 50 line, in plot coordinates. The areas meet only on
 * the 50 line: each crossing gets its own vertex, so neither area reaches past it.
 */
export function wpShapes(points: readonly WpPoint[]): { readonly line: string; readonly above: string; readonly below: string } {
  const last = points.length - 1;
  const mid = WP_BOX / 2;
  const pts: [number, number][] = [];
  points.forEach((p, i) => {
    const x = xFraction(i, last) * WP_BOX;
    const y = yOf(p.wp);
    const prev = pts.at(-1);
    if (prev !== undefined && (prev[1] - mid) * (y - mid) < 0) pts.push([prev[0] + ((x - prev[0]) * (mid - prev[1])) / (y - prev[1]), mid]);
    pts.push([x, y]);
  });
  const fmt = (n: number): string => String(Math.round(n * 100) / 100);
  const line = points.map((p, i) => `${fmt(xFraction(i, last) * WP_BOX)},${fmt(yOf(p.wp))}`).join(" ");
  const area = (f: (y: number) => number): string => {
    const first = pts[0] as [number, number];
    const end = pts.at(-1) as [number, number];
    return `M${fmt(first[0])} ${fmt(mid)} ${pts.map(([x, y]) => `L${fmt(x)} ${fmt(f(y))}`).join(" ")} L${fmt(end[0])} ${fmt(mid)} Z`;
  };
  return { line, above: area((y) => Math.min(y, mid)), below: area((y) => Math.max(y, mid)) };
}

// ---------------------------------------------------------------- words (Words, Accessibility)

const caps = (s: string): string => s.toUpperCase();
const DOWN = ["", "1ST", "2ND", "3RD", "4TH"];

export interface WpCardText {
  /** "Kickoff", or "Play 87 of 131", with ", biggest swing" and ", last play". */
  readonly label: string;
  /** "2ND 4:03". */
  readonly when: string;
  /** The team snapping the ball (its disc leads the situation), null at kickoff. */
  readonly offense: Side | null;
  /** "HERONS: 1ST & 10 AT LANTERNS 39", or "KICKOFF". */
  readonly situation: string;
  /** Away first: "LANTERNS 7", "HERONS 10". */
  readonly score: readonly [string, string];
  /** The play's line, null when the series has none for the point (and at kickoff). */
  readonly play: string | null;
  readonly chance: string;
}

const pctOf = (points: readonly WpPoint[], i: number): { readonly home: string; readonly away: string } => wpPercents((points[i] as WpPoint).wp, i === points.length - 1);

/** The card's lines for point i (Words): situation before the snap, score and chance after it. */
export function wpCard(series: WinProbabilitySeries, i: number, game: WpGame, swing: number): WpCardText {
  const pts = series.points;
  const last = pts.length - 1;
  const p = pts[i] as WpPoint;
  const name = (s: Side): string => game[s].nickname;
  const when = `${caps(periodText(p.period, game.regulation))} ${clockText(p.clock)}`;
  const score: [string, string] = [`${caps(name("away"))} ${p.score.away}`, `${caps(name("home"))} ${p.score.home}`];
  if (p.kind === "start") {
    const pc = pctOf(pts, i);
    return { label: "Kickoff", when, offense: null, situation: "KICKOFF", score, play: null, chance: `Chance to win at kickoff: ${name("home")} ${pc.home}, ${name("away")} ${pc.away}.` };
  }
  const off: Side = p.possession ?? "home";
  const spot = p.spot === 50 ? "AT 50" : p.spot < 50 ? `AT ${caps(name(off))} ${p.spot}` : `AT ${caps(name(otherSide(off)))} ${100 - p.spot}`;
  const situation = `${caps(name(off))}: ${DOWN[p.down] ?? `${p.down}TH`} & ${p.goalToGo ? "GOAL" : p.distance} ${spot}`;
  const label = `Play ${p.index} of ${(pts[last] as WpPoint).index}${i === swing ? ", biggest swing" : ""}${i === last ? ", last play" : ""}`;
  const prev = pts[i - 1] as WpPoint;
  const before = pctOf(pts, i - 1);
  const play = typeof p.text === "string" && p.text.trim() !== "" ? p.text : null;
  if (i === last) {
    const team: Side = series.result === "away" ? "away" : "home";
    const end = series.result === "tie" ? "Tie." : `${name(team)} win.`;
    return { label, when, offense: off, situation, score, play, chance: `Chance to win, ${name(team)}: ${before[team]} before this play. ${end}` };
  }
  const rose: Side = p.wp < prev.wp ? "away" : "home";
  return { label, when, offense: off, situation, score, play, chance: `Chance to win, ${name(rose)}: ${before[rose]} before this play, ${pctOf(pts, i)[rose]} after.` };
}

/** The slider's aria-valuetext: "Play 87 of 131. 2nd 4:03. Herons 62%, Lanterns 38%." or "Kickoff. Herons 54%, Lanterns 46%." */
export function wpValueText(series: WinProbabilitySeries, i: number, game: WpGame): string {
  const pts = series.points;
  const p = pts[i] as WpPoint;
  const pc = pctOf(pts, i);
  const odds = `${game.home.nickname} ${pc.home}, ${game.away.nickname} ${pc.away}.`;
  if (p.kind === "start") return `Kickoff. ${odds}`;
  return `Play ${p.index} of ${(pts.at(-1) as WpPoint).index}. ${periodText(p.period, game.regulation)} ${clockText(p.clock)}. ${odds}`;
}

/** How many times the line crosses from one side of 50 to the other (points at exactly 50 take no side). */
export function sideChanges(points: readonly WpPoint[]): number {
  let side = 0;
  let n = 0;
  for (const p of points) {
    const s = Math.sign(p.wp - 500);
    if (s === 0) continue;
    if (side !== 0 && s !== side) n++;
    side = s;
  }
  return n;
}

/** The hidden summary (Accessibility): the result, kickoff, side changes, the low point and up to three swings, largest first. */
export function wpSummary(series: WinProbabilitySeries, game: WpGame): string {
  const pts = series.points;
  const name = (s: Side): string => game[s].nickname;
  const when = (p: WpPoint): string => `${periodText(p.period, game.regulation)} ${clockText(p.clock)}`;
  const s = game.score;
  const result = series.result === "tie" ? `Tie, ${s.home} to ${s.away}.` : `${name(series.result)} win ${Math.max(s.home, s.away)} to ${Math.min(s.home, s.away)}.`;
  const team: Side = series.result === "away" ? "away" : "home";
  const n = sideChanges(pts);
  const inPlay = pts.slice(0, -1);
  const lowAt = inPlay.reduce((best, p, i) => ((team === "home" ? p.wp < (inPlay[best] as WpPoint).wp : p.wp > (inPlay[best] as WpPoint).wp) ? i : best), 0);
  const swings = pts
    .map((_, i) => ({ i, d: i === 0 ? -1 : swingAt(pts, i) }))
    .filter((x) => swingCandidate(pts, x.i))
    .sort((a, b) => b.d - a.d || b.i - a.i)
    .slice(0, 3)
    .map(({ i }) => {
      const p = pts[i] as WpPoint;
      const rose: Side = p.wp < (pts[i - 1] as WpPoint).wp ? "away" : "home";
      const text = typeof p.text === "string" && p.text.trim() !== "" ? `, ${p.text}` : "";
      return `${when(p)}, ${name(rose)} ${pctOf(pts, i - 1)[rose]} to ${pctOf(pts, i)[rose]}${text}`;
    });
  return [
    result,
    `At kickoff, ${name("home")} ${pctOf(pts, 0).home}.`,
    `The win chance changed sides ${n} ${n === 1 ? "time" : "times"}.`,
    `Lowest for the ${name(team)}: ${pctOf(pts, lowAt)[team]}, ${when(inPlay[lowAt] as WpPoint)}.`,
    `Biggest swings: ${swings.join("; ")}.`,
  ].join(" ");
}

export const WP_WORDS = {
  heading: "Win probability",
  help: "Each team's chance to win after every snap, from real NFL games in the same situation. It doesn't know either team's ratings.",
  loading: "Loading win probability...",
  notStored: "Win probability isn't available for this game. It was played before the game kept it.",
  notRecorded: "Win probability wasn't recorded for this game.",
  unavailable: "Win probability isn't available for this game.",
  keysTouch: "Drag along the chart, or use the arrows, to see any play.",
} as const;

// ---------------------------------------------------------------- the app's hold on the chart

/** What the app keeps between rebuilds: the replies in hand, the selection by game, the live chart. */
export interface WpHold {
  /** Quick play: the series the worker pushed for a game, by its seed. */
  quick: { readonly seed: number; readonly reply: WinProbabilityReply } | null;
  /** Franchise: the read in flight or answered, by request id. */
  read: { readonly gameId: string; readonly id: number; reply: WinProbabilityReply | null } | null;
  /** The selected point, kept by index through a rebuild of the same game's chart. */
  sel: { readonly key: string; index: number } | null;
  /** The chart in the page now, for the screen-wide keys. */
  live: WpChart | null;
  /** Games whose refused series was already logged. */
  readonly warned: Set<string>;
}

export function newWpHold(): WpHold {
  return { quick: null, read: null, sel: null, live: null, warned: new Set() };
}

/**
 * The section for one game: `key` names the game ("q:<seed>", "fr:<gameId>"), `reply` is what the
 * worker handed over (null while loading). A refused series logs its cause and the seed once.
 */
export function wpSectionFor(hold: WpHold, key: string, reply: WinProbabilityReply | null, game: WpGame): HTMLElement {
  hold.live = null;
  if (reply === null) return wpLoading(game);
  const c = checkSeries(reply, game);
  if (!c.ok) {
    if (!hold.warned.has(key)) {
      hold.warned.add(key);
      console.warn(`Win probability not shown for seed ${game.seed}: ${c.cause}`);
    }
    return wpUnavailable(c.why);
  }
  if (hold.sel?.key !== key) hold.sel = { key, index: biggestSwing(c.series.points) };
  const sel = hold.sel;
  const chart = wpChart(c.series, game, Math.min(sel.index, c.series.points.length - 1), (i) => (sel.index = i));
  hold.live = chart;
  return chart.el;
}

// ---------------------------------------------------------------- DOM

const SVG_NS = "http://www.w3.org/2000/svg";
/** An SVG element (an HTML element where the document has no createElementNS, as in the tests' fake DOM; clipboard.ts does the same). */
function svgEl(tag: string, attrs: Readonly<Record<string, string>>): Element {
  const el = typeof document.createElementNS === "function" ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

let sectionCount = 0;

function head(id: string, help: boolean): HTMLElement[] {
  return [h("h3", { id, class: "wp-heading" }, WP_WORDS.heading), help ? h("p", { class: "wp-help soft" }, WP_WORDS.help) : null].filter((e): e is HTMLElement => e !== null);
}

function plate(side: WpSide): HTMLElement {
  const el = h("span", { class: `wp-plate${darkTier(side.fill) ? " dark" : ""}` }, h("span", { class: "wp-nick" }, side.nickname));
  el.style.setProperty("--team-fill", side.fill);
  el.style.color = side.ring;
  markRoad(el, side.fill, side.ring);
  return el;
}

function teamRow(cls: string, side: WpSide): { readonly row: HTMLElement; readonly pct: HTMLElement } {
  const pct = h("span", { class: "wp-pct" }, "-");
  const row = h("div", { class: `wp-row ${cls}` }, plate(side), side.you ? h("span", { class: "you" }, "You") : null, pct);
  return { row, pct };
}

/** The gridlines (25, 50, 75 and both 100 lines) and the period dividers, drawn over the area. */
function grid(svg: Element, dividers: readonly number[]): void {
  for (const wp of [0, 250, 750, 1000]) svg.append(svgEl("line", { class: "wp-grid", x1: "0", x2: String(WP_BOX), y1: String(yOf(wp)), y2: String(yOf(wp)), "vector-effect": "non-scaling-stroke" }));
  for (const x of dividers) svg.append(svgEl("line", { class: "wp-grid wp-divider", x1: String(x), x2: String(x), y1: "0", y2: String(WP_BOX), "vector-effect": "non-scaling-stroke" }));
  svg.append(svgEl("line", { class: "wp-grid wp-mid", x1: "0", x2: String(WP_BOX), y1: String(WP_BOX / 2), y2: String(WP_BOX / 2), "vector-effect": "non-scaling-stroke" }));
}

function svgBox(): Element {
  return svgEl("svg", { class: "wp-svg", viewBox: `0 0 ${WP_BOX} ${WP_BOX}`, preserveAspectRatio: "none", "aria-hidden": "true", focusable: "false", overflow: "visible" });
}

function keyLine(): HTMLElement {
  return h(
    "p",
    { class: "wp-keys soft" },
    h("span", { class: "wp-keys-keys" }, h("kbd", {}, "Left Right"), " Step through plays, ", h("kbd", {}, "Home End"), " Kickoff, last play"),
    h("span", { class: "wp-keys-touch" }, WP_WORDS.keysTouch),
  );
}

/** Loading (States): heading, help, both rows at "-", the plot box with its gridlines and the note, the card and key line holding their space. */
export function wpLoading(game: WpGame): HTMLElement {
  const id = `wp-h-${++sectionCount}`;
  const svg = svgBox();
  grid(svg, []);
  const plot = h("div", { class: "wp-plot wp-plot-loading" }, h("div", { class: "wp-inner" }, svg), h("p", { class: "wp-loading soft" }, WP_WORDS.loading));
  return h(
    "section",
    { class: "wp-section wp-state-loading", "aria-labelledby": id, "aria-busy": "true" },
    ...head(id, true),
    teamRow("wp-home", game.home).row,
    h("div", { class: "wp-plot-wrap" }, plot, h("div", { class: "wp-ylabels", "aria-hidden": "true" }), h("div", { class: "wp-periods", "aria-hidden": "true" })),
    teamRow("wp-away", game.away).row,
    h("div", { class: "wp-card", "aria-hidden": "true" }),
    h("p", { class: "wp-keys soft", "aria-hidden": "true" }),
  );
}

/** Unavailable (States): the heading and one line, worded by why (WpWhy); no rows, plot, card or key line. */
export function wpUnavailable(why: WpWhy): HTMLElement {
  const id = `wp-h-${++sectionCount}`;
  return h("section", { class: "wp-section wp-state-unavailable", "aria-labelledby": id }, ...head(id, false), h("p", { class: "wp-unavailable note soft" }, why === "notStored" ? WP_WORDS.notStored : why === "notRecorded" ? WP_WORDS.notRecorded : WP_WORDS.unavailable));
}

export interface WpChart {
  readonly el: HTMLElement;
  /** The slider: one focusable element. */
  readonly plot: HTMLElement;
  readonly points: readonly WpPoint[];
  readonly sel: number;
  /** Moves the selection in place, in one frame. */
  select(i: number): void;
}

/** Ready (States): the chart with point `sel` selected; `onSelect` hears every change. */
export function wpChart(series: WinProbabilitySeries, game: WpGame, sel: number, onSelect: (i: number) => void): WpChart {
  const pts = series.points;
  const last = pts.length - 1;
  const swing = biggestSwing(pts);
  const id = `wp-h-${++sectionCount}`;
  const sumId = `${id}-sum`;
  const shapes = wpShapes(pts);
  const starts = periodStarts(pts);

  const svg = svgBox();
  svg.append(svgEl("path", { class: "wp-area wp-area-home", d: shapes.above }), svgEl("path", { class: "wp-area wp-area-away", d: shapes.below }));
  grid(
    svg,
    starts.filter((s) => s.period > 1).map((s) => xFraction(s.first, last) * WP_BOX),
  );
  svg.append(svgEl("polyline", { class: "wp-line", points: shapes.line, fill: "none", "vector-effect": "non-scaling-stroke" }));
  const guide = h("div", { class: "wp-guide", "aria-hidden": "true" });
  const bar = h("div", { class: "wp-bar", "aria-hidden": "true" });
  const plot = h(
    "div",
    { class: "wp-plot", tabindex: "0", role: "slider", "aria-label": "Win probability, play by play", "aria-valuemin": "0", "aria-valuemax": String(last), "aria-describedby": sumId },
    h("div", { class: "wp-inner" }, svg, bar),
    guide,
  );
  const ylabels = h("div", { class: "wp-ylabels", "aria-hidden": "true" }, h("span", { class: "wp-y wp-y-top" }, "100"), h("span", { class: "wp-y wp-y-mid" }, "50"), h("span", { class: "wp-y wp-y-bottom" }, "100"));
  const spans = starts.map((s, k) => {
    const from = k === 0 ? 0 : xFraction(s.first, last);
    const to = k + 1 < starts.length ? xFraction((starts[k + 1] as { first: number }).first, last) : 1;
    const el = h("span", { class: "wp-period" }, periodText(s.period, game.regulation));
    el.dataset["center"] = String((from + to) / 2);
    el.style.left = `${((from + to) / 2) * 100}%`;
    return el;
  });
  const periods = h("div", { class: "wp-periods", "aria-hidden": "true" }, ...spans);

  const home = teamRow("wp-home", game.home);
  const away = teamRow("wp-away", game.away);

  const step = (d: -1 | 1): HTMLElement => {
    const b = h("button", { class: "wp-step", type: "button" });
    b.innerHTML = d < 0 ? PHONE_GLYPH.stepBack : PHONE_GLYPH.stepForward;
    b.addEventListener("click", () => {
      if (b.getAttribute("aria-disabled") !== "true") chart.select(chart.sel + d);
    });
    return b;
  };
  const back = step(-1);
  const fwd = step(1);
  const label = h("span", { class: "wp-label" });
  const when = h("span", { class: "wp-when" });
  const glyph = h("span", { class: "wp-glyph", "aria-hidden": "true" });
  const situation = h("span", { class: "wp-situation" });
  const scoreAway = h("span", {});
  const scoreHome = h("span", {});
  const play = h("p", { class: "wp-play" });
  const chance = h("p", { class: "wp-chance note" });
  const card = h(
    "div",
    { class: "wp-card" },
    h("div", { class: "wp-label-row" }, back, label, fwd),
    h("p", { class: "wp-fact" }, when, h("span", { class: "visually-hidden" }, ", "), h("span", { class: "wp-who" }, glyph, situation)),
    h("p", { class: "wp-score" }, scoreAway, h("span", { class: "visually-hidden" }, ", "), scoreHome),
    play,
    chance,
  );

  const el = h(
    "section",
    { class: "wp-section wp-state-ready", "aria-labelledby": id },
    ...head(id, true),
    home.row,
    h("div", { class: "wp-plot-wrap" }, plot, ylabels, periods),
    away.row,
    card,
    keyLine(),
    h("p", { class: "visually-hidden", id: sumId }, wpSummary(series, game)),
  );

  const show = (i: number): void => {
    const p = pts[i] as WpPoint;
    const x = `${xFraction(i, last) * 100}%`;
    guide.style.left = x;
    bar.style.left = x;
    bar.style.top = `${(yOf(p.wp) / WP_BOX) * 100}%`;
    const pc = pctOf(pts, i);
    home.pct.textContent = pc.home;
    away.pct.textContent = pc.away;
    const lead = pctLead(pc);
    home.pct.classList.toggle("trail", lead === "away");
    away.pct.classList.toggle("trail", lead === "home");
    plot.setAttribute("aria-valuenow", String(i));
    plot.setAttribute("aria-valuetext", wpValueText(series, i, game));
    const c = wpCard(series, i, game, swing);
    label.textContent = c.label;
    when.textContent = c.when;
    const ink = c.offense === null ? null : game[c.offense];
    glyph.innerHTML = ink === null ? "" : sideGlyphSvg("O", ink.fill, ink.ring, 14);
    glyph.hidden = ink === null;
    situation.textContent = c.situation;
    scoreAway.textContent = c.score[0];
    scoreHome.textContent = c.score[1];
    play.textContent = c.play ?? "";
    play.hidden = c.play === null;
    chance.textContent = c.chance;
    const ends = (b: HTMLElement, off: boolean, name: string, why: string): void => {
      b.setAttribute("aria-disabled", off ? "true" : "false");
      b.setAttribute("aria-label", off ? `${name}, off: ${why}` : name);
      b.classList.toggle("off", off);
    };
    ends(back, i === 0, "Previous play", "first play");
    ends(fwd, i === last, "Next play", "last play");
  };

  // Pointer (decision 11): a press or drag along the plot selects the nearest point at once; hover does nothing.
  let drag: number | null = null;
  const at = (e: PointerEvent): void => {
    const r = plot.getBoundingClientRect();
    if (r.width > 0) chart.select(nearestIndex((e.clientX - r.left) / r.width, last));
  };
  plot.addEventListener("pointerdown", (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    drag = e.pointerId;
    plot.setPointerCapture?.(e.pointerId);
    at(e);
  });
  plot.addEventListener("pointermove", (e: PointerEvent) => {
    if (drag === e.pointerId) at(e);
  });
  const end = (e: PointerEvent): void => {
    if (drag === e.pointerId) drag = null;
  };
  plot.addEventListener("pointerup", end);
  plot.addEventListener("pointercancel", end);
  plot.addEventListener("lostpointercapture", end);

  let cur = Math.max(0, Math.min(last, sel));
  const chart: WpChart = {
    el,
    plot,
    points: pts,
    get sel() {
      return cur;
    },
    select(i: number) {
      const next = Math.max(0, Math.min(last, i));
      if (next === cur) return;
      cur = next;
      show(cur);
      onSelect(cur);
    },
  };
  show(cur);
  return chart;
}

/**
 * Measured fit, after the section is in the page: the period labels pushed apart (never hidden), and
 * on a phone each plate's nickname shrunk to fit its row, never under display 16 and never cut.
 */
export function fitWpChart(root: ParentNode): void {
  for (const row of Array.from(root.querySelectorAll<HTMLElement>(".wp-periods"))) {
    const labels = Array.from(row.querySelectorAll<HTMLElement>(".wp-period"));
    const total = row.getBoundingClientRect?.().width ?? 0;
    if (labels.length === 0 || !(total > 0)) continue;
    const widths = labels.map((l) => l.getBoundingClientRect().width);
    const lefts = spreadLabels(
      labels.map((l) => Number(l.dataset["center"] ?? 0) * total),
      widths,
      total,
    );
    labels.forEach((l, i) => {
      l.style.left = `${lefts[i] ?? 0}px`;
      l.classList.add("placed");
    });
  }
  for (const nick of Array.from(root.querySelectorAll<HTMLElement>(".wp-nick"))) {
    const row = nick.parentElement?.parentElement;
    if (row == null || typeof row.clientWidth !== "number" || row.clientWidth === 0) continue;
    nick.style.removeProperty("font-size");
    let px = parseFloat(getComputedStyle(nick).fontSize);
    const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--text-scale")) || 1;
    const floor = 16 * Math.min(1.25, scale);
    while (row.scrollWidth > row.clientWidth && px > floor) {
      px = Math.max(floor, px - 1);
      nick.style.fontSize = `${px}px`;
    }
  }
}
