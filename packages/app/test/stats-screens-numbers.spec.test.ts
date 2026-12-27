// Every number on Leaders, Roster's stats view and the player card against totals added up here from
// the season's box scores (docs/specs/m4-season-stats-screens.md SS2, SS11, SS12, "Other cases";
// docs/specs/m4-season-stats.md, Definitions): after one week, partway through a week, after trades and
// injuries, at the end of the regular season and after the playoffs, and from a save that began counting late.

import type { FranchiseData, FranchiseState, PlayerView, Position, TradeOffer } from "@clipboard-football/shared";
import type { GameKit, GameRecord, GameSetup } from "@clipboard-football/sim";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { installFakeDom } from "./fake-dom";
import { ME, Rig, drafted, prepare, worker, type Worker } from "./m5-roster-spec-support";
import { addUp, boardsByHand, cardLine, covers, leadersOf, listsDrawn, nickOf, oldBuild, rosterDrawn, statsOf, VIEWS, wordsByHand, type Box, type Tally } from "./stats-screens-spec-support";

const seen = vi.hoisted(() => ({ games: [] as unknown[] }));
vi.mock("../../sim/src/franchise/loop", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../sim/src/franchise/loop")>();
  return {
    ...actual,
    playFranchiseGame: (state: FranchiseState, d: FranchiseData, setup: GameSetup, kit: GameKit): GameRecord => {
      const record = actual.playFranchiseGame(state, d, setup, kit);
      const teamOf = (side: "home" | "away"): string | undefined => Object.keys(state.rosters).find((t) => state.rosters[t]?.includes(setup[side].pool.players[0]?.id as string));
      seen.games.push({ home: teamOf("home"), away: teamOf("away"), record });
      return record;
    },
  };
});
vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

const prep = prepare();
interface Stage {
  readonly save: FranchiseState;
  readonly games: readonly Box[];
}
const boxes = (): Box[] => [...(seen.games as Box[])];
let w: Worker;
let fresh: FranchiseState;
let week1: Stage;
let beforeTrade: Stage;
let traded: Stage;
let midWeek: Stage;
let later: Stage;
let regular: Stage;
let done: Stage;
/** Men who changed teams: [player, the team he left, the team he is on]. */
const moved: (readonly [string, string, string])[] = [];
/** From week 5 on: a save an old build left at the start of week 5. */
let late: Stage;

const stage = (from = 0): Stage => ({ save: structuredClone(w.state), games: boxes().slice(from) });

/** Swaps one of the user's men for a man at that spot a partner will let go, both with stats already: a man who leads a list if one can be had. */
function swap(position: Position): void {
  const at = (teamId: string): readonly PlayerView[] => w.want({ op: "teamSummary", teamId }, "teamSummary").summary.positions[position].players.filter((p) => (w.state.lines?.[p.id]?.totals.length ?? 0) > 0);
  const mine = at(ME);
  const now = stage();
  const leading = new Set(boardsByHand(now.save, addUp(counted(now)), played(now), nickOf(now.save)).flat().flatMap((l) => l.rows.map((r) => r.id)));
  const offers = w.state.teams.filter((x) => x.id !== ME).flatMap((t) => at(t.id).flatMap((theirs) => mine.map((my) => ({ partner: t.id, give: [my.id], get: [theirs.id] }) satisfies TradeOffer)));
  const leads = (o: TradeOffer): boolean => [...o.give, ...o.get].some((id) => leading.has(id));
  for (const offer of [...offers.filter(leads), ...offers.filter((o) => !leads(o))]) {
    if (w.want({ op: "evaluateTrade", offer }, "trade").preview.answer.code !== "accepted") continue;
    w.want({ op: "proposeTrade", offer }, "tradeProposed");
    moved.push([offer.give[0] as string, ME, offer.partner], [offer.get[0] as string, offer.partner, ME]);
    return;
  }
  throw new Error(`no partner swaps a ${position}`);
}

beforeAll(() => {
  installFakeDom();
  fresh = drafted(prep, 2026);
  w = worker(prep, fresh);
  w.want({ op: "simTo", week: 2 }, "sim");
  week1 = stage();
  w.want({ op: "simTo", week: 5 }, "sim");
  beforeTrade = stage();
  for (const p of ["QB", "RB", "WR", "LB"] as const) swap(p);
  traded = stage();
  // Three of week 5's games.
  for (const g of w.state.season.schedule.filter((x) => x.week === 5 && x.home !== ME && x.away !== ME).slice(0, 3)) w.want({ op: "simGame", gameId: g.id }, "sim");
  midWeek = stage();
  w.want({ op: "simTo", week: 10 }, "sim");
  later = stage();
  w.want({ op: "simTo", week: 19 }, "sim");
  regular = stage();
  w.want({ op: "simTo", week: 23 }, "sim");
  done = stage();

  const from = seen.games.length;
  w = worker(prep, oldBuild(beforeTrade.save));
  w.want({ op: "simTo", week: 7 }, "sim");
  late = stage(from);
});

