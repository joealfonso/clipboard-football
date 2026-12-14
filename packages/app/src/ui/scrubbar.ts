// The scrub bar's elements (docs/specs/m2-play-scrubber.md, DESIGN.md Layout, the scrub bar): the
// play or pause button, the track with its ticks, fill and playhead, the readout and the Paths toggle. Kept across
// renders. A rebuild still takes it out of the page for a moment, and the browser drops focus and a
// drag's pointer capture then: the App puts focus back, retakes the capture while the button is
// down, and ends a drag on any release. It shows what it is told and decides nothing; the App wires
// its input (app.ts, the scrub bar).

import { h } from "./dom";
import type { Timeline } from "./timeline";
import { readoutAt, readoutNames, SCRUB_NAMES, scrubMarkers, scrubValueText, tAtTrackX, trackShare, type ScrubMarker } from "./scrub";

/**
 * What the bar shows: `rest` the record's whistle frame untouched, `away` another frame on the
 * board (no playhead until a touch), `scrubbed` the record at `t`.
 */
export interface ScrubView {
  readonly mode: "rest" | "away" | "scrubbed";
  readonly t: number;
  readonly replaying: boolean;
  /** Reduced motion: the button is off (PS17). */
  readonly reduced: boolean;
  /** Phone form: a line the readout shows in place of the marker name (the replay-off reason, PS17). */
  readonly note?: string | null;
}

/** The play and pause glyphs, 12 px, flat, in currentColor (the button's chalk or chalkSoft). */
const GLYPH = {
  play: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 1.5 L10.5 6 L2.5 10.5 Z" fill="currentColor"/></svg>',
  pause: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><rect x="2" y="1.5" width="3" height="9" fill="currentColor"/><rect x="7" y="1.5" width="3" height="9" fill="currentColor"/></svg>',
} as const;

export const SCRUB_LABEL = { replay: "Replay from here (R)", pause: "Pause (R)", track: "Last play replay" } as const;

/**
 * The phone form's glyphs (replay mode; DESIGN.md Layout, Phones, Replay mode; docs/ASSETS.md
 * scrub.button, scrub.prevMarker, scrub.stepBack, scrub.stepForward, scrub.nextMarker): flat, 16 px,
 * currentColor, each a distinct shape. Play a filled triangle pointing right; pause two filled bars;
 * the marker jumps a filled triangle against a 2 px bar; the steps an open chevron stroked 2 px with
 * round caps and joins. No disc anywhere.
 */
const svg16 = (body: string): string => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${body}</svg>`;
const chevron = (points: string): string => svg16(`<polyline points="${points}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`);
export const PHONE_GLYPH = {
  play: svg16('<path d="M4 2 L14 8 L4 14 Z" fill="currentColor"/>'),
  pause: svg16('<rect x="3" y="2" width="4" height="12" fill="currentColor"/><rect x="9" y="2" width="4" height="12" fill="currentColor"/>'),
  prevMarker: svg16('<rect x="2" y="2" width="2" height="12" fill="currentColor"/><path d="M14 2 L5 8 L14 14 Z" fill="currentColor"/>'),
  nextMarker: svg16('<path d="M2 2 L11 8 L2 14 Z" fill="currentColor"/><rect x="12" y="2" width="2" height="12" fill="currentColor"/>'),
  stepBack: chevron("10,3 5,8 10,13"),
  stepForward: chevron("6,3 11,8 6,13"),
} as const;

/** The phone form's button names (Layout, Replay mode). */
export const PHONE_SCRUB_LABEL = { prevMarker: "Previous marker", stepBack: "Step back", replay: "Replay", pause: "Pause", stepForward: "Step forward", nextMarker: "Next marker" } as const;

/**
 * The Paths toggle (docs/specs/m2-hide-paths-replay-toggle.md, Look): a text button with
 * `aria-pressed`, its name its visible word. The face carries the look, so on a phone the same 32 px
 * visual sits in a 44 px tall target. Desktop adds the P shortcut.
 */
export function pathsToggle(phone: boolean): HTMLElement {
  return h("button", { class: "scrub-paths", type: "button", "aria-pressed": "false", "aria-keyshortcuts": phone ? undefined : "P" }, h("span", { class: "scrub-paths-face" }, "Paths"));
}

/** The phone form's five buttons, left to right. */
export interface PhoneScrubButtons {
  readonly prevMarker: HTMLElement;
  readonly stepBack: HTMLElement;
  readonly play: HTMLElement;
  readonly stepForward: HTMLElement;
  readonly nextMarker: HTMLElement;
}

export class ScrubBar {
  readonly el: HTMLElement;
  readonly button: HTMLElement;
  readonly track: HTMLElement;
  private readonly rail: HTMLElement;
  private readonly fill: HTMLElement;
  private readonly ticks: HTMLElement;
  private readonly head: HTMLElement;
  private readonly readout: HTMLElement;
  private tl: Timeline | null = null;
  private notesKey = "";
  private markersNow: ScrubMarker[] = [];
  private glyph: "play" | "pause" | null = null;
  /** The phone form (replay mode): the readout over the track, the five buttons under it; null on desktop. */
  readonly buttons: PhoneScrubButtons | null;
  /** The Paths toggle: the desktop bar's last child; in the phone form the App puts it in replay mode's strip line, before Done. */
  readonly paths: HTMLElement;

