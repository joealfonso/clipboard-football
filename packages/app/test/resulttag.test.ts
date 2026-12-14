// Engineer's tests for the short result (docs/specs/m2-in-game-fun.md C5, the tag spec's "Tag wording"
// in docs/specs/m2-result-label-and-replay.md, LR1 to LR6): resultTag and shortResult, pure. One case
// per row of C5's outcome table, the notes, C5's fix for a foul enforced after a play that stood,
// number agreement and the no-match path. test-writer's spec tests (FUN27 onward) are separate.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlayEvent } from "../src/engine/types";
import { uiDataOf } from "../src/engine/session";
import { resultTag, shortResult, type ResultCtx } from "../src/ui/resulttag";
import { parseMotion } from "../src/ui/templates";
import { COMPLETE, FAIR_CATCH, FALSE_START, FIELD_GOAL_GOOD, FIELD_GOAL_MISS, FUMBLE_LOST, HOLDING_ON_RUN, INCOMPLETE, INTERCEPTION, KICKOFF_RETURN, KICKOFF_TOUCHBACK, KNEEL, PUNT_RETURNED, RUN, SACK, TOUCHDOWN, snap } from "./fixtures";
import { prepared } from "./support";

const root = join(import.meta.dirname, "../../..");
const readJson = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const motion = parseMotion(readJson("data/ui/motion.json"));
const why = readJson("data/engine/why.json") as { labels: Record<string, string> };
const rules = uiDataOf(prepared(), null, null).rules;
const ctx: ResultCtx = { teams: { home: { nickname: "Outriders" }, away: { nickname: "Cranes" } }, human: "home", endZoneYards: 10, penalties: rules.penalties, moments: motion.moments, regulationPeriods: 4, labels: why.labels };

type Over = { before?: Partial<PlayEvent["before"]>; after?: Partial<PlayEvent["after"]>; play?: Record<string, unknown>; detail?: Record<string, unknown>; penalty?: PlayEvent["penalty"] };
/** A play event with its snapshots, play, detail and penalty changed. */
const vary = (e: PlayEvent, o: Over): PlayEvent =>
  ({
    ...e,
    before: { ...e.before, ...o.before },
    after: { ...e.after, ...o.after },
    play: { ...e.play, ...o.play, ...(o.detail === undefined ? {} : { detail: { ...(e.play.detail ?? {}), ...o.detail } }) } as PlayEvent["play"],
    penalty: o.penalty === undefined ? e.penalty : o.penalty,
  }) as PlayEvent;
const short = (e: PlayEvent): string | null => shortResult(e, ctx);
/** A run from the 40 that gains `y` (the end spot and the detail's yards agree). */
const runFor = (y: number, after: Partial<PlayEvent["after"]> = {}): PlayEvent => vary(RUN, { play: { end: { spot: 40 + y, possession: "offense" } }, detail: { yards: y }, after: { spot: 40 + y, ...after } });
const sackFor = (y: number): PlayEvent => vary(SACK, { play: { end: { spot: 40 + y, possession: "offense" } }, detail: { yards: y }, after: { spot: 40 + y } });
const punt = (cls: string, over: Over = {}): PlayEvent => vary(PUNT_RETURNED, { ...over, detail: { class: cls, ...over.detail } });
const kickoff = (cls: string, over: Over = {}): PlayEvent => vary(KICKOFF_RETURN, { ...over, detail: { class: cls, ...over.detail } });
// The kickoff fixtures keep the kickoff phase in `after`; an onside kick's recovery is read from a scrimmage after-state.
const onside = (over: Over): PlayEvent => vary(KICKOFF_RETURN, { ...over, play: { kind: "onsideKick", outcome: "inPlay", ...over.play }, detail: { class: "onsideRecovered", ...over.detail }, after: { phase: "scrimmage", ...over.after } });

afterEach(() => {
  vi.restoreAllMocks();
});

