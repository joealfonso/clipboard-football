// The main menu's clipboard (docs/specs/m2-clipboard-menu.md, revisions 2 and 2.1; DESIGN.md Main menu): the
// board's size for the window (upright or turned), the turned sheet's two columns, the play's size on
// the sheet; the clip and the cursor arrow as inline SVG; and the marker colors the play is drawn in.
//
// CLIPBOARD, boardBox, sheetColumns, diagramFit, diagramBox and clipInk are pure. clipSvg and
// cursorArrowSvg build DOM (inline SVG, filled from tokens by CSS classes, never by a color attribute).
// The room inside the board is measured by the app (fitClipboard's ladder), not computed here.

import type { SavePeek } from "../engine/protocol";
import type { FieldInk } from "./field";
import { COLOR, matchupSlots, slotOf, TEAM_MARKER } from "./tokens";

/**
 * The clipboard's designed values, CSS px (spec revision 2, Fit rule; revision 2.1, Constants). The
 * chrome is fixed px, never scaled by the text size; the rows column and gap are at 100%. `band` is the
 * clip band (the board's padding on the clip's side: top upright, left turned); `side` the board's
 * padding on the other sides upright (and on every other side turned); `bottom` upright only.
 * `clipBox.sheetAt` is where the paper's edge falls in the clip's 240 by 84 box, `hingeY` the snap's
 * pivot. `regularFromHeight` is mirrored by the styles.css media query that picks the regular chrome;
 * a desktop window under `turnBelowHeight` may turn. `playGap` is the room over the play and over the
 * rows column (one column), `noPlayGap` the rows column under the brand on a desktop upright sheet
 * with no play; `wordmarkFit` the fitted one-line wordmark's px range.
 */
export const CLIPBOARD = {
  aspect: 0.72,
  boardMaxHeight: 1000,
  turnedMaxAspect: 2,
  regularFromHeight: 900,
  turnBelowHeight: 760,
  chrome: {
    regular: { stage: 24, band: 72, side: 20, bottom: 20, radius: 20, sheet: { top: 24, side: 28, bottom: 20 }, clipScale: 1 },
    compact: { stage: 12, band: 56, side: 16, bottom: 12, radius: 20, sheet: { top: 16, side: 24, bottom: 12 }, clipScale: 0.8 },
    phone: { stage: 8, band: 56, side: 12, bottom: 14, radius: 16, sheet: { top: 16, side: 12, bottom: 14 }, clipScale: 0.7 },
    phoneTurned: { stage: 6, band: 48, side: 8, bottom: 8, radius: 16, sheet: { top: 8, side: 14, bottom: 8 }, clipScale: 0.6 },
  },
  clipBox: { width: 240, height: 84, sheetAt: 64, hingeY: 48 },
  under: { x: 3, y: 4 },
  rowsCol: 400,
  gap: 40,
  shortGap: 16,
  brandMin: 200,
  oneColumnInner: 640,
  rowGutter: 34,
  playGap: 16,
  noPlayGap: 24,
  wordmarkFit: { max: 44, min: 28 },
  diagram: { widthYards: 55.3, yards: 40, minYards: 24, minS: 5.25, losShare: 0.3, los: 35, gap: 24, keyGap: 8 },
} as const;

/** Where the menu runs: a desktop window, an upright phone (stacked) or a sideways one (short). */
export type ClipDevice = "desktop" | "upright" | "sideways";
/** The board upright (portrait, the clip at the top) or turned a quarter (landscape, the clip on the left). */
export type ClipForm = "upright" | "turned";
export type ClipChromeKey = keyof typeof CLIPBOARD.chrome;
export interface Box {
  readonly w: number;
  readonly h: number;
}
export interface BoardBox {
  readonly form: ClipForm;
  readonly chrome: ClipChromeKey;
  /** The board's size; its height is a minimum (content that can't fit makes it taller). */
  readonly board: Box;
  /** The paper inside the board's padding. */
  readonly sheet: Box;
  /** The paper's content box, inside its padding. */
  readonly inner: Box;
}

