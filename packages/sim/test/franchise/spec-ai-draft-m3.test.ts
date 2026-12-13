// AI draft tuning, milestone 3: sharp teams (docs/specs/m4-ai-draft-tuning.md, "Milestones 3",
// "Acceptance criteria", "Edge cases that are reachable", "What must not change"). Written from the
// spec: a style may carry its own evaluation range and its own slotNeed list per position; absent
// fields fall back to the global ones; draftProfile draws the same two numbers from the same stream
// in the same order; the shipped `sharp` style is starter-first with an error range near 0.
//
// The gate readings T1 to T6 and T10 to T11 need hundreds of drafted leagues and are read by
// scripts (draft-strength.ts, tune-draft-ai.ts, the soak), not here.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO } from "../../../../scripts/game/data";
import type { DraftAiConfig, DraftOpenView, DraftProfile, FranchiseBuild, FranchiseData, FranchiseState } from "../../../shared/src/franchise";
import { chooseAiPick, createFranchiseSave, draftProfile, draftView, evaluationError, runDraft, setAutoDraft, STREAMS } from "../../src/franchise";
import { stream } from "../../src/franchise/streams";
import { curveValue } from "../../src/franchise/draft-ai";
import { BUILD_A, load } from "./spec-save-support";
import { create, gameData, POSITIONS, rawFiles, shippedData, SPEC_MIN, value, withAi } from "./spec-support";
import type { Position } from "./spec-support";
import { parseFranchiseData } from "../../../shared/src/franchise-schema";

type Json = Record<string, unknown>;

const data = shippedData();
const SHIPPED = data.draftAi;

/** The shipped file with every style's own range and lists taken off: a file from before milestone 3. */
const PLAIN: DraftAiConfig = { ...SHIPPED, styles: Object.fromEntries(Object.entries(SHIPPED.styles).map(([name, s]) => [name, { ...s, evaluation: undefined, slotNeed: undefined }])) };

/** The team on the clock's league index. */
function onClockIndex(s: FranchiseState): number {
  return s.teams.findIndex((t) => t.id === s.draft.slots[s.draft.picks.length]);
}

/** The spec's score for one player under a style, its own need list at a position it lists, the global list elsewhere. */
function specScore(ai: DraftAiConfig, profile: DraftProfile, view: DraftOpenView, p: { id: string; position: Position; overall: number }): number {
  const st = ai.styles[profile.style];
  const tilt = st?.value?.[p.position] ?? 1;
  const v = ai.positionValue[p.position] * tilt;
  const curve = ai.valueCurve?.[p.position];
  const worth = curve === undefined ? v * p.overall : tilt * curveValue(curve, p.overall);
  const list = st?.slotNeed?.[p.position] ?? ai.slotNeed[p.position];
  return worth + (st?.need ?? 1) * (list[view.onClock.positions[p.position].count] ?? 0) + v * evaluationError(profile, p.id);
}

function specBest(ai: DraftAiConfig, profile: DraftProfile, view: DraftOpenView): string | undefined {
  return view.available
    .filter((p) => p.legal)
    .map((p) => ({ id: p.id, score: specScore(ai, profile, view, p) }))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1))[0]?.id;
}

