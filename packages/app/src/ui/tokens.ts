// DESIGN.md Tokens (revision "Under the Lights", approved 2026-11-27). Every color, shadow, radius
// and timing the canvas draws comes from here; styles.css mirrors them as custom properties in :root.
// All flat: no gradients (DESIGN.md No gradients).

export const COLOR = {
  /** Stage (DESIGN.md Color: stage and surfaces): one flat fill on the full window, every screen, both modes. The sticky legend backing at 0.85 alpha. */
  bg: "#0A0D14",
  /** Field surface, dark mowing stripe (the 5-yard bands starting at each goal line). */
  turf: "#16461D",
  /** Field surface, light mowing stripe (the bands in between). 1.21:1 on turf: bands you can see. The ceiling: nothing lightens the grass. */
  turfStripe: "#1A5422",
  /** The out-of-bounds margin outside each sideline, flat. Same hex as turf, its own token for skins. */
  sideline: "#16461D",
  /** All white field paint, the ball outline, the white ring of dark-tier marks, text on tags. */
  line: "#F5F7F2",
  hash: "#D5E0D2",
  /** The dark ring of light-tier marks, the casing of both lines, the flag marker and first-down chip outlines. */
  outlineDark: "#0A0D0B",
  ball: "#7A4A1E",
  /** Pill behind every piece of on-field text except yard numbers and end zone names. */
  tag: "rgba(7, 12, 22, 0.78)",
  /** Sheet: the one place on a screen where you choose or read a group (the call sheet, a settings group, a table). Opaque. Also the bug's game and down segments. */
  surface: "#1E2638",
  surfaceRaised: "rgba(255, 255, 255, 0.06)",
  /** Overlay (DESIGN.md Color: stage and surfaces): anything that floats over the field or a sheet and goes away (the player card, the pause, details, box score and log sheets). Opaque, with hairlineStrong and shadow.3. */
  overlay: "#263046",
  /** Fill of the selected row or card, on any level (DESIGN.md Rows): one flat fill, no tint, ring or glow. */
  select: "rgba(255, 255, 255, 0.10)",
  hairline: "rgba(255, 255, 255, 0.08)",
  hairlineStrong: "rgba(255, 255, 255, 0.14)",
  /** Rating, tape and tracker tracks. Decorative: the value is always printed. */
  track: "rgba(255, 255, 255, 0.12)",
  gold: "#FFCB3D",
  chalk: "#F5F2E8",
  chalkSoft: "#A9B3B8",
  signal: "#FFCB3D",
  /** Text on gold and on signal. */
  ink: "#22272B",
  /** The win probability chart's area, both sides of the 50 line (DESIGN.md Win probability chart): chalk at 0.10, never a team color. */
  wpArea: "rgba(245, 242, 232, 0.10)",
  /** Well: the darkest, recessed surface, for the biggest numbers (score boxes, the VS disc, the "You" tag). */
  scoreBox: "#06080D",
  /** Line of scrimmage core, on the field and the board (DESIGN.md Field): white like the paint, always cased in outlineDark. */
  los: "#F5F7F2",
  /** The midfield home wordmark (field.midfield), mown in darker than the grass: nothing may lighten it. */
  midfieldPaint: "rgba(0, 0, 0, 0.28)",
  /** Fill of coverage zones and depth bands in pre-snap art, times the preview strength: darker than the grass. */
  zoneFill: "rgba(0, 0, 0, 0.22)",
  /** The carrier trail's one flat fill (fx.carrierTrail), the same alpha from the carrier to the tail. */
  trail: "rgba(245, 247, 242, 0.45)",
  /** The sub line strip under a moment banner (color.surface at 0.96). */
  bannerStrip: "rgba(30, 38, 56, 0.96)",
  /** The clipboard (DESIGN.md Color: the clipboard; main menu only). The board: flat hardboard brown, no ring. */
  clipBoard: "#8A5A32",
  /** The sheet: flat off-white, square corners. Text on it is ink and clipNote. */
  clipSheet: "#F3F1EA",
  /** The printed rules under the play: ink at 0.10 over the sheet, flattened. Decorative. */
  clipRule: "#DEDDD7",
  /** Help text on the sheet (chalkSoft's job on paper): tagline, notes, status, key numbers. */
  clipNote: "#566170",
  /** A key hint's fill on the sheet, and a resting pointer's row: ink at 0.08 over the sheet, flattened. */
  clipKey: "#E2E1DB",
  /** The highlighter: the selected row's fill on the sheet, gold at 0.5 over the sheet, flattened. */
  clipHighlight: "#F9DE94",
  /** A team swatch's inset ring on the sheet. */
  clipRing: "rgba(34, 39, 43, 0.45)",
  /** The clip's lever, rivets, roll and jaw. */
  clipSteel: "#DDE2E8",
  /** The clip's plate and the lever's rolled lip. */
  clipSteelDark: "#9AA3AE",
  /** The clip's one hard flat shadow on the sheet. */
  clipShadow: "rgba(10, 13, 20, 0.45)",
  /** The sheet under the paper, 3 px right and 4 px down (a zero-blur box-shadow). */
  clipUnder: "#DAD5C8",
} as const;

