// zod schemas for data/coach and data/recommend (M3 recommendations). Validation happens here, at
// load; packages/sim receives validated data and never imports this file.

import { z } from "zod";
import { COORDINATOR_RATINGS, REASON_TEMPLATES, STYLE_STEPS } from "./recommend";
import type { ReasonsConfig, ReasonTemplate, RecommendCheck, RecommendConfig, StaffConfig } from "./recommend";
import { POSITIONS, type EngineData } from "./engine";

const text = z.string().min(1);
const TOLERANCE = 1e-9;

const axis = <S extends "offense" | "defense">(side: S) => z.strictObject({ side: z.literal(side), label: text, steps: z.array(text).length(STYLE_STEPS.length) });
const tilted = <S extends "offense" | "defense">(side: S) => axis(side).extend({ tiltPerStep: z.number().positive() });

export const staffConfigSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: text,
    enabled: z.boolean(),
    ratings: z.array(z.strictObject({ id: z.enum(COORDINATOR_RATINGS), label: text })),
    steps: z.array(z.number().int()),
    stepWeights: z.array(z.number().nonnegative()).length(STYLE_STEPS.length),
    axes: z.strictObject({ passLean: tilted("offense"), fourthDown: tilted("offense"), tempo: axis("offense"), blitzLean: tilted("defense") }),
  })
  .superRefine((c, ctx) => {
    const issue = (message: string): void => ctx.addIssue({ code: "custom", message });
    if (c.steps.join() !== STYLE_STEPS.join()) issue(`steps must be ${STYLE_STEPS.join(", ")}`);
    if (c.ratings.map((r) => r.id).join() !== COORDINATOR_RATINGS.join()) issue(`ratings must be ${COORDINATOR_RATINGS.join(", ")}, once each and in that order`);
    const w = c.stepWeights;
    if (Math.abs(w.reduce((a, b) => a + b, 0) - 1) > TOLERANCE) issue("stepWeights must sum to 1");
    if (w.some((x, i) => Math.abs(x - (w[w.length - 1 - i] as number)) > TOLERANCE)) issue("stepWeights must be symmetric");
  });

/** Validates data/coach/staff.json. */
export function parseStaffConfig(v: unknown): StaffConfig {
  return staffConfigSchema.parse(v) as unknown as StaffConfig;
}

const parity = z.strictObject({ seed: z.number().int().nonnegative(), draws: z.number().int().positive(), tolerance: z.number().positive() });

export const recommendCheckSchema = z.strictObject({
  schemaVersion: z.literal(1),
  designed: z.literal(true),
  note: text,
  valueParity: parity,
  kickParity: parity,
});

/** Validates data/recommend/check.json. */
export function parseRecommendCheck(v: unknown): RecommendCheck {
  return recommendCheckSchema.parse(v) as unknown as RecommendCheck;
}

/** The caller's time bins that timeScale is keyed by. */
const TIME_DIMENSION = "time5";
const DOWNS = [1, 2, 3, 4] as const;
const MAX_DISTANCE = 99;

const groupSchema = z.strictObject({ id: text, label: text, calls: z.array(text).min(1) });
const distance = z.number().int().min(1).max(MAX_DISTANCE);

const weights = z.strictObject({ situation: z.number().nonnegative(), value: z.number().nonnegative() });

