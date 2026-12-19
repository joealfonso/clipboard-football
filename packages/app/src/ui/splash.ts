// The play on the main menu's clipboard (docs/specs/m2-clipboard-menu.md; DESIGN.md The play on the
// sheet): a coach's diagram drawn in marker on the paper, the offense always attacking up, inside a
// fixed frame of printed 5-yard rules. With a save, the saved game's two teams in their marker colors;
// without one, color.ink for both sides. On it, a newly generated snap each loop (splashSim.ts), a
// designed toy and never model output: at the set the call's designed paths, then each path draws on
// behind its mark by his progress along it, the ball's flight dotted. Reduced motion: the designed
// play at the set.
//
// clipDiagramView, loopSide, splashFrame, splashPlay and splashClock are pure; paintRules,
// paintSplash and SplashLoop paint.

import type { Team } from "../engine/types";
import { defenseArt, offenseArt, slotsFromCounts, type Art } from "./art";
import { clipInk, CLIPBOARD, diagramBox, type DiagramFit } from "./clipboard";
import { drawBall, drawBallFlight, drawMark, drawPaths, type FieldInk, type FrameOpts, type View } from "./field";
import { BLOCK_TICK_YARDS, blockTick, previewFade, trimEnd, type PathPrim } from "./marks";
import { MID_X, type Key, type Pt } from "./motion";
import { DT, fitShift, pointAtDistance, randomCall, rng, simulateSplash, type SimMark, type SplashCall, type SplashScript } from "./splashSim";
import type { Templates } from "./templates";
import type { Timeline, TLMark } from "./timeline";
import { COLOR, DUR } from "./tokens";

/** What the play shows on the still frame and the play cards' own tests (designed); the line of scrimmage at the offense's own 35. */
export const SPLASH = {
  formation: "shotgun",
  play: "playAction",
  pkg: "nickel",
  preset: "nickelCover3",
  los: CLIPBOARD.diagram.los,
} as const;

/** The phone wordmark, display 700 44 px (type.screenTitle's size), on one line only where "CLIPBOARD FOOTBALL" fits the frame. */
export function wordmarkOneLine(oneLineWidth: number, frameInner: number): boolean {
  return oneLineWidth <= frameInner + 0.5;
}

/** How long the menu waits for the save peek after the worker is ready before its first loop starts neutral (booth spec Decision 12). */
export const PEEK_WAIT_MS = 1000;

/**
 * Open 2's fallback (Joseph, 2026-11-29): if the peek missed its 250 ms budget, Continue's note
 * would name the teams only. It met the budget (figures and method in the booth spec's MB11 and
 * docs/PERF.md, 2026-11-29: measured in Node through vitest, not in a browser worker), so the note
 * carries the score and clock.
 */
export const PEEK_TEAMS_ONLY = false;

/** The play the still frame and the play cards' own tests use: shotgun play action against nickel Cover 3. */
export const SPLASH_CALL: SplashCall = { formation: SPLASH.formation, play: SPLASH.play, pkg: SPLASH.pkg, preset: SPLASH.preset };

/** Personnel counts for the two units (personnel.json, via the worker's UiData). */
export interface SplashPersonnel {
  readonly offense: Readonly<Partial<Record<string, number>>>;
  readonly defense: Readonly<Partial<Record<string, number>>>;
}

/**
 * The diagram's view (spec, splash.ts): `fit.s` px per yard, 55.3 yards across (x 0 is a yard in from
 * the left edge) by `fit.yards` deep, the top edge at diagramBox's top, so the offense attacks up.
 * Marks are max(14, 1.4 s) px. No turn and no camera: a coach's sheet doesn't scroll.
 */
export function clipDiagramView(fit: Pick<DiagramFit, "s" | "yards">, markPx: number | ((s: number) => number)): View {
  const s = fit.s;
  const D = CLIPBOARD.diagram;
  return { s, ox: 0, width: Math.round(D.widthYards * s), columnWidth: D.widthYards * s, height: Math.round(fit.yards * s), cameraY: diagramBox(fit.yards).top, markPx: typeof markPx === "number" ? markPx : markPx(s) };
}