/** Canvas shadows (DESIGN.md Elevation): set, draw the outline pass, then reset with NO_SHADOW. */
export interface CanvasShadow {
  readonly color: string;
  readonly blur: number;
  readonly offsetY: number;
}
export const SHADOW = {
  mark: { color: "rgba(0, 0, 0, 0.40)", blur: 6, offsetY: 2 },
  toast: { color: "rgba(0, 0, 0, 0.40)", blur: 12, offsetY: 4 },
  carrier: { color: "rgba(245, 247, 242, 0.55)", blur: 8, offsetY: 0 },
} as const satisfies Record<string, CanvasShadow>;
export const NO_SHADOW: CanvasShadow = { color: "rgba(0, 0, 0, 0)", blur: 0, offsetY: 0 };

export const RADIUS = { sm: 6, md: 10, lg: 14, pill: 999 } as const;

/** UI motion, ms (DESIGN.md Motion (UI)). `tick`: the score odometer, the tracker slide, the possession glyph slide. */
export const DUR = { fast: 120, base: 180, slow: 260, screen: 240, tick: 360, snap: 320, wipe: 220 } as const;

/**
 * Easing curves (DESIGN.md Motion (UI)) as cubic-bezier control points, mirrored in styles.css as
 * --ease-*. `slam`: moment text arriving (fast in, hard stop, no overshoot); `exit`: a moment
 * banner leaving. Every control point stays inside 0..1 (no bounce or overshoot).
 */
export const EASE = {
  standard: [0.2, 0, 0, 1],
  out: [0, 0, 0.2, 1],
  slam: [0.05, 0.7, 0.1, 1],
  exit: [0.4, 0, 1, 1],
} as const satisfies Record<string, readonly [number, number, number, number]>;

/** The eased progress (0..1) of a cubic-bezier(x1, y1, x2, y2) curve at linear progress f, for canvas motion. */
export function ease(curve: readonly [number, number, number, number], f: number): number {
  if (f <= 0) return 0;
  if (f >= 1) return 1;
  const [x1, y1, x2, y2] = curve;
  const bx = (u: number): number => 3 * (1 - u) * (1 - u) * u * x1 + 3 * (1 - u) * u * u * x2 + u * u * u;
  const by = (u: number): number => 3 * (1 - u) * (1 - u) * u * y1 + 3 * (1 - u) * u * u * y2 + u * u * u;
  // x(u) is monotonic for control points in 0..1: bisect for the u that gives x = f.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2;
    if (bx(mid) < f) lo = mid;
    else hi = mid;
  }
  return by((lo + hi) / 2);
}

/**
 * Prime Time timings DESIGN.md gives in words, mirrored in styles.css (--first-down-flash,
 * --row-stagger): the bug's one first-down flash, 900 ms in all (DESIGN.md says "data": it moves
 * to data/ui/motion.json with the moments block in chunk 3), and the menu change's 24 ms per row.
 */
export const BUG_MOTION = { firstDownFlash: 900, rowStagger: 24 } as const;

/**
 * menu.enter (DESIGN.md Main menu, Prime Time), given in words, mirrored in styles.css
 * (--menu-enter, --menu-enter-rule-at, --menu-enter-rows-at, --menu-enter-clip-at, --menu-enter-clip):
 * the wordmark fades in and rises 12 px over 400 ms; the accent bar grows over dur.base from 200 ms;
 * the rows enter from 240 ms; the clip, open at scaleY(0.6) about its hinge with its shadow 7 box
 * units lower, snaps shut at 280 ms over 140 ms ease.slam (docs/specs/m2-clipboard-menu.md, CL21).
 */
export const MENU_ENTER = { wordmarkMs: 400, ruleAt: 200, rowsAt: 240, risePx: 12, clipAt: 280, clipMs: 140, clipOpenScale: 0.6, clipOpenDrop: 7 } as const;

/** font.ui: Inter when installed (no @font-face yet, asset intake). Mirrors styles.css --font-ui. */
export const FONT_UI = '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif';
/** font.display: mirrors styles.css --font-display (no @font-face yet, asset intake). */
export const FONT_DISPLAY = '"Barlow Condensed", "Inter", system-ui, sans-serif';

