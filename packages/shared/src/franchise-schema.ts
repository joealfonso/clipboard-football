// zod schemas for the Franchise mode data files (data/franchise, and the overall weights in
// data/ui/templates.json). Validation happens here, at load; packages/sim receives
// already-validated data and never imports this file.

import { z } from "zod";
import { parseClockSense } from "./clock-sense-schema";
import { BASE_RATINGS, jerseyNumberAllowed, POSITION_SKILLS, POSITIONS } from "./engine";
import type { ParticipantsConfig, Personnel, Position, Slots, StandoutKindId } from "./engine";
import { FRANCHISE_PHASES, FRANCHISE_SCHEMA_VERSION, INJURY_POSITIONS, poolCount, ROSTER_UNITS, ROTATING_POSITIONS, SEASON_LINE_COLUMNS, SEASON_LINE_GROUPS } from "./franchise";
import type { DraftAiConfig, FranchiseData, FranchiseLeagueConfig, FranchiseState, InjuryPosition, InjuryRatesConfig, OfficeConfig, OverallWeights, PlayoffsConfig, PoolConfig, RosterConfig, RosterPlayConfig, RotatingPosition, SnapSharesConfig, StoredTeamBox, TradeAiConfig, TrainingConfig } from "./franchise";
import type { ScheduleConfig } from "./franchise";
import type { GameData } from "./game";
import { decisionAnswerSchema } from "./m2-schema";

const position = z.enum(POSITIONS);
const posInt = z.number().int().positive();
const byPosition = <T extends z.ZodType>(value: T) => z.strictObject(Object.fromEntries(POSITIONS.map((p) => [p, value])) as Record<Position, T>);

function unique(xs: readonly string[], what: string, ctx: z.RefinementCtx): void {
  const seen = new Set<string>();
  for (const x of xs) {
    const k = x.trim().toLowerCase();
    if (seen.has(k)) ctx.addIssue({ code: "custom", message: `${what} ${x} is listed twice` });
    seen.add(k);
  }
}

export const franchiseLeagueSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: z.string().optional(),
    conferences: z.array(z.strictObject({ id: z.string().min(1), name: z.string().min(1) })).min(1),
    divisions: z.array(z.string().min(1)).min(1),
    teamsPerDivision: posInt,
    titleGame: z.string().min(1),
    placement: z.literal("seededShuffle"),
  })
  .superRefine((l, ctx) => {
    unique(l.conferences.map((c) => c.id), "conference id", ctx);
    unique(l.conferences.map((c) => c.name), "conference", ctx);
    unique(l.divisions, "division", ctx);
    if (l.conferences.length * l.divisions.length * l.teamsPerDivision < 2) ctx.addIssue({ code: "custom", message: "a league needs at least two teams" });
  });

export const rosterSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: z.string().optional(),
    rosterSize: posInt,
    /** The citation for the roster size (docs/RULES.md). */
    rosterSizeSource: z.string().min(1),
    positions: byPosition(z.strictObject({ target: z.number().int().nonnegative(), max: z.number().int().nonnegative() })),
    units: z.strictObject(Object.fromEntries(ROSTER_UNITS.map((u) => [u, z.array(position).min(1)])) as Record<(typeof ROSTER_UNITS)[number], z.ZodArray<typeof position>>),
  })
  .superRefine((r, ctx) => {
    const sum = POSITIONS.reduce((s, p) => s + r.positions[p].target, 0);
    if (sum !== r.rosterSize) ctx.addIssue({ code: "custom", message: `position targets sum to ${sum}, rosterSize is ${r.rosterSize}` });
    for (const p of POSITIONS) {
      if (r.positions[p].target > r.positions[p].max) ctx.addIssue({ code: "custom", message: `${p}: target ${r.positions[p].target} is above max ${r.positions[p].max}` });
    }
    const inUnit = ROSTER_UNITS.flatMap((u) => r.units[u]);
    for (const p of POSITIONS) {
      const n = inUnit.filter((x) => x === p).length;
      if (n !== 1) ctx.addIssue({ code: "custom", message: `${p} must be in exactly one unit, it is in ${n}` });
    }
  });

const STANDOUT_KINDS: Readonly<Record<StandoutKindId, true>> = { breakawayRun: true, bigCatch: true, deepBall: true, sack: true, pick: true, longKick: true };

const curvePointSchema = z.strictObject({ p: z.number().min(0).max(1), rating: z.number().min(0).max(99) });
const poolCurveSchema = z
  .array(curvePointSchema)
  .min(2)
  .superRefine((pts, ctx) => {
    if (pts[0]?.p !== 0 || pts[pts.length - 1]?.p !== 1) ctx.addIssue({ code: "custom", message: "curve must run from p 0 to p 1" });
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1] as { p: number; rating: number };
      const b = pts[i] as { p: number; rating: number };
      if (b.p <= a.p) ctx.addIssue({ code: "custom", message: `curve p must rise at point ${i + 1}` });
      if (b.rating < a.rating) ctx.addIssue({ code: "custom", message: `curve rating must not fall at point ${i + 1}` });
    }
  });

const proLeagueSchema = z.strictObject({
  leagueCenter: z.number().min(30).max(95),
  curve: poolCurveSchema,
  secondaryCurve: poolCurveSchema,
  talentCorrelation: z.number().min(0).max(0.99),
  secondaryCorrelation: z.number().min(0).max(0.99),
  targetRatingSd: z.number().positive().max(30).optional(),
});

