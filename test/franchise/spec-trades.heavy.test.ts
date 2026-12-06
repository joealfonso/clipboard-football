// M4 milestone G, trades: the long runs (docs/specs/m4-franchise-core.md, criteria G6 and G8).
// Written by the test-writer from the spec and the lead's ruling of 2026-11-29 (the AI's value is its
// whole roster's model value after minus before; createsNeed is measured against the end-of-draft
// baseline). The default-suite tests are packages/sim/test/franchise/spec-trades.test.ts.
//
// G6: 10,000 seeded proposals over ten drafted leagues, each league a chain (an accepted trade is
// kept, so later offers meet traded rosters). None may throw; after every accepted trade both rosters
// pass G6, the numbering rule holds, the AI team's whole-roster value rose by at least the margin,
// and no AI position sits more than maxStarterDrop below its baseline.
//
// G8 is a report, not a gate: acceptance of random valid offers by rating gap, and the change in the
// league's deployed means (the A5 measure, scripts/franchise/measure.ts) after a season's accepted
// trades. Spec silent on how many offers a user makes in a season: 300 random valid offers per league
// before the deadline, all made in one window (rosters change only by trades, so the order of trades
// and games does not change the deployed means).

import { performance } from "node:perf_hooks";
import { describe, expect, it } from "vitest";
import type { FranchiseState, TradeOffer } from "../../packages/shared/src/franchise";
import { evaluateTrade, proposeTrade } from "../../packages/sim/src/franchise/index";
import { POSITIONS, prng, shippedData } from "../../packages/sim/test/franchise/spec-support";
import { seasonStart } from "../../packages/sim/test/franchise/spec-weeks-support";
import {
  baselineBreaks,
  G6_HEAVY_SEEDS,
  G6_HEAVY_TRADES,
  G8_OFFERS_PER_SEASON,
  G8_SEEDS,
  leagueProblems,
  numberingProblems,
  randomOffer,
  ratedIndex,
  rosterProblems,
  specGap,
  specValid,
} from "../../packages/sim/test/franchise/spec-trades-support";
import { addDrafted, deploymentWeights, moments, newTally, ratingNames } from "../../scripts/franchise/measure";

const data = shippedData();
const LONG = 3_600_000;

/**
 * Report lines go straight to the process's stdout: vitest's default reporter drops console.log
 * from a passing test here (checked 2026-11-29, vitest 5.1.0; --reporter=verbose shows it), so a
 * report printed with console.log is lost on a green run.
 */
function report(text: string): void {
  process.stdout.write(`${text}\n`);
}

describe("G6: 10,000 seeded trades never throw and never break a roster", () => {
  it(`${G6_HEAVY_TRADES} proposals over ${G6_HEAVY_SEEDS.length} leagues`, { timeout: LONG }, () => {
    const t0 = performance.now();
    const perLeague = G6_HEAVY_TRADES / G6_HEAVY_SEEDS.length;
    const problems: string[] = [];
    let proposals = 0;
    let thrown = 0;
    let accepted = 0;
    let valid = 0;
    const codes: Record<string, number> = {};
    for (const seed of G6_HEAVY_SEEDS) {
      let s: FranchiseState = seasonStart(data, seed);
      const rand = prng(seed);
      for (let i = 0; i < perLeague; i++) {
        const offer = randomOffer(s, data, rand);
        const isValid = specValid(s, data, offer);
        if (isValid) valid++;
        proposals++;
        let out: ReturnType<typeof proposeTrade>;
        try {
          out = proposeTrade(s, data, offer);
        } catch (e) {
          thrown++;
          problems.push(`seed ${seed}: threw on ${JSON.stringify(offer)}: ${String(e)}`);
          continue;
        }
        codes[out.answer.code] = (codes[out.answer.code] ?? 0) + 1;
        if (out.answer.code !== "accepted") {
          if (out.state !== s) problems.push(`seed ${seed}: a refused offer changed the state`);
          continue;
        }
        if (!isValid) problems.push(`seed ${seed}: an invalid offer was accepted: ${JSON.stringify(offer)}`);
        accepted++;
        const { gap } = specGap(s, data, offer);
        if (gap < data.tradeAi.requiredMargin - 1e-9) problems.push(`seed ${seed}: accepted with whole-roster gain ${gap}`);
        for (const t of [s.settings.userTeam, offer.partner]) problems.push(...rosterProblems(out.state, data, t).map((x) => `seed ${seed}: ${x}`));
        problems.push(...numberingProblems(s, out.state, data, offer).map((x) => `seed ${seed}: ${x}`));
        problems.push(...baselineBreaks(out.state, data).map((x) => `seed ${seed}: ${x}`));
        if (JSON.stringify(out.state.players) !== JSON.stringify(s.players)) problems.push(`seed ${seed}: the players changed`);
        s = out.state;
      }
      problems.push(...leagueProblems(s, data).map((x) => `seed ${seed} at the end: ${x}`));
    }
    const ms = performance.now() - t0;
    report(`G6 heavy: ${proposals} proposals (${valid} valid by the spec), ${accepted} accepted, ${thrown} threw, ${(ms / 1000).toFixed(1)} s; codes ${JSON.stringify(codes)}`);
    expect(proposals).toBe(G6_HEAVY_TRADES);
    expect(thrown).toBe(0);
    expect(accepted).toBeGreaterThan(200);
    expect(problems.slice(0, 20)).toEqual([]);
  });
});

