// The coordinators' side of the worker (docs/specs/m3-recommendations.md, milestone F): each team's
// staff and the advice on a pending request, for quick play (session.ts) and Franchise mode
// (franchise.ts). Advice reads the game and never touches it: no generator is passed in, nothing is
// kept, nothing is saved. A failure here costs the advice, never the game.
//
// Worker only: it reads the sim and zod (test/bundle.test.ts).

import { recommendationSchema, staffSchema } from "@clipboard-football/shared";
import type { GameData, Recommendation, RecommendData, Staff } from "@clipboard-football/shared";
import { gamePlayers, recommend, recommendInput, recommendKit, staffFor, type GameKit, type GameSetup, type LineupHook, type RecommendKit, type Session as EngineSession } from "@clipboard-football/sim";

/** data/coach/staff.json, data/recommend/config.json and reasons.json, checked (engine/data.ts loadRecommendFiles). */
export type RecommendFiles = Omit<RecommendData, "game">;

/** A game as it stands, with the kit it is played with. */
export interface AdvisedGame {
  readonly session: EngineSession;
  readonly setup: GameSetup;
  readonly kit: GameKit;
  /** Whether the kit plays with standout plays. */
  readonly standouts: boolean;
  /** Who plays the next dead ball, in a franchise with rotation or injuries. The advice must read the men who play. Without one the setup's depth order plays. */
  readonly lineup?: LineupHook | undefined;
}

/** The recommender's kits, one per game data and standouts setting. The title game's neutral-site data is its own. */
const kits = new WeakMap<RecommendFiles, WeakMap<GameData, Map<boolean, RecommendKit>>>();

function kitFor(files: RecommendFiles, game: GameData, standouts: boolean): RecommendKit {
  let byData = kits.get(files);
  if (byData === undefined) kits.set(files, (byData = new WeakMap()));
  let byStandouts = byData.get(game);
  if (byStandouts === undefined) byData.set(game, (byStandouts = new Map()));
  let kit = byStandouts.get(standouts);
  if (kit === undefined) byStandouts.set(standouts, (kit = recommendKit({ game, ...files }, { standouts })));
  return kit;
}

const staffOf = (files: RecommendFiles, game: GameData, leagueSeed: number, team: string): Staff => staffFor(leagueSeed, team, { staff: files.staff, ratings: game.engine.ratings, names: game.engine.names });

/** What `make` gives, or null with a console warning when it throws or `check` finds a problem. */
function checked<T>(what: string, make: () => T, check: (v: T) => string | null): T | null {
  try {
    const v = make();
    const problem = check(v);
    if (problem === null) return v;
    console.warn(`${what} failed its schema: ${problem}`);
  } catch (e) {
    console.warn(`${what} failed`, e);
  }
  return null;
}

/** A team's coordinators, for TeamSummary: nothing when their data didn't load. */
export function staffField(files: RecommendFiles | null, game: GameData, leagueSeed: number, team: string): { readonly staff?: Staff } {
  if (files === null) return {};
  const staff = checked(`the staff of ${team}`, () => staffOf(files, game, leagueSeed, team), (v) => staffSchema.safeParse(v).error?.message ?? null);
  return staff === null ? {} : { staff };
}

/**
 * The advice on request `seq`, or null: no game, not the pending request, a request with no advice
 * (the opening toss), no data, or a game outside a league. The staffs come from the setup's league seed: quick play's league
 * seed, the franchise's own seed in Franchise mode.
 */
export function adviceFor(files: RecommendFiles | null, game: AdvisedGame | null, seq: number): Recommendation | null {
  const request = game?.session.request ?? null;
  if (files === null || game === null || request === null || request.seq !== seq) return null;
  const { session, setup, kit, standouts, lineup } = game;
  const { leagueSeed } = setup;
  if (leagueSeed === null) return null;
  return checked(
    `the advice on request ${seq} (seed ${setup.seed})`,
    () => {
      const advisor = kitFor(files, kit.data, standouts);
      const staffs = { home: staffOf(files, kit.data, leagueSeed, setup.home.name), away: staffOf(files, kit.data, leagueSeed, setup.away.name) };
      const players = lineup === undefined || session.run === null ? gamePlayers(setup, kit.data) : lineup(session.run);
      const input = recommendInput(request, session.run, { players, staffs }, advisor.data);
      return input === null ? null : recommend(advisor, input);
    },
    (v) => (v === null ? null : (recommendationSchema.safeParse(v).error?.message ?? null)),
  );
}
