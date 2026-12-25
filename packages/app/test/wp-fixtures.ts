// Fixture win probability series for the post-game chart's tests (docs/specs/m3-win-probability.md,
// Data contract). Hand-scripted, not a model: each fixture names its scoring plays and a few wp
// keyframes, and the points in between are filled with a small fixed wiggle so the line has texture.
// About 150 points each, as the contract's games run: a close game with a lead change, an overtime
// win, a blowout that rides the clamps, a regular-season overtime tie, a series with no play text,
// the worker's unavailable replies and each malformed series the chart must refuse.

import type { WinProbabilityReply, WinProbabilitySeries, WpPoint } from "@clipboard-football/shared";

type Side = "home" | "away";

interface Script {
  /** Plays in each period: four for regulation, a fifth for overtime. */
  readonly periods: readonly number[];
  /** [play index, team, points]: the score after that play. */
  readonly scoring: readonly (readonly [number, Side, number])[];
  /** [point index, wp]: keyframes; the start point's wp is the first. */
  readonly wpKeys: readonly (readonly [number, number])[];
  readonly result: "home" | "away" | "tie";
  /** No play text on every `noTextEvery`th play (the storage fallback, chart spec WPC14). */
  readonly noTextEvery?: number;
}

const PERIOD_SECONDS = 900;
const OT_SECONDS = 600;
const NAMES = ["J. Rowan", "D. Pike", "M. Vale", "T. Okafor", "R. Linde", "C. Abara"];

function interp(keys: Script["wpKeys"], i: number): number {
  let a = keys[0] as readonly [number, number];
  for (const k of keys) {
    if (k[0] <= i) a = k;
  }
  const b = keys.find((k) => k[0] >= i) ?? a;
  if (b[0] === a[0]) return a[1];
  return a[1] + ((b[1] - a[1]) * (i - a[0])) / (b[0] - a[0]);
}

function build(s: Script): WinProbabilitySeries {
  const n = s.periods.reduce((x, y) => x + y, 0);
  const points: WpPoint[] = [];
  const score = { home: 0, away: 0 };
  points.push({ index: 0, kind: "start", elapsed: 0, period: 1, clock: PERIOD_SECONDS, wp: s.wpKeys[0]?.[1] ?? 500, possession: null, down: 0, distance: 0, spot: 0, goalToGo: false, score: { ...score }, text: "Kickoff" });
  let i = 0;
  let elapsed = 0;
  s.periods.forEach((count, k) => {
    const period = k + 1;
    const len = period > 4 ? OT_SECONDS : PERIOD_SECONDS;
    for (let j = 0; j < count; j++) {
      i++;
      const clock = Math.round(len - (j * len) / count);
      const possession: Side = Math.floor((i - 1) / 6) % 2 === 0 ? "home" : "away";
      const down = ((i - 1) % 4) + 1;
      const spot = 20 + ((i * 7) % 76);
      const goalToGo = spot >= 90;
      const distance = goalToGo ? 100 - spot : 10 - ((i * 3) % 9);
      const scored = s.scoring.filter(([at]) => at === i);
      for (const [, team, pts] of scored) score[team] += pts;
      const last = i === n;
      const raw = interp(s.wpKeys, i) + ((i * 37) % 11) - 5;
      const wp = last ? (s.result === "home" ? 1000 : s.result === "away" ? 0 : 500) : Math.max(1, Math.min(999, Math.round(raw)));
      const who = NAMES[i % NAMES.length] as string;
      const text = s.noTextEvery !== undefined && i % s.noTextEvery === 0 ? "" : scored.length > 0 ? `${who} ${scored[0]?.[2] === 3 ? "field goal is good" : "touchdown"}. ${scored[0]?.[2] === 7 ? "Kick good." : ""}`.trim() : i % 3 === 0 ? `${who} pass complete for ${(i % 17) + 2} yards.` : `${who} run for ${(i % 7) - 1} yards.`;
      points.push({ index: i, kind: "play", elapsed: Math.round(elapsed + (len - clock)), period, clock, wp, possession, down, distance, spot, goalToGo, score: { ...score }, text });
    }
    elapsed += len;
  });
  return { version: 1, seed: 4242, teams: { home: "Herons", away: "Lanterns" }, neutralSite: false, result: s.result, points };
}

/** 150 plays, the Herons (home) trail by 10 in the 4th and win 24 to 17: a lead change and a comeback. */
export const CLOSE = build({
  periods: [36, 34, 38, 42],
  scoring: [
    [20, "home", 7],
    [45, "away", 7],
    [70, "away", 3],
    [100, "away", 7],
    [120, "home", 7],
    [140, "home", 3],
    [148, "home", 7],
  ],
  wpKeys: [
    [0, 560],
    [20, 700],
    [45, 520],
    [70, 420],
    [100, 200],
    [120, 380],
    [140, 520],
    [148, 880],
    [150, 1000],
  ],
  result: "home",
});

