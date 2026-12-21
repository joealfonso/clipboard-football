// Live play spike, milestone 3, written from the spec (docs/specs/spike-live-play-sim.md, criteria
// 3.1 to 3.6 and the sections they reference). These fill the gaps the existing milestone 3 tests
// leave: the event list against the schema, the pre-registered tolerances hash and the report's fit
// section (3.2, 3.4), the replay harness' preset draw and its in-sample-only reads, the second
// level's stagger staying legal, and the goal-line edges of 3.6.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { liveReplaySituations, liveSituationsSchema } from "../../../shared/src/live-schema";
import type { TeamPool } from "../../../shared/src/engine";
import { applyPlay } from "../../src/game/machine";
import { createWorld, liveRunToPlayResult, LIVE_EVENT_TYPES, replayInsideRuns, runLiveInsideRun, type Controller, type LiveData, type LiveInput, type LiveRun, type ReplaySituation } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { repoRoot } from "../caller/load-data";
import { scrimmage } from "../game/helpers";
import { loadRules } from "../support/rules";
import { FORMATIONS, fixedInput, loadLiveData, PRESETS, team } from "./support";

const data = loadLiveData();
const text = (p: string): string => readFileSync(join(repoRoot, p), "utf8");
const sha = (p: string): string => createHash("sha256").update(readFileSync(join(repoRoot, p))).digest("hex");
const report = text("docs/LIVE_REPORT.md");
const decisions = text("docs/DECISIONS.md");
const run = (input: LiveInput, controllers?: Map<string, Controller>, d: LiveData = data): LiveRun => runLiveInsideRun(input, Rng.fromSeed(input.seed), d, controllers, { record: false });

describe("3.1 the event list in the test is the schema's", () => {
  it("every LIVE_EVENT_TYPES entry is either in the spec's why-line set, a milestone 1 event, or the tick cap's safeguard (a new type must come with a test)", () => {
    const spec = ["holeOpened", "blockBeaten", "cut", "bounce", "missedTackle", "brokenTackle", "stuffed", "bigHit", "fumble", "touchdown", "safety"];
    const m1 = ["handoff", "tackle", "outOfBounds"];
    expect([...LIVE_EVENT_TYPES].sort()).toEqual([...spec, ...m1, "tickCap"].sort());
    // The spec's own list is the why.json order: every decisive type has a template or a tie-break place.
    for (const t of spec) expect(data.why.order, t).toContain(t);
  });
});

describe("3.2 tolerances.json is frozen and its hash is in the report", () => {
  it("the report prints the sha256 of the committed data/live/tolerances.json", () => {
    expect(report).toContain(sha("data/live/tolerances.json"));
  });

  it("DECISIONS.md records the same hash and the commit that pre-registered it, before any calibration run", () => {
    const entry = decisions.split("\n### ").find((e) => e.startsWith("Milestone 3: tolerances pre-registered")) ?? "";
    expect(entry).not.toBe("");
    expect(entry).toContain(sha("data/live/tolerances.json"));
    expect(entry).toMatch(/Live sim M3: tolerances pre-registered/);
    expect(entry).toMatch(/before any (milestone 3 )?calibration run/);
    expect(entry).toMatch(/before any holdout run/);
  });

  it("the report's other file hashes are the committed files' (a stale report is a miss)", () => {
    for (const f of ["data/live/inside-run.json", "data/live/targets.insample.json", "data/live/situations.insample.json"]) expect(report, f).toContain(sha(f));
  });
});

describe("3.4 the fit is in the report, the knobs are in inside-run.json", () => {
  const fit = report.split("\n## ").find((s) => s.startsWith("3. The fit")) ?? "";
  const bullet = (name: string): string => fit.split("\n").find((l) => l.startsWith(`- ${name}:`)) ?? "";
  const knobsLine = bullet("Knobs tuned");
  const ir = JSON.parse(text("data/live/inside-run.json")) as Record<string, Record<string, unknown>>;

  it("states the number of knobs, the fit method and the number of evaluations", () => {
    expect(fit).not.toBe("");
    expect(knobsLine).toMatch(/^- Knobs tuned: \d+, against \d+ gated targets/);
    expect(bullet("Method")).toMatch(/coordinate search/i);
    expect(bullet("Evaluations")).toMatch(/\d+ replay runs/);
  });

  it("the evaluation count is the sum of its parts", () => {
    const line = bullet("Evaluations");
    const total = Number(/Evaluations: (\d+) replay runs/.exec(line)?.[1]);
    const first = Number(/First fit: (\d+)/.exec(line)?.[1]);
    const retune = Number(/Re-tune after the stagger: (\d+)/.exec(line)?.[1]);
    expect(first + retune).toBe(total);
  });

  it("the knobs named in the report are keys of data/live/inside-run.json, and the count matches the list", () => {
    const m = /gated targets \([^)]*\)\. ([^]*?)\. A table counts as one knob/.exec(knobsLine);
    expect(m, "knob list").not.toBeNull();
    const claimed = Number(/Knobs tuned: (\d+)/.exec(knobsLine)?.[1]);
    const names: string[] = [];
    for (const group of (m?.[1] as string).split(";")) {
      const [head, ...rest] = group.trim().split(/,\s*/);
      const section = /^([a-z]+)\./.exec(head as string)?.[1];
      expect(section, `section of "${head}"`).toBeDefined();
      for (const [i, raw] of [head as string, ...rest].entries()) {
        const bare = raw.replace(/^[a-z]+\./, "").replace(/ at -?\d+| \(.*\)/g, "").trim();
        names.push(`${section}.${bare}`);
        void i;
      }
    }
    expect(names).toHaveLength(claimed);
    for (const n of names) {
      const [sec, key] = n.split(".") as [string, string];
      const where = ir[sec];
      expect(where, `inside-run.json section ${sec}`).toBeDefined();
      expect(Object.keys(where as object), n).toContain(key);
    }
  });

  it("states that every value lives in inside-run.json", () => {
    expect(fit).toMatch(/Every value lives in data\/live\/inside-run\.json/);
  });
});

