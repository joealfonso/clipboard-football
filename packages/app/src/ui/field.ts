// Canvas 2D drawing of the portrait field and one frame of a timeline. Reads the timeline only;
// decides nothing. Flat colors from DESIGN.md ("Stadium grass"), no gradients or shadows. Shape is
// the side cue (O offense, X defense); each mark and path takes its team's fill over its team's
// outline, the offense team's on the O's and the defense team's on the X's.

import { FIELD_WIDTH_YARDS, type Layout } from "./layout";
import { at, MID_X, scaleAt, type Timeline } from "./timeline";
import { LABEL_GAP, numberShown, pathPrimitives, placeHuddleLabel, placeNumbers, RING_PX, ringRadius, X_ARM, type MarkPx, type NumberBox } from "./marks";
import type { LabelContent } from "./screens";
import { COLOR, DEFAULT_FIELD_TEAMS, FONT_DISPLAY, FONT_MONO, FONT_UI, type FieldTeams, type TeamColors } from "./tokens";

export type MarkLabels = "involved" | "all" | "none";

export interface FieldScene {
  readonly los: number;
  readonly firstDown: number | null;
  /** Names for the end zones: bottom is the offense's own, top the other team's. */
  readonly bottomName: string;
  readonly topName: string;
  readonly endZoneYards: number;
  /** The offense's and defense's colors: the bottom end zone is the offense's, the top the defense's. */
  readonly teams?: FieldTeams;
}

/** Mark and path strokes (DESIGN.md Shapes): the outline at 5 px, the team fill at 2 px on top. */
export const OUTLINE_PX = 5;
export const FILL_PX = 2;
/** The stroke drawn under every on-field text label. */
export const LABEL_STROKE_PX = 3;

/** Whether the 5-yard band starting at field y (0 to 95) is the dark stripe: dark at each goal line, alternating. */
export function darkBand(y: number): boolean {
  const i = Math.floor(y / 5);
  return Math.min(i, 19 - i) % 2 === 0;
}

export interface FrameOpts {
  readonly numbers: Readonly<Record<string, number>>;
  /** Each player's overall (position-weighted card ratings, before home field), for the mark label. */
  readonly ratings: Readonly<Record<string, number>>;
  /** What a mark's one label shows: the overall or the jersey number (usability pass U7). */
  readonly labelContent: LabelContent;
  /** The mark whose player card is open (ringed so the keyboard user sees which). */
  readonly focused: string | null;
  readonly markLabels: MarkLabels;
  readonly routeAlpha: number;
  readonly textScale: number;
}

/** Field-to-canvas mapping; the canvas covers the window under the top bar, the column centered in it. */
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
}

export function viewOf(l: Layout, cameraY: number): View {
  return { s: l.s, ox: l.column.left, width: l.field.width, columnWidth: l.column.width, height: l.field.height, cameraY, markPx: l.markPx };
}

const X = (v: View, x: number): number => v.ox + (1 + x) * v.s;
const Y = (v: View, y: number): number => (v.cameraY - y) * v.s;

