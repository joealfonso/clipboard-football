// The season stats screens away from the plain numbers (docs/specs/m4-season-stats-screens.md): made-up
// seasons with ties, limits and odd lines (SS4, SS7, SS11), the way through Leaders and Roster by key and
// by click (SS3, SS5, SS8, SS9, SS17), and replies that come late. Expected text is written out from the spec; passer ratings are worked by hand from docs/RULES.md.

import type { FranchiseState, Position, StoredSeasonLine } from "@clipboard-football/shared";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseRequest } from "../src/engine/protocol";
import { installFakeDom, type FakeEl } from "./fake-dom";
import { ME, Rig, drafted, prepare, worker } from "./m5-roster-spec-support";
import { VIEWS, cardLine, covers, leadersOf, listsDrawn, rosterDrawn, selected, squash, statsOf, stored, type Tally } from "./stats-screens-spec-support";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

const prep = prepare();
let fresh: FranchiseState;
/** Three weeks final, week 4 open. */
let week4: FranchiseState;

beforeAll(() => {
  installFakeDom();
  fresh = drafted(prep, 2026);
  const w = worker(prep, fresh);
  w.want({ op: "simTo", week: 4 }, "sim");
  week4 = structuredClone(w.state);
});

const open = (s: FranchiseState): Promise<Rig> => new Rig(prep).load(s);
/** The nth man at a position on a team, as rostered. */
const man = (s: FranchiseState, teamId: string, position: Position, n = 0): string => (s.rosters[teamId] ?? []).filter((id) => s.players.find((p) => p.id === id)?.position === position)[n] as string;
const teamsOf = (s: FranchiseState): string[] => s.teams.map((t) => t.id);
/** week4 with these lines and no others. */
function season(lines: Readonly<Record<string, StoredSeasonLine>>): FranchiseState {
  const ids = week4.players.map((p) => p.id).filter((id) => lines[id] !== undefined);
  return { ...structuredClone(week4), lines: Object.fromEntries(ids.map((id) => [id, lines[id] as StoredSeasonLine])) };
}
const ranks = (l: { rows: readonly { cells: readonly string[] }[] } | undefined): string[] => (l?.rows ?? []).map((r) => r.cells[0] as string);
const values = (l: { rows: readonly { cells: readonly string[] }[] } | undefined): string[] => (l?.rows ?? []).map((r) => r.cells[4] as string);

