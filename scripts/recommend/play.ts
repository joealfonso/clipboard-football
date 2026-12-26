// A game as text with the coordinator's headline before every answer, for playtests (G9 of
// docs/specs/m3-recommendations.md). Without --answer the advice is followed. To play a call of your
// own, give the request's number and the answer; the game is the same up to there.
//
//   node --import ./scripts/engine/register.mjs scripts/recommend/play.ts --seed <n> [--league-seed 2026] [--side home|away]
//        [--answer "12=formation > shotgun > pass > shortPass"]... [--screens <request>]
//
// --screens shows every option of one request and stops there. The coordinators are the league's own,
// styles and ratings included, and standout plays and close calls are on, as in the app.

import { parseArgs } from "node:util";
import type { FactorEntry, ReasonText } from "../../packages/shared/src/recommend";
import type { DecisionRequest } from "../../packages/shared/src/types";
import { staffFor } from "../../packages/sim/src/coach/staff";
import type { Team } from "../../packages/sim/src/game/types";
import { sessionRecord } from "../../packages/sim/src/loop/session";
import { renderReason } from "../../packages/sim/src/recommend/reasons";
import { eventLine } from "../game/render";
import { recommendationAnswer } from "./bots";
import { driveOf, medianRating, openDesk } from "./arms";
import { driveGame, matchFor, type Asked, type Drive } from "./drive";

const { values } = parseArgs({ options: { seed: { type: "string" }, "league-seed": { type: "string", default: "2026" }, side: { type: "string", default: "home" }, answer: { type: "string", multiple: true, default: [] }, screens: { type: "string" } } });
const seed = Number(values.seed);
const leagueSeed = Number(values["league-seed"]);
const { side } = values;
if (!Number.isInteger(leagueSeed) || leagueSeed < 0) throw new Error("--league-seed must be a whole number");
if (values.seed === undefined || !Number.isInteger(seed) || seed < 0) throw new Error("--seed must be a whole number");
if (side !== "home" && side !== "away") throw new Error(`--side must be home or away, got ${side}`);
const you: Team = side;
const them: Team = you === "home" ? "away" : "home";
const own = new Map(
  values.answer.map((a): [number, string[]] => {
    const at = a.indexOf("=");
    return [Number(a.slice(0, at)), a.slice(at + 1).split(">").map((x) => x.trim())];
  }),
);

const desk = openDesk();
const { data } = desk;
const staffs = { staff: data.staff, ratings: data.game.engine.ratings, names: data.game.engine.names };
// The league's own staffs, and tempo from the game's generator: the game the app plays on this seed.
const base: Omit<Drive, "choose"> = { ...driveOf(desk, { leagueSeed, rating: medianRating(data) }), knownTempo: false, staffOf: (t) => staffFor(leagueSeed, t.name, staffs) };
const { setup, game, sidelines } = matchFor(base, seed);
const staff = sidelines.staffs[side];
const say = (r: ReasonText): string => renderReason(r, data.reasons);

const coachLine = (role: string, c: typeof staff.offense | typeof staff.defense): string => `${role} ${c.name}: ${Object.entries(c.ratings).map(([k, v]) => `${k} ${v}`).join(", ")}; style ${Object.entries(c.style).map(([k, v]) => `${k} ${v}`).join(", ")}`;
console.log(`seed ${seed}  league seed ${leagueSeed}  you are ${side}: ${setup[side].name}`);
console.log(`away ${setup.away.name}  at  home ${setup.home.name}`);
console.log(coachLine("offense", staff.offense));
console.log(coachLine("defense", staff.defense));

const strengths = (factors: readonly FactorEntry[]): string => factors.map((f) => `${f.id} ${f.contribution >= 0 ? "+" : ""}${f.contribution.toFixed(2)}`).join(", ");

function headline({ request, session, input, advice }: Asked): string[] {
  const s = request.state;
  const play = session.run?.state.playCount ?? 0;
  const where = s === null ? "" : `  ${s.period <= 4 ? `Q${s.period}` : "OT"} ${Math.floor(s.clock / 60)}:${String(s.clock % 60).padStart(2, "0")}${s.phase === "scrimmage" ? `  ${s.possession === side ? "you have" : "they have"} ${s.down} and ${s.goalToGo ? "goal" : s.distance}, ${100 - s.spot} from the end zone` : ""}  score ${s.score[you]}-${s.score[them]}`;
  const out = [`\n#${request.seq} ${request.kind}, play ${play}${where}`];
  if (advice === null || input === null) return out;
  if (advice.clock !== null) out.push(`  CLOCK ${advice.clock.action}: ${say(advice.clock)}`);
  for (const [i, o] of (advice.decision?.options ?? []).entries()) out.push(`  ${i === 0 ? "DECISION" : "        "} ${o.id}${i === 0 && advice.closeCall ? " (close call)" : ""}: ${say(o.reason)}`);
  for (const [i, o] of advice.plays.entries()) out.push(`  ${i === 0 ? "HEADLINE" : `       ${i + 1}`} ${o.path.join(" > ")} (confidence ${o.confidence} of 3): ${say(o.reason)}  [${strengths(o.factors)}]`);
  return out;
}

const screens = (request: DecisionRequest): string[] => request.screens.map((s) => `  ${s.id}: ${s.options.map((o) => `${o.id}${o.legal ? "" : " (off)"}${o.opens === undefined ? "" : ` -> ${o.opens}`}`).join(", ")}`);

let shown = 0;
/** What has happened since the last request. */
function events(asked: Pick<Asked, "session">): void {
  if (asked.session.run === null) return;
  const record = sessionRecord(asked.session, setup, game);
  for (; shown < record.events.length; shown++) console.log(`  ${eventLine(record.events[shown] as (typeof record.events)[number], record, data.game)}`);
}

const stop = values.screens === undefined ? null : Number(values.screens);
const end = driveGame(
  {
    ...base,
    choose: ({ request, session, advice }) => {
      const mine = own.get(request.seq);
      const path = mine ?? recommendationAnswer({ session, setup, game }, request, advice);
      console.log(`  ${mine === undefined ? "answer" : "YOUR ANSWER"}: ${path.join(" > ")}`);
      return path;
    },
  },
  seed,
  side,
  (asked) => {
    events(asked);
    for (const l of headline(asked)) console.log(l);
    if (asked.request.seq === stop) {
      for (const l of screens(asked.request)) console.log(l);
      process.exit(0);
    }
  },
);
events({ session: end });
const { home, away } = sessionRecord(end, setup, game).final.score;
console.log(`\nFINAL: away ${away}, home ${home}`);