export const poolSchema = z.strictObject({
  schemaVersion: z.literal(1),
  designed: z.literal(true),
  note: z.string().optional(),
  surplus: z.number().min(0).max(4),
  // parseFranchiseData holds the rating names to the position's overall weights.
  adjust: byPosition(z.record(z.string(), z.strictObject({ scale: z.number().positive(), offset: z.number().min(-99).max(99) }))),
  floor: z.number().int().min(0).max(99),
  proLeague: proLeagueSchema.optional(),
  standoutCentering: z.strictObject(Object.fromEntries(Object.keys(STANDOUT_KINDS).map((k) => [k, z.number().positive()])) as Record<StandoutKindId, z.ZodNumber>),
  names: z.strictObject({ unique: z.literal(true), maxRedraws: z.number().int().nonnegative() }),
  tuning: z.strictObject({
    date: z.string().min(1),
    command: z.string().min(1),
    firstSeed: posInt,
    leagues: posInt,
    passes: z.number().int().nonnegative(),
    worstMean: z.number().min(0),
    worstSd: z.number().min(0),
    draftAiSha256: z.string().min(1),
    rosterSha256: z.string().min(1),
    note: z.string().optional(),
  }),
});

/** The largest evaluation error SD a file may ask for, in points of overall (the spec's cap). */
export const EVALUATION_ERROR_CAP = 8;
const errorSd = z.number().min(0).max(EVALUATION_ERROR_CAP);

export const draftAiSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: z.string().optional(),
    positionValue: byPosition(z.number().positive()),
    // Points (overall, value), overall rising from 0 to 99 and value never falling; see DraftAiConfig.valueCurve.
    valueCurve: z.partialRecord(position, z.array(z.tuple([z.number().int().min(0).max(99), z.number().min(0)])).min(2)).optional(),
    // parseFranchiseData holds each list's length to the position's target.
    slotNeed: byPosition(z.array(z.number().min(0))),
    evaluation: z.strictObject({ errorSdMin: errorSd, errorSdMax: errorSd }),
    // A style's evaluation and slotNeed, when given, replace the global ones for its teams (slotNeed position by position).
    styles: z.record(
      z.string().min(1),
      z.strictObject({
        weight: z.number().positive(),
        value: z.partialRecord(position, z.number().positive()).optional(),
        need: z.number().min(0).optional(),
        evaluation: z.strictObject({ errorSdMin: errorSd, errorSdMax: errorSd }).optional(),
        slotNeed: z.partialRecord(position, z.array(z.number().min(0))).optional(),
      }),
    ),
    autoPick: z.strictObject({ style: z.string(), errorSd }),
  })
  .superRefine((ai, ctx) => {
    for (const [p, points] of Object.entries(ai.valueCurve ?? {})) {
      const first = points[0] as readonly [number, number];
      const last = points[points.length - 1] as readonly [number, number];
      if (first[0] !== 0 || last[0] !== 99) ctx.addIssue({ code: "custom", message: `valueCurve.${p} must run from overall 0 to 99` });
      for (let i = 1; i < points.length; i++) {
        const [o, v] = points[i] as readonly [number, number];
        const [po, pv] = points[i - 1] as readonly [number, number];
        if (o <= po) ctx.addIssue({ code: "custom", message: `valueCurve.${p}: overall does not rise at point ${i + 1}` });
        if (v < pv) ctx.addIssue({ code: "custom", message: `valueCurve.${p}: value falls at point ${i + 1}` });
      }
    }
    const lists: [string, Partial<Record<string, readonly number[]>>][] = [["slotNeed", ai.slotNeed], ...Object.entries(ai.styles).map(([name, st]): [string, Partial<Record<string, readonly number[]>>] => [`styles.${name}.slotNeed`, st.slotNeed ?? {}])];
    for (const [where, need] of lists) {
      for (const [p, list] of Object.entries(need)) {
        for (let i = 1; i < (list ?? []).length; i++) {
          if (((list as readonly number[])[i] as number) > ((list as readonly number[])[i - 1] as number)) ctx.addIssue({ code: "custom", message: `${where}.${p} rises at slot ${i + 1}` });
        }
      }
    }
    if (ai.evaluation.errorSdMin > ai.evaluation.errorSdMax) ctx.addIssue({ code: "custom", message: "evaluation: errorSdMin is above errorSdMax" });
    for (const [name, st] of Object.entries(ai.styles)) {
      if (st.evaluation !== undefined && st.evaluation.errorSdMin > st.evaluation.errorSdMax) ctx.addIssue({ code: "custom", message: `styles.${name}.evaluation: errorSdMin is above errorSdMax` });
    }
    if (!Object.hasOwn(ai.styles, ai.autoPick.style)) ctx.addIssue({ code: "custom", message: `autoPick.style ${ai.autoPick.style} is not a style` });
  });

const divisionIndex = z.number().int().min(0).max(3);
/** A permutation of the four divisions of a conference. */
const rotationRow = z.tuple([divisionIndex, divisionIndex, divisionIndex, divisionIndex]).refine((row) => new Set(row).size === row.length, { message: "a rotation row must name each division once" });

export const scheduleSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: z.string().optional(),
    weeks: posInt,
    gamesPerTeam: posInt,
    byes: z.strictObject({ firstWeek: posInt, lastWeek: posInt, maxPerWeek: z.number().int().nonnegative() }),
    // The cycle lengths are the NFL's (docs/RULES.md, Schedule): three years in the conference, four outside it.
    rotations: z.strictObject({ conference: z.array(rotationRow).length(3), otherConference: z.array(rotationRow).length(4), extra: z.array(rotationRow).length(4) }),
    extraGameHost: z.array(z.number().int().min(0).max(1)).min(1),
    solver: z.strictObject({ maxAttempts: posInt }),
  })
  .superRefine((s, ctx) => {
    if (s.weeks !== s.gamesPerTeam + 1) ctx.addIssue({ code: "custom", message: `weeks ${s.weeks} must be gamesPerTeam ${s.gamesPerTeam} plus one bye` });
    if (s.byes.firstWeek > s.byes.lastWeek || s.byes.lastWeek > s.weeks) ctx.addIssue({ code: "custom", message: `byes: weeks ${s.byes.firstWeek} to ${s.byes.lastWeek} must run forward inside the ${s.weeks} weeks` });
    if (s.byes.maxPerWeek % 2 !== 0) ctx.addIssue({ code: "custom", message: `byes.maxPerWeek ${s.byes.maxPerWeek} must be even: teams rest in pairs` });
    s.rotations.conference.forEach((row, i) => {
      row.forEach((e, d) => {
        if (e === d || row[e] !== d) ctx.addIssue({ code: "custom", message: `rotations.conference[${i}] must pair the divisions: ${d} plays ${e}, ${e} plays ${row[e]}` });
      });
    });
    for (let d = 0; d < 4; d++) {
      if (new Set(s.rotations.conference.map((row) => row[d])).size !== 3) ctx.addIssue({ code: "custom", message: `rotations.conference: division ${d} must meet each other division once in the cycle` });
      if (new Set(s.rotations.otherConference.map((row) => row[d])).size !== 4) ctx.addIssue({ code: "custom", message: `rotations.otherConference: division ${d} must meet each other-conference division once in the cycle` });
    }
    s.rotations.extra.forEach((row, i) => {
      row.forEach((e, d) => {
        if (e === s.rotations.otherConference[i]?.[d]) ctx.addIssue({ code: "custom", message: `rotations.extra[${i}]: division ${d} already plays division ${e} in the otherConference rotation` });
      });
    });
  });