describe("made-up seasons on Leaders", () => {
  const pass = (completions: number, attempts: number, yards: number, touchdowns: number, interceptions: number): Tally => ({ passing: { completions, attempts, yards, touchdowns, interceptions, sacked: 2, sackYards: 9 } });

  it("passer rating by hand: the Fact Book's example, the cap, a half up, ties on the shown decimal, and one attempt short left out", async () => {
    // Three counted games: 224 x 3 / 17 = 39.5, so 40 attempts.
    const qb = teamsOf(week4).map((t) => man(week4, t, "QB"));
    const [book, plain, half, same, short, perfect, level, worst] = qb as [string, string, string, string, string, string, string, string];
    const s = season({
      [book]: stored(pass(343, 502, 4643, 45, 6), 3), // 122.5, the source's own example
      [plain]: stored(pass(40, 60, 500, 4, 2), 3), // 1.8333 + 1.3333 + 1.3333 + 1.5417 = 6.0417: 100.69
      [half]: stored(pass(24, 80, 848, 0, 0), 3), // 0 + 1.9 + 0 + 2.375 = 4.275: 71.25, shown 71.3
      [same]: stored(pass(24, 80, 849, 0, 0), 3), // 4.278125: 71.302, shown 71.3
      [short]: stored(pass(39, 39, 585, 9, 0), 3), // perfect, on 39 attempts
      [perfect]: stored(pass(40, 40, 600, 10, 0), 3), // all four parts at 2.375: 158.33
      [level]: stored(pass(12, 40, 424, 0, 0), 3), // 71.25 again
      [worst]: stored(pass(0, 40, -5, 0, 5), 3), // all four at 0: 0.0, so nobody at zero is listed
    });
    const r = await leadersOf(await open(s));
    const [yards, tds, rating] = listsDrawn(r);
    expect(rating?.rows.map((x) => [x.cells[0], x.cells[4], x.id])).toEqual([["1", "158.3", perfect], ["2", "122.5", book], ["3", "100.7", plain], ...[half, same, level].sort().slice(0, 2).map((id) => ["4", "71.3", id])]);
    expect(rating?.notes).toEqual(["Needs enough attempts for his team's games.", "1 more tied at 71.3"]);
    expect(yards?.rows.map((x) => x.id)).toEqual([book, same, half, perfect, short]);
    expect(values(yards)).toEqual(["4,643", "849", "848", "600", "585"]);
    expect(yards?.rows.find((x) => x.id === short)?.cells.at(-1)).toBe("158.3");
    expect(yards?.notes).toEqual([]);
    expect(tds?.rows.map((x) => x.cells[4])).toEqual(["45", "10", "9", "4"]);
  });

  it("nobody with enough attempts: \"Nobody qualifies yet.\", and the other lists still show", async () => {
    const r = await leadersOf(await open(season({ [man(week4, "T03", "QB")]: stored(pass(30, 39, 400, 3, 0), 3) })));
    const [yards, , rating] = listsDrawn(r);
    expect(values(yards)).toEqual(["400"]);
    expect(rating).toMatchObject({ rows: [], notes: ["Nobody qualifies yet."] });
  });

  it("ties for 1st and for 5th: 1, 1, 3, 4, 4 and \"3 more tied at 200\", the cursor passing over it; no zero, no loss", async () => {
    const backs = teamsOf(week4).map((t) => man(week4, t, "RB"));
    const yards = [300, 200, 300, 250, 200, 200, 200, 200, 0, -7];
    const lines = Object.fromEntries(yards.map((y, i) => [backs[i] as string, stored({ rushing: { attempts: 20, yards: y, touchdowns: i === 9 ? 1 : 0, long: y > 0 ? 31 : -2 } }, 3)]));
    const r = await leadersOf(await open(season(lines)), 1);
    const [yds, tds] = listsDrawn(r);
    expect(ranks(yds)).toEqual(["1", "1", "3", "4", "4"]);
    expect(values(yds)).toEqual(["300", "300", "250", "200", "200"]);
    expect(yds?.notes).toEqual(["3 more tied at 200"]);
    // The man who lost 7 yards leads in touchdowns: his yards and his longest are below zero.
    expect(tds?.rows.map((x) => [x.id, ...x.cells.slice(4)])).toEqual([[backs[9], "1", "20", "-7", "-2"]]);
    // Six stops: five and one.
    const stops: (string | null)[] = [];
    await r.key("Home");
    for (let i = 0; i < 8; i++) {
      stops.push(selected(r));
      await r.key("ArrowDown");
    }
    expect(stops).toEqual([...(yds?.rows ?? []).map((x) => `ld-rushingYards-${x.id}`), ...Array<string>(3).fill(`ld-rushingTouchdowns-${backs[9] as string}`)]);
  });

  it("a list with room left leaves out a man at zero and a man below it", async () => {
    const [up, none, down] = ["T02", "T03", "T04"].map((t) => man(week4, t, "RB")) as [string, string, string];
    const run = (yards: number): StoredSeasonLine => stored({ rushing: { attempts: 3, yards, touchdowns: 0, long: yards } }, 1);
    const r = await leadersOf(await open(season({ [up]: run(1), [none]: run(0), [down]: run(-4) })), 1);
    expect(listsDrawn(r).map((l) => [l.rows.map((x) => x.id), l.notes])).toEqual([[[up], []], [[], ["Nobody has one yet."]]]);
  });

  it("an empty list between others says \"Nobody has one yet.\"", async () => {
    const lb = man(week4, "T06", "LB");
    const r = await leadersOf(await open(season({ [lb]: stored({ defense: { tackles: 4, sacks: 0, interceptions: 1, forcedFumbles: 0, recoveries: 0 } }, 1) })), 3);
    expect(listsDrawn(r).map((l) => [l.name, l.rows.length, l.notes])).toEqual([["Tackles", 1, []], ["Sacks", 0, ["Nobody has one yet."]], ["Interceptions", 1, []]]);
    await r.key("v");
    expect(listsDrawn(r)).toMatchObject([{ name: "Field goals made", rows: [], notes: ["Nobody has one yet."] }]);
  });

  it("a man on no team is not listed, and those below move up", async () => {
    const backs = ["T01", "T02", "T03"].map((t) => man(week4, t, "RB"));
    const s = season(Object.fromEntries(backs.map((id, i) => [id, stored({ rushing: { attempts: 9, yards: 90 - i, touchdowns: 0, long: 9 } }, 1)])));
    const r = await open(s);
    // No save has a man cut yet (M6 isn't built), so the open franchise loses him here.
    const cut = { ...s, rosters: { ...s.rosters, T01: (s.rosters["T01"] ?? []).filter((id) => id !== backs[0]) } };
    Object.assign(r.fs, { state: cut });
    await leadersOf(r, 1);
    expect(listsDrawn(r)[0]?.rows.map((x) => [x.cells[0], x.id])).toEqual([["1", backs[1]], ["2", backs[2]]]);
  });
});

