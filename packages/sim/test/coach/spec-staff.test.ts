// Independent tests of docs/specs/m3-recommendations.md milestone A: A2, A3, A5, A6 and A7.
// A1 and A4 (20,000 staffs, the spec's tolerances) are already covered by staff.smoke.test.ts.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { ESLint } from "eslint";
import ts from "typescript";
import { describe, expect, expectTypeOf, it } from "vitest";
import type { Situation } from "../../../shared/src/types";
import { STYLE_STEPS, type OffenseStyle, type StyleStep } from "../../../shared/src/recommend";
import { loadGameData } from "../../../../scripts/game/data";
import { loadStaffData } from "../../../../scripts/recommend/data";
import { defenseShares } from "../../src/caller/defense";
import { offenseShares, type OffenseLeaf } from "../../src/caller/offense";
import { staffFor } from "../../src/coach/staff";
import { blitzPresets, tiltDefenseShares, tiltOffenseShares, type PresetShare } from "../../src/coach/style";
import { leagueFromSeed } from "../../src/loop/league";
import type { Rng } from "../../src/rng";

const simDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const repoRoot = resolve(simDir, "../..");
const game = loadGameData();
const data = loadStaffData(game);
const caller = game.engine.caller;
const teamNames = game.teamNames.teams.map((t) => `${t.place} ${t.nickname}`);
const blitz = blitzPresets(caller.config);

describe("A2: the same inputs give the same staff", () => {
  const cases = [[2026, teamNames[0] as string], [1, teamNames[7] as string], [987654321, teamNames[31] as string]] as const;

  it("across 1,000 calls, with other staffs generated in between", () => {
    const first = cases.map(([seed, name]) => JSON.stringify(staffFor(seed, name, data)));
    for (let i = 0; i < 1000; i++) {
      staffFor(i, teamNames[i % teamNames.length] as string, data);
      const [seed, name] = cases[i % cases.length]!;
      expect(JSON.stringify(staffFor(seed, name, data))).toBe(first[i % cases.length]);
    }
  });

  it("in a fresh process", () => {
    const url = (p: string): string => JSON.stringify(pathToFileURL(join(repoRoot, p)).href);
    const script = `
      const { loadStaffData } = await import(${url("scripts/recommend/data.ts")});
      const { staffFor } = await import(${url("packages/sim/src/coach/staff.ts")});
      const data = loadStaffData();
      console.log(JSON.stringify(${JSON.stringify(cases)}.map(([s, n]) => staffFor(s, n, data))));`;
    const out = execFileSync(process.execPath, ["--import", "./scripts/engine/register.mjs", "--input-type=module", "-e", script], { cwd: repoRoot, encoding: "utf8" });
    expect(out.trim()).toBe(JSON.stringify(cases.map(([s, n]) => staffFor(s, n, data))));
  }, 30_000);
});

/**
 * sha256 of JSON.stringify(leagueFromSeed(data, seed).teams), recorded from a checkout of 0ed5416,
 * the tree before milestone A. A deliberate change to the players or the generator changes these.
 */