export function drawField(g: CanvasRenderingContext2D, v: View, scene: FieldScene, textScale: number): void {
  const ez = scene.endZoneYards;
  const teams = scene.teams ?? DEFAULT_FIELD_TEAMS;
  // Turf across the field column only; the canvas outside it is the navy board, so the side
  // column stays dark during the live play when the panel is hidden (usability pass U1).
  g.fillStyle = COLOR.panel;
  g.fillRect(0, 0, v.width, v.height);
  g.fillStyle = COLOR.sideline;
  g.fillRect(v.ox, 0, v.columnWidth, v.height);
  // Mowing stripes in 5-yard bands, goal line to goal line, fixed to the field.
  for (let y = 0; y < 100; y += 5) {
    g.fillStyle = darkBand(y) ? COLOR.turf : COLOR.turfStripe;
    g.fillRect(X(v, 0), Y(v, y + 5), FIELD_WIDTH_YARDS * v.s, 5 * v.s);
  }
  // End zones: the offense's own at the bottom, the defense's at the top, each in its team's color.
  g.fillStyle = teams.defense.endZone;
  g.fillRect(X(v, 0), Y(v, 100 + ez), FIELD_WIDTH_YARDS * v.s, ez * v.s);
  g.fillStyle = teams.offense.endZone;
  g.fillRect(X(v, 0), Y(v, 0), FIELD_WIDTH_YARDS * v.s, ez * v.s);
  // Hash marks: a 1-yard tick each yard, two columns at the NFL hash positions.
  const hashIn = (70 * 12 + 9) / 36;
  g.strokeStyle = COLOR.hash;
  g.lineWidth = 1;
  g.beginPath();
  for (let y = 1; y < 100; y++) {
    if (y % 5 === 0) continue;
    for (const hx of [hashIn, FIELD_WIDTH_YARDS - hashIn]) {
      g.moveTo(X(v, hx - 0.5), Y(v, y));
      g.lineTo(X(v, hx + 0.5), Y(v, y));
    }
  }
  g.stroke();
  // Yard lines every 5 (1 px), goal lines 3 px, all white paint. Yard numbers in the display face,
  // with the line broken behind the digits (a gap in the stroke, not a box over two stripes).
  const numberPx = Math.max(24, 24 * textScale);
  g.font = `700 ${numberPx}px ${FONT_DISPLAY}`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.strokeStyle = COLOR.line;
  g.fillStyle = COLOR.line;
  for (let y = 0; y <= 100; y += 5) {
    const goal = y === 0 || y === 100;
    const label = y % 10 === 0 && !goal ? String(y <= 50 ? y : 100 - y) : null;
    // Gaps behind the two numbers, left to right, in canvas px.
    const gaps = label === null ? [] : [4, FIELD_WIDTH_YARDS - 4].map((nx) => ({ c: X(v, nx), w: g.measureText(label).width + 6 }));
    g.lineWidth = goal ? 3 : 1;
    g.beginPath();
    let from = X(v, 0);
    for (const gap of gaps) {
      g.moveTo(from, Y(v, y));
      g.lineTo(gap.c - gap.w / 2, Y(v, y));
      from = gap.c + gap.w / 2;
    }
    g.moveTo(from, Y(v, y));
    g.lineTo(X(v, FIELD_WIDTH_YARDS), Y(v, y));
    g.stroke();
    if (label !== null) for (const gap of gaps) g.fillText(label, gap.c, Y(v, y));
  }
  // Boundary: sidelines and end lines, 3 px.
  g.strokeStyle = COLOR.line;
  g.lineWidth = 3;
  g.strokeRect(X(v, 0), Y(v, 100 + ez), FIELD_WIDTH_YARDS * v.s, (100 + 2 * ez) * v.s);
  // Goal posts on each end line, seen from above: a 2 px crossbar 18 ft 6 in, a dot for each upright.
  const half = (18.5 / 3) / 2;
  g.lineWidth = 2;
  for (const ey of [100 + ez, -ez]) {
    g.beginPath();
    g.moveTo(X(v, MID_X - half), Y(v, ey));
    g.lineTo(X(v, MID_X + half), Y(v, ey));
    g.stroke();
    g.fillStyle = COLOR.line;
    for (const ux of [MID_X - half, MID_X + half]) {
      g.beginPath();
      g.arc(X(v, ux), Y(v, ey), 4, 0, Math.PI * 2);
      g.fill();
    }
  }
  // End zone names: white block caps in the display face, upright, at least 28 px (large text).
  g.fillStyle = COLOR.line;
  g.font = `700 ${Math.max(28, Math.round(28 * textScale))}px ${FONT_DISPLAY}`;
  // Toward the end line, clear of the goal line where the play happens.
  const nameIn = Math.min(ez / 2, 2.5);
  g.fillText(scene.topName.toUpperCase(), X(v, MID_X), Y(v, 100 + ez - nameIn));
  g.fillText(scene.bottomName.toUpperCase(), X(v, MID_X), Y(v, -ez + nameIn));
  // Line of scrimmage: solid near-black, 3 px. The line to gain: dashed signal gold, 3 px.
  g.strokeStyle = COLOR.outlineDark;
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(X(v, 0), Y(v, scene.los));
  g.lineTo(X(v, FIELD_WIDTH_YARDS), Y(v, scene.los));
  g.stroke();
  if (scene.firstDown !== null && scene.firstDown < 100) {
    g.strokeStyle = COLOR.signal;
    g.setLineDash([8, 6]);
    g.beginPath();
    g.moveTo(X(v, 0), Y(v, scene.firstDown));
    g.lineTo(X(v, FIELD_WIDTH_YARDS), Y(v, scene.firstDown));
    g.stroke();
    g.setLineDash([]);
  }
}

