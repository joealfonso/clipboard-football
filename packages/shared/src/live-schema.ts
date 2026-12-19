// zod schemas for the live play spike's data files (data/live/*.json, version 0, spike only;
// docs/specs/spike-live-play-sim.md, resolved question 1). Validation happens here, at load;
// packages/sim/src/live receives validated data and never imports this file. Not exported from
// ./index, so nothing in the game's build reaches it: the spike's dev page and its tests import it
// by path.

import { z } from "zod";
import { BASE_RATINGS, POSITION_SKILLS, type Personnel } from "./engine";

const num = z.number().refine(Number.isFinite, "must be finite");
const pos = z.number().positive().refine(Number.isFinite, "must be finite");
const nonNeg = z.number().nonnegative().refine(Number.isFinite, "must be finite");
const share = z.number().min(0).max(1);
const label = z.enum(["fitted", "designed", "mixed"]);
const point = z.strictObject({ x: num, y: num });
const formation = z.enum(["shotgun", "underCenter", "pistol", "heavy"]);
const eventType = z.enum(["handoff", "holeOpened", "blockBeaten", "cut", "bounce", "missedTackle", "brokenTackle", "stuffed", "bigHit", "fumble", "tackle", "touchdown", "safety", "outOfBounds", "tickCap"]);
const count = z.number().int().nonnegative();
/** A unit rotation as cosine and sine, both in (0, 1). */
const rotation = z.strictObject({ cos: z.number().gt(0).lt(1), sin: z.number().gt(0).lt(1) });
/** Position to { base, rating or skill: weight }. */
const mix = z.record(z.string(), z.record(z.string(), num));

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
    turnPerTick: rotation,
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
  defense: z.strictObject({ leadSeconds: nonNeg, leadPerYard: nonNeg, leadMaxSeconds: nonNeg, lbStepEffort: share, dbBackpedalEffort: share, dlGapYards: num, deepInsetYards: nonNeg, shedReachYards: nonNeg }),
  box: z.strictObject({ halfWidthYards: pos, depthYards: pos }),
  lanes: z.strictObject({
    aMaxX: pos,
    bMaxX: pos,
    aim: z.strictObject({ aLeft: num, aRight: num, bLeft: num, bRight: num, bounceLeft: num, bounceRight: num }),
  }),
  read: z.strictObject({
    pointYards: num,
    engagedFactor: pos,
    openCapYards: pos,
    designBonusYards: num,
    lateralCost: nonNeg,
    stickYards: num,
    stickSeconds: nonNeg,
    commitYards: nonNeg,
    engagedAvoidShare: share,
  }),
  cut: z.strictObject({
    triggerYards: pos,
    laneHalfWidthYards: pos,
    lateral: nonNeg,
    forward: pos,
    cooldownTicks: count,
    minSpeed: nonNeg,
    maxTurn: rotation,
    keepShare: table(share),
  }),
  ratingScale: z.strictObject({ center: num, spread: pos }),
  mixes: z.strictObject({ blockPower: mix, shedPower: mix, tacklePower: mix, breakPower: mix, elusion: mix, ballSecurity: mix }),
  block: z.strictObject({
    engageYards: pos,
    maxBlockers: z.number().int().min(1),
    driftBase: num,
    driftPerEdge: nonNeg,
    doubleTeam: num,
    shedAction: nonNeg,
    noise: nonNeg,
    driveAt: pos,
    shedAt: pos,
    leverCap: pos,
    leverSpeed: nonNeg,
    moveShare: share,
    beatenStunTicks: count,
  }),
  tackle: z.strictObject({
    radiusYards: pos,
    wrapChance: table(share),
    closingWeight: nonNeg,
    missShare: table(share),
    engagedShare: share,
    wrapBase: num,
    wrapPerPower: num,
    wrapThreshold: pos,
    dragShare: share,
    gripYards: pos,
    missStunTicks: count,
    brokenStunTicks: count,
    stunSpeedShare: share,
    brokenSpeedShare: share,
    stuffedMaxYards: num,
    bigHit: z.strictObject({ closingSpeed: nonNeg, openFieldYards: nonNeg, wrap: nonNeg }),
  }),
  fumble: z.strictObject({ base: share, bySecurity: table(nonNeg), byHit: table(nonNeg), lostShare: share }),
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
  // Rating mixes: every position that can be in each contest has a mix, and every name in a mix is a base rating or that position's skill.
  const offense = new Set<string>();
  const defense = new Set<string>();
  for (const f of insideRun.formations) for (const s of Object.keys(alignments.formations[f])) offense.add(s.replace(/\d+$/, ""));
  for (const front of Object.values(fronts.presets)) for (const s of Object.keys(front.spots)) defense.add(s.replace(/\d+$/, ""));
  const mixNeeds: readonly (readonly [keyof typeof insideRun.mixes, Iterable<string>])[] = [
    ["blockPower", offense],
    ["shedPower", defense],
    ["tacklePower", defense],
    ["breakPower", ["QB", "RB"]],
    ["elusion", ["QB", "RB"]],
    ["ballSecurity", ["QB", "RB"]],
  ];
  for (const [name, need] of mixNeeds) for (const p of need) if (insideRun.mixes[name][p] === undefined) bad.push(`inside-run.json mixes.${name} has no ${p}`);
  for (const [name, m] of Object.entries(insideRun.mixes)) {
    for (const [p, weights] of Object.entries(m)) {
      const allowed = new Set<string>(["base", ...BASE_RATINGS, ...((POSITION_SKILLS as Readonly<Record<string, readonly string[]>>)[p] ?? [])]);
      for (const r of Object.keys(weights)) if (!allowed.has(r)) bad.push(`inside-run.json mixes.${name}.${p} names ${r}, which a ${p} does not have`);
    }
  }
  if (!(insideRun.lanes.aMaxX < insideRun.lanes.bMaxX)) bad.push("inside-run.json lanes.aMaxX must be under lanes.bMaxX");
  const turn = insideRun.cut.maxTurn;
  if (Math.abs(turn.cos * turn.cos + turn.sin * turn.sin - 1) > 1e-12) bad.push(`inside-run.json cut.maxTurn is not a unit rotation (cos^2 + sin^2 = ${turn.cos * turn.cos + turn.sin * turn.sin})`);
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
