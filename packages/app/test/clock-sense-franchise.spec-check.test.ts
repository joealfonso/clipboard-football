// C13 of docs/specs/m2-ai-coach-clock.md, from the spec: a franchise's finished games, regular season
// and playoffs, simmed and played by the user. Each is compared with the same game under the average
// coach; where they part, a rule of the spec must explain it.

import { describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState } from "@clipboard-football/shared";
import type { GameType } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { draftFranchise, must, playRegularSeason } from "../../../scripts/franchise/season";
import { gameSetup, recordDigest } from "../../sim/src/franchise/games";
import { playFranchiseGame } from "../../sim/src/franchise/loop";
import { stateKit } from "../../sim/src/franchise/play";
import { openRound, playoffKit, simRound } from "../../sim/src/franchise/playoffs";
import type { GameRecord } from "../../sim/src/loop/play";
import { averageCoachFor } from "../../sim/src/loop/league";
import { playCoachFor } from "../../sim/src/loop/clock-sense";
import { FranchiseSession } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";
import { parting, withAverage, type Parting } from "./clock-sense.spec-check-support";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000 });

const data = loadFranchise();
const build = { dataHash: "d", franchiseDataHash: "f", codeHash: "c" };
const drafted = draftFranchise(data, 2);

type Listed = { readonly id: string; readonly home: string; readonly away: string; readonly round?: number };

/** One scheduled game with the franchise's own setup, and with the average coach for both teams. */
function both(state: FranchiseState, game: Listed, type: GameType): { on: GameRecord; off: GameRecord } {
  const setup = gameSetup(state, data, game, type);
  const kit = type === "postseason" ? playoffKit(data, stateKit(state, data), game as never) : stateKit(state, data);
  return { on: playFranchiseGame(state, data, setup, kit), off: playFranchiseGame(state, data, withAverage(setup, data.game), kit) };
}

function worker(d: FranchiseData, state: FranchiseState) {
  const sent: FromWorker[] = [];
  const fs = new FranchiseSession({ ok: true, data: d, build }, (m) => sent.push(structuredClone(m)));
  const ask = (req: FranchiseRequest): FranchiseReply => {
    fs.handle(req);
    const m = sent.at(-1);
    if (m?.t !== "franchise") throw new Error(JSON.stringify(m));
    return m.res;
  };
  const opened = ask({ op: "load", save: structuredClone(state) });
  if (opened.op !== "opened") throw new Error(JSON.stringify(opened));
  return { ask, fs };
}

/** The user's open game to the end through the worker: every event it sent. */
function playUser(d: FranchiseData, state: FranchiseState) {
  const w = worker(d, state);
  let res = w.ask({ op: "startUserGame" });
  const events: Extract<FranchiseReply, { op: "userGame" }>["events"][number][] = [];
  for (let n = 0; n < 5000; n++) {
    if (res.op !== "userGame") throw new Error(JSON.stringify(res).slice(0, 300));
    events.push(...res.events);
    if (res.request === null) return { events, side: res.human, result: res.result };
    res = w.ask({ op: "answerUserGame", answer: scriptedAnswer(res.request, 0) });
  }
  throw new Error("the game did not end");
}

/** The first of `states` whose user's game parts between the layer on and off, checked and handed in. */
function userParting(states: readonly FranchiseState[]): { got: Parting; side: "home" | "away" } {
  const off: FranchiseData = { ...data, clockSense: "off" };
  for (const s of states) {
    const on = playUser(data, s);
    const got = parting(playUser(off, s).events, on.events);
    if (got !== null) {
      expect(on.result).not.toBeNull();
      return { got, side: on.side };
    }
  }
  throw new Error("no user game parted");
}

const asUser = (s: FranchiseState, team: string): FranchiseState => ({ ...s, settings: { ...s.settings, userTeam: team } });

describe("C13: a franchise's regular season", () => {
  it("simmed games part from the average coach's only by the rules, for home and away teams; simWeek hands in the layered game", () => {
    const week1 = drafted.season.schedule.filter((g) => g.week === 1);
    const digests = new Map<string, string>();
    const partings: Parting[] = [];
    let changedWeek1 = 0;
    for (const game of drafted.season.schedule.slice(0, 48)) {
      const { on, off } = both(drafted, game, "regularSeason");
      const p = parting(off.events, on.events);
      if (p !== null) partings.push(p);
      if (week1.includes(game)) {
        digests.set(game.id, recordDigest(on));
        if (p !== null) changedWeek1++;
      }
    }
    expect(partings.filter((p) => p.rule === "none")).toEqual([]);
    expect(new Set(partings.map((p) => p.team))).toEqual(new Set(["home", "away"]));
    expect(changedWeek1).toBeGreaterThan(0);
    const res = worker(data, drafted).ask({ op: "simWeek", includeUser: true });
    if (res.op !== "sim") throw new Error(JSON.stringify(res).slice(0, 300));
    expect(res.played).toHaveLength(week1.length);
    for (const r of res.played) expect(r.digest, r.gameId).toBe(digests.get(r.gameId));
  });

  it("in the user's played game, the AI opponent acts on a rule", () => {
    const week1 = drafted.season.schedule.filter((g) => g.week === 1);
    const { got, side } = userParting(week1.flatMap((g) => [asUser(drafted, g.home), asUser(drafted, g.away)]));
    expect(got.rule).not.toBe("none");
    expect(got.team).not.toBe(side);
  });
});

describe("C13: a franchise's playoffs", () => {
  it("simmed playoff games and the user's played playoff game act on the rules", () => {
    let state = playRegularSeason(drafted, data);
    const average = averageCoachFor(data.game);
    const partings: Parting[] = [];
    const userStates: FranchiseState[] = [];
    while (state.phase === "playoffs") {
      const round = openRound(state);
      for (const game of state.season.playoffs.games.filter((g) => g.round === round)) {
        const setup = gameSetup(state, data, game, "postseason");
        expect(setup.home.coach).toBe(setup.away.coach);
        expect(setup.home.coach).not.toBe(average);
        const { on, off } = both(state, game, "postseason");
        const p = parting(off.events, on.events);
        if (p !== null) {
          partings.push(p);
        }
        userStates.push(asUser(state, game.home), asUser(state, game.away));
      }
      const run = must(simRound(state, data, stateKit(state, data), { includeUser: true }), "round");
      for (const r of run.played.filter((x) => state.season.playoffs.games.some((g) => g.id === x.gameId))) {
        const game = state.season.playoffs.games.find((g) => g.id === r.gameId) as Listed;
        expect(r.digest, r.gameId).toBe(recordDigest(both(state, game, "postseason").on));
      }
      state = run.state;
    }
    expect(partings.length).toBeGreaterThan(0);
    expect(partings.filter((p) => p.rule === "none")).toEqual([]);
    const { got, side } = userParting(userStates);
    expect(got.rule).not.toBe("none");
    expect(got.team).not.toBe(side);
    expect(playCoachFor(data.game, data.clockSense)).not.toBe(average);
  });
});
