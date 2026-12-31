// The season stats screens (docs/specs/m4-season-stats-screens.md, SS1 to SS17): Leaders on the League
// screen, Roster's stats view and the player card's line, over a real franchise worker and fixtures.

import { readFileSync } from "node:fs";
import { LEADER_STATS, type FranchiseState, type LeagueLeaders, type LeaderRow, type LeaderStat, type Position, type SeasonLine, type TeamSeasonStats } from "@clipboard-football/shared";
import { beforeAll, describe, expect, it } from "vitest";
import { leadersTable, rosterStatsTable } from "../src/ui/statsDom";
import { rosterSeason } from "../src/ui/playerCard";
import { coversText, emptyListText, LEADER_VIEWS, leaderValue, lineText, rosterCovers, rosterSay, statsState, tiedText } from "../src/ui/stats";
import { statText } from "../src/ui/training";
import { wantRow } from "./card-reader";
import { FakeEl, installFakeDom } from "./fake-dom";
import { drafted, ME, prepare, Rig, worker, type Prep } from "./m5-roster-spec-support";
import { cardSeason } from "./stats-screens-spec-support";

installFakeDom();
let prep: Prep;
let fresh: FranchiseState;
let week3: FranchiseState;
beforeAll(() => {
  prep = prepare();
  fresh = drafted(prep, 2026);
  const w = worker(prep, fresh);
  w.want({ op: "simTo", week: 4 }, "sim");
  week3 = structuredClone(w.state);
}, 600_000);

const all = (el: FakeEl, s: string): FakeEl[] => el.querySelectorAll(s) as unknown as FakeEl[];
const idOf = (e: FakeEl | undefined): string => e?.getAttribute("id") ?? "";
const cells = (tr: FakeEl): string[] => tr.elements.map((c) => c.textContent.trim());
const leadersOf = (s: FranchiseState): LeagueLeaders => worker(prep, s).want({ op: "leaders" }, "leaders");
const statsOf = (s: FranchiseState, teamId = ME): TeamSeasonStats => worker(prep, s).want({ op: "teamStats", teamId }, "teamStats");
async function onLeaders(s: FranchiseState): Promise<Rig> {
  const r = await new Rig(prep).load(s);
  await r.key("4");
  await r.key("5");
  return r;
}
const league = (r: Rig): { tab: number; views: number[]; sel: number } => r.top as unknown as { tab: number; views: number[]; sel: number };

// ---------------------------------------------------------------- fixtures

const row = (rank: number, n: number, value: number, line: Partial<SeasonLine>, name = `Man ${n}`): LeaderRow => ({ rank, playerId: `P${n}`, name, position: "LB", teamId: n === 2 ? ME : "T05", value, line: { starts: 3, ...line } });
const reply = (over: Partial<Record<LeaderStat, { rows: LeaderRow[]; moreTied: number }>> = {}): LeagueLeaders => ({ from: null, kept: true, lists: LEADER_STATS.map((stat) => ({ stat, ...(over[stat] ?? { rows: [], moreTied: 0 }) })) }) as LeagueLeaders;
const pick = { userTeam: ME, sel: 0, nick: (t: string) => (t === ME ? "Badgerhounds" : "Lynx"), onRow: () => undefined };

