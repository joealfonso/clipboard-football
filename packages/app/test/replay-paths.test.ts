// Engineer's sanity checks for docs/specs/m2-hide-paths-replay-toggle.md (AC 1, 2, 3, 4, 6): the
// pure switch in pathPrimitives and drawFrame's `paths` option. test-writer covers the spec in full.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PlayEvent } from "../src/engine/types";
import { drawFrame, viewOf, type FrameOpts } from "../src/ui/field";
import { cameraAt, layoutFor } from "../src/ui/layout";
import { pathPrimitives } from "../src/ui/marks";
import { timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { DUR } from "../src/ui/tokens";
import { MOTION, TEMPLATES } from "./fake-dom";
import { ALL_FIXTURES, COMPLETE, RUN } from "./fixtures";

const root = join(import.meta.dirname, "../../..");
const personnel = JSON.parse(readFileSync(join(root, "data/engine/personnel.json"), "utf8")) as { presetPackage: Record<string, string> };
const ctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, motion: MOTION };
const build = (ev: PlayEvent): Timeline => timeline({ event: ev, runoffSeconds: 0 }, TEMPLATES, ctx);
const KICKOFF = Object.values(ALL_FIXTURES).find((e) => e.play.kind === "kickoff") as PlayEvent;
const EDGE = 0.6;
const times = (tl: Timeline): number[] => {
  const out: number[] = [];
  for (let t = tl.setAt; t <= tl.total; t += 25) out.push(t);
  return [...out, tl.total];
};

describe("pathPrimitives' drawn switch (AC 1, AC 2)", () => {
  for (const [name, ev] of [["pass", COMPLETE], ["run", RUN], ["kickoff", KICKOFF]] as const) {
    it(`${name}: drawn omitted equals drawn true; drawn false keeps only the preview art and kick trails, unchanged`, () => {
      const tl = build(ev);
      for (const t of times(tl)) {
        const on = pathPrimitives(tl, t, EDGE, DUR.base);
        expect(pathPrimitives(tl, t, EDGE, DUR.base, true), `t=${t}`).toEqual(on);
        const off = pathPrimitives(tl, t, EDGE, DUR.base, false);
        expect(off.some((p) => !p.faint && p.trail !== true), `t=${t}`).toBe(false);
        expect(off.filter((p) => p.faint), `t=${t}`).toEqual(on.filter((p) => p.faint));
        expect(off.filter((p) => p.trail === true), `t=${t}`).toEqual(on.filter((p) => p.trail === true));
      }
    });
  }
});

// A canvas that logs every call with the state it draws in.
function recorder(): { g: CanvasRenderingContext2D; ops: string[] } {
  const ops: string[] = [];
  let dash: number[] = [];
  const state: Record<string, unknown> = { globalAlpha: 1, lineWidth: 1, fillStyle: "#000", strokeStyle: "#000" };
  const g = new Proxy(state, {
    get(target, prop: string) {
      if (prop === "measureText") return (s: string) => ({ width: s.length * 7 });
      if (prop === "setLineDash") return (d: number[]) => (dash = [...d]);
      if (prop === "getLineDash") return () => [...dash];
      if (prop in target) return target[prop];
      return (...a: unknown[]) => void ops.push(JSON.stringify([prop, a, target["lineWidth"], target["strokeStyle"], target["fillStyle"], target["globalAlpha"], dash]));
    },
    set(target, prop: string, value: unknown) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, ops };
}

describe("drawFrame's paths option (AC 3, AC 4, AC 6)", () => {
  const layout = layoutFor(1280, 720, TEMPLATES.field);
  const opts: FrameOpts = { numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 0.4, textScale: 1 };
  const draw = (tl: Timeline, t: number, o: FrameOpts): string[] => {
    const r = recorder();
    drawFrame(r.g, viewOf(layout, cameraAt(tl.los, layout.visibleYards, TEMPLATES.field.losFromTop)), tl, t, o);
    return r.ops;
  };

  it("before the snap and through the dur.base fade: the same operations with paths absent and true", () => {
    const tl = build(COMPLETE);
    for (const t of [tl.setAt, tl.snapAt - 1, tl.snapAt]) expect(draw(tl, t, opts), `t=${t}`).toEqual(draw(tl, t, { ...opts, paths: true }));
  });

  it("at the whistle: paths absent and false draw the same, and fewer operations than paths true", () => {
    const tl = build(COMPLETE);
    const absent = draw(tl, tl.total, opts);
    expect(draw(tl, tl.total, { ...opts, paths: false })).toEqual(absent);
    expect(draw(tl, tl.total, { ...opts, paths: true }).length).toBeGreaterThan(absent.length);
  });

  it("a live kickoff frame mid-play: every operation paths true adds is a drawn path's, the trails stay", () => {
    const tl = build(KICKOFF);
    const mid = (tl.snapAt + tl.liveEnd) / 2;
    const absent = draw(tl, mid, { ...opts, live: { speed: 1 } });
    const on = draw(tl, mid, { ...opts, live: { speed: 1 }, paths: true });
    // Everything drawn without paths is drawn, in the same order, with them.
    let i = 0;
    for (const op of on) if (op === absent[i]) i++;
    expect(i).toBe(absent.length);
  });
});
