// zod schemas for the play engine's data files and for players. Validation happens here, at
// load; packages/sim receives already-validated data and never imports this file.

import { z } from "zod";
import type { CallerData } from "./caller";
import { BASE_RATINGS, jerseyNumberAllowed, PLAYER_SCHEMA_VERSION, POSITION_SKILLS, POSITIONS, REACH_KINDS, TRACE_FIELDS } from "./engine";
import type {
  BaselinePenalties,
  BaselineScrimmage,
  BaselineSpecial,
  CloseCallRates,
  Distributions,
  EngineConfig,
  EngineData,
  KickoffTable,
  MatchupCentered,
  Names,
  ParticipantsConfig,
  Personnel,
  Player,
  ReachKind,
  StandoutsConfig,
  RatingsConfig,
  TeamPool,
  WhyTemplates,
} from "./engine";
import type { RuleSet } from "./rules";
import { dimensionSchema, levelSchema } from "./schema";

const rating = z.number().int().min(0).max(99);
const position = z.enum(POSITIONS);
const posInt = z.number().int().positive();
const nonNeg = z.number().int().nonnegative();

// ---------------------------------------------------------------- players (A2)

const playerFields = {
  id: z.string().min(1),
  name: z.string().min(1),
  position,
  ratings: z.strictObject(Object.fromEntries(BASE_RATINGS.map((r) => [r, rating])) as Record<(typeof BASE_RATINGS)[number], typeof rating>),
  skills: z.record(z.string(), rating),
};

function skillsMatch(p: { position: (typeof POSITIONS)[number]; skills: Record<string, number> }, ctx: z.RefinementCtx): void {
  const want = POSITION_SKILLS[p.position] as readonly string[];
  for (const s of Object.keys(p.skills)) {
    if (!want.includes(s)) ctx.addIssue({ code: "custom", message: `${s} is not a ${p.position} skill` });
  }
  for (const s of want) {
    if (!(s in p.skills)) ctx.addIssue({ code: "custom", message: `${p.position} is missing skill ${s}` });
  }
}

/** Player schema version 2 (M2 milestone A): adds the jersey number, an integer 0-99. */
export const playerSchema = z
  .strictObject({ schemaVersion: z.literal(PLAYER_SCHEMA_VERSION), ...playerFields, number: z.number().int().min(0).max(99) })
  .superRefine(skillsMatch);

/** Player schema version 1 (M1), kept so old pools can be read and migrated. */
export const playerV1Schema = z.strictObject({ schemaVersion: z.literal(1), ...playerFields }).superRefine(skillsMatch);

function uniqueNumbers(pool: { players: readonly { id: string; number: number }[] }, ctx: z.RefinementCtx): void {
  const seen = new Map<number, string>();
  for (const p of pool.players) {
    const had = seen.get(p.number);
    if (had !== undefined) ctx.addIssue({ code: "custom", message: `${p.id} and ${had} both wear ${p.number}` });
    seen.set(p.number, p.id);
  }
}

/** A team pool, schema version 2: numbers unique within the team (A2). */
export const teamPoolSchema = z
  .strictObject({
    schemaVersion: z.literal(PLAYER_SCHEMA_VERSION),
    name: z.string().min(1),
    players: z.array(playerSchema).min(1),
  })
  .superRefine(uniqueNumbers);

/** A version 1 pool (no numbers), read only to migrate it (sim: migrateTeamPool). */
export const teamPoolV1Schema = z.strictObject({
  schemaVersion: z.literal(1),
  name: z.string().min(1),
  players: z.array(playerV1Schema).min(1),
});

export function parsePlayer(json: unknown): Player {
  return playerSchema.parse(json) as Player;
}

/**
 * A version 2 team pool. With a rule set, every number must also be one the rule set allows for
 * the player's position (Rule 5-1-2, rules.jerseyNumbers).
 */
