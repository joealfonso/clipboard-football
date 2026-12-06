// The system and browser Back (docs/specs/m2-phone-layout.md, Decision 11, PH17): in game mode the
// app keeps one history entry of its own and handles `popstate` as Esc, so Back (Android's back,
// iOS Safari's edge swipe, a desktop browser's Back button) can't throw a game away. In menu mode it
// keeps none, so Back leaves the site as the user expects. Nothing else reads or writes history.
//
// A page loaded onto the app's own entry (a reload mid-game, or a phone that discarded the tab)
// adopts that entry instead of pushing another: a push would stack one more entry per reload, and a
// back() at startup could load the earlier document. An adopted entry is never pushed over and
// never taken off by the app. When a popstate leaves it (Chromium traverses to the entry under it
// in the same document, even after a reload), it is the app's entry leaving, as with a pushed one:
// in a game that is Esc and the app pushes its entry back; in the menu the app does nothing, so the
// next Back leaves the site. A browser that instead loads the entry under it as another document
// reloads the page into the main menu, where Continue resumes the save.

/** The part of `window.history` this uses. */
export interface HistoryLike {
  /** The current entry's state (`history.state`); absent reads as not the app's entry. */
  readonly state?: unknown;
  pushState(data: unknown, unused: string): void;
  back(): void;
}

/** The state on the app's own entry. */
export const GAME_ENTRY = { clipboardFootball: "game" } as const;

/** Whether a history state is the app's own entry (a structured clone, so compared by value). */
export function isGameEntry(state: unknown): boolean {
  return typeof state === "object" && state !== null && (state as { clipboardFootball?: unknown }).clipboardFootball === GAME_ENTRY.clipboardFootball;
}

export class SystemBack {
  /**
   * The app's entry now: "none", "pushed" (pushed by this page, over an entry of this page), or
   * "adopted" (the page loaded on it; the entries under it are an earlier document's).
   */
  private entry: "none" | "pushed" | "adopted";
  /** popstates the app caused itself (taking its entry off): not a Back. */
  private ownPops = 0;

  constructor(
    private readonly history: HistoryLike,
    /** Esc on the current screen. */
    private readonly onBack: () => void,
  ) {
    this.entry = isGameEntry(history.state) ? "adopted" : "none";
  }

  /** After every mode change: game mode holds the one entry, menu mode none of its own pushing. */
  sync(inGame: boolean): void {
    if (inGame && this.entry === "none") {
      this.history.pushState(GAME_ENTRY, "");
      this.entry = "pushed";
    } else if (!inGame && this.entry === "pushed") {
      this.entry = "none";
      this.ownPops++;
      this.history.back();
    }
  }

  /** A `popstate` (same-document traversal only). */
  pop(inGame: () => boolean): void {
    if (this.ownPops > 0) {
      this.ownPops--;
      return;
    }
    if (this.entry === "pushed") {
      // Back from the app's entry, in a game: Esc, and the entry goes back on while the game lasts.
      this.entry = "none";
      this.onBack();
      this.sync(inGame());
      return;
    }
    if (this.entry === "adopted") {
      // Back off the adopted entry. In a game: Esc, and a pushed entry of this page takes its place.
      // In the menu: the browser's own Back; the app now has no entry, so the next Back leaves.
      this.entry = "none";
      if (inGame()) {
        this.onBack();
        this.sync(inGame());
      }
      return;
    }
    // Forward onto the app's old entry from the menu: undo it, so the menu never sits on a game
    // entry and the next game start can't stack a second one on it.
    if (this.entry === "none" && !inGame() && isGameEntry(this.history.state)) {
      this.ownPops++;
      this.history.back();
    }
  }
}