/**
 * The board's size for the window (spec Fit rule, `boardBox`; DESIGN.md The clipboard, Size). An
 * upright phone is always upright and a sideways one always turned; desktop takes `form`. Desktop
 * upright: as tall as the window less the stage margins, at most 1000, 0.72 wide for its height,
 * clamped to the window's width. Upright phone: the window less the margins and insets. Turned: the
 * window's height less the margins; width at most twice that. On a phone the board may reach into
 * the bottom inset (revision 2.1): only the part of the inset the stage margin and the board's and
 * the sheet's bottom padding don't already cover is kept clear, so the sheet's content clears it.
 */
export function boardBox(o: { readonly windowWidth: number; readonly windowHeight: number; readonly insets: { readonly top: number; readonly right: number; readonly bottom: number; readonly left: number }; readonly device: ClipDevice; readonly form: ClipForm }): BoardBox {
  const C = CLIPBOARD;
  const form: ClipForm = o.device === "upright" ? "upright" : o.device === "sideways" ? "turned" : o.form;
  const chrome: ClipChromeKey = o.device === "upright" ? "phone" : o.device === "sideways" ? "phoneTurned" : o.windowHeight >= C.regularFromHeight ? "regular" : "compact";
  const c = C.chrome[chrome];
  const availW = Math.floor(o.windowWidth - 2 * c.stage - o.insets.left - o.insets.right);
  const bottomPad = form === "upright" ? c.bottom : c.side;
  const extra = o.device === "desktop" ? o.insets.bottom : Math.max(0, o.insets.bottom - (c.stage + bottomPad + c.sheet.bottom));
  const availH = Math.floor(o.windowHeight - 2 * c.stage - o.insets.top - extra);
  let w: number;
  let h: number;
  if (form === "turned") {
    h = availH;
    w = Math.min(availW, C.turnedMaxAspect * h);
  } else if (o.device === "upright") {
    w = availW;
    h = availH;
  } else {
    h = Math.min(C.boardMaxHeight, availH);
    w = Math.round(C.aspect * h);
    if (w > availW) {
      w = availW;
      h = Math.round(w / C.aspect);
    }
  }
  const sheet = form === "turned" ? { w: w - c.band - c.side, h: h - 2 * c.side } : { w: w - 2 * c.side, h: h - c.band - c.bottom };
  const inner = { w: sheet.w - 2 * c.sheet.side, h: sheet.h - c.sheet.top - c.sheet.bottom };
  return { form, chrome, board: { w, h }, sheet, inner };
}

/**
 * The turned sheet's columns (spec Fit rule, `sheetColumns`): two when the inner width holds the rows
 * column, the gap and 200 px of brand, the brand column taking the rest; else one, at most 640 wide.
 * The spec's `innerWidth` is `innerW` here: the window's size is read in one place (PH38 greps the
 * sources for that name).
 */
export function sheetColumns(o: { readonly innerW: number; readonly rowsWidth: number; readonly gap: number }): { readonly band: "two" | "one"; readonly colW: number } {
  const two = o.innerW >= o.rowsWidth + o.gap + CLIPBOARD.brandMin;
  return { band: two ? "two" : "one", colW: two ? o.innerW - o.rowsWidth - o.gap : Math.min(CLIPBOARD.oneColumnInner, o.innerW) };
}

/**
 * The fitted one-line wordmark's size (revision 2.1, fitWordmark; DESIGN.md menu.wordmark): the largest
 * whole px from 44 down to 28 at which "CLIPBOARD FOOTBALL" on one line fits `colW`, from its one-line
 * width at 44 px. Null when even 28 doesn't fit (the wordmark stays 44 px on two lines).
 */
export function wordmarkFitPx(oneLineAt44: number, colW: number): number | null {
  const F = CLIPBOARD.wordmarkFit;
  if (!(oneLineAt44 > 0)) return F.max;
  const px = Math.min(F.max, Math.floor((F.max * colW) / oneLineAt44));
  return px >= F.min ? px : null;
}