describe("Leaders", () => {
  it("SS3: V goes through all five views and back, all twelve lists in order", async () => {
    const r = await onLeaders(week3);
    const names: string[] = [];
    for (const v of LEADER_VIEWS) {
      expect(r.text()).toContain(`View: ${v.name}`);
      names.push(...all(r.frame(), ".list-name").map((e) => e.textContent));
      await r.key("v");
    }
    expect(names).toEqual(["Passing yards", "Touchdowns", "Passer rating", "Rushing yards", "Touchdowns", "Catches", "Receiving yards", "Touchdowns", "Tackles", "Sacks", "Interceptions", "Field goals made"]);
    expect(LEADER_VIEWS.flatMap((v) => v.lists.map((l) => l.stat))).toEqual([...LEADER_STATS]);
    expect(r.text()).toContain("View: Passing");
  });

  it("SS2: every ranked value and every number in a row is the reply's", async () => {
    const got = leadersOf(week3);
    const r = await onLeaders(week3);
    let n = 0;
    for (const v of LEADER_VIEWS) {
      const f = r.frame();
      for (const l of v.lists) {
        for (const row of got.lists.find((x) => x.stat === l.stat)?.rows ?? []) {
          const tr = all(f, "tr").find((t) => idOf(t) === `ld-${l.stat}-${row.playerId}`) as FakeEl;
          const text = cells(tr);
          expect(text[0]).toBe(String(row.rank));
          expect(text[4]).toBe(leaderValue(l.stat, row.value));
          const line = row.line;
          const c = (x: number | undefined): string => (x ?? 0).toLocaleString("en-US");
          const by: Record<string, string> = {
            Passing: `${line.passing?.completions}/${line.passing?.attempts}|${c(line.passing?.yards)}|${c(line.passing?.touchdowns)}|${c(line.passing?.interceptions)}|${c(line.passing?.sacked)}|${line.passing?.rating?.toFixed(1)}`,
            Rushing: `${c(line.rushing?.attempts)}|${c(line.rushing?.yards)}|${c(line.rushing?.touchdowns)}|${line.rushing?.long}`,
            Receiving: `${c(line.receiving?.targets)}|${c(line.receiving?.catches)}|${c(line.receiving?.yards)}|${c(line.receiving?.touchdowns)}|${line.receiving?.long}`,
            Defense: `${c(line.defense?.tackles)}|${c(line.defense?.sacks)}|${c(line.defense?.interceptions)}|${c(line.defense?.forcedFumbles)}|${c(line.defense?.recoveries)}`,
            Kicking: `${c(line.kicking?.fieldGoalsMade)}|${c(line.kicking?.fieldGoalAttempts)}|${line.kicking?.long}|${line.kicking?.extraPointsMade}/${line.kicking?.extraPointAttempts}`,
          };
          const want = (by[v.name] as string).split("|").filter((_, i) => v.columns[i]?.head !== l.ranked);
          expect(text.slice(5)).toEqual(want);
          n++;
        }
      }
      await r.key("v");
    }
    expect(n).toBeGreaterThan(50);
  });

  it("SS2: no code in ui reads the save's totals or works out a rating", () => {
    for (const f of ["stats.ts", "statsDom.ts"]) {
      const code = readFileSync(new URL(`../src/ui/${f}`, import.meta.url), "utf8");
      expect(code).not.toMatch(/totals|\.reduce\(|\.sort\(|passerRating\(/);
    }
    expect(readFileSync(new URL("../src/ui/app.ts", import.meta.url), "utf8")).not.toMatch(/season\.totals|stats\.totals/);
  });

  it("SS4: ranks 1, 1, 3, and '3 more tied at 7', which the cursor never stops on", () => {
    const rows = [row(1, 1, 9, {}), row(1, 2, 9, {}), row(3, 3, 8, {}), row(4, 4, 7, {}), row(4, 5, 7, {})];
    const t = leadersTable(reply({ sacks: { rows, moreTied: 3 } }), 3, "Defense", pick) as unknown as FakeEl;
    const sacks = all(t, "tbody")[1] as FakeEl;
    expect(all(sacks, "tr").filter((x) => idOf(x) !== "").map((x) => cells(x)[0])).toEqual(["1", "1", "3", "4", "4"]);
    const last = all(sacks, "tr").at(-1) as FakeEl;
    expect(last.textContent).toBe("3 more tied at 7");
    expect(idOf(last)).toBe("");
    expect(last.classList.contains("group")).toBe(true);
    expect(tiedText({ stat: "passerRating", rows: [row(1, 1, 101.25, {})], moreTied: 1 } as never)).toMatch(/^1 more tied at 101\.\d$/);
  });

  it("SS7: an empty list says so under its heading", () => {
    const t = leadersTable(reply({ passingYards: { rows: [row(1, 1, 300, { passing: { completions: 1, attempts: 2, yards: 300, touchdowns: 0, interceptions: 0, sacked: 0, sackYards: 0, rating: 90 } as never })], moreTied: 0 } }), 0, "Passing", pick) as unknown as FakeEl;
    const bodies = all(t, "tbody");
    expect(bodies[1]?.textContent).toContain("Nobody has one yet.");
    expect(bodies[2]?.textContent).toContain("Nobody qualifies yet.");
    expect(emptyListText("sacks")).toBe("Nobody has one yet.");
  });

  it("SS5: Enter on every row opens his team, unit and stats with the cursor on him; Esc returns to it", async () => {
    const r = await onLeaders(week3);
    const got = leadersOf(week3);
    for (const [v, view] of LEADER_VIEWS.entries()) {
      const rows = view.lists.flatMap((l) => got.lists.find((x) => x.stat === l.stat)?.rows ?? []);
      for (const [i, who] of rows.entries()) {
        league(r).sel = i;
        await r.key("Enter");
        expect(r.top.id).toBe("fRoster");
        expect(r.top).toMatchObject({ teamId: who.teamId, stats: true });
        const lines = r.hh.call<{ p: { id: string } }[]>("rosterLines", r.top);
        expect(lines[r.top["sel"] as number]?.p.id).toBe(who.playerId);
        expect(idOf(all(r.frame(), "tr").find((x) => x.classList.contains("sel")))).toBe(`fr-${who.playerId}`);
        await r.key("Escape");
        expect(r.top.id).toBe("league");
        expect([league(r).tab, league(r).views[4], league(r).sel]).toEqual([4, v, i]);
      }
      await r.key("v");
    }
  }, 300_000);

  it("SS8: tabs by 1 to 5 and by Left and Right, wrapping; the other four keep their views", async () => {
    const r = await new Rig(prep).load(week3);
    await r.key("4");
    const seen: number[] = [];
    // The bracket keeps Left and Right for its games, as before.
    for (const k of ["ArrowRight", "ArrowRight", "4", "ArrowRight", "ArrowRight"]) {
      await r.key(k);
      seen.push(league(r).tab);
    }
    expect(seen).toEqual([1, 2, 3, 4, 0]);
    await r.key("ArrowLeft");
    expect(league(r).tab).toBe(4);
    for (const [k, words] of [["1", "Division"], ["2", "My team"], ["4", ""]] as const) {
      await r.key(k);
      expect(league(r).tab).toBe(Number(k) - 1);
      expect(r.text()).toContain(words);
      expect(r.row("V").on).toBe(true);
    }
  });

  it("SS1: Leaders 4 choices, own Roster 6, another team's 4, the card 5", async () => {
    const r = await onLeaders(week3);
    expect(r.rows()).toHaveLength(4);
    expect(r.rows().map((x) => x.key)).toEqual(["1", "V", "Enter", "Esc"]);
    const got = leadersOf(week3);
    const i = (got.lists[0]?.rows ?? []).findIndex((x) => x.teamId !== ME);
    league(r).sel = i;
    await r.key("Enter");
    expect(r.rows()).toHaveLength(4);
    await r.hub();
    await r.key("3");
    expect(r.rows()).toHaveLength(6);
    await r.key("Enter");
    expect(r.rows()).toHaveLength(5);
  });
});

describe("Roster's stats view and the card", () => {
  it("SS9, SS2: V keeps the player and Ratings comes back as it was; every line is his", async () => {
    const r = await new Rig(prep).load(week3);
    await r.key("3");
    for (const k of ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown"]) await r.key(k);
    const table = (): string => (all(r.frame(), ".franchise-roster")[0] as FakeEl).textContent;
    const before = table();
    expect(before).toContain("OVR");
    const at = idOf(all(r.frame(), "tr").find((x) => x.classList.contains("sel")));
    expect(at).toMatch(/^fr-/);
    await r.key("v");
    expect(idOf(all(r.frame(), "tr").find((x) => x.classList.contains("sel")))).toBe(at);
    expect(r.spoken.at(-1)).toBe("Season stats, regular season.");
    expect(r.text()).toContain("Season stats. Regular season.");
    expect(all(r.frame(), "th").map((x) => x.textContent)).toEqual(["Pos", "Depth", "Name", "Starts", "Stats"]);
    const got = statsOf(week3);
    const lines = r.hh.call<{ p: { id: string; position: Position } }[]>("rosterLines", r.top);
    for (const l of lines) {
      const tr = all(r.frame(), "tr").find((t) => idOf(t) === `fr-${l.p.id}`) as FakeEl;
      expect(cells(tr).slice(3)).toEqual([String(got.players[l.p.id]?.starts ?? 0), lineText(got.players[l.p.id], l.p.position) ?? "-"]);
    }
    await r.key("v");
    expect(r.spoken.at(-1)).toBe("Ratings.");
    expect(table()).toBe(before);
  });

  it("SS10: M and A work the same in both views, and each line stays with its man", async () => {
    const said: string[][] = [];
    for (const stats of [false, true]) {
      const r = await new Rig(prep).load(week3);
      await r.key("3");
      if (stats) await r.key("v");
      const out: string[] = [];
      for (const k of ["m", "ArrowDown", "m", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "m", "a", "a"]) {
        await r.key(k);
        out.push(`${r.row("M").reason ?? ""}|${r.row("A").reason ?? ""}|${r.status}|${idOf(all(r.frame(), "tr").find((x) => x.classList.contains("sel")))}`);
        if (stats) {
          const got = statsOf(week3);
          for (const l of r.hh.call<{ p: { id: string; position: Position } }[]>("rosterLines", r.top)) expect(cells(all(r.frame(), "tr").find((t) => idOf(t) === `fr-${l.p.id}`) as FakeEl)[4]).toBe(lineText(got.players[l.p.id], l.p.position) ?? "-");
        }
      }
      said.push(out);
    }
    expect(said[1]).toEqual(said[0]);
  });

  it("SS2: the card's line is his, and the card moves on with it", async () => {
    const r = await new Rig(prep).load(week3);
    await r.key("3");
    await r.key("Enter");
    const got = statsOf(week3);
    const qb = r.state.players.find((p) => p.id === (r.stack.at(-1)?.["playerId"] ?? "")) ?? null;
    const season = cardSeason(r);
    expect(season.row).toMatch(/^CMP \d+, ATT \d+, YDS [\d,]+/);
    expect(season.note).toBe("Regular season. 3 starts.");
    expect(Object.values(season).join(" ")).not.toMatch(/rating/i);
    if (qb !== null) expect(season.row).toBe(wantRow(qb.position, got.players[qb.id] as SeasonLine));
    await r.key("ArrowRight");
    expect(cardSeason(r)).not.toEqual(season);
  });

  it("SS11: a player's line at every position with none, one and many", () => {
    const L = (x: object): SeasonLine => ({ starts: 1, ...x }) as SeasonLine;
    const pass = (completions: number, attempts: number, yards: number, touchdowns: number, interceptions: number): object => ({ passing: { completions, attempts, yards, touchdowns, interceptions, sacked: 0, rating: 80 } });
    const run = (attempts: number, yards: number, touchdowns: number): object => ({ rushing: { attempts, yards, touchdowns } });
    const rec = (catches: number, yards: number, touchdowns: number): object => ({ receiving: { targets: catches, catches, yards, touchdowns } });
    const def = (tackles: number, sacks: number, interceptions: number, forcedFumbles: number, recoveries: number): object => ({ defense: { tackles, sacks, interceptions, forcedFumbles, recoveries } });
    expect(lineText(L({ ...pass(210, 320, 2410, 16, 7), ...run(24, 96, 1) }), "QB")).toBe("210 of 320, 2,410 yds, 16 TD, 7 INT. 24 carries, 96 yds, 1 TD");
    expect(lineText(L(pass(0, 1, 0, 0, 0)), "QB")).toBe("0 of 1, 0 yds");
    expect(lineText(L({ ...rec(1, 9, 0), ...run(1, 3, 0) }), "RB")).toBe("1 carry, 3 yds. 1 catch, 9 yds");
    for (const p of ["WR", "TE"] as const) expect(lineText(L({ ...run(2, 5, 0), ...rec(30, 412, 3) }), p)).toBe("30 catches, 412 yds, 3 TD. 2 carries, 5 yds");
    expect(lineText(L(def(1, 0, 0, 0, 1)), "OL")).toBe("1 tackle, 1 recovery");
    for (const p of ["DL", "LB", "CB", "S"] as const) {
      expect(lineText(L(def(41, 1, 1, 1, 1)), p)).toBe("41 tackles, 1 sack, 1 interception, 1 forced fumble, 1 recovery");
      expect(lineText(L(def(0, 12, 2, 3, 2)), p)).toBe("0 tackles, 12 sacks, 2 interceptions, 3 forced fumbles, 2 recoveries");
    }
    expect(lineText(L({ kicking: { fieldGoalsMade: 1, fieldGoalAttempts: 2, extraPointsMade: 0, extraPointAttempts: 0 } }), "K")).toBe("field goals 1 of 2, extra points 0 of 0");
    expect(lineText(L({ punting: { punts: 1, average: 44 } }), "P")).toBe("1 punt, 44.0 average");
    // One yard either way is "yd", and Your guy's line says it the same.
    for (const [n, short, said] of [[1, "1 yd", "1 yard"], [-1, "-1 yd", "-1 yard"], [0, "0 yds", "0 yards"], [-2, "-2 yds", "-2 yards"], [1001, "1,001 yds", "1,001 yards"]] as const) {
      const all3 = L({ ...pass(1, 1, n, 0, 0), ...run(1, n, 0), ...rec(1, n, 0) });
      expect(lineText(all3, "QB")).toBe(`1 of 1, ${short}. 1 carry, ${short}. 1 catch, ${short}`);
      expect(lineText(all3, "QB", true)).toBe(`1 of 1, ${said}. 1 carry, ${said}. 1 catch, ${said}`);
      expect(["QB", "RB", "WR", "TE"].map((p) => statText(all3 as never, p as Position))).toEqual([`1 of 1, ${short}`, `1 carry, ${short}`, `1 catch, ${short}`, `1 catch, ${short}`]);
    }
    for (const p of ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "CB", "S", "K", "P"] as const) {
      expect(lineText(L({}), p)).toBeNull();
      expect(lineText(undefined, p)).toBeNull();
    }
  });
});

describe("places kept", () => {
  it("SS5: Leaders opens again at the scroll it was left at", async () => {
    const r = await onLeaders(week3);
    const menu = (r.hh.app as unknown as { root: { menu: { scrollTop: number } } }).root.menu;
    menu.scrollTop = 229;
    await r.key("Enter");
    menu.scrollTop = 0;
    await r.key("Escape");
    expect(menu.scrollTop).toBe(229);
  });

  it("SS5: his season stats make the rows taller, so he is scrolled to again, unless the player has moved on", async () => {
    const r = await onLeaders(week3);
    const app = r.hh.app as unknown as { root: { menu: { scrollTop: number } }; revealPending: boolean };
    const who = leadersOf(week3).lists.find((l) => l.stat === "passingYards")?.rows[0] as LeaderRow;
    const from = r.replies.length;
    await r.key("Enter");
    // Both are asked at once, the team first.
    expect(r.replies.slice(from).map((x) => x.op)).toEqual(["teamSummary", "teamStats"]);
    const [summary, stats] = r.replies.slice(from) as unknown as [{ summary: unknown; roster: unknown }, TeamSeasonStats];
    const top = r.top as unknown as { sel: number; want?: string; season?: unknown; found?: { id: string; scroll: number | null } };
    /** The roster as Leaders opens it: the team in and drawn at `scroll`, the stats still to come. */
    const drawn = (scroll: number): void => {
      delete top.season;
      top.want = who.playerId;
      r.hh.call("showRoster", top, summary.summary, summary.roster);
      expect(top.found).toEqual({ id: who.playerId, scroll: null });
      (top.found as { scroll: number | null }).scroll = scroll;
      app.root.menu.scrollTop = scroll;
      app.revealPending = false;
    };
    const arrives = (): boolean => {
      app.revealPending = false;
      r.hh.call("showRosterStats", top, stats);
      expect(top.season).toBe(stats);
      return app.revealPending;
    };
    drawn(120);
    expect(arrives()).toBe(true);
    // Once only: a later reply leaves the screen where it is.
    expect(arrives()).toBe(false);
    drawn(120);
    app.root.menu.scrollTop = 300;
    expect(arrives()).toBe(false);
    drawn(120);
    top.sel += 1;
    expect(arrives()).toBe(false);
    drawn(120);
    r.stack.push({ id: "help" });
    expect(arrives()).toBe(false);
    r.stack.pop();
    // The stats first, the team after: the rows are already at their height, so nothing waits.
    top.want = who.playerId;
    r.hh.call("showRoster", top, summary.summary, summary.roster);
    expect(top.found).toBeUndefined();
  });

  it("SS15b: V keeps the room of its longer words, whichever it shows", async () => {
    const r = await new Rig(prep).load(week3);
    await r.key("3");
    for (const words of ["Season stats", "Ratings"]) {
      const v = all(r.frame(), ".legend-key").find((b) => b.getAttribute("data-key") === "V") as FakeEl;
      expect(v.textContent).toContain(words);
      expect(all(v, ".chip-label")[0]?.getAttribute("data-widest")).toBe("Season stats");
      await r.key("v");
    }
  });
});

describe("states", () => {
  it("SS13: each state's exact words", () => {
    const none = { from: null, kept: true };
    expect(statsState(null, true, "regularSeason")).toEqual({ shown: false, loading: true, words: "Working..." });
    expect(statsState(none, true, "regularSeason")).toMatchObject({ shown: false, words: "No games played yet." });
    expect(statsState({ from: 6, kept: true }, true, "regularSeason")).toMatchObject({ words: "Stats start with week 6. Nothing counted yet." });
    for (const from of [null, 19]) expect(statsState({ from, kept: false }, true, "playoffs")).toMatchObject({ shown: false, words: "This season started before stats were kept." });
    const on = (from: number | null, phase: "regularSeason" | "playoffs" | "complete") => {
      const s = statsState({ from, kept: true }, false, phase);
      if (!s.shown) throw new Error("shown");
      return [coversText(s), rosterCovers(s), rosterSay(s)];
    };
    expect(on(null, "regularSeason")).toEqual(["Regular season", "Season stats. Regular season.", "Season stats, regular season."]);
    expect(on(6, "regularSeason")).toEqual(["Since week 6", "Season stats. Since week 6.", "Season stats, since week 6."]);
    for (const p of ["playoffs", "complete"] as const) expect(on(null, p).slice(0, 2)).toEqual(["Regular season. Playoff games aren't counted.", "Season stats. Regular season. Playoff games aren't counted."]);
    // The card says each state in Roster's words: in the row while loading, else under where it would be.
    const card = (s: ReturnType<typeof statsState>): unknown => rosterSeason(s, undefined);
    expect(card(statsState(null, true, undefined))).toEqual({ line: "working", kept: true, caption: "" });
    expect(card(statsState(none, true, undefined))).toEqual({ line: "none", kept: false, caption: "No games played yet." });
    expect(card(statsState({ from: 6, kept: true }, true, "regularSeason"))).toEqual({ line: "none", kept: false, caption: "Stats start with week 6. Nothing counted yet." });
    expect(card(statsState({ from: 6, kept: true }, false, "regularSeason"))).toEqual({ line: "none", from: 6, kept: true, caption: "Since week 6." });
    expect(card(statsState({ from: 19, kept: false }, true, "playoffs"))).toEqual({ line: "none", kept: false, caption: "This season started before stats were kept." });
  });

  it("SS14: before a counted game, no rows, no Starts or Stats, and Roster still works", async () => {
    const r = await onLeaders(fresh);
    expect(r.text()).toContain("No games played yet.");
    expect(all(r.frame(), ".leaders-table")).toHaveLength(0);
    expect(r.row("Enter")).toMatchObject({ on: false, reason: "no leaders yet" });
    expect(r.rows().some((x) => x.key === "V")).toBe(false);
    await r.key("Enter");
    expect(r.top.id).toBe("league");
    expect(r.status).toBe("Roster: no leaders yet.");
    await r.hub();
    await r.key("3");
    await r.key("v");
    expect(all(r.frame(), "th").map((x) => x.textContent)).toEqual(["Pos", "Depth", "Name"]);
    await r.key("ArrowDown");
    expect(r.row("M").on).toBe(true);
    await r.key("m");
    await r.key("Enter");
    expect(cardSeason(r)).toEqual({ row: "", note: "No games played yet." });
  });

  it("SS16: rows are said in full", () => {
    const t = rosterStatsTable([{ p: { id: "P1", name: "Marcus Kettleborough", position: "QB" }, depth: "1st" }] as never, { players: { P1: { starts: 1, passing: { completions: 1, attempts: 2, yards: 1, touchdowns: 1, interceptions: 1, sacked: 0, rating: 1 } as never } }, sel: 0, label: "Offense", onRow: () => undefined }) as unknown as FakeEl;
    expect(all(t, "tr").at(-1)?.getAttribute("aria-label")).toBe("M. Kettleborough, quarterback, 1st, 1 start, 1 of 2, 1 yard, 1 touchdown, 1 interception.");
    const l = leadersTable(reply({ tackles: { rows: [row(1, 2, 12, { defense: { tackles: 12, sacks: 1, interceptions: 0, forcedFumbles: 0, recoveries: 1 } as never }, "Marcus Kettleborough")], moreTied: 0 } }), 3, "Defense", pick) as unknown as FakeEl;
    expect(all(l, "tr").find((x) => idOf(x) === "ld-tackles-P2")?.getAttribute("aria-label")).toBe("1st in tackles. M. Kettleborough, linebacker, Badgerhounds, your team. 12. 1 sack, 0 interceptions, 0 forced fumbles, 1 recovery.");
  });

  it("SS17: opening the stats leaves the save as it was and asks only for leaders and teamStats", async () => {
    const r = await new Rig(prep).load(week3);
    const before = JSON.stringify(r.state);
    const n = r.replies.length;
    for (const k of ["4", "5", "v", "v", "Enter", "Enter", "Escape", "Escape", "Escape", "3", "v", "Enter", "ArrowRight", "Escape"]) await r.key(k);
    expect(JSON.stringify(r.state)).toBe(before);
    const ops = new Set(r.replies.slice(n).map((x) => x.op));
    expect(ops.has("leaders") && ops.has("teamStats")).toBe(true);
    // The rest are what the League and Roster screens asked for before.
    for (const op of ops) expect(["leaders", "teamStats", "teamSummary", "seasonView", "season", "bracket", "leagueSummaries", "training", "standings", "teams"]).toContain(op);
  });
});
