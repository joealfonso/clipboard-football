// Independent spec checks for milestone 0 of docs/specs/m2-ai-coach-clock.md (criteria 0.1-0.4):
// the sim side's measures on hand-made events, and the committed counts, report and MODEL.md
// against each other and against the spec. The real side's measures are checked in
// pipeline/tests/test_clock_sense_spec_check.py. Plays a dozen named games, no batches.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { averageCoachFor, leagueFromSeed, setupGame } from "../../packages/sim/src/loop/league";
import { playGame, prepareGame, type GameEvent } from "../../packages/sim/src/loop/play";
import { Rng } from "../../packages/sim/src/rng";
import { itemsOf, measureItems, type Item } from "../../scripts/game/clock-sense";
import { REPO, loadGameData } from "../../scripts/game/data";

const data = loadGameData();
const rules = data.engine.rules;
const text = (f: string): string => readFileSync(join(REPO, f), "utf8");
type Counts = Record<string, number>;

// ---------------------------------------------------------------- hand-made events

interface Scene {
  q?: number;
  clock?: number;
  /** The offense's lead. */
  d?: number;
  /** Yards to the opponent's goal. */
  yl?: number;
  down?: number;
  /** The offense's timeouts. */
  to?: number;
  kind?: string;
  team?: "home" | "away";
  /** Yards gained. */
  gain?: number;
  /** The clock left after the play. */
  left?: number;
  running?: boolean;
  foul?: string;
  penalty?: "accept" | "offset" | "decline";
  turnover?: boolean;
}

function play(o: Scene = {}): GameEvent {
  const { q = 4, clock = 30, d = 0, yl = 30, down = 1, to = 1, kind = "run", team = "home", gain = 0, running = true, turnover = false } = o;
  const other = team === "home" ? "away" : "home";
  const before = {
    period: q, clock, phase: "scrimmage", possession: team, spot: 100 - yl, down, distance: 10, goalToGo: false,
    score: { [team]: 20 + d, [other]: 20 }, timeouts: { [team]: to, [other]: 3 }, clockRunning: true, safetyKick: false,
  };
  const after = { ...before, clock: o.left ?? Math.max(1, clock - 5), spot: 100 - yl + gain, down: down === 4 ? 4 : down + 1, possession: turnover ? other : team, clockRunning: running };
  const end = { spot: 100 - yl + gain, possession: turnover ? "defense" : "offense" };
  const fouls = o.foul === undefined ? undefined : [{ by: "offense", penalty: o.foul }];
  const penalty = o.penalty === undefined ? null : o.penalty === "accept" ? { kind: "accept", foul: 0 } : { kind: o.penalty };
  const result = kind === "noPlay" ? { kind, fouls } : { kind, end, fouls };
  return { t: "play", before, after, offense: { call: kind }, defense: null, play: result, penalty, runoffTimeout: false } as unknown as GameEvent;
}
const timeout = (team: "home" | "away" = "home", q = 4): GameEvent => ({ t: "timeout", before: { period: q }, team, side: "offense", left: 0 }) as unknown as GameEvent;

function count(...events: GameEvent[]): Counts {
  const c: Counts = {};
  measureItems(itemsOf(events, rules), (k) => {
    if (k !== "games") c[k] = (c[k] ?? 0) + 1;
  });
  return c;
}
const under = (c: Counts, prefix: string): Counts => Object.fromEntries(Object.entries(c).filter(([k]) => k.startsWith(prefix)));

