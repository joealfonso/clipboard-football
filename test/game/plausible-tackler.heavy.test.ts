// Spec gates for docs/specs/m2-plausible-tackler.md, written by test-writer from the spec.
// Milestone 0 (the baseline sweep, no gate): game seeds 1 to 1,000 on league seed 2026, every live
// play's timeline at 1x, with the measurements in plausible-tackler.measure.ts. Printed as the
// docs/PERF.md "Tackler reach" block.
// Milestone 1, against the committed baseline (plausible-tackler.baseline.json, measured on
// pre-Milestone 1 crediting; never regenerate it from a later engine):
// - 1.5 (completions): the timeline's catch x within 8 yd of the engine's ball x on at least 90%.
// - 1.7: the share of completion tacklers lined up on the other side of the middle is at most a third of the baseline's.
// - 1.8: no position's share of the tackles moves more than 5 points; CBs, DLs and safeties keep theirs.
// - 1.10: the plays with a tackler, per team per game, are the baseline's.
//
//   ./node_modules/.bin/vitest run --config vitest.heavy.config.ts test/game/plausible-tackler.heavy.test.ts
//   (TACKLER_GAMES=30 for a quick look: 1.7 and 1.8 are then noisy; the gate is the default 1,000.
//   TACKLER_OUT=<file> writes the summary as JSON and the PERF block beside it, as <file>.md.)

import { writeFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { engineBallX } from "./plausible-tackler.engine";
import { isFar, KINDS, markdown, measureGame, quantile, readJson, shareOf, summarize, type GameRows, type Summary } from "./plausible-tackler.measure";

const GAMES = Number(process.env["TACKLER_GAMES"] ?? 1000);
const baseline = readJson("test/game/plausible-tackler.baseline.json") as Summary & { readonly provenance: { readonly commit: string } };

const games: GameRows[] = [];
let sum: Summary;

beforeAll(() => {
  for (let seed = 1; seed <= GAMES; seed++) games.push(measureGame(seed));
  sum = summarize(games);
  const block = markdown(sum, "Measured on the working tree.");
  console.log(`[plausible-tackler]\n${block}`);
  const out = process.env["TACKLER_OUT"];
  if (out !== undefined) {
    writeFileSync(out, JSON.stringify(sum) + "\n");
    writeFileSync(`${out}.md`, block);
  }
}, 4 * 3_600_000);

describe(`Milestone 0: the sweep over ${GAMES} games (a report, no gate on the numbers)`, () => {
  it("0.1: every game and every kind is in it, and every tackler play has its departure, peaks, leg mean, whistle and clamp", () => {
    const rows = games.flatMap((g) => g.rows);
    expect(games.map((g) => g.seed)).toEqual(Array.from({ length: GAMES }, (_, i) => i + 1));
    // Rare kinds need a full run (a two-point try with a tackler, a strip-sack return).
    if (GAMES >= 200) for (const k of KINDS) expect(rows.filter((r) => r.kind === k).length, k).toBeGreaterThan(0);
    const bad = rows.filter((r) => ![r.dep, r.read, r.whistle, r.pkDep, r.pkAll, r.pkDep100, r.pkAll100, r.distRead, r.ext, r.top].every((x) => Number.isFinite(x)) || Number.isNaN(r.needMean) || r.alignX === null);
    expect(bad.slice(0, 5)).toEqual([]);
    expect(rows.length).toBeGreaterThan(40 * GAMES);
  });

  it("0.1: no tackler play is missing (every play credited with a tackler has a row)", () => {
    for (const g of games) expect(g.rows.length, `seed ${g.seed}`).toBe(g.tackles.home + g.tackles.away);
  });

  it("0.2: the credits cover inside and outside runs, completions and kick coverage, and the far tacklers and interceptors", () => {
    for (const k of ["insideRun", "outsideRun", "completion", "kick coverage"]) expect(Object.values(sum.credits[k] ?? {}).reduce((a, b) => a + b, 0), k).toBeGreaterThan(0);
    expect(sum.far.n).toBeGreaterThan(0);
    expect(sum.far.far).toBe(games.flatMap((g) => g.rows).filter(isFar).length);
    if (GAMES >= 50) expect(sum.interceptor.n).toBeGreaterThan(0);
  });

  it("the committed baseline is the 1,000 games the spec names", () => {
    expect(baseline.games).toBe(1000);
    expect(baseline.firstSeed).toBe(1);
    expect(baseline.tackles.length).toBe(1000);
  });
});

describe("Milestone 1 gates", () => {
  it("1.5: the timeline's catch x is within 8 yd of the engine's ball x on at least 90% of completions (worst 20 listed)", () => {
    const xs = games.flatMap((g) => g.catches).map((c) => ({ ...c, engine: engineBallX(c.formation, c.leaf, c.target) }));
    const missing = xs.filter((c) => c.engine === undefined);
    expect([...new Set(missing.map((c) => `${c.formation} ${c.leaf} ${c.target}`))], "no engine ball point for").toEqual([]);
    const off = xs.map((c) => ({ ...c, d: Math.abs(c.catchX - (c.engine as number)) }));
    const share = off.filter((c) => c.d <= 8).length / off.length;
    const worst = [...off].sort((a, b) => b.d - a.d).slice(0, 20);
    console.log(`[plausible-tackler] 1.5: ${off.length} completions, within 8 yd on ${(100 * share).toFixed(1)}% (p50 ${quantile(off.map((c) => c.d), 0.5).toFixed(1)}, p95 ${quantile(off.map((c) => c.d), 0.95).toFixed(1)} yd); worst 20:\n${worst.map((c) => `  seed ${c.seed} play ${c.idx} ${c.formation} ${c.leaf} ${c.target} ${c.cls ?? ""}: caught ${c.catchX.toFixed(1)}, engine ${(c.engine as number).toFixed(1)}`).join("\n")}`);
    expect(off.length).toBeGreaterThan(20 * GAMES);
    expect(share).toBeGreaterThanOrEqual(0.9);
  });

  it("1.7: the share of completion tacklers lined up across the middle from the catch is at most a third of the baseline's", () => {
    const was = baseline.far.far / baseline.far.n;
    const now = sum.far.far / sum.far.n;
    console.log(`[plausible-tackler] 1.7: ${(100 * was).toFixed(2)}% (baseline) to ${(100 * now).toFixed(2)}%; the bound is ${((100 * was) / 3).toFixed(2)}%`);
    expect(sum.far.n).toBeGreaterThan(15 * GAMES);
    expect(now).toBeLessThanOrEqual(was / 3);
  });

  it.each(["run", "completion", "kick coverage"])("1.8: every position's share within %s moves by at most 5 points", (group) => {
    const was = baseline.credits[group] ?? {};
    const now = sum.credits[group] ?? {};
    const moved = [...new Set([...Object.keys(was), ...Object.keys(now)])].sort().map((p) => ({ p, was: shareOf(was, p), now: shareOf(now, p) }));
    console.log(`[plausible-tackler] 1.8 ${group}: ${moved.map((m) => `${m.p} ${(100 * m.was).toFixed(1)}% to ${(100 * m.now).toFixed(1)}%`).join(", ")}`);
    expect(moved.length).toBeGreaterThan(0);
    expect(moved.filter((m) => !(Math.abs(m.now - m.was) <= 0.05)).map((m) => `${m.p}: ${(100 * m.was).toFixed(1)}% to ${(100 * m.now).toFixed(1)}%`)).toEqual([]);
  });

  it("1.8: CBs still tackle on outside throws (|x| 12 or more): at least their baseline share of all completions", () => {
    const was = shareOf(baseline.credits["completion"], "CB");
    const now = shareOf(sum.credits["completion |x|>=12"], "CB");
    console.log(`[plausible-tackler] 1.8 CB: ${(100 * now).toFixed(1)}% on |x| >= 12 against ${(100 * was).toFixed(1)}% of all completions at the baseline`);
    expect(now).toBeGreaterThanOrEqual(was);
  });

  it("1.8: DL tackle less on outside runs than on inside runs", () => {
    const inside = shareOf(sum.credits["insideRun"], "DL");
    const outside = shareOf(sum.credits["outsideRun"], "DL");
    console.log(`[plausible-tackler] 1.8 DL: ${(100 * inside).toFixed(1)}% inside, ${(100 * outside).toFixed(1)}% outside`);
    expect(outside).toBeLessThan(inside);
  });

  it("1.8: safeties keep the long ones: at least 40% of the tackles on 20+ yd completions", () => {
    const s = shareOf(sum.credits["completion c20"], "S");
    console.log(`[plausible-tackler] 1.8 S on c20: ${(100 * s).toFixed(1)}%`);
    expect(s).toBeGreaterThanOrEqual(0.4);
  });

  it("1.10: the plays with a tackler, per team and game, are the baseline's", () => {
    const bad = sum.tackles.flatMap((t, i) => (t[0] === baseline.tackles[i]?.[0] && t[1] === baseline.tackles[i]?.[1] ? [] : [`seed ${i + 1}: ${t.join("-")}, baseline ${(baseline.tackles[i] ?? []).join("-")}`]));
    expect(bad.slice(0, 10)).toEqual([]);
  });
});