describe("C5's outcome table, one case per example (FUN28)", () => {
  it("run, scramble or completed pass: gain, no gain, loss, touchdown", () => {
    expect(short(RUN)).toBe("4 yard gain.");
    expect(short(runFor(9))).toBe("9 yard gain.");
    expect(short(runFor(1))).toBe("1 yard gain.");
    expect(short(runFor(0))).toBe("No gain.");
    expect(short(runFor(-3))).toBe("3 yard loss.");
    expect(short(COMPLETE)).toBe("7 yard gain.");
    expect(short(vary(RUN, { play: { kind: "scramble" } }))).toBe("4 yard gain.");
    expect(short(TOUCHDOWN)).toBe("60 yard touchdown.");
  });

  it("incomplete pass, interception, and a pick returned for a score", () => {
    expect(short(INCOMPLETE)).toBe("Incomplete pass.");
    expect(short(INTERCEPTION)).toBe("Intercepted.");
    expect(short(vary(INTERCEPTION, { after: { phase: "try", score: { home: 7, away: 9 } } }))).toBe("Intercepted. Touchdown.");
  });

  it("sacks: a loss (number agreement), no gain, a fumble lost, a safety", () => {
    expect(short(SACK)).toBe("Sacked for a loss of 7 yards.");
    expect(short(sackFor(-1))).toBe("Sacked for a loss of 1 yard.");
    expect(short(sackFor(-2))).toBe("Sacked for a loss of 2 yards.");
    expect(short(sackFor(0))).toBe("Sacked for no gain.");
    expect(short(vary(SACK, { play: { turnover: "fumble", end: { spot: 33, possession: "defense" } }, detail: { class: "fumble" }, after: { possession: "away" } }))).toBe("Sacked, fumble lost.");
    expect(short(vary(SACK, { before: { spot: 4 }, play: { end: { spot: -1, possession: "offense" } }, detail: { yards: -5 }, after: { phase: "kickoff", safetyKick: true, score: { home: 7, away: 5 } } }))).toBe("Sacked for a safety.");
  });

  it("a run or catch for a safety: the loss, then Safety", () => {
    expect(short(vary(RUN, { before: { spot: 2 }, play: { end: { spot: 0, possession: "offense" } }, detail: { yards: -2 }, after: { phase: "kickoff", safetyKick: true, score: { home: 7, away: 5 } } }))).toBe("2 yard loss. Safety.");
  });

  it("fumbles: lost, lost and returned for a score, kept by the offense", () => {
    expect(short(FUMBLE_LOST)).toBe("Fumble lost.");
    expect(short(vary(FUMBLE_LOST, { after: { phase: "try", score: { home: 7, away: 9 } } }))).toBe("Fumble lost. Touchdown.");
    expect(short(vary(RUN, { detail: { class: "fumble" } }))).toBe("4 yard gain. Fumble, offense recovers.");
  });

  it("turnover on downs", () => {
    expect(short(vary(runFor(2), { before: { down: 4, distance: 3 }, after: { possession: "away", down: 1, distance: 10 } }))).toBe("2 yard gain. Turnover on downs.");
  });

  it("punts: every class, return yards only when the spots agree", () => {
    expect(short(FAIR_CATCH)).toBe("48 yard punt, fair catch.");
    expect(short(punt("touchbackEndZone"))).toBe("45 yard punt, touchback.");
    expect(short(punt("downedDeep"))).toBe("45 yard punt, downed.");
    expect(short(punt("outOfBoundsShort"))).toBe("45 yard punt, out of bounds.");
    // From the 40: 40 + 45 - 5 = 80, the end spot.
    expect(short(PUNT_RETURNED)).toBe("45 yard punt, 5 yard return.");
    expect(short(punt("returnedShort", { play: { end: { spot: 78, possession: "defense" } } }))).toBe("45 yard punt, returned.");
    // A return that lost ground: 40 + 45 - (-3) = 88, the spots agree, and no negative yard count is printed.
    expect(short(punt("returnedShort", { detail: { returnYards: -3 }, play: { end: { spot: 88, possession: "defense" } } }))).toBe("45 yard punt, returned.");
    expect(short(punt("blocked"))).toBe("Blocked punt.");
    expect(short(punt("muffed", { play: { end: { spot: 80, possession: "offense" } }, after: { possession: "home" } }))).toBe("Muffed punt. Kicking team recovers.");
    expect(short(punt("muffed"))).toBe("Muffed punt. Receivers recover.");
    expect(short(punt("returnedLong", { after: { phase: "try", score: { home: 7, away: 9 } } }))).toBe("45 yard punt, 5 yard return. Touchdown.");
  });

  it("kickoffs: no return yards (the engine reports only where the ball died)", () => {
    expect(short(KICKOFF_TOUCHBACK)).toBe("Kickoff, touchback.");
    expect(short(kickoff("touchbackLandingZone"))).toBe("Kickoff, touchback.");
    expect(short(kickoff("fairCatch"))).toBe("Kickoff, fair catch.");
    expect(short(kickoff("outOfBounds"))).toBe("Kickoff out of bounds.");
    expect(short(kickoff("short"))).toBe("Kickoff lands short.");
    expect(short(KICKOFF_RETURN)).toBe("Kickoff returned.");
    expect(short(kickoff("returnTD", { after: { phase: "try", score: { home: 7, away: 9 } } }))).toBe("Kickoff returned. Touchdown.");
  });

  it("onside kicks: kicking team recovers, receivers recover, out of bounds", () => {
    expect(short(onside({ play: { end: { spot: 46, possession: "offense" } }, after: { possession: "home" } }))).toBe("Onside kick. Kicking team recovers.");
    expect(short(onside({}))).toBe("Onside kick. Receivers recover.");
    expect(short(onside({ play: { outcome: "outOfBounds" }, detail: { class: "onsideOutOfBounds" } }))).toBe("Onside kick. Out of bounds.");
  });

  it("field goals (distance 100 - kickSpot + end zone), extra points, two-point tries", () => {
    expect(short(FIELD_GOAL_GOOD)).toBe("47 yard field goal, good.");
    expect(short(FIELD_GOAL_MISS)).toBe("55 yard field goal, no good.");
    expect(short(vary(FIELD_GOAL_MISS, { detail: { class: "blocked" } }))).toBe("55 yard field goal, blocked.");
    const tryBefore = snap({ phase: "try", spot: 98, down: 0, distance: 0, score: { home: 13, away: 3 } });
    const xp = (good: boolean): PlayEvent => vary(FIELD_GOAL_GOOD, { play: { kind: "extraPoint", good }, before: tryBefore, after: { phase: "kickoff", score: { home: good ? 14 : 13, away: 3 } } });
    expect(short(xp(true))).toBe("Extra point, good.");
    expect(short(xp(false))).toBe("Extra point, no good.");
    const two = (good: boolean): PlayEvent => vary(RUN, { play: { kind: "twoPoint", end: { spot: good ? 100 : 99, possession: "offense" } }, before: tryBefore, after: { phase: "kickoff", score: { home: good ? 15 : 13, away: 3 } } });
    expect(short(two(true))).toBe("Two-point try, good.");
    expect(short(two(false))).toBe("Two-point try, no good.");
  });

  it("kneel, spike, no play", () => {
    expect(short(KNEEL)).toBe("Kneel-down.");
    expect(short(vary(KNEEL, { play: { kind: "spike" } }))).toBe("Spike, clock stopped.");
    expect(short(vary(FALSE_START, { play: { fouls: [] }, penalty: null }))).toBe("No play.");
  });
});