const BEFORE_A: Readonly<Record<number, string>> = {
  1: "81c30964e92dca047fea396717ed1f95416616376770a7d791687239017ab650",
  2: "60a3a99dfe5b05f05c8fd26d1db074af48eb8a9fe9d1102fbda024d4dafdc8d7",
  3: "80f38d9ef9a582e7650bb3bce51c85eca93f9963b381b4cc335b8453ce2b1486",
  4: "3543c6c473561e5adb882af768655e1e68d6f1cd08f88f5a78cda7d377d15fc5",
  5: "019c31feeaff13cf7da01d316df54f9bf60e110c4db9af9adbd4058c0e6427c0",
  6: "6e1b9a3709b60fe3a34e9e47f5202c6b4c1391c7ed20147aafa9dc9cea3ef02c",
  7: "b1fb2e7f75f19ba9c871aed47fdbd39a572dd084a4cb1e51fc5cc9ab0b80bd6f",
  8: "8af1411abed8326af215112e91ff61496cec397c9bd2a54db5e9293a261b4c03",
  9: "8a7a202f8c4ed1e3732bc4ff323f24f36e0eb2d436cdb85c43d0c8360d2148df",
  10: "a464aa719404ad3e044032cea19c9b67dfd3cae83f0a6b4e6fd079b4dd03c7ff",
  11: "8534b3943f42fb9d36d0794cacb1d9f42ea5d568704c23aef8bd2e2fe4f22022",
  12: "6f1e81d83d82cfb5c9dc3bad9a94337f79a5e44434206cc9164c2fc35173026c",
  13: "91b7a451c2de706e726d8a74841f780769adcedda65324fa3e54280a918514aa",
  14: "d714d52653ae7e311fa22ecda1da766fcccbcc68c4a7b765781d17dc934a0faf",
  15: "fc7f8b7b1750c19da7bc69c7d43ce2c1c535cf3be23e58db1c903f47bb7c456b",
  16: "6cde55dfb686d6a02a6daef0e36eb0afd14b7222b40bbe769753052494d0e3e2",
  17: "a9380f2b23ca41a405372fc94616eae825c60c4060987f75485c8b419e6cdc73",
  18: "047a980b2c7d70225901bb6687b1d8d7df4d2944adbee4e04dc7c93347f729fe",
  19: "e3fa0cac90410ff2ed823c5a0158a4fb978bf2aa5d1c13f1d21a5e1ad783e085",
  20: "cd3b7b3d0ebf47dc6e29812c6cc64a36670e504809f839e6eaac1d7662d34829",
  2026: "6bfda174d29fc249f46eb0e07742c24fef120d12ac54e71a3dd44b6631a7d543",
};

describe("A3: coordinators leave the leagues alone", () => {
  it.each(Object.keys(BEFORE_A).map(Number))("league seed %i: byte-identical teams to the pre-milestone tree, staffs generated or not", (seed) => {
    for (const name of teamNames) staffFor(seed, name, data);
    const { teams } = leagueFromSeed(game, seed);
    for (const t of teams) staffFor(seed, t.name, data);
    expect(createHash("sha256").update(JSON.stringify(teams)).digest("hex")).toBe(BEFORE_A[seed]);
  });
});

const situation = (over: Partial<Situation>): Situation => ({
  phase: "scrimmage", down: 1, yardsToGo: 10, yardLine100: 60, scoreDiff: 0, quarter: 2, secondsLeftInHalf: 900, secondsLeftInGame: 2700,
  offenseTimeouts: 3, defenseTimeouts: 3, clockRunning: 1, otBothPossessed: 0, ...over,
});
const clock = (quarter: number, secondsLeftInHalf: number): Partial<Situation> => ({ quarter, secondsLeftInHalf, secondsLeftInGame: secondsLeftInHalf + (quarter < 3 ? 1800 : 0) });
/** Downs 1 to 4, short to long, both ends of the field, early, late, ahead and behind. */
const SITUATIONS: readonly Situation[] = [1, 2, 3, 4].flatMap((down) =>
  [1, 4, 12].flatMap((yardsToGo) =>
    [30, 75].flatMap((yardLine100) =>
      [clock(1, 1500), clock(2, 45), clock(4, 100)].flatMap((time, i) => situation({ down, yardsToGo, yardLine100, ...time, scoreDiff: [0, 7, -5][i]! })),
    ),
  ),
);
const TRIES: readonly Situation[] = [-14, -8, -2, 1, 5, 12].map((scoreDiff) => situation({ phase: "try", down: 0, yardsToGo: 0, yardLine100: 2, scoreDiff, ...clock(4, 100) }));

const neutral: OffenseStyle = { passLean: 0, fourthDown: 0, tempo: 0 };
const playOf = (l: OffenseLeaf): string => l.twoPointPlay ?? l.call;
const RUNS = new Set(["insideRun", "outsideRun", "qbSneak"]);
const PASSES = new Set(["shortPass", "intermediatePass", "deepPass", "screenPass", "playAction"]);
const KICKS = new Set(["punt", "fieldGoal"]);
const sum = (xs: readonly { readonly p: number }[]): number => xs.reduce((a, x) => a + x.p, 0);
const share = <T extends { readonly p: number; readonly call: string }>(xs: readonly T[], of: (x: T) => boolean): number => sum(xs.filter(of));