/** Regular-season games only: every one of them came before the playoffs. */
const counted = (s: Stage): readonly Box[] => s.games.slice(0, 272);
const played = (s: Stage) => (teamId: string): number => counted(s).filter((g) => g.home === teamId || g.away === teamId).length;
const stages = (): readonly (readonly [string, Stage])[] => [["week 1", week1], ["traded", traded], ["mid-week", midWeek], ["week 10", later], ["18 weeks", regular], ["complete", done], ["counting from week 5", late]];
const open = (s: FranchiseState): Promise<Rig> => new Rig(prep).load(s);

describe("the season under test", () => {
  it("has the games, trades, injuries and ties the tests need", () => {
    expect(week1.games).toHaveLength(16);
    expect(regular.save.teams.map((t) => played(regular)(t.id))).toEqual(regular.save.teams.map(() => 17));
    expect(regular.games).toHaveLength(272);
    expect(done.save.phase).toBe("complete");
    expect(done.games.length).toBeGreaterThan(272);
    expect(midWeek.games.length - traded.games.length).toBe(3);
    expect(moved).toHaveLength(8);
    expect(regular.save.injuries?.length ?? 0).toBeGreaterThan(20);
    expect(late.save.linesFrom).toBe(5);
    const boards = stages().flatMap(([, s]) => boardsByHand(s.save, addUp(counted(s)), played(s), nickOf(s.save)).flat());
    expect(boards.some((l) => l.notes.some((n) => /more tied at/.test(n)))).toBe(true);
    expect(boards.some((l) => l.rows.some((r, i) => i > 0 && r.cells[0] === l.rows[i - 1]?.cells[0]))).toBe(true);
  });
});

describe("Leaders", () => {
  it("all twelve boards at every stage equal the box scores, added up, ranked and tied by hand", async () => {
    for (const [name, s] of stages()) {
      const want = boardsByHand(s.save, addUp(counted(s)), played(s), nickOf(s.save));
      const r = await leadersOf(await open(s.save));
      for (const [i, v] of VIEWS.entries()) {
        expect(r.text(), name).toContain(`View: ${v.view}`);
        expect(listsDrawn(r), `${name}, ${v.view}`).toEqual(want[i]);
        await r.key("v");
      }
    }
  });
});

describe("Roster's season stats", () => {
  it("every man on all 32 teams has his own box scores' totals, in words", async () => {
    for (const [name, s] of [["mid-week", midWeek], ["complete", done], ["counting from week 5", late]] as const) {
      const t = addUp(counted(s));
      const r = await open(s.save);
      for (const { id: teamId } of s.save.teams) {
        await statsOf(r, teamId);
        const shown = new Set<string>();
        for (const unit of ["1", "1", "1"]) {
          const d = rosterDrawn(r);
          expect(d.head).toEqual(["Pos", "Depth", "Name", "Starts", "Stats"]);
          for (const row of d.rows) {
            shown.add(row.id);
            const p = s.save.players.find((x) => x.id === row.id);
            expect(row.cells[4], `${name}, ${teamId}, ${row.id}`).toBe(wordsByHand(t.get(row.id), p?.position as Position) ?? "-");
            expect(row.cells[3], `${name}, ${row.id}: starts as saved`).toBe(String(s.save.lines?.[row.id]?.starts ?? 0));
          }
          await r.key(unit);
        }
        expect([...shown].sort(), `${teamId}: everyone is listed`).toEqual([...(s.save.rosters[teamId] ?? [])].sort());
      }
    }
  });
});

/** The card's line for a man with these totals. A man with no stat has his starts alone. */
function cardWant(s: Stage, t: ReadonlyMap<string, Tally>, id: string, lead: string): string[] {
  const starts = s.save.lines?.[id]?.starts ?? 0;
  const words = wordsByHand(t.get(id), s.save.players.find((p) => p.id === id)?.position as Position);
  const head = `${lead}: ${starts} ${starts === 1 ? "start" : "starts"}.`;
  return words === null ? [head, `${head} -`] : [`${head} ${words}.`];
}

describe("the player card", () => {
  it("every card of two teams, from either view, has his Roster row's words and nothing more", async () => {
    for (const [s, lead] of [[later, "This season"], [done, "This season"], [late, "Since week 5"]] as const) {
      const t = addUp(counted(s));
      for (const teamId of [ME, moved[0]?.[2] as string]) {
        const r = await open(s.save);
        r.hh.call("openRoster", teamId);
        await r.settle();
        if (teamId === ME) await r.key("v");
        for (let unit = 0; unit < 3; unit++) {
          const ids = rosterDrawn(r).rows.map((x) => x.id);
          await r.key("Home");
          for (const id of ids) {
            await r.key("Enter");
            expect(r.top.id).toBe("fCard");
            const line = cardLine(r) ?? "";
            const want = cardWant(s, t, id, lead);
            // What comes after the line on the card (the keys) starts right behind it.
            expect(want.some((x) => line.startsWith(x)), `${id}: "${line.slice(0, 120)}" for "${want[0] ?? ""}"`).toBe(true);
            await r.key("Escape");
            await r.key("ArrowDown");
          }
          await r.key("1");
        }
      }
    }
  });

  it("a quarterback's card has no passer rating (not decided)", async () => {
    const r = await statsOf(await open(later.save), ME);
    await r.key("Enter");
    const line = cardLine(r) ?? "";
    expect(line).toMatch(/^This season: \d+ starts?\. [\d,]+ of [\d,]+, /);
    const rating = later.save.lines?.[(r.top["players"] as PlayerView[])[r.top["index"] as number]?.id as string]?.totals[0] as number[];
    expect(rating[1]).toBeGreaterThan(0);
    expect(line).not.toMatch(/passer rating|\bRating \d/i);
  });
});