describe("flags (rows 1 to 3, notes c, h, i, and C5's fix)", () => {
  it("an accepted foul that took the play away replaces line 1, with the article dropped", () => {
    expect(short(HOLDING_ON_RUN)).toBe("Flag: holding.");
    expect(short(FALSE_START)).toBe("Flag: false start.");
    expect(short(vary(FALSE_START, { penalty: null }))).toBe("Flag: false start.");
    // A declined pre-snap foul says it in line 1, with no note (lead 2026-12-13), for any pre-snap foul.
    expect(short(vary(FALSE_START, { penalty: { kind: "decline" } }))).toBe("False start, declined.");
    expect(resultTag(vary(FALSE_START, { penalty: { kind: "decline" } }), ctx)).toMatchObject({ line1: "False start, declined", note: null });
    expect(short(vary(FALSE_START, { play: { fouls: [{ penalty: "delayOfGame", by: "offense" }] }, penalty: { kind: "decline" } }))).toBe("Delay of game, declined.");
    expect(short(vary(FALSE_START, { play: { fouls: [{ penalty: "encroachment", by: "defense" }] }, penalty: { kind: "decline" } }))).toBe("Encroachment, declined.");
  });

  it("a flag that took a touchdown away says so", () => {
    expect(short(vary(HOLDING_ON_RUN, { play: { end: { spot: 100, possession: "offense" } } }))).toBe("Flag: holding. Touchdown doesn't count.");
  });

  it("C5's fix: an accepted foul enforced after a play that stood keeps the gain, and the flag is the note", () => {
    const late = vary(runFor(9), { play: { fouls: [{ penalty: "unnecessaryRoughnessDeadBall", by: "defense" }] }, penalty: { kind: "accept", foul: 0 } });
    expect(resultTag(late, ctx)).toMatchObject({ line1: "9 yard gain", note: "Flag: unnecessary roughness after the play" });
    expect(short(late)).toBe("9 yard gain. Flag: unnecessary roughness after the play.");
    // A score's note still comes first.
    const scored = vary(late, { play: { end: { spot: 100, possession: "offense" } }, detail: { yards: 60 }, after: { phase: "try", score: { home: 13, away: 3 } } });
    expect(short(scored)).toBe("60 yard touchdown. Flag: unnecessary roughness after the play.");
  });

  it("offsetting fouls, a declined flag, and the pending play shown before the prompt", () => {
    const two = vary(RUN, { play: { fouls: [{ penalty: "offensiveHolding", by: "offense" }, { penalty: "defensiveHolding", by: "defense" }] }, penalty: { kind: "offset" } });
    expect(short(two)).toBe("Offsetting fouls.");
    expect(short(vary(two, { penalty: null }))).toBe("Offsetting fouls.");
    const declined = vary(runFor(12), { play: { fouls: [{ penalty: "defensiveHolding", by: "defense" }] }, penalty: { kind: "decline" } });
    expect(short(declined)).toBe("12 yard gain. Flag declined.");
    expect(short(pendingOf(declined))).toBe("12 yard gain. Flag: defensive holding.");
  });
});

