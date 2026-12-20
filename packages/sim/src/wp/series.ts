// The post-game win probability series (docs/specs/m3-win-probability.md, Data contract): one start
// point, then one point per scrimmage snap. A point's situation is the state before its snap; its
// `wp` and `score` are the settled state after it: the play's after state, stepped past any try and
// kickoff that follow, to the next scrimmage state or the end of the game. So a touchdown's point
// carries the try's score and the WP at the receiving team's first snap; tries and kickoffs have no
// point of their own. The last point is terminal: 1000, 0 or 500 by the result.
//
// Pure: it reads the record's events and final result and nothing else; it never calls the engine,
// never touches the record and never feeds an outcome (WP10). Same record and model in, same series out.

import type { WinProbabilitySeries, WpModel, WpPoint, WpState } from "../../../shared/src/franchise";
import type { GameRecord, Snapshot } from "../loop/play";
import type { Team } from "../game/types";
import { toPermille, winProbability } from "./model";
import type { SeriesError, SeriesOptions, WpPlayEvent } from "./types";

export type SeriesResult = { readonly ok: true; readonly series: WinProbabilitySeries } | { readonly ok: false; readonly error: SeriesError };

const otherTeam = (t: Team): Team => (t === "home" ? "away" : "home");

/** How a record's clock maps to game time: read from the record, never hardcoded. */
export interface GameFrame {
  readonly regulationPeriods: number;
  /** Length of a regulation period: the opening toss's clock (newGame's state). */
  readonly periodSeconds: number;
  /** Length of each overtime period in the record, by period number: the largest clock seen in it. */
  readonly overtimeSeconds: ReadonlyMap<number, number>;
}

export function gameFrame(record: GameRecord): GameFrame {
  const first = record.events[0];
  const periodSeconds = first?.t === "toss" ? first.before.clock : Math.max(0, ...record.events.flatMap((e) => ("before" in e && e.before.period === 1 ? [e.before.clock] : [])));
  const otToss = record.events.find((e, i) => i > 0 && e.t === "toss");
  const regulationPeriods = otToss?.t === "toss" ? otToss.period - 1 : record.final.period;
  const overtimeSeconds = new Map<number, number>();
  for (const e of record.events) {
    if (e.t === "toss" || !("before" in e) || e.before.period <= regulationPeriods) continue;
    overtimeSeconds.set(e.before.period, Math.max(overtimeSeconds.get(e.before.period) ?? 0, e.before.clock));
  }
  return { regulationPeriods, periodSeconds, overtimeSeconds };
}

function periodLength(period: number, f: GameFrame): number {
  return period <= f.regulationPeriods ? f.periodSeconds : (f.overtimeSeconds.get(period) ?? 0);
}

/** Game seconds elapsed at a (period, clock), counting on into overtime. */
export function elapsedAt(period: number, clock: number, f: GameFrame): number {
  let t = 0;
  for (let p = 1; p < period; p++) t += periodLength(p, f);
  return t + periodLength(period, f) - clock;
}

/** A scrimmage snapshot as the model reads it, from the possessing team's view. */
export function stateOf(s: Snapshot, f: GameFrame, neutralSite: boolean): WpState {
  const pos = s.possession;
  const def = otherTeam(pos);
  const ot = s.period > f.regulationPeriods;
  return {
    margin: s.score[pos] - s.score[def],
    secs: ot ? s.clock : (f.regulationPeriods - s.period) * f.periodSeconds + s.clock,
    ot: ot ? 1 : 0,
    ydl: 100 - s.spot,
    down: s.down,
    dist: s.distance,
    pto: Math.max(0, s.timeouts[pos]),
    dto: Math.max(0, s.timeouts[def]),
    home: neutralSite ? 0 : pos === "home" ? 1 : -1,
  };
}

/** The home team's win probability at a scrimmage snapshot, unclamped. */
export function snapshotWinProbability(s: Snapshot, model: WpModel, f: GameFrame, neutralSite: boolean): number {
  const p = winProbability(stateOf(s, f, neutralSite), model);
  return s.possession === "home" ? p : 1 - p;
}

/** The start point's home WP: first and 10 at the fitted opening spot, 0 to 0, full time and timeouts, the average of the ball to home and to away. */
export function startWinProbability(model: WpModel, f: GameFrame, timeouts: { readonly home: number; readonly away: number }, neutralSite: boolean): number {
  const at = (pos: Team): number => {
    const def = otherTeam(pos);
    const p = winProbability(
      { margin: 0, secs: f.regulationPeriods * f.periodSeconds, ot: 0, ydl: 100 - model.openingSpot, down: 1, dist: 10, pto: timeouts[pos], dto: timeouts[def], home: neutralSite ? 0 : pos === "home" ? 1 : -1 },
      model,
    );
    return pos === "home" ? p : 1 - p;
  };
  return (at("home") + at("away")) / 2;
}

