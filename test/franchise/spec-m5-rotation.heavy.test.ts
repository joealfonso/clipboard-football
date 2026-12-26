// M5 milestone B, criterion B2 in full (docs/specs/m5-rosters-systems.md): over 8 drafted leagues,
// each depth slot's mean share of his side's run and pass snaps is within 0.03 of target, the target
// being the exported slotShares for his team's count at the position (docs/DECISIONS.md, M5
// milestone B). Seeds 7811 to 7818, not tuning seeds; whole regular seasons; every slot any team has.
// Played with rotation alone.
//
// "Level of play" (docs/MODEL.md; since milestone E `level` is the change from everything off to
// everything on, training included): over the same seeds and whole regular seasons, the mean engine
// rating of the men on the field at each rotating position, weighted as the overall is, in a
// franchise with everything on and every team training is within 0.5 points of the same league with
// everything off. Run and pass snaps, standouts on. The limit was set before the first run.

import { describe, expect, it, vi } from "vitest";
import { ROTATING_POSITIONS } from "../../packages/shared/src/franchise";
import type { FranchiseData, FranchiseState } from "../../packages/shared/src/franchise";
import type { Player, Position, TeamPool } from "../../packages/shared/src/engine";
import { aiProjectPick, createFranchise, franchiseKit, gameSetup, playFranchiseGame, runDraft, setAutoDraft, setProject, simFranchiseWeek } from "../../packages/sim/src/franchise";
import { gamePlayers, type GameEvent } from "../../packages/sim/src/loop/play";
import { drafted, onFieldOf, rosterData, satStarters, tally, type PlayEvent, type SlotTally } from "../../packages/sim/test/franchise/spec-m5-rotation-support";
import { value } from "../../packages/sim/test/franchise/spec-support";

/** While set, told the players every dead ball was played with and the events it added. */
const spy = vi.hoisted(() => ({ watch: null as null | ((players: unknown, added: unknown[]) => void) }));

vi.mock("../../packages/sim/src/loop/play", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../packages/sim/src/loop/play")>();
  return {
    ...actual,
    stepGame: (...args: Parameters<typeof actual.stepGame>) => {
      const from = args[0].events.length;
      const next = actual.stepGame(...args);
      spy.watch?.(args[3], next.events.slice(from));
      return next;
    },
  };
});

const SEEDS = [7811, 7812, 7813, 7814, 7815, 7816, 7817, 7818] as const;
const TOLERANCE = 0.03;
const LEVEL_TOLERANCE = 0.5;

describe("B2: depth-slot shares over 8 drafted leagues", () => {
  it(`each slot is within ${TOLERANCE} of target, and no QB, K or P sits`, () => {
    const data = rosterData();
    const slots = new Map<string, SlotTally>();
    for (const seed of SEEDS) {
      const state = drafted(data, seed, "T00", { rotation: true });
      const kit = franchiseKit(data, state.settings);
      for (const g of state.season.schedule) {
        const record = playFranchiseGame(state, data, gameSetup(state, data, g), kit);
        tally(slots, state, data, g, record);
        expect(satStarters(state, data, g, record).problems).toEqual([]);
      }
    }
    const rows = [...slots].map(([k, t]) => ({ k, got: t.got / t.n, target: t.target / t.n, n: t.n }));
    const worst = [...rows].sort((a, b) => Math.abs(b.got - b.target) - Math.abs(a.got - a.target))[0];
    console.log("B2 worst slot", worst);
    expect(rows.filter((r) => Math.abs(r.got - r.target) > TOLERANCE)).toEqual([]);
  });
});

// ---------------------------------------------------------------- level of play

type Means = Map<Position, { sum: number; n: number }>;
const SNAPS: ReadonlySet<string> = new Set(["run", "pass", "sack", "scramble"]);

/** A man's engine ratings weighted as his position's overall weighs them. */
function weighted(data: FranchiseData, p: Player): number {
  const weights = Object.entries(data.overallWeights[p.position] as Readonly<Record<string, number>>);
  const all: Readonly<Record<string, number>> = { ...p.ratings, ...p.skills };
  return weights.reduce((a, [r, w]) => a + (all[r] as number) * w, 0) / weights.reduce((a, [, w]) => a + w, 0);
}