/**
 * Strokes the current path twice: the outline color wide, then the fill color on top (DESIGN.md
 * Shapes). Solid strokes get round outline caps; dashed ones butt caps, since round caps on the
 * 5 px outline would close the dash gaps and draw the outline solid.
 */
function outlined(g: CanvasRenderingContext2D, team: TeamColors, draw: () => void, dashed = false): void {
  g.lineJoin = "round";
  g.lineCap = dashed ? "butt" : "round";
  g.strokeStyle = team.outline;
  g.lineWidth = OUTLINE_PX;
  draw();
  g.lineCap = "butt";
  g.strokeStyle = team.fill;
  g.lineWidth = FILL_PX;
  draw();
  g.lineJoin = "miter";
}

/** On-field text: white with a dark stroke drawn first (round joins), never team color. */
function strokedText(g: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string = COLOR.line): void {
  g.lineJoin = "round";
  g.lineWidth = LABEL_STROKE_PX;
  g.strokeStyle = COLOR.outlineDark;
  g.strokeText(text, x, y);
  g.fillStyle = fill;
  g.fillText(text, x, y);
  g.lineJoin = "miter";
}

function polyline(g: CanvasRenderingContext2D, v: View, pts: readonly { x: number; y: number }[]): void {
  g.beginPath();
  pts.forEach((p, i) => (i === 0 ? g.moveTo(X(v, p.x), Y(v, p.y)) : g.lineTo(X(v, p.x), Y(v, p.y))));
  g.stroke();
}

function arrowhead(g: CanvasRenderingContext2D, v: View, a: { x: number; y: number }, b: { x: number; y: number }): void {
  const ang = Math.atan2(Y(v, b.y) - Y(v, a.y), X(v, b.x) - X(v, a.x));
  const len = 7;
  g.beginPath();
  g.moveTo(X(v, b.x), Y(v, b.y));
  g.lineTo(X(v, b.x) - len * Math.cos(ang - 0.45), Y(v, b.y) - len * Math.sin(ang - 0.45));
  g.moveTo(X(v, b.x), Y(v, b.y));
  g.lineTo(X(v, b.x) - len * Math.cos(ang + 0.45), Y(v, b.y) - len * Math.sin(ang + 0.45));
  g.stroke();
}

/** path.block: a short tick across the end of a lineman's path. */
function blockTick(g: CanvasRenderingContext2D, v: View, a: { x: number; y: number }, b: { x: number; y: number }): void {
  const ang = Math.atan2(Y(v, b.y) - Y(v, a.y), X(v, b.x) - X(v, a.x)) + Math.PI / 2;
  const half = 5;
  g.beginPath();
  g.moveTo(X(v, b.x) - half * Math.cos(ang), Y(v, b.y) - half * Math.sin(ang));
  g.lineTo(X(v, b.x) + half * Math.cos(ang), Y(v, b.y) + half * Math.sin(ang));
  g.stroke();
}

/** field.huddleLabel's text (usability pass U6). */
export const HUDDLE_LABEL = "Huddle";

/** A mark's position on the canvas at t, for hit-testing a hover (the player card). */
export function markPositions(v: View, tl: Timeline, t: number): { id: string; x: number; y: number }[] {
  return tl.marks.filter((m) => !m.playerId.startsWith("huddle:") && !m.playerId.startsWith("own:")).map((m) => {
    const p = at(m.keys, t);
    return { id: m.playerId, x: X(v, p.x), y: Y(v, p.y) };
  });
}