export function parseTeamPool(json: unknown, rules?: Pick<RuleSet, "jerseyNumbers">): TeamPool {
  const pool = teamPoolSchema.parse(json) as TeamPool;
  if (rules !== undefined) {
    const bad = pool.players.filter((p) => !jerseyNumberAllowed(rules, p.position, p.number));
    if (bad.length > 0) {
      throw new z.ZodError(bad.map((p) => ({ code: "custom" as const, path: ["players", pool.players.indexOf(p), "number"], message: `${p.id} (${p.position}) may not wear ${p.number}`, input: p.number })));
    }
  }
  return pool;
}

/** A version 1 team pool (M1, no numbers). Migrate it with the sim's migrateTeamPool. */
export function parseTeamPoolV1(json: unknown): Omit<TeamPool, "players"> & { readonly players: readonly Omit<Player, "number">[] } {
  return teamPoolV1Schema.parse(json) as Omit<TeamPool, "players"> & { readonly players: readonly Omit<Player, "number">[] };
}

// ---------------------------------------------------------------- designed files

const slots = z.partialRecord(position, nonNeg);

export const personnelSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: z.string().optional(),
    positions: z.array(position),
    offense: z.record(z.string(), slots),
    kick: z.record(z.string(), slots),
    packages: z.record(z.string(), slots),
    presetPackage: z.record(z.string(), z.string()),
  })
  .superRefine((p, ctx) => {
    const count = (s: Record<string, number>): number => Object.values(s).reduce((a, b) => a + b, 0);
    for (const [k, s] of [...Object.entries(p.offense), ...Object.entries(p.kick)]) {
      if (count(s) !== 11) ctx.addIssue({ code: "custom", message: `${k} puts ${count(s)} on the field` });
    }
    for (const [k, s] of Object.entries(p.packages)) {
      if (count(s) !== 11) ctx.addIssue({ code: "custom", message: `package ${k} puts ${count(s)} on the field` });
    }
    for (const [preset, pkg] of Object.entries(p.presetPackage)) {
      if (!(pkg in p.packages)) ctx.addIssue({ code: "custom", message: `preset ${preset} has unknown package ${pkg}` });
    }
  });

const classTarget = z.strictObject({
  kind: z.literal("class"),
  families: z.array(z.string()).min(1),
  leaves: z.array(z.string()).optional(),
  classes: z.array(z.string()).min(1),
  maxYardsToGo: z.number().int().positive().optional(),
});
const effectTarget = z.discriminatedUnion("kind", [
  classTarget,
  z.strictObject({ kind: z.literal("penalty"), penalties: z.array(z.string()).min(1) }),
  z.strictObject({ kind: z.literal("punt"), classes: z.array(z.string()).min(1) }),
  z.strictObject({ kind: z.literal("fieldGoal"), classes: z.array(z.string()).min(1), minDistance: z.number().int().positive().optional() }),
  z.strictObject({ kind: z.literal("extraPoint"), classes: z.array(z.string()).min(1) }),
  z.strictObject({ kind: z.literal("kickoff"), classes: z.array(z.string()).min(1) }),
]);

