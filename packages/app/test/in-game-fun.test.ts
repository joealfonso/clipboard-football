// Engineer's tests for the in-game fun pass, first chunk (docs/specs/m2-in-game-fun.md C1 to C4): the
// pure parts only. playMoment's `stop`, `stakesOf`, `placePlate` and the plate's words, and the
// timeline's `hits` and standout. test-writer's spec tests (FUN1 onward) are separate.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PlayEvent } from "../src/engine/types";
import { uiDataOf } from "../src/engine/session";
import { playMoment, stakesOf, type MomentCtx } from "../src/ui/moments";
import { placePlate, plateLayout, plateStart, plateWords, type Box, type PlaceInput } from "../src/ui/plate";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { DUR } from "../src/ui/tokens";
import { HIT_MS } from "../src/ui/timeline";
import { FIELD_GOAL_GOOD, FUMBLE_LOST, INCOMPLETE, KICKOFF_RETURN, PUNT_RETURNED, RUN, SACK, STANDOUT_RUN, TOUCHDOWN, snap } from "./fixtures";
import { prepared } from "./support";

const root = join(import.meta.dirname, "../../..");
const readJson = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const motion = parseMotion(readJson("data/ui/motion.json"));
const templates = parseTemplates(readJson("data/ui/templates.json"));
const personnel = readJson("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const rules = uiDataOf(prepared(), null, null).rules;
const mctx: MomentCtx = { teams: { home: { nickname: "Outriders" }, away: { nickname: "Cranes" } }, human: "home", endZoneYards: 10, penalties: rules.penalties, moments: motion.moments, regulationPeriods: 4 };
const tctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, motion, penalties: rules.penalties };
const build = (event: PlayEvent): Timeline => timeline({ event, runoffSeconds: 0 }, templates, tctx);

/** A play event with its snapshots and play changed. */
const vary = (e: PlayEvent, o: { before?: Partial<PlayEvent["before"]>; after?: Partial<PlayEvent["after"]>; play?: Record<string, unknown>; penalty?: PlayEvent["penalty"] }): PlayEvent =>
  ({ ...e, before: { ...e.before, ...o.before }, after: { ...e.after, ...o.after }, play: { ...e.play, ...o.play } as PlayEvent["play"], penalty: o.penalty === undefined ? e.penalty : o.penalty }) as PlayEvent;

// ---------------------------------------------------------------- C2: the stop

describe("playMoment's stop (C2)", () => {
  // 3rd and 3 at the 41: a 1-yard run leaves the same team at 4th and 2.
  const third = { before: snap({ down: 3, distance: 3, spot: 41 }), after: snap({ down: 4, distance: 2, spot: 42 }) };
  const runStop = vary(RUN, { ...third, play: { end: { spot: 42, possession: "offense" } } });

  it("a 3rd-down run, pass, sack or scramble that stood, kept the ball, scored nothing and left 4th down fires it", () => {
    expect(playMoment(runStop, mctx)).toMatchObject({ banner: null, firstDown: false, stop: true, minHoldMs: 0 });
    expect(playMoment(vary(INCOMPLETE, { before: third.before, after: { ...third.before, down: 4 } }), mctx).stop).toBe(true);
    expect(playMoment(vary(SACK, { before: third.before, after: snap({ down: 4, distance: 10, spot: 34 }) }), mctx).stop).toBe(true);
    expect(playMoment(vary(runStop, { play: { kind: "scramble" } }), mctx).stop).toBe(true);
  });

  it("each condition flipped fires nothing", () => {
    const cases: Record<string, PlayEvent> = {
      "2nd down": vary(runStop, { before: { down: 2 }, after: { down: 3 } }),
      kneel: vary(runStop, { play: { kind: "kneel" } }),
      spike: vary(runStop, { play: { kind: "spike" } }),
      "a penalty that replays the down": vary(runStop, { after: { down: 3, spot: 36, distance: 8 }, penalty: { kind: "accept", foul: 0 }, play: { fouls: [{ penalty: "offensiveHolding", by: "offense", spot: 41 }] } }),
      "a score": vary(runStop, { after: { score: { home: 10, away: 3 } } }),
      "a turnover": vary(runStop, { after: { possession: "away", down: 1 } }),
      "a conversion": vary(runStop, { after: { down: 1, distance: 10, spot: 45 } }),
      "a play that ends the half": vary(runStop, { after: { phase: "halftime" as PlayEvent["after"]["phase"] } }),
    };
    for (const [name, e] of Object.entries(cases)) expect(playMoment(e, mctx).stop, name).toBe(false);
  });

  it("never with FIRST DOWN, and NO_MOMENT-shaped for a play that fires nothing", () => {
    const m = playMoment(vary(runStop, { after: { down: 1, distance: 10, spot: 45 }, play: { end: { spot: 45, possession: "offense" } } }), mctx);
    expect([m.firstDown, m.stop]).toEqual([true, false]);
    expect(playMoment(vary(RUN, {}), mctx)).toMatchObject({ stop: false, standout: null });
  });
});

