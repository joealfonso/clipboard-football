// Reads two runs of one game, layer off and layer on, and says which rule of
// docs/specs/m2-ai-coach-clock.md explains the first point where they part, and whose it was.
// Written from the spec's rule table, not from the layer's code.

import type { GameEvent } from "@clipboard-football/sim";
import { averageCoachFor } from "../../sim/src/loop/league";
import type { GameSetup } from "../../sim/src/loop/play";
import type { GameData } from "../../shared/src/types";

export interface Parting {
  /** "none" when no rule of the spec explains it. */
  readonly rule: "R1" | "R2" | "R3" | "R4" | "R5" | "none";
  /** The team on offense where the games part. */
  readonly team: "home" | "away";
}

/** `setup` with the average coach (no layer) for both teams, or for one. */
export function withAverage(setup: GameSetup, data: GameData, sides: readonly ("home" | "away")[] = ["home", "away"]): GameSetup {
  const coach = averageCoachFor(data);
  return { ...setup, home: sides.includes("home") ? { ...setup.home, coach } : setup.home, away: sides.includes("away") ? { ...setup.away, coach } : setup.away };
}

export function parting(off: readonly GameEvent[], on: readonly GameEvent[]): Parting | null {
  let i = 0;
  while (i < off.length && i < on.length && JSON.stringify(off[i]) === JSON.stringify(on[i])) i++;
  if (i === off.length && i === on.length) return null;
  const toPlay = (events: readonly GameEvent[]) => {
    let j = i;
    while (j < events.length && events[j]?.t !== "play") j++;
    return { between: events.slice(i, j), play: events[j] as Extract<GameEvent, { t: "play" }> };
  };
  const a = toPlay(off);
  const b = toPlay(on);
  type Snap = Extract<GameEvent, { t: "play" }>["before"];
  const s = ((on[i] ?? off[i]) as { before: Snap }).before;
  const diff = (x: Snap): number => x.score[x.possession] - x.score[x.possession === "home" ? "away" : "home"];
  const range = (x: Snap): number => 100 - x.spot;
  const timeouts = (es: readonly GameEvent[]): number => es.filter((e) => e.t === "timeout" && e.side === "offense").length;
  const snap = b.play?.before ?? s;
  const was = a.play?.offense.call;
  const now = b.play?.offense.call;
  let rule: Parting["rule"] = "none";
  if (timeouts(b.between) > timeouts(a.between) && s.period >= 4 && diff(s) === 0 && range(s) <= 42) rule = "R2";
  else if (timeouts(b.between) < timeouts(a.between) && s.period === 2) rule = "R3";
  else if (snap.period === 4 && diff(snap) >= -3 && diff(snap) <= 0 && snap.clock <= 4 && range(snap) <= 42 && now === "fieldGoal" && was !== "fieldGoal") rule = "R1";
  else if (was === "kneel" && now !== "kneel" && s.period === 2 && range(s) <= 42) rule = "R4";
  else if (was === "kneel" && now !== "kneel" && s.period >= 4 && diff(s) >= 1 && diff(s) <= 8 && s.down === 4 && s.clock > 10) rule = "R5";
  return { rule, team: s.possession };
}
