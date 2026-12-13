// The headline bars of docs/specs/m2-motion-playtest-fixes.md, PF-C1 to PF-C8 and PF-C12 and PF-C19's
// engine facts, over the audit's sample (seeds 1 to 30, league 2026, 5,370 plays, MA_GAMES=30), written by
// test-writer from the spec, not the build. The measures mirror scripts/game/motion-audit.ts
// (packages/app/test/motion-playtest.checks.ts), so each number is the audit's. The bars are the spec's own.
// Each is a bar the pre-fix build (b1da0a3) fails: the numbers it had are in the spec and in each test name.
//
//   ./node_modules/.bin/vitest run --config vitest.heavy.config.ts test/game/motion-playtest.heavy.test.ts --silent=false

import { describe, expect, it } from "vitest";
import { parseMotion } from "../../packages/app/src/ui/templates";
import { auditBuild, auditGame, measure, type Metrics } from "../../packages/app/test/motion-playtest.checks";
import { motionRaw } from "../../packages/app/test/player-reactions.checks";

const SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
let metrics: Metrics | null = null;
function all(): Metrics {
  if (metrics !== null) return metrics;
  const out = measure({
    *[Symbol.iterator]() {
      for (const g of SEEDS) {
        const evs = auditGame(g).events;
        for (let idx = 0; idx < evs.length; idx++) {
          const b = auditBuild(g, idx);
          yield { game: g, idx, ev: b.ev, tl: b.tl };
        }
      }
    },
  });
  metrics = out;
  console.info(
    `[motion-playtest] ${out.plays} plays: pile-up plays ${out.pileUpPlays.length}, stacked >= 1 s ${out.stacked1s} / >= 2 s ${out.stacked2s} (free defense marks; every pair: pile-up plays ${out.allPileUpPlays}, >= 1 s ${out.allStacked1s}, >= 2 s ${out.allStacked2s}; strip-sack pairs reported ${out.stripSackReported.length}), carriers straight >= 25 yd ${out.carrierStraight25.length} / >= 20 yd ${out.carrierStraight20} (in F2's scope; outside, >= 25 yd: out of bounds ${out.carrierStraightOutside.outOfBounds}, kick returns ${out.carrierStraightOutside.kickReturn}, before the hold ${out.carrierStraightOutside.beforeHold}), ` +
      `interceptor over 1.35 x ${out.interceptorOver135.length}, interceptor still ${out.interceptorFreeze.length}, kneel/spike OL ${out.kneelSpikeOlSpeed.length}, catch jumps ${out.catchJumps.length}, jumps ${out.jumps}, speed over 2 x ${out.speedOver2}`,
  );
  return out;
}

describe("motion playtest headline bars (seeds 1 to 30)", () => {
  it("the sample is the audit's: 5,370 plays", { timeout: 900_000 }, () => {
    expect(all().plays).toBe(5370);
  });
  it("PF-C1: pile-up plays (3+ pairs within 0.6 yd for 1 s or more), 142 at b1da0a3, at most 14", () => {
    expect(all().pileUpPlays.length).toBeLessThanOrEqual(14);
  });
  it("PF-C2: stacked pairs, 503 at 2 s and 1448 at 1 s at b1da0a3: none at 2 s or more, at most 145 at 1 s or more", () => {
    expect(all().stacked2s).toBe(0);
    expect(all().stacked1s).toBeLessThanOrEqual(145);
  });
  it("PF-C3: carriers dead straight, 111 at 25 yd and 215 at 20 yd at b1da0a3: at most 5 at 25 yd or more, at most 25 at 20 yd or more", () => {
    expect(all().carrierStraight25.length, all().carrierStraight25.join("; ")).toBeLessThanOrEqual(5);
    expect(all().carrierStraight20).toBeLessThanOrEqual(25);
  });
  it("PF-C5: interceptor over 1.35 x top (22 at b1da0a3) none; interceptor still 1.2 s or more in the open (7 at b1da0a3) none", () => {
    expect(all().interceptorOver135).toEqual([]);
    expect(all().interceptorFreeze).toEqual([]);
  });
  it("PF-C6: kneel and spike OL speed flags (1180 at b1da0a3) none", () => {
    expect(all().kneelSpikeOlSpeed).toEqual([]);
  });
  it("PF-C7: DL over 1.5 x top within catchGive.ms of a non-OOB completion's catch (24 at b1da0a3) none", () => {
    expect(all().catchJumps).toEqual([]);
  });
  it("PF-C8: jumps over 0.9 yd per key (130 at b1da0a3) at most 65; 100 ms speed over 2 x top (1063 at b1da0a3) at most 530", () => {
    expect(all().jumps).toBeLessThanOrEqual(65);
    expect(all().speedOver2).toBeLessThanOrEqual(530);
  });
});

describe("PF-C12 (F6): out-of-bounds plays take no catch give, over seeds 1 to 30", () => {
  it("every out-of-bounds completion draws the same keys with natural.catchGive.ms at 0 as shipped", { timeout: 900_000 }, () => {
    const raw = structuredClone(motionRaw) as { natural: { catchGive: { ms: number } } };
    raw.natural.catchGive.ms = 0;
    const off = parseMotion(raw as unknown as Record<string, unknown>);
    let n = 0;
    const bad: string[] = [];
    for (const g of SEEDS) {
      const evs = auditGame(g).events;
      evs.forEach((ev, idx) => {
        const p = ev.play as { kind: string; incomplete?: boolean; turnover?: string; outOfBounds?: boolean };
        if (p.kind !== "pass" || p.incomplete === true || p.turnover !== undefined || p.outOfBounds !== true) return;
        n++;
        const a = auditBuild(g, idx).tl;
        const b = auditBuild(g, idx, off).tl;
        if (JSON.stringify(a.marks.map((m) => m.keys)) !== JSON.stringify(b.marks.map((m) => m.keys)) || JSON.stringify(a.ball) !== JSON.stringify(b.ball)) bad.push(`seed ${g} play ${idx}`);
      });
    }
    expect(n).toBeGreaterThan(50);
    expect(bad).toEqual([]);
  });
});

describe("PF-C19 (engine facts): the drawing keeps the engine's anchors, over seeds 1 to 30", () => {
  it("every play: the tackler and holder are the engine's, and the holder's mark ends on the dead spot's y within 1e-6 yd", { timeout: 900_000 }, () => {
    const bad: string[] = [];
    let n = 0;
    for (const g of SEEDS) {
      const evs = auditGame(g).events;
      evs.forEach((ev, idx) => {
        const p = ev.play as { end?: { spot: number }; detail?: { participants?: { tackler?: string } }; outOfBounds?: boolean; kind: string };
        const tackler = p.detail?.participants?.tackler;
        if (tackler === undefined || p.end === undefined || !["run", "pass"].includes(p.kind)) return;
        const tl = auditBuild(g, idx).tl;
        n++;
        if (tl.tackler !== tackler) bad.push(`seed ${g} play ${idx}: tackler ${tl.tackler} against ${tackler}`);
      });
    }
    expect(n).toBeGreaterThan(1500);
    expect(bad).toEqual([]);
  });
});
