// Gap check for docs/specs/m2-strip-sack-yards.md, written by test-writer from the spec.
//
// A1 asks for "between 0 and 30" on the four app games; strip-sack-yards.spec.test.ts checks that
// range. The spec's Results pin the numbers: "A1. The four reported plays now book 6, 6, 9 and 0
// sack yards (were 44, 39, 74 and 89)", and the 2026-11-20 amendment "moves ... no sack number".
// A range of 0 to 30 lets a fumble spot read off the wrong field of the tuple (or the right one
// with the wrong sign, on a short sack) through; the measured numbers do not.
//
// The games and the play numbering are the ones strip-sack-yards.spec.test.ts reads the spec with:
// playGame(seed, seed % 2 === 0 ? "home" : "away", seed), play N is the N-th play event from 1.

import { describe, expect, it } from "vitest";
import { boxScore, type GameRecord } from "@clipboard-football/sim";
import { readDetail, type GameState, type PlayEvent } from "../src/engine/types";
import { playRecordedGame as playGame, prepared } from "./support";

const rules = prepared().data.engine.rules;
/** Seed, play, the sack yards the spec's Results measured after the fix, and before it. */
const FOUR: readonly (readonly [number, number, number, number])[] = [
  [34, 101, 6, 44],
  [333, 152, 6, 39],
  [502, 34, 9, 74],
  [747, 129, 0, 89],
];

describe("A1 (Results): the four reported strip-sacks book 6, 6, 9 and 0 sack yards, were 44, 39, 74 and 89", { timeout: 120_000 }, () => {
  for (const [seed, n, now, was] of FOUR) {
    it(`seed ${seed} play ${n}: ${now} sack yards on the team box, and the return (${was}) is what the old count would have booked`, () => {
      const g = playGame(seed, seed % 2 === 0 ? "home" : "away", seed);
      let count = 0;
      const at = g.events.findIndex((e) => e.t === "play" && ++count === n);
      expect(at).toBeGreaterThanOrEqual(0);
      const ev = g.events[at] as PlayEvent;
      expect(ev.play.kind).toBe("sack");
      const los = ev.before.spot;
      expect(los - (readDetail(ev.play).fumbleSpot as number)).toBe(now);
      // The return the box used to book: line to the offense's goal line.
      expect(los - Math.max(0, (ev.play as { end: { spot: number } }).end.spot)).toBe(was);
      const record = (events: typeof g.events): GameRecord => ({
        schemaVersion: 2, seed, leagueSeed: 2026, gameType: "regularSeason", rules: { id: rules.id, hash: "test" }, dataHashes: {},
        teams: { home: "home", away: "away" }, events, final: g.state as GameState, inputs: 0,
      });
      const off = ev.before.possession;
      expect(boxScore(record([ev]), rules)[off].sackYards).toBe(now);
    });
  }
});
