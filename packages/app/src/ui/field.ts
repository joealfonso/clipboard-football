// Canvas 2D drawing of the portrait field and one frame of a timeline. Reads the timeline only;
// decides nothing. DESIGN.md Field: the canvas is transparent outside the field column (the CSS
// stage shows through) and the column casts no shadow; the grass is two flat mowing stripes with no
// light or shade over them (No gradients); players are team-colored pixel figures with no shadow
// (Marks, Player; docs/specs/m2-8bit-players.md), and the disc and X (drawMark) stay for the main
// menu's diagram. Every small word on the grass sits on a tag pill.

import { FIELD_WIDTH_YARDS, type Layout } from "./layout";
import { at, MID_X, scaleAt, type Timeline } from "./timeline";
import { numberShown, pathPrimitives, placeHuddleLabel, placeNumbers, previewFade, RING_GAP, type MarkPx, type P, type PathPrim } from "./marks";
import type { LabelContent } from "./screens";
import { BANNER, BANNER_STILL, BANNER_T, bannerBox, bannerCovers, bannerPose, bigPlayCount, fitMomentWord, subFit, WORD_FIT, type Banner, type Moment } from "./moments";
import { PLATE, placePlate, plateLayout, plateStart, type Box, type KeepClear, type PlateLayout } from "./plate";
import { poseAt, poseTrackFor, STILL_POSES, type Pose } from "./poses";
import type { Build } from "./playerGrids";
import { blitFigure, BUILDS, buildOf, cellOf, gridWidth, type Atlas, FIGURES, figurePx, figureScale, resolvePalette, type FigureAtlases } from "./sprites";
import type { PlayersCfg } from "./templates";
import { abbrev } from "./text";
import { chipRing, COLOR, DUR, EASE, ease, fieldInk, FONT_DISPLAY, FONT_UI, NO_SHADOW, RADIUS, SHADOW, slotOf, type CanvasShadow } from "./tokens";

export type MarkLabels = "involved" | "all" | "none";

/** One side's mark colors: the fill, and the ring around it (null: no ring). */
export interface SideInk {
  readonly fill: string;
  readonly ring: string | null;
  /** The team's trim (TEAM_TRIM: the pixel players' helmet and pants). Absent: the fill. */
  readonly trim?: string;
  /** TeamInk.mark: the helmet's facemask bar and back stripe (grid letter 'm'). Absent: the ring. */
  readonly mark?: string;
  /** TeamInk.pants (grid letter 'p'). Absent: the trim. */
  readonly pants?: string;
}

/** Mark and path colors by side: O is the team with the ball, X the other. */
export interface FieldInk {
  readonly O: SideInk;
  readonly X: SideInk;
}

/** No team known (tests, a frame with no matchup): white marks over a dark ring, like the splash. */
export const NEUTRAL_INK: FieldInk = { O: { fill: COLOR.line, ring: COLOR.outlineDark }, X: { fill: COLOR.line, ring: COLOR.outlineDark } };

export interface FieldScene {
  readonly los: number;
  readonly firstDown: number | null;
  /** Names for the end zones: bottom is the offense's own, top the other team's. */
  readonly bottomName: string;
  readonly topName: string;
  readonly endZoneYards: number;
  /** Team end zone colors (team.<id>.endZone): bottom is the offense's, top the defense's. Absent: turf. */
  readonly endZones?: { readonly bottom: string; readonly top: string };
  /** The matchup's mark colors for this possession (marks, paths). Absent: FrameOpts.ink. */
  readonly ink?: FieldInk;
  /** field.midfield: the home team's name, painted at the 50 (absent or empty: no wordmark). */
  readonly homeName?: string;
  /** field.downTag: the bug's down block text for the play ("3rd & 4"); absent or empty: no tag. */
  readonly downTag?: string;
  /**
   * The line of scrimmage and the first-down line (absent or true: drawn). False on the main menu,
   * which has no game state to show (docs/specs/m2-main-menu-booth.md, Decision 5).
   */
  readonly lines?: boolean;
}

/** A team as a scene needs it: its nickname (its colors, by slotOf) and league index (their fallback). */
export interface SceneTeam {
  readonly index: number;
  readonly nickname: string;
}

/**
 * The field's scene with `possession` attacking up, for the game and the main menu alike: the end
 * zone names (bottom the team with the ball, top the other), and with a matchup its end zone colors,
 * the home name at midfield (team.<id>.abbrev, whatever the possession) and the players' ink, all from
 * fieldInk (matchupInk with the field ring exception, docs/specs/m2-8bit-players.md D5). No matchup:
 * no colors, no home name, empty names.
 */
export function teamScene(teams: { readonly away: SceneTeam; readonly home: SceneTeam } | null, possession: "home" | "away", base: Omit<FieldScene, "bottomName" | "topName" | "endZones" | "ink" | "homeName">): FieldScene {
  const other = possession === "home" ? "away" : "home";
  const named: FieldScene = { ...base, bottomName: teams === null ? "" : teams[possession].nickname, topName: teams === null ? "" : teams[other].nickname };
  if (teams === null) return named;
  // The matchup's kits color the marks and paths; end zones stay each team's own (DESIGN.md Team colors).
  const inks = fieldInk(slotOf(teams.away.nickname, teams.away.index), slotOf(teams.home.nickname, teams.home.index));
  const own = inks[possession];
  const opp = inks[other];
  return { ...named, homeName: abbrev(teams.home), endZones: { bottom: own.endZone, top: opp.endZone }, ink: { O: { fill: own.fill, ring: own.ring, trim: own.trim, mark: own.mark, pants: own.pants }, X: { fill: opp.fill, ring: opp.ring, trim: opp.trim, mark: opp.mark, pants: opp.pants } } };
}

export interface FrameOpts {
  readonly numbers: Readonly<Record<string, number>>;
  /** Each player's overall (position-weighted card ratings, before home field), for the mark label. */
  readonly ratings: Readonly<Record<string, number>>;
  /** The franchise project's name by player id, in place of his number (docs/specs/m5-your-guy-design.md). Absent: no name anywhere, as in quick play. */
  readonly names?: Readonly<Record<string, string>>;
  /** What a mark's one label shows: the overall or the jersey number (usability pass U7). */
  readonly labelContent: LabelContent;
  /** The mark whose player card is open (ringed so the keyboard user sees which). */
  readonly focused: string | null;
  readonly markLabels: MarkLabels;
  readonly routeAlpha: number;
  readonly textScale: number;
  /** Mark and path colors by side (team colors in a game, the splash ink on the main menu). Absent: NEUTRAL_INK. */
  readonly ink?: FieldInk;
  /** field.downTag's text, from the scene (drawn in the set phase and faded out at the snap). */
  readonly downTag?: string;
  /**
   * Present only while the animator plays the timeline in real time (not under reduced motion or
   * Skip): `speed` is timeline ms per wall ms (1 or 2). The carrier trail draws only then, and the
   * wall-clock fades (dur.base) scale by it.
   */
  readonly live?: { readonly speed: number };
  /**
   * True only for a replay frame with the Paths toggle on (docs/specs/m2-hide-paths-replay-toggle.md):
   * each mark's drawn path from the snap. Absent or false: none (the preview art, kick trails, the
   * ball's flight and the carrier trail draw either way).
   */
  readonly paths?: boolean;
  /**
   * The reduced motion setting: no hit ring on any frame (fx.hit). Skip needs no flag: it draws only
   * frames at or after the whistle, and every ring ends by then.
   */
  readonly reducedMotion?: boolean;
  /** The play's moment (banner or chips) after the whistle; absent: none drawn. */
  readonly moment?: MomentFrame;
  /**
   * The canvas's device pixels per CSS px (devicePixelRatio times the page scale k), for the
   * figures' whole-number scale and their pixel-snapped blit (docs/specs/m2-8bit-players.md D4).
   * Absent: 1.
   */
  readonly pixelRatio?: number;
  /** motion.json `players`, for the figures' facing and pose. Absent: STILL_POSES (nobody steps or turns). */
  readonly players?: PlayersCfg;
  /** The figures' atlas cache. Absent: the app's (FIGURES). Tests inject one with a recording canvas factory. */
  readonly figures?: FigureAtlases;
}

/** Field-to-canvas mapping; the canvas covers the window under the top bar, the column in it. */
export interface View {
  readonly s: number;
  /** Canvas x of the column's left edge (a yard outside the left sideline). */
  readonly ox: number;
  readonly width: number;
  /** Width of the field column (sideline to sideline plus a yard each side), px. */
  readonly columnWidth: number;
  readonly height: number;
  readonly cameraY: number;
  readonly markPx: number;
  /**
   * The field turned a quarter on the canvas (main menu only, booth spec Decision 5): 90 puts the
   * offense's end zone on the left, attacking right; -90 attacking left. Absent or 0: the portrait
   * field, painted exactly as before. Under a turn, `width` and `height` are the canvas box and
   * everything else (s, ox, columnWidth, cameraY) is in the field's own portrait frame.
   */
  readonly turn?: 0 | 90 | -90;
  /**
   * The window the play shows in, in canvas px (stacked phone: the canvas also holds the board's
   * window above it, so the play's own window is this part). Absent: the whole canvas.
   */
  readonly window?: { readonly top: number; readonly height: number };
}

export function viewOf(l: Layout, cameraY: number): View {
  const v = { s: l.s, ox: l.column.left, width: l.field.width, columnWidth: l.column.width, height: l.field.height, cameraY, markPx: l.markPx };
  return l.view === undefined ? v : { ...v, window: l.view };
}

const X = (v: View, x: number): number => v.ox + (1 + x) * v.s;
const Y = (v: View, y: number): number => (v.cameraY - y) * v.s;
/** Kick trails draw in this many alpha steps (one stroke each per side): 0.1 apart. */
export const TRAIL_ALPHA_STEPS = 10;
/** A 1 px line's coordinate on a half pixel, so it stays sharp. */
const crisp = (p: number): number => Math.round(p - 0.5) + 0.5;

/** A turned view's portrait frame: the same field with the canvas box's width and height swapped. */
function portraitView(v: View): View {
  return { s: v.s, ox: v.ox, width: v.height, columnWidth: v.columnWidth, height: v.width, cameraY: v.cameraY, markPx: v.markPx };
}

/** Where a field point (x across, y downfield, yards) lands on the canvas, for any turn. */
export function fieldPoint(v: View, x: number, y: number): P {
  const px = X(v, x);
  const py = Y(v, y);
  if (v.turn === 90) return { x: v.width - py, y: px };
  if (v.turn === -90) return { x: py, y: v.height - px };
  return { x: px, y: py };
}

/**
 * Paints in the field's portrait frame on a turned canvas: the canvas transform turns everything a
 * quarter (90: the portrait field's top to the right), so marks, paths and lines are the game's own
 * drawing. Canvas shadows ignore the transform, so shadow.mark still falls down the screen. Text that
 * must read upright turns back on its own (turnedText). No turn: `paint` gets `v` untouched.
 */