/**
 * The play a request shows before it asks, built the way app.ts pendingEvent builds it: the ruled play
 * from the state before, no penalty option taken, and `after` is `before` itself, so the score hasn't moved.
 */
const pendingOf = (e: PlayEvent): PlayEvent => {
  const before = e.before;
  return { ...e, penalty: null, after: before } as PlayEvent;
};
/** The fixtures' 60-yard touchdown run from the 40, with a foul on it. */
const tdWith = (penalty: string, by: "offense" | "defense"): PlayEvent => vary(TOUCHDOWN, { play: { fouls: [{ penalty, by }] } });

describe("a pending play's score facts come from the play as run or ruled, never the unmoved score (C5, lead 2026-12-13)", () => {
  it("a penalty prompt on a touchdown run: the play as run, with the flag as the note", () => {
    const ev = pendingOf(tdWith("defensiveHolding", "defense"));
    expect(ev.after).toBe(ev.before);
    expect(resultTag(ev, ctx)).toMatchObject({ line1: "60 yard touchdown", note: "Flag: defensive holding" });
    expect(short(ev)).toBe("60 yard touchdown. Flag: defensive holding.");
    // An offensive foul the defense may accept to take the score away: the prompt still shows the play as run.
    expect(short(pendingOf(tdWith("offensiveHolding", "offense")))).toBe("60 yard touchdown. Flag: holding.");
    // A touchdown pass, the same.
    const pass = vary(COMPLETE, { play: { touchdown: true, end: { spot: 100, possession: "offense" }, fouls: [{ penalty: "illegalContact", by: "defense" }] }, detail: { yards: 60 } });
    expect(short(pendingOf(pass))).toBe("60 yard touchdown. Flag: illegal contact.");
  });

  it("a booth review or challenge of a touchdown ruled on the field: the ruled play, not the review's answer", () => {
    const ruled = vary(TOUCHDOWN, { detail: { closeCall: { kind: "touchdownToShort", question: "Did he break the plane?" } } });
    expect(short(pendingOf(ruled))).toBe("60 yard touchdown.");
    expect(short(pendingOf(ruled))).not.toContain("doesn't count");
  });

  it("a pick-six, a fumble returned for a score and a kickoff returned for a score keep their Touchdown note", () => {
    const pick = vary(INTERCEPTION, { play: { touchdown: true, end: { spot: -1, possession: "defense" } } });
    expect(short(pendingOf(pick))).toBe("Intercepted. Touchdown.");
    // A review of a pick-six ruled on the field, the same.
    expect(short(pendingOf(vary(pick, { detail: { closeCall: { kind: "interceptionToIncomplete", question: "Did he have control?" } } })))).toBe("Intercepted. Touchdown.");
    const scoop = vary(FUMBLE_LOST, { play: { touchdown: true, end: { spot: -1, possession: "defense" } } });
    expect(short(pendingOf(scoop))).toBe("Fumble lost. Touchdown.");
    const ko = kickoff("returnTD", { before: { phase: "kickoff", spot: 35 }, play: { end: { spot: -1, possession: "defense" } } });
    expect(short(pendingOf(ko))).toBe("Kickoff returned. Touchdown.");
  });

  it("a safety keeps its Safety note, and a sack for a safety its line", () => {
    const run = vary(RUN, { before: { spot: 2 }, play: { end: { spot: 0, possession: "offense" } }, detail: { yards: -2 } });
    expect(short(pendingOf(run))).toBe("2 yard loss. Safety.");
    // With a flag on it: the safety is the one note, as on a committed play.
    expect(short(pendingOf(vary(run, { play: { fouls: [{ penalty: "defensiveHolding", by: "defense" }] } })))).toBe("2 yard loss. Safety.");
    const sack = vary(SACK, { before: { spot: 4 }, play: { end: { spot: -1, possession: "offense" } }, detail: { yards: -5 } });
    expect(short(pendingOf(sack))).toBe("Sacked for a safety.");
    // A ball the defense put into the offense's end zone is not a safety (impetus): a loss, no note.
    expect(short(pendingOf(vary(run, { play: { end: { spot: 0, possession: "offense", impetus: "defense" } } })))).toBe("2 yard loss.");
  });

  it("tries read as run: a good two-point try or extra point is good before its score moves", () => {
    const tryBefore = snap({ phase: "try", spot: 98, down: 0, distance: 0, score: { home: 13, away: 3 } });
    const two = (spot: number): PlayEvent => vary(RUN, { play: { kind: "twoPoint", end: { spot, possession: "offense" }, fouls: [{ penalty: "defensiveHolding", by: "defense" }] }, before: tryBefore });
    expect(short(pendingOf(two(100)))).toBe("Two-point try, good. Flag: defensive holding.");
    expect(short(pendingOf(two(99)))).toBe("Two-point try, no good. Flag: defensive holding.");
    const xp = (good: boolean): PlayEvent => vary(FIELD_GOAL_GOOD, { play: { kind: "extraPoint", good }, before: tryBefore });
    expect(short(pendingOf(xp(true)))).toBe("Extra point, good.");
    expect(short(pendingOf(xp(false)))).toBe("Extra point, no good.");
  });

  it("punts read who has the ball as run: the flag shows, and a muff names who really recovered", () => {
    const holding = { fouls: [{ penalty: "offensiveHolding", by: "defense" }] };
    expect(short(pendingOf(vary(PUNT_RETURNED, { play: holding })))).toBe("45 yard punt, 5 yard return. Flag: holding.");
    expect(short(pendingOf(vary(FAIR_CATCH, { play: holding })))).toBe("48 yard punt, fair catch. Flag: holding.");
    expect(short(pendingOf(punt("muffed")))).toBe("Muffed punt. Receivers recover.");
    expect(short(pendingOf(punt("muffed", { play: { end: { spot: 80, possession: "offense" } } })))).toBe("Muffed punt. Kicking team recovers.");
    // The same with a flag: the recovery is the note, as on a committed muff.
    expect(short(pendingOf(punt("muffed", { play: holding })))).toBe("Muffed punt. Receivers recover.");
    // No foul (a challenge of the ruling): no recovery note on an ordinary punt.
    expect(short(pendingOf(PUNT_RETURNED))).toBe("45 yard punt, 5 yard return.");
  });

  it("kickoffs and onside kicks read who has the ball as run", () => {
    expect(short(pendingOf(vary(KICKOFF_RETURN, { play: { fouls: [{ penalty: "returnTeamIllegalBlock", by: "defense" }] } })))).toBe("Kickoff returned. Flag: illegal block on the return.");
    expect(short(pendingOf(onside({ play: { end: { spot: 46, possession: "offense" } } })))).toBe("Onside kick. Kicking team recovers.");
    expect(short(pendingOf(onside({})))).toBe("Onside kick. Receivers recover.");
  });

  it("a kick at the end of a quarter: the committed tag keeps the recovery note, the same as the pending one", () => {
    // The 4th quarter's clock hits 0:00 on the kick, so the committed after-state is the final.
    const kickers = onside({ before: { period: 4, clock: 3 }, play: { end: { spot: 46, possession: "offense" } }, after: { phase: "final", period: 4, clock: 0, possession: "home" } });
    expect(short(kickers)).toBe("Onside kick. Kicking team recovers.");
    expect(short(pendingOf(kickers))).toBe(short(kickers));
    // A muffed punt as the 2nd quarter ends: the committed after-state is the second half's kickoff.
    const muff = punt("muffed", { before: { period: 2, clock: 4 }, after: { phase: "kickoff", period: 3, clock: 900, possession: "away" } });
    expect(short(muff)).toBe("Muffed punt. Receivers recover.");
    expect(short(pendingOf(muff))).toBe(short(muff));
  });

  it("a blocked punt the kickers recover before 4th down: they keep it, pending and committed alike", () => {
    const blocked = (down: number, after: Partial<PlayEvent["after"]>): PlayEvent =>
      punt("blocked", { before: { down, distance: 12 }, play: { crossedLine: false, touchedByReceivers: false, end: { spot: 32, possession: "offense" } }, after: { phase: "scrimmage", ...after } });
    const third = blocked(3, { possession: "home", spot: 32, down: 4, distance: 20 });
    expect(short(third)).toBe("Blocked punt. Kicking team recovers.");
    expect(short(pendingOf(third))).toBe(short(third));
    // On 4th down the receivers take over on downs: no recovery note either way.
    const fourth = blocked(4, { possession: "away", spot: 68, down: 1, distance: 10 });
    expect(short(fourth)).toBe("Blocked punt.");
    expect(short(pendingOf(fourth))).toBe(short(fourth));
  });

  it("a 4th-down play short of the line reads as a turnover on downs; one past it doesn't", () => {
    expect(short(pendingOf(vary(runFor(2), { before: { down: 4, distance: 3 } })))).toBe("2 yard gain. Turnover on downs.");
    expect(short(pendingOf(vary(INCOMPLETE, { before: { down: 4, distance: 3 } })))).toBe("Incomplete pass. Turnover on downs.");
    expect(short(pendingOf(vary(runFor(4), { before: { down: 4, distance: 3 }, play: { fouls: [{ penalty: "defensiveHolding", by: "defense" }] } })))).toBe("4 yard gain. Flag: defensive holding.");
    // 3rd down: no turnover.
    expect(short(pendingOf(vary(runFor(2), { before: { down: 3, distance: 3 } })))).toBe("2 yard gain.");
  });

  it("a 4th-down stop as the clock runs out: the committed tag still says turnover on downs, the same as the pending one", () => {
    // The 2nd quarter's last snap: the committed after-state is the second half's kickoff.
    const half = vary(runFor(2), { before: { down: 4, distance: 3, period: 2, clock: 3 }, after: { phase: "kickoff", period: 3, clock: 900 } });
    expect(short(half)).toBe("2 yard gain. Turnover on downs.");
    expect(short(pendingOf(half))).toBe(short(half));
    // A tied 4th quarter: the committed after-state is the overtime toss.
    const tied = vary(INCOMPLETE, { before: { down: 4, distance: 3, period: 4, clock: 2 }, after: { phase: "overtimeToss", period: 4, clock: 0 } });
    expect(short(tied)).toBe("Incomplete pass. Turnover on downs.");
    expect(short(pendingOf(tied))).toBe(short(tied));
  });

  it("a committed play keeps reading the score: a foul that really took the score away still says so", () => {
    // The same 60-yard run, committed with the holding accepted: the score didn't move.
    const wiped = vary(tdWith("offensiveHolding", "offense"), { penalty: { kind: "accept", foul: 0 }, after: { phase: "scrimmage", spot: 30, down: 2, distance: 17, score: { home: 7, away: 3 } } });
    expect(short(wiped)).toBe("Flag: holding. Touchdown doesn't count.");
    // Declined, the score stands.
    expect(short(vary(tdWith("offensiveHolding", "offense"), { penalty: { kind: "decline" } }))).toBe("60 yard touchdown. Flag declined.");
    // A committed event equal to its before by value but not the same object is not pending.
    const copy = vary(tdWith("defensiveHolding", "defense"), { after: { ...TOUCHDOWN.before } });
    expect(short(copy)).toBe("60 yard gain. Touchdown doesn't count.");
  });
});

