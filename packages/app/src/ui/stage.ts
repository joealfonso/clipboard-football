// The wide stage's layout math (docs/specs/m2-game-day-ui.md, sections 4 and 6): a desktop window of
// at least 1200x700 at 125% text or less (layout.ts wideStage). Pure: a layout in, pixel boxes out.
// The calling board and the play screen's field share a scale, a left edge and a top edge, so at the
// snap the grass stays put and only the right side changes.

import type { Art } from "./art";
import { cameraAt, COLUMN_YARDS, playStage, SIDE_MARGIN_MIN, TOP_BAR, type Layout, type PlayStage } from "./layout";

/**
 * The wide stage's fixed parts, px. Strip heights hold their own 2 px seam. `panelMin`: the command
 * panel's least width (with its seam). `matchupArtMin`: under it a matchup slab drops its play art.
 */
export const STAGE = { seam: 2, legend: 40, report: 48, scrub: 44, tracker: 40, panelMin: 440, cardArtMin: 64, matchupArtMin: 120, playerCard: 440, playerCardFill: 600, trackerFrom: 800, slabGlyph: 28, matchupGlyph: 20 } as const;

/** GD4: what every display size marked "k" is multiplied by, from the window's height. */
export function displayK(height: number): number {
  return height >= 1300 ? 1.5 : height >= 960 ? 1.15 : 1;
}

export interface CallingStage {
  readonly boardW: number;
  readonly boardH: number;
  readonly panelX: number;
  readonly panelW: number;
  /** Pixels per yard: the field's own, except where the panel's minimum narrows the board. */
  readonly sB: number;
}

/** GD16: the calling screen's board and command panel. `scrub`: the scrub strip shows. */
export function callingStage(l: Layout, scrub: boolean): CallingStage {
  const boardW = Math.min(l.column.width, l.field.width - STAGE.panelMin);
  const panelX = boardW + STAGE.seam;
  return {
    boardW,
    boardH: l.field.height - STAGE.legend - STAGE.report - (scrub ? STAGE.scrub : 0),
    panelX,
    panelW: l.field.width - panelX,
    sB: boardW / COLUMN_YARDS,
  };
}

/** GD34: the player card over a panel `width` wide: 440 px, or the whole panel when what it left uncovered would be a sliver. */
export function stageCardWidth(width: number): number {
  return width < STAGE.playerCardFill ? width : STAGE.playerCard;
}

/** GD29: the field flush left and the rail in the rest of the window; under 300 px of rest, the desk stage without a rail. */
export function playStageWide(l: Layout): PlayStage {
  const rest = l.field.width - l.column.width;
  if (rest < SIDE_MARGIN_MIN) return { column: playStage(l, 1).column, rail: null };
  const left = l.column.width + STAGE.seam;
  return { column: { ...l.column, left: 0 }, rail: { left, top: TOP_BAR, width: l.field.width - left, height: l.field.height } };
}

/**
 * The wide board's camera (field y at its top edge). The board is shorter than the play screen's
 * field, so it takes the field's camera (`fieldYards` of view), which puts every yard line where the
 * play screen draws it, and moves only as far as it must to keep `keep` (field y's) in the board:
 * your deepest lined-up mark, or the ball.
 */
export function stageCamera(base: number, boardYards: number, keep: readonly number[], pad: number): number {
  if (keep.length === 0) return base;
  const low = Math.min(...keep) - pad + boardYards;
  const high = Math.max(...keep) + pad;
  return Math.max(high, Math.min(base, low));
}

/** The field's camera for a line of scrimmage, at the wide board's scale. */
export function stageCameraBase(l: Layout, sB: number, los: number, fromTop: number): number {
  return cameraAt(los, l.field.height / sB, fromTop);
}

/** Yards kept clear under your deepest mark (its label) and round the ball on the wide board. */
export const STAGE_CAMERA_PAD = { lineup: 2, ball: 2 } as const;

/** Card art drawn by cards.ts cardSvg: 160 by 120 px for the field's width by 38 yards, the line of scrimmage at field y 50. */
const ART = { w: 160, h: 120, los: 50, yards: 38, offenseAhead: 26, defenseAhead: 30, padX: 5, padY: 9, minH: 34 } as const;

export interface ArtWindow {
  readonly y: number;
  readonly h: number;
}

/**
 * The part of the card art that holds something, in its own px: every mark, path, zone and band of
 * `arts`, with room for a mark. Cards of one screen share it, so they keep one scale; a formation, which
 * is seven yards deep, no longer sits at the foot of an empty 38 yard box.
 */
export function artWindow(arts: readonly Art[], side: "offense" | "defense"): ArtWindow {
  const ahead = side === "offense" ? ART.offenseAhead : ART.defenseAhead;
  const ys: number[] = [ART.los];
  for (const a of arts) {
    for (const m of a.marks) ys.push(m.y);
    for (const p of a.paths) for (const q of p.points) ys.push(q.y);
    for (const z of a.zones) ys.push(z.y0, z.y1);
    for (const b of a.bands) ys.push(b.y0, b.y1);
    for (const t of a.tethers) ys.push(t.from.y, t.to.y);
  }
  const px = (y: number): number => ((ART.los + ahead - y) * ART.h) / ART.yards;
  let top = Math.max(0, px(Math.max(...ys)) - ART.padY);
  let bottom = Math.min(ART.h, px(Math.min(...ys)) + ART.padY);
  const short = ART.minH - (bottom - top);
  if (short > 0) {
    top = Math.max(0, top - short / 2);
    bottom = Math.min(ART.h, top + ART.minH);
  }
  return { y: Math.round(top * 10) / 10, h: Math.round((bottom - top) * 10) / 10 };
}

/** cardSvg's markup showing only `win` (artWindow), scaled to whatever box holds it. */
export function windowedArt(svg: string, win: ArtWindow): string {
  return svg.replace(/viewBox="[^"]*" width="[^"]*" height="[^"]*"/, `viewBox="${-ART.padX} ${win.y} ${ART.w + 2 * ART.padX} ${win.h}" preserveAspectRatio="xMidYMid meet"`);
}

/** The desktop frames of every screen but the calling, play and table screens (GD35 to GD44). */
export type StageFrameKind = "split" | "read" | "hero" | "pick";

const SPLIT_SCREENS: ReadonlySet<string> = new Set(["settings", "gamePace", "controls", "pause", "simAhead", "franchise", "franchiseNew", "franchiseReplace", "franchiseRoute", "saveError", "franchiseSaveError", "simError", "notice", "pickGuy", "backup", "loadConfirm", "office", "moveSheet"]);
const READING_SCREENS: ReadonlySet<string> = new Set(["details", "box", "roster", "card", "ratingDetail", "fCard", "guy", "faCard"]);
const HERO_SCREENS: ReadonlySet<string> = new Set(["pregame", "halftime", "end", "hub"]);

/** The frame a screen takes on a desktop window, or null for its own. Only the split frame is for the desk stage too. */
export function stageFrameKind(id: string, wide: boolean): StageFrameKind | null {
  if (SPLIT_SCREENS.has(id)) return "split";
  if (!wide) return null;
  return READING_SCREENS.has(id) ? "read" : HERO_SCREENS.has(id) ? "hero" : id === "franchiseTeam" ? "pick" : null;
}

/** GD35: the face-off band's height over a hero screen, from the window's height. The Final gives some of it to its win probability chart. */
export function heroBandHeight(height: number, id: string): number {
  return Math.round(Math.max(300, Math.min(520, (id === "end" ? 0.38 : 0.44) * height)));
}
