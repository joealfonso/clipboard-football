// Plays a timeline on the field canvas with requestAnimationFrame, at a speed step or skip; Space
// skips to the whistle. Reduced motion shows only the final frame (no paths), and cuts the camera
// and the possession flip. A jump to the end (reduced motion, skip) still holds the whistle frame
// for at least the designed hold, so it is painted before a flip replaces it (Space ends the
// hold; a player card pauses it).
// The animator reads the timeline and decides nothing.

import { drawField, drawFrame, markPositions, viewOf, type FieldScene, type FrameDrawn, type FrameOpts, type SideInk } from "./field";
import { BANNER_T, momentEnd, type Moment } from "./moments";
import { cameraAt, followCamera, panCamera, respotCamera, respotOf, screenX, type Layout, type RespotPan } from "./layout";
import { DUR } from "./tokens";
import { at, type Timeline } from "./timeline";
import type { Templates } from "./templates";
import type { SpeedSetting } from "./screens";
import { nextSpeed, speedFactor } from "./speed";

export interface PlayOpts {
  readonly speed: SpeedSetting;
  /** The fastest the holds after the whistle run (data/ui/motion.json playSpeeds.holdCap); absent: at the speed. */
  readonly holdCap?: number;
  readonly reducedMotion: boolean;
  /** The game clock to show during the run-off beat. */
  readonly onClock: (seconds: number) => void;
  /** The snap, when the animation reaches it (the play rail shows the calls from then). */
  readonly onSnap?: () => void;
  /** The moment the committed play fired (DESIGN.md Moments) and its banner team's colors. */
  readonly moment?: { readonly moment: Moment; readonly ink: SideInk | null };
  /**
   * Once, when a banner's sub line appears (or at once on a jump to the end): the bug shows the
   * new score and possession on that frame, so the two never disagree.
   */
  readonly onMoment?: () => void;
}

/** The scene's team colors and down tag, when it has them, over the frame options. */
export function withScene(o: FrameOpts, scene: FieldScene): FrameOpts {
  return { ...o, ...(scene.ink === undefined ? {} : { ink: scene.ink }), ...(scene.downTag === undefined ? {} : { downTag: scene.downTag }) };
}