describe("a man's line in words, on Roster and his card", () => {
  it("none, one and many of each, a loss, a second group, and a linebacker's sacks", async () => {
    const m = (p: Position, n = 0): string => man(week4, ME, p, n);
    const want: readonly (readonly [string, Tally, string])[] = [
      [m("QB"), { passing: { completions: 130, attempts: 198, yards: 1502, touchdowns: 11, interceptions: 4, sacked: 9, sackYards: 60 }, rushing: { attempts: 1, yards: -3, touchdowns: 0, long: -3 } }, "130 of 198, 1,502 yds, 11 TD, 4 INT. 1 carry, -3 yds"],
      [m("QB", 1), { passing: { completions: 0, attempts: 2, yards: 0, touchdowns: 0, interceptions: 1, sacked: 0, sackYards: 0 } }, "0 of 2, 0 yds, 1 INT"],
      [m("RB"), { rushing: { attempts: 71, yards: 330, touchdowns: 3, long: 22 }, receiving: { targets: 11, catches: 9, yards: 61, touchdowns: 0, long: 12 } }, "71 carries, 330 yds, 3 TD. 9 catches, 61 yds"],
      [m("RB", 1), { receiving: { targets: 1, catches: 1, yards: 5, touchdowns: 0, long: 5 } }, "1 catch, 5 yds"],
      [m("WR"), { rushing: { attempts: 2, yards: 14, touchdowns: 1, long: 9 }, receiving: { targets: 40, catches: 31, yards: 402, touchdowns: 3, long: 50 } }, "31 catches, 402 yds, 3 TD. 2 carries, 14 yds, 1 TD"],
      [m("WR", 1), { receiving: { targets: 3, catches: 0, yards: 0, touchdowns: 0 } }, "0 catches, 0 yds"],
      [m("LB"), { defense: { tackles: 41, sacks: 3, interceptions: 1, forcedFumbles: 1, recoveries: 2 } }, "41 tackles, 3 sacks, 1 interception, 1 forced fumble, 2 recoveries"],
      [m("LB", 1), { defense: { tackles: 0, sacks: 1, interceptions: 0, forcedFumbles: 0, recoveries: 1 } }, "0 tackles, 1 sack, 1 recovery"],
      [m("S"), { defense: { tackles: 1, sacks: 0, interceptions: 2, forcedFumbles: 2, recoveries: 0 } }, "1 tackle, 2 interceptions, 2 forced fumbles"],
      [m("K"), { kicking: { fieldGoalsMade: 9, fieldGoalAttempts: 11, long: 51, extraPointsMade: 14, extraPointAttempts: 14 } }, "field goals 9 of 11, extra points 14 of 14"],
      [m("P"), { punting: { punts: 22, yards: 988 } }, "22 punts, 44.9 average"],
      [m("OL"), {}, "-"],
    ];
    const r = await statsOf(await open(season(Object.fromEntries(want.map(([id, t], i) => [id, stored(t, i % 4)])))), ME);
    const seen = new Map<string, { cells: readonly string[]; say: string }>();
    for (let u = 0; u < 3; u++) {
      for (const row of rosterDrawn(r).rows) {
        const at = want.findIndex(([id]) => id === row.id);
        expect(row.cells.slice(3), row.id).toEqual(at < 0 ? ["0", "-"] : [String(at % 4), want[at]?.[2]]);
        seen.set(row.id, row);
        if (at < 0) continue;
        await r.to(row.id);
        await r.key("Enter");
        const text = want[at]?.[2] as string;
        expect(cardLine(r), row.id).toContain(`This season: ${at % 4} ${at % 4 === 1 ? "start" : "starts"}.${text === "-" ? "" : ` ${text}.`}`);
        await r.key("Escape");
      }
      await r.key("1");
    }
    expect(want.every(([id]) => seen.has(id))).toBe(true);
    expect(seen.get(m("QB"))?.say).toMatch(/, quarterback, 1st, 0 starts, 130 of 198, 1,502 yards, 11 touchdowns, 4 interceptions/);
    expect(seen.get(m("OL"))?.say).toMatch(/3 starts, no stats/);
  });
});

