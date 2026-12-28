// Season stats in saves that don't have the whole season (docs/specs/m4-season-stats-screens.md, States,
// SS13 and SS14; docs/specs/m4-season-stats.md, "An existing franchise"): from before stats were kept, at
// each stage of a season, and a new one with no games. A part of a season must never read as the whole.

import type { FranchiseState } from "@clipboard-football/shared";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { installFakeDom } from "./fake-dom";
import { ME, Rig, drafted, prepare, worker } from "./m5-roster-spec-support";
import { VIEWS, cardSeason, seasonLabel, covers, leadersOf, listsDrawn, oldBuild, rosterDrawn, statsOf } from "./stats-screens-spec-support";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

const prep = prepare();
let fresh: FranchiseState;
/** Three weeks final, week 4 open. */
let week4: FranchiseState;
/** Two games of week 4 final too. */
let mid4: FranchiseState;
/** The first week some other team rests in is open. */
let restWeek: FranchiseState;
let restTeam: string;
/** One game of week 18 final. */
let lastWeek: FranchiseState;
let playoffs: FranchiseState;
let complete: FranchiseState;
/** Your guy, a receiver. */
let guy: string;

const resting = (s: FranchiseState, week: number): string[] => s.teams.map((t) => t.id).filter((id) => !s.season.schedule.some((g) => g.week === week && (g.home === id || g.away === id)));

beforeAll(() => {
  installFakeDom();
  // Seed 67: the user's team makes the playoffs, and his guy plays in them.
  const w = worker(prep, drafted(prep, 67));
  guy = (w.state.rosters[ME] ?? []).find((id) => w.state.players.find((p) => p.id === id)?.position === "WR") as string;
  w.want({ op: "setProject", playerId: guy }, "training");
  fresh = structuredClone(w.state);
  const keep = (week: number): FranchiseState => {
    w.want({ op: "simTo", week }, "sim");
    return structuredClone(w.state);
  };
  week4 = keep(4);
  for (const g of week4.season.schedule.filter((x) => x.week === 4).slice(0, 2)) w.want({ op: "simGame", gameId: g.id }, "sim");
  mid4 = structuredClone(w.state);
  const first = Array.from({ length: 18 }, (_, i) => i + 1).find((k) => k > 3 && resting(fresh, k).some((t) => t !== ME)) as number;
  restWeek = keep(first);
  restTeam = resting(fresh, first).find((t) => t !== ME) as string;
  keep(18);
  w.want({ op: "simGame", gameId: w.state.season.schedule.find((g) => g.week === 18)?.id as string }, "sim");
  lastWeek = structuredClone(w.state);
  playoffs = keep(19);
  complete = keep(23);
});

const open = (s: FranchiseState): Promise<Rig> => new Rig(prep).load(s);