/**
 * Loop `loop`'s offense (booth spec Decision 8, MB7): the human's team on loop 0, then the other,
 * alternating. `ink` is in the away team's frame (clipInk: O away, X home); the offense wears its
 * own marker as O and the defense the other's. The neutral ink is color.ink both ways.
 */
export function loopSide(loop: number, human: Team, ink: FieldInk): { readonly offense: Team; readonly ink: FieldInk } {
  const offense: Team = loop % 2 === 0 ? human : human === "home" ? "away" : "home";
  return { offense, ink: offense === "away" ? ink : { O: ink.X, X: ink.O } };
}

/**
 * The diagram as a still timeline: 11 O's and 11 X's on generic slots (`splash:` ids, so no mark
 * has a number), and the two calls' paths as its preview art, with no zones, bands or tethers.
 */
export function splashFrame(templates: Templates, personnel: SplashPersonnel, pxPerYard: number, call: SplashCall = SPLASH_CALL): Timeline {
  const los = SPLASH.los;
  const off = offenseArt(call.formation, call.play, slotsFromCounts(personnel.offense), templates, los, pxPerYard);
  const def = defenseArt(call.pkg, call.preset, slotsFromCounts(personnel.defense), templates, los, pxPerYard);
  const mark = (m: Art["marks"][number]): TLMark => ({ slot: m.slot, side: m.side, position: m.position, playerId: `splash:${m.side}:${m.slot}`, keys: [{ t: 0, x: m.x, y: m.y }], roles: [], fact: false, pathEnd: 0, pathStyle: "none", huddle: false });
  const art: Art = { marks: [...off.marks, ...def.marks], paths: [...off.paths, ...def.paths], bands: [], zones: [], tethers: [] };
  const ball: Key[] = [{ t: 0, x: MID_X, y: los }];
  return {
    los,
    firstDown: null,
    lineUpMs: 0,
    runoffMs: 0,
    runoff: null,
    setAt: Infinity,
    snapAt: Infinity,
    liveEnd: Infinity,
    settleMs: 0,
    holdMs: 0,
    total: 0,
    marks: art.marks.map(mark),
    ball,
    ballScale: [{ t: 0, s: 1 }],
    paths: [],
    labels: [],
    flags: [],
    holder: null,
    tackler: null,
    involved: [],
    rings: [],
    snapWindowEnd: 0,
    read: 0,
    preview: art,
  };
}

/** No labels (no mark has a number), paths at full strength, marker ink on the paper (no save: color.ink, no ring). */
export function splashOpts(textScale: number): FrameOpts {
  return { numbers: {}, ratings: {}, labelContent: "rating", focused: null, markLabels: "none", routeAlpha: 1, textScale, ink: clipInk(null) };
}

/** The art's marks as the simulation takes them: start, position and every path the art gives each one. */
export function simMarks(tl: Timeline): SimMark[] {
  const paths = tl.preview?.paths ?? [];
  return tl.marks.map((m) => {
    const k = m.keys[0] ?? { x: MID_X, y: tl.los };
    return { side: m.side, position: m.position, slot: m.slot, start: { x: k.x, y: k.y }, paths: paths.filter((q) => q.slot === m.slot && q.side === m.side).map((q) => ({ kind: q.kind, points: q.points, end: q.end })) };
  });
}

/** The point a fraction `f` (0 to 1) of the way along a polyline, by length. */
export function pointAlong(points: readonly Pt[], f: number): Pt {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot((points[i] as Pt).x - (points[i - 1] as Pt).x, (points[i] as Pt).y - (points[i - 1] as Pt).y);
  return pointAtDistance(points, Math.min(1, Math.max(0, f)) * total);
}

/** The diagram's box at its full 40 yards (diagramBox): every mark stays inside it. */
export function splashBounds(): { readonly bottom: number; readonly top: number } {
  return diagramBox(CLIPBOARD.diagram.yards);
}

/** How far (yards) the box a play runs in is pulled in from the canvas's top and bottom edges, so a
 * mark whose center the sim keeps 0.6 yd inside it is drawn whole, with a block's tick past its edge:
 * its radius plus 1 px of stroke and half a pixel for the canvas's rounded height, plus the tick's
 * BLOCK_TICK_YARDS, less the sim's 0.6 (CL53). */
