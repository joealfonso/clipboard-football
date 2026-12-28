// Games through the worker Session with the coordinators' data loaded, asking for advice on every
// request. Shared by the advice and Home tests and their 200-game run in test/recommend.

import type { FactorEntry, Recommendation } from "@clipboard-football/shared";
import { loadClockSense } from "../../../scripts/game/clock-sense-layer";
import { loadGameData } from "../../../scripts/game/data";
import { loadRecommendData } from "../../../scripts/recommend/data";
import type { FromWorker, Matchup } from "../src/engine/protocol";
import { Session, prepare, type Prepared } from "../src/engine/session";
import type { DecisionRequest, Team } from "../src/engine/types";
import type { ReasonFacts } from "../src/ui/advice";
import { scriptedAnswer } from "./support";

const made = new Map<boolean, Prepared>();

/** The game's data with the recommender's. `styles`: AI teams call through their coordinators, as shipped, or not. */
export function advisedData(styles = true): Prepared {
  let p = made.get(styles);
  if (p === undefined) {
    const game = loadGameData();
    const { staff, config, reasons } = loadRecommendData(game);
    made.set(styles, (p = prepare(game, loadClockSense(), "test-data-hash", "test-code-hash", {}, null, { staff, config, reasons }, styles ? staff : null)));
  }
  return p;
}

export interface Advised {
  readonly request: DecisionRequest;
  readonly recommendation: Recommendation | null;
  readonly matchup: Matchup;
  readonly human: Team;
}

/** One scripted game, `see` called with the advice on every request. */
export function walkAdvised(seed: number, human: Team, see: (a: Advised) => void, styles = true): void {
  const out: FromWorker[] = [];
  const s = new Session(advisedData(styles), (m) => out.push(structuredClone(m)));
  s.handle({ t: "newGame", leagueSeed: 2026, seed, human });
  for (let guard = 0; guard < 6000; guard++) {
    const step = out.splice(0).find((m) => m.t === "step");
    if (step?.t !== "step") throw new Error(`seed ${seed}: no step`);
    const { request, matchup } = step;
    if (request === null) return;
    s.handle({ t: "recommend", seq: request.seq });
    const reply = out.splice(0)[0];
    if (reply?.t !== "recommendation") throw new Error(`seed ${seed}: ${reply?.t ?? "nothing"} for a recommend`);
    see({ request, recommendation: reply.recommendation, matchup, human });
    s.handle({ t: "answer", answer: scriptedAnswer(request, seed) });
  }
  throw new Error("the game never ended");
}

/** Every reason in a recommendation: each option's and each of its factors', and the clock's. */
export function reasonsOf(r: Recommendation): Recommendation["plays"][number]["reason"][] {
  const options = [...r.plays, ...(r.decision?.options ?? [])];
  return [...options.flatMap((o) => [o.reason, ...o.factors.map((f) => ({ factor: f.id, template: f.template, parts: f.parts }))]), ...(r.clock === null ? [] : [{ factor: "situation" as const, template: r.clock.template, parts: r.clock.parts }])];
}

export function factsOf({ matchup, human }: Advised, r: Recommendation): ReasonFacts {
  const other = human === "home" ? "away" : "home";
  return { reasons: advisedReasons(), rosters: { mine: matchup[human].pool.players, theirs: matchup[other].pool.players }, coach: r.coach };
}

export function advisedReasons(): ReasonFacts["reasons"] {
  const { recommend } = advisedData();
  if (recommend === null) throw new Error("no advice data");
  return recommend.reasons;
}

/** A pronoun that says a coordinator is a man or a woman (FS-23). */
export const GENDERED = /\b(he|him|his|himself|she|her|hers|herself)\b/i;

/** One Why sheet row's factors, in its order, as it shows them: a comparison (a share with a gap or another choice) is not said again when the one right before it gave the same facts and points the same way, whatever its words and size. */
export function saidOnce(row: readonly FactorEntry[]): FactorEntry[] {
  const facts = (f: FactorEntry): string => JSON.stringify([f.contribution > 0, ...Object.entries(f.parts).sort(([a], [b]) => (a < b ? -1 : 1))]);
  const compares = ({ parts }: FactorEntry): boolean => "share" in parts && ("gap" in parts || "rival" in parts);
  return row.filter((f, i) => i === 0 || !compares(f) || facts(f) !== facts(row[i - 1] as FactorEntry));
}