describe("sim measures: rows 1 and 1b (R1 state)", () => {
  it.each([[1, "le4"], [4, "le4"], [5, "5to8"], [8, "5to8"]] as const)("%i s is the %s band", (clock, band) => {
    expect(under(count(play({ clock, kind: "fieldGoal" })), "kick.")).toEqual({ [`kick.q4.${band}.y40.tied.fieldGoal`]: 1 });
  });
  it.each([[40, "y40"], [41, "y41to42"], [42, "y41to42"], [43, "y43to51"], [51, "y43to51"]] as const)("range %i is %s", (yl, reach) => {
    expect(under(count(play({ clock: 4, yl })), "kick.")).toEqual({ [`kick.q4.le4.${reach}.tied.runPass`]: 1 });
  });
  it("counts tied and down 1 to 3 only, at 8 s or less and range 51 or closer", () => {
    expect(under(count(play({ clock: 3, d: -3 })), "kick.")).toEqual({ "kick.q4.le4.y40.trail1to3.runPass": 1 });
    for (const o of [{ d: -4 }, { d: 1 }, { clock: 9 }, { yl: 52 }, { q: 2 }]) expect(under(count(play({ clock: 3, ...o })), "kick.")).toEqual({});
    expect(under(count(play({ clock: 3, q: 5 })), "kick.")).toEqual({ "kick.ot.le4.y40.tied.runPass": 1 });
  });
  it.each([["run", "runPass"], ["pass", "runPass"], ["sack", "runPass"], ["scramble", "runPass"], ["punt", "punt"], ["fieldGoal", "fieldGoal"], ["kneel", "kneel"], ["spike", "spike"]])(
    "a %s is the call %s",
    (kind, call) => {
      expect(under(count(play({ clock: 3, kind })), "kick.")).toEqual({ [`kick.q4.le4.y40.tied.${call}`]: 1 });
    },
  );
  it("counts a penalty-wiped play apart, and a pre-snap foul not at all", () => {
    const wiped = count(play({ clock: 3, foul: "offensiveHolding", penalty: "accept" }));
    expect(under(wiped, "kick.")).toEqual({});
    expect(under(wiped, "wiped.kick.")).toEqual({ "wiped.kick.q4.le4.y40.tied.runPass": 1 });
    expect(under(count(play({ clock: 3, foul: "offensiveHolding", penalty: "offset" })), "wiped.kick.")).toEqual({ "wiped.kick.q4.le4.y40.tied.runPass": 1 });
    expect(under(count(play({ clock: 3, foul: "offensiveHolding", penalty: "decline" })), "kick.")).toEqual({ "kick.q4.le4.y40.tied.runPass": 1 });
    expect(count(play({ clock: 3, kind: "noPlay", foul: "falseStart", penalty: "accept" }))).toEqual({});
  });
});

describe("sim measures: rows 2 and 2b (no kick as regulation ends)", () => {
  const dies = { clock: 20, left: 9 };
  it("splits the cause between the play and the run-off, and by timeouts and score", () => {
    expect(under(count(play({ clock: 6, left: 0, d: -2, to: 0 })), "noKick.")).toEqual({ "noKick.trail1to3.TO0.play.runPass": 1 });
    const runOff = { t: "runoff", before: { period: 4 }, seconds: 9, drawn: 9, after: { period: 4, clock: 0 } } as unknown as GameEvent;
    expect(under(count(play(dies), runOff), "noKick.")).toEqual({ "noKick.tied.TO1.runoff.runPass": 1 });
  });
  it.each<[string, GameEvent[]]>([
    ["a field goal try", [play({ clock: 6, left: 0, kind: "fieldGoal" })]],
    ["down 4", [play({ clock: 6, left: 0, d: -4 })]],
    ["leading", [play({ clock: 6, left: 0, d: 1 })]],
    ["ending at range 43", [play({ clock: 6, left: 0, yl: 43 })]],
    ["the second quarter", [play({ q: 2, clock: 6, left: 0 })]],
    ["a turnover", [play({ clock: 6, left: 0, turnover: true })]],
    ["a later kick", [play({ clock: 6 }), play({ clock: 1, left: 0, kind: "fieldGoal" })]],
  ])("does not count %s", (_, events) => {
    expect(under(count(...events), "noKick.")).toEqual({});
  });
  it("reads the spot after the play: range 42 counts, 43 does not", () => {
    expect(under(count(play({ clock: 6, left: 0, yl: 50, gain: 8 })), "noKick.")).toEqual({ "noKick.tied.TO1.play.runPass": 1 });
    expect(under(count(play({ clock: 6, left: 0, yl: 50, gain: 7 })), "noKick.")).toEqual({});
  });
});