/** 152 plays, level 24 to 24 after regulation, the Herons win on a field goal in overtime. */
export const OVERTIME = build({
  periods: [35, 35, 35, 35, 12],
  scoring: [
    [15, "away", 7],
    [50, "home", 7],
    [80, "home", 3],
    [95, "away", 7],
    [110, "home", 7],
    [125, "away", 3],
    [139, "home", 7],
    [130, "away", 7],
    [152, "home", 3],
  ],
  wpKeys: [
    [0, 555],
    [15, 420],
    [50, 540],
    [95, 450],
    [110, 600],
    [130, 400],
    [139, 560],
    [140, 500],
    [151, 640],
    [152, 1000],
  ],
  result: "home",
});

/** 132 plays, the Lanterns (away) win 38 to 3: the line rides the bottom clamp from the 3rd quarter. */
export const BLOWOUT = build({
  periods: [33, 33, 33, 33],
  scoring: [
    [8, "away", 7],
    [22, "home", 3],
    [30, "away", 7],
    [55, "away", 7],
    [70, "away", 7],
    [95, "away", 3],
    [118, "away", 7],
  ],
  wpKeys: [
    [0, 560],
    [8, 400],
    [30, 180],
    [55, 60],
    [70, 12],
    [95, 3],
    [131, 1],
    [132, 0],
  ],
  result: "away",
});

/** 154 plays, 17 to 17 after a regular-season overtime: the line ends on the midline. */
export const TIE = build({
  periods: [36, 36, 36, 36, 10],
  scoring: [
    [12, "home", 7],
    [40, "away", 7],
    [75, "away", 3],
    [100, "home", 3],
    [118, "home", 7],
    [140, "away", 7],
  ],
  wpKeys: [
    [0, 540],
    [12, 650],
    [40, 520],
    [75, 430],
    [100, 500],
    [118, 700],
    [140, 520],
    [153, 500],
    [154, 500],
  ],
  result: "tie",
});

/** CLOSE with no play text on every fifth play (the model spec's storage fallback). */
export const NO_TEXT = build({
  periods: [36, 34, 38, 42],
  scoring: [
    [20, "home", 7],
    [45, "away", 7],
    [70, "away", 3],
    [100, "away", 7],
    [120, "home", 7],
    [140, "home", 3],
    [148, "home", 7],
  ],
  wpKeys: [
    [0, 560],
    [100, 200],
    [148, 880],
    [150, 1000],
  ],
  result: "home",
  noTextEvery: 5,
});

/** The final score each fixture ends at, as the Final screen or the box score shows it. */
export const FINAL = (s: WinProbabilitySeries): { home: number; away: number } => ({ ...(s.points.at(-1) as WpPoint).score });

export const UNAVAILABLE_NOT_STORED: WinProbabilityReply = { unavailable: "notStored" };
export const UNAVAILABLE_NO_MODEL: WinProbabilityReply = { unavailable: "noModel" };

const withPoints = (s: WinProbabilitySeries, points: readonly WpPoint[]): WinProbabilitySeries => ({ ...s, points });

/** Each malformed series the States table names: fewer than two points, a non-terminal last point, a wp out of range, an index gap. */
export const MALFORMED: readonly (readonly [string, WinProbabilitySeries])[] = [
  ["one point", withPoints(CLOSE, CLOSE.points.slice(0, 1))],
  ["no points", withPoints(CLOSE, [])],
  ["a non-terminal last point", withPoints(CLOSE, [...CLOSE.points.slice(0, -1), { ...(CLOSE.points.at(-1) as WpPoint), wp: 870 }])],
  ["a wp over 1000", withPoints(CLOSE, CLOSE.points.map((p, i) => (i === 40 ? { ...p, wp: 1200 } : p)))],
  ["a wp of 1000 before the end", withPoints(CLOSE, CLOSE.points.map((p, i) => (i === 40 ? { ...p, wp: 1000 } : p)))],
  ["a negative wp", withPoints(CLOSE, CLOSE.points.map((p, i) => (i === 40 ? { ...p, wp: -3 } : p)))],
  ["a fractional wp", withPoints(CLOSE, CLOSE.points.map((p, i) => (i === 40 ? { ...p, wp: 512.5 } : p)))],
  ["an index gap", withPoints(CLOSE, CLOSE.points.filter((_, i) => i !== 60))],
  ["a start point that isn't first", withPoints(CLOSE, CLOSE.points.map((p, i) => (i === 0 ? { ...p, kind: "play" as const } : p)))],
  ["an unknown version", { ...CLOSE, version: 2 as unknown as 1 }],
  ["a result that disagrees with the last point", { ...CLOSE, result: "away" }],
];