export function withTurn(g: CanvasRenderingContext2D, v: View, paint: (pv: View) => void): void {
  const turn = v.turn ?? 0;
  if (turn === 0) {
    paint(v);
    return;
  }
  g.save();
  if (turn === 90) g.translate(v.width, 0);
  else g.translate(0, v.height);
  g.rotate((turn * Math.PI) / 180);
  paint(portraitView(v));
  g.restore();
}

/** Text at (x, y) of the turned portrait frame, reading at `screenDeg` on the screen (0 upright), drawn `dy` down its own frame. */
function turnedText(g: CanvasRenderingContext2D, text: string, x: number, y: number, turn: number, screenDeg: number, dy: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(((screenDeg - turn) * Math.PI) / 180);
  g.fillText(text, 0, dy);
  g.restore();
}

function shadow(g: CanvasRenderingContext2D, s: CanvasShadow): void {
  g.shadowColor = s.color;
  g.shadowBlur = s.blur;
  g.shadowOffsetX = 0;
  g.shadowOffsetY = s.offsetY;
}

/** A rounded rectangle path (falls back to a plain one where roundRect is missing). */
function roundedPath(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  const rr = Math.min(r, w / 2, h / 2);
  if (typeof g.roundRect === "function") g.roundRect(x, y, w, h, rr);
  else g.rect(x, y, w, h);
}

/** A tag pill (color.tag, radius.pill) centered on (cx, cy). */
function pill(g: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number): void {
  g.fillStyle = COLOR.tag;
  roundedPath(g, cx - w / 2, cy - h / 2, w, h, RADIUS.pill);
  g.fill();
}

/** On-field text on its tag: the pill, then the text in color.line, centered on (cx, cy). */
function taggedText(g: CanvasRenderingContext2D, text: string, cx: number, cy: number, w: number, h: number): void {
  pill(g, cx, cy, w, h);
  g.fillStyle = COLOR.line;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(text, cx, cy);
}

/**
 * Paint weights (DESIGN.md Field), px: yard lines 1 px under `s` = 14 px per yard and 2 px from 14
 * up, goal lines 3 and 4; the boundary band 0.4 yard wide, never under 3 px; yard numbers a 2-yard
 * cap height, never under 24 px. All of it is paint: it follows the field's scale, not the text size.
 */
export const PAINT = { heavyFromS: 14, yardLine: [1, 2], goalLine: [3, 4], boundaryYards: 0.4, boundaryMinPx: 3, numberCapYards: 2, numberMinPx: 24, numberInsetYards: 4 } as const;

/** A yard line's width at scale s (1 or 2 px). */
export const yardLinePx = (s: number): number => PAINT.yardLine[s < PAINT.heavyFromS ? 0 : 1];
/** A goal line's width at scale s (3 or 4 px). */
export const goalLinePx = (s: number): number => PAINT.goalLine[s < PAINT.heavyFromS ? 0 : 1];
/** The boundary band's width at scale s: 0.4 yard, never under 3 px. */
export const boundaryPx = (s: number): number => Math.max(PAINT.boundaryMinPx, PAINT.boundaryYards * s);
/** field.yardNumber: display 700 at a 2-yard cap height (2 * s / 0.70), never under 24 px. */
export const yardNumberPx = (s: number): number => Math.round(Math.max(PAINT.numberMinPx, (PAINT.numberCapYards * s) / CAP_HEIGHT_EM));

/**
 * The field, back to front (DESIGN.md Field, paint order): margin, stripes, end zones, midfield name,
 * hash marks, yard lines and numbers, boundary, goal posts, end zone names, the line of scrimmage and
 * the first-down line. Everything here is paint and follows the field's scale, never `textScale`
 * (the text-size setting), which the signature keeps for its callers.
 */
export function drawField(g: CanvasRenderingContext2D, v: View, scene: FieldScene, textScale: number): void {
  void textScale;
  const turn = v.turn ?? 0;
  if (turn === 0) paintField(g, v, scene, 0);
  else withTurn(g, v, (pv) => paintField(g, pv, scene, turn));
}

/**
 * drawField in the portrait frame. `turn` (the canvas's quarter turn, 0 for the game) only changes
 * how text sits (booth spec Decision 5): under a turn the yard numbers and the midfield name read
 * upright on the screen, each yard line breaks for the number's height plus 6 px, and each end zone
 * name runs along its end zone with its baseline toward the goal line.
 */