describe("sim measures: R2 state", () => {
  const dead = (...e: GameEvent[]): Counts => under(count(...e), "tiedDeadBall.");
  const next = play({ clock: 2, left: 0, kind: "fieldGoal" });
  const runOff = { t: "runoff", before: { period: 4 }, seconds: 25, drawn: 25, after: { period: 4, clock: 0 } } as unknown as GameEvent;
  it("records what ended the dead ball", () => {
    expect(dead(play(), timeout(), next)).toEqual({ "tiedDeadBall.q4.ownTimeout": 1 });
    expect(dead(play(), timeout("away"), next)).toEqual({ "tiedDeadBall.q4.otherTimeout": 1 });
    expect(dead(play(), next)).toEqual({ "tiedDeadBall.q4.snap": 1 });
    expect(dead(play(), runOff)).toEqual({ "tiedDeadBall.q4.expired": 1 });
  });
  it.each<[string, Scene]>([
    ["no timeout", { to: 0 }], ["trailing", { d: -1 }], ["leading", { d: 1 }], ["range 43", { yl: 43 }], ["clock stopped", { running: false }], ["41 s", { clock: 41 }], ["Q2", { q: 2 }],
  ])("is not the state: %s", (_, o) => {
    expect(dead(play(o), runOff)).toEqual({});
  });
});

describe("sim measures: rows 3 and 4 (Q2 kneels)", () => {
  const kneel = play({ q: 2, clock: 50, kind: "kneel", yl: 70 });
  const own = timeout("home", 2);
  const run = play({ q: 2, clock: 20 });
  const falseStart = play({ q: 2, clock: 20, kind: "noPlay", foul: "falseStart", penalty: "accept" });
  const held = play({ q: 2, clock: 20, foul: "offensiveHolding", penalty: "accept" });
  it("counts an own timeout before the next snap, or after the last kneel of the half", () => {
    expect(count(kneel, own, run)["q2Kneel.ownTimeout"]).toBe(1);
    expect(count(kneel, own)["q2Kneel.ownTimeout"]).toBe(1);
  });
  it("does not count the opponent's, one a snap later, or a fourth-quarter kneel", () => {
    expect(count(kneel, timeout("away", 2), run)["q2Kneel.ownTimeout"]).toBeUndefined();
    expect(count(kneel, run, own, run)["q2Kneel.ownTimeout"]).toBeUndefined();
    expect(under(count(play({ q: 4, kind: "kneel" }), timeout(), play()), "q2Kneel.")).toEqual({});
  });
  it("a pre-snap foul between the kneel and the timeout does not hide it", () => {
    expect(count(kneel, falseStart, own, run)["q2Kneel.ownTimeout"]).toBe(1);
  });
  it("a timeout after a wiped-out play belongs to that play", () => {
    expect(count(kneel, held, own, run)["q2Kneel.ownTimeout"]).toBeUndefined();
    expect(count(kneel, held, own, run)["q2Kneel.again"]).toBe(1);
  });
  it("counts Q2 kneels in range at 42 and not 43", () => {
    expect(under(count(play({ q: 2, clock: 60, kind: "kneel", yl: 42 })), "q2Range.")).toEqual({ "q2Range.snaps": 1, "q2Range.final60.snaps": 1, "q2Range.kneels": 1 });
    expect(under(count(play({ q: 2, clock: 61, yl: 42 })), "q2Range.")).toEqual({ "q2Range.snaps": 1 });
    expect(under(count(play({ q: 2, kind: "kneel", yl: 43 })), "q2Range.")).toEqual({});
  });
});

