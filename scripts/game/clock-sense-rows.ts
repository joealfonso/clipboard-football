// AI coach clock sense, milestone 0: the rows of docs/specs/m2-ai-coach-clock.md ("Rows to
// reproduce" and criterion 0.3) from the count files of both sides (scripts/game/clock-sense.ts,
// pipeline/game/clock_sense.py). docs/CLOCK_REPORT.md holds the rendered table.

export type Counts = Readonly<Record<string, number>>;

export interface ClockSenseReal {
  readonly generated: true;
  readonly seasons: readonly number[];
  readonly counts: Counts;
}

export interface ClockSenseSim {
  readonly generated: true;
  readonly leagueSeeds: readonly number[];
  readonly gamesPerLeague: number;
  readonly counts: Counts;
  readonly counts4k: Counts;
  /** The first games ("league seed/game seed") with each decision a rule would change. */
  readonly fixtures: Readonly<Record<string, readonly string[]>>;
}

/** The sum of every count whose key matches (`*` stands for one or more key parts). */
export function sum(c: Counts, pattern: string): number {
  const rx = new RegExp(`^${pattern.replaceAll(".", "\\.").replaceAll("*", ".+")}$`);
  return Object.entries(c).reduce((n, [k, v]) => (rx.test(k) ? n + v : n), 0);
}

type Cell = (c: Counts) => string;
const n = (...patterns: string[]): Cell => (c) => String(patterns.reduce((t, p) => t + sum(c, p), 0));
const of = (hit: Cell, all: Cell): Cell => (c) => `${hit(c)} of ${all(c)}`;
const parts = (labels: readonly (readonly [string, string])[]): Cell => (c) => labels.map(([l, p]) => `${sum(c, p)} ${l}`).join(", ");

const CALL_LABELS = [["field goals", "fieldGoal"], ["runs or passes", "runPass"], ["kneels", "kneel"], ["punts", "punt"], ["spikes", "spike"]] as const;
const calls = (...states: string[]): Cell => (c) => CALL_LABELS.map(([l, k]) => `${states.reduce((t, s) => t + sum(c, `${s}.${k}`), 0)} ${l}`).join(", ");
const goals = (state: string): Cell => of(n(`${state}.fieldGoal`), (c) => String(sum(c, `${state}.*`) - sum(c, `${state}.spike`)));
const after = (state: string): Cell => parts([["then a field goal", `${state}.kneel.thenFieldGoal`], ["then a kneel", `${state}.kneel.thenKneel`], ["then another play", `${state}.kneel.thenOther`], ["no more snap", `${state}.kneel.noMoreSnap`]]);
const deadBalls = (p: string): Cell => parts([["own timeout", `tiedDeadBall.${p}.ownTimeout`], ["other team's timeout", `tiedDeadBall.${p}.otherTimeout`], ["snapped in time", `tiedDeadBall.${p}.snap`], ["ran out", `tiedDeadBall.${p}.expired`]]);