const tiebreakStep = z.discriminatedUnion("rule", [
  z.strictObject({ name: z.string().min(1), rule: z.literal("headToHead"), sweep: z.boolean() }),
  z.strictObject({ name: z.string().min(1), rule: z.literal("record"), games: z.enum(["division", "conference"]) }),
  z.strictObject({ name: z.string().min(1), rule: z.literal("commonGames"), minGames: z.number().int().nonnegative() }),
  z.strictObject({ name: z.string().min(1), rule: z.literal("strengthOfVictory") }),
  z.strictObject({ name: z.string().min(1), rule: z.literal("strengthOfSchedule") }),
  z.strictObject({ name: z.string().min(1), rule: z.literal("combinedRank"), among: z.enum(["conference", "league"]) }),
  z.strictObject({ name: z.string().min(1), rule: z.literal("netPoints"), games: z.enum(["common", "conference", "all"]) }),
  z.strictObject({ name: z.string().min(1), rule: z.literal("netTouchdowns") }),
  z.strictObject({ name: z.string().min(1), rule: z.literal("coinToss") }),
]);

/** A step list: unique names, and exactly one coin toss, last, so every list ends with one club. */
const tiebreakList = z
  .array(tiebreakStep)
  .min(1)
  .superRefine((steps, ctx) => {
    unique(steps.map((s) => s.name), "tiebreak step", ctx);
    const tosses = steps.filter((s) => s.rule === "coinToss").length;
    if (tosses !== 1 || steps[steps.length - 1]?.rule !== "coinToss") ctx.addIssue({ code: "custom", message: "a tiebreak list ends with its one coinToss step" });
  });

const tiebreakLists = z.strictObject({ twoClubs: tiebreakList, threeOrMore: tiebreakList });

const playoffRound = z.discriminatedUnion("pairing", [
  z.strictObject({ name: z.string().min(1), pairing: z.literal("fixed"), pairs: z.array(z.tuple([posInt, posInt])).min(1), host: z.literal("higherSeed") }),
  z.strictObject({ name: z.string().min(1), pairing: z.literal("reseed"), host: z.literal("higherSeed") }),
]);

export const playoffsSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    cited: z.literal(true),
    note: z.string().optional(),
    // Not held to the league's size: test leagues are small, and standings seed at most the clubs a conference has.
    seedsPerConference: posInt,
    tiebreakers: z.strictObject({ division: tiebreakLists, wildCard: tiebreakLists }),
    rounds: z.array(playoffRound).min(1),
    title: z.strictObject({ listedHome: z.array(z.number().int().min(0).max(1)).min(1), neutralSite: z.boolean() }),
  })
  .superRefine((p, ctx) => {
    unique(p.rounds.map((r) => r.name), "playoff round", ctx);
    // The field shrinks round by round to one champion per conference. A fixed round names seeds,
    // so only the first round can be fixed: later rounds' survivors depend on who won.
    let left = p.seedsPerConference;
    p.rounds.forEach((r, i) => {
      if (r.pairing === "fixed") {
        if (i > 0) ctx.addIssue({ code: "custom", message: `playoff round ${r.name}: only the first round can have fixed pairs` });
        const seeds = r.pairs.flat();
        if (new Set(seeds).size !== seeds.length) ctx.addIssue({ code: "custom", message: `playoff round ${r.name}: a seed is in two pairs` });
        if (seeds.some((x) => x > p.seedsPerConference)) ctx.addIssue({ code: "custom", message: `playoff round ${r.name}: a seed above ${p.seedsPerConference}` });
        left -= r.pairs.length;
      } else {
        if (left % 2 !== 0 || left < 2) ctx.addIssue({ code: "custom", message: `playoff round ${r.name}: ${left} teams left cannot be paired` });
        left = Math.floor(left / 2);
      }
    });
    if (left !== 1) ctx.addIssue({ code: "custom", message: `the playoff rounds leave ${left} teams per conference, not one champion` });
  });

export const tradeAiSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: z.string().optional(),
    maxPerSide: posInt,
    positionWeight: byPosition(z.number().positive()),
    valueCurve: z.array(z.tuple([z.number().int().min(0).max(99), z.number().min(0)])).min(2),
    need: z.strictObject({ starter: z.number().positive(), bench: z.number().min(0), maxStarterDrop: z.number().min(0) }),
    requiredMargin: z.number().min(0),
    rotation: z.strictObject({ requiredMargin: z.number().min(0), snapsPerGame: z.number().positive() }),
    tradeDeadline: z.strictObject({ afterWeek: posInt, source: z.string().min(1) }),
  })
  .superRefine((t, ctx) => {
    const points = t.valueCurve;
    const first = points[0] as readonly [number, number];
    const last = points[points.length - 1] as readonly [number, number];
    if (first[0] !== 0 || last[0] !== 99) ctx.addIssue({ code: "custom", message: "valueCurve must run from overall 0 to 99" });
    let slope = 0;
    for (let i = 1; i < points.length; i++) {
      const [o, v] = points[i] as readonly [number, number];
      const [po, pv] = points[i - 1] as readonly [number, number];
      if (o <= po) {
        ctx.addIssue({ code: "custom", message: `valueCurve: overall does not rise at point ${i + 1}` });
        continue;
      }
      const s = (v - pv) / (o - po);
      if (s < 0) ctx.addIssue({ code: "custom", message: `valueCurve: value falls at point ${i + 1}` });
      else if (s < slope) ctx.addIssue({ code: "custom", message: `valueCurve: not convex at point ${i + 1}, the slope falls` });
      slope = Math.max(slope, s);
    }
    if (t.need.bench > t.need.starter) ctx.addIssue({ code: "custom", message: "need: a bench player is worth more than a starter" });
  });