// ---------------------------------------------------------------- the way through, and late replies

interface Held {
  id?: number;
  req: FranchiseRequest;
}
const mail = (r: Rig): Held[] => (r as unknown as { held: Held[] }).held;
/** Takes the waiting requests out of the post, to answer later. */
const hold = (r: Rig): Held[] => mail(r).splice(0);
const answer = (r: Rig, hs: readonly Held[]): void => {
  for (const q of hs) r.fs.handle(structuredClone(q.req), q.id);
};
const place = (r: Rig): unknown => ({ tab: r.top["tab"], views: [...(r.top["views"] as number[])], row: selected(r) });
const unitOf = (p: string): number => (["QB", "RB", "WR", "TE", "OL"].includes(p) ? 0 : ["K", "P"].includes(p) ? 2 : 1);

describe("the way through Leaders", () => {
  it("5, and Left and Right with a wrap, reach it; V goes through five views and back; it opens on Passing", async () => {
    const r = await open(week4);
    await r.key("4");
    expect(r.top["tab"]).toBe(0);
    await r.key("ArrowLeft");
    expect(r.text()).toContain("View: Passing");
    await r.key("ArrowRight");
    expect(r.frame().querySelectorAll(".leaders-table")).toHaveLength(0);
    await r.key("5");
    const names: string[][] = [];
    for (const v of VIEWS) {
      expect(r.text()).toContain(`View: ${v.view}`);
      names.push(listsDrawn(r).map((l) => l.name));
      await r.key("v");
    }
    expect(names).toEqual(VIEWS.map((v) => v.lists.map((l) => l.name)));
    expect(r.text()).toContain("View: Passing");
  });

  it("Enter on every row of every view: his team, his unit, the stats view, the cursor on him; Esc: the same row", async () => {
    const r = await leadersOf(await open(week4));
    for (const v of VIEWS) {
      const rows = listsDrawn(r).flatMap((l) => l.rows);
      expect(rows.length).toBeGreaterThan(4);
      await r.key("Home");
      for (const [i, row] of rows.entries()) {
        const was = place(r);
        await r.key("Enter");
        expect(r.top, `${v.view} ${i}`).toMatchObject({ id: "fRoster", unit: unitOf(row.cells[2] as string) });
        expect(week4.rosters[r.top["teamId"] as string]).toContain(row.id);
        expect(covers(r)).toBe("Season stats. Regular season.");
        expect(rosterDrawn(r).rows.filter((x) => x.sel).map((x) => x.id)).toEqual([row.id]);
        await r.key("Escape");
        expect(place(r)).toEqual(was);
        await r.key("ArrowDown");
      }
      await r.key("v");
    }
  });

  it("new results while it is open: the cursor stays on the man in his list, or goes to the first row", async () => {
    let [stayed, left] = [0, 0];
    for (const [v, n] of [[0, 1], [0, 4], [1, 2], [2, 4], [2, 9], [3, 4], [3, 12]] as const) {
      const r = await leadersOf(await open(week4), v);
      for (let i = 0; i < n; i++) await r.key("ArrowDown");
      const was = selected(r) as string;
      const w = worker(prep, week4);
      w.want({ op: "simTo", week: 6 }, "sim");
      Object.assign(r.fs, { state: w.state });
      r.hh.call("refreshSeason", { summaries: true });
      await r.settle();
      const lists = listsDrawn(r).flatMap((l, i) => l.rows.map((x) => [i, x.id] as const));
      const listOf = (id: string): number => ["passingYards passingTouchdowns passerRating", "rushingYards rushingTouchdowns", "catches receivingYards receivingTouchdowns", "tackles sacks interceptions"][v]?.split(" ").indexOf(id.split("-")[1] as string) as number;
      const there = lists.some(([i, id]) => i === listOf(was) && was.endsWith(`-${id}`));
      if (there) stayed++;
      else left++;
      expect(selected(r)).toBe(there ? was : (r.frame().querySelectorAll("tr").find((x) => x.getAttribute("id") !== null)?.getAttribute("id") ?? null));
    }
    expect(stayed).toBeGreaterThan(0);
    expect(left).toBeGreaterThan(0);
  });
});