export const ROWS: readonly (readonly [string, string, Cell])[] = [
  ["1", "R1 state: field goals of non-spike calls", goals("kick.q4.le4.y40.*")],
  ["1b", "Same, 5-8 s", goals("kick.q4.5to8.y40.*")],
  ["2", "Regulation ends, tied or down 1-3 in range, no kick", n("noKick.*")],
  ["2b", "Of those, tied with a timeout, run-off hit 0:00", n("noKick.tied.TO1.runoff.*")],
  ["3", "Q2 own timeout after own kneel, of Q2 kneels", of(n("q2Kneel.ownTimeout"), n("q2Kneel.kneels"))],
  ["4", "Q2 kneels in range, of Q2 snaps in range", of(n("q2Range.kneels"), n("q2Range.snaps"))],
  ["5", "R5 state: kneels of 4th-down snaps", of(n("lead4th.*.kneels"), n("lead4th.*.snaps"))],
  ["6", "Down 1-3 in range: kneels with no kick after, of kneels", of(n("trailRange.*.kneel.thenOther", "trailRange.*.kneel.noMoreSnap"), n("trailRange.*.kneel.*"))],
  ["7", "Q4 leading: own timeout after own kneel, of kneels", of(n("leadKneel.ownTimeout.*"), n("leadKneel.kneels"))],
  ["1, by call", "R1 state, all calls", calls("kick.q4.le4.y40.*")],
  ["1, tied", "R1 state, tied", calls("kick.q4.le4.y40.tied")],
  ["1, down 1-3", "R1 state, down 1-3", calls("kick.q4.le4.y40.trail1to3")],
  ["1, wiped out", "R1 state, plays a penalty wiped out", calls("wiped.kick.q4.le4.y40.*")],
  ["1, 41-42", "Q4, 4 s or less, range 41-42", calls("kick.q4.le4.y41to42.*")],
  ["1, 43-51", "Q4, 4 s or less, range 43-51", calls("kick.q4.le4.y43to51.*")],
  ["1, overtime", "R1 state in overtime", calls("kick.ot.le4.y40.*")],
  ["2, by cause", "What used up the clock", parts([["the play", "noKick.*.play.*"], ["the run-off", "noKick.*.runoff.*"], ["a wiped-out last play", "noKick.*.other.*"]])],
  ["2, by last call", "The last snap's call", parts([["runs or passes", "noKick.*.runPass"], ["kneels", "noKick.*.kneel"], ["spikes", "noKick.*.spike"]])],
  ["2, tied, by timeouts", "Tied, by own timeouts and cause", parts([["play with 0 left", "noKick.tied.TO0.play.*"], ["run-off with 0 left", "noKick.tied.TO0.runoff.*"], ["play with 1+ left", "noKick.tied.TO1.play.*"], ["run-off with 1+ left", "noKick.tied.TO1.runoff.*"], ["wiped-out last play", "noKick.tied.*.other.*"]])],
  ["2, down 1-3, by timeouts", "Down 1-3, by own timeouts and cause", parts([["play with 0 left", "noKick.trail1to3.TO0.play.*"], ["run-off with 0 left", "noKick.trail1to3.TO0.runoff.*"], ["play with 1+ left", "noKick.trail1to3.TO1.play.*"], ["run-off with 1+ left", "noKick.trail1to3.TO1.runoff.*"], ["wiped-out last play", "noKick.trail1to3.*.other.*"]])],
  ["R2 state", "Q4 dead balls, clock running", deadBalls("q4")],
  ["R2 state, overtime", "Same in overtime", deadBalls("ot")],
  ["3, not the last snap", "Q2 kneels followed by another snap of that team's in the quarter", n("q2Kneel.again")],
  ["4, final 60 s", "Q2 snaps in range in the final 60 s", n("q2Range.final60.snaps")],
  ["4, last 4 s", "Q2, 4 s or less, range 3-42: all calls", calls("q2End.y3to10.*", "q2End.y11to42.*")],
  ["4, last 4 s, 3-10", "Same, range 3-10", calls("q2End.y3to10.*")],
  ["4, last 4 s, 11-42", "Same, range 11-42", calls("q2End.y11to42.*")],
  ["4, last 4 s, 1-2", "Same, range 1-2", calls("q2End.y1to2.*")],
  ["5, by period", "R5 state: 4th-down snaps", parts([["in Q4", "lead4th.q4.snaps"], ["in overtime", "lead4th.ot.snaps"]])],
  ["6, no timeouts", "R6 state (Q4): kneels of snaps", of(n("trailRange.q4.*.TO0.kneel.*"), n("trailRange.q4.*.TO0.snaps"))],
  ["6, no timeouts, after", "R6 state: what followed the kneel", after("trailRange.q4.*.TO0")],
  ["6, 1+ timeouts", "Q4 with a timeout: kneels of snaps", of(n("trailRange.q4.*.TO1.kneel.*"), n("trailRange.q4.*.TO1.snaps"))],
  ["6, 1+ timeouts, after", "Q4 with a timeout: what followed the kneel", after("trailRange.q4.*.TO1")],
  ...[1, 2, 3].map((d) => [`6, down ${d}`, `Q4, down ${d}: what followed the kneel`, after(`trailRange.q4.d${d}.*`)] as const),
  ["6, overtime", "Down 1-3 in overtime: kneels of snaps", of(n("trailRange.ot.*.kneel.*"), n("trailRange.ot.*.snaps"))],
  ["7, by down", "The kneel before the timeout", parts([["on 1st", "leadKneel.ownTimeout.down1.*"], ["on 2nd", "leadKneel.ownTimeout.down2.*"], ["on 3rd", "leadKneel.ownTimeout.down3.*"], ["on 4th", "leadKneel.ownTimeout.down4.*"]])],
  ["7, by next snap", "The snap after the timeout", parts([["punts", "leadKneel.ownTimeout.*.punt"], ["kneels", "leadKneel.ownTimeout.*.kneel"], ["field goals", "leadKneel.ownTimeout.*.fieldGoal"], ["runs or passes", "leadKneel.ownTimeout.*.runPass"], ["none by that team", "leadKneel.ownTimeout.*.noMoreSnap"]])],
  ["reported", "Tied in range, Q4 or overtime: what followed a kneel", after("tiedRange.*")],
  ["reported", "Q2 kneels outside range with more than 20 s left", n("q2Far.kneelsOver20")],
];

export function renderRows(sim: ClockSenseSim, real: ClockSenseReal): string {
  const g = (c: Counts): string => (c["games"] ?? 0).toLocaleString("en-US");
  const head = [`| Row | Measure | Sim, ${g(sim.counts4k)} games | Sim, ${g(sim.counts)} games | Real, ${g(real.counts)} games |`, "|---|---|---|---|---|"];
  return [...head, ...ROWS.map(([id, what, cell]) => `| ${id} | ${what} | ${cell(sim.counts4k)} | ${cell(sim.counts)} | ${cell(real.counts)} |`)].join("\n") + "\n";
}