describe("draftProfile: the same two draws, from the same stream, in the same order", () => {
  /** Worked out from the spec: the first draw picks the style by weight, the second the error in that style's range (or the global one). */
  function expected(ai: DraftAiConfig, seed: number, team: number): DraftProfile {
    const rng = stream(seed, STREAMS.draftProfile, team);
    const entries = Object.entries(ai.styles);
    let at = rng.nextFloat() * entries.reduce((s, [, x]) => s + x.weight, 0);
    let style = entries[entries.length - 1]?.[0] as string;
    for (const [name, x] of entries) {
      at -= x.weight;
      if (at < 0) {
        style = name;
        break;
      }
    }
    const { errorSdMin, errorSdMax } = ai.styles[style]?.evaluation ?? ai.evaluation;
    return { seed, team, style, errorSd: errorSdMin + (errorSdMax - errorSdMin) * rng.nextFloat() };
  }

  it.each<[string, DraftAiConfig]>([
    ["the shipped file", SHIPPED],
    ["the shipped file without overrides", PLAIN],
    ["a style with its own range beside one without", { ...PLAIN, evaluation: { errorSdMin: 6, errorSdMax: 8 }, styles: { wide: { weight: 2 }, tight: { weight: 1, evaluation: { errorSdMin: 0.25, errorSdMax: 0.75 } } }, autoPick: { style: "wide", errorSd: 0 } }],
  ])("%s, 20 seeds x 32 teams", (_name, ai) => {
    for (let seed = 1; seed <= 20; seed++) for (let team = 0; team < 32; team++) expect(draftProfile(ai, seed, team), `seed ${seed} team ${team}`).toEqual(expected(ai, seed, team));
  });

  it("a style's own range moves only its own teams' errors, and the style each team draws stays the same", () => {
    for (let seed = 1; seed <= 10; seed++) {
      for (let team = 0; team < 32; team++) {
        const now = draftProfile(SHIPPED, seed, team);
        const before = draftProfile(PLAIN, seed, team);
        expect(now.style).toBe(before.style);
        if (SHIPPED.styles[now.style]?.evaluation === undefined) expect(now.errorSd).toBe(before.errorSd);
      }
    }
  });
});

describe("the AI score reads a style's own slotNeed at the positions it lists, the global list elsewhere", () => {
  /** Three styles: none, the shipped sharp lists, and a list at one position only (partial). */
  const AI: DraftAiConfig = {
    ...PLAIN,
    evaluation: { errorSdMin: 0, errorSdMax: 2 },
    styles: {
      plain: { weight: 1 },
      starters: { weight: 1, slotNeed: SHIPPED.styles["sharp"]?.slotNeed, evaluation: { errorSdMin: 0, errorSdMax: 0.5 } },
      quarterbacks: { weight: 1, slotNeed: { QB: [40, 35, 0] } },
    },
    autoPick: { style: "plain", errorSd: 0 },
  };
  const d = withAi(data, AI);

  it("every AI pick of the first 400 picks of two drafts is the spec's best under the team's own lists", () => {
    let differs = 0;
    const styles = new Set<string>();
    for (const seed of [5, 61]) {
      let s = value(setAutoDraft(create(d, seed, 9), true));
      for (let i = 0; i < 400; i++) {
        const team = onClockIndex(s);
        const view = draftView(s, d) as DraftOpenView;
        const run = value(runDraft(s, d, { maxPicks: 1 }));
        if (s.teams[team]?.id !== s.settings.userTeam) {
          const profile = draftProfile(AI, seed, team);
          styles.add(profile.style);
          const want = specBest(AI, profile, view);
          expect(run.picks[0]?.playerId, `seed ${seed} pick ${i + 1} ${profile.style}`).toBe(want);
          // The same team scored with the global lists only: how often a dropped override would show.
          if (profile.style !== "plain" && specBest(PLAIN, { ...profile, style: "plain" }, view) !== want) differs++;
        }
        s = run.state;
      }
    }
    expect([...styles].sort()).toEqual(["plain", "quarterbacks", "starters"]);
    expect(differs).toBeGreaterThan(40);
  });

  it("a style listing only QB keeps the global list at every other position", () => {
    const s = create(d, 7, 1);
    const view = draftView(s, d) as DraftOpenView;
    const team = onClockIndex(s);
    const q = chooseAiPick(view, AI, { seed: 7, team, style: "quarterbacks", errorSd: 0 });
    if (q === null) throw new Error("no pick");
    expect(q.position).toBe("QB");
    expect(q.need).toBe([40, 35, 0][view.onClock.positions.QB.count]);
    // Away from QB the two styles see the same board: with QB taken off, they agree.
    const noQb: DraftOpenView = { ...view, available: view.available.filter((x) => x.position !== "QB") };
    expect(chooseAiPick(noQb, AI, { seed: 7, team, style: "quarterbacks", errorSd: 0 })).toEqual(chooseAiPick(noQb, AI, { seed: 7, team, style: "plain", errorSd: 0 }));
  });
});

