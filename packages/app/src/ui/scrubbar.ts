// The scrub bar's elements (docs/specs/m2-play-scrubber.md, DESIGN.md Layout, the scrub bar): the
// play or pause button, the track with its ticks, fill and playhead, and the readout. Kept across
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
}

/** The play and pause glyphs, 12 px, flat, in currentColor (the button's chalk or chalkSoft). */
const GLYPH = {
  play: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M2.5 1.5 L10.5 6 L2.5 10.5 Z" fill="currentColor"/></svg>',
  pause: '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false"><rect x="2" y="1.5" width="3" height="9" fill="currentColor"/><rect x="7" y="1.5" width="3" height="9" fill="currentColor"/></svg>',
} as const;

export const SCRUB_LABEL = { replay: "Replay from here (R)", pause: "Pause (R)", track: "Last play replay" } as const;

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
  private markersNow: ScrubMarker[] = [];
  private glyph: "play" | "pause" | null = null;

  constructor() {
    this.button = h("button", { class: "scrub-button", type: "button", "aria-label": SCRUB_LABEL.replay });
    this.fill = h("span", { class: "scrub-fill" });
    this.ticks = h("span", { class: "scrub-ticks" });
    this.head = h("span", { class: "scrub-head" });
    this.rail = h("span", { class: "scrub-rail", "aria-hidden": "true" }, this.fill, this.ticks, this.head);
    this.track = h("div", { class: "scrub-track", role: "slider", tabindex: "0", "aria-label": SCRUB_LABEL.track, "aria-valuemin": "0" }, this.rail);
    this.readout = h("span", { class: "scrub-readout", "aria-hidden": "true" });
    this.el = h("div", { class: "scrub" }, this.button, this.track, this.readout);
  }

  /** This play's markers (computed once per record, PS14). */
  get markers(): readonly ScrubMarker[] {
    return this.markersNow;
  }

  get record(): Timeline | null {
    return this.tl;
  }

  /** A new record: its ticks and the readout's names, once per play (the widest name sets the readout's width). */
  setRecord(tl: Timeline): void {
    if (tl === this.tl) return;
    this.tl = tl;
    this.markersNow = scrubMarkers(tl);
    this.ticks.replaceChildren(
      ...this.markersNow.map((m) => {
        const tick = h("span", { class: m.kind === "flag" ? "scrub-tick flag" : "scrub-tick" });
        tick.style.left = pct(trackShare(tl, m.t));
        return tick;
      }),
    );
    // Every name stacks in one grid cell; only the current one is visible, so the cell is as wide as the widest.
    this.readout.replaceChildren(...readoutNames(this.markersNow).map((n) => h("span", { class: n === SCRUB_NAMES.away ? "name away" : "name", "data-name": n }, n)));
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
    const name = away ? SCRUB_NAMES.away : readoutAt(this.markersNow, t);
    for (const n of this.readout.querySelectorAll<HTMLElement>(".name")) n.classList.toggle("on", n.getAttribute("data-name") === name);
    this.track.setAttribute("aria-valuenow", String(Math.round(t - tl.setAt)));
    this.track.setAttribute("aria-valuetext", away ? SCRUB_NAMES.away : scrubValueText(tl, this.markersNow, t));
    const glyph = v.replaying ? "pause" : "play";
    if (glyph !== this.glyph) {
      this.button.innerHTML = GLYPH[glyph];
      this.glyph = glyph;
    }
    this.button.setAttribute("aria-label", v.replaying ? SCRUB_LABEL.pause : SCRUB_LABEL.replay);
    this.button.classList.toggle("off", v.reduced);
    this.button.setAttribute("aria-disabled", v.reduced ? "true" : "false");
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
