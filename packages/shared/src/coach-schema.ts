// zod schema for data/coach/staff.json. Validation happens here, at load; packages/sim receives an
// already-validated StaffData and never imports this file.

import { z } from "zod";
import { DEFENSE_AXES, OFFENSE_AXES, STYLE_STEPS, TILT_AXES, type StaffConfig, type StaffData } from "./coach";
import type { Names, RatingsConfig } from "./engine";

const SUM_TOLERANCE = 1e-9;
const text = z.string().min(1);

/** An object with exactly these keys. */
function each<K extends string, S extends z.ZodType>(keys: readonly K[], value: S) {
  return z.strictObject(Object.fromEntries(keys.map((k) => [k, value])) as Record<K, S>);
}
function eachStep<S extends z.ZodType>(value: S) {
  return each(STYLE_STEPS.map((s) => `${s}` as const), value);
}

const axis = z.strictObject({ label: text, steps: eachStep(text) });
const stepWeights = eachStep(z.number().min(0).max(1)).superRefine((w, ctx) => {
  const sum = STYLE_STEPS.reduce<number>((a, s) => a + w[s], 0);
  if (Math.abs(sum - 1) > SUM_TOLERANCE) ctx.addIssue({ code: "custom", message: `stepWeights sum to ${sum}, not 1` });
  if (w[-1] !== w[1] || w[-2] !== w[2]) ctx.addIssue({ code: "custom", message: "stepWeights must be symmetric around 0" });
});

export const staffConfigSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: text,
    enabled: z.boolean(),
    ratings: z.strictObject({ playCalling: text, scouting: text, gameManagement: text }),
    offense: each(OFFENSE_AXES, axis),
    defense: each(DEFENSE_AXES, axis),
    stepWeights,
    tiltPerStep: each(TILT_AXES, z.number().positive()),
    centering: each(TILT_AXES, z.number()),
    blitzPresets: z.array(text).min(1).refine((a) => new Set(a).size === a.length, { message: "blitzPresets must not repeat a preset" }),
  })
  .superRefine((c, ctx) => {
    // A larger offset would put step -1 above step 0, or +1 below it.
    for (const a of TILT_AXES) {
      if (Math.abs(c.centering[a]) >= c.tiltPerStep[a]) ctx.addIssue({ code: "custom", path: ["centering", a], message: `centering.${a} must be smaller than one step (${c.tiltPerStep[a]})` });
    }
  });

/** Validates the staff file and joins it with the rating curve and names the engine data already holds. */
export function parseStaffData(file: unknown, engine: { readonly ratings: Pick<RatingsConfig, "curve">; readonly names: Names }): StaffData {
  const staff: StaffConfig = staffConfigSchema.parse(file);
  return { staff, curve: engine.ratings.curve, names: engine.names };
}
