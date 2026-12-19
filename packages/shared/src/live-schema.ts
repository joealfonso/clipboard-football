// zod schemas for the live play spike's data files (data/live/*.json, version 0, spike only;
// docs/specs/spike-live-play-sim.md, resolved question 1). Validation happens here, at load;
// packages/sim/src/live receives validated data and never imports this file. Not exported from
// ./index, so nothing in the game's build reaches it: the spike's dev page and its tests import it
// by path.

import { z } from "zod";
import type { Personnel } from "./engine";

const num = z.number().refine(Number.isFinite, "must be finite");
const pos = z.number().positive().refine(Number.isFinite, "must be finite");
const nonNeg = z.number().nonnegative().refine(Number.isFinite, "must be finite");
const share = z.number().min(0).max(1);
const label = z.enum(["fitted", "designed", "mixed"]);
const point = z.strictObject({ x: num, y: num });
const formation = z.enum(["shotgun", "underCenter", "pistol", "heavy"]);
const eventType = z.enum(["handoff", "tackle", "touchdown", "safety", "outOfBounds", "tickCap"]);

/** [x, y] points with x strictly rising. */
const table = (y: z.ZodType<number>) =>
  z
    .array(z.tuple([num, y]))
    .min(1)
    .superRefine((t, ctx) => {
      for (let i = 1; i < t.length; i++) if (!((t[i] as [number, number])[0] > (t[i - 1] as [number, number])[0])) ctx.addIssue({ code: "custom", message: `table x must rise strictly at point ${i}` });
    });
const byPosition = (v: z.ZodType<number>) => z.record(z.string(), v);

const handoffSpot = z.strictObject({ tick: z.number().int().positive(), qb: point, rb: point, laneX: num });

export const liveInsideRunSchema = z.strictObject({
  version: z.literal(0),
  spikeOnly: z.literal(true),
  note: z.string(),
  labels: z.record(z.string(), label),
  clock: z.strictObject({ tickMs: pos, maxTicks: z.number().int().positive() }),
  field: z.strictObject({ widthYards: pos, endZoneYards: pos }),
  formations: z.array(formation).min(1),
  body: z.strictObject({
    radiusYards: pos,
    separationShare: share,
    turnFreeSpeed: pos,
    turnPerTick: z.strictObject({ cos: z.number().gt(0).lt(1), sin: z.number().gt(0).lt(1) }),
    turnSpeedShare: table(share),
  }),
  ratings: z.strictObject({
    topSpeed: z.strictObject({ byPosition: byPosition(pos), bySpeed: table(pos) }),
    accel: z.strictObject({ msByPosition: byPosition(pos), byAgility: table(pos) }),
    decelMs: pos,
    start: z.strictObject({ msByPosition: byPosition(nonNeg), noiseMs: nonNeg }),
    reaction: z.strictObject({ msByPosition: byPosition(nonNeg), byAwareness: table(num), noiseMs: nonNeg }),
    noiseDraws: z.number().int().min(1).max(12),
  }),
  handoff: z.strictObject({
    byFormation: z.strictObject({ shotgun: handoffSpot, underCenter: handoffSpot, pistol: handoffSpot, heavy: handoffSpot }),
    reachYards: pos,
    keepAfterTicks: z.number().int().nonnegative(),
    arriveYards: pos,
    qbFake: point,
    qbFakeEffort: share,
    qbFakeStopYards: nonNeg,
  }),
  carrier: z.strictObject({ aimYards: pos, avoidYards: pos, avoidWeight: nonNeg, sidelineYards: pos, sidelineWeight: nonNeg, minForward: z.number().min(-1).max(1), avoidBehindYards: num }),
  offense: z.strictObject({ stalkStopYards: nonNeg, stalkEffort: share, leadBlockYards: num }),
  defense: z.strictObject({ leadSeconds: nonNeg, lbStepEffort: share, dbBackpedalEffort: share, dlGapYards: num, deepInsetYards: nonNeg }),
  box: z.strictObject({ halfWidthYards: pos, depthYards: pos }),
  tackle: z.strictObject({ radiusYards: pos }),
});

export const liveAlignmentsSchema = z.strictObject({
  version: z.literal(0),
  spikeOnly: z.literal(true),
  label,
  note: z.string(),
  formations: z.strictObject({ shotgun: z.record(z.string(), point), underCenter: z.record(z.string(), point), pistol: z.record(z.string(), point), heavy: z.record(z.string(), point) }),
});

export const liveFrontsSchema = z.strictObject({
  version: z.literal(0),
  spikeOnly: z.literal(true),
  label,
  note: z.string(),
  presets: z.record(z.string(), z.strictObject({ box: z.number().int().nonnegative(), spots: z.record(z.string(), point) })),
});

const forms = z.strictObject({ gain: z.string().min(1), none: z.string().min(1), loss: z.string().min(1) });

export const liveWhySchema = z.strictObject({
  version: z.literal(0),
  spikeOnly: z.literal(true),
  label,
  note: z.string(),
  order: z.array(eventType),
  templates: z.partialRecord(eventType, forms),
  plain: forms,
  units: z.strictObject({ one: z.string().min(1), many: z.string().min(1) }),
});