describe("saves: what the numbers cover is said, and a part is never shown as the whole", () => {
  const NONE = "This season started before stats were kept.";
  /** Leaders, my Roster with a card, and another team's, in a state with nothing to show. */
  async function nothing(s: FranchiseState, words: string, card: string, teams = [ME, "T09"]): Promise<void> {
    const r = await leadersOf(await open(s));
    expect(r.text()).toContain(words);
    expect(r.frame().querySelectorAll("table")).toHaveLength(0);
    expect(r.frame().querySelectorAll('button[data-key="V"]')).toHaveLength(0);
    expect(r.rows().find((x) => x.key === "Enter")).toMatchObject({ on: false, reason: "no leaders yet" });
    await r.key("v");
    await r.key("Enter");
    expect(r.top).toMatchObject({ id: "league" });
    expect(r.text()).toContain(words);
    for (const teamId of teams) {
      await statsOf(r, teamId);
      expect(covers(r)).toBe(words);
      const d = rosterDrawn(r);
      expect(d.head).toEqual(["Pos", "Depth", "Name"]);
      expect(d.rows.length).toBeGreaterThan(10);
      expect(d.rows.every((x) => x.cells.length === 3)).toBe(true);
      await r.key("ArrowDown");
      expect(rosterDrawn(r).rows[1]?.sel).toBe(true);
      await r.key("Enter");
      expect(r.top.id).toBe("fCard");
      expect(cardSeason(r)).toEqual({ row: "", note: card });
    }
  }
  /** Leaders in every view, both rosters and a card, all say from when they count. */
  async function since(s: FranchiseState, label: string): Promise<Rig> {
    const r = await leadersOf(await open(s));
    for (const v of VIEWS) {
      expect(r.text()).toContain(`View: ${v.view}`);
      expect(r.text()).toContain(label);
      if (label !== "Regular season") expect(r.text()).not.toMatch(/Regular season/i);
      expect(listsDrawn(r).some((l) => l.rows.length > 0)).toBe(true);
      await r.key("v");
    }
    for (const teamId of [ME, "T09"]) {
      await statsOf(r, teamId);
      expect(covers(r)).toBe(`Season stats. ${label}.`);
      await r.key("Enter");
      expect(cardSeason(r).note).toMatch(new RegExp(`^${label}\\. \\d+ starts?\\.$`));
      // The row never claims the whole season when it counts from a later week.
      expect(seasonLabel(r)).toBe(label === "Regular season" ? "This season" : label);
      await r.key("Escape");
      await r.key("Escape");
    }
    return r;
  }

  it("a new franchise with no games: \"No games played yet.\"", async () => {
    await nothing(fresh, "No games played yet.", "No games played yet.");
  });

  it("a franchise that counted from the start: \"Regular season\"", async () => {
    await since(week4, "Regular season");
  });

  it("one from before stats, at the start of week 4: from week 4 on, before and after its games", async () => {
    const old = oldBuild(week4);
    await nothing(old, "Stats start with week 4. Nothing counted yet.", "Stats start with week 4. Nothing counted yet.");
    const w = worker(prep, old);
    w.want({ op: "simWeek", includeUser: true }, "sim");
    const r = await since(w.state, "Since week 4");
    // One game each: nobody has two starts, or more than one game's attempts.
    await statsOf(r, ME);
    expect(rosterDrawn(r).rows.every((x) => ["0", "1"].includes(x.cells[3] as string))).toBe(true);
  });

  it("one from before stats, partway through week 4: the rest of week 4 is not counted, week 5 is", async () => {
    const w = worker(prep, oldBuild(mid4));
    const words = "Stats start with week 5. Nothing counted yet.";
    await nothing(w.state, words, words);
    w.want({ op: "simWeek", includeUser: true }, "sim");
    await nothing(w.state, words, words);
    w.want({ op: "simWeek", includeUser: true }, "sim");
    await since(w.state, "Since week 5");
  });

  it("a team that rests in the first week counted has nothing yet, while Leaders is full", async () => {
    const w = worker(prep, oldBuild(restWeek));
    const week = restWeek.season.schedule.find((g) => !restWeek.season.results.some((x) => x.gameId === g.id))?.week as number;
    w.want({ op: "simWeek", includeUser: true }, "sim");
    const r = await leadersOf(await open(w.state));
    expect(listsDrawn(r)[0]?.rows).toHaveLength(5);
    await statsOf(r, restTeam);
    // The States table, in its order: `from` is set.
    expect(covers(r)).toBe(`Stats start with week ${week}. Nothing counted yet.`);
    expect(rosterDrawn(r).head).toEqual(["Pos", "Depth", "Name"]);
  });

  it("one from before stats in its last week, its playoffs or complete: no stats this season, never \"Since week 19\"", async () => {
    for (const s of [lastWeek, playoffs, complete]) await nothing(oldBuild(s), NONE, NONE);
    // The last week finishes: `from` is 19 now, with `kept` false.
    const w = worker(prep, oldBuild(lastWeek));
    w.want({ op: "simWeek", includeUser: true }, "sim");
    expect(w.want({ op: "leaders" }, "leaders")).toMatchObject({ kept: false });
    await nothing(w.state, NONE, NONE);
  });

  it("one that counts from week 4, in the playoffs: both facts are said", async () => {
    const w = worker(prep, oldBuild(week4));
    w.want({ op: "simTo", week: 19 }, "sim");
    const r = await leadersOf(await open(w.state));
    expect(r.text()).toContain("Since week 4. Playoff games aren't counted.");
    await statsOf(r, ME);
    expect(covers(r)).toBe("Season stats. Since week 4. Playoff games aren't counted.");
  });
});

describe("SS12: your guy's total and his Roster row, once he has played in the playoffs", () => {
  it("differ, and each says what it covers, on the hub and on Roster", async () => {
    const mine = complete.season.playoffs.results.filter((g) => g.home === ME || g.away === ME).length;
    expect(mine).toBeGreaterThan(0);
    const r = await open(complete);
    const project = (r.fs.current as FranchiseState).players.find((p) => p.id === guy) as { name: string };
    const line = new RegExp(`${project.name.split(" ").slice(1).join(" ")} for your team, playoffs included: (\\d+) games, ([\\d,]+) catch(?:es)?, (-?[\\d,]+) yds`);
    const hub = line.exec(r.text());
    expect(hub, r.text().slice(0, 600)).not.toBeNull();
    await statsOf(r, ME);
    expect(line.exec(r.text())?.slice(1)).toEqual(hub?.slice(1));
    expect(covers(r)).toBe("Season stats. Regular season. Playoff games aren't counted.");
    const row = rosterDrawn(r).rows.find((x) => x.id === guy);
    const caught = Number(/^(\d+) catch/.exec(row?.cells[4] ?? "")?.[1]);
    expect(caught).toBeGreaterThan(0);
    expect(Number(hub?.[2])).toBeGreaterThan(caught);
  });
});