describe("the replay harness reads in-sample data only", () => {
  const stripComments = (s: string): string => s.replace(/\/\*[^]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "").replace(/\s\/\/ .*$/gm, "");
  const files = ["scripts/live/replay.ts", "packages/sim/src/live/calibrate.ts"];

  it.each(files)("%s has no 2024 or 2025 season and reads no holdout or non-insample file", (f) => {
    const code = stripComments(text(f));
    expect(code).not.toMatch(/\b202[45]\b/);
    // The library's metrics take a scope (insample or holdout) as a label; the script never asks for the holdout one.
    if (f.startsWith("scripts/")) expect(code).not.toMatch(/holdout/i);
    const paths = [...code.matchAll(/["'`](data\/[\w./-]+)["'`]/g)].map((m) => m[1] as string);
    for (const p of paths) expect(p, `${f} reads ${p}`).toMatch(/^data\/live\/(tolerances|inside-run|alignments|fronts|why|targets\.insample|situations\.insample)\.json$|^data\/live\/$|^data\/(ui|engine|game|caller|calls)\//);
  });

  it("the situation set holds seasons 2016 to 2023 and counts only the four formations", () => {
    const sit = liveSituationsSchema.parse(JSON.parse(text("data/live/situations.insample.json")));
    expect(sit.seasons).toEqual([2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023]);
    expect(new Set(liveReplaySituations(sit).map((s) => s.formation))).toEqual(new Set(["shotgun", "underCenter", "pistol", "heavy"]));
  });
});

describe("the replay draws each play's preset from its situation's shares", () => {
  const teams: TeamPool[] = Array.from({ length: 8 }, (_, i) => team(9500 + i));
  /** Fronts only for the named presets: a play drawn onto any other preset throws (no front). */
  const only = (...keep: string[]): LiveData => {
    const d = structuredClone(data);
    for (const p of Object.keys(d.fronts.presets)) if (!keep.includes(p)) delete (d.fronts.presets as Record<string, unknown>)[p];
    return d;
  };
  const situation = (shares: number[], count = 1): ReplaySituation => ({ yardLine100: 60, down: 1, distance: 10, formation: "shotgun", shares, count });
  const oneHot = (i: number, w = 1): number[] => PRESETS.map((_, j) => (j === i ? w : 0));
  const opts = { presets: PRESETS, k: 4, seed: 777, teams };
  const failures = (d: LiveData, shares: number[], count: number): number => {
    let bad = 0;
    for (let c = 0; c < count; c++) {
      try {
        replayInsideRuns([situation(shares)], d, { ...opts, k: 1, seed: opts.seed + c * 101 });
      } catch {
        bad++;
      }
    }
    return bad;
  };

  it("a share of 1 on one preset only ever plays that preset, and a preset with share 0 is never drawn", () => {
    for (const i of [0, 5, 12]) {
      expect(() => replayInsideRuns([situation(oneHot(i), 25)], only(PRESETS[i] as string), opts)).not.toThrow();
    }
    // Share on a preset that has no front: that is the preset the draw picked, so the play throws.
    expect(() => replayInsideRuns([situation(oneHot(3), 5)], only(PRESETS[4] as string), opts)).toThrow();
  });

  it("two equal shares split the plays about evenly, and shares are normalized by their sum (2 and 2 is 1 and 1)", () => {
    const half = PRESETS.map((_, j) => (j === 0 || j === 1 ? 1 : 0));
    const dbl = half.map((v) => 2 * v);
    const d = only(PRESETS[0] as string);
    const a = failures(d, half, 200);
    expect(a).toBeGreaterThan(70);
    expect(a).toBeLessThan(130);
    // Each simulation draws on its own seed, so the count of throws is the draw's alone; the same seeds with doubled shares draw the same presets.
    expect(failures(d, dbl, 200)).toBe(a);
  });

  it("a 3 to 1 split lands near 75% on the first preset", () => {
    const split = PRESETS.map((_, j) => (j === 0 ? 3 : j === 1 ? 1 : 0));
    const bad = failures(only(PRESETS[0] as string), split, 400);
    expect(bad / 400).toBeGreaterThan(0.18);
    expect(bad / 400).toBeLessThan(0.32);
  });

  it("is deterministic for a fixed seed, and seeds each real play by its place in the set (a play keeps its seed when preceded by others)", () => {
    const sits = [situation(oneHot(0), 3), { ...situation(oneHot(1), 2), yardLine100: 30 }];
    const all = replayInsideRuns(sits, data, opts);
    expect(replayInsideRuns(sits, data, opts)).toEqual(all);
    const tail = replayInsideRuns([sits[1] as ReplaySituation], data, { ...opts, firstPlay: 3 });
    expect(tail).toEqual(all.slice(3 * opts.k));
    // Without telling it where the slice starts, the plays differ (their seeds moved), so firstPlay is doing the work.
    expect(replayInsideRuns([sits[1] as ReplaySituation], data, opts)).not.toEqual(tail);
  });
});

describe("the second level's stagger stays legal and deterministic", () => {
  const spread = (depth: number, ms: number): LiveData => {
    const d = structuredClone(data);
    const def = d.insideRun.defense as unknown as Record<string, number>;
    def["dbDepthSpreadYards"] = depth;
    def["dbReactionSpreadMs"] = ms;
    return d;
  };

  it("with the committed spread: every back's depth is in the field and behind the line, at every formation, preset and goal-line yard line", () => {
    const deepInset = data.insideRun.defense.deepInsetYards;
    const endZone = data.insideRun.field.endZoneYards;
    for (const yl of [1, 2, 10, 50, 98, 99]) {
      for (const [fi, formation] of FORMATIONS.entries()) {
        for (const [pi, preset] of PRESETS.entries()) {
          const input: LiveInput = { ...fixedInput(fi * 13 + pi, 91000), yardLine100: yl, formation, preset };
          const w = createWorld(input, Rng.fromSeed(input.seed), data);
          const deepY = yl + endZone - deepInset;
          w.players.forEach((p, i) => {
            if (p.position !== "CB" && p.position !== "S") return;
            expect(w.y[i], `${formation} ${preset} yl ${yl}`).toBeGreaterThanOrEqual(0);
            expect(w.y[i], `${formation} ${preset} yl ${yl}`).toBeLessThanOrEqual(deepY);
            expect(Number.isFinite(w.reactionMs[i]), `${formation} ${preset}`).toBe(true);
            expect(w.reactionMs[i]).toBeGreaterThanOrEqual(0);
          });
        }
      }
    }
  });

  it("with an absurd spread the depth clamps into the field and the reaction at 0 or more", () => {
    const wide = spread(60, 5000);
    const deepInset = data.insideRun.defense.deepInsetYards;
    const endZone = data.insideRun.field.endZoneYards;
    for (let k = 0; k < 120; k++) {
      const input = { ...fixedInput(k, 92000), yardLine100: [1, 3, 50, 97, 99][k % 5] as number };
      const w = createWorld(input, Rng.fromSeed(input.seed), wide);
      w.players.forEach((p, i) => {
        if (p.position !== "CB" && p.position !== "S") return;
        expect(w.y[i]).toBeGreaterThanOrEqual(0);
        expect(w.y[i]).toBeLessThanOrEqual(input.yardLine100 + endZone - deepInset);
        expect(w.reactionMs[i]).toBeGreaterThanOrEqual(0);
      });
    }
  });

  it("the same seed gives the same depths and reactions, another seed changes them, and only the backs move", () => {
    const flat = spread(0, 0);
    const input = fixedInput(7, 93000);
    const a = createWorld(input, Rng.fromSeed(input.seed), data);
    const b = createWorld(input, Rng.fromSeed(input.seed), data);
    expect(Array.from(b.y)).toEqual(Array.from(a.y));
    expect(Array.from(b.reactionMs)).toEqual(Array.from(a.reactionMs));
    const c = createWorld(input, Rng.fromSeed(input.seed + 1), data);
    expect(Array.from(c.y)).not.toEqual(Array.from(a.y));
    const f = createWorld(input, Rng.fromSeed(input.seed), flat);
    a.players.forEach((p, i) => {
      if (p.position === "CB" || p.position === "S") return;
      expect(a.y[i], `${p.position} y`).toBe(f.y[i]);
    });
    expect(a.players.some((p, i) => (p.position === "CB" || p.position === "S") && a.y[i] !== f.y[i])).toBe(true);
  });

  it("a whole play with the stagger replays bit for bit from its seed", () => {
    for (let k = 0; k < 50; k++) {
      const input = fixedInput(k, 94000);
      expect(run(input)).toEqual(run(input));
    }
  });
});

describe("3.6 goal-line edges are accepted by applyPlay and score as the end state says", () => {
  const { rules } = loadRules();
  const input = (spot: number, k: number): LiveInput => ({
    seed: 95000 + k,
    yardLine100: 100 - spot,
    down: 1 + (k % 4),
    distance: Math.min(10, 100 - spot),
    formation: FORMATIONS[k % 4] as LiveInput["formation"],
    preset: PRESETS[k % PRESETS.length] as string,
    offense: team(9600 + (k % 6)),
    defense: team(9700 + ((k * 5) % 6)),
  });

  it("at the opponent's 1: tackled short of the line is no touchdown, a crossing is six, nothing scores otherwise", () => {
    const seen: Record<string, number> = {};
    for (let k = 0; k < 1500; k++) {
      const s = scrimmage({ spot: 99, distance: 1, goalToGo: true });
      const inp = input(99, k);
      const r = run(inp);
      const play = liveRunToPlayResult(r, inp, data);
      const after = applyPlay(s, rules, play);
      const gained = after.score.home - s.score.home;
      const lost = after.score.away - s.score.away;
      seen[r.endState] = (seen[r.endState] ?? 0) + 1;
      const where = `play ${k} ${r.endState} yards ${r.yards}`;
      if (r.endState === "touchdown") {
        expect(gained, where).toBe(6);
        expect(r.yards, where).toBe(1);
      } else if (r.endState === "fumbleLost") {
        expect(after.possession, where).toBe("away");
        expect(gained, where).toBe(0);
      } else {
        expect(gained, where).toBe(0);
        expect(play.touchdown === true, where).toBe(false);
        expect(r.yards, where).toBeLessThanOrEqual(0);
        expect(after.phase, where).toBe("scrimmage");
      }
      expect(lost, where).toBe(0);
    }
    expect(seen["tackled"] ?? 0).toBeGreaterThan(0);
    expect(seen["touchdown"] ?? 0).toBeGreaterThan(0);
  }, 120000);

  it("from the own 1: a safety only when the ball crosses the goal line, two to the defense, otherwise the ball stays in play", () => {
    const seen: Record<string, number> = {};
    for (let k = 0; k < 1500; k++) {
      const s = scrimmage({ spot: 1 });
      const inp = input(1, k);
      const r = run(inp);
      const play = liveRunToPlayResult(r, inp, data);
      const after = applyPlay(s, rules, play);
      seen[r.endState] = (seen[r.endState] ?? 0) + 1;
      const where = `play ${k} ${r.endState} progress ${r.progress.toFixed(2)}`;
      expect(after.score.home - s.score.home, where).toBeLessThanOrEqual(6);
      if (r.endState === "safety") {
        expect(r.progress, where).toBeLessThan(-1);
        expect(after.score.away - s.score.away, where).toBe(2);
        expect(after.phase, where).toBe("kickoff");
      } else if (r.endState === "tackled" || r.endState === "whistled") {
        // A back stopped at or past his own 1 but with the ball not behind the line is not a safety.
        expect(r.progress, where).toBeGreaterThanOrEqual(-1);
        expect(after.score.away, where).toBe(s.score.away);
        expect(after.phase, where).toBe("scrimmage");
      }
    }
    expect(seen["tackled"] ?? 0).toBeGreaterThan(0);
  }, 120000);

  it("a lost fumble anywhere near either goal line is accepted, and the defense has the ball (or six) after it", () => {
    const d = structuredClone(data);
    (d.insideRun.fumble as { perHit: number; lostShare: number }).perHit = 1;
    (d.insideRun.fumble as { perHit: number; lostShare: number }).lostShare = 1;
    let lost = 0;
    for (const spot of [1, 2, 3, 97, 98, 99]) {
      for (let k = 0; k < 120; k++) {
        const s = scrimmage({ spot, distance: Math.min(10, 100 - spot), goalToGo: spot >= 90 });
        const inp = input(spot, k);
        const r = run(inp, undefined, d);
        const play = liveRunToPlayResult(r, inp, d);
        const where = `spot ${spot} play ${k} ${r.endState}`;
        const after = applyPlay(s, rules, play);
        if (r.endState === "fumbleLost") {
          lost++;
          expect(play.turnover, where).toBe("fumble");
          if (play.touchdown === true) expect(after.score.away - s.score.away, where).toBe(6);
          else expect(after.possession, where).toBe("away");
        }
      }
    }
    expect(lost).toBeGreaterThan(100);
  }, 120000);
});