export const ratingsSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: z.string().optional(),
    curve: z.array(z.strictObject({ p: z.number().min(0).max(1), rating: z.number().min(0).max(99) })).min(2),
    measured: z.record(
      z.string(),
      z.strictObject({ drills: z.array(z.string()).min(1), lowerIsBetter: z.array(z.boolean()), drillWeights: z.array(z.number().positive()) }),
    ),
    minRelativeEffect: z.number().positive(),
    effects: z.array(
      z.strictObject({
        id: z.string().min(1),
        label: z.string().min(1),
        target: effectTarget,
        inputs: z.array(z.strictObject({ side: z.enum(["offense", "defense"]), position, rating: z.string(), coef: z.number() })).min(1),
        min: z.number().positive(),
        max: z.number().positive(),
      }),
    ),
  })
  .superRefine((r, ctx) => {
    for (let i = 1; i < r.curve.length; i++) {
      const a = r.curve[i - 1];
      const b = r.curve[i];
      if (a !== undefined && b !== undefined && (b.p <= a.p || b.rating < a.rating)) ctx.addIssue({ code: "custom", message: "curve must increase" });
    }
    for (const e of r.effects) {
      if (!(e.min <= 1 && 1 <= e.max)) ctx.addIssue({ code: "custom", message: `effect ${e.id}: bounds must contain 1` });
      for (const i of e.inputs) {
        const ok = (BASE_RATINGS as readonly string[]).includes(i.rating) || (POSITION_SKILLS[i.position] as readonly string[]).includes(i.rating);
        if (!ok) ctx.addIssue({ code: "custom", message: `effect ${e.id}: ${i.position} has no rating ${i.rating}` });
      }
    }
  });

export const namesSchema = z.strictObject({
  designed: z.literal(true),
  note: z.string().optional(),
  first: z.array(z.string().min(1)).min(10),
  last: z.array(z.string().min(1)).min(10),
});

const weighted = z.array(z.strictObject({ value: z.number().int(), w: z.number().positive() })).min(1);
const kickoffOutcomes = z.strictObject({
  note: z.string().optional(),
  classes: z.array(z.string()).length(8),
  weights: z.array(z.number().nonnegative()).length(8),
  returnEnd: weighted,
  fairCatchAt: weighted,
  kickersRecoverAt: weighted,
  returnSeconds: weighted,
});
export const kickoffSchema = z.strictObject({
  version: z.number().int(),
  designed: z.literal(true),
  tunedTo: z.number().int(),
  note: z.string().optional(),
  kickoff: kickoffOutcomes,
  safetyKick: kickoffOutcomes,
  onside: z.strictObject({
    note: z.string().optional(),
    recover: z.number().min(0).max(1),
    outOfBounds: z.number().min(0).max(1),
    kickersAt: weighted,
    receiversAt: weighted,
    seconds: weighted,
  }),
  fouls: z.record(z.string(), z.union([z.number().nonnegative(), z.string()])),
});

const knownSlots = new Set(Object.entries(TRACE_FIELDS).flatMap(([f, fields]) => (fields as readonly string[]).map((x) => `${f}.${x}`)));
const SLOT = /\{([a-zA-Z]+)\.([a-zA-Z]+)\}/g;

export const whySchema = z
  .strictObject({
    version: z.number().int(),
    designed: z.literal(true),
    note: z.string().optional(),
    minLogEffect: z.number().nonnegative(),
    commonAtLeastPct: z.number().min(0).max(100).optional(),
    order: z.array(z.string()),
    labels: z.record(z.string(), z.string()),
    templates: z.array(
      z.strictObject({
        id: z.string().min(1),
        when: z.string().min(1),
        kinds: z.array(z.string()).optional(),
        text: z.string().min(1),
        headline: z.string().min(1),
        factors: z.array(z.string()),
        variant: z.string().min(1).optional(),
      }),
    ),
  })
  .superRefine((w, ctx) => {
    for (const t of w.templates) {
      for (const m of [...t.text.matchAll(SLOT), ...t.headline.matchAll(SLOT)]) {
        if (!knownSlots.has(`${m[1]}.${m[2]}`)) ctx.addIssue({ code: "custom", message: `template ${t.id}: unknown trace field {${m[1]}.${m[2]}}` });
      }
      for (const f of t.factors) {
        if (!(f in TRACE_FIELDS)) ctx.addIssue({ code: "custom", message: `template ${t.id}: unknown factor ${f}` });
      }
    }
  });

const pairing = z.strictObject({
  pairs: z.enum(["noPlay", "sampled", "incompletePass"]),
  families: z.array(z.string()).min(1),
  spot: z.enum(["fitted", "passer"]).optional(),
  passerDepth: z.number().int().positive().optional(),
  onlyWhenBallDeadInField: z.boolean().optional(),
  note: z.string().optional(),
});

