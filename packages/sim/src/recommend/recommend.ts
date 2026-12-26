// The coordinator's advice on a pending call (M3 recommendations; mixed: fitted shares and values,
// designed weights, matchup table and styles). Plain data in, plain data out. It is never given the
// game's generator or the other team's call for this snap, so it can't be an oracle.

import type { Coordinator, CoordinatorRating, DefenseStyle, FactorEntry, OffenseStyle, PlayOption, RecommendCoach, RecommendData, RecommendedCall, Recommendation, Staff, StyleAxisId, StyleStep } from "../../../shared/src/recommend";
import type { CoachView, DecisionRequest, KickView, Situation } from "../../../shared/src/types";
import { PASS_PLAYS, RUN_PLAYS } from "../caller/offense";
import { blitzPresets } from "../coach/style";
import type { Team } from "../game/types";
import { defensePrior, offensePrior, type Opponent } from "./belief";
import { designFor, type DesignChoices } from "./designs";
import { createEdges, type Contributions } from "./edges";
import { coachStyleText, entry, explain, namesFrom, reasonOf, situationText, VALUE_FACTORS, type Evidence, type Explained, type Names, type OwnCall } from "./factors";
import type { TeamInput } from "./lineups";
import { misjudgment } from "./perceive";
import { confidence, isCloseCall, rank, timeScale, type Candidate, type Ranked } from "./score";
import { snapsOf, type ObservedPlay } from "./tendency";
import { createValuer, valueKit, type ValueKit } from "./values";

/** Everything that stays the same for a whole game. */
export interface RecommendKit {
  readonly data: RecommendData;
  readonly values: ValueKit;
  readonly names: Names;
}

/** `data.game` is the data the game is played with. `standouts` is whether it plays with standout plays. */
export function recommendKit(data: RecommendData, options: { readonly standouts: boolean }): RecommendKit {
  return { data, values: valueKit(data.game, options), names: namesFrom(data) };
}

export interface RecommendInput {
  readonly request: DecisionRequest;
  /** The state the request was asked in, as both sidelines see it. Before a scrimmage snap or a try `situation` and `view` are given, before a kickoff `kick` is. */
  readonly situation: Situation | null;
  readonly view: CoachView | null;
  readonly kick: KickView | null;
  /** The team being advised: `request.team`. */
  readonly mine: TeamInput & { readonly staff: Staff };
  readonly theirs: TeamInput & { readonly styles: { readonly offense: OffenseStyle; readonly defense: DefenseStyle } };
  /** Every scrimmage snap of this game so far, both teams' (observedPlays). The opponent's are picked out here. */
  readonly observed: readonly ObservedPlay[];
  readonly gameSeed: number;
  /** The game state's playCount. */
  readonly playCount: number;
  readonly designs?: DesignChoices;
}

const other = (t: Team): Team => (t === "home" ? "away" : "home");
const PASSES: ReadonlySet<string> = new Set(PASS_PLAYS);
const RUNS: ReadonlySet<string> = new Set(RUN_PLAYS);
const DEFENSE_SCREEN = /^defense\.(?!package$)/;

type PlayRequest = Extract<DecisionRequest, { kind: "offenseCall" | "defenseCall" | "try" }>;

/** One call that could be recommended, with what it takes to answer the request with it. */
interface PlayCandidate extends Candidate {
  readonly own: OwnCall;
  readonly call: RecommendedCall;
  readonly concept: string;
  readonly name: string;
  readonly path: readonly string[];
}

/** The answer that makes a run or pass on this request. */
function playPath(request: PlayRequest, play: string, formation: string): readonly string[] {
  const path = ["formation", formation, RUNS.has(play) ? "run" : "pass", play];
  return request.kind === "try" ? ["goForTwo", ...path] : path;
}

/** The answer that calls a preset: the screen it is on names the package. */
function presetPath(request: PlayRequest, preset: string): readonly string[] {
  const screen = request.screens.find((s) => DEFENSE_SCREEN.test(s.id) && s.options.some((o) => o.id === preset));
  if (screen === undefined) throw new RangeError(`no defense screen offers ${preset}`);
  return [screen.id.replace(DEFENSE_SCREEN, ""), preset];
}

interface Speaker {
  readonly coach: Coordinator;
  /** The style axis that favors some plays, and the plays it favors. */
  readonly axis: StyleAxisId;
  readonly step: StyleStep;
  favors(id: string): boolean;
}

function speakerFor(request: DecisionRequest, staff: Staff, data: RecommendData): Speaker {
  if (request.kind === "offenseCall" || request.kind === "try") return { coach: staff.offense, axis: "passLean", step: staff.offense.style.passLean, favors: (id) => PASSES.has(id) };
  const blitzes = blitzPresets(data.game.engine.caller.config);
  return { coach: staff.defense, axis: "blitzLean", step: staff.defense.style.blitzLean, favors: (id) => blitzes.has(id) };
}

interface PlayAdvice {
  readonly options: readonly PlayOption[];
  readonly closeCall: boolean;
}

