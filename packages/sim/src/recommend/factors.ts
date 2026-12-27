// The facts and the words behind each factor of a play (M3 recommendations). Every entry hands over a
// template id, typed parts and the numbers they came from. The words live in data/recommend/reasons.json.

import type {
  Absence,
  Coordinator,
  FactorDetails,
  FactorEntry,
  OptionReason,
  PlayAndFormation,
  ReasonPart,
  ReasonsConfig,
  ReasonText,
  RecommendData,
  RecommendFactor,
  StyleAxisId,
  StyleStep,
  Whose,
} from "../../../shared/src/recommend";
import { FACTOR_LABELS, STYLE_STEPS } from "../../../shared/src/recommend";
import type { Slots, TeamPool } from "../../../shared/src/engine";
import type { Edges, ValueFactor } from "./edges";
import type { Opponent } from "./belief";
import { onField } from "../engine/players";
import type { Matchup } from "./lineups";
import { availablePool, canField } from "./lineups";
import { namedPlayer, personnelRows, rowText } from "./personnel";
import { strength } from "./score";
import type { ExpectedValue, Valuer } from "./values";

/** The value factors in the order they build on each other, which is also the order a play's factors are listed in. */
export const VALUE_FACTORS: readonly ValueFactor[] = ["matchup", "opponentStyle", "opponentTendency", "personnel", "availability"];

/** One factor's facts and words, before its contribution is known. */
export type Explained = ReasonText & { readonly details: FactorDetails };

export function label(id: string, words: string): ReasonPart {
  return { type: "label", id, label: words };
}

export function entry(id: RecommendFactor, contribution: number, what: Explained, data: RecommendData): FactorEntry {
  return { id, label: FACTOR_LABELS[id], contribution, strength: strength(contribution, data.config), ...what };
}

/** The factor that helps most says why. When none helps, the situation does, even when it adds nothing and so is not in the list. */
export function reasonOf(factors: readonly FactorEntry[], situation: ReasonText): OptionReason {
  let best: { readonly id: RecommendFactor } & ReasonText = { ...situation, id: "situation" };
  let most = 0;
  for (const f of factors) {
    if (f.contribution <= most) continue;
    best = f;
    most = f.contribution;
  }
  return { factor: best.id, template: best.template, parts: best.parts };
}

// ---------------------------------------------------------------- names

export interface Names {
  /** An offense's call in the middle of a sentence: "a short pass from shotgun". */
  play(call: PlayAndFormation): string;
  leaf(play: string): string;
  preset(id: string): string;
  /** A formation or package. */
  unit(id: string): string;
}

const uncapped = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** The game's own words for calls: data/engine/why.json for plays and units, the catalog for defenses. */
export function namesFrom(data: RecommendData): Names {
  const labels = data.game.engine.why.labels;
  const presets = new Map(data.game.engine.caller.catalog.screens.flatMap((s) => s.choices.map((c) => [c.id, c.label] as const)));
  const leaf = (id: string): string => uncapped(labels[id] ?? id);
  const unit = (id: string): string => uncapped(labels[id] ?? id);
  return { leaf, unit, play: (c) => `${leaf(c.play)} from ${unit(c.formation)}`, preset: (id) => presets.get(id) ?? id };
}

// ---------------------------------------------------------------- the situation and the opponent

export function situationText(share: number, topShare: number, top: { readonly id: string; readonly label: string }): Explained {
  const details = { kind: "situation" as const, share, topShare };
  return share === topShare ? { template: "situation.top", parts: {}, details } : { template: "situation.other", parts: { top: label(top.id, top.label) }, details };
}

/** One option of the side being advised: an offense's play or a defense's preset. */
export type OwnCall = { readonly side: "offense"; readonly call: PlayAndFormation } | { readonly side: "defense"; readonly preset: string };

/** A believed opposing call with the pair of calls it makes with ours. */
interface Facing {
  readonly call: PlayAndFormation;
  readonly preset: string;
  readonly theirs: string;
  readonly p: number;
}