export const recommendConfigSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: text,
    groups: z.strictObject({ offense: z.array(groupSchema), defense: z.array(groupSchema) }),
    classes: z.array(z.strictObject({ id: text, label: text, downs: z.array(z.number().int().min(1).max(DOWNS.length)).min(1), distance: z.tuple([distance, distance]) })),
    pseudoCount: z.strictObject({ at0: z.number().positive(), at99: z.number().positive() }),
    styleKnowledge: z.strictObject({ at0: z.number().min(0).max(1), at99: z.number().min(0).max(1) }),
    listSize: z.number().int().positive(),
    maxPerConcept: z.number().int().positive(),
    minShare: z.number().min(0).max(1),
    weights: z.strictObject({ play: weights, decision: weights }),
    timeScale: z.record(text, z.number().nonnegative()),
    error: z.strictObject({ at0: z.number().nonnegative(), at99: z.number().nonnegative() }),
    coachStyle: z.strictObject({ bonusPerStep: z.number().nonnegative(), window: z.number().nonnegative() }),
    confidence: z.strictObject({ likes: z.number().positive(), strong: z.number().positive() }),
    closeCall: z.number().nonnegative(),
    strength: z.strictObject({ clear: z.number().positive(), strong: z.number().positive() }),
    lateChartLead: z.number().positive(),
    clock: z.strictObject({ kneelShare: z.number().positive().max(1), timeoutShare: z.number().positive().max(1), spikeShare: z.number().positive().max(1), tempoWindowPerStep: z.number().min(0) }),
  })
  .superRefine((c, ctx) => {
    const issue = (message: string): void => ctx.addIssue({ code: "custom", message });
    if (c.pseudoCount.at99 > c.pseudoCount.at0) issue("pseudoCount must not rise with Scouting");
    if (c.styleKnowledge.at99 < c.styleKnowledge.at0) issue("styleKnowledge must not fall with Scouting");
    if (c.error.at99 > c.error.at0) issue("error must not rise with the rating");
    if (c.confidence.strong < c.confidence.likes) issue("confidence.strong must not be below confidence.likes");
    if (c.closeCall > c.confidence.likes) issue("a close call must be confidence 1, so closeCall must not be above confidence.likes");
    if (c.clock.tempoWindowPerStep * Math.max(...STYLE_STEPS) >= 1) issue("a full tempo style must leave some of the window");
    if (c.strength.strong < c.strength.clear) issue("strength.strong must not be below strength.clear");
    // Every option in the window can move by the largest bonus. Past this, one outside it could end up first.
    const most = c.coachStyle.bonusPerStep * Math.max(...STYLE_STEPS);
    if (most > c.coachStyle.window) issue("a full style must not be worth more than coachStyle.window");
    for (const list of [c.groups.offense, c.groups.defense, c.classes]) {
      if (new Set(list.map((x) => x.id)).size !== list.length) issue("ids must be unique");
    }
    for (const down of DOWNS) {
      for (let d = 1; d <= MAX_DISTANCE; d++) {
        const n = c.classes.reduce((a, k) => a + k.downs.filter((x) => x === down && d >= k.distance[0] && d <= k.distance[1]).length, 0);
        if (n !== 1) return issue(`down ${down} and ${d} is in ${n} situation classes, not 1`);
      }
    }
  });

/** Validates data/recommend/config.json, that its groups hold each of the engine's runs, passes and presets exactly once, and that timeScale has the caller's time bins. */
export function parseRecommendConfig(v: unknown, engine: Pick<EngineData, "scrimmage" | "personnel" | "caller">): RecommendConfig {
  const c = recommendConfigSchema.parse(v) as unknown as RecommendConfig;
  const calls = {
    offense: Object.values(engine.scrimmage.families).flatMap((f) => f.leaves),
    defense: Object.keys(engine.personnel.presetPackage),
  };
  for (const side of ["offense", "defense"] as const) {
    const grouped = c.groups[side].flatMap((g) => g.calls);
    for (const id of new Set([...calls[side], ...grouped])) {
      if (!calls[side].includes(id)) throw new RangeError(`groups.${side} names ${id}, which is not a call`);
      const n = grouped.filter((x) => x === id).length;
      if (n !== 1) throw new RangeError(`groups.${side} has ${id} ${n} times, not once`);
    }
  }
  const time = engine.caller.config.dimensions[TIME_DIMENSION];
  const bins = time?.type === "rules" ? [...new Set(time.buckets.map((b) => b.label))] : [];
  if (bins.length === 0 || [...bins].sort().join() !== Object.keys(c.timeScale).sort().join()) throw new RangeError(`timeScale must have exactly the caller's ${TIME_DIMENSION} bins: ${bins.join(", ")}`);
  return c;
}

const steps = z.array(text).length(STYLE_STEPS.length);
const PLACEHOLDER = /\{([^{}]*)\}/g;

export const reasonsSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: text,
    templates: z.strictObject(Object.fromEntries(Object.keys(REASON_TEMPLATES).map((id) => [id, text])) as Record<ReasonTemplate, typeof text>),
    words: z.strictObject({
      possessive: z.strictObject({ mine: text, theirs: text }),
      side: z.strictObject({ mine: text, theirs: text }),
      positions: z.strictObject(Object.fromEntries(POSITIONS.map((p) => [p, text]))),
      ratings: z.record(text, text),
      styles: z.strictObject({ passLean: steps, fourthDown: steps, tempo: steps, blitzLean: steps }),
      decisions: z.strictObject({ go: text, punt: text, fieldGoal: text, extraPoint: text, goForTwo: text }),
    }),
  })
  .superRefine((c, ctx) => {
    for (const [id, words] of Object.entries(c.templates)) {
      const allowed: readonly string[] = REASON_TEMPLATES[id as ReasonTemplate];
      for (const [, name] of (words as string).matchAll(PLACEHOLDER)) {
        if (!allowed.includes(name as string)) ctx.addIssue({ code: "custom", message: `${id} uses {${name}}, which it is never given` });
      }
    }
  });

/** Validates data/recommend/reasons.json, and that it has a word for every rating the engine's effects read. */
export function parseReasons(v: unknown, engine: Pick<EngineData, "ratings">): ReasonsConfig {
  const c = reasonsSchema.parse(v) as unknown as ReasonsConfig;
  for (const e of engine.ratings.effects) for (const i of e.inputs) if (c.words.ratings[i.rating] === undefined) throw new RangeError(`words.ratings has no word for ${i.rating}`);
  return c;
}