/** A try or kickoff that changed the score, named after the play's own line. */
function suffixOf(e: WpPlayEvent): string | null {
  const off = e.before.possession;
  const def = otherTeam(off);
  const gOff = e.after.score[off] - e.before.score[off];
  const gDef = e.after.score[def] - e.before.score[def];
  if (gOff === 0 && gDef === 0) return null;
  if (e.before.phase === "try") {
    if (gOff === 1) return "Kick good.";
    if (gOff === 2) return "Two-point try good.";
    if (gDef > 0) return "Defensive two-point return.";
    return null;
  }
  // A kickoff: `off` is the kicking team.
  if (gDef >= 6) return "Kickoff returned for a touchdown.";
  if (gOff >= 6) return "Kickoff recovered in the end zone for a touchdown.";
  return gOff > 0 ? "Safety on the kickoff." : "Safety on the kick return.";
}

interface Settled {
  readonly state: Snapshot;
  readonly suffixes: readonly string[];
}

/**
 * The settled state of a scrimmage play (spec "Settling"): the next scrimmage snap's state, the state
 * the fit reads, after any try, kickoff, overtime toss, timeout, run-off or end of period between the
 * two; or the final state when no snap follows. Each try or kickoff stepped past that changes the
 * score adds a suffix to the play's text.
 */
function settle(record: GameRecord, i: number): Settled {
  const events = record.events;
  const suffixes: string[] = [];
  for (let j = i + 1; j < events.length; j++) {
    const next = events[j] as GameRecord["events"][number];
    if (next.t !== "play") continue;
    if (next.before.phase === "scrimmage") return { state: next.before, suffixes };
    const sfx = suffixOf(next);
    if (sfx !== null) suffixes.push(sfx);
  }
  return { state: record.final, suffixes };
}

/**
 * The series of a final game record. `describe` writes each play's line (the app's game log text).
 * An error value, never a throw, for a record that is not final or has no scrimmage snap.
 */
export function winProbabilitySeries(record: GameRecord, model: WpModel, options: SeriesOptions): SeriesResult {
  const final = record.final;
  if (final.phase !== "final" || final.result === null) return { ok: false, error: "notFinal" };
  const first = record.events[0];
  if (first === undefined || first.t !== "toss") return { ok: false, error: "badRecord" };
  const f = gameFrame(record);
  const winner = final.result.winner;
  const result: WinProbabilitySeries["result"] = winner === null ? "tie" : winner;
  const terminal = winner === "home" ? 1000 : winner === "away" ? 0 : 500;
  const points: WpPoint[] = [
    {
      index: 0,
      kind: "start",
      elapsed: 0,
      period: 1,
      clock: f.periodSeconds,
      wp: toPermille(startWinProbability(model, f, first.before.timeouts, options.neutralSite), model),
      possession: null,
      down: 0,
      distance: 0,
      spot: 0,
      goalToGo: false,
      score: { home: 0, away: 0 },
      text: "Kickoff",
    },
  ];
  let lastSettled: Snapshot | null = null;
  const events = record.events;
  for (let i = 0; i < events.length; i++) {
    const e = events[i] as GameRecord["events"][number];
    if (e.t !== "play" || e.before.phase !== "scrimmage") continue;
    const { state, suffixes } = settle(record, i);
    const b = e.before;
    // A settled final state belongs to the last snap only (nothing is snapped after the game ends); its wp is set below.
    const wp = state.phase === "scrimmage" ? toPermille(snapshotWinProbability(state, model, f, options.neutralSite), model) : terminal;
    points.push({
      index: points.length,
      kind: "play",
      elapsed: elapsedAt(b.period, b.clock, f),
      period: b.period,
      clock: b.clock,
      wp,
      possession: b.possession,
      down: b.down,
      distance: b.distance,
      spot: b.spot,
      goalToGo: b.goalToGo,
      score: { home: state.score.home, away: state.score.away },
      text: [options.describe(e), ...suffixes].filter((s) => s !== "").join(" "),
    });
    lastSettled = state;
  }
  if (lastSettled === null) return { ok: false, error: "noSnaps" };
  const last = points[points.length - 1] as WpPoint;
  const end = { wp: terminal, score: { home: final.score.home, away: final.score.away } };
  // The last point is terminal. The last snap's settled state is always final (settle: no snap follows
  // it); were it not, one more point would carry the last play's data, as the spec asks.
  if (lastSettled.phase === "final") points[points.length - 1] = { ...last, ...end };
  else points.push({ ...last, index: points.length, ...end });
  return { ok: true, series: { version: 1, seed: record.seed, teams: { home: record.teams.home, away: record.teams.away }, neutralSite: options.neutralSite, result, points } };
}