  constructor(phone = false) {
    this.button = h("button", { class: "scrub-button", type: "button", "aria-label": phone ? PHONE_SCRUB_LABEL.replay : SCRUB_LABEL.replay });
    this.fill = h("span", { class: "scrub-fill" });
    this.ticks = h("span", { class: "scrub-ticks" });
    this.head = h("span", { class: "scrub-head" });
    this.rail = h("span", { class: "scrub-rail", "aria-hidden": "true" }, this.fill, this.ticks, this.head);
    this.track = h("div", { class: "scrub-track", role: "slider", tabindex: "0", "aria-label": SCRUB_LABEL.track, "aria-valuemin": "0" }, this.rail);
    this.readout = h("span", { class: "scrub-readout", "aria-hidden": "true" });
    this.paths = pathsToggle(phone);
    if (!phone) {
      this.buttons = null;
      this.el = h("div", { class: "scrub" }, this.button, this.track, this.readout, this.paths);
      return;
    }
    const btn = (glyph: keyof typeof PHONE_GLYPH, label: string): HTMLElement => {
      const b = h("button", { class: "scrub-button", type: "button", "aria-label": label });
      b.innerHTML = PHONE_GLYPH[glyph];
      return b;
    };
    this.buttons = {
      prevMarker: btn("prevMarker", PHONE_SCRUB_LABEL.prevMarker),
      stepBack: btn("stepBack", PHONE_SCRUB_LABEL.stepBack),
      play: this.button,
      stepForward: btn("stepForward", PHONE_SCRUB_LABEL.stepForward),
      nextMarker: btn("nextMarker", PHONE_SCRUB_LABEL.nextMarker),
    };
    const b = this.buttons;
    this.el = h("section", { class: "scrub phone-scrub", "aria-label": "Replay controls" }, this.readout, this.track, h("div", { class: "scrub-buttons" }, b.prevMarker, b.stepBack, b.play, b.stepForward, b.nextMarker));
  }

  /** This play's markers (computed once per record, PS14). */
  get markers(): readonly ScrubMarker[] {
    return this.markersNow;
  }

  get record(): Timeline | null {
    return this.tl;
  }

  /** A new record: its ticks and the readout's names, once per play (the widest name sets the readout's width). */
  setRecord(tl: Timeline, notes: readonly string[] = []): void {
    const notesKey = notes.join("\n");
    if (tl === this.tl && notesKey === this.notesKey) return;
    this.tl = tl;
    this.notesKey = notesKey;
    this.markersNow = scrubMarkers(tl);
    this.ticks.replaceChildren(
      ...this.markersNow.map((m) => {
        const tick = h("span", { class: m.kind === "flag" ? "scrub-tick flag" : "scrub-tick" });
        tick.style.left = pct(trackShare(tl, m.t));
        return tick;
      }),
    );
    // Every name stacks in one grid cell; only the current one is visible, so the cell is as wide as the widest.
    // Phone form: the notes it may show (the replay-off reason) stack in the cell too, so showing one never moves the track.
    this.readout.replaceChildren(...[...readoutNames(this.markersNow), ...notes].map((n) => h("span", { class: n === SCRUB_NAMES.away ? "name away" : "name", "data-name": n }, n)));
    this.track.setAttribute("aria-valuemax", String(Math.round(tl.total - tl.setAt)));
  }

  /** Shows a state: playhead, fill, readout, slider values and the button. */
  update(v: ScrubView): void {
    const tl = this.tl;
    if (tl === null) return;
    const away = v.mode === "away";
    const t = away ? tl.total : v.t;
    const share = trackShare(tl, t);
    this.fill.style.width = away ? "0%" : pct(share);
    this.head.hidden = away;
    this.head.style.left = pct(share);
    const name = away ? SCRUB_NAMES.away : (v.note ?? null) !== null && v.note !== "" ? (v.note as string) : readoutAt(this.markersNow, t);
    for (const n of this.readout.querySelectorAll<HTMLElement>(".name")) n.classList.toggle("on", n.getAttribute("data-name") === name);
    this.track.setAttribute("aria-valuenow", String(Math.round(t - tl.setAt)));
    this.track.setAttribute("aria-valuetext", away ? SCRUB_NAMES.away : scrubValueText(tl, this.markersNow, t));
    const glyph = v.replaying ? "pause" : "play";
    const phone = this.buttons !== null;
    if (glyph !== this.glyph) {
      this.button.innerHTML = phone ? PHONE_GLYPH[glyph] : GLYPH[glyph];
      this.glyph = glyph;
    }
    this.button.setAttribute("aria-label", phone ? (v.replaying ? PHONE_SCRUB_LABEL.pause : PHONE_SCRUB_LABEL.replay) : v.replaying ? SCRUB_LABEL.pause : SCRUB_LABEL.replay);
    this.button.classList.toggle("off", v.reduced);
    this.button.setAttribute("aria-disabled", v.reduced ? "true" : "false");
  }

  /** The Paths toggle's state (aria-pressed; the look follows it). */
  setPaths(on: boolean): void {
    this.paths.setAttribute("aria-pressed", on ? "true" : "false");
  }

  /** The track's drawn length, px (the rail inside the touch area). */
  trackWidth(): number {
    return this.rail.getBoundingClientRect().width;
  }

  /** The t under a pointer's window x on the track (PS4), or null with no record. */
  tAt(clientX: number): number | null {
    const tl = this.tl;
    if (tl === null) return null;
    const r = this.rail.getBoundingClientRect();
    return tAtTrackX(tl, clientX - r.left, r.width);
  }
}

function pct(f: number): string {
  return `${Math.round(f * 100000) / 1000}%`;
}