describe("sim measures: rows 5, 6 and 7", () => {
  const r5 = (o: Scene = {}): Counts => under(count(play({ clock: 11, d: 8, down: 4, yl: 60, kind: "kneel", ...o })), "lead4th.");
  it("row 5: leading 1 to 8, 4th down, more than 10 s", () => {
    expect(r5()).toEqual({ "lead4th.q4.snaps": 1, "lead4th.q4.kneels": 1 });
    expect(r5({ q: 5, d: 1 })).toEqual({ "lead4th.ot.snaps": 1, "lead4th.ot.kneels": 1 });
    for (const o of [{ clock: 10 }, { d: 9 }, { d: 0 }, { down: 3 }, { q: 2 }]) expect(r5(o)).toEqual({});
  });
  it("row 6: down 1 to 3 in range, by timeouts and by what followed", () => {
    const k = (o: Scene): GameEvent => play({ kind: "kneel", ...o });
    expect(under(count(k({ d: -2, to: 0, yl: 42, clock: 5, left: 0 })), "trailRange.")).toEqual({ "trailRange.q4.d2.TO0.snaps": 1, "trailRange.q4.d2.TO0.kneel.noMoreSnap": 1 });
    expect(count(k({ d: -1 }), play({ d: -1, clock: 3, left: 0, kind: "fieldGoal" }))["trailRange.q4.d1.TO1.kneel.thenFieldGoal"]).toBe(1);
    expect(count(k({ d: -3, to: 0 }), play({ d: -3, clock: 8, to: 0 }))["trailRange.q4.d3.TO0.kneel.thenOther"]).toBe(1);
    for (const o of [{ d: -4 }, { d: -2, yl: 43 }, { d: 2 }]) expect(under(count(k(o)), "trailRange.")).toEqual({});
  });
  it("row 7: a leader's own timeout after its own kneel", () => {
    const kneel = play({ d: 3, clock: 90, down: 3, yl: 60, kind: "kneel" });
    const punt = play({ d: 3, clock: 50, down: 4, yl: 61, kind: "punt", turnover: true });
    expect(under(count(kneel, timeout(), punt), "leadKneel.")).toEqual({ "leadKneel.kneels": 1, "leadKneel.ownTimeout.down3.punt": 1 });
    expect(under(count(kneel, timeout("away"), punt), "leadKneel.ownTimeout")).toEqual({});
    expect(under(count(kneel, punt), "leadKneel.ownTimeout")).toEqual({});
    expect(under(count(play({ d: 3, clock: 90 }), timeout(), punt), "leadKneel.ownTimeout")).toEqual({});
    expect(under(count(play({ d: 0, kind: "kneel" }), timeout()), "leadKneel.")).toEqual({});
  });
});

// ---------------------------------------------------------------- the committed results

interface SimFile {
  readonly leagueSeeds: number[];
  readonly gamesPerLeague: number;
  readonly counts: Counts;
  readonly counts4k: Counts;
  readonly fixtures: Record<string, string[]>;
}
const sim = JSON.parse(text("data/game/clock-sense.sim.json")) as SimFile;
const real = (JSON.parse(text("data/game/clock-sense.real.json")) as { counts: Counts }).counts;
const spec = text("docs/specs/m2-ai-coach-clock.md");
const report = text("docs/CLOCK_REPORT.md");
const model = text("docs/MODEL.md");

/** The sum of every count whose key matches the regular expression. */
const n = (c: Counts, rx: string): number => Object.entries(c).reduce((t, [k, v]) => (new RegExp(`^(?:${rx})$`).test(k) ? t + v : t), 0);
const tableRows = (md: string): string[][] => md.split("\n").filter((l) => l.startsWith("|")).map((l) => l.slice(1, -1).split("|").map((x) => x.trim()));
const section = (md: string, from: string, to: string): string => md.slice(md.indexOf(from), md.indexOf(to, md.indexOf(from) + from.length));