export function splashInset(v: Pick<View, "s" | "markPx">): number {
  return Math.max(0, (v.markPx / 2 + 1.5) / v.s + BLOCK_TICK_YARDS - 0.6);
}

/**
 * One generated, played-out snap for loop `seed`: a random call for each side, lined up from the
 * play-card art (`art`, at the view's scale) at the offense's own 35, shifted only if it can't fit
 * `box` (the diagram's yards, diagramBox; 40 yards when not given), then simulated inside it.
 */
export function splashPlay(art: (call: SplashCall, pxPerYard: number) => Timeline, v: View, seed: number, call?: SplashCall, box: { readonly bottom: number; readonly top: number } = diagramBox(CLIPBOARD.diagram.yards)): SplashScript {
  const c = call ?? randomCall(rng(seed));
  const marks = simMarks(art(c, v.s));
  // The sim keeps a mark's center 0.6 yd inside its box; the whole mark (its radius and 1 px of
  // stroke or the ball's outline) must be drawn, so the box it gets is pulled in by the rest (CL53).
  const inset = splashInset(v);
  const b = { bottom: box.bottom + inset, top: box.top - inset };
  const dy = fitShift(marks, b.bottom, b.top);
  // A picture taller than the box is centered in it (fitShift); what still runs past an edge (the
  // backfield's drops, the deepest routes, on the shortest boxes) is drawn up to the edge, not off it:
  // every start, path point and the line of scrimmage (where the ball is snapped) is held where the sim
  // holds a mark's center, so no path, mark or ball leaves the canvas (CL53).
  const yIn = (y: number): number => Math.min(b.top - 0.6, Math.max(b.bottom + 0.6, y + dy));
  const moved = marks.map((m) => ({ ...m, start: { x: m.start.x, y: yIn(m.start.y) }, paths: m.paths.map((p) => ({ ...p, points: p.points.map((q) => ({ x: q.x, y: yIn(q.y) })) })) }));
  return simulateSplash(c, moved, { bottom: b.bottom, top: b.top, los: yIn(SPLASH.los) }, seed);
}

/** One loop around a snap (ms): fade in, set, the live play (its own length), a hold on the result, fade out. */
export const SPLASH_LOOP = { fadeIn: 300, set: 700, hold: 1400, fadeOut: 400 } as const;

/** Where `ms` falls in a loop around `script`: the step to show, the opacity, and whether the loop is over. */
export function splashClock(ms: number, script: SplashScript): { readonly step: number; readonly alpha: number; readonly done: boolean } {
  const L = SPLASH_LOOP;
  const live = (script.steps - 1) * DT * 1000;
  const last = script.steps - 1;
  if (ms < L.fadeIn) return { step: 0, alpha: Math.max(0, ms / L.fadeIn), done: false };
  let u = ms - L.fadeIn;
  if (u < L.set) return { step: 0, alpha: 1, done: false };
  u -= L.set;
  if (u < live) return { step: Math.min(last, Math.floor(u / (DT * 1000))), alpha: 1, done: false };
  u -= live;
  if (u < L.hold) return { step: last, alpha: 1, done: false };
  u -= L.hold;
  if (u < L.fadeOut) return { step: last, alpha: 1 - u / L.fadeOut, done: false };
  return { step: last, alpha: 0, done: true };
}

const sx = (v: View, x: number): number => v.ox + (1 + x) * v.s;
const sy = (v: View, y: number): number => (v.cameraY - y) * v.s;
/** A 1 px line's coordinate on a half pixel, so it stays sharp. */
const crisp = (p: number): number => Math.round(p - 0.5) + 0.5;
/** Under this many yards of a path drawn, nothing is drawn (the game's own floor, marks.pathPrimitives). */
const MIN_DRAWN = 0.25;
/** The printed rules' spacing, yards. */
const RULE_YARDS = 5;

/** The first `d` yards of a polyline. */
function cutAt(points: readonly Pt[], d: number): Pt[] {
  const out: Pt[] = [points[0] ?? { x: 0, y: 0 }];
  let left = d;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Pt;
    const b = points[i] as Pt;
    const seg = Math.hypot(b.x - a.x, b.y - a.y);
    if (seg >= left) {
      if (seg > 0) out.push({ x: a.x + ((b.x - a.x) * left) / seg, y: a.y + ((b.y - a.y) * left) / seg });
      return out;
    }
    out.push(b);
    left -= seg;
  }
  return out;
}

