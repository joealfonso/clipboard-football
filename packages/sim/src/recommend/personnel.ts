// What the players on the field change about a call, row by row (M3 recommendations; designed, from
// data/players/ratings.json and data/engine/standouts.json). A row is one rating effect or one standout
// kind the engine applies to this call against that call, with the points it is worth. The rows of a pair
// add up to the whole difference the players make there, so the biggest row is the honest reason.
//
// The engine compares position groups, never one man against another, so a row says which groups and who
// leads them (docs/specs/m3-m4-reconciliation.md CR7). A standout kind with nobody to stand out still
// moves its class, by the centering alone. It gets a row of its own with no player in it.

import type { Player, Position, StandoutKind } from "../../../shared/src/engine";
import type { NamedPlayer, ReasonsConfig, ReasonText, Whose } from "../../../shared/src/recommend";
import type { Field, Means } from "../engine/effects";
import type { ScrimmageCall } from "./odds";
import type { ExpectedValue, OnField, Valuer } from "./values";

/** A player and the card rating that counts here. */
export interface LeadPlayer extends NamedPlayer {
  readonly rating: string;
  readonly value: number;
}

/** One rating the effect reads from one position group, averaged over the group as its cards show it. */
export interface RatingGroup {
  readonly position: Position;
  readonly rating: string;
  readonly average: number;
}

interface RowBase {
  readonly id: string;
  /** The classes it makes more or less likely, and by how much. */
  readonly classes: readonly string[];
  readonly multiplier: number;
  /** Expected points for the side being advised. Positive helps it. */
  readonly points: number;
}
export type PersonnelRow =
  | (RowBase & { readonly kind: "effect"; readonly label: string; readonly groups: Readonly<Record<Whose, readonly RatingGroup[]>>; readonly leaders: Readonly<Record<Whose, LeadPlayer | null>> })
  | (RowBase & { readonly kind: "standout"; readonly players: readonly LeadPlayer[] })
  /** Nobody on `side` stands out for this kind. */
  | (RowBase & { readonly kind: "noStandout"; readonly side: Whose });

/** The players' part in one call against one opposing call. */
export interface PersonnelDetails {
  readonly call: ScrimmageCall;
  readonly preset: string;
  /** Biggest first. */
  readonly rows: readonly PersonnelRow[];
}

const OFFENSE_ROLES: ReadonlySet<StandoutKind["role"]> = new Set(["ballCarrier", "target", "kicker"]);
const FLAT = 1e-12;

const valueOf = (p: Player, rating: string): number => (p.ratings as Readonly<Record<string, number>>)[rating] ?? p.skills[rating] ?? 0;

export function namedPlayer(p: Player, side: Whose): NamedPlayer {
  return { side, id: p.id, name: p.name, number: p.number, position: p.position };
}

interface Input {
  readonly side: "offense" | "defense";
  readonly position: string;
  readonly rating: string;
  readonly coef: number;
}

/** The on-field player whose rating counts most in his own group's favor: how far above the league it is, times its weight. */
function leader(field: Field, inputs: readonly Input[], on: OnField, means: Means, side: Whose, out: ReadonlySet<string>): LeadPlayer | null {
  let best: { pull: number; player: LeadPlayer } | null = null;
  for (const i of inputs) {
    const group = field[i.position] ?? [];
    for (const p of group) {
      if (out.has(p.id)) continue;
      const pull = (Math.abs(i.coef) * (valueOf(p, i.rating) - (means[i.position]?.[i.rating] ?? 0))) / group.length;
      if (best === null || pull > best.pull) best = { pull, player: { ...namedPlayer(p, side), rating: i.rating, value: valueOf(on.card(p), i.rating) } };
    }
  }
  return best?.player ?? null;
}

function groupsOf(field: Field, inputs: readonly Input[], on: OnField): RatingGroup[] {
  return inputs.flatMap((i) => {
    const group = field[i.position] ?? [];
    if (group.length === 0) return [];
    return [{ position: i.position as Position, rating: i.rating, average: group.reduce((a, p) => a + valueOf(on.card(p), i.rating), 0) / group.length }];
  });
}

/**
 * The rows for `call` against `preset`, with the players `at` puts on the field. `advised` is the side
 * being advised. `out` holds players who can't play today: they may count in the numbers (full strength)
 * but are never named.
 *
 * The points: with p the class shares without players, f a class's player factor and v its value above
 * the call's mean, the players are worth sum(p (f - 1) v) / sum(p f). A class's part is split over its
 * rows by the log of their multipliers.
 */
