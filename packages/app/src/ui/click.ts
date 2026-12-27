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

/**
 * Whether a click event on a row picks: only when no pointer made it (`detail` 0: Space on a
 * focused row, assistive tech). Mouse, touch and pen clicks were already picked on pointer up.
 */
export function clickPicks(detail: number): boolean {
  return detail === 0;
}

/** One press, as TapGuard keeps it. */
interface Press<S> {
  /** A touch or a pen: the browser may send its click to whatever a change of screen put under it. */
  readonly tap: boolean;
  readonly screen: S;
  /** Nothing is left for its click: the press acted, or its click came on another screen. */
  used: boolean;
}

/**
 * One tap does one thing (docs/specs/m4-one-tap-one-action.md). A touch or pen press that already
 * acted, or that began on another screen, has its browser click eaten wherever it lands. A mouse's
 * clicks and those no pointer made (`detail` 0) always pass. The pointer type is the press's: a
 * click's own isn't reliable in every browser.
 */
export class TapGuard<S> {
  private press: Press<S> | null = null;
  /** The press before this one was used up, or began on another screen: the two are no double tap. */
  private apart = false;

  /** Pointer down anywhere, on this screen: a fresh press. */
  down(pointerType: string, screen: S): void {
    const was = this.press;
    this.apart = was !== null && was.tap && (was.used || was.screen !== screen);
    this.press = { tap: pointerType === "touch" || pointerType === "pen", screen, used: false };
  }

  /** The press did what the player asked, before its click. */
  spend(): void {
    if (this.press !== null) this.press.used = true;
  }

  /** Whether the current press is a tap that already acted. */
  acted(): boolean {
    return this.press !== null && this.press.tap && this.press.used;
  }

  /** Whether this click does nothing. */
  eatsClick(detail: number, screen: S): boolean {
    const p = this.press;
    if (detail === 0 || p === null || !p.tap) return false;
    if (screen !== p.screen) p.used = true;
    return p.used;
  }

  /** Whether this double click does nothing: either of its two taps was used up. */
  eatsDoubleClick(detail: number, screen: S): boolean {
    return this.eatsClick(detail, screen) || (detail !== 0 && this.press?.tap === true && this.apart);
  }
}
