// Sim ahead, B5 (docs/specs/m3-sim-through-and-speed.md): does a team whose every request the worker
// answers (coachAnswer in a stretch) play like the average coach the loop asks directly? Each seed is
// played headless and with one team answered (home in even seeds, away in odd). Then, from the first
// dead ball of a headless game where a team trails by 1 to 8 with under 4:00 left in the 4th quarter,
// the game is finished both ways, a few times each. Exits 1 when a gated bound is missed (win rate
// within 0.02, points within 1.0, designed); the late figure is reported, not gated.
//
// The answered team sits in the loop's own seat, so no dead ball is replayed as a Session replays it;
// `--check` plays a few games through Session too and compares the events.
//
//   node --experimental-transform-types --import ./scripts/engine/register.mjs scripts/game/stretch-report.ts [--games 4000] [--late-games 4000] [--from 1] [--check]
//
// The late figure takes as many seeds as the whole games unless --late-games asks for more. --from is the
// first seed, so a long run can be split between processes.

import { coachAnswer, matchupOf, prepare } from "../../packages/app/src/engine/session";
import type { DecisionRequest } from "../../packages/shared/src/types";
import { other } from "../../packages/sim/src/game/frame";
import type { Team } from "../../packages/sim/src/game/types";
import { gamePlayers, startGame, stepGame, type GameRun, type GameSetup, type Seat } from "../../packages/sim/src/loop/play";
import { answerSession, startSession } from "../../packages/app/src/engine/deadBall";
import { Rng, type RngState } from "../../packages/sim/src/rng";
import { loadClockSense } from "./clock-sense-layer";
import { loadGameData } from "./data";

const LEAGUE_SEED = 2026;
const LATE = { period: 4, seconds: 240, minBehind: 1, maxBehind: 8, repeats: 4 } as const;
const BOUNDS = { winRate: 0.02, points: 1 } as const;

const arg = (name: string, fallback: number): number => {
  const i = process.argv.indexOf(name);
  return i < 0 ? fallback : Number(process.argv[i + 1]);
};

const p = prepare(loadGameData(), loadClockSense(), "report", "report");
const { kit } = p;

/** Finishes a run; `team` null plays both sides headless. `seq` starts the answered team's own streams, so repeats differ. */
function finish(from: GameRun, setup: GameSetup, rng: Rng, team: Team | null, seq = 0): GameRun {
  const players = gamePlayers(setup, kit.data);
  let run: GameRun = { ...from, events: [...from.events] };
  let n = seq;
  while (run.state.phase !== "final") {
    const at = run;
    const pending: (readonly string[])[] = [];
    const seat: Seat | null = team === null ? null : {
      team,
      tempo: "normal",
      lastOffense: null,
      lastDefense: null,
      ask(make) {
        const request = { ...make(), seq: ++n } as DecisionRequest;
        const { path } = coachAnswer({ run: at, request, pending }, setup, kit, n, true);
        pending.push(path);
        return path;
      },
    };
    run = stepGame(run, setup, kit, players, rng, seat);
  }
  return run;
}

const win = (r: GameRun, t: Team): number => {
  const d = r.state.score[t] - r.state.score[other(t)];
  return d > 0 ? 1 : d < 0 ? 0 : 0.5;
};
const timeouts = (r: GameRun, t: Team): number => r.events.filter((e) => (e.t === "timeout" && e.team === t) || (e.t === "play" && e.runoffTimeout && e.before.possession === t)).length;
const plays = (r: GameRun): number => r.events.filter((e) => e.t === "play").length;

class Mean {
  n = 0;
  sum = 0;
  sq = 0;
  add(x: number): void {
    this.n++;
    this.sum += x;
    this.sq += x * x;
  }
  get mean(): number {
    return this.sum / this.n;
  }
  get se(): number {
    return Math.sqrt(Math.max(0, this.sq / this.n - this.mean ** 2) / this.n);
  }
}
const line = (s: string): void => void process.stdout.write(`${s}\n`);
const row = (what: string, a: Mean, b: Mean, d: Mean, digits: number): void => line(`| ${what} | ${a.mean.toFixed(digits)} | ${b.mean.toFixed(digits)} | ${d.mean >= 0 ? "+" : ""}${d.mean.toFixed(digits)} | ${d.se.toFixed(digits)} |`);

/** The first dead ball the late figure starts from, with the Rng as it stands there. */
interface LateState {
  readonly run: GameRun;
  readonly rng: RngState;
  readonly team: Team;
}

function headless(setup: GameSetup, seed: number): { readonly final: GameRun; readonly late: LateState | null } {
  const players = gamePlayers(setup, kit.data);
  const rng = Rng.fromSeed(seed);
  let run = startGame(setup, kit.data, rng);
  let late: LateState | null = null;
  while (run.state.phase !== "final") {
    const s = run.state;
    const lead = s.score.home - s.score.away;
    if (late === null && s.period === LATE.period && s.clock < LATE.seconds && s.phase !== "try" && Math.abs(lead) >= LATE.minBehind && Math.abs(lead) <= LATE.maxBehind)
      late = { run: { ...run, events: [...run.events] }, rng: rng.getState(), team: lead < 0 ? "home" : "away" };
    run = stepGame(run, setup, kit, players, rng);
  }
  return { final: run, late };
}

