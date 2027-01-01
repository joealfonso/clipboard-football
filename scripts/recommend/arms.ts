// Plays the check's games (docs/specs/m3-recommendations.md, milestone G): one bot answers for one team
// against the average coach, with the settings of the playable game. The games are spread over worker
// threads. A game that fails is counted and named, and the rest go on.

import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import type { DecisionRequest } from "../../packages/shared/src/types";
import type { Recommendation, RecommendData, Staff } from "../../packages/shared/src/recommend";
import { PASS_PLAYS, RUN_PLAYS } from "../../packages/sim/src/caller/offense";
import { curveAt } from "../../packages/sim/src/engine/players";
import type { Team } from "../../packages/sim/src/game/types";
import { boxScore } from "../../packages/sim/src/loop/box";
import type { LeagueTeam } from "../../packages/sim/src/loop/league";
import type { GameRecord } from "../../packages/sim/src/loop/play";
import { answerSession, sessionRecord, startSession } from "../../packages/sim/src/loop/session";
import { canField } from "../../packages/sim/src/recommend/lineups";
import { recommend, recommendKit, type RecommendKit } from "../../packages/sim/src/recommend/recommend";
import { recommendInput } from "../../packages/sim/src/recommend/session";
import { digest } from "../game/metrics";
import { averageAnswer, knownTempo, recommendationAnswer, type Bot } from "./bots";
import { staffFor } from "../../packages/sim/src/coach/staff";
import { withStyles } from "../../packages/sim/src/coach/styled";
import { averageCoachFor } from "../../packages/sim/src/loop/league";
import { loadRecommendData } from "./data";
import { driveKit, matchFor, type Drive, type Match } from "./drive";

export interface Arm {
  readonly bot: Bot;
  /** Every rating of both teams' coordinators. Their styles are neutral. */
  readonly rating: number;
  readonly leagueSeed: number;
}

export interface Task {
  /** Which of the run's arms. */
  readonly arm: number;
  readonly seed: number;
  readonly team: Team;
}

/** What went wrong, by the name the report gives it. */
export type Fault = "rejected" | "simError" | "cannotFieldUnit";

export interface Line extends Task {
  /** The bot's points minus the other team's. Null when the game didn't finish. */
  readonly margin: number | null;
  /** What the bot's team did, by name: see countGame and countAdvice. */
  readonly counts: Readonly<Record<string, number>>;
  readonly digest: string | null;
  readonly faults: readonly { readonly fault: Fault; readonly message: string }[];
}

export type Counter = Record<string, number>;

export function add(to: Counter, key: string, n = 1): void {
  to[key] = (to[key] ?? 0) + n;
}

/** The rating at the middle of the curve the players and coordinators are drawn from. */
export function medianRating(data: RecommendData): number {
  return Math.round(curveAt(data.game.engine.ratings.curve, 0.5));
}

export function evenStaff(rating: number): Staff {
  const ratings = { playCalling: rating, scouting: rating, gameManagement: rating };
  return {
    offense: { role: "offense", name: "Offense Coordinator", ratings, style: { passLean: 0, fourthDown: 0, tempo: 0 } },
    defense: { role: "defense", name: "Defense Coordinator", ratings, style: { blitzLean: 0 } },
  };
}

const RUNS: ReadonlySet<string> = new Set(RUN_PLAYS);
const PASSES: ReadonlySet<string> = new Set(PASS_PLAYS);
const LAST_DOWN = 4;

/** The bot's side of the box score, and its calls by down. A call counts whether or not a flag wiped it out. */
export function countGame(to: Counter, record: GameRecord, team: Team, data: RecommendData): void {
  const box = boxScore(record, data.game.engine.rules)[team];
  add(to, "games");
  add(to, "points", box.points);
  add(to, "punts", box.punts);
  add(to, "fieldGoalTries", box.fieldGoalAttempts);
  add(to, "twoPointTries", box.twoPointTries);
  add(to, "turnovers", box.interceptions + box.fumblesLost);
  add(to, "sacksTaken", box.sacks);
  add(to, "timeouts", box.timeouts);
  for (const e of record.events) {
    if (e.t !== "play" || e.before.phase !== "scrimmage" || e.before.possession !== team) continue;
    const { call } = e.offense;
    const { down } = e.before;
    const plays = RUNS.has(call) || PASSES.has(call);
    if (plays) add(to, `calls.${down}`);
    if (PASSES.has(call)) add(to, `passes.${down}`);
    if (down === LAST_DOWN && (plays || call === "punt" || call === "fieldGoal")) {
      add(to, "fourthDowns");
      if (plays) add(to, "fourthDownGo");
    }
  }
}

/** Which factor or clock rule was the reason of the headline, the advice the bot follows. */
export function countAdvice(to: Counter, request: DecisionRequest, advice: Recommendation): void {
  if (advice.clock !== null) return add(to, `reason.clock.${advice.clock.rule}`);
  const decided = advice.decision?.options[0];
  if (decided !== undefined) return add(to, `reason.${request.kind === "try" ? "try" : "kickOrGo"}.${decided.reason.factor}`);
  const play = advice.plays[0];
  if (play !== undefined) add(to, `reason.${request.kind === "defenseCall" ? "defense" : "offense"}.${play.reason.factor}`);
}

export interface Desk {
  readonly data: RecommendData;
  readonly kit: RecommendKit;
  /** Each league played, by its seed. */
  readonly leagues: Map<number, readonly LeagueTeam[]>;
}

/** Played as the app plays: standout plays and close calls on (packages/app/src/engine/playSettings.ts). */
const APP = { standouts: true, closeCalls: true } as const;