describe("rules of the words (LR2 to LR6)", () => {
  it("the tag shape: line 1, the note, and playMoment's big play", () => {
    expect(resultTag(RUN, ctx)).toEqual({ line1: "4 yard gain", note: null, bigPlay: null });
    expect(resultTag(runFor(34, { down: 1, distance: 10 }), ctx)?.bigPlay).toBe(34);
  });

  it("never a name, a jersey number, a nickname or a private-use mark", () => {
    for (const e of [RUN, COMPLETE, SACK, INTERCEPTION, FUMBLE_LOST, PUNT_RETURNED, KICKOFF_RETURN, FIELD_GOAL_GOOD, HOLDING_ON_RUN, FALSE_START, TOUCHDOWN]) {
      const s = short(e) ?? "";
      expect(s).not.toMatch(/[#-]|Outriders|Cranes|H-|A-/);
    }
  });

  it("lines without a foul's name stay within 30 characters, with two-digit numbers", () => {
    for (const e of [sackFor(-10), runFor(-12), runFor(45), vary(TOUCHDOWN, { detail: { yards: 60 } }), punt("returnedShort", { detail: { gross: 61, returnYards: 19 }, play: { end: { spot: 82, possession: "defense" } } }), vary(FIELD_GOAL_MISS, { detail: { class: "blocked" } })]) {
      const t = resultTag(e, ctx);
      expect((t?.line1 ?? "").length).toBeLessThanOrEqual(30);
    }
  });

  it("no row: null, one console warning per shape, no throw", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const odd = vary(FALSE_START, { penalty: { kind: "offset" } });
    expect(resultTag(odd, ctx)).toBeNull();
    expect(shortResult(odd, ctx)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
