// The heavy gates of Milestone 2 of docs/specs/m2-plausible-tackler.md (2.4, 2.5, 2.7, 2.8, 2.9) as
// docs/specs/m2-tackler-merged.md amends them (TM-C1, TM-C7, TM-C8), scrimmage plays only, written by
// test-writer from the specs. Same games, kinds and rows as the Milestone 0 sweep
// (plausible-tackler.measure.ts). Kick kinds are reported by that sweep and gated from step 5k.
//
//   ./node_modules/.bin/vitest run --config vitest.heavy.config.ts test/game/tackler-timeline.heavy.test.ts
//   (TACKLER_TIMELINE_GAMES: 40 by default. 1000 is MPT 2.4's own sample, about 1 to 2 h. The strict
//   "no tackler over 1.15" is asked of seeds 1 to 40 by the lead; over more games 2.4's 95% is the gate.)

import { beforeAll, describe, expect, it } from "vitest";
import { CAP, departOf, eventOf, gameScrimmage, gated, natOf, offCtx, placesMoved, rawWhistle, reach, tmC1, whistleAndCarrier } from "../../packages/app/test/tackler-timeline.checks";
import { build, buildOff } from "../../packages/app/test/tackler-timeline.checks";
import { kindOf, measurePlay, quantile, type InterceptorRow } from "./plausible-tackler.measure";
import { timingBudget } from "../../packages/app/test/timing-budget";

const GAMES = Number(process.env["TACKLER_TIMELINE_GAMES"] ?? 40);
/** The lead's strict gate covers these seeds. */
const STRICT = 40;

interface R {
  readonly seed: number;
  readonly name: string;
  readonly kind: string;
  readonly n1: number;
  readonly frame: number;
  readonly frameYards: number;
  readonly c1: string[];
  readonly wait: number;
  readonly on: "max" | "min" | null;
  readonly off: "max" | "min" | null;
  readonly ext: number;
  readonly bad: string[];
}
const rows: R[] = [];
const times: number[] = [];
const icps: InterceptorRow[] = [];
let hookError: string | null = null;

beforeAll(() => {
  try {
    offCtx();
  } catch (e) {
    hookError = (e as Error).message;
  }
  for (let seed = 1; seed <= GAMES; seed++)
    gameScrimmage(seed).forEach((s, i) => {
      const a = performance.now();
      const tl = build(s.ev, s.ratings);
      times.push(performance.now() - a);
      const icp = measurePlay(s.ev, tl, seed, i).icp;
      if (icp !== null) icps.push(icp);
      const m = gated(tl);
      if (m === null) return;
      const r = reach(tl, m);
      const off = hookError === null ? buildOff(s.ev, s.ratings) : null;
      const w = off === null ? null : whistleAndCarrier(s.name, { on: tl, off });
      const clamp = (k: number): "max" | "min" | null => (k < 1 - 1e-9 ? "max" : k > 1 + 1e-9 ? "min" : null);
      rows.push({
        seed,
        name: `${s.name} ${m.slot}`,
        kind: kindOf(s.ev) ?? s.ev.play.kind,
        n1: r.n1,
        frame: r.frame,
        frameYards: r.frameYards,
        c1: tmC1(s.name, tl),
        wait: departOf(m) - eventOf(tl),
        on: clamp(natOf(m).k),
        off: off === null ? null : clamp(natOf(off.marks[0] as typeof m).k),
        ext: off === null ? 0 : rawWhistle(tl) - rawWhistle(off),
        bad: off === null || w === null ? [] : [...w.shorter, ...w.needless, ...w.fasterRaw, ...placesMoved(s.name, { on: tl, off })],
      });
    });
}, 4 * 3_600_000);

const kinds = (): string[] => [...new Set(rows.map((r) => r.kind))].sort();
const needHook = (): void => expect(hookError, "the whistle hook").toBeNull();