// ---------------------------------------------------------------- C3: stakes

describe("stakesOf (C3)", () => {
  const ev = (b: [number, number], a: [number, number], after: Partial<PlayEvent["after"]> = {}): Pick<PlayEvent, "before" | "after"> => ({
    before: snap({ score: { home: b[0], away: b[1] } }),
    after: snap({ score: { home: a[0], away: a[1] }, ...after }),
  });
  const r = { regulationPeriods: 4 };

  it("one case per row, first match", () => {
    expect(stakesOf(ev([7, 10], [14, 10], { phase: "final" }), "home", r)).toBe("Wins it");
    expect(stakesOf(ev([7, 10], [13, 10]), "home", r)).toBe("Takes the lead");
    expect(stakesOf(ev([7, 7], [10, 7]), "home", r)).toBe("Takes the lead");
    expect(stakesOf(ev([7, 10], [10, 10]), "home", r)).toBe("Ties it");
    expect(stakesOf(ev([0, 10], [7, 10]), "home", r)).toBe("Within 3");
    expect(stakesOf(ev([14, 0], [21, 0]), "home", r)).toBe("Leads by 21");
    // The banner's team is the scorer, whichever side it is.
    expect(stakesOf(ev([7, 3], [7, 5]), "away", r)).toBe("Within 2");
  });

  it("the clock clause: the last 2:00 of the 4th quarter and overtime, never at the final whistle", () => {
    expect(stakesOf(ev([7, 10], [13, 10], { period: 4, clock: 120 }), "home", r)).toBe("Takes the lead, 2:00 left");
    expect(stakesOf(ev([7, 10], [13, 10], { period: 4, clock: 121 }), "home", r)).toBe("Takes the lead");
    expect(stakesOf(ev([7, 10], [13, 10], { period: 3, clock: 30 }), "home", r)).toBe("Takes the lead");
    expect(stakesOf(ev([7, 10], [13, 10], { period: 5, clock: 42 }), "home", r)).toBe("Takes the lead, 0:42 left");
    expect(stakesOf(ev([7, 10], [13, 10], { period: 5, clock: 42, phase: "final" }), "home", r)).toBe("Wins it");
  });

  it("no clause at 0:00: a 4th-quarter touchdown as time runs out leaves the try at 0:00 (lead 2026-12-13)", () => {
    expect(stakesOf(ev([7, 10], [13, 10], { period: 4, clock: 0, phase: "try" }), "home", r)).toBe("Takes the lead");
    expect(stakesOf(ev([7, 10], [13, 10], { period: 5, clock: 0, phase: "try" }), "home", r)).toBe("Takes the lead");
    expect(stakesOf(ev([7, 10], [13, 10], { period: 4, clock: 1, phase: "try" }), "home", r)).toBe("Takes the lead, 0:01 left");
  });

  it("score banners read `{score}. {Stakes}.` with a two-line form; turnovers are unchanged", () => {
    const td = playMoment(TOUCHDOWN, mctx).banner;
    expect(td?.sub).toBe("Outriders 13, Cranes 3. Leads by 10.");
    expect(td?.subLines).toEqual(["Outriders 13, Cranes 3.", "Leads by 10."]);
    expect(playMoment(FIELD_GOAL_GOOD, mctx).banner?.sub).toBe("47 yds. Outriders 10, Cranes 3. Leads by 7.");
    const lost = playMoment(FUMBLE_LOST, mctx).banner;
    expect(lost?.subLines).toBeUndefined();
    expect(lost?.sub).toBe("Cranes ball at OWN 45");
  });
});

// ---------------------------------------------------------------- C1: the plate's words and place

