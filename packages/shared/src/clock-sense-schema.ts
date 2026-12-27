// zod schema for data/game/clock-sense.json (docs/specs/m2-ai-coach-clock.md). Its own file: the
// calibration pins game-schema.ts. Each rule must carry exactly its own conditions, so a file that
// drops one (and would widen the rule) is rejected.

import { z } from "zod";

const range = (lo: number, hi: number) => {
  const n = z.number().int().min(lo).max(hi);
  const ordered = (r: { min?: number | undefined; max?: number | undefined }): boolean => r.min === undefined || r.max === undefined || r.min <= r.max;
  return {
    /** Both ends given. */
    closed: z.strictObject({ min: n, max: n }).refine(ordered, { message: "min is above max" }),
    from: z.strictObject({ min: n }),
    to: z.strictObject({ max: n }),
  };
};

const quarter = range(1, 5);
const score = range(-99, 99);
const seconds = range(0, 3600);
const yards = range(1, 99);
const downs = range(1, 4);
const timeouts = range(1, 3);

const rule = <S extends z.ZodType>(state: S) => z.strictObject({ note: z.string().min(1), state });

export const clockSenseSchema = z.strictObject({
  schemaVersion: z.literal(1),
  designed: z.literal(true),
  note: z.string().min(1),
  rules: z.strictObject({
    R1: rule(z.strictObject({ quarter: quarter.closed, scoreDiff: score.closed, secondsLeftInGame: seconds.to, yardLine100: yards.to })),
    R2: rule(z.strictObject({ quarter: quarter.from, scoreDiff: score.closed, offenseTimeouts: timeouts.from, yardLine100: yards.to })),
    R3: rule(z.strictObject({ quarter: quarter.closed, previousSnapKneel: z.literal(true) })),
    R4: rule(z.strictObject({ quarter: quarter.closed, yardLine100: yards.to })).extend({ kick: z.strictObject({ secondsLeftInHalf: seconds.to, yardLine100: yards.from }) }),
    R5: rule(z.strictObject({ quarter: quarter.from, scoreDiff: score.closed, down: downs.closed, secondsLeftInGame: seconds.from })),
  }),
});

/** The file as validated; the sim's ClockSense (packages/sim/src/loop/clock-sense.ts) reads it. */
export type ClockSenseFile = z.infer<typeof clockSenseSchema>;

/** Validates data/game/clock-sense.json; throws a zod error naming the first problem. */
export function parseClockSense(v: unknown): ClockSenseFile {
  return clockSenseSchema.parse(v);
}