describe(`the tackler's run over ${GAMES} games, scrimmage`, () => {
  it("every kind of scrimmage tackler is in it", () => {
    expect(rows.length).toBeGreaterThan(40 * Math.min(GAMES, 1000));
    for (const k of ["run", "completion", "scramble", "interception return"]) expect(kinds()).toContain(k);
  });
  it(`seeds 1 to ${STRICT}: no tackler over 1.15 x his own top from departure to the whistle, none on a demanded leg`, () => {
    const bad = rows.filter((r) => r.seed <= STRICT).flatMap((r) => r.c1);
    expect(bad.length === 0 ? [] : [`${bad.length} violations over ${rows.length} plays`, ...bad.slice(0, 30)]).toEqual([]);
  });
  it("2.4: at most 1.15 x on at least 95% overall and in every kind with 30 or more", () => {
    const share = (rs: R[]): number => rs.filter((r) => r.n1 <= CAP.top + 1e-9).length / rs.length;
    const by = kinds().map((k) => ({ k, n: rows.filter((r) => r.kind === k).length, s: share(rows.filter((r) => r.kind === k)) }));
    console.log(`[tackler-timeline] 2.4: ${(100 * share(rows)).toFixed(2)}% of ${rows.length}; ${by.map((b) => `${b.k} ${(100 * b.s).toFixed(2)}% of ${b.n}`).join(", ")}`);
    expect([share(rows) < 0.95 ? "overall" : "", ...by.filter((b) => b.n >= 30 && b.s < 0.95).map((b) => b.k)].filter((x) => x !== "")).toEqual([]);
  });
  it("2.4: at most 1.5 x on all of them, by key and in any 60 Hz frame", () => {
    const worst = [...rows].sort((a, b) => b.frameYards - a.frameYards).slice(0, 5);
    console.log(`[tackler-timeline] largest 60 Hz steps: ${worst.map((r) => `${r.name} ${r.frameYards.toFixed(3)} yd (${r.frame.toFixed(2)} x)`).join("; ")}`);
    expect(rows.filter((r) => r.n1 > CAP.ceiling || r.frame > CAP.ceiling).map((r) => `${r.name}: ${r.n1.toFixed(2)} x by key, ${r.frame.toFixed(2)} x by frame`).slice(0, 30)).toEqual([]);
  });
  it("2.5 and TM-C8: the share at live.maxMs rises by at most 1 point; extensions by kind are printed (no bound set, Open 7)", () => {
    needHook();
    const at = (w: "on" | "off", c: string): number => rows.filter((r) => r[w] === c).length;
    console.log(`[tackler-timeline] 14 s cap ${at("on", "max")} on, ${at("off", "max")} off; 1.8 s floor ${at("on", "min")} on, ${at("off", "min")} off, of ${rows.length}`);
    for (const k of ["all", ...kinds()]) {
      const xs = rows.filter((r) => k === "all" || r.kind === k).map((r) => r.ext);
      console.log(`[tackler-timeline] 2.5 ${k}: ${xs.length} plays, median ${quantile(xs, 0.5).toFixed(0)}, p95 ${quantile(xs, 0.95).toFixed(0)}, max ${Math.max(...xs).toFixed(0)} raw ms`);
    }
    expect((at("on", "max") - at("off", "max")) / rows.length).toBeLessThanOrEqual(0.01);
  });
  it("2.7, TM-C7: never shorter, equal where not needed, the carrier never faster (raw clock), places unmoved", () => {
    needHook();
    const bad = rows.flatMap((r) => r.bad);
    expect(bad.length === 0 ? [] : [`${bad.length} violations over ${rows.length} plays`, ...bad.slice(0, 30)]).toEqual([]);
  });
  it("2.8 (R-C15): timeline() takes 20 ms or less, median and p95 over up to 1,000 plays (wall clock: a loaded machine can fail it)", () => {
    const xs = times.slice(0, 1000);
    console.log(`[tackler-timeline] timeline(): median ${quantile(xs, 0.5).toFixed(2)}, p95 ${quantile(xs, 0.95).toFixed(2)} ms over ${xs.length}`);
    timingBudget("tackler-timeline 2.8 (R-C15)", { median: quantile(xs, 0.5), p95: quantile(xs, 0.95) }, 20);
  });
  it("2.9: the interceptor's peak x top (reported)", () => {
    console.log(`[tackler-timeline] 2.9: ${icps.length} interceptors, peak x top: median ${quantile(icps.map((r) => r.pkAll), 0.5).toFixed(2)}, p95 ${quantile(icps.map((r) => r.pkAll), 0.95).toFixed(2)}, in flight median ${quantile(icps.map((r) => r.pkFlight), 0.5).toFixed(2)}`);
    expect(icps.length).toBeGreaterThan(0);
  });
});