export interface LiveFiles {
  readonly insideRun: unknown;
  readonly alignments: unknown;
  readonly fronts: unknown;
  readonly why: unknown;
}

export class LiveDataError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(`live data: ${problems.join("; ")}`);
    this.name = "LiveDataError";
    this.problems = problems;
  }
}

const SLOTS = (counts: Readonly<Partial<Record<string, number>>>): string[] =>
  Object.entries(counts)
    .filter(([, c]) => (c ?? 0) > 0)
    .flatMap(([p, c]) => Array.from({ length: c ?? 0 }, (_, i) => `${p}${i + 1}`))
    .sort();

function tableAt(t: readonly (readonly [number, number])[], x: number): number {
  const first = t[0] as readonly [number, number];
  if (x <= first[0]) return first[1];
  for (let i = 1; i < t.length; i++) {
    const b = t[i] as readonly [number, number];
    if (x <= b[0]) {
      const a = t[i - 1] as readonly [number, number];
      return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
    }
  }
  return (t[t.length - 1] as readonly [number, number])[1];
}

/**
 * Parses the four live files and checks them against each other and personnel.json: every
 * formation has its alignment and handoff, every preset its front, slots match the personnel
 * counts, the box counts match the spots, every position on the field has its body values, the
 * turn rotation is a unit rotation, no one gains turnFreeSpeed in one tick (so a turn at speed
 * cannot be dodged by slowing for one tick) and the why templates use only the event slots.
 * Throws LiveDataError listing every problem.
 */
export function parseLiveData(files: LiveFiles, personnel: Pick<Personnel, "offense" | "packages" | "presetPackage">) {
  const insideRun = liveInsideRunSchema.parse(files.insideRun);
  const alignments = liveAlignmentsSchema.parse(files.alignments);
  const fronts = liveFrontsSchema.parse(files.fronts);
  const why = liveWhySchema.parse(files.why);
  const bad: string[] = [];
  const positions = new Set<string>();
  for (const f of insideRun.formations) {
    const spots = alignments.formations[f];
    const want = SLOTS(personnel.offense[f] ?? {});
    const have = Object.keys(spots).sort();
    if (want.join() !== have.join()) bad.push(`alignments.json ${f} has slots ${have.join(",")}, personnel.json wants ${want.join(",")}`);
    for (const s of have) positions.add(s.replace(/\d+$/, ""));
  }
  for (const [preset, pkg] of Object.entries(personnel.presetPackage)) {
    const front = fronts.presets[preset];
    if (front === undefined) {
      bad.push(`fronts.json has no front for preset ${preset}`);
      continue;
    }
    const want = SLOTS(personnel.packages[pkg] ?? {});
    const have = Object.keys(front.spots).sort();
    if (want.join() !== have.join()) bad.push(`fronts.json ${preset} has slots ${have.join(",")}, package ${pkg} wants ${want.join(",")}`);
    for (const s of have) positions.add(s.replace(/\d+$/, ""));
    const inBox = Object.values(front.spots).filter((p) => Math.abs(p.x) <= insideRun.box.halfWidthYards && p.y <= insideRun.box.depthYards).length;
    if (inBox !== front.box) bad.push(`fronts.json ${preset} says box ${front.box}, its spots put ${inBox} in the box`);
  }
  for (const preset of Object.keys(fronts.presets)) if (!(preset in personnel.presetPackage)) bad.push(`fronts.json has a front for unknown preset ${preset}`);
  const r = insideRun.ratings;
  for (const p of positions) {
    for (const [name, m] of [["topSpeed", r.topSpeed.byPosition], ["accel", r.accel.msByPosition], ["start", r.start.msByPosition], ["reaction", r.reaction.msByPosition]] as const) {
      if (m[p] === undefined) bad.push(`inside-run.json ${name} has no value for ${p}`);
    }
  }
  const { cos, sin } = insideRun.body.turnPerTick;
  if (Math.abs(cos * cos + sin * sin - 1) > 1e-12) bad.push(`inside-run.json body.turnPerTick is not a unit rotation (cos^2 + sin^2 = ${cos * cos + sin * sin})`);
  const dt = insideRun.clock.tickMs / 1000;
  const fastest = Math.max(...r.topSpeed.bySpeed.map((q) => q[1]));
  const quickest = Math.min(...r.accel.byAgility.map((q) => q[1]));
  for (const p of positions) {
    const top = (r.topSpeed.byPosition[p] ?? 0) * fastest;
    const step = (top / (((r.accel.msByPosition[p] ?? 1) * quickest) / 1000)) * dt;
    if (!(step < insideRun.body.turnFreeSpeed)) bad.push(`inside-run.json: a ${p} can gain ${step} yd/s in one tick, not less than body.turnFreeSpeed ${insideRun.body.turnFreeSpeed}`);
  }
  if (!(tableAt(r.topSpeed.bySpeed, 65) === 1 && tableAt(r.accel.byAgility, 65) === 1 && tableAt(r.reaction.byAwareness, 65) === 0)) bad.push("inside-run.json rating tables must be centered: 1 (or 0 for reaction) at a 65 rating");
  const slotsIn = (t: string): string[] => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string);
  for (const [type, f] of Object.entries(why.templates)) {
    for (const t of [f.gain, f.none, f.loss]) for (const s of slotsIn(t)) if (!["carrier", "other", "gain"].includes(s)) bad.push(`why.json ${type} uses unknown slot {${s}}`);
  }
  for (const t of [why.plain.gain, why.plain.none, why.plain.loss]) for (const s of slotsIn(t)) if (s !== "gain") bad.push(`why.json plain uses slot {${s}}; it may only say {gain}`);
  if (bad.length > 0) throw new LiveDataError(bad);
  return { insideRun, alignments, fronts, why, personnel: { offense: personnel.offense, packages: personnel.packages, presetPackage: personnel.presetPackage } };
}

