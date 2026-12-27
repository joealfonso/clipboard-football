// Test support for the live play spike: the data through the shared zod schemas (here in the test,
// never in packages/sim/src), generated teams, a fixed set of plays, and the record's bits.

import { createHash } from "node:crypto";
import { parseLiveData } from "../../../shared/src/live-schema";
import type { TeamPool } from "../../../shared/src/engine";
import { generateTeam } from "../../src/engine/players";
import type { LiveData, LiveFormation, LiveInput, LiveRecord, LiveRun } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { readJson } from "../caller/load-data";
import { loadEngineData } from "../support/engine-data";

export const LIVE_FILES = {
  insideRun: "data/live/inside-run.json",
  alignments: "data/live/alignments.json",
  fronts: "data/live/fronts.json",
  why: "data/live/why.json",
} as const;

let cached: LiveData | undefined;
export function loadLiveData(): LiveData {
  cached ??= parseLiveData(
    { insideRun: readJson(LIVE_FILES.insideRun), alignments: readJson(LIVE_FILES.alignments), fronts: readJson(LIVE_FILES.fronts), why: readJson(LIVE_FILES.why) },
    loadEngineData().personnel,
  );
  return cached;
}

export const FORMATIONS: readonly LiveFormation[] = ["shotgun", "underCenter", "pistol", "heavy"];
export const PRESETS: readonly string[] = Object.keys(loadEngineData().personnel.presetPackage);

/** The depth of the defensive line in the front: no defender lines up ahead of it, he would be offside. */
export function lineDepth(data: LiveData, preset: string): number {
  const spots = Object.entries(data.fronts.presets[preset]?.spots ?? {}) as [string, { y: number }][];
  return Math.min(...spots.filter(([slot]) => slot.startsWith("DL")).map(([, at]) => at.y));
}

/**
 * The deepest a defender the front calls at `slot`'s spot may line up: deepInsetYards short of the end
 * line, but just behind the box for a man called behind it, inside its width (Joseph, 2026-12-27).
 * That is a body radius behind it, or two where one is taken: only Prevent's middle safety at the 5,
 * whose linebacker stands at the back of the box.
 */
export function deepLimit(data: LiveData, input: Pick<LiveInput, "yardLine100" | "preset">, slot: string): number {
  const { box, body, defense, field } = data.insideRun;
  const deepY = input.yardLine100 + field.endZoneYards - defense.deepInsetYards;
  const spot = data.fronts.presets[input.preset]?.spots[slot] as { x: number; y: number };
  if (Math.abs(spot.x) > box.halfWidthYards || spot.y <= box.depthYards) return deepY;
  const taken = input.preset === "prevent" && input.yardLine100 === 5;
  return Math.max(deepY, box.depthYards + (taken ? 2 : 1) * body.radiusYards);
}

const teamCache = new Map<number, TeamPool>();
/** A generated league-average team from a seed (generateTeam, the engine's generator). */
export function team(seed: number): TeamPool {
  let t = teamCache.get(seed);
  if (t === undefined) {
    t = generateTeam(Rng.fromSeed(seed), loadEngineData(), `T${seed}`);
    teamCache.set(seed, t);
  }
  return t;
}

/** Play k of a fixed set: every formation and preset in turn, yard lines across the field, 8 teams. */
export function fixedInput(k: number, seedBase = 1000): LiveInput {
  const yardLines = [1, 2, 5, 9, 15, 25, 38, 50, 63, 75, 88, 95, 99];
  return {
    seed: seedBase + k,
    yardLine100: yardLines[k % yardLines.length] as number,
    down: 1 + (k % 4),
    distance: 1 + (k % 10),
    formation: FORMATIONS[k % FORMATIONS.length] as LiveFormation,
    preset: PRESETS[Math.floor(k / FORMATIONS.length) % PRESETS.length] as string,
    offense: team(9000 + (k % 8)),
    defense: team(9100 + ((k * 3) % 8)),
  };
}

/** Every number in a record (and the run's result), as its 64-bit pattern, in a fixed order. */
export function recordBits(run: LiveRun): bigint[] {
  const out: bigint[] = [];
  const view = new DataView(new ArrayBuffer(8));
  const push = (v: number): void => {
    view.setFloat64(0, v);
    out.push(view.getBigUint64(0));
  };
  const str = (s: string | null): void => {
    if (s === null) push(-1);
    else for (let i = 0; i < s.length; i++) push(s.charCodeAt(i));
    push(0);
  };
  push(run.seed);
  push(run.yards);
  push(run.progress);
  str(run.endState);
  push(run.tickCapped ? 1 : 0);
  push(run.ticks);
  str(run.why);
  for (const e of run.events) {
    str(e.type);
    push(e.tick);
    str(e.carrier);
    str(e.other);
    push(e.progress);
    push(e.swing);
  }
  const rec = run.record as LiveRecord;
  for (const t of rec.ticks) {
    for (const v of t.positions) push(v);
    push(t.ball.x);
    push(t.ball.y);
    str(t.ball.carrierId);
    str(t.status);
    for (const c of t.contacts) push(c);
    for (const it of t.intents) {
      push(it.move.x);
      push(it.move.y);
      str(it.action);
      str(it.target);
    }
  }
  return out;
}

/** sha256 over recordBits of every run, in order. */
export function digest(runs: Iterable<LiveRun>): string {
  const h = createHash("sha256");
  const buf = Buffer.alloc(8);
  for (const r of runs) {
    for (const b of recordBits(r)) {
      buf.writeBigUInt64BE(b);
      h.update(buf);
    }
  }
  return h.digest("hex");
}
