// The main menu's field, "From the Booth" (docs/specs/m2-main-menu-booth.md): the game's own field
// turned a quarter, end line to end line, as wide as the frame and as tall as the window leaves
// under the band. With a save, the saved game's two teams in their end zones and colors; without
// one, a neutral field. On it, a newly generated snap each loop (splashSim.ts), a designed toy and
// never model output: at the set the call's designed paths, then each path draws on behind its mark
// by his progress along it, the ball's flight dotted. Reduced motion: the designed play at the set.
//
// menuLayout, menuFieldView, menuScene, loopSide, splashFrame, splashPlay and splashClock are pure;
// paintSplash and SplashLoop paint.

import type { SavePeek } from "../engine/protocol";
import type { Team } from "../engine/types";
import { defenseArt, offenseArt, slotsFromCounts, type Art } from "./art";
import { drawBall, drawBallFlight, drawField, drawMark, drawPaths, NEUTRAL_INK, teamScene, withTurn, type FieldInk, type FieldScene, type FrameOpts, type View } from "./field";
import { cameraAt, COLUMN_YARDS, panCamera } from "./layout";
import { blockTick, previewFade, trimEnd, type PathPrim } from "./marks";
import { MID_X, type Key, type Pt } from "./motion";
import { DT, fitShift, pointAtDistance, randomCall, rng, simulateSplash, type SimMark, type SplashCall, type SplashScript } from "./splashSim";
import type { Templates } from "./templates";
import type { Timeline, TLMark } from "./timeline";
import { DUR, SPLASH_INK } from "./tokens";

/**
 * The field on the main menu (booth spec Decisions 5 and 8): 122 by 55.3 yards in view (end line to
 * end line plus a yard past each, sideline to sideline plus a yard each side); the line of scrimmage
 * at the offense's own 35, not drawn; every mark kept between the offense's own 10 and the
 * opponent's 20, so the toy never enters an end zone or shows a score.
 */
export const MENU_FIELD = { lengthYards: 122, widthYards: COLUMN_YARDS, los: 35, box: { bottom: 10, top: 80 } } as const;

/** What the play shows on the still frame and the play cards' own tests (designed). */
export const SPLASH = {
  formation: "shotgun",
  play: "playAction",
  pkg: "nickel",
  preset: "nickelCover3",
  los: MENU_FIELD.los,
  /** The content frame (CSS px, fixed): min(1040, window - 64) wide, 32 px padding. */
  frameMax: 1040,
  frameMargin: 64,
  framePadding: 32,
} as const;

/**
 * The main menu's layout values (booth spec Decision 2 and 4, designed, CSS px at 100% text): the
 * rows column, the band's column gap, the width of "CLIPBOARD" at type.hero and type.wordmark (from
 * the bundled Barlow Condensed 700, rounded up), the gap over the field, the field's smallest width,
 * and the text size from which the band is one column with no field.
 */
export const MENU_LAYOUT = { rowsCol: 400, gap: 48, heroWord: 390, smallWord: 230, fieldGap: 32, minField: 640, maxText: 150 } as const;

/**
 * The main menu on an upright phone (phone layout spec, Every screen, Main menu; DESIGN.md Main menu,
 * stacked): the field in game framing shows only when it is at least 30 yards tall; 24 px between it
 * and the brand above and the rows below (the one-column band's row gap).
 */
export const PHONE_MENU = { minYards: 30, gap: 24 } as const;

/** The phone wordmark, display 700 44 px (type.screenTitle's size), on one line only where "CLIPBOARD FOOTBALL" fits the frame. */
export function wordmarkOneLine(oneLineWidth: number, frameInner: number): boolean {
  return oneLineWidth <= frameInner + 0.5;
}

/**
 * The upright phone's menu field: full bleed, s = (width - side insets) / 55.3 as in a stacked game
 * (Decision 4), as tall as the room between the brand and the rows. Shown iff at least 30 yards
 * tall, text under 150% and Canvas 2D (DESIGN.md Main menu, stacked).
 */