/**
 * The paths at `step` (booth spec Decision 8), in field yards: step 0 is the set, the call's designed
 * paths at full strength (the play card's own rule: cut back to the mark's edge, a minimum tick for a
 * short block); after it they fade over dur.base. From the snap each mark's followed path draws on,
 * as long as his distance along it and never longer, cut back to his edge while he is on it; it
 * takes its end cap (arrowhead, block tick, defense dot) once he has run it all. From the whistle
 * every followed path is drawn in full with its end cap (DESIGN.md Marks, Draw-on), rushes and
 * paths a mark left early included, cut back only where a mark stands on its end.
 */
export function splashPaths(script: SplashScript, step: number, edgeYards: number): PathPrim[] {
  const n = script.sides.length;
  const at = Math.max(0, Math.min(script.steps - 1, Math.floor(step)));
  const out: PathPrim[] = [];
  const fade = at === 0 ? 1 : previewFade({ snapAt: 0 }, at * DT * 1000, DUR.base);
  if (fade > 0) {
    for (const p of script.designed) {
      const pts = trimEnd(p.points, edgeYards) ?? (p.kind === "block" ? blockTick(p.points, edgeYards) : null);
      if (pts !== null) out.push({ side: p.side, points: pts, end: p.side === "X" ? "dot" : p.end, faint: true, fade, slot: p.slot });
    }
  }
  if (at === 0) return out;
  const whistle = at >= script.whistleStep;
  for (let j = 0; j < n; j++) {
    const route = script.routes[j];
    const d = script.along[at * n + j] ?? 0;
    if (route === undefined || route.points.length < 2 || (whistle ? route.length : d) < MIN_DRAWN) continue;
    const pts = whistle ? [...route.points] : cutAt(route.points, d);
    const tip = pts[pts.length - 1] as Pt;
    const mark = { x: script.pos[(at * n + j) * 2] ?? 0, y: script.pos[(at * n + j) * 2 + 1] ?? 0 };
    // Cut back to the mark's edge only where the mark is (the path's end is the mark now).
    const onIt = Math.hypot(tip.x - mark.x, tip.y - mark.y) <= edgeYards * 1.5;
    const drawn = onIt ? trimEnd(pts, edgeYards) : pts;
    if (drawn === null) continue;
    const side = script.sides[j] === "X" ? "X" : "O";
    const ended = whistle || d >= route.length - 1e-3;
    out.push({ side, points: drawn, end: !ended ? "none" : side === "X" ? "dot" : route.end, faint: false, fade: 1, slot: script.positions[j] ?? "" });
  }
  return out;
}

/**
 * The printed rules (DESIGN.md The play on the sheet, 1): 1 px color.clipRule across the full width
 * every 5 yards from the bottom edge, never on an edge, on half pixels.
 */
export function paintRules(g: CanvasRenderingContext2D, v: View, yards: number): void {
  g.strokeStyle = COLOR.clipRule;
  g.lineWidth = 1;
  g.setLineDash([]);
  g.beginPath();
  for (let k = RULE_YARDS; k < yards; k += RULE_YARDS) {
    const y = crisp(v.height - k * v.s);
    g.moveTo(0, y);
    g.lineTo(v.width, y);
  }
  g.stroke();
}

/** Marker ink for the paper: rings dropped (one stroke per path and mark). */
const marker = (ink: FieldInk): FieldInk => ({ O: { fill: ink.O.fill, ring: null }, X: { fill: ink.X.fill, ring: null } });

/**
 * One frame of a snap at `step`, over whatever the canvas already holds (the printed rules): the line
 * of scrimmage (2 px color.ink, round caps, across the full width at the play's shifted line), the
 * paths in marker (splashPaths, single strokes), the ball's dotted flight in color.ink from the throw
 * to where it is or came down, then the marks (no ring, no shadow) and the ball (cut out of a mark by
 * a color.clipSheet outline, no shadow), all at `alpha` (the loop's fade), O in `ink.O` (the offense).
 * No labels, rings, flags, down tag, carrier trail or moment.
 */
