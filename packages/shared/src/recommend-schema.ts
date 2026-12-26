// zod schemas for data/coach and data/recommend (M3 recommendations). Validation happens here, at
// load; packages/sim receives validated data and never imports this file.

import { z } from "zod";
import { COORDINATOR_RATINGS, STYLE_STEPS } from "./recommend";
import type { RecommendCheck, StaffConfig } from "./recommend";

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

export const recommendCheckSchema = z.strictObject({
  schemaVersion: z.literal(1),
  designed: z.literal(true),
  note: text,
  valueParity: z.strictObject({ seed: z.number().int().nonnegative(), draws: z.number().int().positive(), tolerance: z.number().positive() }),
});

/** Validates data/recommend/check.json. */
export function parseRecommendCheck(v: unknown): RecommendCheck {
  return recommendCheckSchema.parse(v) as unknown as RecommendCheck;
}
