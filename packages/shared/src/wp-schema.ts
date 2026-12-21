// zod schema for data/game/wp.json (M3 win probability). The worker validates the file at load; a
// missing or invalid file means no series, never a failed game (docs/specs/m3-win-probability.md WP18).

import { z } from "zod";
import type { StoredWinProbability, WinProbabilityReply, WpFeature, WpModel } from "./franchise";

/** The features the evaluator knows, in no particular order (wp.json lists the ones a fit uses). */
export const WP_FEATURES = [
  "possession",
  "margin",
  "marginLate",
  "marginSharp",
  "possessionLate",
  "yardsFree",
  "yardsLateLead",
  "yardsLateNoLead",
  "down3Free",
  "down4Free",
  "distanceFree",
  "runOut",
  "home",
  "overtime",
] as const satisfies readonly WpFeature[];

const num = z.number().finite();
const state = z.strictObject({ margin: num, secs: num, ot: num, ydl: num, down: num, dist: num, pto: num, dto: num, home: num });

export const wpModelSchema = z
  .looseObject({
    generated: z.literal(true),
    form: z.literal("logistic"),
    seasons: z.array(z.number().int()).min(1),
    features: z.array(z.enum(WP_FEATURES)).min(1),
    coefficients: z.array(num).min(1),
    constants: z.strictObject({
      seconds: num.positive(),
      timeK: num.positive(),
      marginScale: num.positive(),
      yardScale: num.positive(),
      distanceCap: num.positive(),
      distanceScale: num.positive(),
      playClock: num.positive(),
      kneelSeconds: num.nonnegative(),
      kneelRamp: num.positive(),
      timeKSharp: num.positive(),
    }),
    clamp: z.tuple([z.number().int().min(1), z.number().int().max(999)]),
    openingSpot: num.min(1).max(99),
    rows: z.number().int().positive(),
    configHash: z.string().regex(/^[0-9a-f]{64}$/),
    wpConfigHash: z.string().regex(/^[0-9a-f]{64}$/),
    golden: z.array(z.strictObject({ state, logit: num })),
  })
  .refine((m) => m.features.length === m.coefficients.length, { message: "one coefficient per feature" })
  .refine((m) => new Set(m.features).size === m.features.length, { message: "a feature is listed twice" })
  .refine((m) => m.clamp[0] < m.clamp[1], { message: "clamp low must be below clamp high" });

/** Validates data/game/wp.json; throws a zod error naming the first problem. */
export function parseWpModel(v: unknown): WpModel {
  return wpModelSchema.parse(v) as unknown as WpModel;
}

const whole = z.number().int().nonnegative();
const team = z.enum(["home", "away"]);

/** One point of a series (the shared data contract). */
export const wpPointSchema = z.strictObject({
  index: whole,
  kind: z.enum(["start", "play"]),
  elapsed: num.nonnegative(),
  period: z.number().int().positive(),
  clock: num.nonnegative(),
  wp: z.number().int().min(0).max(1000),
  possession: team.nullable(),
  down: z.number().int().min(0).max(4),
  distance: whole,
  spot: num.min(0).max(100),
  goalToGo: z.boolean(),
  score: z.strictObject({ home: whole, away: whole }),
  text: z.string(),
});

/** A series' points: the kickoff and at least one play, each one's index its place. */
const wpPoints = z
  .array(wpPointSchema)
  .min(2)
  .refine((ps) => ps.every((p, i) => p.index === i), { message: "a point's index is not its place" });

const finite = z.array(num);

/** A franchise game's stored series (SeasonResult.wp): version 2 packed, version 1 points, or why none was kept. */
export const storedWinProbabilitySchema = z.union([
  z.strictObject({
    version: z.literal(2),
    neutralSite: z.boolean(),
    frame: z.array(num.nonnegative()).min(2),
    wp: z.array(z.number().int().min(0).max(1000)).min(2),
    clock: finite,
    period: z.array(whole),
    possession: z.string().regex(/^[ha]*$/),
    down: z.string().regex(/^[1-4]*$/),
    distance: z.array(whole),
    spot: finite,
    goalToGo: z.array(whole),
    score: z.array(whole),
    text: z.array(z.string()),
  }),
  z.strictObject({ version: z.literal(1), neutralSite: z.boolean(), points: wpPoints }),
  z.strictObject({ version: z.literal(2), unavailable: z.enum(["noModel", "noSeries"]) }),
]) as unknown as z.ZodType<StoredWinProbability>;

/** The worker's reply to a win probability read, checked in full before it leaves the worker. */
export const winProbabilityReplySchema = z.union([
  z.strictObject({
    version: z.literal(1),
    seed: z.number().int(),
    teams: z.strictObject({ home: z.string(), away: z.string() }),
    neutralSite: z.boolean(),
    result: z.enum(["home", "away", "tie"]),
    points: wpPoints,
  }),
  z.strictObject({ unavailable: z.enum(["notStored", "unknownGame", "notPlayed", "noModel", "noSeries", "noFranchise"]) }),
]) as unknown as z.ZodType<WinProbabilityReply>;