describe("B15: a style's range bounds, at the edges", () => {
  const parse = (edit: (ai: Json) => void): FranchiseData => {
    const raw = structuredClone(rawFiles());
    edit(raw.draftAi as Json);
    return parseFranchiseData(raw, gameData());
  };
  const sharp = (ai: Json): Json => (ai["styles"] as Record<string, Json>)["sharp"] as Json;

  it("min equal to max is allowed (min not above max), at 0 and at the cap", () => {
    expect(() => parse((ai) => void (sharp(ai)["evaluation"] = { errorSdMin: 0, errorSdMax: 0 }))).not.toThrow();
    expect(() => parse((ai) => void (sharp(ai)["evaluation"] = { errorSdMin: 8, errorSdMax: 8 }))).not.toThrow();
  });

  it("the shipped sharp style with its min above its max, a list that rises at a later position, or a list a slot short, is refused", () => {
    expect(() => parse((ai) => void (sharp(ai)["evaluation"] = { errorSdMin: 1.5, errorSdMax: 1 }))).toThrow(/styles\.sharp\.evaluation/);
    expect(() => parse((ai) => void ((sharp(ai)["slotNeed"] as Json)["S"] = [10, 10, 10, 11]))).toThrow(/styles\.sharp\.slotNeed\.S rises/);
    expect(() => parse((ai) => void ((sharp(ai)["slotNeed"] as Json)["OL"] = [10, 10, 10, 10, 10, 10, 3, 2]))).toThrow(/styles\.sharp\.slotNeed\.OL has 8 slots, the target is 9/);
  });

  it("a style list for K or P is held to the target too", () => {
    expect(() => parse((ai) => void ((sharp(ai)["slotNeed"] as Json)["K"] = [30, 0]))).toThrow(/styles\.sharp\.slotNeed\.K has 2 slots/);
    expect(() => parse((ai) => void ((sharp(ai)["slotNeed"] as Json)["K"] = [30]))).not.toThrow();
  });
});

describe("the shipped data (milestone 3)", () => {
  it("has a sharp style: no value tilts, need 1, an error range near 0, and starter-first lists with QB1 above the other starter slots", () => {
    const sharp = SHIPPED.styles["sharp"];
    expect(sharp).toBeDefined();
    if (sharp === undefined) return;
    expect(sharp.value ?? {}).toEqual({});
    expect(sharp.need ?? 1).toBe(1);
    expect(sharp.evaluation).toBeDefined();
    expect(sharp.evaluation?.errorSdMin).toBeGreaterThanOrEqual(0);
    expect(sharp.evaluation?.errorSdMax).toBeLessThanOrEqual(1.5);
    const lists = sharp.slotNeed ?? {};
    const listed = Object.keys(lists) as Position[];
    expect(listed.length).toBeGreaterThan(0);
    // Every non-QB starter slot (the slot minimums) is one value S; QB1 is strictly above S (Joseph, 2026-12-13,
    // docs/specs/m4-ai-draft-qb.md: sharp teams value the QB); every depth slot, QB2 and QB3 included, is below S;
    // and QB2 comes right after the starters.
    const starters = listed.filter((p) => p !== "QB").flatMap((p) => (lists[p] as readonly number[]).slice(0, SPEC_MIN[p]));
    const depth = listed.flatMap((p) => (lists[p] as readonly number[]).slice(SPEC_MIN[p]));
    expect(new Set(starters).size).toBe(1);
    const s = starters[0] as number;
    const qb1 = lists.QB?.[0];
    expect(qb1).toBeDefined();
    expect(qb1 as number).toBeGreaterThan(s);
    for (const x of depth) expect(x).toBeLessThan(s);
    const qb2 = lists.QB?.[1];
    expect(qb2).toBeDefined();
    for (const p of listed) for (const [i, x] of (lists[p] as readonly number[]).slice(SPEC_MIN[p]).entries()) if (!(p === "QB" && i === 0)) expect(x, `${p} depth ${i + 1}`).toBeLessThanOrEqual(qb2 as number);
  });

  it("T7: pool.json's tuning.draftAiSha256 is the hash of the shipped draft-ai.json", () => {
    const raw = JSON.parse(readFileSync(join(REPO, "data/franchise/draft-ai.json"), "utf8")) as unknown;
    const pool = JSON.parse(readFileSync(join(REPO, "data/franchise/pool.json"), "utf8")) as { tuning: { draftAiSha256: string } };
    expect(pool.tuning.draftAiSha256).toBe(createHash("sha256").update(JSON.stringify(raw)).digest("hex"));
  });
});

