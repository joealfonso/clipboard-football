// The main menu's clipboard (docs/specs/m2-clipboard-menu.md; DESIGN.md Main menu): the layout rule
// for the board, the sheet's two columns, the wordmark and the play on the sheet; the clip and the
// cursor arrow as inline SVG; and the marker colors the play is drawn in.
//
// CLIPBOARD, diagramFit, clipLayout, diagramBox and clipInk are pure. clipSvg and cursorArrowSvg build
// DOM (inline SVG, filled from tokens by CSS classes, never by a color attribute).

import type { SavePeek } from "../engine/protocol";
import type { FieldInk } from "./field";
import { COLOR, matchupSlots, TEAM_MARKER } from "./tokens";

/**
 * The clipboard's designed values, CSS px (spec Layout rule). The chrome is fixed px, not scaled by
 * the text size; the rows column, the gap's text-scale terms and the wordmark widths are at 100%.
 * `regularFromHeight` is mirrored by the styles.css media query that picks the regular chrome.
 */
export const CLIPBOARD = {
  boardMax: 1040,
  oneColumnInner: 640,
  regularFromHeight: 760,
  chrome: {
    regular: { stage: 24, board: { top: 48, side: 16, bottom: 16 }, sheet: { top: 32, side: 28, bottom: 24 }, clipScale: 1 },
    compact: { stage: 16, board: { top: 40, side: 12, bottom: 12 }, sheet: { top: 24, side: 20, bottom: 16 }, clipScale: 0.8 },
    phone: { stage: 0, board: { top: 40, side: 8, bottom: 8 }, sheet: { top: 24, side: 16, bottom: 16 }, clipScale: 0.8 },
  },
  clipBox: { width: 200, height: 64, sheetTopAt: 42, hingeY: 31 },
  rowsCol: 400,
  gap: 40,
  shortGap: 16,
  heroWord: 390,
  smallWord: 230,
  maxText: 150,
  rowGutter: 34,
  diagram: { widthYards: 55.3, yards: 40, minYards: 24, minS: 5.25, losShare: 0.3, los: 35, gap: 24, keyGap: 8 },
} as const;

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

export type ClipChrome = "regular" | "compact";

export interface ClipLayout {
  readonly chrome: ClipChrome;
  readonly band: "two" | "one";
  /** type.hero (true) or type.wordmark (false, the wordmark's `small` class). */
  readonly hero: boolean;
  /** The brand column's width (two columns) or the one column's, CSS px. */
  readonly colW: number;
  /** The play on the sheet, or null: hidden (`no-art`). */
  readonly diagram: DiagramFit | null;
}

/**
 * The one rule for the desktop main menu (spec Layout rule): the chrome by the window's height, the
 * sheet's two columns, the hero wordmark and the diagram. `brandHeight` is the brand column's text
 * (wordmark through storage line) and `rowsHeight` the rows column, both as last measured;
 * `keyHeight` the diagram key's 8 px gap plus its line with a save, 0 without.
 */
export function clipLayout(o: { readonly windowWidth: number; readonly windowHeight: number; readonly textSize: number; readonly canvas2d: boolean; readonly brandHeight: number; readonly rowsHeight: number; readonly keyHeight: number }): ClipLayout {
  const C = CLIPBOARD;
  const t = o.textSize / 100;
  const chrome: ClipChrome = o.windowHeight >= C.regularFromHeight ? "regular" : "compact";
  const c = C.chrome[chrome];
  const board = Math.min(C.boardMax, o.windowWidth - 2 * c.stage);
  const wp = board - 2 * c.board.side - 2 * c.sheet.side;
  const roomy = o.textSize < C.maxText;
  const two = roomy && wp >= (C.rowsCol + C.smallWord) * t + C.gap;
  const colW = two ? wp - C.rowsCol * t - C.gap : Math.min(C.oneColumnInner, wp);
  const hero = two && chrome === "regular" && colW >= C.heroWord * t;
  const v = 2 * c.stage + c.board.top + c.board.bottom + c.sheet.top + c.sheet.bottom;
  const below = o.brandHeight + C.diagram.gap + o.keyHeight;
  const availH = Math.max(o.windowHeight - v - below, o.rowsHeight - below);
  const diagram = two && o.canvas2d && roomy ? diagramFit(colW, availH) : null;
  return { chrome, band: two ? "two" : "one", hero, colW, diagram };
}

/**
 * The play's marker colors in the away team's frame (O away, X home; loopSide swaps them when home
 * has the ball). No saved game: color.ink for both sides. With one: each team's TEAM_MARKER, from
 * the slots matchupSlots gives the pair, so a team keeps its hue between the menu and the game.
 * No rings: marker on paper is one stroke.
 */
export function clipInk(peek: Pick<SavePeek, "away" | "home"> | null): FieldInk {
  if (peek === null) return { O: { fill: COLOR.ink, ring: null }, X: { fill: COLOR.ink, ring: null } };
  const s = matchupSlots(peek.away.index, peek.home.index);
  return { O: { fill: TEAM_MARKER[s.away] as string, ring: null }, X: { fill: TEAM_MARKER[s.home] as string, ring: null } };
}

// ---------------------------------------------------------------- the clip and the cursor (inline SVG)

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * menu.clip's four parts in paint order, in its 200 by 64 box (DESIGN.md The clipboard): the flat
 * shadow (the jaw moved 3 down), the back plate, the hinge roll, the jaw. Each is filled by CSS from
 * its class; `clip-jaw-part` is what the snap animates.
 */
const CLIP_PARTS: readonly { readonly tag: "path" | "rect"; readonly attrs: readonly (readonly [string, string])[] }[] = [
  { tag: "path", attrs: [["class", "clip-shadow clip-jaw-part"], ["d", "M54 43 L146 43 L158 59 L42 59 Z"]] },
  { tag: "rect", attrs: [["class", "clip-plate"], ["x", "30"], ["y", "4"], ["width", "140"], ["height", "30"], ["rx", "8"]] },
  { tag: "rect", attrs: [["class", "clip-roll"], ["x", "56"], ["y", "26"], ["width", "88"], ["height", "10"], ["rx", "5"]] },
  { tag: "path", attrs: [["class", "clip-jaw clip-jaw-part"], ["d", "M54 40 L146 40 L158 56 L42 56 Z"]] },
];
const clipAttrs = (open: boolean): readonly (readonly [string, string])[] => [
  ["class", open ? "clip open" : "clip"],
  ["viewBox", "0 0 200 64"],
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