/** The opposing calls the belief holds that `at` lets them field, their chances summing to 1. */
function facing(own: OwnCall, belief: Edges["beliefs"]["base"], at: ExpectedValue): readonly Facing[] {
  const can = belief.filter((b) => b.p > 0 && (own.side === "offense" ? at.canField(null, b.call) : at.canField(b.formation, null)));
  const total = can.reduce((a, b) => a + b.p, 0);
  return can.map((b) => {
    const pair = own.side === "offense" ? { call: own.call, preset: b.call } : { call: { play: b.call, formation: b.formation as string }, preset: own.preset };
    return { ...pair, theirs: b.call, p: b.p / total };
  });
}

function matchupText(own: OwnCall, valuer: Valuer, edges: Edges, names: Names, up: boolean): Explained {
  const sign = own.side === "offense" ? 1 : -1;
  const by = new Map<string, { share: number; points: number }>();
  for (const f of facing(own, edges.beliefs.base, edges.average)) {
    const points = sign * f.p * (edges.average.value(f.call, f.preset) - valuer.baseline(f.call));
    const at = by.get(f.theirs) ?? { share: 0, points: 0 };
    by.set(f.theirs, { share: at.share + f.p, points: at.points + points });
  }
  const against = [...by].map(([call, x]) => ({ call, ...x })).sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
  const most = against.find((x) => (up ? x.points > 0 : x.points < 0)) ?? (against[0] as (typeof against)[number]);
  const theirs = label(most.call, own.side === "offense" ? names.preset(most.call) : names.leaf(most.call));
  return { template: up ? "matchup.good" : "matchup.bad", parts: { theirs }, details: { kind: "matchup", against } };
}

/** An axis and step in words, for a coordinator who has a lean. */
export function leanPart(axis: StyleAxisId, step: StyleStep, words: ReasonsConfig["words"]): ReasonPart {
  return label(`${axis}:${step}`, words.styles[axis][STYLE_STEPS.indexOf(step)] as string);
}

function styleText(opponent: Opponent, down: number, words: ReasonsConfig["words"]): Explained {
  const all: { axis: StyleAxisId; step: StyleStep }[] =
    opponent.side === "defense" ? [{ axis: "blitzLean", step: opponent.style.blitzLean }] : [{ axis: "passLean", step: opponent.style.passLean }, ...(down === 4 ? [{ axis: "fourthDown" as const, step: opponent.style.fourthDown }] : [])];
  const steps = all.filter((x) => x.step !== 0);
  const first = steps[0] ?? (all[0] as (typeof all)[number]);
  return { template: "opponentStyle.lean", parts: { lean: leanPart(first.axis, first.step, words) }, details: { kind: "opponentStyle", steps } };
}

function tendencyText(edges: Edges, opponent: Opponent, data: RecommendData): Explained {
  const seen = edges.beliefs.tendencies;
  const snaps = seen.reduce((a, t) => a + t.n, 0);
  const groups = seen.map((t) => ({ group: t.group, called: t.n, expected: t.e }));
  const far = [...groups].sort((a, b) => Math.abs(b.called - b.expected) - Math.abs(a.called - a.expected))[0] as (typeof groups)[number];
  const classId = (seen[0] as (typeof seen)[number]).classId;
  return {
    template: "opponentTendency.count",
    parts: {
      situation: label(classId, data.config.classes.find((c) => c.id === classId)?.label ?? classId),
      group: label(far.group, uncapped(data.config.groups[opponent.side].find((g) => g.id === far.group)?.label ?? far.group)),
      called: { type: "count", value: far.called },
      snaps: { type: "count", value: snaps },
      expected: { type: "about", value: far.expected },
    },
    details: { kind: "opponentTendency", classId, snaps, groups },
  };
}

// ---------------------------------------------------------------- the players

function personnelText(own: OwnCall, valuer: Valuer, edges: Edges, out: ReadonlySet<string>, words: ReasonsConfig["words"], up: boolean): Explained {
  const sign = own.side === "offense" ? 1 : -1;
  // The pair where the players count for most in the direction the whole factor goes.
  let best: { f: Facing; gain: number } | null = null;
  for (const f of facing(own, edges.beliefs.observed, edges.everyone)) {
    const gain = f.p * sign * (edges.everyone.value(f.call, f.preset) - edges.average.value(f.call, f.preset));
    if (best === null || (up ? gain > best.gain : gain < best.gain)) best = { f, gain };
  }
  const { f } = best as { f: Facing };
  const rows = personnelRows(valuer, edges.everyone, f.call, f.preset, own.side, out);
  const said = rows.filter((r) => (up ? r.points > 0 : r.points < 0)).map((r) => rowText(r, words));
  const text = said.find((t) => t !== null) ?? { template: up ? ("personnel.better" as const) : ("personnel.worse" as const), parts: {} };
  return { ...text, details: { kind: "personnel", call: f.call, preset: f.preset, rows } };
}

