// Shared by speed-steps.test.ts and its baseline (speed-steps.before.json): one fixture play run through
// the real Animator on a fake clock (16 ms frames, drawing stubbed), with what fired and when.
//
// speed-steps.before.json was recorded 2026-12-25 from commit f193819, before the speed steps existed, by
// calling runPlay for every fixture at 1x, 2x and skip. Recapture it only for a change to a play's length
// that a person has checked was intended, never to make a test pass.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { vi } from "vitest";
import { Animator, type PlayOpts } from "../src/ui/animator";
import type { FieldScene, FrameOpts } from "../src/ui/field";
import { layoutFor } from "../src/ui/layout";
import { playMoment, type Moment } from "../src/ui/moments";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { timeline, type Timeline } from "../src/ui/timeline";
import { uiDataOf } from "../src/engine/session";
import type { PlayEvent } from "../src/engine/types";
import { prepared } from "./support";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
export const FRAME_MS = 16;
export const RUNOFF_SECONDS = 25;
const templates = parseTemplates(read("data/ui/templates.json"));
export const motionRaw = read("data/ui/motion.json") as Record<string, unknown>;
export const motion = parseMotion(motionRaw);
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const layout = layoutFor(1280, 720, templates.field);
const rules = uiDataOf(prepared(), null, null).rules;
const opts: FrameOpts = { numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 1, textScale: 1 };

export const timelineOf = (ev: PlayEvent, runoffSeconds = 0): Timeline =>
  timeline({ event: ev, runoffSeconds }, templates, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: layout.s, markPx: layout.markPx, motion });
export const momentOf = (ev: PlayEvent): Moment =>
  playMoment(ev, { teams: { home: { nickname: "Outriders" }, away: { nickname: "Cranes" } }, human: "home", endZoneYards: 10, penalties: rules.penalties, moments: motion.moments });
export const sceneOf = (tl: Timeline): FieldScene => ({ los: tl.los, firstDown: null, bottomName: "Outriders", topName: "Cranes", endZoneYards: 10 });

/** Every canvas call and style set since the last clear(), so two frames can be compared as drawn. */
export interface Ink {
  readonly calls: string[];
}
function recordingCtx(ink: Ink): CanvasRenderingContext2D {
  const state: Record<string, unknown> = {};
  return new Proxy(state, {
    get(t, k: string) {
      if (k in t) return t[k];
      if (k === "measureText") return (s: string) => ({ width: s.length * 7 });
      return (...a: unknown[]) => void ink.calls.push(`${k}(${JSON.stringify(a)})`);
    },
    set(t, k: string, v: unknown) {
      t[k] = v;
      ink.calls.push(`${k}=${String(v)}`);
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

export function installClock(): void {
  const g = globalThis as Record<string, unknown>;
  g["window"] = { devicePixelRatio: 1 };
  g["requestAnimationFrame"] = (cb: (t: number) => void) => setTimeout(() => cb(performance.now()), FRAME_MS);
  g["cancelAnimationFrame"] = (id: ReturnType<typeof setTimeout>) => clearTimeout(id);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance", "Date"] });
}
export function removeClock(): void {
  vi.useRealTimers();
  const g = globalThis as Record<string, unknown>;
  for (const k of ["window", "requestAnimationFrame", "cancelAnimationFrame"]) delete g[k];
}

export function newAnimator(): { readonly a: Animator; readonly ink: Ink } {
  const ink: Ink = { calls: [] };
  const ctx = recordingCtx(ink);
  const canvas = { width: 0, height: 0, style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement;
  return { a: new Animator(canvas, () => layout, () => templates, () => opts), ink };
}

export interface Ran {
  /** ms from the start to the end of the hold. */
  readonly end: number;
  readonly snaps: readonly number[];
  readonly moments: readonly number[];
  readonly clocks: readonly number[];
  /** The timeline's t on each frame, by ms from the start. */
  readonly frames: readonly { readonly ms: number; readonly t: number }[];
  /** The play's last frame drawn again with no moment, and its camera. */
  readonly last: { readonly camera: number; readonly t: number; readonly drawn: string };
}

/** Plays `ev` to the end of its hold. `at` runs once at that many ms (S pressed mid-play). */
export async function runPlay(ev: PlayEvent, o: Pick<PlayOpts, "speed"> & Partial<PlayOpts>, runoffSeconds = 0, at?: { readonly ms: number; readonly act: (a: Animator) => void }): Promise<Ran> {
  const tl = timelineOf(ev, runoffSeconds);
  const { a, ink } = newAnimator();
  const t0 = performance.now();
  const now = (): number => performance.now() - t0;
  const inner = a as unknown as { t: number };
  const snaps: number[] = [];
  const moments: number[] = [];
  const clocks: number[] = [];
  const frames: { ms: number; t: number }[] = [];
  let end: number | null = null;
  void a
    .play(tl, sceneOf(tl), { reducedMotion: false, ...o, moment: { moment: momentOf(ev), ink: null }, onClock: (s) => void clocks.push(s), onSnap: () => void snaps.push(now()), onMoment: () => void moments.push(now()) })
    .then(() => (end = now()));
  let acted = false;
  for (let i = 0; i < 60_000 && end === null; i++) {
    if (at !== undefined && !acted && now() >= at.ms) {
      acted = true;
      at.act(a);
    }
    // Skip's hold is a timer, to the ms; everything else changes on a frame.
    await vi.advanceTimersByTimeAsync(o.speed === "skip" ? 1 : FRAME_MS);
    frames.push({ ms: now(), t: inner.t });
  }
  if (end === null) throw new Error("the play never ended");
  ink.calls.length = 0;
  a.redraw();
  return { end, snaps, moments, clocks, frames, last: { camera: a.cameraY(), t: inner.t, drawn: ink.calls.join("\n") } };
}