/** Adds every man on the field on the run and pass snaps among `events`, at the ratings in `pools`. */
function addSnaps(into: Means, data: FranchiseData, pools: { home: TeamPool; away: TeamPool }, events: readonly GameEvent[]): void {
  const snaps = events.filter((e): e is PlayEvent => e.t === "play" && SNAPS.has(e.play.kind));
  if (snaps.length === 0) return;
  const byId = new Map([...pools.home.players, ...pools.away.players].map((p) => [p.id, p]));
  for (const e of snaps) {
    const on = onFieldOf(e);
    if (on === undefined) continue;
    for (const side of [on.offense, on.defense]) {
      for (const p of ROTATING_POSITIONS) {
        for (const id of (side[p] ?? []) as readonly string[]) {
          let row = into.get(p);
          if (row === undefined) into.set(p, (row = { sum: 0, n: 0 }));
          row.sum += weighted(data, byId.get(id) as Player);
          row.n++;
        }
      }
    }
  }
}

function league(data: FranchiseData, seed: number, everything: boolean): FranchiseState {
  const made = value(createFranchise(data, { seed, userTeam: "T00", standouts: true, ...(everything ? { roster: { depth: true, rotation: true, injuries: true }, training: true } : {}) }));
  const state = value(runDraft(value(setAutoDraft(made, true)), data)).state;
  if (!everything) return state;
  // The user's team names a project as an AI team would, so all 32 train.
  const pick = aiProjectPick(state, data, "T00");
  return value(setProject(state, data, (pick as NonNullable<typeof pick>).playerId));
}

describe("level of play: everything on against everything off, over 8 leagues' regular seasons", () => {
  it(`each rotating position's mean on-field engine rating moves by no more than ${LEVEL_TOLERANCE}`, () => {
    const data = rosterData();
    const [on, off]: [Means, Means] = [new Map(), new Map()];
    for (const seed of SEEDS) {
      // Week by week, so injuries and training build up.
      let state = league(data, seed, true);
      let games = 0;
      spy.watch = (players, added) => addSnaps(on, data, players as { home: TeamPool; away: TeamPool }, added as GameEvent[]);
      while (state.phase === "regularSeason") {
        const run = value(simFranchiseWeek(state, data, { includeUser: true }));
        games += run.state.season.results.length - state.season.results.length;
        state = run.state;
      }
      spy.watch = null;
      expect(games).toBe(272);
      expect(state.injuries?.length ?? 0).toBeGreaterThan(50);
      expect(state.training?.log.length ?? 0).toBeGreaterThan(100);

      // With everything off nothing carries from week to week: every game plays from the drafted league.
      const plain = league(data, seed, false);
      expect(plain.settings.roster).toBeUndefined();
      expect(plain.training).toBeUndefined();
      expect(plain.rosters).toEqual(state.rosters);
      const kit = franchiseKit(data, plain.settings);
      for (const g of plain.season.schedule) {
        const setup = gameSetup(plain, data, g);
        addSnaps(off, data, gamePlayers(setup, kit.data), playFranchiseGame(plain, data, setup, kit).events);
      }
    }
    const changes = ROTATING_POSITIONS.map((p) => {
      const [a, b] = [on.get(p) as { sum: number; n: number }, off.get(p) as { sum: number; n: number }];
      return { p, change: a.sum / a.n - b.sum / b.n, snaps: a.n };
    });
    console.log(`level of play, everything on less off, ${SEEDS.length} leagues:`, changes.map((c) => `${c.p} ${c.change.toFixed(3)}`).join(", "));
    // Guards that both sides were measured: tens of thousands of man-snaps a position.
    for (const c of changes) expect(c.snaps, c.p).toBeGreaterThan(50_000);
    expect(changes.filter((c) => Math.abs(c.change) > LEVEL_TOLERANCE)).toEqual([]);
    // spec-support lowers the default timeout; this takes a few minutes.
  }, 900_000);
});