export function phoneMenuField(o: { readonly width: number; readonly room: number; readonly insetLeft: number; readonly insetRight: number; readonly textSize: number; readonly canvas2d: boolean }): { readonly s: number; readonly yards: number; readonly show: boolean } {
  const s = Math.max(0, o.width - o.insetLeft - o.insetRight) / COLUMN_YARDS;
  const yards = s > 0 ? Math.max(0, o.room) / s : 0;
  return { s, yards, show: o.canvas2d && o.textSize < MENU_LAYOUT.maxText && yards >= PHONE_MENU.minYards };
}

/**
 * The menu scene (menuScene, away attacking) as the game frames it for `offense` attacking up: the
 * offense's end zone at the bottom, the defending team's at the top, the offense's ink as O. The home
 * name stays at midfield. The neutral scene is the same either way.
 */
export function portraitScene(scene: FieldScene, offense: Team): FieldScene {
  if (offense === "away") return scene;
  const out: FieldScene = { ...scene, bottomName: scene.topName, topName: scene.bottomName };
  return { ...out, ...(scene.endZones === undefined ? {} : { endZones: { bottom: scene.endZones.top, top: scene.endZones.bottom } }), ...(scene.ink === undefined ? {} : { ink: { O: scene.ink.X, X: scene.ink.O } }) };
}

/**
 * The portrait menu field's camera at each step of a snap, as in a game (DESIGN.md Camera): the line
 * of scrimmage `losFromTop` down at the set, then a pan only when the ball comes within `panEdge`
 * yards of an edge (panCamera, folded over the ball's steps).
 */
export function portraitCameras(script: Pick<SplashScript, "steps" | "ball">, yards: number, losFromTop: number, panEdge: number): Float64Array {
  const out = new Float64Array(Math.max(1, script.steps));
  let cam = cameraAt(script.ball[1] ?? SPLASH.los, yards, losFromTop);
  out[0] = cam;
  for (let i = 1; i < script.steps; i++) {
    cam = panCamera(cam, script.ball[i * 3 + 1] ?? 0, yards, panEdge);
    out[i] = cam;
  }
  return out;
}