export const officeSchema = z.strictObject({
  schemaVersion: z.literal(1),
  designed: z.literal(true),
  note: z.string().optional(),
  replacement: byPosition(z.number().int().min(0).max(99)),
  opinion: z.strictObject({ errorScale: z.number().min(0), coachLevel: z.number().min(0), scoutQuality: z.number().min(0) }),
  styles: z.record(z.string().min(1), z.partialRecord(position, z.number().positive())),
  contender: z.strictObject({ minGames: posInt, winPct: z.number().min(0).max(1), starterFactor: z.number().min(1) }),
  reasonMin: z.number().positive(),
});

const share01 = z.number().min(0).max(1);
const byRotating = <T extends z.ZodType>(value: T) => z.object(Object.fromEntries(ROTATING_POSITIONS.map((p) => [p, value])) as Record<RotatingPosition, T>);

/** The fitted file, checked for the part the sim reads; the pipeline's other keys (sources, counts, QB) are dropped. */
export const snapSharesSchema = z.object({
  schemaVersion: z.literal(1),
  fitted: z.literal(true),
  positions: byRotating(
    z
      .object({ ranks: z.array(z.object({ rank: posInt, share: share01 })).min(1) })
      .refine((p) => p.ranks.every((r, i) => r.rank === i + 1 && r.share <= (p.ranks[i - 1]?.share ?? 1)), { message: "ranks must run 1, 2, 3, ... with no share above the one before" }),
  ),
});

const injuryRates = z.object({
  injuriesPer1000Snaps: z.number().min(0).max(1000),
  sameGameReturnShare: share01,
  gamesMissed: z
    .object({ exactly: z.array(z.object({ games: z.number().int().nonnegative(), probability: share01 })).min(1), tail: z.object({ atLeastGames: posInt, probability: share01 }) })
    .refine((g) => g.exactly.every((e, i) => e.games === i) && g.tail.atLeastGames === g.exactly.length, { message: "games missed must run 0, 1, 2, ... with the tail after the last" })
    .refine((g) => Math.abs(g.exactly.reduce((sum, e) => sum + e.probability, g.tail.probability) - 1) < 0.001, { message: "the chances of games missed must sum to 1" }),
});

/** The fitted file, checked for the part the sim reads; the pipeline's other keys (sources, counts, limits) are dropped. */
export const injuryRatesSchema = z.object({
  schemaVersion: z.literal(1),
  fitted: z.literal(true),
  positions: z.object(Object.fromEntries(INJURY_POSITIONS.map((p) => [p, injuryRates])) as Record<InjuryPosition, typeof injuryRates>),
});

const standoutKinds = z.strictObject({ breakawayRun: z.number().positive(), bigCatch: z.number().positive(), deepBall: z.number().positive(), sack: z.number().positive(), pick: z.number().positive(), longKick: z.number().positive() } satisfies Record<StandoutKindId, z.ZodNumber>);

/** Points for every rating the position has, no more and no fewer. */
const levelOf = (p: RotatingPosition) => {
  const names: readonly string[] = [...BASE_RATINGS, ...POSITION_SKILLS[p]];
  return z.record(z.string(), z.number().min(-20).max(20)).refine((v) => Object.keys(v).length === names.length && names.every((r) => Object.hasOwn(v, r)), { message: `a ${p} has the ratings ${names.join(", ")}` });
};
const levelSchema = z.strictObject(Object.fromEntries(ROTATING_POSITIONS.map((p) => [p, levelOf(p)])) as Record<RotatingPosition, ReturnType<typeof levelOf>>);

export const rosterPlaySchema = z.strictObject({
  schemaVersion: z.literal(1),
  designed: z.literal(true),
  note: z.string().min(1),
  stamina: z.strictObject({ mean: z.number().min(0).max(99), sd: z.number().nonnegative(), center: z.number().positive().max(99), shareEffect: share01 }),
  tired: z.strictObject({
    firstSnap: z.number().nonnegative(),
    staminaPerSnap: z.number().positive(),
    snapsPerPoint: z.number().positive(),
    maxPoints: z.number().int().nonnegative(),
    offset: byPosition(z.number().nonnegative()),
  }),
  level: levelSchema,
  rotation: z.strictObject({
    beyondRanks: share01,
    coverFrom: share01,
    onField: byRotating(z.array(share01).min(2).refine((xs) => Math.abs(xs.reduce((a, b) => a + b, 0) - 1) < 1e-6, { message: "the shares of snaps must sum to 1" })).strict(),
  }),
  injuries: z.strictObject({ returnDeadBalls: z.number().int().nonnegative(), hurtPoints: z.number().nonnegative().max(99), staminaEffect: share01, projectProtected: z.boolean() }),
  credit: z.strictObject({ sackerTilt: z.number().min(0).max(0.1), interceptorTilt: z.number().min(0).max(0.1) }),
  standoutCentering: standoutKinds,
  tuning: z.strictObject({ date: z.string().min(1), command: z.string().min(1), seeds: z.string().min(1) }),
});