/** One frame of the timeline at time t (ms at 1x). */
export function drawFrame(g: CanvasRenderingContext2D, v: View, tl: Timeline, t: number, o: FrameOpts, teams: FieldTeams = DEFAULT_FIELD_TEAMS): void {
  const whistle = t >= tl.liveEnd;
  const r = v.markPx / 2;
  const teamOf = (side: "O" | "X"): TeamColors => (side === "O" ? teams.offense : teams.defense);
  // The preview art's zones and depth bands sit under everything else, faint: white at 12%, zone
  // edges dashed and tethers in the defense team's colors, the generic offense circle in the offense's.
  if (t < tl.snapAt && tl.preview !== null) {
    g.globalAlpha = 0.12;
    g.fillStyle = COLOR.line;
    for (const b of tl.preview.bands) g.fillRect(X(v, 0), Y(v, b.y1), FIELD_WIDTH_YARDS * v.s, (b.y1 - b.y0) * v.s);
    for (const z of tl.preview.zones) g.fillRect(X(v, Math.min(z.x0, z.x1)), Y(v, Math.max(z.y0, z.y1)), Math.abs(z.x1 - z.x0) * v.s, Math.abs(z.y1 - z.y0) * v.s);
    g.globalAlpha = o.routeAlpha;
    g.setLineDash([4, 3]);
    for (const z of tl.preview.zones) outlined(g, teams.defense, () => g.strokeRect(X(v, Math.min(z.x0, z.x1)), Y(v, Math.max(z.y0, z.y1)), Math.abs(z.x1 - z.x0) * v.s, Math.abs(z.y1 - z.y0) * v.s), true);
    g.setLineDash([]);
    for (const tt of tl.preview.tethers) {
      outlined(g, teams.defense, () => polyline(g, v, [tt.from, tt.to]));
      outlined(g, teams.offense, () => {
        g.beginPath();
        g.arc(X(v, tt.to.x), Y(v, tt.to.y), 4, 0, Math.PI * 2);
        g.stroke();
      });
    }
    g.globalAlpha = 1;
  }
  // Paths (pure: marks.pathPrimitives), each stopping at the mark's edge: team fill over team
  // outline, the outline dashed to match on defense paths.
  for (const p of pathPrimitives(tl, t, (r + 1) / v.s)) {
    g.globalAlpha = p.faint ? o.routeAlpha : 1;
    const a = p.points[p.points.length - 2];
    const b = p.points[p.points.length - 1];
    outlined(g, teamOf(p.side), () => {
      g.setLineDash(p.dashed ? [6, 4] : []);
      polyline(g, v, p.points);
      g.setLineDash([]);
      if (a !== undefined && b !== undefined) {
        if (p.end === "block") blockTick(g, v, a, b);
        else if (p.end === "arrow") arrowhead(g, v, a, b);
      }
    }, p.dashed);
    g.globalAlpha = 1;
  }
  // The ball's flight, dotted white, above the routes.
  for (const p of tl.paths) {
    if (p.kind !== "ball" || t < p.start) continue;
    const a = p.points[0];
    const b = p.points[p.points.length - 1];
    if (a === undefined || b === undefined) continue;
    const f = Math.min(1, (t - p.start) / Math.max(1, p.end - p.start));
    g.strokeStyle = COLOR.line;
    g.lineWidth = 2;
    g.setLineDash([2, 5]);
    polyline(g, v, [a, { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f }]);
    g.setLineDash([]);
  }
  // Marks: the team outline at 5 px, the team fill at 2 px on the same path.
  for (const m of tl.marks) {
    const p = at(m.keys, t);
    const cx = X(v, p.x);
    const cy = Y(v, p.y);
    outlined(g, teamOf(m.side), () => {
      g.beginPath();
      if (m.side === "O") g.arc(cx, cy, r - 1, 0, Math.PI * 2);
      else {
        const k = (r - 1) * Math.SQRT1_2 * X_ARM;
        g.moveTo(cx - k, cy - k);
        g.lineTo(cx + k, cy + k);
        g.moveTo(cx + k, cy - k);
        g.lineTo(cx - k, cy + k);
      }
      g.stroke();
    });
    if ((whistle && tl.rings.includes(m.playerId)) || o.focused === m.playerId) {
      g.strokeStyle = COLOR.line;
      g.lineWidth = RING_PX;
      g.beginPath();
      g.arc(cx, cy, ringRadius(r, m.side), 0, Math.PI * 2);
      g.stroke();
    }
  }
  // Mark labels: all at the set, named players during the live play, all at the whistle; the side
  // still in its huddle shows none until the set. One label per mark, white with a dark stroke: the
  // overall, or the jersey number (Joseph, 2026-11-14).
  const numberPx = Math.round(12 * o.textScale);
  g.font = `600 ${numberPx}px ${FONT_MONO}`;
  g.textAlign = "center";
  const phase = t < tl.setAt ? "lineup" : t < tl.snapAt ? "set" : whistle ? "whistle" : "live";
  const inside = o.markLabels === "all" && v.markPx >= 20;
  const placedMarks: MarkPx[] = tl.marks.flatMap((m) => {
    // Only real players have a label (the huddle and generic slots have no number).
    if (o.numbers[m.playerId] === undefined) return [];
    const label = o.labelContent === "rating" ? o.ratings[m.playerId] : o.numbers[m.playerId];
    if (label === undefined) return [];
    const p = at(m.keys, t);
    const named = tl.involved.includes(m.playerId);
    return [{ id: m.playerId, side: m.side, x: X(v, p.x), y: Y(v, p.y), ringed: (whistle && tl.rings.includes(m.playerId)) || o.focused === m.playerId, named, number: label, show: numberShown(o.markLabels, phase, named, m.huddle) }];
  });
  g.textBaseline = "middle";
  // Where each label went (none when they sit inside the marks), so the standout text can clear it.
  const numberBoxes: NumberBox[] = inside ? [] : placeNumbers(placedMarks, v.markPx, numberPx);
  if (inside) {
    for (const m of placedMarks) {
      if (!m.show) continue;
      strokedText(g, String(m.number), m.x, m.y);
    }
  } else {
    for (const b of numberBoxes) strokedText(g, b.number, b.x, b.y);
  }
  // field.huddleLabel: "Huddle" beside their horseshoe, only in a still Calling frame (in a
  // timeline the huddle breaks within the line-up, so it needs no label).
  const huddle = tl.setAt === Infinity ? tl.marks.filter((m) => m.huddle) : [];
  if (huddle.length > 0) {
    const toPx = (m: (typeof tl.marks)[number]): { x: number; y: number } => {
      const p = at(m.keys, t);
      return { x: X(v, p.x), y: Y(v, p.y) };
    };
    const labelPx = Math.round(14 * o.textScale);
    g.font = `600 ${labelPx}px ${FONT_UI}`;
    // Clear of the line of scrimmage, the line to gain, the goal lines and every mark.
    const lines = [tl.los, ...(tl.firstDown === null ? [] : [tl.firstDown]), 0, 100].map((y) => Y(v, y));
    const w = g.measureText(HUDDLE_LABEL).width;
    const spot = placeHuddleLabel(huddle.map(toPx), tl.marks.map(toPx), lines, { w, h: labelPx, markPx: v.markPx, yardPx: v.s, left: X(v, 0), right: X(v, FIELD_WIDTH_YARDS) });
    if (spot !== null) {
      g.textAlign = "left";
      g.textBaseline = "middle";
      strokedText(g, HUDDLE_LABEL, spot.x - w / 2, spot.y);
    }
  }
  // Flags and labels at the whistle: a signal square with a dark outline, white stroked text.
  for (const f of tl.flags) {
    if (t < f.t) continue;
    const fx = X(v, f.at.x);
    const fy = Y(v, f.at.y);
    g.fillStyle = COLOR.signal;
    g.strokeStyle = COLOR.outlineDark;
    g.lineWidth = 2;
    g.fillRect(fx - 6, fy - 6, 12, 12);
    g.strokeRect(fx - 6, fy - 6, 12, 12);
    g.font = `600 ${Math.round(14 * o.textScale)}px ${FONT_UI}`;
    g.textAlign = "left";
    g.textBaseline = "middle";
    strokedText(g, f.text, fx + 10, fy);
  }
  // Score and turnover text: the display face in chalk on a flat navy box. The standout label
  // (fx.standout) is the flag's text style instead: UI 14 px, white over a dark stroke, no box.
  const boxFont = `700 ${Math.round(18 * o.textScale)}px ${FONT_DISPLAY}`;
  g.textAlign = "center";
  g.textBaseline = "bottom";
  for (const l of tl.labels) {
    if (t < l.t) continue;
    const lx = Math.min(Math.max(X(v, l.at.x), X(v, -1) + 60), X(v, FIELD_WIDTH_YARDS + 1) - 60);
    const ly = Y(v, l.at.y) - r - 10;
    if (l.source === "standout") {
      const h = Math.round(14 * o.textScale);
      g.font = `600 ${h}px ${FONT_UI}`;
      const spot = standoutSpot(tl, l, t, g.measureText(l.text).width, h, numberBoxes, r, (q) => ({ x: X(v, q.x), y: Y(v, q.y) }), { left: X(v, -1), right: X(v, FIELD_WIDTH_YARDS + 1) });
      g.textBaseline = "middle";
      strokedText(g, l.text, spot.x, spot.y);
      g.textBaseline = "bottom";
      continue;
    }
    g.font = boxFont;
    const w = g.measureText(l.text).width + 8;
    g.fillStyle = COLOR.panel;
    g.fillRect(lx - w / 2, ly - 20 * o.textScale, w, 22 * o.textScale);
    g.fillStyle = COLOR.chalk;
    g.fillText(l.text, lx, ly);
  }
  // The ball, always on top; its size shows its height in flight.
  const b = at(tl.ball, t);
  drawBall(g, v, b.x, b.y, scaleAt(tl.ballScale, t));
}