describe("the standout plate's words (C1)", () => {
  // Changed with the spec (C1 and FUN11 amended, Joseph 2026-12-13): no name and no jersey number.
  it("STANDOUT over the rating in sentence case; no rating label gives the block alone; never a name or number", () => {
    expect(plateWords({ ratingLabel: "speed", value: 94 })).toEqual({ block: "STANDOUT", strip: "Speed 94" });
    expect(plateWords({ ratingLabel: "pass rush", value: 95 }).strip).toBe("Pass rush 95");
    expect(plateWords({ value: 94 })).toEqual({ block: "STANDOUT", strip: null });
    const named = { player: "H-RB1", number: 22, name: "D. Okafor", ratingLabel: "speed", value: 94 };
    expect(JSON.stringify(plateWords(named))).not.toMatch(/#|22|Okafor/);
  });

  it("one block line at every scale and width (no wrap); the scale caps at 1.25; no strip, no strip height", () => {
    const m = (text: string, px: number): number => text.length * px * 0.5;
    const s = { ratingLabel: "speed", value: 94 };
    for (const ts of [1, 1.25, 1.5, 2]) expect(plateLayout(s, ts, m, m).block).toBe("STANDOUT");
    expect(plateLayout(s, 2, m, m).blockPx).toBe(Math.round(22 * 1.25));
    expect(plateLayout({ value: 94 }, 1, m, m).stripH).toBe(0);
    expect(plateLayout(s, 1, m, m).stripH).toBeGreaterThan(0);
  });

  it("the wipe starts at once, after a chip's pop, or after a banner's strip", () => {
    expect(plateStart({ banner: null, firstDown: false, stop: false, bigPlay: null }, 180, 320)).toBe(0);
    expect(plateStart({ banner: null, firstDown: false, stop: true, bigPlay: null }, 180, 320)).toBe(180);
    expect(plateStart({ banner: {}, firstDown: false, stop: false, bigPlay: null }, 180, 320)).toBe(500);
  });
});

describe("placePlate", () => {
  const view: Box = { x0: 0, y0: 0, x1: 400, y1: 600 };
  const base: PlaceInput = { anchor: { x: 200, y: 300 }, w: 100, h: 40, markPx: 14, gap: 16, sidelines: { left: 10, right: 390 }, view, ball: { x0: 197, y0: 297, x1: 203, y1: 303 }, keep: [] };
  const hits = (a: Box, b: Box, pad: number): boolean => a.x0 < b.x1 + pad && b.x0 < a.x1 + pad && a.y0 < b.y1 + pad && b.y0 < a.y1 + pad;

  it("the first candidate is right of the anchor, centered on its height; same input, same output", () => {
    expect(placePlate(base)).toEqual({ box: { x0: 216, y0: 280, x1: 316, y1: 320 }, index: 0 });
    expect(placePlate(base)).toEqual(placePlate(base));
  });

  it("right, left, above, below, then a step further out; never over the ball, 2 px from every keep-clear box", () => {
    // The first four: right (216..316, 280..320), left (84..184), above (150..250, 244..284), below (316..356).
    const blockR = { box: { x0: 230, y0: 287, x1: 320, y1: 321 }, pad: 2 };
    const left = placePlate({ ...base, keep: [blockR] });
    expect(left?.index).toBe(1);
    const blockL = { box: { x0: 80, y0: 287, x1: 170, y1: 321 }, pad: 2 };
    const above = placePlate({ ...base, keep: [blockR, blockL] });
    expect(above?.index).toBe(2);
    if (left === null || above === null) throw new Error("no place");
    expect(hits(left.box, base.ball, 2) || hits(left.box, blockR.box, 2)).toBe(false);
    expect(hits(above.box, base.ball, 2) || hits(above.box, blockR.box, 2) || hits(above.box, blockL.box, 2)).toBe(false);
  });

  it("an above candidate past a sideline slides 4 px inside it and keeps its side", () => {
    const r = placePlate({ ...base, anchor: { x: 30, y: 300 }, ball: { x0: 27, y0: 297, x1: 33, y1: 303 }, keep: [{ box: { x0: 0, y0: 287, x1: 400, y1: 350 }, pad: 2 }] });
    expect(r?.index).toBe(2);
    expect(r?.box.x0).toBe(14);
    expect((r?.box.y1 ?? 0) <= 300 - 16).toBe(true);
  });

  it("8 px from the chips and the banner when the caller asks", () => {
    const chip = { box: { x0: 226, y0: 260, x1: 330, y1: 340 }, pad: 8 };
    const r = placePlate({ ...base, keep: [chip] });
    expect(r).not.toBeNull();
    if (r !== null) expect(hits(r.box, chip.box, 8)).toBe(false);
  });

  it("with nothing clear, the least overlap that doesn't touch the ball; with nothing valid, null", () => {
    const wall = { box: { x0: 0, y0: 0, x1: 400, y1: 600 }, pad: 2 };
    const r = placePlate({ ...base, keep: [wall] });
    expect(r).not.toBeNull();
    if (r !== null) expect(hits(r.box, base.ball, 2)).toBe(false);
    expect(placePlate({ ...base, w: 500 })).toBeNull();
  });
});

// ---------------------------------------------------------------- C4: the timeline's hits

describe("Timeline.hits (C4)", () => {
  it("the timeline's ring run is dur.slow (timeline.ts imports no tokens)", () => expect(HIT_MS).toBe(DUR.slow));

  const ends = (tl: Timeline): void => {
    for (const h of tl.hits ?? []) expect(h.t + DUR.slow).toBeLessThanOrEqual(tl.liveEnd + 1e-9);
    expect((tl.hits ?? []).length).toBeLessThanOrEqual(1);
  };

  it("a sack: one sack hit by the sacker at the sack, at the ball's spot then", () => {
    const tl = build(SACK);
    expect(tl.hits?.map((h) => [h.kind, h.by])).toEqual([["sack", "A-DL2"]]);
    const h = (tl.hits ?? [])[0];
    if (h === undefined) return;
    expect(h.at).toEqual(at(tl.ball, h.t));
    // The passer has the ball until the sack, at the sack spot.
    const qb = tl.marks.find((m) => m.playerId === "H-QB1");
    const p = at(qb?.keys ?? [], h.t);
    expect(Math.hypot(p.x - h.at.x, p.y - h.at.y)).toBeLessThan(0.05);
    ends(tl);
  });

  it("a strip: the fumble forcer's hit when the ball leaves the carrier", () => {
    const tl = build(FUMBLE_LOST);
    expect(tl.hits?.map((h) => [h.kind, h.by])).toEqual([["strip", "A-LB2"]]);
    const h = (tl.hits ?? [])[0];
    if (h === undefined) return;
    const rb = tl.marks.find((m) => m.playerId === "H-RB1");
    const p = at(rb?.keys ?? [], h.t);
    expect(Math.hypot(p.x - h.at.x, p.y - h.at.y)).toBeLessThan(0.05);
    // A label ("Fumble...") comes later, where the loose ball comes to rest.
    expect(tl.labels.every((l) => l.t > h.t)).toBe(true);
    ends(tl);
  });

  it("a strip sack beats the sack", () => {
    const strip = vary(SACK, { play: { turnover: "fumble", end: { spot: 30, possession: "defense" }, detail: { ...(SACK.play.detail as object), class: "fumble", participants: { passer: "H-QB1", sacker: "A-DL2", fumbleForcer: "A-DL2", fumbleRecoverer: "A-LB1" } } }, after: { possession: "away", spot: 70, down: 1, distance: 10 } });
    const tl = build(strip);
    expect(tl.hits?.map((h) => h.kind)).toEqual(["strip"]);
    ends(tl);
  });

  it("a run that stood with a named tackler and a loss: a loss hit dur.slow before the whistle", () => {
    const loss = vary(RUN, { play: { end: { spot: 38, possession: "offense" }, detail: { ...(RUN.play.detail as object), yards: -2 } }, after: { spot: 38, down: 3, distance: 9 } });
    const tl = build(loss);
    expect(tl.hits).toEqual([{ t: tl.liveEnd - DUR.slow, at: at(tl.ball, tl.liveEnd - DUR.slow), by: "A-LB1", kind: "loss" }]);
  });

  it("none on an incompletion, a tackle for 0 or more, a sack with no sacker named, or a kick", () => {
    const noSacker = vary(SACK, { play: { detail: { ...(SACK.play.detail as object), participants: { passer: "H-QB1", tackler: "A-DL2" } } } });
    for (const [name, e] of Object.entries({ INCOMPLETE, RUN, noSacker, PUNT_RETURNED, KICKOFF_RETURN, FIELD_GOAL_GOOD })) expect(build(e).hits, name).toBeUndefined();
  });
});

// ---------------------------------------------------------------- C1: the standout in the timeline

describe("the standout in the timeline (C1)", () => {
  it("the standout rides the drawing for his plate, and the score hold is unchanged", () => {
    const tl = build(STANDOUT_RUN);
    expect(tl.standout).toMatchObject({ player: "H-RB1", number: 22, value: 94 });
    expect(tl.rings).toContain("H-RB1");
    expect(tl.holdMs).toBe(templates.timing.scoreHoldMs);
    expect(build(RUN).standout).toBeUndefined();
  });
});