describe("A5: tilts are shares in, shares out", () => {
  const allStyles: readonly OffenseStyle[] = STYLE_STEPS.flatMap((passLean) => STYLE_STEPS.flatMap((fourthDown) => STYLE_STEPS.map((tempo): OffenseStyle => ({ passLean, fourthDown, tempo }))));

  it("take no Rng", () => {
    expectTypeOf<Extract<Parameters<typeof tiltOffenseShares>[number], Rng>>().toBeNever();
    expectTypeOf<Extract<Parameters<typeof tiltDefenseShares>[number], Rng>>().toBeNever();
  });

  it("a neutral style returns the input's own numbers, at every strength", () => {
    for (const s of [...SITUATIONS, ...TRIES]) {
      const { leaves } = offenseShares(s, caller);
      const { presets } = defenseShares(s, caller);
      for (const strength of [0.25, 1]) {
        expect(tiltOffenseShares(leaves, neutral, s, data.staff, strength)).toStrictEqual(leaves);
        expect(tiltDefenseShares(presets, { blitzLean: 0 }, blitz, data.staff, strength)).toStrictEqual(presets);
      }
    }
  });

  it("any style sums to 1 within 1e-9, keeps every call in place and never gives a masked call share", () => {
    let masked = 0;
    const check = (before: readonly { readonly call: string; readonly p: number }[], after: readonly { readonly call: string; readonly p: number }[]): void => {
      expect(Math.abs(sum(after) - 1)).toBeLessThanOrEqual(1e-9);
      expect(after.map((x) => x.call)).toEqual(before.map((x) => x.call));
      before.forEach((x, i) => {
        if (x.p !== 0) return;
        masked++;
        expect(after[i]!.p).toBe(0);
      });
    };
    for (const s of [...SITUATIONS, ...TRIES]) {
      const { leaves } = offenseShares(s, caller);
      for (const style of allStyles) check(leaves, tiltOffenseShares(leaves, style, s, data.staff));
      const { presets } = defenseShares(s, caller);
      for (const blitzLean of STYLE_STEPS) check(presets, tiltDefenseShares(presets, { blitzLean }, blitz, data.staff));
    }
    // The fitted shares hold few exact zeros, so mask some by hand.
    const s = situation({ down: 4, yardsToGo: 2 });
    const hand = offenseShares(s, caller).leaves.map((l, i) => (i % 3 === 0 ? { ...l, p: 0 } : l));
    const total = sum(hand);
    const leaves = hand.map((l) => ({ ...l, p: l.p / total }));
    for (const style of allStyles) check(leaves, tiltOffenseShares(leaves, style, s, data.staff));
    const presets: readonly PresetShare[] = [{ call: "nickelCover1Blitz", p: 0 }, { call: "dimeCover0Blitz", p: 0.3 }, { call: "baseCover3", p: 0.7 }, { call: "prevent", p: 0 }];
    for (const blitzLean of STYLE_STEPS) check(presets, tiltDefenseShares(presets, { blitzLean }, blitz, data.staff));
    expect(masked).toBeGreaterThan(0);
  });
});