/** The parts of data/engine/config.json the engine reads. Other keys are the pipeline's. */
export const engineConfigSchema = z.looseObject({
  version: z.number().int(),
  designed: z.literal(true),
  dimensions: z.record(z.string(), dimensionSchema),
  families: z.record(z.string(), z.strictObject({ leaves: z.array(z.string()), classes: z.array(z.string()) })),
  punts: z.looseObject({ classes: z.array(z.string()), blockedEndBehindLine: z.number().int().nonnegative() }),
  fieldGoals: z.looseObject({ blockedEndBehindLine: z.number().int().nonnegative() }),
  durations: z.looseObject({ minSeconds: z.number().int().nonnegative(), maxSeconds: z.number().int().positive() }),
  fluke: z.strictObject({ classProbabilityBelow: z.number().min(0).max(1), yardsPercentile: z.number().min(0).max(1) }),
  penalties: z.looseObject({ pairing: z.record(z.string(), z.union([pairing, z.string()])) }),
});

// ---------------------------------------------------------------- generated files

const hash = z.string().regex(/^[0-9a-f]{64}$/);
const cellMaps = z.array(z.record(z.string(), z.array(z.number().int())));
const hist = z.array(nonNeg);

export const baselineScrimmageSchema = z.looseObject({
  generated: z.literal(true),
  configHash: hash,
  seasons: z.array(z.number().int()),
  families: z.record(z.string(), z.strictObject({ leaves: z.array(z.string()), classes: z.array(z.string()) })),
  levels: z.array(levelSchema),
  cells: cellMaps,
  poolLevels: z.array(levelSchema),
  poolFields: z.array(z.string()),
  pools: cellMaps,
  durations: z.record(z.string(), z.record(z.string(), hist)),
  twoPoint: z.record(z.string(), z.looseObject({ source: z.string(), plays: z.number(), weights: z.array(nonNeg), pools: z.record(z.string(), z.array(z.number().int())) })),
  clock: z.record(z.string(), z.looseObject({ fields: z.array(z.string()), tuples: z.array(z.number().int()), plays: nonNeg })),
});

export const baselineSpecialSchema = z.looseObject({
  generated: z.literal(true),
  configHash: hash,
  punts: z.looseObject({
    classes: z.array(z.string()),
    levels: z.array(levelSchema),
    poolLevels: z.array(levelSchema),
    fields: z.array(z.string()),
    cells: cellMaps,
    pools: cellMaps,
    durations: z.record(z.string(), hist),
  }),
  fieldGoals: z.looseObject({
    minDistance: posInt,
    maxDistance: posInt,
    capAt: posInt,
    makePer10000: z.array(nonNeg),
    bands: z.array(z.strictObject({ label: z.string(), min: z.number().int(), max: z.number().int() })),
    blockPer10000: z.array(nonNeg),
    kickDepth: posInt,
    blockedPool: z.strictObject({ fields: z.array(z.string()), tuples: z.array(z.number().int()) }),
    durations: z.record(z.string(), hist),
  }),
  extraPoints: z.looseObject({ classes: z.array(z.string()), weights: z.array(nonNeg) }),
});

export const baselinePenaltiesSchema = z.looseObject({
  generated: z.literal(true),
  configHash: hash,
  ids: z.array(z.string()),
  levels: z.array(levelSchema),
  families: z.record(z.string(), cellMaps),
  doublePer1000000: nonNeg,
  offenseSharePer10000: z.record(z.string(), nonNeg),
  dpiYards: z.strictObject({ min: posInt, max: posInt, weights: z.array(nonNeg) }),
});

const perClass = z.array(z.number().positive());
export const matchupCenteredSchema = z.looseObject({
  generated: z.literal(true),
  matchupHash: hash,
  configHash: hash,
  matchup: z.record(z.string(), z.record(z.string(), perClass)),
  formation: z.record(z.string(), z.record(z.string(), z.record(z.string(), perClass))),
});