/** Who is missing from one unit and who takes the place; with no `in` when the unit can't be filled. */
function missing(pool: TeamPool, today: TeamPool, slots: Slots, unit: string, side: Whose): Absence[] {
  if (!canField(pool, slots)) return [];
  const full = onField(pool, slots, unit);
  const filled = canField(today, slots);
  const now = filled ? onField(today, slots, unit) : null;
  return Object.entries(full).flatMap(([position, usual]) => {
    const playing = now?.[position] ?? [];
    const gone = usual.filter((p) => !today.players.includes(p));
    const came = playing.filter((p) => !usual.includes(p));
    return gone.map((p, i) => ({ out: namedPlayer(p, side), in: came[i] === undefined ? null : namedPlayer(came[i], side), unit }));
  });
}

function availabilityText(own: OwnCall, edges: Edges, teams: Matchup, data: RecommendData, names: Names, up: boolean): Explained {
  const { personnel } = data.game.engine;
  const other = own.side === "offense" ? "defense" : "offense";
  const units = (side: "offense" | "defense", ids: Iterable<string>, whose: Whose): Absence[] => {
    const team = teams[side];
    const today = availablePool(team);
    return [...new Set(ids)].flatMap((id) => missing(team.pool, today, (side === "offense" ? personnel.offense : personnel.packages)[id] as Slots, id, whose));
  };
  const packageOf = (preset: string): string => personnel.presetPackage[preset] as string;
  const expected = edges.beliefs.observed.filter((b) => b.p > 0).map((b) => (own.side === "offense" ? packageOf(b.call) : (b.formation as string)));
  const mine = units(own.side, [own.side === "offense" ? own.call.formation : packageOf(own.preset)], "mine");
  const theirs = units(other, expected, "theirs");
  // An absence helps when it is theirs and hurts when it is ours, so that side is named first. One with a stand-in before one without.
  const all = up ? [...theirs, ...mine] : [...mine, ...theirs];
  const absences = [...all.filter((a) => a.in !== null), ...all.filter((a) => a.in === null)].filter((a, i, xs) => xs.findIndex((b) => b.out.id === a.out.id && b.in?.id === a.in?.id && b.unit === a.unit) === i);
  const first = absences.find((a) => a.in !== null && a.out.side === all[0]?.out.side) ?? (absences[0] as Absence);
  const out: ReasonPart = { type: "player", player: first.out };
  const details = { kind: "availability" as const, absences };
  if (first.in === null) return { template: "availability.unitLost", parts: { out, unit: label(first.unit, names.unit(first.unit)) }, details };
  return { template: "availability.replaced", parts: { out, in: { type: "player", player: first.in } }, details };
}

export function coachStyleText(coach: Coordinator, axis: StyleAxisId, step: StyleStep, words: ReasonsConfig["words"]): Explained {
  return { template: "coachStyle.lean", parts: { coach: label(coach.role, coach.name), lean: leanPart(axis, step, words) }, details: { kind: "coachStyle", axis, step } };
}

/** What every value factor of one option rests on. */
export interface Evidence {
  readonly valuer: Valuer;
  readonly edges: Edges;
  readonly teams: Matchup;
  readonly opponent: Opponent;
  readonly data: RecommendData;
  readonly names: Names;
}

/** The facts and words of one value factor. `up` is whether it helps. */
export function explain(factor: ValueFactor, own: OwnCall, { valuer, edges, teams, opponent, data, names }: Evidence, up: boolean): Explained {
  const words = data.reasons.words;
  switch (factor) {
    case "matchup":
      return matchupText(own, valuer, edges, names, up);
    case "opponentStyle":
      return styleText(opponent, valuer.situation.down, words);
    case "opponentTendency":
      return tendencyText(edges, opponent, data);
    case "personnel":
      return personnelText(own, valuer, edges, new Set([...(teams.offense.unavailable ?? []), ...(teams.defense.unavailable ?? [])]), words, up);
    case "availability":
      return availabilityText(own, edges, teams, data, names, up);
  }
}