const nonSpike = "fieldGoal|runPass|kneel|punt";
const kickRow = (band: string) => (c: Counts): string => `${n(c, `kick\\.q4\\.${band}\\.y40\\..+\\.fieldGoal`)} of ${n(c, `kick\\.q4\\.${band}\\.y40\\..+\\.(${nonSpike})`)}`;
/** Each row of the spec's table: the sample it gives for the sim and the measure. */
const SPEC_ROWS: Readonly<Record<string, readonly [Counts, (c: Counts) => string]>> = {
  "1": [sim.counts4k, kickRow("le4")],
  "1b": [sim.counts4k, kickRow("5to8")],
  "2": [sim.counts4k, (c) => String(n(c, "noKick\\..+"))],
  "2b": [sim.counts, (c) => String(n(c, "noKick\\.tied\\.TO1\\.runoff\\..+"))],
  "3": [sim.counts, (c) => String(n(c, "q2Kneel\\.ownTimeout"))],
  "4": [sim.counts, (c) => String(n(c, "q2Range\\.kneels"))],
  "5": [sim.counts, (c) => String(n(c, "lead4th\\..+\\.kneels"))],
  "6": [sim.counts, (c) => String(n(c, "trailRange\\..+\\.kneel\\.(thenOther|noMoreSnap)"))],
  "7": [sim.counts, (c) => String(n(c, "leadKneel\\.ownTimeout\\..+"))],
};
const specTable = tableRows(section(spec, "Rows to reproduce:", "### 1:")).filter((r) => r[0] !== undefined && r[0] in SPEC_ROWS);
const differences = tableRows(report.slice(report.indexOf("## Differences from the spec's table")));
const strip = (cell: string): string => cell.replace(/\s*\((4|10)k\)$/, "").replaceAll(",", "");
/** The report gives rows 3-7 "x of y"; the spec gives x. */
const head = (cell: string, spec_: string): string => (spec_.includes(" of ") ? cell : (cell.split(" of ")[0] as string));