export const trainingSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: z.string().optional(),
    pointsPerSession: posInt,
    teamSeasonCap: posInt,
    aiMaxStartRating: z.number().int().min(0).max(99),
    choices: z.strictObject(Object.fromEntries(POSITIONS.map((p) => [p, z.array(z.string()).min(1).optional()])) as Record<Position, z.ZodOptional<z.ZodArray<z.ZodString>>>),
    standoutCentering: standoutKinds,
    tuning: z.strictObject({ date: z.string(), command: z.string(), firstSeed: posInt, leagues: posInt, passes: posInt, note: z.string().optional() }),
  })
  .superRefine((t, ctx) => {
    for (const p of POSITIONS) {
      const list = t.choices[p] ?? [];
      unique(list, `choices.${p}`, ctx);
      const known: readonly string[] = [...BASE_RATINGS, ...POSITION_SKILLS[p]];
      for (const r of list) if (!known.includes(r)) ctx.addIssue({ code: "custom", message: `choices.${p}: ${r} is not a ${p} rating` });
    }
  });

/** data/ui/templates.json `overallWeights`: every position, that position's own ratings, positive weights. */
export const overallWeightsSchema = byPosition(z.record(z.string(), z.number().positive())).superRefine((w, ctx) => {
  for (const p of POSITIONS) {
    const known: readonly string[] = [...BASE_RATINGS, ...POSITION_SKILLS[p]];
    const rs = Object.keys(w[p]);
    if (rs.length === 0) ctx.addIssue({ code: "custom", message: `overallWeights.${p} is empty` });
    for (const r of rs) if (!known.includes(r)) ctx.addIssue({ code: "custom", message: `overallWeights.${p}: ${r} is not a ${p} rating` });
  }
});

/**
 * The most players of each position any unit puts on the field: the roster minimums. The same
 * rule as the sim's `slotNeeds` over personnel.json and the return units (a test holds the two
 * together), written here because shared cannot import the sim.
 */
export function positionMinimums(personnel: Pick<Personnel, "offense" | "kick" | "packages">, participants: Pick<ParticipantsConfig, "returnUnits">): Record<Position, number> {
  const need = Object.fromEntries(POSITIONS.map((p) => [p, 0])) as Record<Position, number>;
  const groups: Slots[] = [...Object.values(personnel.offense), ...Object.values(personnel.kick), ...Object.values(personnel.packages), ...Object.values(participants.returnUnits)];
  for (const g of groups) for (const p of POSITIONS) need[p] = Math.max(need[p], g[p] ?? 0);
  return need;
}

export interface FranchiseFiles {
  /** data/game/clock-sense.json: a game file, needed by every franchise game's coaches. */
  readonly clockSense: unknown;
  readonly league: unknown;
  readonly roster: unknown;
  readonly pool: unknown;
  readonly draftAi: unknown;
  readonly schedule: unknown;
  /** The `overallWeights` block of data/ui/templates.json. */
  readonly overallWeights: unknown;
  readonly playoffs: unknown;
  readonly tradeAi: unknown;
  readonly office: unknown;
  readonly training: unknown;
  /** M5. Absent: the franchise data has no rotation, or no injuries. */
  readonly snapShares?: unknown;
  readonly injuryRates?: unknown;
  readonly rosterPlay?: unknown;
}

export class FranchiseDataError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FranchiseDataError";
  }
}

/**
 * The schedule's counts against the league, for a league of the shape the rotation tables are for
 * (two conferences of four divisions, an even number of teams in each). Any other shape still
 * parses, for test leagues, and generateSchedule answers it with badLeagueStructure. The week
 * search moves up to maxPerWeek / 2 games out of each bye-window week into one more week, so the
 * byes can be placed only if that many games can leave every team but at most maxPerWeek resting.
 */
function checkScheduleFits(schedule: ScheduleConfig, league: FranchiseLeagueConfig): void {
  const n = league.teamsPerDivision;
  if (league.conferences.length !== 2 || league.divisions.length !== 4 || n % 2 !== 0) return;
  const games = 2 * (n - 1) + 2 * n + 3;
  if (schedule.gamesPerTeam !== games) throw new FranchiseDataError(`schedule gamesPerTeam is ${schedule.gamesPerTeam}, the formula gives ${games} for divisions of ${n}`);
  const teams = 2 * 4 * n;
  const windowWeeks = schedule.byes.lastWeek - schedule.byes.firstWeek + 1;
  const movable = Math.min(teams / 2, (windowWeeks - 1) * (schedule.byes.maxPerWeek / 2));
  const needed = Math.ceil((teams - schedule.byes.maxPerWeek) / 2);
  if (movable < needed) throw new FranchiseDataError(`schedule byes: ${windowWeeks} bye weeks at most ${schedule.byes.maxPerWeek} a week cannot rest all ${teams} teams once`);
}

/** Every position that trains has a star rating (a rating of a standout kind it plays), listed before the others. */
function checkTraining(training: TrainingConfig, game: GameData): void {
  const { kinds, threshold } = game.engine.standouts;
  if (training.aiMaxStartRating >= threshold) throw new FranchiseDataError(`training aiMaxStartRating ${training.aiMaxStartRating} must be under the star threshold ${threshold}`);
  for (const p of POSITIONS) {
    const list = training.choices[p];
    if (list === undefined) continue;
    const star = list.map((r) => kinds.some((k) => k.positions.includes(p) && k.ratings.includes(r)));
    if (star[0] !== true) throw new FranchiseDataError(`training choices.${p}: the first choice ${list[0]} is not a star rating`);
    if (star.some((x, i) => x && star[i - 1] === false)) throw new FranchiseDataError(`training choices.${p}: star ratings come first`);
  }
}

/**
 * Parses every franchise file and checks them against each other and against the game data. Data on
 * which no full draft exists is refused: every team at its targets is one, because the targets sum
 * to rosterSize, sit inside min and max, and the pool holds at least teams x target per position.
 */
