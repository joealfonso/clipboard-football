// Click to pick (Joseph: "don't require pressing enter to pick an option. a simple click should
// work"). A press and a release on the same row of the same screen pick that row, the same path as
// its number key or Enter, so an off row only gives its reason.
//
// The match is by row key and screen, not by element. The panel can be rebuilt between the press
// and the release (hovering a play card redrew the whole panel, and a worker reply re-renders it),
// and a browser fires no click when the pressed button is gone, so a click on a card only
// highlighted it. Pointer up does the pick. A click event picks only when no pointer made it
// (Space on a focused row, assistive tech): on touch the click comes in a later task, after the
// pick has drawn the next screen, and would pick a second row under the finger.

/** The primary button (left mouse, a touch, a pen tip). */
const PRIMARY = 0;

export class ClickPicker<S> {
  private pressed: { readonly key: string; readonly screen: S } | null = null;

  /** Pointer down on the row with this key (null off any row, or with a modifier held) on this screen. */
  down(key: string | null, screen: S, button: number): void {
    this.pressed = key === null || button !== PRIMARY ? null : { key, screen };
  }

  /** Pointer up over the row with this key (null off any row) on this screen: the key to pick, or null. */
  up(key: string | null, screen: S, button: number): string | null {
    const p = this.pressed;
    this.pressed = null;
    if (p === null || button !== PRIMARY || key === null || key !== p.key || screen !== p.screen) return null;
    return key;
  }

  /** The pointer was taken away (scroll, a system gesture): nothing picks. */
  cancel(): void {
    this.pressed = null;
  }
}

/** How far, in px, a hand shakes between the clicks of a double click. */
const SHAKE = 5;
/** After this long, in ms, no click still goes on from the last one: past the slowest double click most systems ship with. */
const LAST_CLICK = 1000;

/**
 * The clicks that go on after a click has closed what was under the pointer (the Why sheet's Close).
 * They were not meant for what is there now, so they press, focus and highlight nothing. The browser
 * counts them with the system's own double click time (`detail`); a click of its own counts from 1 again.
 */
export class ClickRun {
  private from: { readonly x: number; readonly y: number } | null = null;
  /** When the pointer last clicked there; null once it has moved away. */
  private restsSince: number | null = null;

  /** This click closed it. A click no pointer made (`detail` 0) starts no run. */
  closed(e: MouseEvent): void {
    this.from = e.detail > 0 ? { x: e.clientX, y: e.clientY } : null;
    this.restsSince = this.from === null ? null : performance.now();
  }

  /** A new snap: what is on the screen now was never under those clicks. */
  over(): void {
    this.from = null;
  }

  /** Whether a mousedown or a click goes on from the closing click. One of its own ends the run. */
  goesOn(e: MouseEvent): boolean {
    if (e.type === "mousedown" && e.detail <= 1) this.from = null;
    const on = this.from !== null && e.detail > 1;
    if (on && this.restsSince !== null) this.restsSince = performance.now();
    return on;
  }

  /** Whether the pointer still rests where it closed: a shake there is not a move onto the row under it. It hears every move, so one away ends the rest for good. */
  rests(e: PointerEvent): boolean {
    if (this.from === null || this.restsSince === null) return false;
    if (Math.hypot(e.clientX - this.from.x, e.clientY - this.from.y) > SHAKE || performance.now() - this.restsSince > LAST_CLICK) this.restsSince = null;
    return this.restsSince !== null;
  }
}

/**
 * The later clicks of a double click. They pick nothing on a screen that came after the first of them,
 * until LAST_CLICK after it appeared: from then on a player who keeps clicking means that screen.
 */
export class LaterClicks {
  private screen: unknown = null;
  private appearedAt = Number.NEGATIVE_INFINITY;
  /** The screen changed since the first click of the run. */
  private changed = false;

  /** This screen is on now. */
  shows(screen: unknown): void {
    if (screen === this.screen) return;
    this.screen = screen;
    this.appearedAt = performance.now();
    this.changed = true;
  }

  /** Whether a mousedown, by its click count, was meant for a screen that is gone. */
  stray(detail: number): boolean {
    if (detail <= 1) this.changed = false;
    return this.changed && performance.now() - this.appearedAt < LAST_CLICK;
  }
}

/**
 * Whether a click event on a row picks: only when no pointer made it (`detail` 0: Space on a
 * focused row, assistive tech). Mouse, touch and pen clicks were already picked on pointer up.
 */
export function clickPicks(detail: number): boolean {
  return detail === 0;
}
