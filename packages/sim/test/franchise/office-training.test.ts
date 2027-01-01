// Where M6's roster moves and opinions meet M5's training (docs/specs/m6a-roster-moves-build.md,
// m5-your-guy-systems.md): both on in one franchise.

import { describe, expect, it } from "vitest";
import type { FranchiseBuild, FranchiseState, TrainingState } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import { createFranchise, currentPlayers, evaluateTrade, freeAgents, makeMove, overalls, proposeTrade, restoreFranchise, runDraft, setProject, simFranchiseWeek, stampBuild, teamSummary, trainProject } from "../../src/franchise/index";
import { loadFranchiseData, must } from "./support";

const data = loadFranchiseData();
const USER = "T00";
const BUILD: FranchiseBuild = { dataHash: "d", franchiseDataHash: "f", codeHash: "c" };
const made = must(createFranchise(data, { seed: 3, userTeam: USER, training: true, office: { moves: true, opinions: true } }));
const start = must(runDraft({ ...made, draft: { ...made.draft, autoDraft: true } }, data)).state;
const load = (s: FranchiseState): FranchiseState => {
  const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(stampBuild(s, data, BUILD))));
  if (!parsed.ok) throw new Error(parsed.message);
  return must(restoreFranchise(parsed.state, data, BUILD)).state;
};
const wrs = (s: FranchiseState): string[] => must(teamSummary(s, data, USER)).positions.WR.players.map((p) => p.id);
const wr = wrs(start)[0] as string;
const training = must(trainProject(must(setProject(start, data, wr)), data, "hands"));
const freeWr = (s: FranchiseState): string => freeAgents(s, data).find((p) => p.position === "WR")?.id as string;

describe("M6 with M5 training on", () => {
  it("cutting the project clears it, keeps his points spent, and the save loads", () => {
    expect(training.training?.project).toBe(wr);
    const r = makeMove(training, data, { sign: freeWr(training), cut: wr });
    expect(r.answer).toEqual({ code: "accepted" });
    expect(r.state.training).toEqual({ ...training.training, project: null });
    expect(load(r.state).training?.project).toBeNull();
    const other = makeMove(training, data, { sign: null, cut: wrs(training).at(-1) as string });
    expect(other.state.training?.project).toBe(wr);
  });

  it("cutting the project to make room in an uneven trade clears it too", () => {
    const partner = "T06";
    const best = must(teamSummary(training, data, USER)).positions;
    const theirs = must(teamSummary(training, data, partner)).positions;
    const get = [theirs.WR.players.at(-1)?.id as string, theirs.DL.players.at(-1)?.id as string];
    const give = [best.OL.players[0], best.LB.players[0], best.CB.players[0], best.S.players[0], best.WR.players[1]].map((p) => p?.id as string);
    const done = give.map((id) => proposeTrade(training, data, { partner, give: [id], get, cuts: [wr] })).find((x) => x.answer.code === "accepted");
    expect(done).toBeDefined();
    const state = done?.state as FranchiseState;
    expect(state.rosters[USER]).not.toContain(wr);
    expect(state.training?.project).toBeNull();
    load(state);
  });

  it("free players, moves and trades read the trained rating", () => {
    const id = freeWr(start);
    const log: TrainingState["log"] = [{ week: 1, teamId: "T05", playerId: id, rating: "hands", points: 25, source: "training" }];
    const raised: FranchiseState = { ...start, training: { project: null, log, lines: [] } };
    const now = overalls(currentPlayers(raised), data.overallWeights).get(id) as number;
    expect(now).toBeGreaterThan(overalls(start.players, data.overallWeights).get(id) as number);
    const listed = freeAgents(raised, data).find((p) => p.id === id);
    expect(listed?.overall).toBe(now);
    expect(listed?.skills["hands"]).toBe(currentPlayers(raised).find((p) => p.id === id)?.skills["hands"]);
    const signed = makeMove(raised, data, { sign: id, cut: wrs(raised).at(-1) as string }).state;
    expect(must(teamSummary(signed, data, USER)).positions.WR.players.find((p) => p.id === id)?.overall).toBe(now);
    const offer = { partner: "T06", give: [id], get: [must(teamSummary(signed, data, "T06")).positions.WR.players.at(-1)?.id as string] };
    expect(evaluateTrade(signed, data, offer).values?.user.changes.find((c) => c.playerId === id)?.before?.overall).toBe(now);
  });

  it("a week that closes keeps the user's lines, trains every team and refills a short one; the save loads", () => {
    const kicker = must(teamSummary(training, data, "T05")).positions.K.players[0]?.id as string;
    const numbers = { ...training.numbers };
    Reflect.deleteProperty(numbers, kicker);
    const short: FranchiseState = {
      ...training,
      numbers,
      rosters: { ...training.rosters, T05: (training.rosters["T05"] ?? []).filter((x) => x !== kicker) },
      moves: [{ season: 0, week: 1, teamId: "T05", playerId: kicker, kind: "cut" }],
    };
    // T05 can't play without a kicker, so its first game is stored and only the rest are simmed.
    const mine = short.season.schedule.find((g) => g.week === 1 && (g.home === "T05" || g.away === "T05"));
    const full = must(simFranchiseWeek(training, data, { includeUser: true })).state;
    const result = full.season.results.find((r) => r.gameId === mine?.id);
    expect(result).toBeDefined();
    const shut = must(simFranchiseWeek({ ...short, season: { ...short.season, results: result === undefined ? [] : [result] } }, data, { includeUser: true })).state;
    expect(shut.rosters["T05"]).toHaveLength(data.roster.rosterSize);
    expect(shut.moves?.slice(1)).toMatchObject([{ week: 2, teamId: "T05", kind: "sign" }]);
    expect(shut.training?.lines).toHaveLength(1);
    expect(full.training?.lines).toHaveLength(1);
    expect(new Set(full.training?.log.map((e) => e.teamId)).size).toBeGreaterThan(20);
    expect(load(full)).toMatchObject({ training: full.training, rosters: full.rosters });
  });
});