describe("A6: each axis moves its own calls, the right way", () => {
  const offense = (s: Situation, over: Partial<OffenseStyle>): readonly OffenseLeaf[] => tiltOffenseShares(offenseShares(s, caller).leaves, { ...neutral, ...over }, s, data.staff);
  const pass = (xs: readonly OffenseLeaf[]): number => share(xs, (l) => PASSES.has(playOf(l)));
  const go = (xs: readonly OffenseLeaf[]): number => share(xs, (l) => RUNS.has(playOf(l)) || PASSES.has(playOf(l)));
  const STEPS: readonly StyleStep[] = STYLE_STEPS;

  it("passLean: the pass share rises with every step; punt, field goal, spike and kneel stay on downs 1 to 3", () => {
    const fixtures = SITUATIONS.filter((s) => {
      const { leaves } = offenseShares(s, caller);
      return pass(leaves) > 0 && share(leaves, (l) => RUNS.has(playOf(l))) > 0;
    });
    expect(fixtures.length).toBeGreaterThanOrEqual(50);
    for (const s of fixtures) {
      const base = offenseShares(s, caller).leaves;
      const by = STEPS.map((passLean) => pass(offense(s, { passLean })));
      for (let i = 1; i < by.length; i++) expect(by[i], JSON.stringify(s)).toBeGreaterThan(by[i - 1]!);
      for (const passLean of STEPS) {
        offense(s, { passLean }).forEach((l, i) => {
          if (!RUNS.has(playOf(l)) && !PASSES.has(playOf(l))) expect(l.p, `${l.call} ${JSON.stringify(s)}`).toBe(base[i]!.p);
        });
      }
    }
  });

  it("blitzLean: the blitz share rises with every step", () => {
    const earlier = SITUATIONS.filter((s) => {
      const p = share(defenseShares(s, caller).presets, (x) => blitz.has(x.call));
      return p > 0 && p < 1;
    });
    expect(earlier.length).toBeGreaterThanOrEqual(50);
    for (const s of earlier) {
      const { presets } = defenseShares(s, caller);
      const by = STEPS.map((blitzLean) => share(tiltDefenseShares(presets, { blitzLean }, blitz, data.staff), (x) => blitz.has(x.call)));
      for (let i = 1; i < by.length; i++) expect(by[i], JSON.stringify(s)).toBeGreaterThan(by[i - 1]!);
    }
  });

  it("fourthDown: go rises against kick on 4th down only; spike and kneel stay", () => {
    const fourths = [1, 2, 3, 5, 8, 12].flatMap((yardsToGo) => [8, 25, 35, 45, 55, 75].flatMap((yardLine100) => [situation({ down: 4, yardsToGo, yardLine100 }), situation({ down: 4, yardsToGo, yardLine100, scoreDiff: -4, ...clock(4, 200) })]));
    let moved = 0;
    for (const s of [...SITUATIONS, ...fourths]) {
      const base = offenseShares(s, caller).leaves;
      const kick = share(base, (l) => KICKS.has(l.call));
      if (s.down < 4 || kick === 0 || go(base) === 0) {
        if (s.down < 4) for (const fourthDown of STEPS) expect(offense(s, { fourthDown })).toStrictEqual(base);
        continue;
      }
      moved++;
      const by = STEPS.map((fourthDown) => offense(s, { fourthDown }));
      for (let i = 1; i < by.length; i++) {
        expect(go(by[i]!), JSON.stringify(s)).toBeGreaterThan(go(by[i - 1]!));
        expect(share(by[i]!, (l) => KICKS.has(l.call))).toBeLessThan(share(by[i - 1]!, (l) => KICKS.has(l.call)));
      }
      for (const xs of by) {
        xs.forEach((l, i) => {
          if (l.call === "spike" || l.call === "kneel") expect(l.p).toBe(base[i]!.p);
        });
      }
    }
    expect(moved).toBeGreaterThanOrEqual(50);
  });

  it("tempo moves no share", () => {
    for (const s of SITUATIONS) for (const tempo of STEPS) expect(offense(s, { tempo })).toStrictEqual(offenseShares(s, caller).leaves);
  });
});

describe("A7: the purity rules cover packages/sim/src/coach", () => {
  const coachDir = join(simDir, "src/coach");
  const files = readdirSync(coachDir).filter((f) => f.endsWith(".ts")).map((f) => join(coachDir, f));

  it("its files are in the sim's DOM-free program", () => {
    const parsed = ts.parseJsonConfigFileContent(ts.readConfigFile(join(simDir, "tsconfig.json"), (p) => ts.sys.readFile(p)).config, ts.sys, simDir);
    expect(files.length).toBeGreaterThanOrEqual(3);
    expect(parsed.fileNames.map((f) => resolve(f))).toEqual(expect.arrayContaining(files));
    expect((parsed.options.lib ?? []).some((l) => l.toLowerCase().includes("dom"))).toBe(false);
  });

  it("lint passes each file as it is and fails it with Math.random added", async () => {
    const eslint = new ESLint({ cwd: repoRoot });
    for (const filePath of files) {
      const code = readFileSync(filePath, "utf8");
      expect((await eslint.lintText(code, { filePath }))[0]?.errorCount, filePath).toBe(0);
      expect((await eslint.lintText(`${code}\nexport const roll = (): number => Math.random();\n`, { filePath }))[0]?.errorCount, filePath).toBeGreaterThan(0);
    }
  }, 30_000);

  it("none imports zod, a schema file or a package", () => {
    for (const f of files) {
      for (const i of ts.preProcessFile(readFileSync(f, "utf8"), true, true).importedFiles) {
        expect(i.fileName, f).toMatch(/^\./);
        expect(i.fileName, f).not.toMatch(/schema/);
      }
    }
  });
});