export function parseFranchiseData(files: FranchiseFiles, game: GameData): FranchiseData {
  const clockSense = parseClockSense(files.clockSense);
  const league: FranchiseLeagueConfig = franchiseLeagueSchema.parse(files.league);
  const roster: RosterConfig = rosterSchema.parse(files.roster);
  const pool: PoolConfig = poolSchema.parse(files.pool);
  const draftAi: DraftAiConfig = draftAiSchema.parse(files.draftAi);
  const schedule: ScheduleConfig = scheduleSchema.parse(files.schedule);
  checkScheduleFits(schedule, league);
  const overallWeights: OverallWeights = overallWeightsSchema.parse(files.overallWeights);
  const playoffs: PlayoffsConfig = playoffsSchema.parse(files.playoffs);
  const tradeAi: TradeAiConfig = tradeAiSchema.parse(files.tradeAi);
  const office: OfficeConfig = officeSchema.parse(files.office);
  const styleNames = Object.keys(draftAi.styles);
  const without = styleNames.find((n) => !Object.hasOwn(office.styles, n));
  if (without !== undefined) throw new FranchiseDataError(`office styles lacks ${without}, a draft-ai style`);
  const extra = Object.keys(office.styles).find((n) => !styleNames.includes(n));
  if (extra !== undefined) throw new FranchiseDataError(`office styles has ${extra}, which is no draft-ai style`);
  if (tradeAi.tradeDeadline.afterWeek >= schedule.weeks) throw new FranchiseDataError(`trade-ai tradeDeadline.afterWeek ${tradeAi.tradeDeadline.afterWeek} must fall before the last of the ${schedule.weeks} weeks`);

  const training = trainingSchema.parse(files.training) as TrainingConfig;
  checkTraining(training, game);

  const teams = league.conferences.length * league.divisions.length * league.teamsPerDivision;
  if (game.teamNames.teams.length < teams) throw new FranchiseDataError(`the league has ${teams} teams, data/teams/names.json has ${game.teamNames.teams.length} names`);

  const min = positionMinimums(game.engine.personnel, game.engine.participants);
  let players = 0;
  for (const p of POSITIONS) {
    const { target, max } = roster.positions[p];
    if (min[p] > target) throw new FranchiseDataError(`${p}: target ${target} is below the ${min[p]} the engine puts on the field`);
    let numbers = 0;
    for (let n = 0; n <= 99; n++) if (jerseyNumberAllowed(game.engine.rules, p, n)) numbers++;
    if (numbers < max) throw new FranchiseDataError(`${p}: max ${max} is above the ${numbers} jersey numbers the position may wear`);
    players += poolCount(teams, target, min[p], pool.surplus);
  }
  for (const p of POSITIONS) {
    for (const r of Object.keys(pool.adjust[p])) if (!Object.hasOwn(overallWeights[p] ?? {}, r)) throw new FranchiseDataError(`pool adjust.${p}: ${r} is not a rating the ${p} overall weighs`);
    const { target } = roster.positions[p];
    if (draftAi.slotNeed[p].length !== target) throw new FranchiseDataError(`draft-ai slotNeed.${p} has ${draftAi.slotNeed[p].length} slots, the target is ${target}`);
    for (const [name, st] of Object.entries(draftAi.styles)) {
      const list = st.slotNeed?.[p];
      if (list !== undefined && list.length !== target) throw new FranchiseDataError(`draft-ai styles.${name}.slotNeed.${p} has ${list.length} slots, the target is ${target}`);
    }
  }
  const pairs = game.engine.names.first.length * game.engine.names.last.length;
  if (pairs < players) throw new FranchiseDataError(`the pool has ${players} players, the name lists give ${pairs} unique full names`);
  const snapShares: SnapSharesConfig | undefined = files.snapShares === undefined ? undefined : snapSharesSchema.parse(files.snapShares);
  const injuryRates: InjuryRatesConfig | undefined = files.injuryRates === undefined ? undefined : injuryRatesSchema.parse(files.injuryRates);
  const rosterPlay: RosterPlayConfig | undefined = files.rosterPlay === undefined ? undefined : rosterPlaySchema.parse(files.rosterPlay);
  for (const p of ROTATING_POSITIONS) {
    const most = (rosterPlay?.rotation.onField[p].length ?? 1) - 1;
    if (most > min[p]) throw new FranchiseDataError(`roster-play onField.${p} counts ${most} players on the field, the engine puts out at most ${min[p]}`);
  }
  return { game, clockSense, league, roster, pool, draftAi, schedule, overallWeights, playoffs, tradeAi, office, training, ...(snapShares === undefined ? {} : { snapShares }), ...(injuryRates === undefined ? {} : { injuryRates }), ...(rosterPlay === undefined ? {} : { rosterPlay }) };
}

// ---------------------------------------------------------------- the franchise save (milestone H)

// The save is the FranchiseState as plain JSON (docs/specs/m4-franchise-core.md, State, save and
// worker API; Joseph approved the schema on 2026-11-24, question 8). Every object is strict, so an
// extra key fails (H3), and nothing is defaulted: a missing key fails too (H2). This checks shape
// only; packages/sim/src/franchise/save.ts checks that the parts hang together.

const text = z.string().min(1);
const whole = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const rating = z.number().int().min(0).max(99);
const score = z.strictObject({ home: whole, away: whole });

const franchiseBuildSchema = z.strictObject({ dataHash: text, franchiseDataHash: text, codeHash: text });

const STORED_BOX_KEYS: Readonly<Record<Exclude<keyof StoredTeamBox, "byPeriod">, true>> = {
  points: true,
  firstDowns: true,
  rushAttempts: true,
  rushYards: true,
  passAttempts: true,
  completions: true,
  passYards: true,
  sacks: true,
  sackYards: true,
  interceptions: true,
  fumblesLost: true,
  penalties: true,
  penaltyYards: true,
  thirdDownAttempts: true,
  thirdDownConversions: true,
  fourthDownAttempts: true,
  fourthDownConversions: true,
  fourthDownGo: true,
  possessionSeconds: true,
  punts: true,
  fieldGoalAttempts: true,
  fieldGoalsMade: true,
  timeouts: true,
  twoPointTries: true,
  onsideKicks: true,
  scrimmagePlays: true,
};
const storedBox = z.strictObject({ ...(Object.fromEntries(Object.keys(STORED_BOX_KEYS).map((k) => [k, z.number()])) as Record<keyof typeof STORED_BOX_KEYS, z.ZodNumber>), byPeriod: z.array(whole) });