export function personnelRows(valuer: Valuer, at: ExpectedValue, call: ScrimmageCall, preset: string, advised: "offense" | "defense", out: ReadonlySet<string> = new Set()): readonly PersonnelRow[] {
  const on = at.players(call, preset);
  if (on === null) return [];
  const p = valuer.against(null).odds(call, preset);
  const v = valuer.classValues(call);
  const kit = valuer.kit.odds;
  const classes = kit.engine.scrimmage.families[kit.familyOf[call.play] as string]?.classes ?? [];
  const mean = p.reduce((a, x, k) => a + x * (v[k] as number), 0);
  const factor = p.map((_x, k) => (on.factors.byRating[k] as number) * (on.factors.byStandout[k] as number));
  const total = p.reduce((a, x, k) => a + x * (factor[k] as number), 0);
  const sign = advised === "offense" ? 1 : -1;
  const pointsOf = (k: number, multiplier: number): number => {
    const f = factor[k] as number;
    const perLog = Math.abs(f - 1) < FLAT ? 1 : (f - 1) / Math.log(f);
    return (sign * ((p[k] as number) * perLog * ((v[k] as number) - mean) * Math.log(multiplier))) / total;
  };
  const whose = (side: "offense" | "defense"): Whose => (side === advised ? "mine" : "theirs");
  const names = (ks: readonly number[]): string[] => ks.map((k) => classes[k] as string);

  const rows: PersonnelRow[] = [];
  for (const { effect, classes: ks, multiplier } of on.factors.effects) {
    const side = (s: "offense" | "defense") => {
      const inputs = effect.inputs.filter((i) => i.side === s);
      const field = on[s];
      return { groups: groupsOf(field, inputs, on), leader: leader(field, inputs, on, kit.means, whose(s), out) };
    };
    const o = side("offense");
    const d = side("defense");
    const [mine, theirs] = advised === "offense" ? [o, d] : [d, o];
    rows.push({
      kind: "effect",
      id: effect.id,
      label: effect.label,
      classes: names(ks),
      multiplier,
      points: ks.reduce((a, k) => a + pointsOf(k, multiplier), 0),
      groups: { mine: mine.groups, theirs: theirs.groups },
      leaders: { mine: mine.leader, theirs: theirs.leader },
    });
  }
  for (const { applied, classIndex } of on.factors.standouts) {
    if (applied.factor === 1) continue;
    const base = { id: applied.kind.id, classes: names([classIndex]), multiplier: applied.factor, points: pointsOf(classIndex, applied.factor) };
    const side = whose(OFFENSE_ROLES.has(applied.kind.role) ? "offense" : "defense");
    if (applied.elites.length === 0) rows.push({ kind: "noStandout", ...base, side });
    else rows.push({ kind: "standout", ...base, players: applied.elites.filter((e) => !out.has(e.player.id)).map((e) => ({ ...namedPlayer(e.player, side), rating: e.rating, value: e.value })) });
  }
  return rows.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
}

const distinct = (groups: readonly RatingGroup[]): Position[] => [...new Set(groups.map((g) => g.position))];

/** The template and parts that say what a row says, and nothing about a player who isn't there. Null when it has nothing safe to say. */
export function rowText(row: PersonnelRow, words: ReasonsConfig["words"]): ReasonText | null {
  const rated = (p: LeadPlayer) => ({ type: "rating" as const, player: { side: p.side, id: p.id, name: p.name, number: p.number, position: p.position }, rating: p.rating, label: words.ratings[p.rating] ?? p.rating, value: p.value });
  if (row.kind === "noStandout") return { template: `personnel.none.${row.id as StandoutKind["id"]}`, parts: { whose: { type: "label", id: row.side, label: words.side[row.side] } } };
  if (row.kind === "standout") {
    const star = row.players[0];
    return star === undefined ? null : { template: "personnel.standout", parts: { star: rated(star) } };
  }
  const up: Whose = row.points >= 0 ? "mine" : "theirs";
  const down: Whose = up === "mine" ? "theirs" : "mine";
  const strong = distinct(row.groups[up]);
  const weak = distinct(row.groups[down]);
  const lead = row.leaders[up];
  if (strong.length === 0) return weak.length === 0 ? null : { template: "personnel.weakSpot", parts: { weak: { type: "positions", side: down, positions: weak } } };
  if (lead === null) return null;
  const parts = { strong: { type: "positions" as const, side: up, positions: strong }, leader: rated(lead) };
  return weak.length === 0 ? { template: "personnel.edgeAlone", parts } : { template: "personnel.edge", parts: { ...parts, weak: { type: "positions", side: down, positions: weak } } };
}