describe("who is listed", () => {
  it("a traded man is under his new team with his whole season, and not under the old one", async () => {
    const t = addUp(counted(later));
    const before = addUp(beforeTrade.games);
    const r = await open(later.save);
    let both = 0;
    for (const [id, from, to] of moved) {
      const rows = async (teamId: string): Promise<{ id: string; cells: readonly string[] }[]> => {
        await statsOf(r, teamId);
        const out: { id: string; cells: readonly string[] }[] = [];
        for (let u = 0; u < 3; u++) {
          out.push(...rosterDrawn(r).rows);
          await r.key("1");
        }
        return out;
      };
      const p = later.save.players.find((x) => x.id === id);
      expect((await rows(from)).some((x) => x.id === id), `${id} has left ${from}`).toBe(false);
      const now = (await rows(to)).find((x) => x.id === id);
      expect(now?.cells[4]).toBe(wordsByHand(t.get(id), p?.position as Position) ?? "-");
      const was = wordsByHand(before.get(id), p?.position as Position);
      if (was !== null && now?.cells[4] !== was) both++;
    }
    expect(both, "men with stats for both teams").toBeGreaterThan(2);
  });

  it("right after a trade, a leader's row on Leaders names his new team, and Enter goes there", async () => {
    const r = await leadersOf(await open(traded.save));
    let found = 0;
    for (let v = 0; v < VIEWS.length; v++) {
      const rows = listsDrawn(r).flatMap((l) => l.rows);
      for (const [i, row] of rows.entries()) {
        const m = moved.find(([id]) => id === row.id);
        if (m === undefined) continue;
        found++;
        expect(row.cells[3]).toBe(`${nickOf(traded.save)(m[2])}${m[2] === ME ? " You" : ""}`);
        await r.key("Home");
        for (let k = 0; k < i; k++) await r.key("ArrowDown");
        await r.key("Enter");
        expect(r.top["teamId"]).toBe(m[2]);
        expect(rosterDrawn(r).rows.find((x) => x.sel)?.id).toBe(row.id);
        await r.key("Escape");
      }
      await r.key("v");
    }
    expect(found, "a traded man is among the leaders").toBeGreaterThan(0);
  });

  it("an injured man keeps his totals, and Depth says how long he is out", async () => {
    const t = addUp(counted(later));
    const r = await open(later.save);
    let n = 0;
    for (const { id: teamId } of later.save.teams) {
      await statsOf(r, teamId);
      for (let u = 0; u < 2; u++) {
        for (const row of rosterDrawn(r).rows.filter((x) => /^Out /.test(x.cells[1] as string))) {
          const words = wordsByHand(t.get(row.id), row.cells[0] as Position);
          expect(row.cells[1]).toMatch(/^Out (\d+ games?|for the season)/);
          expect(row.cells[4]).toBe(words ?? "-");
          if (words !== null) n++;
        }
        await r.key("1");
      }
    }
    expect(n).toBeGreaterThan(5);
  });
});

describe("the playoffs are kept apart", () => {
  const NOTE = "Playoff games aren't counted.";
  it("the totals are the regular season's, and Leaders and Roster say so", async () => {
    const all = addUp(done.games);
    const season = addUp(counted(done));
    // Somebody's totals would differ with his playoff games in: the comparison above means something.
    expect([...season].some(([id, x]) => JSON.stringify(all.get(id)) !== JSON.stringify(x))).toBe(true);
    const first = worker(prep, regular.save);
    first.want({ op: "simWeek", includeUser: true }, "sim");
    for (const s of [regular.save, first.state, done.save]) {
      const r = await leadersOf(await open(s));
      expect(r.text()).toContain(`Regular season. ${NOTE}`);
      await statsOf(r, ME);
      expect(covers(r)).toBe(`Season stats. Regular season. ${NOTE}`);
      await r.key("Enter");
      expect(cardLine(r)).toMatch(/^This season: /);
      expect(r.text()).not.toContain(NOTE);
    }
  });

  it("before them, neither says it", async () => {
    const r = await leadersOf(await open(later.save));
    expect(r.text()).toContain("Regular season");
    expect(r.text()).not.toContain(NOTE);
    await statsOf(r, ME);
    expect(covers(r)).toBe("Season stats. Regular season.");
  });
});