const seasonResult = z.strictObject({
  gameId: text,
  week: posInt,
  home: text,
  away: text,
  score,
  touchdowns: score,
  seed: whole,
  overtime: z.boolean(),
  playedBy: z.enum(["user", "sim"]),
  box: z.strictObject({ home: storedBox, away: storedBox }),
  digest: z.string().regex(/^[0-9a-f]{16}$/),
  // M3 (docs/specs/m3-win-probability.md, approved by Joseph 2026-12-19): the game's win probability
  // series, kept when it became final. Optional: a save from before this feature has none. Not checked
  // here: a damaged series costs that game's chart, never the franchise. The worker checks it against
  // storedWinProbabilitySchema before keeping it, and checks the points again when they are read.
  wp: z.unknown().optional(),
});

const poolPlayer = z
  .strictObject({
    id: text,
    name: text,
    position,
    ratings: z.strictObject(Object.fromEntries(BASE_RATINGS.map((r) => [r, rating])) as Record<(typeof BASE_RATINGS)[number], typeof rating>),
    skills: z.record(z.string(), rating),
  })
  .superRefine((p, ctx) => {
    const want: readonly string[] = POSITION_SKILLS[p.position];
    const have = Object.keys(p.skills);
    if (have.length !== want.length || want.some((k) => !Object.hasOwn(p.skills, k))) ctx.addIssue({ code: "custom", message: `${p.id}: a ${p.position} has the skills ${want.join(", ")}, not ${have.join(", ")}` });
  });

// M4 season stats (docs/specs/m4-season-stats.md, approved by Joseph 2026-12-25): yards lost and the longest play may be below 0, counts may not.
const SIGNED_COLUMNS: ReadonlySet<string> = new Set(["yards", "sackYards", "long"]);
const seasonLine = z.strictObject({ starts: whole, totals: z.array(z.array(z.number().int())).max(SEASON_LINE_GROUPS.length) }).superRefine((l, ctx) => {
  l.totals.forEach((xs, i) => {
    const group = SEASON_LINE_GROUPS[i];
    if (group === undefined || xs.length === 0) return;
    const columns: readonly string[] = SEASON_LINE_COLUMNS[group];
    if (xs.length !== columns.length) ctx.addIssue({ code: "custom", message: `${group} has ${xs.length} columns, not ${columns.length}` });
    else xs.forEach((x, c) => x < 0 && !SIGNED_COLUMNS.has(columns[c] as string) && ctx.addIssue({ code: "custom", message: `${group} ${String(columns[c])} is ${x}` }));
  });
});

// M5 (docs/specs/m5-your-guy-systems.md, approved by Joseph 2026-12-25): playerBoxScore's line and a star play count.
const num = z.number();
const playerLine = z.strictObject({
  id: text,
  team: z.enum(["home", "away"]),
  passing: z.strictObject({ completions: whole, attempts: whole, yards: num, touchdowns: whole, interceptions: whole, sacked: whole, sackYards: num }).optional(),
  rushing: z.strictObject({ attempts: whole, yards: num, touchdowns: whole, long: num }).optional(),
  receiving: z.strictObject({ targets: whole, catches: whole, yards: num, touchdowns: whole, long: num.optional() }).optional(),
  defense: z.strictObject({ tackles: whole, sacks: whole, interceptions: whole, forcedFumbles: whole, recoveries: whole }).optional(),
  kicking: z.strictObject({ fieldGoalsMade: whole, fieldGoalAttempts: whole, extraPointsMade: whole, extraPointAttempts: whole, long: num.optional() }).optional(),
  punting: z.strictObject({ punts: whole, yards: num, average: num }).optional(),
  starPlays: whole,
});
const trainingState = z.strictObject({
  project: text.nullable(),
  log: z.array(z.strictObject({ week: posInt, teamId: text, playerId: text, rating: text, points: posInt, source: z.literal("training") })),
  lines: z.array(z.strictObject({ gameId: text, players: z.record(z.string(), playerLine) })),
});

export const franchiseSaveSchema = z.strictObject({
  schemaVersion: z.literal(FRANCHISE_SCHEMA_VERSION),
  seed: whole,
  settings: z.strictObject({
    userTeam: text,
    draftSlot: posInt.nullable(),
    standouts: z.boolean(),
    closeCalls: z.boolean(),
    playbook: z.boolean(),
    coachStyles: z.boolean(),
    // M5 (docs/specs/m5-rosters-systems.md, approved by Joseph 2026-12-25): absent in a franchise without it.
    roster: z.strictObject({ depth: z.boolean(), rotation: z.boolean(), injuries: z.boolean() }).optional(),
    // M6 (approved by Joseph, 2026-12-25). Optional: a save from before it, or one made without it, has none.
    office: z.strictObject({ moves: z.boolean(), opinions: z.boolean(), money: z.boolean() }).optional(),
  }),
  phase: z.enum(FRANCHISE_PHASES),
  teams: z.array(z.strictObject({ id: text, place: text, nickname: text, conference: text, division: text })).min(1),
  players: z.array(poolPlayer),
  rosters: z.record(z.string(), z.array(text)),
  numbers: z.record(z.string(), rating),
  draft: z.strictObject({
    slots: z.array(text),
    picks: z.array(z.strictObject({ overallPick: posInt, playerId: text, by: z.enum(["user", "auto", "ai"]) })),
    autoDraft: z.boolean(),
    targets: z.array(text),
  }),
  season: z.strictObject({
    index: whole,
    priorRanks: z.record(z.string(), posInt),
    schedule: z.array(z.strictObject({ id: text, week: posInt, home: text, away: text, kind: z.enum(["division", "conferenceRotation", "otherConferenceRotation", "samePlace", "extra"]) })),
    results: z.array(seasonResult),
    playoffs: z.strictObject({
      games: z.array(z.strictObject({ id: text, week: posInt, round: posInt, conference: text.nullable(), home: text, away: text })),
      results: z.array(seasonResult),
    }),
  }),
  trades: z.array(
    z.strictObject({
      seasonIndex: whole,
      week: posInt.nullable(),
      partner: text,
      give: z.array(text).min(1),
      get: z.array(text).min(1),
      answer: z.strictObject({ code: z.literal("accepted"), valueBefore: z.number(), valueAfter: z.number(), gap: z.number(), margin: z.number() }),
    }),
  ),
  // M6 A: signings and cuts, only in a franchise with the moves switch on (save.ts checks that).
  moves: z.array(z.strictObject({ season: whole, week: posInt.nullable(), teamId: text, playerId: text, kind: z.enum(["sign", "cut"]) })).optional(),
  // M5 (docs/specs/m5-rosters-systems.md, approved by Joseph 2026-12-25), and settings.roster above: absent in a franchise without them.
  depth: z.partialRecord(position, z.array(text)).optional(),
  stamina: z.record(z.string(), rating).optional(),
  injuries: z.array(z.strictObject({ playerId: text, gameId: text, week: posInt, gamesOut: posInt })).optional(),
  userGameInProgress: z.strictObject({ gameId: text, log: z.array(decisionAnswerSchema), build: franchiseBuildSchema }).nullable().optional(),
  createdWith: franchiseBuildSchema.optional(),
  lines: z.record(z.string(), seasonLine).optional(),
  linesFrom: posInt.optional(),
  lastBuild: franchiseBuildSchema.optional(),
  training: trainingState.optional(),
});

