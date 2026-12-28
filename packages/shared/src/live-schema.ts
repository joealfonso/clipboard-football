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
const eventType = z.enum(["handoff", "holeOpened", "blockBeaten", "cut", "bounce", "missedTackle", "brokenTackle", "stuffed", "bigHit", "fumble", "tackle", "touchdown", "safety", "outOfBounds", "tickCap"]);
const lane = z.enum(["aLeft", "aRight", "bLeft", "bRight", "bounce"]);
const unitRotation = z.strictObject({ cos: z.number().gt(0).lt(1), sin: z.number().gt(0).lt(1) });
const weights = z.strictObject({ skill: num.optional(), speed: num.optional(), strength: num.optional(), agility: num.optional(), awareness: num.optional(), elusiveness: num.optional() });
const tickCount = z.number().int().nonnegative();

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
  clock: z.strictObject({ tickMs: pos, maxTicks: z.number().int().positive(), stoppedTicks: z.number().int().positive(), stoppedYards: nonNeg, stoppedSpeed: nonNeg }),
  field: z.strictObject({ widthYards: pos, endZoneYards: pos }),
  formations: z.array(formation).min(1),
  body: z.strictObject({
    radiusYards: pos,
    separationShare: share,
    squeezeYards: pos,
    tightShare: z.number().gt(0).lt(4),
    separationPasses: z.number().int().min(1).max(20),
    tightPasses: z.number().int().min(1).max(100),
    turnFreeSpeed: pos,
    turnPerTick: z.strictObject({ cos: z.number().gt(0).lt(1), sin: z.number().gt(0).lt(1) }),
    turnSpeedShare: table(share),
  }),
  ratings: z.strictObject({
    topSpeed: z.strictObject({ byPosition: byPosition(pos), bySpeed: table(pos) }),
    accel: z.strictObject({ msByPosition: byPosition(pos), byAgility: table(pos) }),
    decelMs: pos,
    average: num,
    edge: table(num),
    start: z.strictObject({ msByPosition: byPosition(nonNeg), noiseMs: nonNeg }),
    reaction: z.strictObject({ msByPosition: byPosition(nonNeg), byAwareness: table(num), noiseMs: nonNeg }),
    noiseDraws: z.number().int().min(1).max(12),
  }),
  handoff: z.strictObject({
    byFormation: z.strictObject({ shotgun: handoffSpot, underCenter: handoffSpot, pistol: handoffSpot, heavy: handoffSpot }),
    reachYards: pos,
    keepAfterTicks: z.number().int().nonnegative(),
    arriveYards: pos,
    mirrorShare: share,
    meshSpeed: pos,
    meshStartShare: share,
    meshMinEffort: share,
    qbFake: point,
    qbFakeEffort: share,
    qbFakeStopYards: nonNeg,
  }),
  carrier: z.strictObject({ aimYards: pos, avoidYards: pos, avoidWeight: nonNeg, sidelineYards: pos, sidelineWeight: nonNeg, minForward: z.number().min(-1).max(1), avoidBehindYards: num, pressEffort: share, pressUntilY: num, speedShare: share, trafficLookWidths: z.number().min(1).max(10), shoulderShare: z.number().gt(0).max(1), againstShare: z.number().min(1).max(4), trafficTurnSteps: z.number().int().min(1).max(6), momentumWeight: nonNeg, leanShare: z.number().gt(0).max(1) }),
  offense: z.strictObject({ stalkStopYards: nonNeg, stalkEffort: share, leadBlockYards: num }),
  defense: z.strictObject({ leadSeconds: nonNeg, leadMaxSeconds: nonNeg, pursuitSpeedShare: pos, fillYards: num, fillToGainShare: nonNeg, fillChaseYards: nonNeg, dbDepthSpreadYards: nonNeg, lbDepthSpreadYards: nonNeg, dbReactionSpreadMs: nonNeg, lbStepEffort: share, dbBackpedalEffort: share, dlGapYards: num, deepInsetYards: nonNeg }),
  box: z.strictObject({ halfWidthYards: pos, depthYards: pos }),
  block: z.strictObject({
    lineDepthYards: num,
    overYards: nonNeg,
    insideYards: nonNeg,
    doubleYards: nonNeg,
    climbYards: nonNeg,
    searchYards: nonNeg,
    searchBehindYards: nonNeg,
    engageYards: pos,
    dropYards: pos,
    contactYards: pos,
    holdShare: share,
    maxBlockers: z.union([z.literal(1), z.literal(2)]),
    releaseYards: num,
    skill: z.record(z.string(), z.string()),
    blockerWeights: weights,
    blockerBase: byPosition(num),
    defenderSkill: z.record(z.string(), z.string()),
    defenderWeights: weights,
    defenderBase: byPosition(num),
    doubleBonus: num,
    doubleShare: nonNeg,
    passivePenalty: nonNeg,
    driftPerTick: nonNeg,
    biasPerTick: num,
    noisePerTick: nonNeg,
    startNoise: nonNeg,
    noiseDraws: z.number().int().min(1).max(12),
    driveAt: pos,
    driveMax: pos,
    shedAt: pos,
    washLateral: nonNeg,
    washCenterYards: nonNeg,
    pushByLeverage: table(num),
    slideShare: share,
    stunTicks: tickCount,
  }),
  lanes: z.strictObject({
    inside: z.array(z.strictObject({ id: z.enum(["aLeft", "aRight", "bLeft", "bRight"]), x: num })).length(4),
    bounceX: pos,
    bounceAimX: pos,
    readY: num,
    commitHeadingY: share,
    openCapYards: pos,
    engagedExtraYards: nonNeg,
    distanceCost: nonNeg,
    designBonus: num,
    commitBonus: num,
    creaseFromYards: nonNeg,
    creaseSpanYards: nonNeg,
    creaseSteps: z.number().int().min(1).max(8),
    holeYards: pos,
    heldHoleShare: nonNeg,
  }),
  cut: z.strictObject({
    rangeYards: pos,
    frontCos: z.number().min(-1).max(1),
    cooldownTicks: z.number().int().min(2),
    turnPerTick: unitRotation,
    keepByEdge: table(share),
    carrierWeights: weights,
    defenderWeights: weights,
    winByEdge: table(share),
    stunTicks: tickCount,
    stunSpeedShare: share,
  }),
  tackle: z.strictObject({
    radiusYards: pos,
    skill: z.record(z.string(), z.string()),
    withSkill: weights,
    noSkill: weights,
    tacklerBase: byPosition(num),
    carrierWeights: weights,
    angleEdge: table(num),
    wrapByScore: table(share),
    breakByScore: table(share),
    holdBreakByScore: table(share),
    offBlockWrapByScore: table(share),
    wrapHit: nonNeg,
    wrapHold: nonNeg,
    wrapByStrength: table(nonNeg),
    downAt: pos,
    fallByCarry: table(nonNeg),
    dragPerTackler: nonNeg,
    missStunTicks: tickCount,
    missSpeedShare: share,
    brokenStunTicks: tickCount,
    lapShare: nonNeg,
  }),
  bigHit: z.strictObject({ closingSpeed: pos, aloneYards: nonNeg, wrapBonus: nonNeg }),
  fumble: z.strictObject({ perHit: share, byBallSecurity: table(nonNeg), byForce: table(nonNeg), lostShare: share }),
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
  par: z.number().positive(),
  order: z.array(eventType),
  tell: z.array(eventType),
  templates: z.partialRecord(eventType, forms),
  plain: forms,
  units: z.strictObject({ one: z.string().min(1), many: z.string().min(1) }),
  lanes: z.record(lane, z.string().min(1)),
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
  for (const [where, { cos, sin }] of [["body.turnPerTick", insideRun.body.turnPerTick], ["cut.turnPerTick", insideRun.cut.turnPerTick]] as const) {
    if (Math.abs(cos * cos + sin * sin - 1) > 1e-12) bad.push(`inside-run.json ${where} is not a unit rotation (cos^2 + sin^2 = ${cos * cos + sin * sin})`);
  }
  // Two cuts in two ticks must stay under the 120-degree reversal the physics check allows a free runner.
  if (insideRun.cut.turnPerTick.cos < 0.5) bad.push(`inside-run.json cut.turnPerTick turns more than 60 degrees in one tick`);
  for (const t of [insideRun.tackle.wrapByScore, insideRun.tackle.breakByScore]) if (t.length === 0) bad.push("inside-run.json tackle tables need a point");
  const lo = Math.min(...insideRun.tackle.wrapByScore.map((q) => q[0]), ...insideRun.tackle.breakByScore.map((q) => q[0]));
  const hi = Math.max(...insideRun.tackle.wrapByScore.map((q) => q[0]), ...insideRun.tackle.breakByScore.map((q) => q[0]));
  for (const sc of [lo, hi, ...insideRun.tackle.wrapByScore.map((q) => q[0]), ...insideRun.tackle.breakByScore.map((q) => q[0])]) {
    const sum = tableAt(insideRun.tackle.wrapByScore, sc) + tableAt(insideRun.tackle.breakByScore, sc);
    if (sum > 1) bad.push(`inside-run.json tackle: wrap and break chances sum to ${sum} at score ${sc}, over 1`);
  }
  if (insideRun.clock.stoppedTicks >= insideRun.clock.maxTicks) bad.push(`inside-run.json clock.stoppedTicks ${insideRun.clock.stoppedTicks} is not under clock.maxTicks ${insideRun.clock.maxTicks}`);
  if (insideRun.body.tightPasses < insideRun.body.separationPasses) bad.push(`inside-run.json body.tightPasses ${insideRun.body.tightPasses} is under body.separationPasses ${insideRun.body.separationPasses}`);
  const dt = insideRun.clock.tickMs / 1000;
  const fastest = Math.max(...r.topSpeed.bySpeed.map((q) => q[1]));
  const quickest = Math.min(...r.accel.byAgility.map((q) => q[1]));
  for (const p of positions) {
    const top = (r.topSpeed.byPosition[p] ?? 0) * fastest;
    const step = (top / (((r.accel.msByPosition[p] ?? 1) * quickest) / 1000)) * dt;
    if (!(step < insideRun.body.turnFreeSpeed)) bad.push(`inside-run.json: a ${p} can gain ${step} yd/s in one tick, not less than body.turnFreeSpeed ${insideRun.body.turnFreeSpeed}`);
  }
  if (!(tableAt(r.topSpeed.bySpeed, r.average) === 1 && tableAt(r.accel.byAgility, r.average) === 1 && tableAt(r.reaction.byAwareness, r.average) === 0 && tableAt(r.edge, r.average) === 0)) bad.push(`inside-run.json rating tables must be centered on ratings.average ${r.average}: 1 (or 0 for reaction and edge) there`);
  const slotsIn = (t: string): string[] => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1] as string);
  for (const [type, f] of Object.entries(why.templates)) {
    for (const t of [f.gain, f.none, f.loss]) for (const s of slotsIn(t)) if (!["carrier", "other", "blocker", "lane", "gain"].includes(s)) bad.push(`why.json ${type} uses unknown slot {${s}}`);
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

// ---------------------------------------------------------------- Milestone 3: in-sample targets and situation set
// data/live/targets.insample.json and data/live/situations.insample.json, generated by
// `python -m pipeline.live` from 2016-2023 inside runs only (never a holdout season).

const count = z.number().int().nonnegative();
const interval = z.tuple([num, num]).nullable();
const liveStat = z.strictObject({ value: num.nullable(), n: count, ci95: interval });
const liveShare = z.strictObject({ value: share.nullable(), hits: count, n: count, ci95: interval });
const inSampleSeasons = z.array(z.number().int().min(2016).max(2023)).min(1);
const hashes = z.record(z.string(), z.string().regex(/^[0-9a-f]{64}$/));

export const liveTargetsSchema = z
  .strictObject({
    version: z.literal(0),
    spikeOnly: z.literal(true),
    generated: z.literal(true),
    label: z.literal("fitted"),
    note: z.string(),
    seasons: inSampleSeasons,
    formations: z.strictObject({ shotgun: count, underCenter: count, pistol: count, heavy: count, empty: count, unknown: count }),
    hashes,
    targets: z.strictObject({
      n: count,
      meanYards: liveStat,
      medianYards: liveStat,
      stuffedShare: liveShare,
      share10Plus: liveShare,
      share20Plus: liveShare,
      fumbleRate: liveShare,
      yardsSd: liveStat,
      fumbleLostShare: liveShare,
      bins: z.array(z.strictObject({ id: z.string().min(1), min: z.number().int().nullable(), max: z.number().int().nullable(), hits: count, share: share.nullable() })).min(2),
      tail: z.strictObject({ atLeast: z.number().int().positive(), share: liveShare, widened95: interval, longest: z.number().int().nullable() }),
      slices: z.record(z.string(), z.strictObject({ n: count, meanYards: liveStat, stuffedShare: liveShare })),
    }),
    allInsideRuns: z.strictObject({ n: count, meanYards: liveStat, stuffedShare: liveShare, fumbleRate: liveShare }),
    defendersInBox: z.strictObject({
      bins: z.array(z.string().min(1)).min(1),
      n: count,
      missing: count,
      cells: z.array(z.record(z.string(), z.union([z.string(), num]))),
      eightVsSix: z.strictObject({ stuffed: num, r4to9: num, mean: num, weight: count }).nullable(),
    }),
  })
  .superRefine((t, ctx) => {
    const f = t.formations;
    const kept = f.shotgun + f.underCenter + f.pistol + f.heavy;
    if (t.targets.n !== kept) ctx.addIssue({ code: "custom", message: `targets.n ${t.targets.n} is not the replayed formations' ${kept}` });
    if (t.allInsideRuns.n !== kept + f.empty + f.unknown) ctx.addIssue({ code: "custom", message: "allInsideRuns.n is not every formation plus empty and unknown" });
    if (t.targets.bins.reduce((s, b) => s + b.hits, 0) !== t.targets.n) ctx.addIssue({ code: "custom", message: "the bins do not add up to targets.n" });
  });

export const liveSituationsSchema = z
  .strictObject({
    version: z.literal(0),
    spikeOnly: z.literal(true),
    generated: z.literal(true),
    label: z.literal("fitted"),
    note: z.string(),
    seasons: inSampleSeasons,
    plays: count,
    dropped: z.strictObject({ empty: count, unknown: count }),
    formations: z.tuple([z.literal("shotgun"), z.literal("underCenter"), z.literal("pistol"), z.literal("heavy")]),
    presets: z.array(z.string().min(1)).min(1),
    columns: z.array(z.string()),
    hashes,
    shares: z.array(z.array(share)).min(1),
    rows: z.array(z.array(z.number().int().nonnegative()).min(6)),
  })
  .superRefine((s, ctx) => {
    let total = 0;
    s.shares.forEach((v, i) => {
      if (v.length !== s.presets.length) ctx.addIssue({ code: "custom", message: `shares[${i}] has ${v.length} values for ${s.presets.length} presets` });
      if (!(v.reduce((a, b) => a + b, 0) > 0)) ctx.addIssue({ code: "custom", message: `shares[${i}] sums to 0` });
    });
    s.rows.forEach((r, i) => {
      const [yl, down, dist, form] = r as [number, number, number, number];
      if (r.length % 2 !== 0) ctx.addIssue({ code: "custom", message: `rows[${i}] has an unpaired shares index` });
      if (!(yl >= 1 && yl <= 99 && down >= 1 && down <= 4 && dist >= 1 && form < s.formations.length)) ctx.addIssue({ code: "custom", message: `rows[${i}] has an impossible situation` });
      for (let j = 4; j + 1 < r.length; j += 2) {
        if ((r[j] as number) >= s.shares.length) ctx.addIssue({ code: "custom", message: `rows[${i}] names shares ${r[j]}, past the end` });
        if (!((r[j + 1] as number) > 0)) ctx.addIssue({ code: "custom", message: `rows[${i}] has a zero count` });
        total += r[j + 1] as number;
      }
    });
    if (total !== s.plays) ctx.addIssue({ code: "custom", message: `row counts add to ${total}, not plays ${s.plays}` });
  });

export type LiveTargets = z.infer<typeof liveTargetsSchema>;
export type LiveSituations = z.infer<typeof liveSituationsSchema>;

/** One real play's situation for the K = 4 replay; `shares` are the defense caller's preset shares (unnormalized). */
export interface LiveReplaySituation {
  readonly yardLine100: number;
  readonly down: number;
  readonly distance: number;
  readonly formation: "shotgun" | "underCenter" | "pistol" | "heavy";
  readonly shares: readonly number[];
  readonly count: number;
}

/** Expands the grouped rows into one entry per (situation, share vector), in file order. */
export function liveReplaySituations(s: LiveSituations): LiveReplaySituation[] {
  const out: LiveReplaySituation[] = [];
  for (const r of s.rows) {
    const [yardLine100, down, distance, form] = r as [number, number, number, number];
    for (let j = 4; j + 1 < r.length; j += 2) {
      out.push({ yardLine100, down, distance, formation: s.formations[form] as LiveReplaySituation["formation"], shares: s.shares[r[j] as number] as number[], count: r[j + 1] as number });
    }
  }
  return out;
}

// ---------------------------------------------------------------- the deep pass prototype

const byPassFormation = (v: z.ZodType<number>) => z.strictObject({ shotgun: v, underCenter: v });
const passJob = z
  .strictObject({ man: z.string().optional(), deep: z.tuple([num, pos]).optional(), zone: z.tuple([num, num, pos]).optional(), rush: z.literal(true).optional() })
  .refine((j) => Object.values(j).filter((v) => v !== undefined).length === 1, "a defender has one job");

/** The why line's templates. */
const PASS_LINES = ["hurried", "hurriedFree", "sackBeat", "sack", "awayPressure", "away", "catchClear", "catchTight", "catchShook", "catchAlone", "outlet", "outletHurried", "drop", "breakup", "interception", "long", "short", "wide", "slipped", "gainTackle", "gainOut", "gainTouchdown", "gainFumble", "sackFumble", "returnTouchdown", "plain"] as const;

/** data/live/deep-pass.json: the live deep pass prototype (packages/sim/src/live/pass). Every value is designed. */
export const livePassSchema = z
  .strictObject({
    version: z.literal(0),
    spikeOnly: z.literal(true),
    prototype: z.literal(true),
    label: z.literal("designed"),
    note: z.string(),
    formations: z.array(z.enum(["shotgun", "underCenter"])).min(1),
    snap: z.strictObject({ ticks: byPassFormation(z.number().int().positive()), fromY: num, arcYards: nonNeg, heldHeight: pos }),
    qb: z.strictObject({
      dropY: byPassFormation(num),
      dropEffort: share,
      hitchYards: nonNeg,
      hitchEffort: share,
      readFromMs: pos,
      readMs: pos,
      openBySeconds: table(num),
      minDeepYards: pos,
      leadYards: num,
      checkdownFromMs: pos,
      outletMargin: num,
      giveUpMs: pos,
      hurryYards: pos,
      hurryMargin: num,
      blindYards: num,
      escapeEffort: share,
      assumedReactionMs: nonNeg,
      windupTicks: z.number().int().positive(),
      awayYards: pos,
    }),
    ball: z.strictObject({ gravity: pos, releaseHeight: pos, catchHeight: pos, secondsByYards: table(pos), maxYardsByThrowPower: table(pos), tipSpeedShare: share, deadTicks: tickCount, settleTicks: z.number().int().positive() }),
    accuracy: z.strictObject({ baseYards: nonNeg, perYard: nonNeg, acrossShare: share, byAccuracy: table(pos), hurried: pos, noiseDraws: z.number().int().min(1).max(12) }),
    routes: z.strictObject({ pace: share, turnYards: pos, boundaryYards: pos, settleEffort: share, shapes: z.record(z.string(), z.array(point).min(1)) }),
    concepts: z.array(z.strictObject({ id: z.string().min(1), formation: z.enum(["shotgun", "underCenter"]), routes: z.record(z.string(), z.string()), reads: z.array(z.string()).min(1), outlet: z.string() })).min(1),
    coverage: z.strictObject({
      pedalByGap: table(share),
      turnGapYards: pos,
      manLeadSeconds: nonNeg,
      manInsideYards: num,
      deepCushionYards: nonNeg,
      deepStartYards: pos,
      deepShade: share,
      threatFromYards: num,
      zoneEffort: share,
      zoneMatchYards: pos,
      zoneDropYards: nonNeg,
      zoneLean: share,
      breakSpare: num,
      ballEffort: share,
      rallyEffort: share,
    }),
    shake: z.strictObject({ withinYards: pos, evenYards: num, fromYards: num, keepByEdge: table(share), spread: nonNeg, leastKept: share, shookAt: share }),
    jobs: z.record(z.string(), z.record(z.string(), passJob)),
    topSpeed: byPosition(pos),
    block: z.strictObject({
      skill: z.record(z.string(), z.string()),
      defenderSkill: z.record(z.string(), z.string()),
      driftPerTick: nonNeg,
      biasPerTick: num,
      noisePerTick: nonNeg,
      startNoise: nonNeg,
      shedAt: pos,
      driveAt: pos,
      washLateral: nonNeg,
      pushByLeverage: table(num),
      stunTicks: tickCount,
    }),
    tackle: z.strictObject({ tacklerBase: byPosition(num), missStunTicks: tickCount, missSpeedShare: share, fallByCarry: table(nonNeg) }),
    protect: z.strictObject({ setYards: pos, effort: share, lineY: num }),
    catch: z.strictObject({
      reachYards: pos,
      defenderReachYards: pos,
      contestYards: pos,
      sidelineYards: nonNeg,
      bySeparation: table(share),
      perReachYard: num,
      perExtraDefender: num,
      hands: num,
      ballSkills: num,
      intByAdvantage: table(share),
      intAlone: share,
      keepSpeed: table(share),
    }),
    return: z.strictObject({ touchYards: pos, maxTicks: z.number().int().positive(), avoidYards: pos }),
    why: z.strictObject({
      units: z.strictObject({ one: z.string(), many: z.string() }),
      clearYards: pos,
      runYards: pos,
      ...(Object.fromEntries(
        PASS_LINES.map((k) => [k, z.string().min(1)]),
      ) as Record<(typeof PASS_LINES)[number], z.ZodString>),
    }),
  })
  .superRefine((p, ctx) => {
    for (const f of p.formations) if (!p.concepts.some((c) => c.formation === f)) ctx.addIssue({ code: "custom", message: `no concept for ${f}` });
    for (const c of p.concepts) {
      for (const [slot, shape] of Object.entries(c.routes)) if (p.routes.shapes[shape] === undefined) ctx.addIssue({ code: "custom", message: `${c.id}: ${slot} runs ${shape}, which has no shape` });
      for (const slot of [...c.reads, c.outlet]) if (c.routes[slot] === undefined) ctx.addIssue({ code: "custom", message: `${c.id} reads ${slot}, who runs no route` });
    }
  });

export type LivePassFile = z.infer<typeof livePassSchema>;