export const distributionsSchema = z.looseObject({
  generated: z.literal(true),
  schemaVersion: z.literal(1),
  ratingsHash: hash,
  draftClasses: z.strictObject({ from: z.number().int(), to: z.number().int() }),
  percentiles: z.array(z.number().gt(0).lt(1)).min(2),
  ratings: z.record(
    z.string(),
    z.record(z.string(), z.strictObject({ source: z.enum(["measured", "designed"]), mean: z.number(), p10: z.number(), p50: z.number(), p90: z.number() })),
  ),
  drills: z.record(z.string(), z.record(z.string(), z.strictObject({ cuts: z.array(z.number()).min(2), n: posInt }))),
});

// ---------------------------------------------------------------- M2 B: who made the play

const shares = z.partialRecord(position, z.number().nonnegative());
const participantRole = z.strictObject({
  side: z.enum(["offense", "defense"]),
  byLeaf: z.record(z.string(), shares).optional(),
  byClass: z.record(z.string(), shares).optional(),
  byUnit: z.record(z.string(), shares).optional(),
  flat: shares.optional(),
  fallback: z.array(position).optional(),
});

/** Roles the engine reads from participants.json (packages/sim/src/engine/participants.ts). */
export const PARTICIPANT_CONFIG_ROLES = [
  "ballCarrier", "target", "tackler", "returnTackler", "coverageTackler", "sacker", "interceptor", "fumbleForcer", "defenseRecoverer", "offenseRecoverer", "returner",
] as const;

// Plausible tackler (docs/specs/m2-plausible-tackler.md): alignments, ball points and the distance weight.
// Limits that keep the draw well defined (not balance): yards from the middle of a field 53.3 yd
// wide, with a margin, and weights exp(-distance / scale) can't take to zero or infinity.
const lateral = z.number().min(-30).max(30);
const slotXs = z.record(z.string(), lateral);
const reach = z.strictObject({
  scaleYards: z.number().min(0.5).max(100),
  positionWeights: z.record(z.string(), z.partialRecord(position, z.number().min(0.001).max(1000))),
});

export const participantsSchema = z
  .strictObject({
    schemaVersion: z.literal(2),
    designed: z.literal(true),
    note: z.string().optional(),
    center: z.number(),
    returnUnits: z.record(z.string(), slots),
    receivingUnit: z.record(z.string(), z.string()),
    slotWeights: z.partialRecord(position, z.array(z.number().positive()).min(1)),
    roles: z.record(z.string(), participantRole),
    tilts: z.array(z.strictObject({ role: z.string(), classes: z.array(z.string()).min(1), rating: z.string(), coef: z.number() })),
    noTarget: z.array(z.string()),
    foulers: z.record(z.string(), z.strictObject({ offense: z.array(position).min(1).optional(), defense: z.array(position).min(1).optional() })),
    alignment: z.strictObject({
      offense: z.record(z.string(), slotXs),
      kick: z.record(z.string(), slotXs),
      defense: z.record(z.string(), slotXs),
      presetAlignment: z.record(z.string(), slotXs),
      returnUnits: z.record(z.string(), slotXs),
    }),
    ballPoint: z.strictObject({
      strong: z.record(z.string(), z.union([z.literal(-1), z.literal(1)])),
      run: slotXs,
      qbRun: lateral,
      scramble: lateral,
      sack: lateral,
      interception: lateral,
      kickoff: lateral,
      punt: lateral,
      completion: z.record(z.string(), z.record(z.string(), slotXs)),
    }),
    reach: z.strictObject(Object.fromEntries(REACH_KINDS.map((k) => [k, reach])) as Record<(typeof REACH_KINDS)[number], typeof reach>),
  })
  .superRefine((p, ctx) => {
    for (const r of PARTICIPANT_CONFIG_ROLES) if (!(r in p.roles)) ctx.addIssue({ code: "custom", message: `participants.json has no role ${r}` });
    for (const [k, s] of Object.entries(p.returnUnits)) {
      const n = Object.values(s).reduce((a, b) => a + (b ?? 0), 0);
      if (n !== 11) ctx.addIssue({ code: "custom", message: `return unit ${k} puts ${n} on the field` });
    }
    for (const [kind, unit] of Object.entries(p.receivingUnit)) if (!(unit in p.returnUnits)) ctx.addIssue({ code: "custom", message: `${kind} uses unknown return unit ${unit}` });
    for (const t of p.tilts) if (!(t.role in p.roles)) ctx.addIssue({ code: "custom", message: `tilt on unknown role ${t.role}` });
  });