export type ParsedLiveData = ReturnType<typeof parseLiveData>;

// ---------------------------------------------------------------- Milestone 3: pre-registered tolerances
// data/live/tolerances.json (designed, pre-registered before the first calibration and holdout run;
// its sha256 is in docs/DECISIONS.md, "Live play sim spike"). Kept in this file so simCodeHash, which
// skips live-schema.ts, does not move.

const liveBinSchema = z
  .strictObject({ id: z.string().min(1), min: z.number().int().nullable(), max: z.number().int().nullable() })
  .refine((b) => b.min === null || b.max === null || b.min <= b.max, "bin min must not exceed max");

const liveSliceSchema = z.strictObject({
  id: z.string().min(1),
  label: z.string().min(1),
  field: z.enum(["distance", "yardLine100", "down"]),
  op: z.enum(["le", "ge", "eq"]),
  value: z.number().int(),
});

const liveToleranceMetricSchema = z
  .strictObject({
    id: z.string().min(1),
    label: z.string().min(1),
    scope: z.string().min(1),
    tolerance: z.strictObject({ insample: pos, holdout: pos }).nullable(),
    unit: z.enum(["yd", "pp", "relative", "tv", "interval"]),
    minN: z.number().int().nonnegative(),
    kind: z.enum(["prediction", "report"]),
  })
  .refine((m) => (m.kind === "report") === (m.tolerance === null), "a gated metric needs a tolerance; a report metric has none");

export const liveTolerancesSchema = z
  .strictObject({
    version: z.literal(0),
    spikeOnly: z.literal(true),
    designed: z.literal(true),
    preRegistered: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    spec: z.string().min(1),
    note: z.string(),
    validationSeasons: z.array(z.number().int()).min(1),
    inSampleSeasons: z.tuple([z.number().int(), z.number().int()]),
    simulationsPerPlay: z.number().int().positive(),
    seed: z.number().int().nonnegative(),
    stuffedAtMost: z.number().int(),
    bins: z.array(liveBinSchema).min(2),
    tail: z.strictObject({ atLeast: z.number().int().positive(), simPlays: z.number().int().positive(), interval: z.literal("wilson95"), widen: pos }),
    slices: z.array(liveSliceSchema).min(1),
    metrics: z.array(liveToleranceMetricSchema).min(1),
    known_deviations: z.array(z.strictObject({ metric: z.string().min(1), scope: z.enum(["insample", "holdout"]), approved_by: z.literal("Joseph"), date: z.string().min(1), reason: z.string().min(1) })),
  })
  .superRefine((t, ctx) => {
    const [lo, hi] = t.inSampleSeasons;
    if (!(lo <= hi)) ctx.addIssue({ code: "custom", message: "inSampleSeasons must be [from, to]" });
    for (const s of t.validationSeasons) if (s >= lo && s <= hi) ctx.addIssue({ code: "custom", message: `holdout season ${s} is inside the in-sample range` });
    const b = t.bins;
    if ((b[0] as { min: number | null }).min !== null) ctx.addIssue({ code: "custom", message: "the first bin must be open below (min null)" });
    if ((b[b.length - 1] as { max: number | null }).max !== null) ctx.addIssue({ code: "custom", message: "the last bin must be open above (max null)" });
    for (let i = 1; i < b.length; i++) {
      const prev = (b[i - 1] as { max: number | null }).max;
      const min = (b[i] as { min: number | null }).min;
      if (prev === null || min === null || min !== prev + 1) ctx.addIssue({ code: "custom", message: `bins must be contiguous integers at bin ${i}` });
    }
    const ids = t.metrics.map((m) => m.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "a metric id is listed twice" });
    const sliceIds = new Set(t.slices.map((s) => s.id));
    for (const id of ids) {
      const m = /^slice\.([^.]+)\./.exec(id);
      if (m !== null && !sliceIds.has(m[1] as string)) ctx.addIssue({ code: "custom", message: `metric ${id} names unknown slice ${m[1]}` });
    }
  });

export type LiveTolerances = z.infer<typeof liveTolerancesSchema>;
