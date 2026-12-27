// The live viewer's field words and side colors: each word at the player who did it, none over another
// word or the ball for as long as it shows, every event still a tick on the scrub bar, and the two
// sides apart without hue. Checked on the 20 watch list plays at desktop and phone scale.

import { describe, expect, it } from "vitest";
import { recordToTimeline } from "../dev/live-adapter";
import { ballBox, boxesMeet, labelsAt, placeLabels, type LabelPx } from "../dev/live-labels";
import { sceneOf } from "../dev/live-viewer";
import { WATCH_LIST } from "../dev/live-watch";
import { contrast, rgbOf } from "../src/ui/overlay";
import { scrubMarkers } from "../src/ui/scrub";
import { at } from "../src/ui/timeline";
import { liveHost } from "./live-support";

const played = (q: (typeof WATCH_LIST)[number]) => {
  const r = liveHost().handle(q);
  if (!r.ok) throw new Error(r.message);
  return { rec: r.record, tl: recordToTimeline(r.record) };
};
const plays = WATCH_LIST.map(played);
const scale = (s: number): LabelPx => ({ s, markPx: Math.max(14, 1.4 * s), h: 18, width: (t) => t.length * 7.6 + 12 });
const DEFENDERS_OWN = ["live.blockBeaten", "live.missedTackle", "live.brokenTackle", "live.bigHit"];

describe("where a word belongs", () => {
  it("a shed, missed or broken tackle and big hit sit at the defender; every other word at the ball", () => {
    for (const { rec, tl } of plays) {
      const events = rec.ticks.flatMap((t) => t.events);
      for (const l of tl.labels) {
        const here = events.filter((e) => `live.${e.type}` === l.source && tl.snapAt + e.tick * rec.tickMs === l.t);
        const spots = DEFENDERS_OWN.includes(l.source) ? here.map((e) => at(tl.marks.find((m) => m.playerId === e.other)?.keys ?? [], l.t)) : [at(tl.ball, l.t)];
        expect(spots.some((p) => Math.hypot(p.x - l.at.x, p.y - l.at.y) < 1e-6), `${rec.seed} ${l.source}`).toBe(true);
      }
    }
  });
});

describe.each([["desktop", 11], ["phone", 6.2]])("which words show, %s", (_, s) => {
  const px = scale(s);

  it("no word meets another word or the ball at any moment, and each is one of the play's own", () => {
    for (const { rec, tl } of plays) {
      const placed = placeLabels(tl, px);
      for (const p of placed) expect(tl.labels.some((l) => l.text === p.label.text && l.t === p.label.t && l.source === p.label.source)).toBe(true);
      for (let t = 0; t <= tl.total; t += 25) {
        const up = labelsAt(placed, t);
        up.forEach((a, i) => {
          expect(boxesMeet(a.box, ballBox(tl, t, px)), `${rec.seed} ${a.label.text} on the ball at ${t}`).toBe(false);
          for (const b of up.slice(i + 1)) expect(boxesMeet(a.box, b.box), `${rec.seed} ${a.label.text} on ${b.label.text} at ${t}`).toBe(false);
        });
      }
    }
  });

  it("how the play ended is always up at the end", () => {
    for (const { tl } of plays) expect(labelsAt(placeLabels(tl, px), tl.total).map((p) => p.label.source)).toEqual(expect.arrayContaining([expect.stringMatching(/tackle|touchdown|safety|outOfBounds|fumble|tickCap/)]));
  });
});

it("a word left off the field keeps its tick on the scrub bar", () => {
  // The 20 plays can all have room for every word, so the same 20 calls are played on nine more seeds each.
  const more = Array.from({ length: 9 }, (_, n) => WATCH_LIST.map((q) => played({ ...q, seed: q.seed + 1000 * (n + 1) }))).flat();
  let left = 0;
  for (const { rec, tl } of [...plays, ...more]) {
    left += tl.labels.length - placeLabels(tl, scale(6.2)).length;
    const ticks = new Set(scrubMarkers(tl).map((m) => m.t));
    for (const e of rec.ticks.flatMap((t) => t.events)) expect(ticks.has(tl.snapAt + e.tick * rec.tickMs)).toBe(true);
  }
  expect(left, "words left off").toBeGreaterThan(0);
});

it("both sides keep the same two colors on every play, far apart in lightness, with opposite rings", () => {
  const inks = plays.map(({ rec, tl }) => sceneOf(rec, tl.los, tl.firstDown).ink);
  for (const k of inks) expect(k).toEqual(inks[0]);
  const { O, X } = inks[0] as NonNullable<(typeof inks)[0]>;
  expect(O.fill).toBe("#F29A2E");
  expect(X.fill).toBe("#1D1E22");
  expect(contrast(rgbOf(O.fill), rgbOf(X.fill))).toBeGreaterThan(4.5);
  expect(contrast(rgbOf(O.ring as string), rgbOf(X.ring as string))).toBeGreaterThan(4.5);
});