/** Slot names in order from personnel counts (QB1, RB1, ...). */
function slotNames(s: Readonly<Partial<Record<string, number>>>): string[] {
  return POSITIONS.flatMap((pos) => Array.from({ length: s[pos] ?? 0 }, (_, i) => `${pos}${i + 1}`));
}

/**
 * participants.json on its own and against personnel.json: every slot any unit puts on the field
 * has an alignment (and no other slot has), every formation, run call and pass target has a ball
 * point, and every class weighted is one the kind can draw. Every problem names the file.
 */
export function parseParticipantsConfig(
  v: unknown,
  personnel: Pick<Personnel, "offense" | "kick" | "packages" | "presetPackage">,
  classes: Readonly<Record<"run" | "pass" | "punt" | "kickoff", readonly string[]>>,
): ParticipantsConfig {
  const r = participantsSchema.safeParse(v);
  const named = (message: string): string => (message.startsWith("participants.json") ? message : `participants.json: ${message}`);
  if (!r.success) throw new z.ZodError(r.error.issues.map((i) => ({ ...i, message: named(i.message) })));
  const p = r.data as unknown as ParticipantsConfig;
  const bad: { path: string[]; message: string }[] = [];
  const same = (path: string[], have: Readonly<Record<string, unknown>> | undefined, want: readonly string[]): void => {
    for (const k of want) if (have?.[k] === undefined) bad.push({ path, message: `participants.json ${path.join(".")} has no ${k}` });
    for (const k of Object.keys(have ?? {})) if (!want.includes(k)) bad.push({ path, message: `participants.json ${path.join(".")} has an unknown ${k}` });
  };
  const A = p.alignment;
  const B = p.ballPoint;
  for (const [g, units] of [["offense", personnel.offense], ["kick", personnel.kick], ["defense", personnel.packages]] as const) {
    same(["alignment", g], A[g], Object.keys(units));
    for (const [u, s] of Object.entries(units)) same(["alignment", g, u], A[g][u], slotNames(s));
  }
  // A package's only preset lines up as the package; where presets share one, each lists its own eleven.
  const sharing = Object.entries(personnel.presetPackage).filter(([, pkg]) => Object.values(personnel.presetPackage).filter((x) => x === pkg).length > 1);
  same(["alignment", "presetAlignment"], A.presetAlignment, sharing.map(([preset]) => preset));
  for (const [preset, pkg] of sharing) same(["alignment", "presetAlignment", preset], A.presetAlignment[preset], slotNames(personnel.packages[pkg] ?? {}));
  const drawn: Readonly<Record<ReachKind, readonly string[]>> = {
    insideRun: classes.run,
    outsideRun: classes.run,
    qbRun: classes.run,
    scramble: classes.pass,
    completion: classes.pass,
    return: [...classes.run, ...classes.pass],
    kickoff: classes.kickoff,
    punt: classes.punt,
  };
  for (const k of REACH_KINDS)
    for (const c of Object.keys(p.reach[k].positionWeights))
      if (c !== "*" && !drawn[k].includes(c)) bad.push({ path: ["reach", k, "positionWeights"], message: `participants.json reach.${k}.positionWeights has an unknown class ${c}` });
  for (const [kind, unit] of Object.entries(p.receivingUnit)) if (kind in personnel.kick) same(["alignment", "returnUnits", kind], A.returnUnits[kind], slotNames(p.returnUnits[unit] ?? {}));
  for (const [leaf, s] of Object.entries(p.roles["ballCarrier"]?.byLeaf ?? {})) {
    const back = Object.entries(s).some(([pos, v]) => pos !== "QB" && v > 0);
    if (back && !(leaf in p.reach)) bad.push({ path: ["reach"], message: `participants.json reach has no ${leaf}` });
  }
  const formations = Object.keys(personnel.offense);
  const targets = Object.keys(p.roles["target"]?.byLeaf ?? {});
  same(["ballPoint", "run"], B.run, Object.keys(p.roles["ballCarrier"]?.byLeaf ?? {}));
  same(["ballPoint", "strong"], B.strong, formations);
  same(["ballPoint", "completion"], B.completion, formations);
  const able = (pos: string): boolean => Object.values(p.roles["target"]?.byLeaf ?? {}).some((s) => ((s as Record<string, number>)[pos] ?? 0) > 0);
  for (const f of formations) {
    same(["ballPoint", "completion", f], B.completion[f], targets);
    const slots = slotNames(personnel.offense[f] ?? {}).filter((s) => able(s.replace(/\d+$/, "")));
    for (const leaf of targets) same(["ballPoint", "completion", f, leaf], B.completion[f]?.[leaf], slots);
  }
  if (bad.length > 0) throw new z.ZodError(bad.map((b) => ({ code: "custom" as const, path: b.path, message: b.message, input: undefined })));
  return p;
}