import { contrast, rgbOf } from "./overlay";

/**
 * Team color slots (DESIGN.md Team colors): each team takes its nickname's slot (slotOf). Fills,
 * parallel ring (outline) colors and end zone colors. Dark-tier fills take a color.line ring,
 * light-tier fills a color.outlineDark ring.
 */
export const SWATCHES = ["#F29A2E", "#C62F2F", "#3263D2", "#C3CCD3", "#1D1E22", "#7A4EBA", "#B99BE8", "#45A8E6"] as const;
export const TEAM_OUTLINE: readonly string[] = [COLOR.outlineDark, COLOR.line, COLOR.line, COLOR.outlineDark, COLOR.line, COLOR.line, COLOR.outlineDark, COLOR.outlineDark];
export const TEAM_END_ZONE: readonly string[] = ["#B85A1E", "#CC4A3C", "#3263D2", "#5E6B78", "#62666C", "#7A4EBA", "#7656B0", "#1F6FA8"];
/**
 * A team's trim (the Home Kit, Joseph 2026-12-13; DESIGN.md Team colors, "Trim"): the helmet of its
 * pixel players (grid letter 'h') and, unless pantsOf gives the fill, their pants ('p'), on the field
 * only. Values and their rules: docs/specs/m2-8bit-players-art/kit-and-builds.md section 1, as the
 * bold pass rewrites them (bold-pass.md, Joseph 2026-12-13). Black's trim is its fill (rule 4).
 */
export const TEAM_TRIM: readonly string[] = ["#CBBFAC", "#C0C2C7", "#B8C4D6", "#8E9CAE", "#1D1E22", "#C0BACD", "#C6BEB0", "#C9BFAE"];
/**
 * A team's marker on the clipboard's paper (DESIGN.md Color: the clipboard): whichever of the slot's
 * fill and end zone color has the lower relative luminance, so every slot reads on the sheet.
 */
export const TEAM_MARKER: readonly string[] = ["#B85A1E", "#C62F2F", "#3263D2", "#5E6B78", "#1D1E22", "#7A4EBA", "#7656B0", "#1F6FA8"];
/** color.roadWhite: the road team's white when the two teams' colors clash (docs/specs/m2-team-colors.md), its
    jersey, pants and team blocks. Always ringed in TEAM_ROAD_INK. A team color, so it sits here and not in COLOR. */
export const ROAD_WHITE = "#F4F4F0";
/** The road kit's ink on white: TEAM_MARKER, darker for orange (small text at 4.5:1) and silver (against silver at home). */
export const TEAM_ROAD_INK: readonly string[] = ["#A85018", "#C62F2F", "#3263D2", "#4A5560", "#1D1E22", "#7A4EBA", "#7656B0", "#1F6FA8"];
export type SwatchFamily = "orange" | "red" | "blue" | "neutral" | "purple";
/** The hue family of each slot: two of one hue clash (clashes; neutral is not a hue). No green: it would vanish on grass. */
export const SWATCH_FAMILY: readonly SwatchFamily[] = ["orange", "red", "blue", "neutral", "neutral", "purple", "purple", "blue"];
/** The smallest luminance ratio between two fills that don't clash (designed: holds in grayscale). */
export const SWATCH_MIN_RATIO = 1.4;

const slot = (index: number): number => ((index % SWATCHES.length) + SWATCHES.length) % SWATCHES.length;

export function swatchFor(index: number): string {
  return SWATCHES[slot(index)] as string;
}

/** One team's colors on the field. */
export interface TeamInk {
  readonly fill: string;
  readonly ring: string;
  readonly endZone: string;
  /** TEAM_TRIM: the pixel players' helmet and pants (field only; fieldInk's clash kit sets it to the fill). */
  readonly trim: string;
  /**
   * The helmet's marks, the facemask bar and back stripe (grid letter 'm'; bold pass, Joseph 2026-12-13):
   * the fill for a white-ring team whose trim is not its fill (red, cobalt, purple), the ring otherwise.
   */
  readonly mark: string;
  /** The pixel players' pants (grid letter 'p'): pantsOf. */
  readonly pants: string;
}

/** TeamInk.mark from the other three (P8B21): no new token, never a fifth color. */
export function markOf(fill: string, ring: string, trim: string): string {
  return ring === COLOR.line && trim !== fill ? fill : ring;
}

/**
 * Whether the pants follow the marks (lead 2026-12-13; Joseph picked jersey-color pants 2026-12-14): the one switch.
 * True: a team whose marks are its jersey color (red, cobalt, purple) wears pants in its jersey color.
 * False: every team's pants are its trim, like its helmet.
 */