/** With `styles`, AI teams call through their coordinators and the recommender knows it, as with coachStyles on in the app. */
export function openDesk(from: RecommendData = loadRecommendData(), styles = false): Desk {
  const data = { ...from, staff: withStyles(from.staff, styles) };
  return { data, kit: recommendKit(data, { standouts: APP.standouts }), leagues: new Map() };
}

/** One game's settings, for anything that plays like the check does. */
export function driveOf(desk: Desk, arm: Pick<Arm, "leagueSeed" | "rating">): Omit<Drive, "choose"> {
  let league = desk.leagues.get(arm.leagueSeed);
  if (league === undefined) desk.leagues.set(arm.leagueSeed, (league = driveKit(desk.data.game, arm.leagueSeed)));
  const staff = evenStaff(arm.rating);
  return { data: desk.data, kit: desk.kit, league, leagueSeed: arm.leagueSeed, ...APP, knownTempo: true, staffOf: () => staff };
}

/**
 * With styles on, the other team's coordinators have the styles they have in this league, which its coach
 * already calls through. The bot's own team is what it is without styles, so only its opponent changes.
 */
function seated(desk: Desk, arm: Arm, task: Task, match: Match): Match {
  const { game, staff } = desk.data;
  if (!staff.enabled) return match;
  const { setup, sidelines } = match;
  const other = task.team === "home" ? "away" : "home";
  const real = staffFor(arm.leagueSeed, setup[other].name, { staff, ratings: game.engine.ratings, names: game.engine.names });
  const even = sidelines.staffs[other];
  return {
    ...match,
    setup: { ...setup, [task.team]: { ...setup[task.team], coach: knownTempo(averageCoachFor(game), task.seed) } },
    sidelines: { ...sidelines, staffs: { ...sidelines.staffs, [other]: { offense: { ...even.offense, style: real.offense.style }, defense: { ...even.defense, style: real.defense.style } } } },
  };
}

type Answer = typeof recommendationAnswer;

/** One game. `answer` is the bot's, except in tests of what a bad one does. */
export function playTask(desk: Desk, arm: Arm, task: Task, answer: Answer = arm.bot === "average" ? averageAnswer : recommendationAnswer): Line {
  const counts: Counter = {};
  const faults: { fault: Fault; message: string }[] = [];
  const failed = (fault: Fault, message: string): Line => ({ ...task, margin: null, counts: {}, digest: null, faults: [...faults, { fault, message }] });
  try {
    const { setup, game, sidelines } = seated(desk, arm, task, matchFor(driveOf(desk, arm), task.seed));
    const { offense, packages } = desk.data.game.engine.personnel;
    for (const side of [setup.home, setup.away]) {
      for (const [unit, slots] of Object.entries({ ...offense, ...packages })) if (!canField(side.pool, slots)) faults.push({ fault: "cannotFieldUnit", message: `${side.name} can't field ${unit}` });
    }
    let session = startSession(setup, game, task.team);
    while (session.request !== null) {
      const { request } = session;
      const input = arm.bot === "average" ? null : recommendInput(request, session.run, sidelines, desk.data);
      const advice = input === null ? null : recommend(desk.kit, input);
      if (advice !== null) {
        add(counts, "advised");
        countAdvice(counts, request, advice);
        if (request.kind !== "continue" && advice.plays.length === 0) faults.push({ fault: "cannotFieldUnit", message: `request ${request.seq} (${request.kind}) has no play to recommend` });
      }
      const path = answer({ session, setup, game }, request, advice);
      const next = answerSession(session, setup, game, { seq: request.seq, path });
      if (!next.ok) return failed("rejected", `request ${request.seq} (${request.kind}): ${path.join(" > ")}: ${next.error.message}`);
      add(counts, "answers");
      session = next.session;
    }
    const record = sessionRecord(session, setup, game);
    countGame(counts, record, task.team, desk.data);
    const { home, away } = record.final.score;
    return { ...task, margin: task.team === "home" ? home - away : away - home, counts, digest: digest(record), faults };
  } catch (e) {
    return failed("simError", e instanceof Error ? e.message : String(e));
  }
}

interface Job {
  readonly recommendArms: true;
  readonly arms: readonly Arm[];
  readonly tasks: readonly Task[];
  readonly styles: boolean;
}

const byTask = (a: Line, b: Line): number => a.arm - b.arm || a.seed - b.seed;

/** Every task's line, by arm and seed. The number of jobs changes the time it takes and nothing else. */
export async function playTasks(arms: readonly Arm[], tasks: readonly Task[], jobs: number, progress: (done: number) => void = () => undefined, styles = false): Promise<Line[]> {
  let done = 0;
  const parts = await Promise.all(
    Array.from({ length: Math.min(jobs, tasks.length) }, (_, j) => {
      const job: Job = { recommendArms: true, arms, tasks: tasks.filter((_t, i) => i % jobs === j), styles };
      return new Promise<Line[]>((resolve, reject) => {
        const got: Line[] = [];
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: job });
        w.on("message", (line: Line) => {
          got.push(line);
          progress(++done);
        });
        w.once("error", reject);
        w.once("exit", (code) => (got.length === job.tasks.length ? resolve(got) : reject(new Error(`a worker stopped (code ${code}) after ${got.length} of ${job.tasks.length} games`))));
      });
    }),
  );
  return parts.flat().sort(byTask);
}

const job = workerData as Job | null;
if (!isMainThread && job?.recommendArms === true) {
  const desk = openDesk(loadRecommendData(), job.styles);
  for (const task of job.tasks) parentPort?.postMessage(playTask(desk, job.arms[task.arm] as Arm, task));
}