/**
 * fx.standout's text spot (its center, canvas px): by the standout's mark where the mark is at t,
 * clear of its ring, on the side away from its label (above an O, under an X), or the other side
 * if the label was moved there; kept between the column's edges.
 */
function standoutSpot(
  tl: Timeline,
  l: Timeline["labels"][number],
  t: number,
  w: number,
  h: number,
  boxes: readonly NumberBox[],
  r: number,
  toPx: (q: { x: number; y: number }) => { x: number; y: number },
  edges: { readonly left: number; readonly right: number },
): { x: number; y: number } {
  const mk = l.player === undefined ? undefined : tl.marks.find((m) => m.playerId === l.player);
  const c = toPx(mk === undefined ? l.at : at(mk.keys, t));
  const side = mk?.side ?? "O";
  const clear = ringRadius(r, side) + RING_PX / 2 + LABEL_GAP + h / 2;
  const x = Math.min(Math.max(c.x, edges.left + w / 2), edges.right - w / 2);
  const above = { x, y: c.y - clear };
  const below = { x, y: c.y + clear };
  const own = boxes.find((b) => b.id === l.player);
  const hits = (q: { x: number; y: number }): boolean => own !== undefined && Math.abs(q.x - own.x) * 2 < w + own.w && Math.abs(q.y - own.y) * 2 < h + own.h;
  const order = side === "O" ? [above, below] : [below, above];
  return order.find((q) => !hits(q)) ?? above;
}

export function drawBall(g: CanvasRenderingContext2D, v: View, x: number, y: number, scale = 1): void {
  g.fillStyle = COLOR.ball;
  g.strokeStyle = COLOR.line;
  g.lineWidth = 1.5;
  g.beginPath();
  g.ellipse(X(v, x), Y(v, y), 2.5 * scale, 3.5 * scale, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
}