function paintField(g: CanvasRenderingContext2D, v: View, scene: FieldScene, turn: number): void {
  const ez = scene.endZoneYards;
  const W = FIELD_WIDTH_YARDS * v.s;
  // Transparent outside the column: the stage shows from CSS. The column casts no shadow: the
  // boundary band and the grass against the dark are its edge.
  g.clearRect(0, 0, v.width, v.height);
  shadow(g, NO_SHADOW);
  g.fillStyle = COLOR.sideline;
  g.fillRect(v.ox, 0, v.columnWidth, v.height);
  // End zones: flat team.<id>.endZone (turf when no team is known).
  g.fillStyle = scene.endZones?.top ?? COLOR.turf;
  g.fillRect(X(v, 0), Y(v, 100 + ez), W, ez * v.s);
  g.fillStyle = scene.endZones?.bottom ?? COLOR.turf;
  g.fillRect(X(v, 0), Y(v, 0), W, ez * v.s);
  // Mowing stripes: 5-yard bands, turf at each goal line, alternating toward the 50 (so the 50
  // sits between two matching bands). Each band is one flat color: no light, shade or vignette.
  for (let y = 0; y < 100; y += 5) {
    const k = y < 50 ? y / 5 : (95 - y) / 5;
    g.fillStyle = k % 2 === 0 ? COLOR.turf : COLOR.turfStripe;
    g.fillRect(X(v, 0), Y(v, y + 5), W, 5 * v.s);
  }
  // field.midfield: the home name at the 50, mown in darker than the grass, under every line and number (they run over it).
  if (scene.homeName !== undefined && scene.homeName !== "") {
    const text = scene.homeName.toUpperCase();
    const px = fitDisplayPx(g, text, MIDFIELD.capYards * v.s, MIDFIELD.maxWidthYards * v.s, MIDFIELD.spacingEm);
    g.fillStyle = COLOR.midfieldPaint;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    if (turn === 0) g.fillText(text, X(v, MID_X), Y(v, 50) + (px * CAP_HEIGHT_EM) / 2);
    else turnedText(g, text, X(v, MID_X), Y(v, 50), turn, 0, (px * CAP_HEIGHT_EM) / 2);
    setSpacing(g, 0);
  }
  // Hash marks: a 1-yard tick each yard, two columns at the NFL hash positions.
  const hashIn = (70 * 12 + 9) / 36;
  g.strokeStyle = COLOR.hash;
  g.lineWidth = 1;
  g.lineCap = "butt";
  g.beginPath();
  for (let y = 1; y < 100; y++) {
    if (y % 5 === 0) continue;
    for (const hx of [hashIn, FIELD_WIDTH_YARDS - hashIn]) {
      g.moveTo(X(v, hx - 0.5), crisp(Y(v, y)));
      g.lineTo(X(v, hx + 0.5), crisp(Y(v, y)));
    }
  }
  g.stroke();
  // Yard lines every 5, full white, 1 px under s 14 and 2 px from 14 up; goal lines 3 and 4 px. Yard
  // numbers every 10 at a 2-yard cap height, with the line broken behind the digits (no box: a box
  // would cut across two stripes).
  const numberPx = yardNumberPx(v.s);
  const lineW = yardLinePx(v.s);
  g.font = `700 ${numberPx}px ${FONT_DISPLAY}`;
  g.textAlign = "center";
  // Turned, the digits are centered on their line by their cap height (alphabetic, half a cap down).
  g.textBaseline = turn === 0 ? "middle" : "alphabetic";
  g.strokeStyle = COLOR.line;
  g.fillStyle = COLOR.line;
  const numberCap = numberPx * CAP_HEIGHT_EM;
  for (let y = 0; y <= 100; y += 5) {
    const goal = y === 0 || y === 100;
    const numbered = y % 10 === 0 && !goal;
    const label = String(y <= 50 ? y : 100 - y);
    // The break runs along the line: the number's width, or turned, its height (upright on the screen).
    const gap = numbered ? (turn === 0 ? g.measureText(label).width : numberCap) + 6 : 0;
    // A 1 px line on a half pixel stays sharp; even widths sit on whole pixels.
    const ly = goal ? Y(v, y) : lineW % 2 === 0 ? Math.round(Y(v, y)) : crisp(Y(v, y));
    g.lineWidth = goal ? goalLinePx(v.s) : lineW;
    g.beginPath();
    if (numbered) {
      const [l, r] = [X(v, PAINT.numberInsetYards), X(v, FIELD_WIDTH_YARDS - PAINT.numberInsetYards)];
      g.moveTo(X(v, 0), ly);
      g.lineTo(l - gap / 2, ly);
      g.moveTo(l + gap / 2, ly);
      g.lineTo(r - gap / 2, ly);
      g.moveTo(r + gap / 2, ly);
      g.lineTo(X(v, FIELD_WIDTH_YARDS), ly);
    } else {
      g.moveTo(X(v, 0), ly);
      g.lineTo(X(v, FIELD_WIDTH_YARDS), ly);
    }
    g.stroke();
    if (numbered)
      for (const nx of [PAINT.numberInsetYards, FIELD_WIDTH_YARDS - PAINT.numberInsetYards]) {
        if (turn === 0) g.fillText(label, X(v, nx), Y(v, y));
        else turnedText(g, label, X(v, nx), Y(v, y), turn, 0, numberCap / 2);
      }
  }
  // Boundary: a color.line band outside the sidelines and end lines, its inner edge on the line,
  // drawn inside the margin (a stroke centered half its width outside the field's rectangle).
  const bw = boundaryPx(v.s);
  g.lineWidth = bw;
  g.lineJoin = "miter";
  g.strokeRect(X(v, 0) - bw / 2, Y(v, 100 + ez) - bw / 2, W + bw, (100 + 2 * ez) * v.s + bw);
  // Goal posts on each end line, seen from above: crossbar 18 ft 6 in, a dot for each upright.
  // Departs from DESIGN.md's literal sizes (2 px crossbar, 4 px dots, no casing) so the posts read
  // against the 3 px white end line: the crossbar is 2 px line over a 4 px outlineDark casing and
  // each upright a radius-4 line dot with a 1.5 px outlineDark ring. Round caps (DESIGN.md Field).
  const half = (18.5 / 3) / 2;
  g.lineCap = "round";
  for (const ey of [100 + ez, -ez]) {
    for (const [style, width] of [[COLOR.outlineDark, 4], [COLOR.line, 2]] as const) {
      g.strokeStyle = style;
      g.lineWidth = width;
      g.beginPath();
      g.moveTo(X(v, MID_X - half), Y(v, ey));
      g.lineTo(X(v, MID_X + half), Y(v, ey));
      g.stroke();
    }
    g.strokeStyle = COLOR.outlineDark;
    g.lineWidth = 1.5;
    for (const ux of [MID_X - half, MID_X + half]) {
      g.beginPath();
      g.arc(X(v, ux), Y(v, ey), 4, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  }
  // End zone names, upright, display 700 caps, sized to fill the end zone: a 5-yard cap height or
  // 0.8 of the field's width, whichever is smaller, never under 28 px; centered in the end zone.
  g.fillStyle = COLOR.line;
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  for (const [name, cy] of [[scene.topName, 100 + ez / 2], [scene.bottomName, -ez / 2]] as const) {
    if (name === "") continue;
    const text = name.toUpperCase();
    const px = Math.max(ENDZONE.minPx, fitDisplayPx(g, text, ENDZONE.capYards * v.s, ENDZONE.widthShare * W, ENDZONE.spacingEm));
    if (px === ENDZONE.minPx) setDisplay(g, px, ENDZONE.spacingEm);
    if (turn === 0) g.fillText(text, X(v, MID_X), Y(v, cy) + (px * CAP_HEIGHT_EM) / 2);
    else {
      // Turned: the end zone on the screen's left reads bottom to top, the right one top to bottom.
      const onLeft = (turn === 90) === cy < 0;
      turnedText(g, text, X(v, MID_X), Y(v, cy), turn, onLeft ? -90 : 90, (px * CAP_HEIGHT_EM) / 2);
    }
  }
  setSpacing(g, 0);
  g.textBaseline = "middle";
  if (scene.lines !== false) {
    // field.scrimmageLine: solid color.los (white) 3 px over a 5 px outlineDark casing (1 px each side), round caps.
    casedLine(g, v, scene.los, COLOR.los);
    // First-down line: solid signal 3 px over a 5 px outlineDark casing (1 px each side), round caps.
    if (scene.firstDown !== null && scene.firstDown < 100) casedLine(g, v, scene.firstDown, COLOR.signal);
  }
  g.lineCap = "butt";
}

/** A sideline-to-sideline line: a 3 px core over a 5 px color.outlineDark casing, round caps. */
function casedLine(g: CanvasRenderingContext2D, v: View, y: number, core: string): void {
  g.lineCap = "round";
  for (const [style, width] of [[COLOR.outlineDark, 5], [core, 3]] as const) {
    g.strokeStyle = style;
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(X(v, 0), Y(v, y));
    g.lineTo(X(v, FIELD_WIDTH_YARDS), Y(v, y));
    g.stroke();
  }
}

/** Barlow Condensed's cap height in em: assumed 0.70 until it is measured at intake (DESIGN.md Still open). */
export const CAP_HEIGHT_EM = 0.7;

/** field.endzone names (DESIGN.md Field): a 5-yard cap height, at most 0.8 of the width, never under 28 px, 0.06em. */
export const ENDZONE = { capYards: 5, widthShare: 0.8, minPx: 28, spacingEm: 0.06 } as const;

/** field.midfield (DESIGN.md Field): a 3-yard cap height, shrunk to fit 30 yards, 0.04em. */
export const MIDFIELD = { capYards: 3, maxWidthYards: 30, spacingEm: 0.04 } as const;

function setSpacing(g: CanvasRenderingContext2D, em: number): void {
  if ("letterSpacing" in g) g.letterSpacing = em === 0 ? "0px" : `${em}em`;
}

function setDisplay(g: CanvasRenderingContext2D, px: number, spacingEm: number): void {
  g.font = `700 ${px}px ${FONT_DISPLAY}`;
  setSpacing(g, spacingEm);
}

/**
 * The display 700 size, px, at which `text` has a cap height of `capPx`, shrunk until it is no
 * wider than `maxW` (letter-spacing included). Leaves g.font and the spacing set to that size.
 */
export function fitDisplayPx(g: CanvasRenderingContext2D, text: string, capPx: number, maxW: number, spacingEm: number): number {
  const ref = 100;
  setDisplay(g, ref, spacingEm);
  let w = g.measureText(text).width;
  // Where the canvas has no letterSpacing, size as if it had: the text then draws a little narrower.
  if (!("letterSpacing" in g)) w += text.length * spacingEm * ref;
  const px = Math.max(1, Math.floor(Math.min(capPx / CAP_HEIGHT_EM, w > 0 ? (ref * maxW) / w : Infinity)));
  setDisplay(g, px, spacingEm);
  return px;
}

/**
 * Path geometry, px (DESIGN.md Marks, Paths): side is told by weight and end cap, never
 * by dashes. Offense routes and blocks: 3 px fill over 5.5 px ring, an arrowhead of two 8 px
 * strokes at 30 degrees or a 10 px tick. Defense: 2 px over 4 px, ending in a 6 px dot with a
 * 1.5 px ring. Preview zone edges: 1.5 px fill over 3 px ring.
 */
export const PATH = {
  offense: { fill: 3, ring: 5.5 },
  defense: { fill: 2, ring: 4 },
  zone: { fill: 1.5, ring: 3 },
  arrowPx: 8,
  arrowRad: Math.PI / 6,
  tickPx: 10,
  dotPx: 6,
  dotRing: 1.5,
} as const;

type Weight = { readonly fill: number; readonly ring: number };

/** Path strokes: the ring color at the ring weight, then the fill at the fill weight, round caps and joins. */
function inked(g: CanvasRenderingContext2D, ink: FieldInk, side: "O" | "X", w: Weight, draw: () => void): void {
  const s = ink[side];
  g.lineCap = "round";
  g.lineJoin = "round";
  if (s.ring !== null) {
    g.strokeStyle = s.ring;
    g.lineWidth = w.ring;
    draw();
  }
  g.strokeStyle = s.fill;
  g.lineWidth = w.fill;
  draw();
}

function polyline(g: CanvasRenderingContext2D, v: View, pts: readonly { x: number; y: number }[]): void {
  g.beginPath();
  pts.forEach((p, i) => (i === 0 ? g.moveTo(X(v, p.x), Y(v, p.y)) : g.lineTo(X(v, p.x), Y(v, p.y))));
  g.stroke();
}

function arrowhead(g: CanvasRenderingContext2D, v: View, a: { x: number; y: number }, b: { x: number; y: number }): void {
  const ang = Math.atan2(Y(v, b.y) - Y(v, a.y), X(v, b.x) - X(v, a.x));
  const len = PATH.arrowPx;
  g.beginPath();
  g.moveTo(X(v, b.x), Y(v, b.y));
  g.lineTo(X(v, b.x) - len * Math.cos(ang - PATH.arrowRad), Y(v, b.y) - len * Math.sin(ang - PATH.arrowRad));
  g.moveTo(X(v, b.x), Y(v, b.y));
  g.lineTo(X(v, b.x) - len * Math.cos(ang + PATH.arrowRad), Y(v, b.y) - len * Math.sin(ang + PATH.arrowRad));
  g.stroke();
}

/** A defense path's end: a filled dot 6 px across in the fill, its 1.5 px ring's outer edge at 3 px. */
function endDot(g: CanvasRenderingContext2D, s: SideInk, cx: number, cy: number): void {
  const rr = PATH.dotPx / 2 - (s.ring === null ? 0 : PATH.dotRing / 2);
  g.fillStyle = s.fill;
  g.beginPath();
  g.arc(cx, cy, rr, 0, Math.PI * 2);
  g.fill();
  if (s.ring !== null) {
    g.strokeStyle = s.ring;
    g.lineWidth = PATH.dotRing;
    g.stroke();
  }
}

/** path.block: a 10 px tick across the end of a lineman's path. */
function blockTick(g: CanvasRenderingContext2D, v: View, a: { x: number; y: number }, b: { x: number; y: number }): void {
  const ang = Math.atan2(Y(v, b.y) - Y(v, a.y), X(v, b.x) - X(v, a.x)) + Math.PI / 2;
  const half = PATH.tickPx / 2;
  g.beginPath();
  g.moveTo(X(v, b.x) - half * Math.cos(ang), Y(v, b.y) - half * Math.sin(ang));
  g.lineTo(X(v, b.x) + half * Math.cos(ang), Y(v, b.y) + half * Math.sin(ang));
  g.stroke();
}

/**
 * One mark (DESIGN.md Marks): a filled disc for O, a rounded X for D, each ringed, with shadow.mark.
 * `shadowed` false (the clipboard's paper, marker ink): no shadow on the disc or the X's ring pass.
 */
export function drawMark(g: CanvasRenderingContext2D, side: "O" | "X", s: SideInk, cx: number, cy: number, r: number, shadowed = true): void {
  if (side === "O") {
    const rr = Math.max(0.5, r - 0.75);
    shadow(g, shadowed ? SHADOW.mark : NO_SHADOW);
    g.fillStyle = s.fill;
    g.beginPath();
    g.arc(cx, cy, rr, 0, Math.PI * 2);
    g.fill();
    shadow(g, NO_SHADOW);
    if (s.ring !== null) {
      g.strokeStyle = s.ring;
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(cx, cy, rr, 0, Math.PI * 2);
      g.stroke();
    }
    return;
  }
  const k = (r - 1) * Math.SQRT1_2 * 1.2;
  const cross = (): void => {
    g.beginPath();
    g.moveTo(cx - k, cy - k);
    g.lineTo(cx + k, cy + k);
    g.moveTo(cx + k, cy - k);
    g.lineTo(cx - k, cy + k);
    g.stroke();
  };
  g.lineCap = "round";
  if (s.ring !== null) {
    shadow(g, shadowed ? SHADOW.mark : NO_SHADOW);
    g.strokeStyle = s.ring;
    g.lineWidth = 6;
    cross();
    shadow(g, NO_SHADOW);
  }
  g.strokeStyle = s.fill;
  g.lineWidth = 3.5;
  cross();
}

/** field.downTag (DESIGN.md Field): display 700 16 px caps on a 22 px pill, 8 px padding, 4 px above the line, 1 yard in. */
export const DOWN_TAG = { px: 16, extraH: 6, padX: 8, gapPx: 4, insetYards: 1 } as const;

/** Half the cased line's width (5 px): the tag's gap is from the casing's edge. */
const LINE_HALF = 2.5;

/** The down tag's opacity at t: 0 before the set, 1 in the set phase, fading to 0 over `fadeMs` from the snap. */
export function downTagAlpha(tl: Pick<Timeline, "setAt" | "snapAt">, t: number, fadeMs: number): number {
  if (t < tl.setAt) return 0;
  if (t < tl.snapAt) return 1;
  if (fadeMs <= 0) return 0;
  return Math.max(0, 1 - (t - tl.snapAt) / fadeMs);
}

export interface PxBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

const hits = (a: PxBox, b: PxBox): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/** How far above the line of scrimmage's center the down tag's pill reaches, px (drawDownTag's height at `textScale`; downTagBox's place). */
export function downTagReachPx(textScale: number): number {
  return LINE_HALF + DOWN_TAG.gapPx + Math.round(DOWN_TAG.px * textScale) + DOWN_TAG.extraH;
}

/**
 * The down tag's box, canvas px: its bottom 4 px above the line of scrimmage's casing, its left
 * edge 1 yard inside the left sideline; moved right past any yard number it would overlap.
 */
export function downTagBox(v: View, los: number, w: number, h: number, numbers: readonly PxBox[]): PxBox {
  const y1 = Y(v, los) - LINE_HALF - DOWN_TAG.gapPx;
  let x0 = X(v, DOWN_TAG.insetYards);
  for (let k = 0; k <= numbers.length; k++) {
    const box = { x0, y0: y1 - h, x1: x0 + w, y1 };
    const hit = numbers.find((n) => hits(box, n));
    if (hit === undefined) return box;
    x0 = hit.x1 + DOWN_TAG.gapPx;
  }
  return { x0, y0: y1 - h, x1: x0 + w, y1 };
}

/** The yard numbers' boxes as drawField paints them (the same font, centered on their lines). */
function yardNumberBoxes(g: CanvasRenderingContext2D, v: View): PxBox[] {
  const px = yardNumberPx(v.s);
  g.font = `700 ${px}px ${FONT_DISPLAY}`;
  const out: PxBox[] = [];
  for (let y = 10; y <= 90; y += 10) {
    const label = String(y <= 50 ? y : 100 - y);
    const w = g.measureText(label).width;
    for (const nx of [PAINT.numberInsetYards, FIELD_WIDTH_YARDS - PAINT.numberInsetYards]) out.push({ x0: X(v, nx) - w / 2, y0: Y(v, y) - px / 2, x1: X(v, nx) + w / 2, y1: Y(v, y) + px / 2 });
  }
  return out;
}

function drawDownTag(g: CanvasRenderingContext2D, v: View, los: number, text: string, textScale: number, alpha: number): void {
  const numbers = yardNumberBoxes(g, v);
  const px = Math.round(DOWN_TAG.px * textScale);
  const h = px + DOWN_TAG.extraH;
  const caps = text.toUpperCase();
  g.font = `700 ${px}px ${FONT_DISPLAY}`;
  const w = g.measureText(caps).width + 2 * DOWN_TAG.padX;
  const box = downTagBox(v, los, w, h, numbers);
  g.globalAlpha = alpha;
  taggedText(g, caps, (box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, w, h);
  g.globalAlpha = 1;
}

/**
 * fx.carrierTrail (DESIGN.md Marks): the last 0.5 s of travel (timeline ms scale with the speed),
 * at most 8 yards, `markPx * 0.45` wide at the head. Sampled 16 times; the ball counts as stopped
 * under 0.0075 yd per 15 ms step (0.5 yd/s).
 */
export const TRAIL = { windowMs: 500, maxYards: 8, widthMark: 0.45, samples: 16, stepMs: 15, stillYards: 0.0075 } as const;

/**
 * The trail's points, head first, in field yards: the last `windowMs` of the ball's travel (the
 * carrier, or the ball in flight), at most `maxYards` long. `f` (1 to 0) shrinks its length and
 * width over `fadeMs` once the ball stops. Null before the snap, at and after the whistle, and
 * when there is nothing to draw.
 */

export function carrierTrail(tl: Pick<Timeline, "ball" | "snapAt" | "liveEnd">, t: number, windowMs: number, maxYards: number, fadeMs: number): { readonly pts: P[]; readonly f: number } | null {
  if (t <= tl.snapAt || t >= tl.liveEnd || windowMs <= 0) return null;
  // How long the ball has been still (under TRAIL.stillYards a step), up to fadeMs.
  let still = 0;
  while (still < fadeMs) {
    const a = at(tl.ball, t - still - TRAIL.stepMs);
    const b = at(tl.ball, t - still);
    if (Math.hypot(a.x - b.x, a.y - b.y) > TRAIL.stillYards) break;
    still += TRAIL.stepMs;
  }
  const f = fadeMs > 0 ? Math.max(0, 1 - still / fadeMs) : still > 0 ? 0 : 1;
  if (f <= 0) return null;
  const t0 = Math.max(tl.snapAt, t - windowMs);
  const limit = maxYards;
  const pts: P[] = [at(tl.ball, t)];
  let len = 0;
  for (let i = 1; i <= TRAIL.samples && len < limit; i++) {
    const p = at(tl.ball, t - ((t - t0) * i) / TRAIL.samples);
    const q = pts[pts.length - 1] as P;
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < 1e-6) continue;
    if (len + d > limit) {
      const k = (limit - len) / d;
      pts.push({ x: q.x + (p.x - q.x) * k, y: q.y + (p.y - q.y) * k });
      len = limit;
      break;
    }
    pts.push(p);
    len += d;
  }
  // Shrinking after a stop: keep the first f of the streak (its width scales by f when drawn).
  if (f < 1) {
    const keep = len * f;
    const cut: P[] = [pts[0] as P];
    let run = 0;
    for (let i = 1; i < pts.length; i++) {
      const q = pts[i - 1] as P;
      const p = pts[i] as P;
      const d = Math.hypot(p.x - q.x, p.y - q.y);
      if (run + d >= keep) {
        const k = d === 0 ? 0 : (keep - run) / d;
        cut.push({ x: q.x + (p.x - q.x) * k, y: q.y + (p.y - q.y) * k });
        run = keep;
        break;
      }
      cut.push(p);
      run += d;
    }
    if (run < 0.05) return null;
    return { pts: cut, f };
  }
  if (len < 0.05) return null;
  return { pts, f };
}

/**
 * The trail as a tapered streak: `headPx * f` wide at the carrier to 0 at the tail, one flat fill of
 * color.trail along its whole length. The taper is the only thing that fades it (No gradients).
 */
function drawTrail(g: CanvasRenderingContext2D, v: View, tr: { readonly pts: readonly P[]; readonly f: number }, headPx: number): void {
  const c = tr.pts.map((p) => ({ x: X(v, p.x), y: Y(v, p.y) }));
  const head = c[0];
  const tail = c[c.length - 1];
  if (head === undefined || tail === undefined || c.length < 2) return;
  const arc = [0];
  for (let i = 1; i < c.length; i++) arc.push((arc[i - 1] as number) + Math.hypot((c[i] as P).x - (c[i - 1] as P).x, (c[i] as P).y - (c[i - 1] as P).y));
  const total = arc[arc.length - 1] as number;
  if (total <= 0) return;
  const left: P[] = [];
  const right: P[] = [];
  for (let i = 0; i < c.length; i++) {
    const a = c[Math.max(0, i - 1)] as P;
    const b = c[Math.min(c.length - 1, i + 1)] as P;
    const dl = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / dl;
    const ny = (b.x - a.x) / dl;
    const half = (headPx * tr.f * (1 - (arc[i] as number) / total)) / 2;
    const p = c[i] as P;
    left.push({ x: p.x + nx * half, y: p.y + ny * half });
    right.push({ x: p.x - nx * half, y: p.y - ny * half });
  }
  g.fillStyle = COLOR.trail;
  g.beginPath();
  [...left, ...right.reverse()].forEach((p, i) => (i === 0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y)));
  g.closePath();
  g.fill();
}

/** field.huddleLabel's text (usability pass U6). */
export const HUDDLE_LABEL = "Huddle";

/** Tag sizes (DESIGN.md Marks): mark labels 14 px tall, 2 px padding; other tags 18 px tall, 6 px padding (at text scale 1). */
export const TAG = { labelPadX: 2, labelExtraH: 2, wordPadX: 6, wordExtraH: 4 } as const;

/** A mark's position on the canvas at t, for hit-testing a hover (the player card). */
export function markPositions(v: View, tl: Timeline, t: number): { id: string; x: number; y: number }[] {
  return tl.marks.filter((m) => !m.playerId.startsWith("huddle:") && !m.playerId.startsWith("own:")).map((m) => {
    const p = at(m.keys, t);
    return { id: m.playerId, x: X(v, p.x), y: Y(v, p.y) };
  });
}


/**
 * Paths in path style (DESIGN.md Marks, Paths), from pathPrimitives or the splash: each over its
 * ring, offense 3 over 5.5 px, defense 2 over 4 px, with its end cap (arrowhead, block tick or dot).
 * Preview art (`faint`) draws at `routeAlpha` times its fade; everything at `alpha` (the main menu
 * loop's fade, 1 in a game). Kick trail pieces are drawn elsewhere.
 */
export function drawPaths(g: CanvasRenderingContext2D, v: View, prims: readonly PathPrim[], ink: FieldInk, routeAlpha: number, alpha = 1): void {
  for (const p of prims) {
    if (p.trail === true) continue;
    g.globalAlpha = alpha * (p.faint ? routeAlpha * p.fade : 1);
    const a = p.points[p.points.length - 2];
    const b = p.points[p.points.length - 1];
    inked(g, ink, p.side, p.side === "O" ? PATH.offense : PATH.defense, () => {
      polyline(g, v, p.points);
      if (a !== undefined && b !== undefined) {
        if (p.end === "block") blockTick(g, v, a, b);
        else if (p.end === "arrow") arrowhead(g, v, a, b);
      }
    });
    if (p.end === "dot" && b !== undefined) endDot(g, ink[p.side], X(v, b.x), Y(v, b.y));
    g.globalAlpha = 1;
  }
}

/** path.ball: the ball's flight from `a` to `b`, dotted color.line 2 px (dash 2, gap 5); the caller sets round caps. `color`: the clipboard's paper draws it in color.ink. */
export function drawBallFlight(g: CanvasRenderingContext2D, v: View, a: P, b: P, color: string = COLOR.line): void {
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.setLineDash([2, 5]);
  polyline(g, v, [a, b]);
  g.setLineDash([]);
}

/** What a frame drew that a pointer can hit beyond the marks: the standout plate (a tap opens his card). */
export interface FrameDrawn {
  readonly plate: { readonly player: string; readonly box: Box } | null;
}

/**
 * fx.hit (docs/specs/m2-in-game-fun.md C4, DESIGN.md Play animation): radius 0.6 to 2.2 times markPx,
 * stroke 2 to 1 px, opacity 0.9 to 0, over dur.slow of timeline time, ease.out.
 */
export const HIT_RING = { r0: 0.6, r1: 2.2, w0: 2, w1: 1, a0: 0.9 } as const;

/** One frame of the timeline at time t (ms at 1x). */
export function drawFrame(g: CanvasRenderingContext2D, v: View, tl: Timeline, t: number, o: FrameOpts): FrameDrawn {
  const ink = o.ink ?? NEUTRAL_INK;
  const whistle = t >= tl.liveEnd;
  const r = v.markPx / 2;
  // Wall-clock fades (dur.base) in timeline ms at the current speed.
  const fadeMs = DUR.base * (o.live?.speed ?? 1);
  // The preview art's zones and depth bands sit under everything else, faint; after the snap the
  // whole preview fades out over dur.base (the drawn paths take over only in a replay with Paths on).
  const fade = tl.preview === null ? 0 : previewFade(tl, t, fadeMs);
  if (fade > 0 && tl.preview !== null) {
    // Bands and zones: color.zoneFill (darker than the grass) times the preview strength.
    g.globalAlpha = o.routeAlpha * fade;
    g.fillStyle = COLOR.zoneFill;
    for (const b of tl.preview.bands) g.fillRect(X(v, 0), Y(v, b.y1), FIELD_WIDTH_YARDS * v.s, (b.y1 - b.y0) * v.s);
    for (const z of tl.preview.zones) g.fillRect(X(v, Math.min(z.x0, z.x1)), Y(v, Math.max(z.y0, z.y1)), Math.abs(z.x1 - z.x0) * v.s, Math.abs(z.y1 - z.y0) * v.s);
    // Zone edges solid (1.5 px fill over 3 px ring), tethers at the defense weight and the generic
    // offense circle at the offense weight, each over its ring.
    g.globalAlpha = o.routeAlpha * fade;
    for (const z of tl.preview.zones) {
      inked(g, ink, "X", PATH.zone, () => g.strokeRect(X(v, Math.min(z.x0, z.x1)), Y(v, Math.max(z.y0, z.y1)), Math.abs(z.x1 - z.x0) * v.s, Math.abs(z.y1 - z.y0) * v.s));
    }
    for (const tt of tl.preview.tethers) {
      inked(g, ink, "X", PATH.defense, () => polyline(g, v, [tt.from, tt.to]));
      inked(g, ink, "O", PATH.offense, () => {
        g.beginPath();
        g.arc(X(v, tt.to.x), Y(v, tt.to.y), 4, 0, Math.PI * 2);
        g.stroke();
      });
    }
    g.globalAlpha = 1;
  }
  // field.downTag: on the line of scrimmage in the set phase, fading out over dur.base at the snap.
  const tagAlpha = downTagAlpha(tl, t, fadeMs);
  if (o.downTag !== undefined && o.downTag !== "" && tagAlpha > 0) drawDownTag(g, v, tl.los, o.downTag, o.textScale, tagAlpha);
  // Paths (pure: marks.pathPrimitives), each drawn on behind its mark and stopping at its edge, only
  // in a replay with Paths on (o.paths).
  const prims = pathPrimitives(tl, t, (r + 1) / v.s, fadeMs, o.paths === true);
  // Kick trails (Q4): a kickoff can have about 2,000 pieces in a frame, so they are stroked as one
  // path per side and alpha step (the alpha rounded to TRAIL_ALPHA_STEPS), under every other path.
  const buckets = new Map<string, { side: "O" | "X"; alpha: number; pieces: (typeof prims)[number][] }>();
  for (const p of prims) {
    if (p.trail !== true) continue;
    const alpha = Math.round(p.fade * TRAIL_ALPHA_STEPS) / TRAIL_ALPHA_STEPS;
    if (alpha <= 0) continue;
    const k = `${p.side}${alpha}`;
    const b = buckets.get(k) ?? { side: p.side, alpha, pieces: [] };
    b.pieces.push(p);
    buckets.set(k, b);
  }
  // Faintest first, O before X at one alpha: a deterministic draw order (review N-a).
  for (const b of [...buckets.values()].sort((p, q) => p.alpha - q.alpha || (p.side < q.side ? -1 : p.side > q.side ? 1 : 0))) {
    g.globalAlpha = b.alpha;
    inked(g, ink, b.side, b.side === "O" ? PATH.offense : PATH.defense, () => {
      g.beginPath();
      for (const p of b.pieces) p.points.forEach((q, i) => (i === 0 ? g.moveTo(X(v, q.x), Y(v, q.y)) : g.lineTo(X(v, q.x), Y(v, q.y))));
      g.stroke();
    });
    g.globalAlpha = 1;
  }
  drawPaths(g, v, prims, ink, o.routeAlpha);
  // The ball's flight, dotted white, round caps: the only dotted line on the field.
  g.lineCap = "round";
  for (const p of tl.paths) {
    if (p.kind !== "ball" || t < p.start) continue;
    const a = p.points[0];
    const b = p.points[p.points.length - 1];
    if (a === undefined || b === undefined) continue;
    const f = Math.min(1, (t - p.start) / Math.max(1, p.end - p.start));
    drawBallFlight(g, v, a, { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  }
  // fx.carrierTrail: above the paths, under every mark, label and the ball; live play only.
  if (o.live !== undefined) {
    const tr = carrierTrail(tl, t, TRAIL.windowMs * o.live.speed, TRAIL.maxYards, fadeMs);
    if (tr !== null) drawTrail(g, v, tr, v.markPx * TRAIL.widthMark);
  }
  drawPlayers(g, v, tl, t, o, ink);
  // fx.hit: after the marks, before the ball and every label. Its clock is the timeline's, so the same
  // t draws the same ring live, on a scrub and in a replay (C4). Never under reduced motion; Skip draws
  // no frame before the whistle, and every ring ends by liveEnd.
  if (o.reducedMotion !== true) for (const h of tl.hits ?? []) if (t >= h.t && t < h.t + DUR.slow) drawHit(g, v, h.at, (t - h.t) / DUR.slow);
  g.lineCap = "butt";
  // Mark labels: all at the set, named players during the live play, all at the whistle; the side
  // still in its huddle shows none until the set. One label per mark on a tag pill: the overall,
  // or the jersey number (Joseph, 2026-11-14).
  const numberPx = Math.round(12 * o.textScale);
  const pillH = numberPx + TAG.labelExtraH;
  g.font = `600 ${numberPx}px ${FONT_UI}`;
  g.textAlign = "center";
  for (const b of markLabels(g, v, tl, t, o, numberPx)) taggedText(g, b.text, b.x, b.y, b.w, pillH);
  // field.huddleLabel: "Huddle" on a tag beside their horseshoe, only in a still Calling frame (in a
  // timeline the huddle breaks within the line-up, so it needs no label).
  const wordPx = Math.round(14 * o.textScale);
  const wordH = wordPx + TAG.wordExtraH;
  const huddle = tl.setAt === Infinity ? tl.marks.filter((m) => m.huddle) : [];
  if (huddle.length > 0) {
    const toPx = (m: (typeof tl.marks)[number]): { x: number; y: number } => {
      const p = at(m.keys, t);
      return { x: X(v, p.x), y: Y(v, p.y) };
    };
    g.font = `600 ${wordPx}px ${FONT_UI}`;
    // Clear of the line of scrimmage, the line to gain, the goal lines and every mark: the pill's box.
    const lines = [tl.los, ...(tl.firstDown === null ? [] : [tl.firstDown]), 0, 100].map((y) => Y(v, y));
    const w = g.measureText(HUDDLE_LABEL).width + 2 * TAG.wordPadX;
    const spot = placeHuddleLabel(huddle.map(toPx), tl.marks.map(toPx), lines, { w, h: wordH, markPx: v.markPx, yardPx: v.s, left: X(v, 0), right: X(v, FIELD_WIDTH_YARDS) });
    if (spot !== null) taggedText(g, HUDDLE_LABEL, spot.x, spot.y, w, wordH);
  }
  // fx.flag: a 12 px signal square, radius 3, 2 px outlineDark outline, at the spot, plus its tag.
  for (const f of tl.flags) {
    if (t < f.t) continue;
    const fx = X(v, f.at.x);
    const fy = Y(v, f.at.y);
    g.fillStyle = COLOR.signal;
    g.strokeStyle = COLOR.outlineDark;
    g.lineWidth = 2;
    roundedPath(g, fx - 6, fy - 6, 12, 12, 3);
    g.fill();
    g.stroke();
    g.font = `600 ${wordPx}px ${FONT_UI}`;
    const w = g.measureText(f.text).width + 2 * TAG.wordPadX;
    taggedText(g, f.text, fx + 10 + w / 2, fy, w, wordH);
  }
  // The play's labels ("No good", "Fumble", "Touchback"): on-field tags above their spot. The
  // Broadcast toast is retired; the score words a moment banner says are drawn there instead.
  const banner = o.moment?.moment.banner ?? null;
  g.font = `600 ${wordPx}px ${FONT_UI}`;
  for (const l of eventLabels(g, v, tl, t, banner, wordPx)) taggedText(g, l.text, l.x, l.y, l.w, wordH);
  // fx.firstDown, fx.stop and fx.bigPlay: chips beside the ball's final spot, from the whistle (never with a banner).
  const chips = o.moment !== undefined && banner === null && whistle && o.moment.bt >= 0 ? drawChips(g, v, tl, o.moment, o.textScale) : [];
  // The ball, always on top; its size shows its height in flight. Held from the snap on, it sits on
  // the torso below the helmet (the held ball, lead 2026-12-14): its path is unchanged, only drawn lower.
  const b = at(tl.ball, t);
  const share = ballHeldShare(tl, t, (o.players ?? STILL_POSES).throwHoldMs);
  drawBall(g, v, b.x, b.y, scaleAt(tl.ballScale, t), undefined, share === 0 ? 0 : ballHeldDropPx(v.markPx, o.pixelRatio ?? 1) * share);
  // moment.standout: the plate beside the standout's mark, after the chips and before the banner.
  const bannerUp = o.moment !== undefined && banner !== null && whistle && o.moment.bt >= 0 ? bannerRect(g, v, tl, o.moment, banner) : null;
  const plate = whistle ? drawPlate(g, v, tl, o, chips, bannerUp) : null;
  // fx.score and fx.turnover: the moment banner, after the whistle, on the half away from the ball.
  if (o.moment !== undefined && banner !== null && bannerUp !== null) drawBanner(g, o.moment, banner, bannerUp);
  return { plate };
}

/** A mark's number tag as drawn: its text and center, canvas px, and its pill's width. */
interface TagAt {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
}

/**
 * The marks' number tags at t: all at the set, named players during the live play, all at the whistle;
 * the side still in its huddle shows none until the set. One label per mark on a tag pill: the
 * overall, or the jersey number (Joseph, 2026-11-14). Leaves g.font at the tags' size.
 */
function markLabels(g: CanvasRenderingContext2D, v: View, tl: Timeline, t: number, o: FrameOpts, numberPx: number): TagAt[] {
  g.font = `600 ${numberPx}px ${FONT_UI}`;
  const whistle = t >= tl.liveEnd;
  const phase = t < tl.setAt ? "lineup" : t < tl.snapAt ? "set" : whistle ? "whistle" : "live";
  const labelW = (text: string): number => g.measureText(text).width + 2 * TAG.labelPadX;
  const placedMarks: MarkPx[] = tl.marks.flatMap((m) => {
    // Only real players have a label (the huddle and generic slots have no number).
    if (o.numbers[m.playerId] === undefined) return [];
    const label = o.labelContent === "rating" ? o.ratings[m.playerId] : o.numbers[m.playerId];
    if (label === undefined) return [];
    const p = at(m.keys, t);
    const named = tl.involved.includes(m.playerId);
    const name = o.names?.[m.playerId];
    return [{ ...(name === undefined ? {} : { name: { text: name, w: labelW(name) } }), id: m.playerId, side: m.side, x: X(v, p.x), y: Y(v, p.y), ringed: (whistle && tl.rings.includes(m.playerId)) || o.focused === m.playerId, named, number: label, show: numberShown(o.markLabels, phase, named, m.huddle) }];
  });
  // Every label goes through placeNumbers, under offense and above defense, so none covers a figure (P8B23).
  const top = v.window?.top ?? 0;
  const shown = { left: 0, right: v.width, top, bottom: top + (v.window?.height ?? v.height) };
  // The chips come up over the labels at the whistle: his name keeps clear of them.
  let chips: Box[] = [];
  if (o.names !== undefined && whistle && o.moment !== undefined && o.moment.bt >= 0 && o.moment.moment.banner === null) {
    chips = chipLayout(g, v, tl, o.moment.moment, o.textScale).map((c) => c.box);
    g.font = `600 ${numberPx}px ${FONT_UI}`;
  }
  return placeNumbers(placedMarks, v.markPx, numberPx, { ...shown, covered: chips }).map((b) => ({ text: b.number, x: b.x, y: b.y, w: labelW(b.number) }));
}

/**
 * The play's event tags shown at t, centered above their spots (a banner draws its own score words;
 * the standout has his plate, never a "Standout" tag, C1). Leaves g.font at the tags' size.
 */
function eventLabels(g: CanvasRenderingContext2D, v: View, tl: Timeline, t: number, banner: Banner | null, wordPx: number): TagAt[] {
  g.font = `600 ${wordPx}px ${FONT_UI}`;
  const wordH = wordPx + TAG.wordExtraH;
  const r = v.markPx / 2;
  return tl.labels.flatMap((l) => {
    if (t < l.t || l.source === "standout" || (banner !== null && bannerCovers(l.source, l.text))) return [];
    const w = g.measureText(l.text).width + 2 * TAG.wordPadX;
    const lx = Math.min(Math.max(X(v, l.at.x), X(v, -1) + w / 2 + 4), X(v, FIELD_WIDTH_YARDS + 1) - w / 2 - 4);
    return [{ text: l.text, x: lx, y: Y(v, l.at.y) - r - 10 - wordH / 2, w }];
  });
}

/** One hit ring at `f` (0 to 1) of its run: centered on `at`, ease.out, color.line, no shadow. */
function drawHit(g: CanvasRenderingContext2D, v: View, p: P, f: number): void {
  const e = ease(EASE.out, f);
  const radius = v.markPx * (HIT_RING.r0 + (HIT_RING.r1 - HIT_RING.r0) * e);
  shadow(g, NO_SHADOW);
  g.globalAlpha = HIT_RING.a0 * (1 - e);
  g.strokeStyle = COLOR.line;
  g.lineWidth = HIT_RING.w0 + (HIT_RING.w1 - HIT_RING.w0) * e;
  g.beginPath();
  g.arc(X(v, p.x), Y(v, p.y), radius, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 1;
}

/**
 * The players (DESIGN.md Marks, Player; docs/specs/m2-8bit-players.md): each a pixel figure in his
 * team's palette, with nothing under it and no shadow, drawn in screen-y order (top of the screen
 * first, ties by playerId) because 3/4 figures overlap upward. Each player's carrier ring (with
 * glow.carrier) or focus ring comes right after his own figure, so a figure below covers it. The
 * pose and facing come from the timeline and motion.json `players` (poses.ts), never the clock.
 */
function drawPlayers(g: CanvasRenderingContext2D, v: View, tl: Timeline, t: number, o: FrameOpts, ink: FieldInk): void {
  if (tl.marks.length === 0) return;
  const r = v.markPx / 2;
  const whistle = t >= tl.liveEnd;
  const bs = o.pixelRatio ?? 1;
  const k = figureScale(v.markPx, bs);
  const figures = o.figures ?? FIGURES;
  // Every build of both teams is baked on the first frame of a game (before the first snap), then reused.
  const palette = { O: resolvePalette(ink.O), X: resolvePalette(ink.X) };
  const atlas = { O: new Map(BUILDS.map((b) => [b, figures.atlas(palette.O, k, b)])), X: new Map(BUILDS.map((b) => [b, figures.atlas(palette.X, k, b)])) };
  const track = poseTrackFor(tl, o.players ?? STILL_POSES);
  const placed = tl.marks.map((m) => {
    const p = at(m.keys, t);
    return { m, cx: X(v, p.x), cy: Y(v, p.y) };
  });
  placed.sort((a, b) => a.cy - b.cy || (a.m.playerId < b.m.playerId ? -1 : a.m.playerId > b.m.playerId ? 1 : 0));
  // D8's one exception (lead 2026-12-14): from the snap on, the ball's holder, standing or down, is
  // drawn after every other figure, his ring right after him, so a tackler on his spot never covers him.
  const holder = ballHolderAt(tl, t);
  const hi = holder === null ? -1 : placed.findIndex((p) => p.m.playerId === holder);
  if (hi >= 0) placed.push(...placed.splice(hi, 1));
  shadow(g, NO_SHADOW);
  for (const { m, cx, cy } of placed) {
    const a = atlas[m.side].get(buildOf(m.position)) as Atlas;
    blitFigure(g, a, figureCell(a, poseAt(track, m.playerId, t)), cx, cy, bs);
    const carrier = whistle && tl.rings.includes(m.playerId);
    if (carrier || o.focused === m.playerId) {
      if (carrier) shadow(g, SHADOW.carrier);
      g.strokeStyle = COLOR.line;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(cx, cy, r + RING_GAP, 0, Math.PI * 2);
      g.stroke();
      shadow(g, NO_SHADOW);
    }
  }
}

/** The atlas cell for a pose: the down row (head right, then left), or the pose's column in its facing's row. */
function figureCell(a: Parameters<typeof cellOf>[0], p: Pose): { readonly sx: number; readonly sy: number } {
  if (p.cell === "down") return cellOf(a, "down", p.downHead === -1 ? 1 : 0);
  return cellOf(a, p.facing, p.cell);
}

/**
 * The elite pip's center (DESIGN.md Marks, Elite pip; P8B24 as changed by Joseph 2026-12-13): on the
 * footprint's center line, at the figure's left edge when the figure drawn this frame faces E or is
 * down head right (so it never covers the facemask jut or the helmet), else at its right edge. `pose`
 * is the one poseAt gave that frame's blit.
 */
export function pipCenter(x: number, y: number, figurePxCss: number, pose: Pick<Pose, "facing" | "cell" | "downHead">): P {
  const left = pose.cell === "down" ? pose.downHead !== -1 : pose.facing === "E";
  return { x: left ? x - figurePxCss / 2 : x + figurePxCss / 2, y };
}

/**
 * The held ball's drop (DESIGN.md Marks, Ball; spec D9; lead 2026-12-14): its center sits this share
 * of the figure's drawn size below the holder's spot, so its top lands on the chin seam and the
 * helmet, facemask, stripe and jut always show. A constant here, not in motion.json, until Joseph
 * rules on adding keys there (a schema change).
 */
export const BALL_HELD_DROP = 0.23;
/** How long the drop fades in or out when the ball arrives or leaves other than by a throw (snap receipt, catch, fumble), timeline ms (lead 2026-12-14). */
export const BALL_HELD_FADE_MS = 100;

/** The held ball's full drop in CSS px: `BALL_HELD_DROP * figurePx`, on the device pixel (3 px at 14 px and ratio 1). */
export function ballHeldDropPx(markPx: number, bs: number): number {
  return Math.round(BALL_HELD_DROP * figureSizePx(markPx, bs) * bs) / bs;
}

/** Where a hold in `tl.held` ends for drawing: the holder at the whistle keeps the ball to the end (lead 2026-12-14). */
function heldEnd(tl: Pick<Timeline, "liveEnd" | "holder">, h: NonNullable<Timeline["held"]>[number]): number {
  return h.player === tl.holder && h.to >= tl.liveEnd - 1e-6 ? Infinity : h.to;
}

/**
 * Who holds the ball at t for drawing, from `tl.held`, the held drop's source (spec D8 as amended,
 * lead 2026-12-14): the hold that contains t, the later one at a hand-off or catch, so the new holder
 * takes over on that frame. The holder at the whistle keeps it to the end, standing or down. Null
 * before the snap, with the ball in flight or loose, and on a timeline without `held`.
 */
export function ballHolderAt(tl: Pick<Timeline, "held" | "snapAt" | "liveEnd" | "holder">, t: number): string | null {
  if (tl.held === undefined || t < tl.snapAt) return null;
  const eps = 1e-6;
  let best: NonNullable<Timeline["held"]>[number] | undefined;
  for (const h of tl.held) if (t >= h.from - eps && t <= heldEnd(tl, h) + eps && (best === undefined || h.from >= best.from)) best = h;
  return best?.player ?? null;
}

/**
 * How much of the held drop the ball has at t, 0 to 1, from `tl.held` (display only; lead
 * 2026-12-14). A hold fades in at 1 / BALL_HELD_FADE_MS per ms from the share the ball had when it
 * arrived (0 from the snap, a catch or a loose ball; the giver's share on a hand-off, so a hand-off
 * at full drop keeps it). After a hold the share fades from what it had reached to zero: over
 * `throwHoldMs` after the passer's release, at once into a hand-off, else over BALL_HELD_FADE_MS. So
 * it never jumps, however short a hold. The holder at the whistle keeps it to the end. Before the
 * snap, and once the holder is down (`tl.down`), it is 0: the ball sits on the spot.
 */
export function ballHeldShare(tl: Pick<Timeline, "held" | "snapAt" | "liveEnd" | "holder" | "throw" | "down">, t: number, throwHoldMs: number): number {
  const held = tl.held;
  if (held === undefined || t < tl.snapAt || (tl.down !== undefined && t >= tl.down.t)) return 0;
  const eps = 1e-6;
  // The share left after the previous hold, as a function of time (none before the first).
  let after: (u: number) => number = () => 0;
  for (const h of held) {
    if (t < h.from - eps) break;
    const s0 = after(h.from);
    const inside = (u: number): number => Math.min(1, s0 + Math.max(0, u - h.from) / BALL_HELD_FADE_MS);
    const end = heldEnd(tl, h);
    if (t <= end + eps) return inside(t);
    const e = inside(end);
    const handedOn = held.some((p) => p !== h && p.player !== h.player && Math.abs(p.from - end) < eps);
    const thrown = tl.throw !== undefined && tl.throw.player === h.player && Math.abs(tl.throw.t - end) < 1;
    const span = handedOn ? 0 : thrown ? throwHoldMs : BALL_HELD_FADE_MS;
    after = (u) => (u <= end + eps ? e : span <= 0 ? 0 : e * Math.max(0, 1 - (u - end) / span));
  }
  return after(t);
}

/** The figure's drawn size in CSS px for a view and pixel ratio (D4): `14k / bs`. */
export function figureSizePx(markPx: number, bs: number): number {
  return figurePx(figureScale(markPx, bs), bs);
}

/** The figure's drawn width in CSS px (D4, bold pass): `16k / bs` for big, `14k / bs` for mid and slim. The elite pip reads it (P8B24). */
export function figureWidthPx(markPx: number, bs: number, build: Build): number {
  return figurePx(figureScale(markPx, bs), bs, gridWidth(build));
}

/**
 * A moment for the frame (DESIGN.md Moments): what the committed play fired, the team colors of
 * its banner, its wall-clock time and hold, and whether to show the end state at once (reduced
 * motion, Skip, a redraw after the play).
 */
export interface MomentFrame {
  readonly moment: Moment;
  readonly ink: SideInk | null;
  /**
   * Wall-clock ms since the moment began (the whistle, or the committed result when the play was
   * already shown): the banner and chips move on Motion (UI) durations, which never scale with speed.
   */
  readonly bt: number;
  /** Wall-clock ms the moment holds in all (the hold halves at 2x; the motion inside it does not). */
  readonly holdMs: number;
  readonly still: boolean;
}

/** type.chip: display 700 28 px; the chip pill is the text plus 12 px tall, 12 px padding each side. */
export const CHIP = { px: 28, extraH: 12, padX: 12, gapPx: 8, stackPx: 4, accentW: 3, outline: 1.5, popFrom: 0.92, lineHeight: 1 } as const;

/** fx.stop's words (C2). */
export const STOP_WORDS = "3RD DOWN STOP";

interface Chip {
  readonly kind: "big" | "first" | "stop";
  readonly lines: readonly string[];
  readonly w: number;
  readonly h: number;
  /** Its final box (no pop scale), canvas px. */
  readonly box: Box;
}

/**
 * The chips at the ball's final spot, stacked: "+N" (fx.bigPlay), then FIRST DOWN (fx.firstDown) or
 * 3RD DOWN STOP (fx.stop). Leaves g.font at the chips' type.
 */
function chipLayout(g: CanvasRenderingContext2D, v: View, tl: Timeline, m: Moment, textScale: number): Chip[] {
  if (!m.firstDown && !m.stop && m.bigPlay === null) return [];
  const ball = at(tl.ball, tl.liveEnd);
  const bx = X(v, ball.x);
  const by = Y(v, ball.y);
  const px = Math.round(CHIP.px * textScale);
  const h1 = px + CHIP.extraH;
  g.font = `700 ${px}px ${FONT_DISPLAY}`;
  const left = X(v, -1);
  const right = X(v, FIELD_WIDTH_YARDS + 1);
  const gap = v.markPx / 2 + CHIP.gapPx;
  const items: Omit<Chip, "box">[] = [];
  // Width from the final text, so the count never shifts the chip.
  if (m.bigPlay !== null) items.push({ kind: "big", lines: [], w: g.measureText(`+${m.bigPlay}`).width + 2 * CHIP.padX + CHIP.accentW, h: h1 });
  if (m.firstDown) items.push({ kind: "first", lines: ["FIRST DOWN"], w: g.measureText("FIRST DOWN").width + 2 * CHIP.padX, h: h1 });
  if (m.stop) {
    // C2 Fit (art-director 2026-12-13): a chip never leaves the column. With room on neither side of
    // the ball, its words break at the space nearest the middle onto two lines.
    const w1 = g.measureText(STOP_WORDS).width + 2 * CHIP.padX;
    const room = bx + gap + w1 <= right || bx - gap - w1 >= left;
    const lines = room ? [STOP_WORDS] : breakWords(STOP_WORDS);
    const w = room ? w1 : Math.max(...lines.map((l) => g.measureText(l).width)) + 2 * CHIP.padX;
    items.push({ kind: "stop", lines, w, h: lines.length * px * CHIP.lineHeight + CHIP.extraH });
  }
  const total = items.reduce((sum, it) => sum + it.h, 0) + (items.length - 1) * CHIP.stackPx;
  let top = by - total / 2;
  return items.map((it) => {
    const { w, h } = it;
    let x0 = bx + gap + w > right ? bx - gap - w : bx + gap;
    // Only the stop chip is kept inside the column; FIRST DOWN and "+N" keep their built rule.
    if (it.kind === "stop") x0 = Math.min(Math.max(x0, left), right - w);
    const box = { x0, y0: top, x1: x0 + w, y1: top + h };
    top += h + CHIP.stackPx;
    return { ...it, box };
  });
}

/** Draws the chips (chipLayout) as far as they have popped in. Returns each chip's final box, canvas px. */
function drawChips(g: CanvasRenderingContext2D, v: View, tl: Timeline, mf: MomentFrame, textScale: number): Box[] {
  const m = mf.moment;
  const bt = mf.still ? Infinity : mf.bt;
  const px = Math.round(CHIP.px * textScale);
  const chips = chipLayout(g, v, tl, m, textScale);
  g.textBaseline = "middle";
  g.textAlign = "center";
  for (const it of chips) {
    const { w, h } = it;
    const x0 = it.box.x0;
    const y = it.box.y0 + h / 2;
    const pop = it.kind === "big" ? 1 : ease(EASE.out, bt / DUR.base);
    const scale = CHIP.popFrom + (1 - CHIP.popFrom) * pop;
    g.save();
    g.globalAlpha = pop;
    g.translate(x0 + w / 2, y);
    g.scale(scale, scale);
    shadow(g, SHADOW.toast);
    if (it.kind === "stop") {
      // A team block, never a pill (C2 Look): the defense's flat fill, radius.sm, the tier's 1 px inset ring, the outline color's words.
      const fill = mf.ink?.fill ?? COLOR.surface;
      g.fillStyle = fill;
      roundedPath(g, -w / 2, -h / 2, w, h, RADIUS.sm);
      g.fill();
      shadow(g, NO_SHADOW);
      g.strokeStyle = chipRing(fill, mf.ink?.ring);
      g.lineWidth = 1;
      roundedPath(g, -w / 2 + 1.5, -h / 2 + 1.5, w - 3, h - 3, RADIUS.sm - 1);
      g.stroke();
      g.fillStyle = mf.ink?.ring ?? COLOR.chalk;
      it.lines.forEach((line, i) => g.fillText(line, 0, (i - (it.lines.length - 1) / 2) * px * CHIP.lineHeight));
      g.restore();
      continue;
    }
    g.fillStyle = it.kind === "first" ? COLOR.signal : COLOR.tag;
    roundedPath(g, -w / 2, -h / 2, w, h, RADIUS.pill);
    g.fill();
    shadow(g, NO_SHADOW);
    if (it.kind === "first") {
      g.strokeStyle = COLOR.outlineDark;
      g.lineWidth = CHIP.outline;
      g.stroke();
      g.fillStyle = COLOR.ink;
    } else {
      g.fillStyle = COLOR.signal;
      roundedPath(g, -w / 2 + h / 4, -h / 2 + 6, CHIP.accentW, h - 12, CHIP.accentW / 2);
      g.fill();
      g.fillStyle = COLOR.chalk;
    }
    if (it.kind === "big") g.fillText(`+${bigPlayCount(m.bigPlay ?? 0, bt)}`, CHIP.accentW, 0);
    else g.fillText("FIRST DOWN", 0, 0);
    g.restore();
  }
  return chips.map((c) => c.box);
}

/** Words broken at the space nearest the middle onto two lines; one word stays one line. */
export function breakWords(text: string): readonly string[] {
  const mid = text.length / 2;
  let at = -1;
  for (let i = 0; i < text.length; i++) if (text[i] === " " && (at < 0 || Math.abs(i - mid) < Math.abs(at - mid))) at = i;
  return at < 0 ? [text] : [text.slice(0, at), text.slice(at + 1)];
}

/** Where the banner is on this frame: its box (with the sub strip's real height), its pose and its sub lines. */
interface BannerRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly blockH: number;
  readonly stripH: number;
  readonly subLines: readonly string[];
  readonly pose: ReturnType<typeof bannerPose>;
  readonly columnWidth: number;
}

function bannerRect(g: CanvasRenderingContext2D, v: View, tl: Timeline, mf: MomentFrame, banner: Banner): BannerRect | null {
  const pose = mf.still ? BANNER_STILL : bannerPose(mf.bt, mf.holdMs);
  if (pose.right <= pose.left) return null;
  // Never over the ball, the carrier, the tackler or the standout (his plate is beside him): their final spots, from the timeline.
  const people = tl.marks.filter((mk) => mk.playerId === tl.holder || mk.playerId === tl.tackler || mk.playerId === (tl.standout?.beside ?? tl.standout?.player)).map((mk) => Y(v, at(mk.keys, tl.total).y));
  // Placed in the play's own window (stacked phone: under the "This play" lines), not the whole canvas.
  const win = v.window ?? { top: 0, height: v.height };
  // C3 Fit: one line when the whole sub fits the strip less its padding, else the score over the stakes in a 58 px strip.
  g.font = `600 ${BANNER.subPx}px ${FONT_UI}`;
  const w = Math.min(v.columnWidth - BANNER.sideGap, BANNER.maxW);
  const subLines = subFit(banner, w, (text) => g.measureText(text).width);
  const box = bannerBox({ left: v.ox, width: v.columnWidth }, win.height, Y(v, at(tl.ball, tl.total).y), people, v.markPx / 2 + RING_GAP + 2, win.top, subLines.length > 1 ? BANNER.stripH2 : BANNER.stripH);
  return { ...box, subLines, pose, columnWidth: v.columnWidth };
}

function drawBanner(g: CanvasRenderingContext2D, mf: MomentFrame, banner: Banner, rect: BannerRect): void {
  const { pose } = rect;
  const fill = mf.ink?.fill ?? COLOR.surface;
  const text = mf.ink?.ring ?? COLOR.chalk;
  const { x, y, w, blockH, stripH } = rect;
  g.save();
  // The wipe: a clip from `left` to `right` across the banner (clip-path inset in DESIGN's CSS terms).
  g.beginPath();
  g.rect(x + w * pose.left, y - BANNER_T.subRisePx - 24, w * (pose.right - pose.left), blockH + stripH + BANNER_T.subRisePx + 48);
  g.clip();
  // Team block: the team's flat fill, never a tint or a gradient (DESIGN.md No gradients), radius.md
  // top corners, shadow.toast.
  shadow(g, SHADOW.toast);
  g.fillStyle = fill;
  topRounded(g, x, y, w, blockH, RADIUS.md);
  g.fill();
  shadow(g, NO_SHADOW);
  // The tier's inset ring, then the 1 px hairlineStrong edge.
  g.lineWidth = 1;
  g.strokeStyle = chipRing(fill, text);
  topRounded(g, x + 1.5, y + 1.5, w - 3, blockH - 1.5, RADIUS.md - 1);
  g.stroke();
  g.strokeStyle = COLOR.hairlineStrong;
  topRounded(g, x + 0.5, y + 0.5, w - 1, blockH - 0.5, RADIUS.md);
  g.stroke();
  // The word: type.momentWord in the slot's outline color, slamming in.
  const columnWidth = rect.columnWidth;
  const wordPx = columnWidth < BANNER.narrowBelow ? BANNER.wordPxNarrow : BANNER.wordPx;
  g.globalAlpha = pose.wordAlpha;
  g.fillStyle = text;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `700 ${wordPx}px ${FONT_DISPLAY}`;
  if ("letterSpacing" in g) g.letterSpacing = "0.02em";
  g.translate(x + w / 2, y + blockH / 2);
  g.scale(pose.wordScale, pose.wordScale);
  // Long words ("TURNOVER ON DOWNS") shrink to fit the block, never under 48 px; in a phone's column
  // never under 36 px, then onto two lines at the space nearest the middle (fitMomentWord, PH26).
  const word = fitMomentWord(banner.word, w - 32, wordPx, columnWidth, (t) => g.measureText(t).width);
  if (word.px !== wordPx) g.font = `700 ${word.px}px ${FONT_DISPLAY}`;
  if (word.lines.length === 1) g.fillText(banner.word, 0, 0);
  else word.lines.forEach((line, i) => g.fillText(line, 0, (i - (word.lines.length - 1) / 2) * word.px * WORD_FIT.lineHeight));
  if ("letterSpacing" in g) g.letterSpacing = "0px";
  g.restore();
  // The sub strip: color.bannerStrip, radius.md bottom corners, type.momentSub chalk, dropping in;
  // two centered lines (the score, then the stakes) in the 58 px strip.
  if (pose.subAlpha <= 0) return;
  g.save();
  g.beginPath();
  g.rect(x + w * pose.left, y + blockH, w * (pose.right - pose.left), stripH);
  g.clip();
  g.globalAlpha = pose.subAlpha;
  const sy = y + blockH - pose.subLift;
  g.fillStyle = COLOR.bannerStrip;
  bottomRounded(g, x, sy, w, stripH, RADIUS.md);
  g.fill();
  g.fillStyle = COLOR.chalk;
  g.font = `600 ${BANNER.subPx}px ${FONT_UI}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const lh = BANNER.subPx * BANNER.subLineHeight;
  rect.subLines.forEach((line, i) => g.fillText(line, x + w / 2, sy + stripH / 2 + (i - (rect.subLines.length - 1) / 2) * lh));
  g.restore();
}

/** The plate's clearances (C1 Placement, art-director 2026-12-13): 8 px from the chips and the banner's box, 2 px from everything else. */
export const PLATE_CLEAR = { softPx: 2, widePx: 8 } as const;

/**
 * moment.standout (C1): the plate beside the standout's mark (a deep ball's: the receiver's, `beside`) where the play ended, from the whistle.
 * Placed after the banner and the chips (which never move for it) on the frame at the play's end, so
 * it stays put through the settle; wiped in from the left over dur.wipe once everything else the
 * whistle brings has arrived; complete with no moment (the resting board, a scrubbed or replayed
 * whistle frame) and on Skip and under reduced motion. A moment that fired no standout (a pending
 * request's showing) draws none: it comes with the commit. Returns its box when drawn.
 */
function drawPlate(g: CanvasRenderingContext2D, v: View, tl: Timeline, o: FrameOpts, chips: readonly Box[], banner: BannerRect | null): FrameDrawn["plate"] {
  const who = tl.standout;
  if (who === undefined || (o.moment !== undefined && o.moment.moment.standout === null)) return null;
  const mark = tl.marks.find((m) => m.playerId === (who.beside ?? who.player));
  if (mark === undefined) return null;
  const mf = o.moment;
  const f = mf === undefined || mf.still ? 1 : mf.bt < 0 ? 0 : ease(EASE.out, (mf.bt - plateStart(mf.moment, DUR.base, BANNER_T.subAt)) / DUR.wipe);
  if (f <= 0) return null;
  g.save();
  const measure = (font: string, spacingEm: number) => (text: string, px: number): number => {
    g.font = font.replace("{px}", String(px));
    if ("letterSpacing" in g) g.letterSpacing = spacingEm === 0 ? "0px" : `${spacingEm}em`;
    const w = g.measureText(text).width;
    return "letterSpacing" in g ? w : w + text.length * spacingEm * px;
  };
  const blockFont = `700 {px}px ${FONT_DISPLAY}`;
  const stripFont = `600 {px}px ${FONT_UI}`;
  const lay = plateLayout(who, o.textScale, measure(blockFont, PLATE.blockSpacingEm), measure(stripFont, 0));
  const box = plateBox(g, v, tl, o, mark, lay, chips, banner);
  if (box === null) {
    g.restore();
    return null;
  }
  paintPlate(g, lay, box, (o.ink ?? NEUTRAL_INK)[mark.side], f, blockFont, stripFont);
  g.restore();
  return { player: who.player, box };
}

/** Where the plate goes (plate.placePlate) on the frame at the play's end, in this view; null when nowhere is valid. */
function plateBox(g: CanvasRenderingContext2D, v: View, tl: Timeline, o: FrameOpts, mark: Timeline["marks"][number], lay: PlateLayout, chips: readonly Box[], banner: BannerRect | null): Box | null {
  const T = tl.total;
  const r = v.markPx / 2;
  const bs = o.pixelRatio ?? 1;
  // Each player's box is his figure's (centered on his spot; big is wider, D4), and never less than his ring
  // (or the disc's r) (the 8-bit players, lead 2026-12-14).
  const half = (m: Timeline["marks"][number]): { readonly w: number; readonly h: number } => {
    const ring = tl.rings.includes(m.playerId) || o.focused === m.playerId ? r + RING_GAP + 1 : r;
    return { w: Math.max(ring, figureWidthPx(v.markPx, bs, buildOf(m.position)) / 2), h: Math.max(ring, figureSizePx(v.markPx, bs) / 2) };
  };
  const soft = PLATE_CLEAR.softPx;
  const keep: KeepClear[] = [];
  const add = (box: Box, pad: number): void => {
    keep.push({ box, pad });
  };
  for (const m of tl.marks) {
    const p = at(m.keys, T);
    const k = half(m);
    add({ x0: X(v, p.x) - k.w, y0: Y(v, p.y) - k.h, x1: X(v, p.x) + k.w, y1: Y(v, p.y) + k.h }, soft);
  }
  const numberPx = Math.round(12 * o.textScale);
  const pillH = numberPx + TAG.labelExtraH;
  for (const b of markLabels(g, v, tl, T, o, numberPx)) add({ x0: b.x - b.w / 2, y0: b.y - pillH / 2, x1: b.x + b.w / 2, y1: b.y + pillH / 2 }, soft);
  const wordPx = Math.round(14 * o.textScale);
  const wordH = wordPx + TAG.wordExtraH;
  for (const l of eventLabels(g, v, tl, T, o.moment?.moment.banner ?? null, wordPx)) add({ x0: l.x - l.w / 2, y0: l.y - wordH / 2, x1: l.x + l.w / 2, y1: l.y + wordH / 2 }, soft);
  g.font = `600 ${wordPx}px ${FONT_UI}`;
  for (const fl of tl.flags) {
    if (T < fl.t) continue;
    const fx = X(v, fl.at.x);
    const fy = Y(v, fl.at.y);
    const w = g.measureText(fl.text).width + 2 * TAG.wordPadX;
    add({ x0: fx - 7, y0: fy - 7, x1: fx + 7, y1: fy + 7 }, soft);
    add({ x0: fx + 10, y0: fy - wordH / 2, x1: fx + 10 + w, y1: fy + wordH / 2 }, soft);
  }
  for (const c of chips) add(c, PLATE_CLEAR.widePx);
  if (banner !== null) add({ x0: banner.x, y0: banner.y - BANNER_T.subRisePx, x1: banner.x + banner.w, y1: banner.y + banner.blockH + banner.stripH }, PLATE_CLEAR.widePx);
  const ball = at(tl.ball, T);
  const bx = X(v, ball.x);
  // The ball as drawn at the end: a held ball sits lower, on the torso (the held ball, lead 2026-12-14).
  const heldShare = ballHeldShare(tl, T, (o.players ?? STILL_POSES).throwHoldMs);
  const by = Y(v, ball.y) + (heldShare === 0 ? 0 : ballHeldDropPx(v.markPx, bs) * heldShare);
  const p = at(mark.keys, T);
  const win = v.window ?? { top: 0, height: v.height };
  const placed = placePlate({
    anchor: { x: X(v, p.x), y: Y(v, p.y) },
    w: lay.w,
    h: lay.blockH + lay.stripH,
    markPx: v.markPx,
    // From his spot to the plate's near edge: the far side of his figure or ring, plus the 2 px clearance.
    gap: Math.max(half(mark).w, half(mark).h) + soft,
    sidelines: { left: X(v, 0), right: X(v, FIELD_WIDTH_YARDS) },
    view: { x0: 0, y0: win.top, x1: v.width, y1: win.top + win.height },
    ball: { x0: bx - 3.25, y0: by - 4.25, x1: bx + 3.25, y1: by + 4.25 },
    keep,
  });
  return placed === null ? null : placed.box;
}

/**
 * The plate: a team block (his flat fill, the tier's inset ring, radius.sm top corners) over a
 * bannerStrip strip, shadow.toast under the whole, wiped in to `f`. With no strip, the block alone with
 * radius.sm on every corner.
 */
function paintPlate(g: CanvasRenderingContext2D, lay: PlateLayout, box: Box, ink: SideInk, f: number, blockFont: string, stripFont: string): void {
  const { x0: x, y0: y } = box;
  const w = lay.w;
  const h = lay.blockH + lay.stripH;
  g.beginPath();
  g.rect(x, y - 24, w * f, h + 48);
  g.clip();
  shadow(g, SHADOW.toast);
  g.fillStyle = COLOR.bannerStrip;
  roundedPath(g, x, y, w, h, RADIUS.sm);
  g.fill();
  shadow(g, NO_SHADOW);
  const alone = lay.strip === null;
  g.fillStyle = ink.fill;
  if (alone) roundedPath(g, x, y, w, lay.blockH, RADIUS.sm);
  else topRounded(g, x, y, w, lay.blockH, RADIUS.sm);
  g.fill();
  g.lineWidth = 1;
  g.strokeStyle = chipRing(ink.fill, ink.ring);
  if (alone) roundedPath(g, x + 1.5, y + 1.5, w - 3, lay.blockH - 3, RADIUS.sm - 1);
  else topRounded(g, x + 1.5, y + 1.5, w - 3, lay.blockH - 1.5, RADIUS.sm - 1);
  g.stroke();
  g.textAlign = "left";
  g.textBaseline = "middle";
  g.fillStyle = ink.ring ?? COLOR.chalk;
  g.font = blockFont.replace("{px}", String(lay.blockPx));
  setSpacing(g, PLATE.blockSpacingEm);
  g.fillText(lay.block, x + lay.padX, y + lay.blockH / 2);
  setSpacing(g, 0);
  if (lay.strip === null) return;
  g.fillStyle = COLOR.chalk;
  g.font = stripFont.replace("{px}", String(lay.stripPx));
  g.fillText(lay.strip, x + lay.padX, y + lay.blockH + lay.stripH / 2);
}

function topRounded(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  if (typeof g.roundRect === "function") g.roundRect(x, y, w, h, [r, r, 0, 0]);
  else g.rect(x, y, w, h);
}

function bottomRounded(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  if (typeof g.roundRect === "function") g.roundRect(x, y, w, h, [0, 0, r, r]);
  else g.rect(x, y, w, h);
}

/**
 * The ball: color.ball, a 1.5 px outline (color.line; color.clipSheet on the clipboard's paper), shadow.mark unless `style.shadowed` is false.
 * `dyPx` draws it that many CSS px below its spot (the held ball's drop; the spot itself is unchanged).
 */
export function drawBall(g: CanvasRenderingContext2D, v: View, x: number, y: number, scale = 1, style: { readonly outline: string; readonly shadowed: boolean } = { outline: COLOR.line, shadowed: true }, dyPx = 0): void {
  g.fillStyle = COLOR.ball;
  g.strokeStyle = style.outline;
  g.lineWidth = 1.5;
  shadow(g, style.shadowed ? SHADOW.mark : NO_SHADOW);
  g.beginPath();
  g.ellipse(X(v, x), Y(v, y) + dyPx, 2.5 * scale, 3.5 * scale, 0, 0, Math.PI * 2);
  g.fill();
  shadow(g, NO_SHADOW);
  g.stroke();
}