/** The seat above and a real Session must play the same game. */
function check(seeds: number): void {
  for (let seed = 1; seed <= seeds; seed++) {
    const setup = matchupOf(p, LEAGUE_SEED, seed);
    const team: Team = seed % 2 === 0 ? "home" : "away";
    let s = startSession(setup, kit, team);
    const toss = s.request as DecisionRequest;
    const answer = (path: readonly string[]): void => {
      const r = answerSession(s, setup, kit, { seq: s.request?.seq ?? 0, path: [...path] });
      if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
      s = r.session;
    };
    answer([toss.kind === "toss" ? "defer" : "continue"]);
    while (s.request !== null) answer(coachAnswer(s, setup, kit, s.request.seq, true).path);
    const rng = Rng.fromSeed(seed);
    const seat = finish(startGame(setup, kit.data, rng, toss.kind === "toss" ? "defer" : undefined), setup, rng, team, 1);
    if (JSON.stringify(seat.events) !== JSON.stringify(s.run?.events)) throw new Error(`seed ${seed}: the seat and the Session play different games`);
  }
  line(`check: ${seeds} games play the same in the loop's seat and through a Session`);
}

const games = arg("--games", 4000);
const first = arg("--from", 1);
const lateGames = Math.max(arg("--late-games", games), games);
if (![games, first, lateGames].every((n) => Number.isInteger(n) && n > 0)) {
  process.stderr.write("stretch report: --games, --late-games and --from take whole numbers of 1 or more\n");
  process.exit(2);
}
const t0 = performance.now();
if (process.argv.includes("--check")) check(20);

const m = () => ({ a: new Mean(), b: new Mean(), d: new Mean() });
const [wr, pts, tos, npl] = [m(), m(), m(), m()];
const add = (x: ReturnType<typeof m>, a: number, b: number): void => {
  x.a.add(a);
  x.b.add(b);
  x.d.add(b - a);
};
const late = { all: m(), ball: m(), defense: m(), kick: m() };
let lateStates = 0;
for (let seed = first; seed < first + lateGames; seed++) {
  const setup = matchupOf(p, LEAGUE_SEED, seed);
  const team: Team = seed % 2 === 0 ? "home" : "away";
  const h = headless(setup, seed);
  if (seed < first + games) {
    const rng = Rng.fromSeed(seed);
    const g = finish(startGame(setup, kit.data, rng), setup, rng, team, 1);
    add(wr, win(h.final, team), win(g, team));
    add(pts, h.final.state.score[team], g.state.score[team]);
    add(tos, timeouts(h.final, team), timeouts(g, team));
    add(npl, plays(h.final), plays(g));
  }
  const l = h.late;
  if (l === null) continue;
  lateStates++;
  // One figure per state (its repeats' mean), so the standard error counts states, not repeats.
  let [a, b] = [0, 0];
  for (let i = 0; i < LATE.repeats; i++) {
    const stream = (): Rng => (i === 0 ? Rng.fromState(l.rng) : Rng.fromSeed(seed * 10 + i));
    a += win(finish(l.run, setup, stream(), null), l.team) / LATE.repeats;
    b += win(finish(l.run, setup, stream(), l.team, 10_000 * (i + 1)), l.team) / LATE.repeats;
  }
  add(late.all, a, b);
  add(l.run.state.phase !== "scrimmage" ? late.kick : l.run.state.possession === l.team ? late.ball : late.defense, a, b);
}

line(`stretch report: league ${LEAGUE_SEED}, seeds ${first} to ${first + games - 1}, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
line("| Per game | Headless | Answered | Difference | Standard error |\n|---|---|---|---|---|");
row("Win rate of the answered team", wr.a, wr.b, wr.d, 4);
row("Its points", pts.a, pts.b, pts.d, 2);
row("Its timeouts", tos.a, tos.b, tos.d, 2);
row("Plays, both teams", npl.a, npl.b, npl.d, 1);
line(`\ntrailing by ${LATE.minBehind} to ${LATE.maxBehind} with under 4:00 left: ${lateStates} states from seeds ${first} to ${first + lateGames - 1}, ${LATE.repeats} finishes each way`);
line("| Win rate from there | Headless | Answered | Difference | Standard error |\n|---|---|---|---|---|");
row("All", late.all.a, late.all.b, late.all.d, 4);
row(`With the ball (${late.ball.a.n})`, late.ball.a, late.ball.b, late.ball.d, 4);
row(`On defense (${late.defense.a.n})`, late.defense.a, late.defense.b, late.defense.d, 4);
if (late.kick.a.n > 0) row(`At a kickoff (${late.kick.a.n})`, late.kick.a, late.kick.b, late.kick.d, 4);
const missed = Math.abs(wr.d.mean) > BOUNDS.winRate || Math.abs(pts.d.mean) > BOUNDS.points;
line(missed ? "\nMISSED: a gated bound" : "\nwithin the gated bounds");
process.exitCode = missed ? 1 : 0;