export const PANTS_FOLLOW_MARK = true;

/** TeamInk.pants: the fill where the marks are the fill (and PANTS_FOLLOW_MARK), else the trim. Never a fifth color. */
export function pantsOf(fill: string, trim: string, mark: string): string {
  return PANTS_FOLLOW_MARK && mark === fill ? fill : trim;
}

/**
 * The 1 px inset ring on a team chip or swatch (DESIGN.md Contrast checks, "Team chip, swatch, plate and block edges"): stronger on
 * dark-tier fills, which sit under 3:1 on the dark, so every chip keeps 3:1 against its cell.
 */
export const CHIP_RING = { dark: "rgba(255, 255, 255, 0.55)", light: "rgba(255, 255, 255, 0.35)" } as const;

/** Whether a fill is a dark-tier slot (takes the color.line ring); unknown fills count as light. */
export function darkTier(fill: string): boolean {
  const k = SWATCHES.findIndex((x) => x.toUpperCase() === fill.toUpperCase());
  return k >= 0 && TEAM_OUTLINE[k] === COLOR.line;
}

export function teamInk(slotIndex: number): TeamInk {
  const k = slot(slotIndex);
  const fill = SWATCHES[k] as string;
  const ring = TEAM_OUTLINE[k] as string;
  const trim = TEAM_TRIM[k] as string;
  const mark = markOf(fill, ring, trim);
  return { fill, ring, endZone: TEAM_END_ZONE[k] as string, trim, mark, pants: pantsOf(fill, trim, mark) };
}

/** data/teams/colors.json as the worker sent it (UiData.teamColors): nickname to slot. */
let teamColors: Readonly<Record<string, number>> = {};

/** Sets the slots slotOf reads, once per `ready`; none given: every team takes its league index. */
export function setTeamColors(colors: Readonly<Record<string, number>> | undefined): void {
  teamColors = colors ?? {};
}

/** A team's color slot: its nickname's, or `index mod 8` for a name data/teams/colors.json doesn't have. */
export function slotOf(nickname: string, index: number): number {
  return Object.hasOwn(teamColors, nickname) ? (teamColors[nickname] as number) : slot(index);
}

/** data/teams/places.json as the worker sent it (UiData.teamPlaces): nickname to display location (real US city). */
let teamPlaces: Readonly<Record<string, string>> = {};

/** Sets the places placeOf reads, once per `ready`; none given: every team keeps its names.json place. */
export function setTeamPlaces(places: Readonly<Record<string, string>> | undefined): void {
  teamPlaces = places ?? {};
}

/** A team's display location: its real US city from data/teams/places.json, or `fallback` when absent. */
export function placeOf(nickname: string, fallback: string): string {
  return Object.hasOwn(teamPlaces, nickname) ? (teamPlaces[nickname] as string) : fallback;
}

/** Whether the road team wears white at this home team: one slot, one hue (neutral is not a hue), or too close in luminance. */
export function clashes(awaySlot: number, homeSlot: number): boolean {
  const { away: a, home: b } = matchupSlots(awaySlot, homeSlot);
  const hue = SWATCH_FAMILY[a] !== "neutral" && SWATCH_FAMILY[a] === SWATCH_FAMILY[b];
  return a === b || hue || contrast(rgbOf(SWATCHES[a] as string), rgbOf(SWATCHES[b] as string)) < SWATCH_MIN_RATIO;
}

/** The two slots of one matchup, each the team's own, wrapped at 8. */
export function matchupSlots(awaySlot: number, homeSlot: number): { readonly away: number; readonly home: number } {
  return { away: slot(awaySlot), home: slot(homeSlot) };
}

/** The road kit (docs/specs/m2-team-colors.md, section 4): white with the team's own dark on lettering, outline and helmet; its own end zone. */
function roadInk(slotIndex: number): TeamInk {
  const ink = TEAM_ROAD_INK[slot(slotIndex)] as string;
  return { ...teamInk(slotIndex), fill: ROAD_WHITE, ring: ink, trim: ink, mark: ROAD_WHITE, pants: ROAD_WHITE };
}

/** Whether a fill is the road kit's white: its block takes a ring in the road ink (CSS `.road`). */
export function isRoad(fill: string): boolean {
  return fill === ROAD_WHITE;
}

/** The inset ring of a team block on the canvas: the road ink on white, else the tier's. */
export function chipRing(fill: string, ink: string | null | undefined): string {
  if (isRoad(fill)) return ink ?? CHIP_RING.light;
  return darkTier(fill) ? CHIP_RING.dark : CHIP_RING.light;
}