/** The play on the sheet's size: `s` px per yard, `yards` deep, `width` by `height` CSS px. */
export interface DiagramFit {
  readonly s: number;
  readonly yards: number;
  readonly width: number;
  readonly height: number;
}

/**
 * The diagram's size rule (DESIGN.md The play on the sheet): 55.3 yards across `colW`; 40 yards deep
 * at that scale or at availH / 40, whichever is smaller, when that is at least 5.25 px per yard; else
 * as many whole yards as fit at 5.25, when that is at least 24; else null (hidden).
 */
export function diagramFit(colW: number, availH: number): DiagramFit | null {
  const D = CLIPBOARD.diagram;
  const sW = colW / D.widthYards;
  if (!(sW >= D.minS)) return null;
  const s = Math.min(sW, availH / D.yards);
  const sized = (sc: number, yards: number): DiagramFit => ({ s: sc, yards, width: Math.round(D.widthYards * sc), height: Math.round(yards * sc) });
  if (s >= D.minS) return sized(s, D.yards);
  const yards = Math.floor(availH / D.minS);
  if (!(yards >= D.minYards)) return null;
  return sized(D.minS, yards);
}

/** The diagram's yards, the offense's frame: the line of scrimmage at its own 35, round(0.3 * yards) from the bottom edge. */
export function diagramBox(yards: number): { readonly bottom: number; readonly top: number } {
  const D = CLIPBOARD.diagram;
  const bottom = D.los - Math.round(D.losShare * yards);
  return { bottom, top: bottom + yards };
}

/**
 * The play's marker colors in the away team's frame (O away, X home; loopSide swaps them when home
 * has the ball). No saved game: color.ink for both sides. With one: each team's TEAM_MARKER, from
 * the slots matchupSlots gives the pair, so a team keeps its hue between the menu and the game.
 * No rings: marker on paper is one stroke.
 */
export function clipInk(peek: Pick<SavePeek, "away" | "home"> | null): FieldInk {
  if (peek === null) return { O: { fill: COLOR.ink, ring: null }, X: { fill: COLOR.ink, ring: null } };
  const s = matchupSlots(slotOf(peek.away), slotOf(peek.home));
  return { O: { fill: TEAM_MARKER[s.away] as string, ring: null }, X: { fill: TEAM_MARKER[s.home] as string, ring: null } };
}

// ---------------------------------------------------------------- the clip and the cursor (inline SVG)

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * menu.clip's eight parts in paint order, in its 240 by 84 box (DESIGN.md The clipboard, revision 2):
 * the flat shadow (the jaw moved 3 down), the plate, its two rivets, the lever with its hang hole cut
 * through (even-odd), the lever's rolled lip, the hinge roll, the jaw. Each is filled by CSS from its
 * class; `clip-jaw-part` is what the snap animates.
 */
const CLIP_PARTS: readonly { readonly tag: "path" | "rect" | "circle"; readonly attrs: readonly (readonly [string, string])[] }[] = [
  { tag: "path", attrs: [["class", "clip-shadow clip-jaw-part"], ["d", "M48 61 L192 61 L204 77 L36 77 Z"]] },
  { tag: "rect", attrs: [["class", "clip-plate"], ["x", "12"], ["y", "30"], ["width", "216"], ["height", "24"], ["rx", "6"]] },
  { tag: "circle", attrs: [["class", "clip-rivet"], ["cx", "30"], ["cy", "42"], ["r", "5"]] },
  { tag: "circle", attrs: [["class", "clip-rivet"], ["cx", "210"], ["cy", "42"], ["r", "5"]] },
  { tag: "path", attrs: [["class", "clip-lever"], ["fill-rule", "evenodd"], ["d", "M72 10 L168 10 L184 38 L56 38 Z M129 24 A9 9 0 1 0 111 24 A9 9 0 1 0 129 24 Z"]] },
  { tag: "rect", attrs: [["class", "clip-lip"], ["x", "66"], ["y", "4"], ["width", "108"], ["height", "10"], ["rx", "5"]] },
  { tag: "rect", attrs: [["class", "clip-roll"], ["x", "40"], ["y", "42"], ["width", "160"], ["height", "12"], ["rx", "6"]] },
  { tag: "path", attrs: [["class", "clip-jaw clip-jaw-part"], ["d", "M48 58 L192 58 L204 74 L36 74 Z"]] },
];
const clipAttrs = (open: boolean): readonly (readonly [string, string])[] => [
  ["class", open ? "clip open" : "clip"],
  ["viewBox", "0 0 240 84"],
  ["aria-hidden", "true"],
  ["focusable", "false"],
];
const markup = (tag: string, attrs: readonly (readonly [string, string])[], inner: string | null): string => {
  const a = attrs.map(([k, v]) => ` ${k}="${v}"`).join("");
  return inner === null ? `<${tag}${a}/>` : `<${tag}${a}>${inner}</${tag}>`;
};

