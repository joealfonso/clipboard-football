// The browser's and phone's Back (docs/specs/m2-close-and-back.md, "Browser and phone Back"; it replaces
// the menu half of m2-phone-layout.md Decision 11 and PH17): anywhere past the main menu, Back (Android's
// back, iOS Safari's edge swipe, a desktop browser's Back button) does what Esc does there; on the main
// menu it leaves the site. Nothing else reads or writes history, and the address never changes.
//
// The app holds one history entry for each screen over the main menu (its level), numbered from 1, and a
// spare where Esc opens a menu instead of closing one. The entries go on when screens open, never in
// answer to a Back: Chrome's Back button skips entries a page adds without a touch, and after a Back the
// earlier touches stop counting. An entry the player hasn't touched the page for waits until he does.
//
// A page loaded onto one of the app's own entries (a reload, or a phone that discarded the tab) keeps the
// entries at and under it in its count and leaves them alone: a push at startup would stack more per
// reload, and a step back could load the earlier document. New screens use them up before any is added,
// and the first Back on the main menu clears what is left, so the next one leaves the site.

/** The part of `window.history` this uses. */
export interface HistoryLike {
  /** The current entry's state (`history.state`); absent reads as not the app's entry. */
  readonly state?: unknown;
  pushState(data: unknown, unused: string): void;
  go(delta: number): void;
}

/** What the current screen asks for: its level (the main menu is 0), and whether Esc opens a menu there. */
export interface BackLevel {
  readonly level: number;
  readonly spare: boolean;
}

/** The state on the app's entry number `n`. */
export const appEntry = (n: number): { readonly clipboardFootball: number } => ({ clipboardFootball: n });

/** The number of the app's entry a history state is (a structured clone, so read by value); 0 when it isn't one. */
export function entryNumber(state: unknown): number {
  const n = typeof state === "object" && state !== null ? (state as { clipboardFootball?: unknown }).clipboardFootball : undefined;
  // "game": the one entry of a page from before entries had numbers.
  return n === "game" ? 1 : typeof n === "number" && Number.isInteger(n) && n > 0 ? n : 0;
}

export class SystemBack {
  /** The number of the entry the tab is on: how many the app holds. */
  private at: number;
  /** How many of those were there when the page loaded. */
  private old: number;
  /** The player has touched, clicked or pressed a key other than Esc since the last Back. */
  private touched = false;
  /** A step of the app's own (history.go) that the browser hasn't reported yet: not a Back. */
  private stepping = false;

  constructor(
    private readonly history: HistoryLike,
    /** Esc on the current screen. */
    private readonly onBack: () => void,
    /** The screen showing now. */
    private readonly want: () => BackLevel,
  ) {
    this.at = this.old = entryNumber(history.state);
  }

  /** After every change of screen: the entries match it, the missing ones only once he has touched the page. */
  sync(): void {
    if (this.stepping) return;
    const { level, spare } = this.want();
    const need = level + (spare ? 1 : 0);
    if (this.at > Math.max(need, this.old)) this.step(Math.max(need, this.old));
    else if (this.touched) while (this.at < need) this.history.pushState(appEntry(++this.at), "");
  }

  /** A touch, a click or a key other than Esc: what waited for one goes on. */
  input(): void {
    this.touched = true;
    this.sync();
  }

  /** A `popstate` (same-document traversal only). */
  pop(): void {
    const was = this.at;
    const now = entryNumber(this.history.state);
    if (this.stepping) {
      this.stepping = false;
      this.at = now;
      this.old = Math.min(this.old, now);
      // The screen may have changed while the step was under way.
      this.sync();
      return;
    }
    // Forward onto an old entry opens and closes nothing: undone.
    if (now > was) return this.step(was);
    if (now === was) return;
    this.at = now;
    this.old = Math.min(this.old, now);
    this.touched = false;
    if (this.want().level > 0) {
      this.onBack();
      this.sync();
    } else if (now > 0) this.step(0);
  }

  /** The app's own step to entry `to`. */
  private step(to: number): void {
    this.stepping = true;
    this.history.go(to - entryNumber(this.history.state));
  }
}