describe("G8 (report, not gated): acceptance by rating gap, and the league's deployed means after a season's trades", () => {
  it("prints the report", { timeout: LONG }, () => {
    const weights = deploymentWeights(data.game);
    const before = newTally();
    const after = newTally();
    // Rating gap: the mean overall the AI team gets minus the mean it gives, per player.
    const buckets = new Map<number, { n: number; yes: number }>();
    const byK = new Map<number, { n: number; yes: number }>();
    let trades = 0;
    for (const seed of G8_SEEDS) {
      const start = seasonStart(data, seed);
      addDrafted(before, data, start, weights);
      let s = start;
      const rand = prng(seed + 1);
      let made = 0;
      let tries = 0;
      while (made < G8_OFFERS_PER_SEASON && tries < G8_OFFERS_PER_SEASON * 50) {
        tries++;
        const offer: TradeOffer = randomOffer(s, data, rand);
        if (!specValid(s, data, offer)) continue;
        made++;
        const rated = ratedIndex(s, data);
        const mean = (ids: readonly string[]): number => ids.reduce((x, id) => x + (rated.get(id)?.overall ?? 0), 0) / ids.length;
        const gap = mean(offer.give) - mean(offer.get);
        const key = Math.max(-25, Math.min(25, Math.round(gap / 5) * 5));
        const yes = evaluateTrade(s, data, offer).answer.code === "accepted";
        const b = buckets.get(key) ?? { n: 0, yes: 0 };
        buckets.set(key, { n: b.n + 1, yes: b.yes + (yes ? 1 : 0) });
        const k = byK.get(offer.give.length) ?? { n: 0, yes: 0 };
        byK.set(offer.give.length, { n: k.n + 1, yes: k.yes + (yes ? 1 : 0) });
        if (yes) {
          s = proposeTrade(s, data, offer).state;
          trades++;
        }
      }
      addDrafted(after, data, s, weights);
    }
    const lines: string[] = [];
    lines.push(`G8: ${G8_SEEDS.length} leagues, ${G8_OFFERS_PER_SEASON} random valid offers each (seeded), ${trades} accepted`);
    lines.push("Acceptance by rating gap (mean overall the AI gets minus the mean it gives, per player, rounded to 5; ends clamped at +-25):");
    for (const key of [...buckets.keys()].sort((a, b) => a - b)) {
      const b = buckets.get(key) as { n: number; yes: number };
      lines.push(`  gap ${key >= 0 ? "+" : ""}${key}: ${b.yes}/${b.n} = ${((100 * b.yes) / b.n).toFixed(1)}%`);
    }
    for (const k of [...byK.keys()].sort()) {
      const b = byK.get(k) as { n: number; yes: number };
      lines.push(`  ${k} for ${k}: ${b.yes}/${b.n} = ${((100 * b.yes) / b.n).toFixed(1)}%`);
    }
    lines.push("Deployed mean after minus before, every position rating (A5's measure, drafted leagues before and after the season's trades):");
    let worst = { key: "", d: 0 };
    for (const pos of POSITIONS) {
      const row: string[] = [];
      for (const r of ratingNames(pos)) {
        const d = moments(after, pos, r).mean - moments(before, pos, r).mean;
        if (Math.abs(d) > Math.abs(worst.d)) worst = { key: `${pos}.${r}`, d };
        row.push(`${r} ${d >= 0 ? "+" : ""}${d.toFixed(2)}`);
      }
      lines.push(`  ${pos}: ${row.join(", ")}`);
    }
    lines.push(`  largest change: ${worst.key} ${worst.d.toFixed(3)} (A5's tolerance for the drafted league is 0.5)`);
    report(lines.join("\n"));
    expect(trades).toBeGreaterThan(0);
  });
});