// ---------------------------------------------------------------- M2 F: standout plays

const standoutKindIds = ["breakawayRun", "bigCatch", "deepBall", "sack", "pick", "longKick"] as const;
export const standoutsSchema = z
  .strictObject({
    schemaVersion: z.literal(1),
    designed: z.literal(true),
    note: z.string().optional(),
    enabled: z.boolean(),
    threshold: z.number().int().min(0).max(99),
    kinds: z.array(
      z.strictObject({
        id: z.enum(standoutKindIds),
        role: z.enum(["ballCarrier", "target", "passer", "sacker", "interceptor", "kicker"]),
        positions: z.array(position).min(1),
        ratings: z.array(z.string().min(1)).min(1),
        family: z.enum(["run", "pass", "fieldGoal"]),
        class: z.string().min(1),
        leaves: z.array(z.string().min(1)).min(1).optional(),
        minDistance: z.number().int().positive().optional(),
        multiplier: z.number().min(1),
      }),
    ),
    centering: z.strictObject(Object.fromEntries(standoutKindIds.map((k) => [k, z.number().positive()])) as Record<(typeof standoutKindIds)[number], z.ZodNumber>),
  })
  .superRefine((s, ctx) => {
    const ids = s.kinds.map((k) => k.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", message: "a standout kind is listed twice" });
    const known = new Set<string>([...BASE_RATINGS, ...Object.values(POSITION_SKILLS).flat()]);
    for (const k of s.kinds) {
      for (const r of k.ratings) if (!known.has(r)) ctx.addIssue({ code: "custom", message: `standout kind ${k.id}: ${r} is not a rating (BASE_RATINGS or a position skill)` });
    }
    // At least one of a kind's positions must have one of its ratings. A position without any can
    // never be elite for the kind (the sack kind's LB: linebackers have no Pass Rush; DECISIONS, M2 F).
    for (const k of s.kinds) {
      const has = k.positions.some((pos) => k.ratings.some((r) => [...BASE_RATINGS, ...(POSITION_SKILLS[pos] as readonly string[])].includes(r)));
      if (!has) ctx.addIssue({ code: "custom", message: `${k.id}: none of ${k.positions.join(", ")} has any of ${k.ratings.join(", ")}` });
    }
  });

/** M2 F (code review): every standout kind's class is one of its family's classes (run, pass from the baseline; fieldGoal's good, miss, blocked). */
export function checkStandoutClasses(s: StandoutsConfig, scrimmage: Pick<BaselineScrimmage, "families">): StandoutsConfig {
  const classes: Record<string, readonly string[]> = { fieldGoal: ["good", "miss", "blocked"], ...Object.fromEntries(Object.entries(scrimmage.families).map(([f, d]) => [f, d.classes])) };
  const bad = s.kinds.filter((k) => !(classes[k.family] ?? []).includes(k.class));
  if (bad.length > 0) {
    throw new z.ZodError(bad.map((k) => ({ code: "custom" as const, path: ["kinds", s.kinds.indexOf(k), "class"], message: `standout kind ${k.id}: ${k.class} is not a ${k.family} class (${(classes[k.family] ?? []).join(", ") || "no such family"})`, input: k.class })));
  }
  return s;
}

// ---------------------------------------------------------------- M2 G: close calls

const closeCallKinds = ["completionToIncomplete", "fumbleToDown", "interceptionToIncomplete", "touchdownToShort", "spotLineToGain"] as const;
export const closeCallRatesSchema = z.looseObject({
  generated: z.literal(true),
  kinds: z.record(z.enum(closeCallKinds), z.looseObject({ reviewPer1000000: nonNeg.max(1_000_000), reversalPer10000: nonNeg.max(10_000) })),
});

export interface EngineFiles {
  readonly config: unknown;
  readonly scrimmage: unknown;
  readonly special: unknown;
  readonly penalties: unknown;
  readonly kickoff: unknown;
  readonly matchup: unknown;
  readonly personnel: unknown;
  readonly participants: unknown;
  readonly standouts: unknown;
  readonly closeCalls: unknown;
  readonly ratings: unknown;
  readonly distributions: unknown;
  readonly names: unknown;
  readonly why: unknown;
}

/** Validates every engine file. `rules` and `caller` come from their own parsers. */
export function parseEngineData(files: EngineFiles, rules: RuleSet, caller: CallerData): EngineData {
  const personnel = personnelSchema.parse(files.personnel) as unknown as Personnel;
  const scrimmage = baselineScrimmageSchema.parse(files.scrimmage) as unknown as BaselineScrimmage;
  const special = baselineSpecialSchema.parse(files.special) as unknown as BaselineSpecial;
  const kickoff = kickoffSchema.parse(files.kickoff) as unknown as KickoffTable;
  const classesOf = (family: string): readonly string[] => scrimmage.families[family]?.classes ?? [];
  return {
    rules,
    caller,
    config: engineConfigSchema.parse(files.config) as unknown as EngineConfig,
    scrimmage,
    special,
    penalties: baselinePenaltiesSchema.parse(files.penalties) as unknown as BaselinePenalties,
    kickoff,
    matchup: matchupCenteredSchema.parse(files.matchup) as unknown as MatchupCentered,
    personnel,
    participants: parseParticipantsConfig(files.participants, personnel, { run: classesOf("run"), pass: classesOf("pass"), punt: special.punts.classes, kickoff: kickoff.kickoff.classes }),
    closeCalls: closeCallRatesSchema.parse(files.closeCalls) as unknown as CloseCallRates,
    standouts: checkStandoutClasses(standoutsSchema.parse(files.standouts) as unknown as StandoutsConfig, scrimmage),
    ratings: ratingsSchema.parse(files.ratings) as unknown as RatingsConfig,
    distributions: distributionsSchema.parse(files.distributions) as unknown as Distributions,
    names: namesSchema.parse(files.names) as Names,
    why: whySchema.parse(files.why) as WhyTemplates,
  };
}