describe("clicks and taps on the rows", () => {
  it("Leaders: the first one highlights, the second opens his roster; Roster: one opens his card", async () => {
    const r = await leadersOf(await open(week4));
    const trs = (): FakeEl[] => r.frame().querySelectorAll("tr").filter((x) => (x.getAttribute("id") ?? "") !== "");
    const id = trs()[7]?.getAttribute("id") as string;
    trs()[7]?.fire("click", { detail: 1 });
    await r.settle();
    expect(r.top.id).toBe("league");
    expect(selected(r)).toBe(id);
    trs()[7]?.fire("click", { detail: 1 });
    await r.settle();
    expect(r.top.id).toBe("fRoster");
    const him = selected(r) as string;
    expect(id.endsWith(him.replace("fr-", "-"))).toBe(true);
    trs().find((x) => x.getAttribute("id") === him)?.fire("click", { detail: 1 });
    await r.settle();
    expect(r.top.id).toBe("fCard");
    expect(cardLine(r)).toMatch(/^This season: \d+ start/);
  });
});

describe("a week simmed from the hub", () => {
  it("Leaders, looked at before it, then has the new week's numbers", async () => {
    const r = await leadersOf(await open(week4), 1);
    const before = listsDrawn(r);
    await r.hub();
    await r.key(r.rows().find((x) => x.action === "hubSim")?.key as string);
    expect(r.state.season.results.length).toBeGreaterThan(week4.season.results.length);
    await r.hub();
    await leadersOf(r, 1);
    const after = listsDrawn(r);
    expect(after).not.toEqual(before);
    const fromSave = await leadersOf(await open(r.state), 1);
    expect(after).toEqual(listsDrawn(fromSave));
  });
});

describe("Roster's V", () => {
  it("opens on Ratings, keeps the man both ways and the view across units, and Ratings is as it was", async () => {
    const r = await open(week4);
    await r.key("3");
    const before = squash(r.text());
    expect(rosterDrawn(r).head).not.toContain("Stats");
    expect(r.row("V").label).toBe("Season stats");
    for (let i = 0; i < 6; i++) await r.key("ArrowDown");
    const him = selected(r);
    await r.key("v");
    expect(r.row("V").label).toBe("Ratings");
    expect(rosterDrawn(r).head).toContain("Stats");
    expect(selected(r)).toBe(him);
    await r.key("Enter");
    await r.key("Escape");
    expect(selected(r)).toBe(him);
    expect(rosterDrawn(r).head).toContain("Stats");
    await r.key("1");
    expect(rosterDrawn(r).head).toContain("Stats");
    expect(rosterDrawn(r).rows[0]?.cells[0]).toBe("DL");
    await r.key("1");
    await r.key("1");
    await r.key("v");
    expect(squash(r.text())).toBe(before);
    await r.key("v");
    await r.key("Escape");
    await r.key("3");
    expect(rosterDrawn(r).head).not.toContain("Stats");
  });

  it("is not there while picking your guy", async () => {
    const r = await open(week4);
    r.hh.call("openRoster", ME, true);
    await r.settle();
    expect(r.rows().some((x) => x.key === "V")).toBe(false);
    const before = squash(r.text());
    await r.key("v");
    expect(squash(r.text())).toBe(before);
  });

  it("M and A in the stats view change the order and leave every line with its man", async () => {
    const r = await statsOf(await open(week4), ME);
    const lines = (): Map<string, string> => new Map(rosterDrawn(r).rows.map((x) => [x.id, x.cells.slice(3).join("|")]));
    const order = (): string[] => rosterDrawn(r).rows.filter((x) => x.cells[0] === "RB").map((x) => x.id);
    const [was, words] = [order(), lines()];
    expect(new Set(was.map((id) => words.get(id))).size).toBeGreaterThan(1);
    await r.to(was[1] as string);
    await r.key("m");
    expect(order().slice(0, 2)).toEqual([was[1], was[0]]);
    expect(lines()).toEqual(words);
    expect(selected(r)).toBe(`fr-${was[1] as string}`);
    await r.key("a");
    expect(order()).toEqual(was);
    expect(lines()).toEqual(words);
  });
});