describe("edge case: a league that draws no sharp team", () => {
  it("is reachable, and its draft finishes with every team holding a full roster and two quarterbacks", () => {
    let seed = 0;
    for (let s = 1; s <= 200_000 && seed === 0; s++) {
      let any = false;
      for (let team = 1; team < 32 && !any; team++) any = draftProfile(SHIPPED, s, team).style === "sharp";
      if (!any) seed = s;
    }
    expect(seed, "no seed in 1 to 200,000 without a sharp AI team").toBeGreaterThan(0);
    const run = value(runDraft(value(setAutoDraft(create(data, seed, 1, "T00"), true)), data));
    expect(run.state.phase).not.toBe("draft");
    const rosterSize = (rawFiles().roster as { rosterSize: number }).rosterSize;
    for (const t of run.state.teams) {
      const mine = run.picks.filter((p) => p.teamId === t.id);
      expect(mine, t.id).toHaveLength(rosterSize);
      expect(mine.filter((p) => p.position === "QB").length, `${t.id} quarterbacks`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("T9: a mid-draft save from before milestone 3 resumes with the new profiles", () => {
  const OLD_BUILD: FranchiseBuild = { ...BUILD_A, franchiseDataHash: "0".repeat(64) };

  it("loads under the new data and every AI pick after it is the new profile's", () => {
    const old = withAi(data, PLAIN);
    const seed = 3;
    let s = value(createFranchiseSave(old, { seed, userTeam: "T00", draftSlot: 12 }, OLD_BUILD));
    s = value(runDraft(value(setAutoDraft(s, true)), old, { maxPicks: 150 })).state;
    expect(s.phase).toBe("draft");
    let loaded = load(s, data, BUILD_A).state;
    let differ = 0;
    let sharpPicks = 0;
    for (let i = 0; i < 200; i++) {
      const team = onClockIndex(loaded);
      const view = draftView(loaded, data) as DraftOpenView;
      const run = value(runDraft(loaded, data, { maxPicks: 1 }));
      if (loaded.teams[team]?.id !== "T00") {
        const now = draftProfile(SHIPPED, seed, team);
        expect(run.picks[0]?.playerId, `pick ${151 + i}`).toBe(chooseAiPick(view, SHIPPED, now)?.playerId);
        if (now.style === "sharp") {
          sharpPicks++;
          if (chooseAiPick(view, PLAIN, draftProfile(PLAIN, seed, team))?.playerId !== run.picks[0]?.playerId) differ++;
        }
      }
      loaded = run.state;
    }
    expect(sharpPicks).toBeGreaterThan(0);
    expect(differ).toBeGreaterThan(0);
    const end = value(runDraft(loaded, data)).state;
    expect(end.phase).not.toBe("draft");
  });
});

// POSITIONS is the engine's list: guards the loops above that walk positions by name.
it("the positions are the engine's", () => expect(POSITIONS).toHaveLength(11));