export class Animator {
  private raf = 0;
  private current: { tl: Timeline; scene: FieldScene } | null = null;
  private idleScene: FieldScene | null = null;
  private t = 0;
  private camera = 0;
  /** Timeline ms per wall ms from the line-up to the whistle, and the most it may be in the hold after it. */
  private speedFactor = 1;
  private holdCap = Infinity;
  private finish: (() => void) | null = null;
  private skipRequested = false;
  /** A player card holds the play. */
  private paused = false;
  /**
   * The tab is hidden (phone layout spec, Decision 12): the play's clock, a moment's hold and the
   * whistle hold stop where they are, and carry on from the same t when it shows again.
   */
  private frozen = false;
  /** Counts returns from hidden: a running frame loop takes the gap as 0 ms, not as time played. */
  private wakes = 0;
  /** The last play's final frame, for the dead ball's state 1 (Pre-snap). */
  private last: { tl: Timeline; scene: FieldScene; t: number; camera: number } | null = null;
  private stillRaf = 0;
  /** The whistle-frame hold after a jump to the end (reduced motion, skip), so the frame is painted. */
  private holdTimer: ReturnType<typeof setTimeout> | null = null;
  /** Ms of that hold still to run, and when its timer started (a player card pauses it). */
  private holdLeft = 0;
  private holdFrom = 0;
  /** A jump-to-end hold is pending (running, or paused by a player card). */
  private holding = false;
  /** Timeline ms per wall ms while a play runs in real time; null otherwise (reduced motion, Skip, a still). The carrier trail draws only then. */
  private liveSpeed: number | null = null;
  /** Fires the playing timeline's onMoment once. */
  private tellMoment: (() => void) | null = null;
  /**
   * The playing timeline's moment: `bt` is wall-clock ms since it began (-1 before the whistle),
   * `holdMs` its whole hold in wall ms, `still` the end state at once (reduced motion, Skip).
   */
  private moment: { readonly moment: Moment; readonly ink: SideInk | null; bt: number; holdMs: number; still: boolean } | null = null;
  /**
   * The replay record (docs/specs/m2-play-scrubber.md, PS1): the last play() timeline and scene,
   * kept until the next play(). idle, still, restoreLast and replayMoment never clear it.
   */
  private record: { readonly tl: Timeline; readonly scene: FieldScene } | null = null;
  /** While the scrub bar holds a frame: what the field showed before its first touch (the resting frame); null at rest. */
  private scrubRest: { readonly current: { tl: Timeline; scene: FieldScene } | null; readonly idleScene: FieldScene | null; readonly t: number; readonly camera: number } | null = null;
  private scrubRaf = 0;
  /** A replay is running (paused by a player card included). */
  private replaying = false;
  /** The standout plate on the frame painted last (a tap on it opens his card), canvas px; null with none. */
  private drawnPlate: FrameDrawn["plate"] = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly layout: () => Layout,
    private readonly templates: () => Templates,
    private readonly frameOpts: () => FrameOpts,
    /** The page's scale k (phone layout spec, Decision 15): the backing store is the CSS size times the pixel ratio times k. */
    private readonly pageScale: () => number = () => 1,
  ) {}

  /** Timeline ms per wall ms in the hold after the whistle. */
  private get holdFactor(): number {
    return Math.min(this.speedFactor, this.holdCap);
  }

  /** `t` after `wall` ms: at the speed up to the whistle, then at the hold's. */
  private advanced(t: number, wall: number, liveEnd: number): number {
    const live = t + wall * this.speedFactor;
    if (live <= liveEnd || this.holdFactor === this.speedFactor) return live;
    const left = Math.max(0, liveEnd - t);
    return t + left + (wall - left / this.speedFactor) * this.holdFactor;
  }

  get playing(): boolean {
    return this.finish !== null;
  }

  /** The canvas's device pixels per CSS px: the pixel ratio times the page scale k. */
  private pixelRatio(): number {
    return (window.devicePixelRatio || 1) * this.pageScale();
  }

  private ctx(): CanvasRenderingContext2D | null {
    const l = this.layout();
    const dpr = this.pixelRatio();
    const w = Math.max(1, Math.round(l.field.width * dpr));
    const h = Math.max(1, Math.round(l.field.height * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.canvas.style.width = `${l.field.width}px`;
      this.canvas.style.height = `${l.field.height}px`;
    }
    const g = this.canvas.getContext("2d");
    g?.setTransform(dpr, 0, 0, dpr, 0, 0);
    return g;
  }

  private startCamera(los: number): number {
    const l = this.layout();
    return cameraAt(los, viewYards(l), this.templates().field.losFromTop) + viewOffset(l);
  }

  /** The play's camera following the ball, inside the layout's view (the whole canvas on desktop). */
  private follow(camera: number, ballY: number): number {
    const l = this.layout();
    const off = viewOffset(l);
    return panCamera(camera - off, ballY, viewYards(l), this.templates().field.panEdgeYards) + off;
  }

  /** The camera a pan would have left at the end (the 50 ms fold and the respot's pan; the scrub bar's camera at the end, PS7), inside the layout's view. */
  private endCamera(tl: Timeline, reduced: boolean): number {
    const l = this.layout();
    const f = this.templates().field;
    return followCamera(tl, tl.total, viewYards(l), f.losFromTop, f.panEdgeYards, this.respotPan(reduced)) + viewOffset(l);
  }

  /** The respot's pan (R16): dur.snap, a cut under reduced motion (the last play's setting, or the App's). */
  private respotPan(reduced = this.reduceCamera): RespotPan {
    return { ms: DUR.snap, reduced };
  }

  /**
   * Stacked mode (phone layout spec, The snap and the return): the camera the frame is drawn at, in
   * place of the play's own, while the calling board shows and through the snap and the return. The
   * animator still keeps its own camera (rawCamera) and decides nothing from this one. Null: its own.
   */
  cameraOverride: (() => number | null) | null = null;

  private shownCamera(): number {
    return this.cameraOverride?.() ?? this.camera;
  }

  /** The play's own camera (field y at the canvas's top), whatever the override draws. */
  rawCamera(): number {
    return this.camera;
  }

  /**
   * The dead-ball view: the last play's final frame if it's in this frame, else an empty field.
   * Without keepLast the last play's frame is gone for good (a possession flip): restoreLast never
   * brings it back in the old orientation.
   */
  idle(scene: FieldScene, keepLast: boolean, crossfade: boolean): void {
    this.dropScrub();
    const before = crossfade ? this.snapshot() : null;
    this.idleScene = scene;
    if (this.finish === null) this.liveSpeed = null;
    if (!keepLast) {
      this.current = null;
      this.last = null;
    }
    if (this.current === null) this.camera = this.startCamera(scene.los);
    this.redraw();
    if (before !== null) this.fade(before);
  }

  /** Called after every redraw: the calling screen's board draws the same frame (U1). */
  onRedraw: (() => void) | null = null;

  /**
   * The frame the field shows now: the play or still on it at its time, or the idle field (the ball
   * on the line). The calling screen's board draws exactly this (U1, CB2); null before any.
   */
  shown(): { readonly tl: Timeline; readonly scene: FieldScene; readonly t: number } | null {
    if (this.current !== null) return { tl: this.current.tl, scene: this.current.scene, t: this.t };
    if (this.idleScene !== null) return { tl: emptyTimeline(this.idleScene.los), scene: this.idleScene, t: 0 };
    return null;
  }

  /**
   * The layout changed its view under the field (a phone turned between stacked and short, phone
   * layout spec Decision 12, PH20): the camera becomes followCamera at the same t at the new visible
   * yards, so the ball stays in view; the t, the play and its record are untouched. Idle: the line of
   * scrimmage goes back to its place in the new view. The saved whistle frame's camera is recomputed the same way.
   */
  relayout(): void {
    const l = this.layout();
    // Before the game data loads there is no field to place (the App asks for its templates late).
    const f = (this.templates() as Templates | null)?.field;
    if (f === undefined) return;
    if (this.current !== null) {
      this.camera = followCamera(this.current.tl, this.t, viewYards(l), f.losFromTop, f.panEdgeYards, this.respotPan()) + viewOffset(l);
      const r = this.respotFrom === null ? null : respotOf(this.current.tl);
      if (r !== null) this.respotFrom = followCamera(this.current.tl, r.t, viewYards(l), f.losFromTop, f.panEdgeYards, null);
    }
    else if (this.idleScene !== null) this.camera = this.startCamera(this.idleScene.los);
    // The saved whistle frame too: restoreLast and replayMoment draw it at this camera, so it must be
    // the new view's, or a penalty, challenge or review moment after a turn draws the old one.
    if (this.last !== null) this.last = { ...this.last, camera: followCamera(this.last.tl, this.last.t, viewYards(l), f.losFromTop, f.panEdgeYards, this.respotPan()) + viewOffset(l) };
  }

  /** Redraws whatever is on the field now (after a resize or a settings change). */
  redraw(): void {
    this.paint();
    this.onRedraw?.();
  }

  private paint(): void {
    const g = this.ctx();
    if (g === null) return;
    const l = this.layout();
    const v = viewOf(l, this.shownCamera());
    this.drawnPlate = null;
    if (this.current !== null) {
      drawField(g, v, this.current.scene, this.frameOpts().textScale);
      const { paths: want, ...o } = { ...withScene(this.frameOpts(), this.current.scene), pixelRatio: this.pixelRatio() };
      const m = this.moment;
      // Paths only on the record's scrub or replay frames (phone replay mode, Paths on); never while a
      // play runs, through its whistle hold, on Skip or reduced motion (docs/specs/m2-hide-paths-replay-toggle.md, AC 8).
      const paths = want === true && this.scrubRest !== null;
      const drawn = drawFrame(g, v, this.current.tl, this.t, { ...o, ...(paths ? { paths } : {}), ...(this.liveSpeed === null ? {} : { live: { speed: this.liveSpeed } }), ...(m === null ? {} : { moment: { moment: m.moment, ink: m.ink, bt: m.bt, holdMs: m.holdMs, still: m.still } }) }) as FrameDrawn | undefined;
      // A wrapped drawFrame (a test's spy) may give nothing back: no plate then.
      this.drawnPlate = drawn?.plate ?? null;
    } else if (this.idleScene !== null) {
      drawField(g, v, this.idleScene, this.frameOpts().textScale);
      // The ball waits on the line.
      drawFrame(g, v, { ...emptyTimeline(this.idleScene.los) }, 0, withScene(this.frameOpts(), this.idleScene));
    }
  }

  private snapshot(): HTMLCanvasElement | null {
    if (this.canvas.width === 0) return null;
    const c = document.createElement("canvas");
    c.width = this.canvas.width;
    c.height = this.canvas.height;
    c.getContext("2d")?.drawImage(this.canvas, 0, 0);
    return c;
  }

  private fade(from: HTMLCanvasElement): void {
    const ms = this.templates().timing.crossfadeMs;
    const t0 = performance.now();
    const step = (): void => {
      const f = (performance.now() - t0) / ms;
      this.redraw();
      if (f >= 1) return;
      const g = this.canvas.getContext("2d");
      if (g === null) return;
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1 - f;
      g.drawImage(from, 0, 0);
      g.restore();
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /**
   * A still frame (the Calling state): your lineup and their huddle. With `glideMs` the marks slide
   * from the frame shown before (the timeline already carries the glide keys); 0 cuts.
   */
  still(tl: Timeline, scene: FieldScene, glideMs: number): void {
    this.dropScrub();
    cancelAnimationFrame(this.stillRaf);
    this.liveSpeed = null;
    this.current = { tl, scene };
    this.camera = this.startCamera(tl.los);
    if (glideMs <= 0) {
      this.t = 1e9;
      this.redraw();
      return;
    }
    const t0 = performance.now();
    const step = (): void => {
      this.t = Math.min(glideMs, performance.now() - t0);
      this.redraw();
      if (this.t < glideMs) this.stillRaf = requestAnimationFrame(step);
    };
    this.t = 0;
    this.redraw();
    this.stillRaf = requestAnimationFrame(step);
  }

  /** Back to the last play's whistle frame (Esc to a first screen, or the mouse leaving the cards). */
  restoreLast(scene: FieldScene): void {
    this.dropScrub();
    cancelAnimationFrame(this.stillRaf);
    this.liveSpeed = null;
    if (this.last === null) {
      this.current = null;
      this.idleScene = scene;
      this.camera = this.startCamera(scene.los);
    } else {
      this.current = { tl: this.last.tl, scene: this.last.scene };
      this.t = this.last.t;
      this.camera = this.last.camera;
    }
    this.redraw();
  }

  /** The camera now (field y at the canvas's top edge), for placing overlays. */
  cameraY(): number {
    return this.shownCamera();
  }

  /** The ball's canvas x in the frame shown, or null with no play on the field. */
  ballX(): number | null {
    if (this.current === null) return null;
    return screenX(this.layout(), at(this.current.tl.ball, this.t).x);
  }

  /** The standout plate on the frame shown (moment.standout), for a tap or click on it: his id and its box, canvas px. */
  plate(): FrameDrawn["plate"] {
    return this.current === null ? null : this.drawnPlate;
  }

  /** The current frame's marks in canvas px, for hovering a mark. */
  marks(): { id: string; x: number; y: number }[] {
    if (this.current === null) return [];
    return markPositions(viewOf(this.layout(), this.shownCamera()), this.current.tl, this.t);
  }

  /** The play's clock is stopped: a player card is open, or the tab is hidden. */
  private get stopped(): boolean {
    return this.paused || this.frozen;
  }

  /** A player card is open: hold the play where it is (the whistle hold after a jump too). */
  pause(): void {
    if (this.paused) return;
    const was = this.stopped;
    this.paused = true;
    if (!was) this.haltHold();
  }

  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    if (!this.stopped) this.restartHold();
  }

  /**
   * The tab was hidden or shown (`visibilitychange`, Decision 12): hidden stops the play's clock,
   * its moment and its holds at the current t; shown carries on from that t at once. Independent
   * of a player card's pause: neither ends the other.
   */
  setHidden(hidden: boolean): void {
    if (this.frozen === hidden) return;
    const was = this.stopped;
    this.frozen = hidden;
    if (hidden) {
      if (!was) this.haltHold();
      return;
    }
    this.wakes++;
    if (!this.stopped) this.restartHold();
  }

  /** Stops a running whistle hold's timer, keeping what is left of it. */
  private haltHold(): void {
    if (this.holding && this.holdTimer !== null) {
      this.clearHoldTimer();
      this.holdLeft = Math.max(0, this.holdLeft - (performance.now() - this.holdFrom));
    }
  }

  private restartHold(): void {
    if (this.holding && this.holdTimer === null) this.startHold();
  }

  /** Plays one timeline; resolves at the end of the hold. */
  play(tl: Timeline, scene: FieldScene, o: PlayOpts): Promise<void> {
    this.stop();
    this.record = { tl, scene };
    this.current = { tl, scene };
    this.camera = this.startCamera(tl.los);
    this.skipRequested = false;
    this.speedFactor = speedFactor(o.speed);
    this.holdCap = o.holdCap ?? Infinity;
    this.reduceCamera = o.reducedMotion;
    const toEnd = o.reducedMotion || o.speed === "skip";
    this.liveSpeed = toEnd ? null : this.speedFactor;
    const mo = o.moment;
    const end = mo === undefined ? tl.total : momentEnd(tl, mo.moment);
    this.moment = mo === undefined ? null : { moment: mo.moment, ink: mo.ink, bt: -1, holdMs: (end - tl.liveEnd) / this.holdFactor, still: false };
    let told = false;
    const tell = (): void => {
      if (told) return;
      told = true;
      o.onMoment?.();
    };
    this.tellMoment = tell;
    return new Promise((resolve) => {
      this.finish = () => {
        this.finish = null;
        this.liveSpeed = null;
        this.moment = null;
        tell();
        resolve();
      };
      if (toEnd) {
        this.jumpToEnd(o, true);
        return;
      }
      let last = performance.now();
      let woke = this.wakes;
      this.t = 0;
      let snapped = false;
      // R16: a respot at the whistle the ball would leave the view by: the camera pans to it from
      // where it was at the jump, over dur.snap in the timeline's t, as followCamera does.
      const respot = respotOf(tl);
      this.respotFrom = null;
      const frame = (now: number): void => {
        // Back from a hidden tab: the time away is not play time (Decision 12).
        if (woke !== this.wakes) {
          woke = this.wakes;
          last = now;
        }
        // A slow frame's own time can be earlier than the start: never step back (the clock would show over its start).
        now = Math.max(now, last);
        const wall = this.stopped ? 0 : now - last;
        last = now;
        if (this.skipRequested) {
          // Space during the whistle hold ends it at once (moments included); during the live play it jumps to the whistle.
          if (this.t >= tl.liveEnd) {
            // The camera cuts to where the respot's pan ends (R16), as jumpToEnd does, so the resting
            // board and the saved whistle frame never keep a half-panned view.
            this.camera = this.endCamera(tl, o.reducedMotion);
            this.t = tl.total;
            this.last = { tl, scene, t: tl.total, camera: this.camera };
            this.finish?.();
            return;
          }
          this.jumpToEnd(o, false);
          return;
        }
        const from = this.t;
        this.t = Math.min(end, this.advanced(from, wall, tl.liveEnd));
        if (this.liveSpeed !== null) this.liveSpeed = this.t >= tl.liveEnd ? this.holdFactor : this.speedFactor;
        if (!snapped && this.t >= tl.snapAt) {
          snapped = true;
          o.onSnap?.();
        }
        // Through the first frame past the run-off too: at a fast step that is far enough past its last frame to leave seconds on the clock.
        if (tl.runoff !== null && (from < tl.runoffMs || from === 0)) {
          const f = tl.runoffMs === 0 ? 1 : Math.min(1, this.t / tl.runoffMs);
          o.onClock(Math.round(tl.runoff.from - (tl.runoff.from - tl.runoff.to) * f));
        }
        // The camera follows the ball by its samples, so past the hold's cap one frame takes the samples 1x
        // would have: a ball that goes out and back between two frames still moves it, and the last frame is 1x's.
        const samples = this.speedFactor > this.holdFactor ? Math.ceil(this.speedFactor) : 1;
        for (let i = 1, s = from; i <= samples; i++) {
          s = i === samples ? this.t : Math.min(end, this.advanced(s, wall / samples, tl.liveEnd));
          if (respot !== null && s >= respot.t) {
            const l = this.layout();
            const off = viewOffset(l);
            this.respotFrom ??= this.camera - off;
            this.camera = respotCamera(this.respotFrom, respot, s, viewYards(l), this.templates().field.panEdgeYards, this.respotPan(o.reducedMotion), tl.total) + off;
          } else if (s >= tl.snapAt) this.camera = this.follow(this.camera, at(tl.ball, Math.min(s, tl.liveEnd)).y);
        }
        // The moment's own clock is wall time (Motion (UI) durations never scale); only the hold scales, up to its cap.
        const mm = this.moment;
        if (mm !== null && this.t >= tl.liveEnd) {
          mm.bt = mm.bt < 0 ? (this.t - tl.liveEnd) / this.holdFactor : mm.bt + wall;
          mm.holdMs = (end - tl.liveEnd) / this.holdFactor;
          // A banner's sub line appears 320 ms after the whistle: the bug changes on that frame.
          if (mm.moment.banner !== null && mm.bt >= BANNER_T.subAt) tell();
        }
        this.redraw();
        if (this.t >= end) {
          this.last = { tl, scene, t: tl.total, camera: this.camera };
          this.finish?.();
          return;
        }
        this.raf = requestAnimationFrame(frame);
      };
      this.raf = requestAnimationFrame(frame);
    });
  }

  /** The final frame with paths drawn, held for the whistle hold (respecting pause) before resolving, so a possession flip never replaces it unpainted. */
  private jumpToEnd(o: PlayOpts, fromStart: boolean): void {
    cancelAnimationFrame(this.raf);
    this.liveSpeed = null;
    const cur = this.current;
    if (cur === null) return;
    const tl = cur.tl;
    if (tl.runoff !== null) o.onClock(tl.runoff.to);
    o.onSnap?.();
    const cam = this.endCamera(tl, o.reducedMotion);
    this.camera = cam;
    this.t = tl.total;
    this.last = { tl, scene: cur.scene, t: tl.total, camera: cam };
    // Moments show their end state at once; the bug changes with them.
    if (this.moment !== null) {
      this.moment.still = true;
      this.moment.bt = 0;
    }
    this.tellMoment?.();
    this.redraw();
    void fromStart;
    // Hold the whistle frame before resolving, so the next change (a possession flip's idle field)
    // can't replace it before it is ever painted. At least the normal path's hold or settle, and
    // never under the designed hold (timing.holdMs): a touchback or fair catch has a hold of 0 but
    // its label still shows. Space during the hold ends it; a player card pauses it.
    // Skip keeps a banner's minimum hold; Space at 2x or above keeps half of it (2x halves every hold, and no step runs one faster);
    // reduced motion adds no hold for a moment.
    const min = holdsOnSkip(this.moment?.moment) && !o.reducedMotion ? (this.moment?.moment.minHoldMs ?? 0) : 0;
    const banner = o.speed === "skip" ? min : min / this.holdFactor;
    this.holdLeft = Math.max(tl.holdMs, tl.settleMs, this.templates().timing.holdMs, banner);
    this.holding = true;
    if (!this.stopped) this.startHold();
  }

  /**
   * A play already shown (a pending penalty, run-off, challenge or review) whose committed result
   * fires a moment: its banner or chips on the last play's whistle frame, from now. Same rules as
   * play(): the hold is the play's own (the whistle hold or the moment's minimum, halved at 2x and above), Space ends it, Skip shows the end state
   * and keeps a banner's minimum, reduced motion shows the end state with no hold. `onMoment` fires
   * once, on the banner's sub-line frame (at once with no banner or no motion).
   */
  replayMoment(mo: { readonly moment: Moment; readonly ink: SideInk | null }, o: Pick<PlayOpts, "speed" | "holdCap" | "reducedMotion" | "onMoment">): Promise<void> {
    const m = mo.moment;
    let last = this.last;
    if (last === null || (m.banner === null && !m.firstDown && !m.stop && m.bigPlay === null && m.standout === null)) {
      o.onMoment?.();
      return Promise.resolve();
    }
    // The ruled play was drawn before the loop decided its standout (it counts only if the play
    // stood): the committed one joins that drawing, so the plate shows from the commit and stays on
    // the resting board. Display only: no key of the drawing changes.
    if (m.standout !== null && last.tl.standout === undefined && last.tl.marks.some((mk) => mk.playerId === m.standout?.player)) {
      const was = last.tl;
      const tl = { ...was, standout: m.standout };
      last = { ...last, tl };
      this.last = last;
      if (this.record?.tl === was) this.record = { tl, scene: this.record.scene };
    }
    this.stop();
    cancelAnimationFrame(this.stillRaf);
    this.current = { tl: last.tl, scene: last.scene };
    this.t = last.t;
    this.camera = last.camera;
    this.skipRequested = false;
    this.speedFactor = speedFactor(o.speed);
    this.holdCap = o.holdCap ?? Infinity;
    const still = o.reducedMotion || o.speed === "skip";
    // The play's own hold, as play() gets it (momentEnd): the drawing's whistle hold or the moment's
    // minimum, whichever is longer, so a chip or a plate with no banner keeps the 400 ms (800 ms with a
    // standout, docs/specs/m2-in-game-fun.md holds table) to pop and wipe in. The drawing was made
    // before the standout was decided, so its hold is the standout's when it has one.
    const ownHold = Math.max(momentEnd(last.tl, m) - last.tl.liveEnd, m.standout === null ? 0 : this.templates().timing.scoreHoldMs);
    const holdMs = o.reducedMotion ? 0 : o.speed === "skip" ? (holdsOnSkip(m) ? m.minHoldMs : 0) : ownHold / this.holdFactor;
    this.moment = { moment: m, ink: mo.ink, bt: 0, holdMs, still };
    let told = false;
    const tell = (): void => {
      if (told) return;
      told = true;
      o.onMoment?.();
    };
    this.tellMoment = tell;
    return new Promise((resolve) => {
      this.finish = () => {
        this.finish = null;
        this.moment = null;
        this.holding = false;
        tell();
        resolve();
      };
      if (still) {
        tell();
        this.redraw();
        this.holdLeft = holdMs;
        this.holding = true;
        if (!this.stopped) this.startHold();
        return;
      }
      if (m.banner === null) tell();
      let prev = performance.now();
      let woke = this.wakes;
      const frame = (now: number): void => {
        const mm = this.moment;
        if (this.skipRequested || mm === null) {
          this.finish?.();
          return;
        }
        if (woke !== this.wakes) {
          woke = this.wakes;
          prev = now;
        }
        mm.bt += this.stopped ? 0 : now - prev;
        prev = now;
        if (mm.moment.banner !== null && mm.bt >= BANNER_T.subAt) tell();
        this.redraw();
        if (mm.bt >= mm.holdMs) {
          this.finish?.();
          return;
        }
        this.raf = requestAnimationFrame(frame);
      };
      this.redraw();
      this.raf = requestAnimationFrame(frame);
    });
  }

  private startHold(): void {
    this.holdFrom = performance.now();
    this.holdTimer = setTimeout(() => this.endHold(), this.holdLeft);
  }

  private clearHoldTimer(): void {
    if (this.holdTimer !== null) clearTimeout(this.holdTimer);
    this.holdTimer = null;
  }

  private endHold(): void {
    this.clearHoldTimer();
    this.holding = false;
    this.finish?.();
  }

  /** Space during the animation; during the whistle hold after a jump, ends the hold. */
  skip(): void {
    if (this.holding) this.endHold();
    else if (this.playing) this.skipRequested = true;
  }

  /** S during the animation: the next of the data's steps, then skip. Returns the new setting. */
  cycleSpeed(current: SpeedSetting, steps: readonly number[]): SpeedSetting {
    const next = nextSpeed(current, steps);
    if (this.playing) {
      if (next === "skip") this.skipRequested = true;
      else {
        // The next frame moves on from the same t at the new rate (and sets liveSpeed).
        this.speedFactor = speedFactor(next);
      }
    }
    return next;
  }

  // ------------------------------------------------------------ the scrub bar (docs/specs/m2-play-scrubber.md)
  // The bar reads the record and shows it at a t the player picks. It never sets `last`, never calls
  // onClock, onSnap or onMoment, and never draws a moment. Its frames repaint the calling screen's
  // board only (onRedraw): the play canvas is hidden on the calling screen, and endScrub repaints it.

  /** The replay record (PS1), or null before the first play() of this page. */
  replayRecord(): { readonly tl: Timeline; readonly scene: FieldScene } | null {
    return this.record;
  }

  /** A new or resumed game: no last play on record until its first play() (the bar shows nothing). */
  clearRecord(): void {
    this.dropScrub();
    this.record = null;
  }

  /**
   * A resumed game's last play, rebuilt from its event (phone layout spec, Decision 12, PH22): the
   * record a play() of it would have kept. Nothing on the field changes, and `last` stays as it is.
   */
  setRecord(tl: Timeline, scene: FieldScene): void {
    this.dropScrub();
    this.record = { tl, scene };
  }

  /** Cuts to a play's whistle frame with no motion, hold or moment, as play() leaves it at its end (a run's plays on Auto defense). */
  cutTo(tl: Timeline, scene: FieldScene): void {
    this.stop();
    cancelAnimationFrame(this.stillRaf);
    this.liveSpeed = null;
    this.record = { tl, scene };
    this.current = { tl, scene };
    this.t = tl.total;
    this.camera = this.endCamera(tl, this.reduceCamera);
    this.last = { tl, scene, t: tl.total, camera: this.camera };
    this.redraw();
  }

  /**
   * Phone replay mode (phone layout spec, Replay mode): the record's frames are drawn on the field
   * itself, so a scrub or a replay repaints the canvas too. Desktop leaves it off: there the play
   * canvas is hidden on the calling screen and the board draws the frame (onRedraw).
   */
  scrubPaints = false;
  /** The camera's cut for a respot under reduced motion (R16): set by each play and by the App as the setting changes. */
  reduceCamera = false;
  /**
   * The live play's camera at the respot's jump (R16), without the layout's view offset: where its
   * pan starts. Null before the jump. relayout() puts it in the new view, so a turn or a resize
   * during the pan doesn't finish it from the old view's camera.
   */
  private respotFrom: number | null = null;

  /** A scrub or replay frame: the field when it shows the replay (scrubPaints), then the board. */
  private scrubDrawn(): void {
    if (this.scrubPaints) this.paint();
    this.onRedraw?.();
  }

  /** The playhead while the bar holds a frame, and whether a replay runs; null at rest. */
  scrubState(): { readonly t: number; readonly replaying: boolean } | null {
    return this.scrubRest === null ? null : { t: this.t, replaying: this.replaying };
  }

  /** Timeline ms per wall ms while a replay runs (the board draws the carrier trail then); null otherwise. */
  replaySpeed(): number | null {
    return this.replaying ? this.liveSpeed : null;
  }

  /** The record's frame at t (clamped to the track), still. The first touch keeps the resting frame for endScrub (a cut). */
  scrubTo(t: number): void {
    const r = this.record;
    if (r === null) return;
    this.haltReplay();
    if (this.scrubRest === null) {
      cancelAnimationFrame(this.stillRaf);
      this.scrubRest = { current: this.current, idleScene: this.idleScene, t: this.t, camera: this.camera };
    }
    this.current = { tl: r.tl, scene: r.scene };
    this.moment = null;
    this.setScrubT(Math.max(r.tl.setAt, Math.min(r.tl.total, t)));
    this.scrubDrawn();
  }

  /**
   * Replays the record from `from` at `speed` timeline ms per wall ms, timed by requestAnimationFrame
   * like play(), with the carrier trail; a player card's pause() and a hidden tab (setHidden) hold it. It ends paused at total.
   * `onFrame` follows every frame (the bar's playhead), the last one included.
   */
  replay(from: number, speed: number, onFrame: (t: number) => void): void {
    const r = this.record;
    if (r === null) return;
    this.scrubTo(from);
    const tl = r.tl;
    this.replaying = true;
    this.liveSpeed = speed;
    this.scrubDrawn();
    onFrame(this.t);
    let prev = performance.now();
    let woke = this.wakes;
    const frame = (now: number): void => {
      // Back from a hidden tab: the time away is not replay time (Decision 12).
      if (woke !== this.wakes) {
        woke = this.wakes;
        prev = now;
      }
      const wall = this.stopped ? 0 : now - prev;
      prev = now;
      this.setScrubT(Math.min(tl.total, this.t + wall * speed));
      if (this.t >= tl.total) {
        // The end is a still: the whistle frame with no trail.
        this.replaying = false;
        this.liveSpeed = null;
      }
      this.scrubDrawn();
      onFrame(this.t);
      if (this.replaying) this.scrubRaf = requestAnimationFrame(frame);
    };
    this.scrubRaf = requestAnimationFrame(frame);
  }

  /** Stops a replay where it is: the still frame at that t (no trail). */
  pauseReplay(): void {
    if (!this.replaying) return;
    this.haltReplay();
    this.scrubDrawn();
  }

  /** Ends scrubbing: back to exactly the resting frame shown before the first touch. */
  endScrub(): void {
    const rest = this.scrubRest;
    this.haltReplay();
    if (rest === null) return;
    this.scrubRest = null;
    this.current = rest.current;
    this.idleScene = rest.idleScene;
    this.t = rest.t;
    this.camera = rest.camera;
    this.redraw();
  }

  private setScrubT(t: number): void {
    this.t = t;
    const r = this.record;
    if (r === null) return;
    const l = this.layout();
    const f = this.templates().field;
    this.camera = followCamera(r.tl, t, viewYards(l), f.losFromTop, f.panEdgeYards, this.respotPan()) + viewOffset(l);
  }

  private haltReplay(): void {
    cancelAnimationFrame(this.scrubRaf);
    if (this.replaying) this.liveSpeed = null;
    this.replaying = false;
  }

  /** Something else takes the field (a play, a still, an idle field, restoreLast): the scrub ends with no restore. */
  private dropScrub(): void {
    this.haltReplay();
    this.scrubRest = null;
  }

  stop(): void {
    this.dropScrub();
    cancelAnimationFrame(this.raf);
    this.clearHoldTimer();
    this.holding = false;
    if (this.finish !== null) this.finish();
  }
}

/** Skip keeps the minimum hold of a banner, and of the project's first star play (docs/specs/m5-your-guy-design.md). */
function holdsOnSkip(m: Moment | undefined): boolean {
  return m !== undefined && (m.banner !== null || m.standout?.first === true);
}

/** Canvas px down to the layout's view, in yards (0 on desktop). */
function viewOffset(l: Layout): number {
  return l.view === undefined || l.s <= 0 ? 0 : l.view.top / l.s;
}

/** Yards of field the layout's view shows (the whole canvas on desktop). */
function viewYards(l: Layout): number {
  return l.view === undefined || l.s <= 0 ? l.visibleYards : l.view.height / l.s;
}

export function emptyTimeline(los: number): Timeline {
  return {
    los,
    firstDown: null,
    lineUpMs: 0,
    runoffMs: 0,
    runoff: null,
    setAt: 0,
    snapAt: 0,
    liveEnd: 0,
    settleMs: 0,
    holdMs: 0,
    total: 0,
    marks: [],
    ball: [{ t: 0, x: 53.3 / 2, y: los }],
    ballScale: [{ t: 0, s: 1 }],
    read: 0,
    preview: null,
    paths: [],
    labels: [],
    flags: [],
    holder: null,
    tackler: null,
    involved: [],
    rings: [],
    snapWindowEnd: 0,
  };
}