/** What each team wears in one game: its own colors, but the road team's white when the two clash. */
export function matchupInk(awaySlot: number, homeSlot: number): { readonly away: TeamInk; readonly home: TeamInk } {
  return { away: clashes(awaySlot, homeSlot) ? roadInk(awaySlot) : teamInk(awaySlot), home: teamInk(homeSlot) };
}

/** The two fills of matchupInk, for swatches, with the away team's road ink when its fill is white. */
export interface MatchupSwatches {
  readonly away: string;
  readonly home: string;
  readonly roadInk?: string;
}

export function matchupSwatches(awaySlot: number, homeSlot: number): MatchupSwatches {
  const { away, home } = matchupInk(awaySlot, homeSlot);
  return { away: away.fill, home: home.fill, ...(isRoad(away.fill) ? { roadInk: away.ring } : {}) };
}

/**
 * matchupInk as the field draws it (docs/specs/m2-8bit-players.md D5): when both slots are light
 * tier (both ring in color.outlineDark), the one with the lower fill luminance takes color.line as
 * its field ring, for its players, paths, zone edges and tethers, and plays in its clash kit: its
 * trim is its fill for that game (kit-and-builds.md, rule 6). Nothing that sets text on a team block
 * reads this: banners, chips, the plate, the bug and the face-off keep matchupInk. A road kit's ring is
 * never color.outlineDark, so a clash game never comes here.
 */
export function fieldInk(awaySlot: number, homeSlot: number): { readonly away: TeamInk; readonly home: TeamInk } {
  const ink = matchupInk(awaySlot, homeSlot);
  if (ink.away.ring !== COLOR.outlineDark || ink.home.ring !== COLOR.outlineDark) return ink;
  const black = rgbOf("#000000");
  const darker = contrast(rgbOf(ink.away.fill), black) < contrast(rgbOf(ink.home.fill), black) ? "away" : "home";
  // The clash kit: white ring, trim = fill, so its marks are the (white) ring.
  const d = ink[darker];
  const mark = markOf(d.fill, COLOR.line, d.fill);
  return { ...ink, [darker]: { ...d, ring: COLOR.line, trim: d.fill, mark, pants: pantsOf(d.fill, d.fill, mark) } };
}

/**
 * The dashboard frame (docs/specs/m4-franchise-screens.md A1) and the draft room's columns, px at 100%
 * text, mirrored in styles.css (--dashboard-*). frameMax: the frame's width cap; gutter: the window
 * margin it keeps; tracker and detail: the two reference columns; gap: between columns; boardMin: the
 * board's least width beside the detail pane (scaled by the text size); oneColumnUnder: the frame width
 * under which the room is one column; boardFixed and boardCol: the board's fixed columns and one
 * rating column, for how many rating columns fit; trackerFullHeight and tickerHeight: the window
 * heights (scaled) under which the tracker's header collapses and the ticker hides: chosen from a
 * render, not derived (docs/specs/m4-franchise-screens.md F5 Responsive, steps 2 and 4; the ticker's
 * re-measured at the art-director gate, 2026-12-06: the board keeps 10 rows down to 720). tabsTightUnder:
 * the board width under which the position tabs lose their gap (A3). boardRowFloor: by text size, the
 * least whole board rows the second status line (the skills line, fit step 1) may leave; at a size
 * with no floor (200%) the line is left out (art-director re-check, 2026-12-06: 10, 8 and 6 rows).
 */
export const DASHBOARD = { frameMax: 1400, gutter: 48, tracker: 320, detail: 280, gap: 24, boardMin: 520, oneColumnUnder: 960, boardFixed: 340, boardCol: 46, trackerFullHeight: 820, tickerHeight: 720, tabsTightUnder: 600, boardRowFloor: { 100: 10, 125: 8, 150: 6 } } as const;

/**
 * The season's screens (docs/specs/m4-franchise-screens.md, slice 3), px at 100% text, mirrored in
 * styles.css media queries: the bracket becomes a dense table under `bracketTableUnder` px of frame
 * (F8 Bracket), and the hub drops its table's PF, PA and Strk under `hubNarrowUnder` px of content (F7 Responsive).
 */
export const SEASON_LAYOUT = { bracketTableUnder: 1100, hubNarrowUnder: 900 } as const;

/**
 * The trade screen (docs/specs/m4-franchise-screens.md F10 Responsive), px at 100% text, mirrored in
 * styles.css media queries: under `oneRosterUnder` px of frame one roster shows at a time (Tab
 * switches) and the offer's two sides stack.
 */
export const TRADE_LAYOUT = { oneRosterUnder: 1100 } as const;