/** The portrait field's frame (SplashLoop.run): its height, the side insets, the game's camera rule and the possession crossfade. */
export interface PortraitFrame {
  readonly height: number;
  readonly insetLeft: number;
  readonly insetRight: number;
  readonly losFromTop: number;
  readonly panEdge: number;
  readonly crossfadeMs: number;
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

export interface MenuLayout {
  readonly band: "two" | "one";
  /** type.hero (true) or type.wordmark (false, the wordmark's `small` class). */
  readonly hero: boolean;
  /** The field's width, CSS px, or null: hidden (`no-art`). */
  readonly fieldWidth: number | null;
}

/**
 * The one rule for the band, the wordmark and the field (booth spec Decisions 2 and 4). W is the
 * frame's inner width, t the text scale. Hero: two columns and W >= (400 + 390) t + 48; two columns:
 * W >= (400 + 230) t + 48; both only under 150% text. The field: F = floor(min(W, H * 122 / 55.3))
 * with H the window's height less the frame's padding, the 32 px gap and the band; hidden when F is
 * under 640, at 150% text or more, or without Canvas 2D.
 */
export function menuLayout(o: { readonly windowWidth: number; readonly windowHeight: number; readonly textSize: number; readonly canvas2d: boolean; readonly bandHeight: number }): MenuLayout {
  const L = MENU_LAYOUT;
  const t = o.textSize / 100;
  const w = Math.min(SPLASH.frameMax, o.windowWidth - SPLASH.frameMargin) - 2 * SPLASH.framePadding;
  const roomy = o.textSize < L.maxText;
  const two = roomy && w >= (L.rowsCol + L.smallWord) * t + L.gap;
  const hero = two && w >= (L.rowsCol + L.heroWord) * t + L.gap;
  const h = o.windowHeight - 2 * SPLASH.framePadding - L.fieldGap - o.bandHeight;
  const f = Math.floor(Math.min(w, (h * MENU_FIELD.lengthYards) / MENU_FIELD.widthYards));
  return { band: two ? "two" : "one", hero, fieldWidth: o.canvas2d && roomy && f >= L.minField ? f : null };
}

/**
 * The menu field's view for a box `width` px wide: s = width / 122, height width * 55.3 / 122, the
 * whole field from a yard past one end line to a yard past the other. `turn` 90: the offense's own
 * goal line on the left, attacking right; -90: attacking left.
 */
export function menuFieldView(width: number, markPx: number | ((s: number) => number), turn: 90 | -90 = 90): View {
  const s = width / MENU_FIELD.lengthYards;
  const height = Math.round((width * MENU_FIELD.widthYards) / MENU_FIELD.lengthYards);
  const columnWidth = MENU_FIELD.widthYards * s;
  // The top of the portrait frame is a yard past the far end line (the 50 is in the middle).
  return { s, ox: (height - columnWidth) / 2, width, columnWidth, height, cameraY: 50 + MENU_FIELD.lengthYards / 2, markPx: typeof markPx === "number" ? markPx : markPx(s), turn };
}

/**
 * The menu field's scene, in the frame of the away team attacking right (turn 90): with a peek, away
 * defends the left end zone and home the right, each in its end zone color with its nickname, the
 * home name at midfield and the matchup's ink (App's own rule, teamScene); with none, the neutral
 * field: turf end zones, no names, no ink. Never the line of scrimmage or the first-down line.
 */
export function menuScene(peek: Pick<SavePeek, "away" | "home"> | null): FieldScene {
  const endZoneYards = (MENU_FIELD.lengthYards - 2 - 100) / 2;
  return { ...teamScene(peek === null ? null : { away: peek.away, home: peek.home }, "away", { los: MENU_FIELD.los, firstDown: null, endZoneYards }), lines: false };
}

/**
 * Loop `loop`'s offense (booth spec Decision 8, MB7): the human's team on loop 0, then the other,
 * alternating. Away attacks right (turn 90), home left (-90). The offense wears its matchup ink and
 * the defense the other's; the neutral scene's ink is NEUTRAL_INK both ways.
 */
export function loopSide(loop: number, human: Team, scene: FieldScene): { readonly offense: Team; readonly turn: 90 | -90; readonly ink: FieldInk } {
  const offense: Team = loop % 2 === 0 ? human : human === "home" ? "away" : "home";
  const away = scene.ink ?? NEUTRAL_INK;
  return { offense, turn: offense === "away" ? 90 : -90, ink: offense === "away" ? away : { O: away.X, X: away.O } };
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

/** No labels (no mark has a number), paths at full strength, the neutral ink. */
export function splashOpts(textScale: number): FrameOpts {
  const ink = { O: { fill: SPLASH_INK.O, ring: SPLASH_INK.outline }, X: { fill: SPLASH_INK.X, ring: SPLASH_INK.outline } };
  return { numbers: {}, ratings: {}, labelContent: "rating", focused: null, markLabels: "none", routeAlpha: 1, textScale, ink };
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

/** The play's box in the offense's frame, field yards: its own 10 to the opponent's 20 (MENU_FIELD.box). */
export function splashBounds(): { readonly bottom: number; readonly top: number } {
  return MENU_FIELD.box;
}

/**
 * One generated, played-out snap for loop `seed`: a random call for each side, lined up from
 * the play-card art (`art`, at the view's scale) at the offense's own 35, shifted only if it can't
 * fit the box, then simulated.
 */
export function splashPlay(art: (call: SplashCall, pxPerYard: number) => Timeline, v: View, seed: number, call?: SplashCall): SplashScript {
  const c = call ?? randomCall(rng(seed));
  const marks = simMarks(art(c, v.s));
  const box = splashBounds();
  const dy = fitShift(marks, box.bottom, box.top);
  const moved = marks.map((m) => ({ ...m, start: { x: m.start.x, y: m.start.y + dy }, paths: m.paths.map((p) => ({ ...p, points: p.points.map((q) => ({ x: q.x, y: q.y + dy })) })) }));
  return simulateSplash(c, moved, { ...box, los: SPLASH.los + dy }, seed);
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
/** Under this many yards of a path drawn, nothing is drawn (the game's own floor, marks.pathPrimitives). */
const MIN_DRAWN = 0.25;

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
 * One frame of a snap at `step`, over whatever the canvas already holds (the cached field): the
 * paths (splashPaths), the ball's dotted flight from the throw to where it is or came down, then the
 * marks and the ball, all at `alpha` (the loop's fade), in `ink` (O the offense), turned with `v`.
 * No labels, rings, flags, down tag, carrier trail or moment.
 */
export function paintSplash(g: CanvasRenderingContext2D, v: View, script: SplashScript, step: number, alpha: number, ink: FieldInk = NEUTRAL_INK): void {
  if (alpha <= 0) return;
  withTurn(g, v, (pv) => {
    const n = script.sides.length;
    const at = Math.max(0, Math.min(script.steps - 1, Math.floor(step)));
    const r = pv.markPx / 2;
    drawPaths(g, pv, splashPaths(script, at, (r + 1) / pv.s), ink, 1, alpha);
    g.globalAlpha = alpha;
    if (script.throwStep >= 0 && at > script.throwStep) {
      const end = script.landStep >= 0 ? Math.min(at, script.landStep) : at;
      g.lineCap = "round";
      drawBallFlight(g, pv, { x: script.ball[script.throwStep * 3] ?? 0, y: script.ball[script.throwStep * 3 + 1] ?? 0 }, { x: script.ball[end * 3] ?? 0, y: script.ball[end * 3 + 1] ?? 0 });
    }
    for (let j = 0; j < n; j++) {
      const side = script.sides[j] === "X" ? "X" : "O";
      drawMark(g, side, ink[side], sx(pv, script.pos[(at * n + j) * 2] ?? 0), sy(pv, script.pos[(at * n + j) * 2 + 1] ?? 0), r);
    }
    drawBall(g, pv, script.ball[at * 3] ?? 0, script.ball[at * 3 + 1] ?? 0, script.ball[at * 3 + 2] ?? 1);
    g.lineCap = "butt";
    g.globalAlpha = 1;
  });
}

/**
 * Runs the main menu's field on `canvas`, `width` CSS px wide: the field (painted once per size,
 * device pixel ratio and scene into an offscreen canvas, then copied each frame), and one generated
 * snap after another over it until the canvas leaves the page or `stop` is called. `art` null
 * (league data still loading, or the save check not settled): the field alone, no marks. `still`
 * (reduced motion): the designed play at the set, no loop. `scene` (menuScene) and `human` pick the
 * teams and who has the ball first; a new pair from setScene applies only at a loop boundary.
 * `pageScale`: the page's scale k (phone layout spec, Decision 15), 1 on every window that plays unscaled.
 * `portrait` (an upright phone): the field in game framing, `portrait.height` tall, the team with the
 * ball attacking up and the camera by the game's rule; the view flips at each change of possession
 * with the game's crossfade. A hidden tab pauses the loop where it is (setHidden).
 */
export class SplashLoop {
  private raf = 0;
  running = false;
  /** The next loop's seed: random per visit, so the menu never opens on the same snap. */
  private seed = Math.floor(Math.random() * 2 ** 31);
  private cache: { readonly key: string; readonly canvas: HTMLCanvasElement } | null = null;
  /** The scene the loop shows now, and the one waiting for the next loop boundary. */
  private shown = "";
  private next: { readonly scene: FieldScene; readonly human: Team } | null = null;
  /** When the current loop started (performance.now), moved on by the time the tab was hidden. */
  private born = 0;
  private hiddenAt: number | null = null;
  /** The possession flip's crossfade (upright only): the field before the flip, fading out over the new one. */
  private fade: { readonly tv: View; readonly fs: FieldScene; readonly at: number } | null = null;

  run(canvas: HTMLCanvasElement, width: number, style: { readonly markYards: number; readonly markMinPx: number }, art: ((call: SplashCall, pxPerYard: number) => Timeline) | null, still: boolean, scene: FieldScene = menuScene(null), human: Team = "away", pageScale = 1, portrait: PortraitFrame | null = null): void {
    this.stop();
    this.next = null;
    // A new run repaints the field (the fonts may have arrived since the last one).
    this.cache = null;
    const markFn = (s: number): number => Math.max(style.markMinPx, style.markYards * s);
    const v = portrait === null ? menuFieldView(width, markFn, 90) : portraitView(width, portrait, markFn);
    // The backing store is the CSS size times the pixel ratio times the page's scale (phone layout spec, Decision 15).
    const dpr = (window.devicePixelRatio || 1) * pageScale;
    canvas.width = Math.max(1, Math.round(v.width * dpr));
    canvas.height = Math.max(1, Math.round(v.height * dpr));
    canvas.style.width = `${v.width}px`;
    canvas.style.height = `${v.height}px`;
    const g = canvas.getContext("2d");
    if (g === null) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    let sc = scene;
    let hu = human;
    this.shown = sceneKey(sc, hu);
    // The view a loop draws in: turned on a wide frame; upright, the offense attacking up, its scene.
    const frame = (s: FieldScene, side: ReturnType<typeof loopSide>): { readonly tv: View; readonly fs: FieldScene } => (portrait === null ? { tv: { ...v, turn: side.turn }, fs: s } : { tv: v, fs: portraitScene(s, side.offense) });
    const field = (tv: View, fs: FieldScene): void => {
      g.clearRect(0, 0, v.width, v.height);
      if (portrait === null) this.paintField(g, v, fs, dpr);
      else this.paintTall(g, tv, fs, dpr, 1);
    };
    if (art === null) {
      const f0 = frame(sc, loopSide(0, hu, sc));
      field(f0.tv, f0.fs);
      return;
    }
    const camerasFor = (script: SplashScript): Float64Array | null => (portrait === null ? null : portraitCameras(script, v.height / v.s, portrait.losFromTop, portrait.panEdge));
    if (still) {
      const side = loopSide(0, hu, sc);
      const f = frame(sc, side);
      const script = splashPlay(art, f.tv, 1, SPLASH_CALL);
      const cams = camerasFor(script);
      const tv = cams === null ? f.tv : { ...f.tv, cameraY: cams[0] ?? f.tv.cameraY };
      field(tv, f.fs);
      paintSplash(g, tv, script, 0, 1, side.ink);
      return;
    }
    this.running = true;
    let loop = 0;
    let side = loopSide(loop, hu, sc);
    let f = frame(sc, side);
    let script = splashPlay(art, f.tv, this.seed++);
    let cams = camerasFor(script);
    this.born = performance.now();
    // A restart while the tab is hidden keeps the loop held: its clock starts from here on return.
    if (this.hiddenAt !== null) this.hiddenAt = this.born;
    this.fade = null;
    const tick = (now: number): void => {
      if (!this.running) return;
      if (!canvas.isConnected) {
        this.stop();
        return;
      }
      let c = splashClock(now - this.born, script);
      if (c.done) {
        const before = { tv: { ...f.tv, cameraY: cams?.[cams.length - 1] ?? f.tv.cameraY }, fs: f.fs };
        // A loop boundary: the save's teams, when they arrived during the play, apply only here.
        if (this.next !== null) {
          sc = this.next.scene;
          hu = this.next.human;
          this.shown = sceneKey(sc, hu);
          this.next = null;
          loop = 0;
        } else loop++;
        side = loopSide(loop, hu, sc);
        f = frame(sc, side);
        script = splashPlay(art, f.tv, this.seed++);
        cams = camerasFor(script);
        this.born = now;
        if (portrait !== null && portrait.crossfadeMs > 0 && JSON.stringify(before.fs) !== JSON.stringify(f.fs)) this.fade = { ...before, at: now };
        c = splashClock(0, script);
      }
      const tv = cams === null ? f.tv : { ...f.tv, cameraY: cams[Math.max(0, Math.min(cams.length - 1, c.step))] ?? f.tv.cameraY };
      field(tv, f.fs);
      const fade = this.fade;
      if (fade !== null && portrait !== null) {
        const k = (now - fade.at) / portrait.crossfadeMs;
        if (k >= 1) this.fade = null;
        else this.paintTall(g, fade.tv, fade.fs, dpr, 1 - k);
      }
      paintSplash(g, tv, script, c.step, c.alpha, side.ink);
      this.raf = requestAnimationFrame(tick);
    };
    field(cams === null ? f.tv : { ...f.tv, cameraY: cams[0] ?? f.tv.cameraY }, f.fs);
    this.raf = requestAnimationFrame(tick);
  }

  /** The teams (menuScene) and the human's side for the running loop, from its next loop boundary; never mid-play. */
  setScene(scene: FieldScene, human: Team): void {
    if (!this.running) return;
    const key = sceneKey(scene, human);
    this.next = key === this.shown ? null : { scene, human };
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
    if (this.hiddenAt !== null) {
      // The play and a running crossfade both carry on from where they stopped.
      const away = now - this.hiddenAt;
      this.born += away;
      if (this.fade !== null) this.fade = { ...this.fade, at: this.fade.at + away };
    }
    this.hiddenAt = null;
  }

  stop(): void {
    this.running = false;
    if (this.raf !== 0) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  /** Copies the field for (width, device pixel ratio, scene), painting it first when that changed (booth spec Decision 5, MB10). */
  private paintField(g: CanvasRenderingContext2D, v: View, scene: FieldScene, dpr: number): void {
    const key = JSON.stringify([v.width, dpr, scene]);
    if (this.cache?.key !== key) {
      const off = document.createElement("canvas");
      off.width = Math.max(1, Math.round(v.width * dpr));
      off.height = Math.max(1, Math.round(v.height * dpr));
      const og = off.getContext("2d");
      if (og === null) {
        // No offscreen 2D context: paint the field straight onto the canvas.
        this.cache = null;
        drawField(g, v, scene, 1);
        return;
      }
      og.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawField(og, v, scene, 1);
      this.cache = { key, canvas: off };
    }
    g.drawImage(this.cache.canvas, 0, 0, v.width, v.height);
  }

  /**
   * The portrait field at `v`'s camera, at `alpha`: the whole field, end line to end line plus a yard,
   * painted once per (width, device pixel ratio, scene) into a tall offscreen canvas and copied from
   * the camera's place. One canvas per scene is kept, so the crossfade's old field costs no repaint.
   */
  private paintTall(g: CanvasRenderingContext2D, v: View, scene: FieldScene, dpr: number, alpha: number): void {
    const top = 50 + MENU_FIELD.lengthYards / 2;
    const tall: View = { ...v, height: Math.ceil(MENU_FIELD.lengthYards * v.s), cameraY: top };
    const key = JSON.stringify([v.width, v.s, dpr, scene]);
    let off = this.tall.get(key) ?? null;
    if (off === null) {
      off = document.createElement("canvas");
      off.width = Math.max(1, Math.round(tall.width * dpr));
      off.height = Math.max(1, Math.round(tall.height * dpr));
      const og = off.getContext("2d");
      if (og === null) {
        drawField(g, v, scene, 1);
        return;
      }
      og.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawField(og, tall, scene, 1);
      // The upright field shows two scenes (each side attacking up): keep those, drop older ones.
      if (this.tall.size >= 2) this.tall.clear();
      this.tall.set(key, off);
    }
    const sy = Math.max(0, (top - v.cameraY) * v.s * dpr);
    const sh = Math.min(off.height - sy, v.height * dpr);
    if (sh <= 0) return;
    g.save();
    g.globalAlpha = alpha;
    g.drawImage(off, 0, sy, off.width, sh, 0, 0, v.width, sh / dpr);
    g.restore();
  }

  private readonly tall = new Map<string, HTMLCanvasElement>();
}

/**
 * The upright menu field's view (phone layout spec, Main menu): the game's portrait frame, full
 * bleed, s = (width - side insets) / 55.3, `frame.height` tall, no turn. The camera is set per step.
 */
export function portraitView(width: number, frame: Pick<PortraitFrame, "height" | "insetLeft" | "insetRight">, markPx: (s: number) => number): View {
  const columnWidth = Math.max(0, width - frame.insetLeft - frame.insetRight);
  const s = columnWidth / COLUMN_YARDS;
  return { s, ox: frame.insetLeft, width, columnWidth, height: Math.round(frame.height), cameraY: cameraAt(SPLASH.los, s > 0 ? frame.height / s : 0), markPx: markPx(s) };
}

const sceneKey = (scene: FieldScene, human: Team): string => JSON.stringify([scene, human]);