describe("0.1: every row of the spec's table", () => {
  it("has all nine rows", () => {
    expect(specTable.map((r) => r[0]).sort()).toEqual(Object.keys(SPEC_ROWS).sort());
  });
  it.each(specTable.map((r) => [r[0] as string, strip(r[2] as string), strip(r[3] as string)]))("row %s: real matches, and a sim difference is written down", (id, specSim, specReal) => {
    const [sample, measure] = SPEC_ROWS[id] as (typeof SPEC_ROWS)[string];
    expect(head(measure(real), specReal)).toBe(specReal);
    const here = head(measure(sample), specSim);
    const written = differences.find((r) => r[0] === id);
    if (here === specSim) expect(written).toBeUndefined();
    else {
      expect(written?.[1]).toBe(specSim);
      expect(written?.[2]).toBe(here);
      expect(written?.[3] ?? "").not.toBe("");
    }
  });
  it("uses the spec's two samples", () => {
    expect(sim.leagueSeeds).toEqual([2026, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(sim.gamesPerLeague).toBe(1000);
    expect([sim.counts["games"], sim.counts4k["games"]]).toEqual([10000, 4000]);
    for (const [k, v] of Object.entries(sim.counts4k)) expect(v).toBeLessThanOrEqual(sim.counts[k] ?? 0);
  });
  it("the reasons for rows 1 and 1b match the wiped-out plays counted", () => {
    expect(n(sim.counts4k, "wiped\\.kick\\.q4\\.le4\\.y40\\..+\\.runPass")).toBe(104 - 102);
    expect(n(sim.counts4k, "wiped\\.kick\\.q4\\.5to8\\.y40\\..+")).toBe(63 - 62);
  });
  it("the report's main table says what the count files say", () => {
    const main = tableRows(section(report, "## Counts", "## Reading the counts"));
    for (const [id, [, measure]] of Object.entries(SPEC_ROWS)) {
      const row = main.find((r) => r[0] === id);
      expect(row, id).toBeDefined();
      [sim.counts4k, sim.counts, real].forEach((c, i) => expect(head(row?.[2 + i] ?? "", measure(c)), `row ${id} column ${i}`).toBe(measure(c)));
    }
  });
});

describe("0.3: the splits", () => {
  const main = tableRows(section(report, "## Counts", "## Reading the counts"));
  const cell = (id: string): string => main.find((r) => r[0] === id)?.[4] ?? "";
  const listed = (c: Counts, parts: readonly (readonly [string, string])[]): string => parts.map(([label, rx]) => `${n(c, rx)} ${label}`).join(", ");
  const calls = (state: string): string =>
    listed(real, [["field goals", "fieldGoal"], ["runs or passes", "runPass"], ["kneels", "kneel"], ["punts", "punt"], ["spikes", "spike"]].map(([l, k]) => [l as string, `${state}\\.${k}`] as const));

  it.each([
    ["1, by call", "kick\\.q4\\.le4\\.y40\\..+"],
    ["1, 41-42", "kick\\.q4\\.le4\\.y41to42\\..+"],
    ["1, 43-51", "kick\\.q4\\.le4\\.y43to51\\..+"],
    ["1, overtime", "kick\\.ot\\.le4\\.y40\\..+"],
  ])("%s, spikes included", (id, state) => {
    expect(cell(id)).toBe(calls(state));
  });
  it("R2's state in overtime", () => {
    expect(cell("R2 state, overtime")).toBe(listed(real, [["own timeout", "tiedDeadBall\\.ot\\.ownTimeout"], ["other team's timeout", "tiedDeadBall\\.ot\\.otherTimeout"], ["snapped in time", "tiedDeadBall\\.ot\\.snap"], ["ran out", "tiedDeadBall\\.ot\\.expired"]]));
  });
  it("row 6 by own timeouts", () => {
    for (const [id, to] of [["6, no timeouts", "TO0"], ["6, 1+ timeouts", "TO1"]]) {
      expect(cell(id as string)).toBe(`${n(real, `trailRange\\.q4\\..+\\.${to}\\.kneel\\..+`)} of ${n(real, `trailRange\\.q4\\..+\\.${to}\\.snaps`)}`);
    }
  });
  it("row 6 by score", () => {
    for (const d of [1, 2, 3]) {
      const after = (then: string): string => `trailRange\\.q4\\.d${d}\\..+\\.kneel\\.${then}`;
      expect(cell(`6, down ${d}`)).toBe(listed(real, [["then a field goal", after("thenFieldGoal")], ["then a kneel", after("thenKneel")], ["then another play", after("thenOther")], ["no more snap", after("noMoreSnap")]]));
    }
  });
  it("no-kicks by cause, call and timeouts left; each split adds up to row 2", () => {
    const row2 = n(real, "noKick\\..+");
    expect(cell("2, by cause")).toBe(listed(real, [["the play", "noKick\\..+\\.play\\..+"], ["the run-off", "noKick\\..+\\.runoff\\..+"], ["a wiped-out last play", "noKick\\..+\\.other\\..+"]]));
    expect(cell("2, by last call")).toBe(listed(real, [["runs or passes", "noKick\\..+\\.runPass"], ["kneels", "noKick\\..+\\.kneel"], ["spikes", "noKick\\..+\\.spike"]]));
    const numbers = (s: string): number => [...s.matchAll(/(\d+) (?:play|run-off|wiped-out)/g)].reduce((t, m) => t + Number(m[1]), 0);
    expect(numbers(cell("2, tied, by timeouts")) + numbers(cell("2, down 1-3, by timeouts"))).toBe(row2);
  });
});

describe("0.2: MODEL.md gives each rule's real denominator and contrary cases", () => {
  const rows = tableRows(section(model, "**Clock sense counts", "## Game rules defaults"));
  const row = (start: string): string[] => rows.find((r) => r[0]?.startsWith(start)) ?? [];
  const lead = (cell: string | undefined): number => Number((cell ?? "").replaceAll(",", "").match(/^\d+/)?.[0]);
  const kick = (p: string, reach: string, calls: string): number => n(real, `kick\\.${p}\\.le4\\.${reach}\\..+\\.(${calls})`);
  const trailing = (leaf: string): number => n(real, `trailRange\\.q4\\..+\\.TO0\\.${leaf}`);

  it.each<[string, number, number]>([
    ["R1:", kick("q4", "y40", nonSpike), kick("q4", "y40", "runPass|kneel|punt")],
    ["R1 at range 41-42", kick("q4", "y41to42", nonSpike), kick("q4", "y41to42", "runPass|kneel|punt")],
    ["R1 at range 43-51", kick("q4", "y43to51", nonSpike), kick("q4", "y43to51", "runPass|kneel|punt")],
    ["R1 in overtime", kick("ot", "y40", nonSpike), kick("ot", "y40", "runPass|kneel|punt")],
    ["R2:", n(real, "tiedDeadBall\\.q4\\..+"), n(real, "tiedDeadBall\\.q4\\.expired")],
    ["R2 in overtime", n(real, "tiedDeadBall\\.ot\\..+"), n(real, "tiedDeadBall\\.ot\\.expired")],
    ["R3:", n(real, "q2Kneel\\.kneels"), n(real, "q2Kneel\\.ownTimeout")],
    ["R4:", n(real, "q2Range\\.snaps"), n(real, "q2Range\\.kneels")],
    ["R5:", n(real, "lead4th\\..+\\.snaps"), n(real, "lead4th\\..+\\.kneels")],
    ["R6:", trailing("snaps"), trailing("kneel\\..+")],
  ])("%s", (rule, denominator, contrary) => {
    expect(lead(row(rule)[1])).toBe(denominator);
    expect(lead(row(rule)[2])).toBe(contrary);
  });
  it("R6: a real kneel in the state means the rule is not built, and MODEL.md says so", () => {
    expect(trailing("kneel\\..+")).toBeGreaterThan(0);
    expect(row("R6:")[2]).toMatch(/not met/);
  });
});

describe("the named games behind the counts still play that way", () => {
  const kit = prepareGame(data);
  const coach = averageCoachFor(data);
  function game(ref: string): { items: Item[]; counts: Counts; events: readonly GameEvent[] } {
    const [league, seed] = ref.split("/").map(Number) as [number, number];
    const g = playGame(setupGame(leagueFromSeed(data, league).teams, league, seed, () => coach, "regularSeason"), kit, Rng.fromSeed(seed));
    const items = itemsOf(g.events, rules);
    const counts: Counts = {};
    measureItems(items, (k) => {
      counts[k] = (counts[k] ?? 0) + 1;
    });
    return { items, counts, events: g.events };
  }

  it.each([
    ["R1", "kick\\.q4\\.le4\\.y40\\..+\\.(runPass|kneel|punt|spike)"],
    ["R2", "tiedDeadBall\\.q4\\.expired"],
    ["R3", "q2Kneel\\.ownTimeout"],
    ["R4", "q2Range\\.kneels"],
    ["R5", "lead4th\\..+\\.kneels"],
    ["R6", "trailRange\\.q4\\..+\\.TO0\\.kneel\\.(thenOther|noMoreSnap)"],
  ])("%s's first fixture shows the decision", (id, rx) => {
    const ref = sim.fixtures[id]?.[0];
    expect(ref).toBeDefined();
    expect(n(game(ref as string).counts, rx)).toBeGreaterThan(0);
  });
  it.each(["3/289", "6/286", "8/812", "9/526"])("row 7, %s: the timeout follows the kneel across a pre-snap foul", (ref) => {
    const { events, counts } = game(ref);
    expect(n(counts, "leadKneel\\.ownTimeout\\..+")).toBeGreaterThan(0);
    const kinds = events.flatMap((e) => (e.t === "play" ? [e.play.kind] : e.t === "timeout" ? ["timeout"] : []));
    expect(kinds.join(" ")).toMatch(/kneel( noPlay)+ timeout|kneel( noPlay)* timeout( noPlay)+|kneel( noPlay)+( timeout)+/);
  });
  it("row 7, 4/600: the kneel was on 4th down", () => {
    expect(game("4/600").counts["leadKneel.ownTimeout.down4.noMoreSnap"]).toBe(1);
  });
  it("row 2, 2026/103: a wiped-out last play left the ball out of range", () => {
    const { counts, items } = game("2026/103");
    expect(n(counts, "noKick\\..+")).toBe(0);
    expect(items.some((x) => x.t === "snap" && x.q === 4 && x.wiped && x.d >= -3 && x.d <= 0)).toBe(true);
  });
});