export function paintSplash(g: CanvasRenderingContext2D, v: View, script: SplashScript, step: number, alpha: number, ink: FieldInk = clipInk(null)): void {
  if (alpha <= 0) return;
  const m = marker(ink);
  const n = script.sides.length;
  const at = Math.max(0, Math.min(script.steps - 1, Math.floor(step)));
  const r = v.markPx / 2;
  g.globalAlpha = alpha;
  // The line of scrimmage: where the ball is snapped from.
  const los = sy(v, script.ball[1] ?? SPLASH.los);
  g.strokeStyle = COLOR.ink;
  g.lineWidth = 2;
  g.lineCap = "round";
  g.setLineDash([]);
  g.beginPath();
  g.moveTo(1, los);
  g.lineTo(v.width - 1, los);
  g.stroke();
  drawPaths(g, v, splashPaths(script, at, (r + 1) / v.s), m, 1, alpha);
  g.globalAlpha = alpha;
  if (script.throwStep >= 0 && at > script.throwStep) {
    const end = script.landStep >= 0 ? Math.min(at, script.landStep) : at;
    g.lineCap = "round";
    drawBallFlight(g, v, { x: script.ball[script.throwStep * 3] ?? 0, y: script.ball[script.throwStep * 3 + 1] ?? 0 }, { x: script.ball[end * 3] ?? 0, y: script.ball[end * 3 + 1] ?? 0 }, COLOR.ink);
  }
  for (let j = 0; j < n; j++) {
    const side = script.sides[j] === "X" ? "X" : "O";
    drawMark(g, side, m[side], sx(v, script.pos[(at * n + j) * 2] ?? 0), sy(v, script.pos[(at * n + j) * 2 + 1] ?? 0), r, false);
  }
  drawBall(g, v, script.ball[at * 3] ?? 0, script.ball[at * 3 + 1] ?? 0, script.ball[at * 3 + 2] ?? 1, { outline: COLOR.clipSheet, shadowed: false });
  g.lineCap = "butt";
  g.globalAlpha = 1;
}

/**
 * Runs the play on the clipboard's paper on `canvas`, sized from `fit` (diagramFit): the printed rules
 * (painted once per size, device pixel ratio and page scale into an offscreen canvas, then copied each
 * frame), and one generated snap after another over them until the canvas leaves the page or `stop` is
 * called. `art` null (league data still loading, or the save check not settled): the rules alone, no
 * marks. `still` (reduced motion): the designed play at the set, no loop. `teams` (clipInk of the
 * save's peek, null: no save) and `human` pick the marker colors and who has the ball first; a new
 * pair from setScene applies only at a loop boundary. `pageScale`: the page's scale k (phone layout
 * spec, Decision 15), 1 on every window that plays unscaled. `onLoop(offense, teams)`: called as each
 * loop starts (and once for the still frame), with the teams that loop shows, so the app can set the
 * diagram key. A hidden tab pauses the loop where it is (setHidden).
 */
export class SplashLoop {
  private raf = 0;
  running = false;
  /** The next loop's seed: random per visit, so the menu never opens on the same snap. */
  private seed = Math.floor(Math.random() * 2 ** 31);
  private cache: { readonly key: string; readonly canvas: HTMLCanvasElement } | null = null;
  /** The teams the loop shows now, and the pair waiting for the next loop boundary. */
  private shown = "";
  private next: { readonly teams: FieldInk; readonly human: Team } | null = null;
  /** When the current loop started (performance.now), moved on by the time the tab was hidden. */
  private born = 0;
  private hiddenAt: number | null = null;

