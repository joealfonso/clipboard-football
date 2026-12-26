// Advice when players are out (docs/specs/m3-recommendations.md, milestone F review): a team that can't
// line up for any option has an empty decision. The worker must still send it, with its clock advice.
// Nobody is ever out in the app yet (M5), so the absences are added on the way into the recommender.

import { afterEach, expect, it, vi } from "vitest";
import type { Recommendation } from "@clipboard-football/shared";
import { answerSession, averageCoachFor, leagueFromSeed, prepareGame, setupGame, staffFor, startSession } from "@clipboard-football/sim";
import { adviceFor } from "../src/engine/advice";
import { loadRecommendData } from "../../../scripts/recommend/data";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 60_000 });

type Sim = typeof import("@clipboard-football/sim");
const out = vi.hoisted(() => ({ home: [] as string[], away: [] as string[], recommend: null as Sim["recommend"] | null }));
vi.mock("@clipboard-football/sim", async (original) => {
  const sim = await original<Sim>();
  return {
    ...sim,
    recommendInput: ((request, run, sidelines, data) => sim.recommendInput(request, run, { ...sidelines, unavailable: out }, data)) satisfies Sim["recommendInput"],
    recommend: ((kit, input) => (out.recommend ?? sim.recommend)(kit, input)) satisfies Sim["recommend"],
  };
});

const warned = vi.spyOn(console, "warn");
afterEach(() => {
  expect(warned.mock.calls).toEqual([]);
  Object.assign(out, { home: [], away: [], recommend: null });
});

const LEAGUE = 2026;
const { game, ...files } = loadRecommendData();
const kit = prepareGame(game, { standouts: true, closeCalls: true });
const league = leagueFromSeed(game, LEAGUE).teams;
const coach = averageCoachFor(game);

/** Plays a game and gives the advice on each request. */
function play(seed: number, human: "home" | "away", absent: number, see: (advice: Recommendation | null) => boolean | undefined): void {
  const setup = setupGame(league, LEAGUE, seed, () => coach);
  let session = startSession(setup, kit, human);
  while (session.request !== null) {
    const { request } = session;
    // Other players are out on every request, by a fixed step through the roster.
    for (const [i, side] of (["home", "away"] as const).entries()) {
      const { players } = setup[side].pool;
      out[side] = Array.from({ length: absent }, (_, n) => (players[(request.seq * (7 + 4 * i) + seed + 13 * n) % players.length] as (typeof players)[number]).id);
    }
    if (see(adviceFor(files, { session, setup, kit, standouts: true }, request.seq)) === true) return;
    const next = answerSession(session, setup, kit, scriptedAnswer(request, seed));
    if (!next.ok) throw new Error(next.error.message);
    session = next.session;
  }
}

it("an empty decision passes the schema with its clock advice", () => {
  const made: Recommendation = {
    plays: [],
    decision: { options: [] },
    clock: { action: "timeout", path: ["timeout"], rule: "timeoutShare", label: "fitted", share: 0.6, template: "clock.timeout", parts: { share: { type: "share", value: 0.6 } } },
    closeCall: false,
    coach: { ...staffFor(LEAGUE, (league[0] as (typeof league)[number]).name, { staff: files.staff, ratings: game.engine.ratings, names: game.engine.names }).offense, judgedBy: "gameManagement" },
  };
  out.recommend = () => made;
  let sent: Recommendation | null = null;
  play(11, "home", 0, (advice) => (sent = advice) !== null);
  expect(sent).toEqual(made);
});

it("no advice is refused with up to three players out on each side", () => {
  let [advised, empty] = [0, 0];
  for (const seed of [21, 22, 23, 24, 25, 26]) {
    play(seed, seed % 2 === 0 ? "home" : "away", 1 + (seed % 3), (advice) => {
      if (advice === null) return false;
      advised++;
      if (advice.decision?.options.length === 0) empty++;
      return false;
    });
  }
  // The slice must reach the case it is for.
  expect(advised).toBeGreaterThan(500);
  expect(empty).toBeGreaterThan(0);
});
