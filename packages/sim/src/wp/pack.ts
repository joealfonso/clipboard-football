// The stored form of a franchise game's series (SeasonResult.wp, version 2): the same series in
// columns, with no repeated keys and nothing that can be rebuilt (the start point but for its wp, each
// point's index, kind and elapsed). pack keeps a series only if unpack gives it back exactly.
// Pure: no DOM, no Rng.

import type { PackedWinProbability, StoredWinProbability, StoredWpUnavailable, WinProbabilitySeries, WpPoint } from "../../../shared/src/franchise";

const START_TEXT = "Kickoff";

/**
 * Seconds played at a clock reading. The frame is [period seconds, regulation periods, overtime
 * lengths...] and holds `period` (columnsAgree), so the loop is over the overtimes it lists.
 */
function elapsedOf(frame: readonly number[], period: number, clock: number): number {
  const regulation = frame[1] as number;
  let t = Math.min(period, regulation) * (frame[0] as number);
  for (let i = 0; i < period - regulation; i++) t += frame[2 + i] as number;
  return t - clock;
}

/** Whether a flat list of `size`-long entries has its places (each entry's first number) in order and inside the plays. */
function placesInOrder(list: readonly number[], size: number, plays: number): boolean {
  if (list.length % size !== 0) return false;
  let last = -1;
  for (let i = 0; i < list.length; i += size) {
    const at = list[i] as number;
    if (!(Number.isInteger(at) && at > last && at < plays)) return false;
    last = at;
  }
  return true;
}

/**
 * Whether the columns describe one game: a stored series comes from a save file, which loads with it
 * unchecked. The values themselves (a wp over 1000) are the worker's schema's to check.
 */
function columnsAgree(s: PackedWinProbability): boolean {
  if (![s.frame, s.wp, s.clock, s.period, s.distance, s.spot, s.goalToGo, s.score, s.text].every((c) => Array.isArray(c))) return false;
  if (typeof s.possession !== "string" || !/^[ha]*$/.test(s.possession) || typeof s.down !== "string") return false;
  const plays = s.clock.length;
  if (plays === 0 || s.wp.length !== plays + 1) return false;
  if ([s.possession, s.down, s.distance, s.spot, s.text].some((c) => c.length !== plays)) return false;
  if (!placesInOrder(s.period, 2, plays) || s.period[0] !== 0 || !placesInOrder(s.score, 3, plays) || !placesInOrder(s.goalToGo, 1, plays)) return false;
  if (s.frame.length < 2 || !Number.isInteger(s.frame[1])) return false;
  const lastPeriod = (s.frame[1] as number) + s.frame.length - 2;
  let period = 0;
  for (let i = 1; i < s.period.length; i += 2) {
    const p = s.period[i] as number;
    if (!(Number.isInteger(p) && p > period && p <= lastPeriod)) return false;
    period = p;
  }
  return true;
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * The packed form of a series, or null when it can't be packed without loss (a start point other than
 * the series builder's, or an elapsed the frame can't rebuild). `regulationPeriods` and
 * `periodSeconds` are the game's (gameFrame); overtime lengths are read from the points.
 */
export function packSeries(series: WinProbabilitySeries, regulationPeriods: number, periodSeconds: number): PackedWinProbability | null {
  const [start, ...plays] = series.points;
  if (start === undefined || plays.length === 0) return null;
  // Each overtime period's length, from its first play: elapsed = (the periods before) + length - clock.
  const otLengths: number[] = [];
  for (const p of plays) {
    const i = p.period - regulationPeriods - 1;
    if (i < otLengths.length) continue;
    if (i > otLengths.length) return null; // an overtime period with no snap: its length is not in the points
    otLengths.push(p.elapsed - (regulationPeriods * periodSeconds + otLengths.reduce((a, b) => a + b, 0)) + p.clock);
  }
  const period: number[] = [];
  const score: number[] = [];
  const goalToGo: number[] = [];
  let lastPeriod = 0;
  let lastScore = { home: 0, away: 0 };
  plays.forEach((p, i) => {
    if (p.period !== lastPeriod) period.push(i, p.period);
    if (p.score.home !== lastScore.home || p.score.away !== lastScore.away) score.push(i, p.score.home, p.score.away);
    if (p.goalToGo) goalToGo.push(i);
    lastPeriod = p.period;
    lastScore = p.score;
  });
  const packed: PackedWinProbability = {
    version: 2,
    neutralSite: series.neutralSite,
    frame: [periodSeconds, regulationPeriods, ...otLengths],
    wp: series.points.map((p) => p.wp),
    clock: plays.map((p) => p.clock),
    period,
    possession: plays.map((p) => (p.possession === "home" ? "h" : "a")).join(""),
    down: plays.map((p) => String(p.down)).join(""),
    distance: plays.map((p) => p.distance),
    spot: plays.map((p) => p.spot),
    goalToGo,
    score,
    text: plays.map((p) => p.text),
  };
  return sameJson(unpackPoints(packed), series.points) ? packed : null;
}

/** The points of a packed series, exactly as the series builder made them, or null when its columns don't agree. */
export function unpackPoints(s: PackedWinProbability): WpPoint[] | null {
  if (!columnsAgree(s)) return null;
  const periodSeconds = s.frame[0] as number;
  const points: WpPoint[] = [
    {
      index: 0,
      kind: "start",
      elapsed: 0,
      period: 1,
      clock: periodSeconds,
      wp: s.wp[0] as number,
      possession: null,
      down: 0,
      distance: 0,
      spot: 0,
      goalToGo: false,
      score: { home: 0, away: 0 },
      text: START_TEXT,
    },
  ];
  const g2g = new Set(s.goalToGo);
  let period = 1;
  let ps = 0;
  let score = { home: 0, away: 0 };
  let ss = 0;
  for (let i = 0; i < s.clock.length; i++) {
    if (s.period[ps] === i) {
      period = s.period[ps + 1] as number;
      ps += 2;
    }
    if (s.score[ss] === i) {
      score = { home: s.score[ss + 1] as number, away: s.score[ss + 2] as number };
      ss += 3;
    }
    const clock = s.clock[i] as number;
    points.push({
      index: i + 1,
      kind: "play",
      elapsed: elapsedOf(s.frame, period, clock),
      period,
      clock,
      wp: s.wp[i + 1] as number,
      possession: s.possession[i] === "h" ? "home" : "away",
      down: Number(s.down[i]),
      distance: s.distance[i] as number,
      spot: s.spot[i] as number,
      goalToGo: g2g.has(i),
      score,
      text: s.text[i] as string,
    });
  }
  return points;
}

/** The points of a stored series of either version, or null when it holds none or is of a version this build doesn't know. */
export function storedPoints(s: Exclude<StoredWinProbability, StoredWpUnavailable>): readonly WpPoint[] | null {
  switch (s.version) {
    case 1:
      return Array.isArray(s.points) ? s.points : null;
    case 2:
      return unpackPoints(s);
    default:
      return null;
  }
}
