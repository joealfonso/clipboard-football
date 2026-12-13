// The matchup intro (DESIGN.md Moments, `moment.matchupIntro`): once per game, at its start. A
// face-off band 240 px tall across the window; the halves wipe in from their edges, the names slam
// in, the VS disc fades in, a hold, then each half shrinks into its name plate in the score bug
// while the rest of the bug fades in. Any key or click skips to the end at once (input never waits
// on it). Reduced motion: no intro. The timings are DESIGN's, mirrored in styles.css (--intro-*).

import { h } from "./dom";
import { faceoffHalf, type FaceoffTeam, type Side } from "./faceoff";

/**
 * Pauses an element's running animations (Web Animations API) and returns them, so the caller can
 * play exactly those again: play() on one that had already finished would rewind it. `subtree`
 * takes the descendants' too; `only` picks some. Without getAnimations (old browsers, tests'
 * fake DOM) it does nothing. A class alone can't do this in a hidden tab: with no rendering frame
 * between hide and show, the browser never sees the class, and the animation clock runs on.
 */
export function pauseRunning(el: Element, subtree: boolean, only: (a: Animation) => boolean = () => true): Animation[] {
  const get = (el as { getAnimations?: (o?: { subtree?: boolean }) => Animation[] }).getAnimations;
  if (typeof get !== "function") return [];
  const running = get.call(el, { subtree }).filter((a) => a.playState === "running" && only(a));
  for (const a of running) a.pause();
  return running;
}

/** Plays again the animations pauseRunning paused. */
export function playAll(animations: readonly Animation[]): void {
  for (const a of animations) a.play();
}

/** DESIGN.md Matchup intro, ms at 1x. */
export const INTRO = { wipeMs: 300, slamAt: 200, slamMs: 220, vsAt: 500, shrinkAt: 1900, shrinkMs: 400, totalMs: 2300, holdMs: 2400 } as const;

export interface PlateRects {
  readonly away: DOMRect | null;
  readonly home: DOMRect | null;
}

/**
 * The intro's overlay. `plates` reads the bug's name plates once laid out; each half gets the
 * translate and scale that lands it on its plate (DESIGN step 5). `done` runs once, at the end or
 * on a skip. `pageScale`: the page's scale k (phone layout spec, Decision 15); the rects are in
 * window px, so the translate is their distance over k.
 */
export function matchupIntro(teams: Readonly<Record<Side, FaceoffTeam>>, you: Side, plates: () => PlateRects, done: () => void, pageScale: () => number = () => 1): { readonly el: HTMLElement; land(): void; skip(): void; setHidden(hidden: boolean): void } {
  const slot = (side: Side): HTMLElement => h("div", { class: `intro-slot ${side}` }, faceoffHalf(side, teams[side], you === side));
  const away = slot("away");
  const home = slot("home");
  const band = h("div", { class: "faceoff intro-band" }, away, home, h("div", { class: "fo-vs", "aria-hidden": "true" }, "VS"));
  const el = h("div", { class: "intro", role: "img", "aria-label": `${teams.away.place} ${teams.away.nickname} at ${teams.home.place} ${teams.home.nickname}` }, band);
  let finished = false;
  const finish = (): void => {
    if (finished) return;
    finished = true;
    if (timer !== null) window.clearTimeout(timer);
    el.remove();
    done();
  };
  // A hidden tab freezes the intro (phone layout spec, Decision 12): the timer stops with the time
  // it has left and its running animations pause (pauseRunning; the .frozen class is a backup for a
  // browser that renders in between); shown, both carry on.
  let paused: Animation[] = [];
  let left: number = INTRO.totalMs;
  let from = performance.now();
  let timer: number | null = window.setTimeout(finish, INTRO.totalMs);
  return {
    setHidden(hidden: boolean): void {
      if (finished) return;
      if (hidden && timer !== null) {
        window.clearTimeout(timer);
        timer = null;
        left = Math.max(0, left - (performance.now() - from));
        paused = pauseRunning(el, true);
        el.classList.add("frozen");
      } else if (!hidden && timer === null) {
        from = performance.now();
        timer = window.setTimeout(finish, left);
        el.classList.remove("frozen");
        playAll(paused);
        paused = [];
      }
    },
    el,
    /** Measures the halves and the plates and sets each half's landing (call once both are laid out). */
    land(): void {
      const r = plates();
      const k = pageScale();
      for (const [side, s] of [["away", away], ["home", home]] as const) {
        const to = r[side];
        const from = s.getBoundingClientRect();
        if (to === null || from.width === 0 || from.height === 0) continue;
        s.style.setProperty("--to-x", `${Math.round((to.left - from.left) / k)}px`);
        s.style.setProperty("--to-y", `${Math.round((to.top - from.top) / k)}px`);
        s.style.setProperty("--to-sx", String(to.width / from.width));
        s.style.setProperty("--to-sy", String(to.height / from.height));
      }
    },
    skip: finish,
  };
}