describe("late replies", () => {
  it("before a reply: \"Working...\" and \"loading...\", no numbers, nothing left from the last tab", async () => {
    const r = await open(week4);
    r.press("4");
    answer(r, hold(r).filter((q) => q.req.op !== "leaders"));
    r.press("5");
    expect(squash(r.text())).toContain("Working...");
    expect(r.frame().querySelectorAll("table")).toHaveLength(0);
    r.press("Enter");
    expect(r.top.id).toBe("league");
    await r.hub();
    r.press("3");
    const waiting = hold(r);
    expect(waiting.map((q) => q.req.op).sort()).toEqual(["teamStats", "teamSummary"]);
    answer(r, waiting.filter((q) => q.req.op === "teamSummary"));
    r.press("v");
    expect(covers(r)).toBe("Working...");
    expect(rosterDrawn(r).head).toEqual(["Pos", "Depth", "Name"]);
    r.press("Enter");
    expect(cardLine(r)).toMatch(/^This season: loading\.\.\./);
    answer(r, waiting.filter((q) => q.req.op === "teamStats"));
    expect(cardLine(r)).toMatch(/^This season: \d+ start/);
    r.press("Escape");
    expect(rosterDrawn(r).head).toContain("Stats");
  });

  it("a leader's roster with either reply last: the cursor is on him, and so are his numbers", async () => {
    for (const last of ["teamSummary", "teamStats"] as const) {
      const r = await leadersOf(await open(week4), 3);
      await r.key("End");
      const row = listsDrawn(r).at(-1)?.rows.at(-1);
      r.press("Enter");
      const q = hold(r);
      answer(r, q.filter((x) => x.req.op !== last));
      r.text();
      answer(r, q.filter((x) => x.req.op === last));
      expect(rosterDrawn(r).rows.find((x) => x.sel)?.id, last).toBe(row?.id);
      expect(rosterDrawn(r).rows.find((x) => x.sel)?.cells[4]).toContain("interception");
    }
  });

  it("replies for a team already left never show on another team, whichever comes last", async () => {
    const s = week4;
    const lineOf = async (teamId: string): Promise<readonly unknown[]> => {
      const r = await statsOf(await open(s), teamId);
      return [covers(r), rosterDrawn(r).rows.map((x) => [x.id, x.cells])];
    };
    const want = await lineOf("T07");
    for (const lateLast of [true, false]) {
      const r = await open(s);
      r.hh.call("openRoster", "T05");
      const left = hold(r);
      r.press("Escape");
      r.hh.call("openRoster", "T07");
      const now = hold(r);
      for (const q of lateLast ? [now, left] : [left, now]) answer(r, q);
      r.press("v");
      expect(r.top["teamId"]).toBe("T07");
      expect([covers(r), rosterDrawn(r).rows.map((x) => [x.id, x.cells])]).toEqual(want);
    }
    // With only the team he left answered, T07 has nothing yet.
    const r = await open(s);
    r.hh.call("openRoster", "T05");
    const left = hold(r);
    r.press("Escape");
    r.hh.call("openRoster", "T07");
    const now = hold(r);
    answer(r, now.filter((q) => q.req.op === "teamSummary"));
    answer(r, left);
    r.press("v");
    expect(covers(r)).toBe("Working...");
  });

  it("a leader's replies after Esc change nothing on Leaders, and the next leader opens on his own", async () => {
    const r = await leadersOf(await open(week4));
    const rows = listsDrawn(r).flatMap((l) => l.rows);
    const team = (id: string): string | undefined => teamsOf(week4).find((t) => week4.rosters[t]?.includes(id));
    const other = rows.findIndex((x) => team(x.id) !== team(rows[0]?.id as string));
    r.press("Enter");
    const left = hold(r);
    r.press("Escape");
    const before = squash(r.text());
    answer(r, left);
    expect(squash(r.text())).toBe(before);
    expect(r.top.id).toBe("league");
    for (let i = 0; i < other; i++) await r.key("ArrowDown");
    r.press("Enter");
    const now = hold(r);
    answer(r, [...now, ...left]);
    await r.settle();
    expect(r.top["teamId"]).toBe(team(rows[other]?.id as string));
    expect(rosterDrawn(r).rows.find((x) => x.sel)?.id).toBe(rows[other]?.id);
  });

  it("League's leaders arriving on another tab or after leaving change nothing there, and are there on Leaders", async () => {
    const r = await open(week4);
    r.press("4");
    const all = hold(r);
    answer(r, all.filter((q) => q.req.op !== "leaders"));
    await r.key("ArrowDown");
    const before = squash(r.text());
    const at = selected(r);
    answer(r, all.filter((q) => q.req.op === "leaders"));
    expect(squash(r.text())).toBe(before);
    expect(selected(r)).toBe(at);
    await r.key("5");
    expect(listsDrawn(r)[0]?.rows).toHaveLength(5);
    await r.key("Escape");
    r.press("4");
    const again = hold(r);
    r.press("Escape");
    answer(r, again);
    expect(r.top.id).toBe("hub");
  });

  it("V pressed before Leaders' newer reply comes: the view and a man in it stay", async () => {
    const r = await leadersOf(await open(week4));
    r.hh.call("refreshSeason", { summaries: true });
    const q = hold(r);
    r.press("v");
    r.press("ArrowDown");
    r.press("ArrowDown");
    const was = place(r);
    answer(r, q);
    expect(place(r)).toEqual(was);
    expect(r.text()).toContain("View: Rushing");
  });
});