  run(canvas: HTMLCanvasElement, fit: Pick<DiagramFit, "s" | "yards">, style: { readonly markYards: number; readonly markMinPx: number }, art: ((call: SplashCall, pxPerYard: number) => Timeline) | null, still: boolean, teams: FieldInk | null = null, human: Team = "away", pageScale = 1, onLoop?: (offense: Team, teams: FieldInk) => void): void {
    this.stop();
    this.next = null;
    // A new run repaints the rules.
    this.cache = null;
    const v = clipDiagramView(fit, (s) => Math.max(style.markMinPx, style.markYards * s));
    const box = diagramBox(fit.yards);
    // The backing store is the CSS size times the pixel ratio times the page's scale (phone layout spec, Decision 15).
    const dpr = (window.devicePixelRatio || 1) * pageScale;
    canvas.width = Math.max(1, Math.round(v.width * dpr));
    canvas.height = Math.max(1, Math.round(v.height * dpr));
    canvas.style.width = `${v.width}px`;
    canvas.style.height = `${v.height}px`;
    const g = canvas.getContext("2d");
    if (g === null) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    let ink = teams ?? clipInk(null);
    let hu = human;
    this.shown = teamsKey(ink, hu);
    const sheet = (): void => {
      g.clearRect(0, 0, v.width, v.height);
      this.paintRulesCached(g, v, fit.yards, dpr, pageScale);
    };
    if (art === null) {
      sheet();
      return;
    }
    if (still) {
      const side = loopSide(0, hu, ink);
      const script = splashPlay(art, v, 1, SPLASH_CALL, box);
      sheet();
      paintSplash(g, v, script, 0, 1, side.ink);
      onLoop?.(side.offense, ink);
      return;
    }
    this.running = true;
    let loop = 0;
    let side = loopSide(loop, hu, ink);
    let script = splashPlay(art, v, this.seed++, undefined, box);
    this.born = performance.now();
    // A restart while the tab is hidden keeps the loop held: its clock starts from here on return.
    if (this.hiddenAt !== null) this.hiddenAt = this.born;
    onLoop?.(side.offense, ink);
    const tick = (now: number): void => {
      if (!this.running) return;
      if (!canvas.isConnected) {
        this.stop();
        return;
      }
      let c = splashClock(now - this.born, script);
      if (c.done) {
        // A loop boundary: the save's teams, when they arrived during the play, apply only here.
        if (this.next !== null) {
          ink = this.next.teams;
          hu = this.next.human;
          this.shown = teamsKey(ink, hu);
          this.next = null;
          loop = 0;
        } else loop++;
        side = loopSide(loop, hu, ink);
        script = splashPlay(art, v, this.seed++, undefined, box);
        this.born = now;
        onLoop?.(side.offense, ink);
        c = splashClock(0, script);
      }
      sheet();
      paintSplash(g, v, script, c.step, c.alpha, side.ink);
      this.raf = requestAnimationFrame(tick);
    };
    sheet();
    this.raf = requestAnimationFrame(tick);
  }

  /** The teams (clipInk, null: no save) and the human's side for the running loop, from its next loop boundary; never mid-play. */
  setScene(teams: FieldInk | null, human: Team): void {
    if (!this.running) return;
    const t = teams ?? clipInk(null);
    const key = teamsKey(t, human);
    this.next = key === this.shown ? null : { teams: t, human };
  }

  /**
   * The tab was hidden or shown (phone layout spec, Decision 12; Every screen, Main menu): the loop
   * stops where it is and carries on from the same moment on return, never skipping ahead.
   */
  setHidden(hidden: boolean, now: number = performance.now()): void {
    if (hidden) {
      if (this.hiddenAt === null) this.hiddenAt = now;
      return;
    }
    if (this.hiddenAt !== null) this.born += now - this.hiddenAt;
    this.hiddenAt = null;
  }

  stop(): void {
    this.running = false;
    if (this.raf !== 0) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Copies the printed rules for (width, height, device pixel ratio, page scale), painting them first when that changed (spec CL17; the booth's MB10 pattern). */
  private paintRulesCached(g: CanvasRenderingContext2D, v: View, yards: number, dpr: number, pageScale: number): void {
    const key = JSON.stringify([v.width, v.height, dpr, pageScale]);
    if (this.cache?.key !== key) {
      const off = document.createElement("canvas");
      off.width = Math.max(1, Math.round(v.width * dpr));
      off.height = Math.max(1, Math.round(v.height * dpr));
      const og = off.getContext("2d");
      if (og === null) {
        // No offscreen 2D context: paint the rules straight onto the canvas.
        this.cache = null;
        paintRules(g, v, yards);
        return;
      }
      og.setTransform(dpr, 0, 0, dpr, 0, 0);
      paintRules(og, v, yards);
      this.cache = { key, canvas: off };
    }
    g.drawImage(this.cache.canvas, 0, 0, v.width, v.height);
  }
}

const teamsKey = (teams: FieldInk, human: Team): string => JSON.stringify([teams, human]);