/** The clip's markup, open (as index.html ships it): the same parts clipSvg builds. */
export const CLIP_SVG = markup("svg", clipAttrs(true), CLIP_PARTS.map((p) => markup(p.tag, p.attrs, null)).join(""));

/** An SVG element (an HTML element where the document has no createElementNS, as in the tests' fake DOM). */
function svgEl(tag: string): Element {
  return typeof document.createElementNS === "function" ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
}

/** menu.clip as an element: `open` while loading, until the main menu's rows first show (Entrance). */
export function clipSvg(open: boolean): SVGSVGElement {
  const svg = svgEl("svg");
  for (const [k, v] of clipAttrs(open)) svg.setAttribute(k, v);
  for (const p of CLIP_PARTS) {
    const el = svgEl(p.tag);
    for (const [k, v] of p.attrs) el.setAttribute(k, v);
    svg.append(el);
  }
  return svg as SVGSVGElement;
}

/**
 * menu.cursor: the marker arrow in the selected row's gutter, a route's arrowhead (DESIGN.md On the
 * sheet): a shaft from (1, 6) to (15, 6) and two 6 px strokes 30 degrees off it from the tip, in
 * currentColor (CSS sets color.ink), 2.5 px, round caps and joins, 16 by 12.
 */
export function cursorArrowSvg(): SVGSVGElement {
  const svg = svgEl("svg");
  for (const [k, v] of [
    ["class", "hl-arrow"],
    ["viewBox", "0 0 16 12"],
    ["width", "16"],
    ["height", "12"],
    ["aria-hidden", "true"],
    ["focusable", "false"],
  ] as const)
    svg.setAttribute(k, v);
  const path = svgEl("path");
  for (const [k, v] of [
    ["d", "M1 6 H15 M15 6 L9.8 3 M15 6 L9.8 9"],
    ["fill", "none"],
    ["stroke", "currentColor"],
    ["stroke-width", "2.5"],
    ["stroke-linecap", "round"],
    ["stroke-linejoin", "round"],
  ] as const)
    path.setAttribute(k, v);
  svg.append(path);
  return svg as SVGSVGElement;
}

/**
 * menu.diagramKey's glyph (hud.sideGlyph, ring-less on the paper): the side's mark as the sheet draws
 * it, a disc for O or an X for D, one stroke in the team's marker, `px` square.
 */
export function markerGlyphSvg(side: "O" | "X", fill: string, px: number): string {
  const c = px / 2;
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${px} ${px}" overflow="visible" aria-hidden="true" focusable="false">`;
  if (side === "O") return `${open}<circle cx="${c}" cy="${c}" r="${Math.max(0.5, c - 0.75)}" fill="${fill}"/></svg>`;
  const k = Number(((c - 1) * Math.SQRT1_2 * 1.2).toFixed(3));
  return `${open}<path d="M${c - k} ${c - k}L${c + k} ${c + k}M${c + k} ${c - k}L${c - k} ${c + k}" fill="none" stroke="${fill}" stroke-width="3.5" stroke-linecap="round"/></svg>`;
}