describe("SS17: reading only", () => {
  it("Leaders, Roster stats and cards leave the save byte-identical and add only leaders and teamStats", async () => {
    const r = await open(week4);
    const saved = JSON.stringify(r.state);
    const asked = new Set<string>();
    const handle = r.fs.handle.bind(r.fs);
    r.fs.handle = (req, id) => {
      asked.add(req.op);
      handle(req, id);
    };
    await leadersOf(r);
    for (let i = 0; i < 5; i++) await r.key("v");
    await r.key("Enter");
    await r.key("Enter");
    await r.key("Escape");
    await r.hub();
    await statsOf(r, ME);
    await r.key("Enter");
    expect(asked).toContain("leaders");
    expect(asked).toContain("teamStats");
    const today = ["seasonView", "standings", "bracket", "teams", "leagueSummaries", "teamSummary", "trainingView", "peekUserGame"];
    expect([...asked].filter((x) => !today.includes(x)).sort()).toEqual(["leaders", "teamStats"]);
    expect(JSON.stringify(r.state)).toBe(saved);
  });
});

describe("SS12: your guy's line says what it covers", () => {
  it("\"for your team, playoffs included\" on the hub and above the Roster table, from the start or since a week", async () => {
    const guy = man(week4, ME, "WR");
    const w = worker(prep, fresh);
    w.want({ op: "setProject", playerId: guy }, "training");
    w.want({ op: "simTo", week: 4 }, "sim");
    const p = (w.want({ op: "trainingView" }, "training") as unknown as { view: { project: { name: string } } }).view.project;
    const surname = p.name.split(" ").slice(1).join(" ");
    const r = await open(w.state);
    const line = new RegExp(`(^|[^,] ?)${surname} for your team, playoffs included: 3 games, \\d+ catch(es)?, -?\\d+ yds`);
    expect(squash(r.text())).toMatch(line);
    await statsOf(r, ME);
    expect(squash(r.text())).toMatch(line);
    expect(rosterDrawn(r).rows.find((x) => x.id === guy)?.cells[2]).toContain("Your guy");
  });
});