/** Why a stored franchise can't be read: `unknownVersion` a schemaVersion this build does not know (a newer save is never read as an older one); `damaged` anything else. */
export type FranchiseSaveCheck =
  | { readonly ok: true; readonly state: FranchiseState }
  | { readonly ok: false; readonly reason: "unknownVersion"; readonly schemaVersion: unknown; readonly message: string }
  | { readonly ok: false; readonly reason: "damaged"; readonly message: string };

/**
 * Own keys no save may hold, at any depth. zod skips `__proto__` while it builds a record and
 * leaves it out of the parsed object, and parseFranchiseSave hands back the input itself, so such a
 * key would otherwise pass the check and travel on into the state, the engine's players and the
 * next save. `constructor` and `prototype` are refused with it: no stored id or name takes them.
 */
const UNSAFE_KEYS: ReadonlySet<string> = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Nesting deeper than this is refused. The deepest a save goes is about ten levels (a playoff
 * result's box score by period, the in-progress log's answer paths), so this leaves wide room.
 */
export const SAVE_MAX_DEPTH = 32;

/**
 * Why the raw save can't be walked as JSON, with the path: an unsafe own key, a cycle (IndexedDB and
 * postMessage keep both), or nesting past SAVE_MAX_DEPTH. Null when it can. Each object is walked
 * once, so an object shared between places (structured clone keeps sharing, and the worker's state
 * shares its build object) costs nothing more; an object met again while it is still being walked
 * is a cycle. Iterative, so deep input can't overflow the stack.
 */
function unwalkable(root: unknown): string | null {
  type Item = { readonly v: object; readonly path: string; readonly depth: number; readonly exit: boolean };
  const done = new Set<object>();
  const open = new Set<object>();
  const stack: Item[] = [];
  const visit = (v: unknown, path: string, depth: number): string | null => {
    if (typeof v !== "object" || v === null || done.has(v)) return null;
    if (open.has(v)) return `${path || "(root)"}: the save refers back to itself`;
    if (depth > SAVE_MAX_DEPTH) return `${path}: nested deeper than ${SAVE_MAX_DEPTH} levels`;
    stack.push({ v, path, depth, exit: false });
    return null;
  };
  const first = visit(root, "", 0);
  if (first !== null) return first;
  while (stack.length > 0) {
    const item = stack.pop() as Item;
    if (item.exit) {
      open.delete(item.v);
      done.add(item.v);
      continue;
    }
    if (done.has(item.v)) continue;
    if (open.has(item.v)) return `${item.path || "(root)"}: the save refers back to itself`;
    open.add(item.v);
    stack.push({ ...item, exit: true });
    for (const k of Object.getOwnPropertyNames(item.v)) {
      const at = item.path === "" ? k : `${item.path}.${k}`;
      if (UNSAFE_KEYS.has(k)) return `${at}: a save may not hold a key named ${k}`;
      const bad = visit((item.v as Record<string, unknown>)[k], at, item.depth + 1);
      if (bad !== null) return bad;
    }
  }
  return null;
}

/** H2: the save's shape, or a typed reason. Nothing is dropped or defaulted: the state returned is the JSON given. */
export function parseFranchiseSave(raw: unknown): FranchiseSaveCheck {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { ok: false, reason: "damaged", message: "a franchise save is an object" };
  const version = (raw as Record<string, unknown>)["schemaVersion"];
  if (version !== FRANCHISE_SCHEMA_VERSION) {
    if (typeof version === "number") return { ok: false, reason: "unknownVersion", schemaVersion: version, message: `schema version ${version}, this build reads ${FRANCHISE_SCHEMA_VERSION}` };
    return { ok: false, reason: "damaged", message: "the save has no schemaVersion" };
  }
  const unwalked = unwalkable(raw);
  if (unwalked !== null) return { ok: false, reason: "damaged", message: unwalked };
  const r = franchiseSaveSchema.safeParse(raw);
  if (!r.success) {
    const issue = r.error.issues[0];
    return { ok: false, reason: "damaged", message: issue === undefined ? "the save does not parse" : `${issue.path.join(".") || "(root)"}: ${issue.message}` };
  }
  // The input itself, not zod's copy: every object is strict and nothing transforms, so the two hold the
  // same keys and values, but zod rebuilds each object in its schema's key order. Returning the input
  // keeps the save byte for byte as written (Locked 1). The parsed value's type checks the cast.
  const checked: FranchiseState = r.data as FranchiseState;
  void checked;
  return { ok: true, state: raw as FranchiseState };
}