function recommendPlays(kit: RecommendKit, input: RecommendInput, request: PlayRequest, situation: Situation, speaker: Speaker): PlayAdvice {
  const { data, names } = kit;
  const { mine, theirs } = input;
  const { config } = data;
  const advised = request.kind === "defenseCall" ? "defense" : "offense";
  const opponentTeam = other(request.team);
  const opponent: Opponent = advised === "offense" ? { side: "defense", style: theirs.styles.defense } : { side: "offense", style: theirs.styles.offense };
  const teams = advised === "offense" ? { offense: mine, defense: theirs } : { offense: theirs, defense: mine };
  const valuer = createValuer(kit.values, situation);
  const edges = createEdges({
    valuer,
    teams,
    opponent,
    observed: snapsOf(input.observed, opponentTeam, opponent.side),
    offenseTeam: advised === "offense" ? request.team : opponentTeam,
    scouting: speaker.coach.ratings.scouting,
    data,
  });

  // Every call real coaches make often enough here, in catalog order, that our players can line up in.
  const book = advised === "offense" ? offensePrior(situation, data) : defensePrior(situation, data);
  const judge = misjudgment(input.gameSeed, input.playCount, request.kind, speaker.coach.ratings.playCalling, config.error, book.length, VALUE_FACTORS.length);
  const candidates = book.flatMap((b, order): PlayCandidate[] => {
    if (b.p === 0 || b.p < config.minShare) return [];
    const own: OwnCall = b.formation === null ? { side: "defense", preset: b.call } : { side: "offense", call: { play: b.call, formation: b.formation } };
    const edge = own.side === "offense" ? edges.offense(own.call) : edges.defense(own.preset);
    if (!edge.ok) return [];
    return [
      {
        order,
        own,
        share: b.p,
        edges: VALUE_FACTORS.map((f, i) => judgedEdge(edge.contributions, f, judge.at(order, i))),
        steps: speaker.favors(b.call) ? speaker.step : 0,
        concept: b.call,
        ...(own.side === "defense"
          ? { call: { side: "defense", call: b.call }, name: names.preset(b.call), path: presetPath(request, b.call) }
          : {
              call: request.kind === "try" ? { side: "offense", call: "goForTwo", twoPointPlay: b.call, formation: own.call.formation } : { side: "offense", call: b.call, formation: own.call.formation },
              name: names.play(own.call),
              path: playPath(request, b.call, own.call.formation),
            }),
      },
    ];
  });
  if (candidates.length === 0) return { options: [], closeCall: false };

  const ranked = rank(candidates, config.weights.play, timeScale(situation, data.game.engine.caller, config), config);
  const perConcept = new Map<string, number>();
  const list = ranked.filter(({ candidate: { concept } }) => {
    const n = (perConcept.get(concept) ?? 0) + 1;
    perConcept.set(concept, n);
    return n <= config.maxPerConcept;
  });
  const top = candidates.reduce((a, c) => (c.share > a.share ? c : a));
  const evidence: Evidence = { valuer, edges, teams, opponent, data, names };
  const scores = list.map((r) => r.score);
  const options = list.slice(0, config.listSize).map((r, i): PlayOption => {
    const about = situationText(r.candidate.share, top.share, { id: top.path.join(" "), label: top.name });
    const factors = playFactors(r, about, evidence, speaker);
    const design = input.designs === undefined ? null : designFor(r.candidate.call, situation, input.designs);
    return {
      call: r.candidate.call,
      ...(design === null ? {} : { design }),
      path: r.candidate.path,
      share: r.candidate.share,
      score: r.score,
      confidence: confidence(r.score, scores.filter((_s, j) => j !== i), config),
      reason: reasonOf(factors, about),
      factors,
    };
  });
  return { options, closeCall: isCloseCall(scores.slice(0, config.listSize), config) };
}

const judgedEdge = (c: Contributions, f: (typeof VALUE_FACTORS)[number], error: number): number => (c[f] === 0 ? 0 : c[f] * error);

/** An option's factors, without the ones that add nothing. The most common call gains nothing by it, so its list has no situation; its `share` still says how common it is. */
function playFactors(r: Ranked<PlayCandidate>, situation: Explained, evidence: Evidence, speaker: Speaker): readonly FactorEntry[] {
  const { data } = evidence;
  const c = r.candidate;
  const out: FactorEntry[] = r.situation === 0 ? [] : [entry("situation", r.situation, situation, data)];
  VALUE_FACTORS.forEach((f, i) => {
    const contribution = r.edges[i] as number;
    if (contribution !== 0) out.push(entry(f, contribution, explain(f, c.own, evidence, contribution > 0), data));
  });
  if (r.style !== 0) out.push(entry("coachStyle", r.style, coachStyleText(speaker.coach, speaker.axis, speaker.step, data.reasons.words), data));
  return out;
}

const PLAY_KINDS: ReadonlySet<string> = new Set(["offenseCall", "defenseCall", "try"]);

/** The advice for a pending request, or null when the coordinator has nothing to say about its kind. */
export function recommend(kit: RecommendKit, input: RecommendInput): Recommendation | null {
  const { request, situation, mine } = input;
  if (!PLAY_KINDS.has(request.kind) || situation === null) return null;
  const speaker = speakerFor(request, mine.staff, kit.data);
  const { options, closeCall } = recommendPlays(kit, input, request as PlayRequest, situation, speaker);
  const judgedBy: CoordinatorRating = "playCalling";
  const coach: RecommendCoach = { ...speaker.coach, judgedBy };
  return { plays: options, closeCall, coach };
}

