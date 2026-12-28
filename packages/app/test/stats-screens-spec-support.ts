// Shared by the stats-screens-*.spec.test.ts files (docs/specs/m4-season-stats-screens.md): the season's
// totals added up here from box scores, the leader lists, passer rating and words written out from the
// specs (never from ui/stats.ts or the sim's leaders.ts), and readers of the screens as drawn.
// A test file must install the playFranchiseGame spy itself (vi.mock is per file).

import type { FranchiseState, PlayerLine, Position, StoredSeasonLine } from "@clipboard-football/shared";
import type { GameRecord } from "@clipboard-football/sim";
import { playerBoxScore } from "../../sim/src/loop/player-box";
import { cardRow, rowLabel, wantRow } from "./card-reader";
import type { FakeEl } from "./fake-dom";
import { ME, Rig, data, short } from "./m5-roster-spec-support";

export interface Box {
  readonly home: string;
  readonly away: string;
  readonly record: GameRecord;
}

const GROUPS = ["passing", "rushing", "receiving", "defense", "kicking", "punting"] as const;
export type Group = (typeof GROUPS)[number];
export type Tally = Partial<Record<Group, Record<string, number>>>;

/** Every player's totals over these games' box scores. `long` keeps the longest; nothing else is anything but a sum. */
export function addUp(games: readonly Box[]): Map<string, Tally> {
  const out = new Map<string, Tally>();
  for (const { record } of games) {
    for (const [id, line] of Object.entries(playerBoxScore(record, data.game.engine.rules).players) as [string, PlayerLine][]) {
      const t = out.get(id) ?? {};
      out.set(id, t);
      for (const g of GROUPS) {
        const x = line[g] as Record<string, number> | undefined;
        if (x === undefined) continue;
        const sum = (t[g] ??= {});
        for (const [k, v] of Object.entries(x)) {
          if (k === "average") continue;
          sum[k] = k === "long" ? Math.max(sum[k] ?? Number.NEGATIVE_INFINITY, v) : (sum[k] ?? 0) + v;
        }
      }
    }
  }
  return out;
}

const COLUMNS: Readonly<Record<Group, readonly string[]>> = {
  passing: ["completions", "attempts", "yards", "touchdowns", "interceptions", "sacked", "sackYards"],
  rushing: ["attempts", "yards", "touchdowns", "long"],
  receiving: ["targets", "catches", "yards", "touchdowns", "long"],
  defense: ["tackles", "sacks", "interceptions", "forcedFumbles", "recoveries"],
  kicking: ["fieldGoalsMade", "fieldGoalAttempts", "long", "extraPointsMade", "extraPointAttempts"],
  punting: ["punts", "yards"],
};
/** A tally as the save stores it (docs/specs/m4-season-stats.md, "The save change"), for made-up seasons. */
export function stored(t: Tally, starts = 0): StoredSeasonLine {
  const totals = GROUPS.map((g) => (t[g] === undefined ? [] : COLUMNS[g].map((c) => t[g]?.[c] ?? 0)));
  while (totals.at(-1)?.length === 0) totals.pop();
  return { starts, totals };
}

/** docs/RULES.md, "Passer rating": to one decimal, a half rounds up. In whole numbers until the last step, so a half is a half. */
export function ratingByHand(p: Readonly<Record<string, number>>): number | null {
  const [C, A, Y, T, I] = ["completions", "attempts", "yards", "touchdowns", "interceptions"].map((k) => p[k] ?? 0) as [number, number, number, number, number];
  if (A === 0) return null;
  // Each part x 40A: (C/A - 0.3) x 5, (Y/A - 3) x 0.25, (T/A) x 20, 2.375 - (I/A) x 25.
  const parts = [200 * C - 60 * A, 10 * Y - 30 * A, 800 * T, 95 * A - 1000 * I].map((x) => Math.min(95 * A, Math.max(0, x)));
  // sum / 40A / 6 x 100, in tenths: sum x 1000 / 240A.
  const n = 1000 * parts.reduce((a, b) => a + b, 0);
  return Math.floor((2 * n + 240 * A) / (480 * A)) / 10;
}
/** 224 x the team's counted games / 17, rounded up. */
export const minimumAttempts = (games: number): number => Math.floor((224 * games + 16) / 17);

export const comma = (n: number): string => (n < 0 ? "-" : "") + String(Math.abs(n)).replace(/\B(?=(\d{3})+$)/g, ",");

// ---------------------------------------------------------------- Leaders, by hand

type Col = "C/A" | "Yds" | "TD" | "INT" | "Sk" | "Rating" | "Att" | "Long" | "Tgt" | "Rec" | "Tkl" | "FF" | "FR" | "XP";
interface ListSpec {
  readonly name: string;
  readonly ranked: string;
  readonly group: Group;
  /** The ranked number; "rating" is worked out. */
  readonly stat: string;
}
/** The views, lists and columns of the spec's table. The ranked column is left out of the rest. */
export const VIEWS: readonly { readonly view: string; readonly lists: readonly ListSpec[]; readonly columns: readonly Col[] }[] = [
  {
    view: "Passing",
    lists: [
      { name: "Passing yards", ranked: "Yds", group: "passing", stat: "yards" },
      { name: "Touchdowns", ranked: "TD", group: "passing", stat: "touchdowns" },
      { name: "Passer rating", ranked: "Rating", group: "passing", stat: "rating" },
    ],
    columns: ["C/A", "Yds", "TD", "INT", "Sk", "Rating"],
  },
  {
    view: "Rushing",
    lists: [
      { name: "Rushing yards", ranked: "Yds", group: "rushing", stat: "yards" },
      { name: "Touchdowns", ranked: "TD", group: "rushing", stat: "touchdowns" },
    ],
    columns: ["Att", "Yds", "TD", "Long"],
  },
  {
    view: "Receiving",
    lists: [
      { name: "Catches", ranked: "Rec", group: "receiving", stat: "catches" },
      { name: "Receiving yards", ranked: "Yds", group: "receiving", stat: "yards" },
      { name: "Touchdowns", ranked: "TD", group: "receiving", stat: "touchdowns" },
    ],
    columns: ["Tgt", "Rec", "Yds", "TD", "Long"],
  },
  {
    view: "Defense",
    lists: [
      { name: "Tackles", ranked: "Tkl", group: "defense", stat: "tackles" },
      { name: "Sacks", ranked: "Sk", group: "defense", stat: "sacks" },
      { name: "Interceptions", ranked: "INT", group: "defense", stat: "interceptions" },
    ],
    columns: ["Tkl", "Sk", "INT", "FF", "FR"],
  },
  { view: "Kicking", lists: [{ name: "Field goals made", ranked: "Made", group: "kicking", stat: "fieldGoalsMade" }], columns: ["Att", "Long", "XP"] },
];

function cell(col: Col, g: Group, x: Readonly<Record<string, number>>): string {
  const n = (k: string): string => comma(x[k] ?? 0);
  const count: Partial<Record<Col, string>> = { Yds: "yards", TD: "touchdowns", INT: "interceptions", Tgt: "targets", Rec: "catches", Tkl: "tackles", FF: "forcedFumbles", FR: "recoveries" };
  if (col === "C/A") return `${n("completions")}/${n("attempts")}`;
  if (col === "XP") return `${n("extraPointsMade")}/${n("extraPointAttempts")}`;
  if (col === "Rating") return ratingByHand(x)?.toFixed(1) ?? "-";
  if (col === "Sk") return n(g === "passing" ? "sacked" : "sacks");
  if (col === "Att") return n(g === "kicking" ? "fieldGoalAttempts" : "attempts");
  if (col === "Long") return (g === "rushing" ? x["attempts"] : g === "receiving" ? x["catches"] : x["fieldGoalsMade"]) ? n("long") : "-";
  return n(count[col] as string);
}

export interface ListDrawn {
  readonly name: string;
  readonly head: readonly string[];
  readonly rows: readonly { readonly id: string; readonly cells: readonly string[] }[];
  /** Every line in the list that is neither its heading nor a player's row. */
  readonly notes: readonly string[];
}

const teamOf = (s: FranchiseState, id: string): string | undefined => Object.keys(s.rosters).find((t) => s.rosters[t]?.includes(id));

/** What Leaders must draw for this save when the season's totals are `t`. `counted`: each team's games in them. */
export function boardsByHand(s: FranchiseState, t: ReadonlyMap<string, Tally>, counted: (teamId: string) => number, nick: (teamId: string) => string): ListDrawn[][] {
  return VIEWS.map(({ lists, columns }) =>
    lists.map((l) => {
      const all = s.players.flatMap((p) => {
        const x = t.get(p.id)?.[l.group];
        const team = teamOf(s, p.id);
        if (x === undefined || team === undefined) return [];
        if (l.stat === "rating" && (x["attempts"] ?? 0) < minimumAttempts(counted(team))) return [];
        const value = l.stat === "rating" ? (ratingByHand(x) ?? 0) : (x[l.stat] ?? 0);
        return value > 0 ? [{ p, x, team, value }] : [];
      });
      all.sort((a, b) => b.value - a.value || (a.p.id < b.p.id ? -1 : 1));
      const text = (v: number): string => (l.stat === "rating" ? v.toFixed(1) : comma(v));
      const top = all.slice(0, 5);
      const more = all.slice(5).filter((r) => r.value === top[4]?.value).length;
      const rest = columns.filter((c) => c !== l.ranked);
      return {
        name: l.name,
        head: ["", l.name, "Pos", "Team", l.ranked, ...rest],
        rows: top.map((r) => ({
          id: r.p.id,
          cells: [String(1 + all.filter((o) => o.value > r.value).length), short(r.p.name), r.p.position, `${nick(r.team)}${r.team === ME ? " You" : ""}`, text(r.value), ...rest.map((c) => cell(c, l.group, r.x))],
        })),
        notes: [
          ...(l.stat === "rating" && top.length > 0 ? ["Needs enough attempts for his team's games."] : []),
          ...(top.length === 0 ? [l.stat === "rating" ? "Nobody qualifies yet." : "Nobody has one yet."] : more > 0 ? [`${more} more tied at ${text(top[4]?.value ?? 0)}`] : []),
        ],
      };
    }),
  );
}

// ---------------------------------------------------------------- a player's line in words, by hand

const FIRST: Partial<Record<Position, Group>> = { QB: "passing", RB: "rushing", WR: "receiving", TE: "receiving", DL: "defense", LB: "defense", CB: "defense", S: "defense", K: "kicking", P: "punting" };

/** The spec's "His line in words", or null with no stat at all. */
export function wordsByHand(t: Tally | undefined, position: Position): string | null {
  const first = FIRST[position];
  const order = [...(first === undefined ? [] : [first]), ...GROUPS.filter((g) => g !== first)];
  const parts = order.flatMap((g) => {
    const x = t?.[g];
    if (x === undefined) return [];
    const n = (k: string): number => x[k] ?? 0;
    const some = (k: string, one: string, many: string): string => `${comma(n(k))} ${n(k) === 1 ? one : many}`;
    const later = (k: string, one: string, many = one): string[] => (n(k) === 0 ? [] : [some(k, one, many)]);
    const yds = `${comma(n("yards"))} ${Math.abs(n("yards")) === 1 ? "yd" : "yds"}`;
    const said: Record<Group, () => string[]> = {
      passing: () => [`${comma(n("completions"))} of ${comma(n("attempts"))}`, yds, ...later("touchdowns", "TD"), ...later("interceptions", "INT")],
      rushing: () => [some("attempts", "carry", "carries"), yds, ...later("touchdowns", "TD")],
      receiving: () => [some("catches", "catch", "catches"), yds, ...later("touchdowns", "TD")],
      defense: () => [some("tackles", "tackle", "tackles"), ...later("sacks", "sack", "sacks"), ...later("interceptions", "interception", "interceptions"), ...later("forcedFumbles", "forced fumble", "forced fumbles"), ...later("recoveries", "recovery", "recoveries")],
      kicking: () => [`field goals ${n("fieldGoalsMade")} of ${n("fieldGoalAttempts")}`, `extra points ${n("extraPointsMade")} of ${n("extraPointAttempts")}`],
      punting: () => [some("punts", "punt", "punts"), `${(n("yards") / n("punts")).toFixed(1)} average`],
    };
    return [said[g]().join(", ")];
  });
  return parts.length === 0 ? null : parts.join(". ");
}

// ---------------------------------------------------------------- the screens as drawn

const all = (e: FakeEl, sel: string): FakeEl[] => e.querySelectorAll(sel);
export const squash = (s: string): string => s.replace(/\s+/g, " ").trim();
/** A row's cells as text, a tag ("You", "Your guy") set off by a space as its margin sets it off on screen. */
const cellsOf = (tr: FakeEl): string[] => tr.elements.map((c) => squash(c.children.map((x) => ((x as FakeEl).tagName === "span" ? ` ${x.textContent}` : x.textContent)).join("")));

/** The lists of the Leaders view on screen, read from the table's rows in order. */
export function listsDrawn(r: Rig): ListDrawn[] {
  const out: { name: string; head: string[]; rows: { id: string; cells: string[] }[]; notes: string[] }[] = [];
  for (const tr of all(all(r.frame(), ".leaders-table")[0] as FakeEl, "tr")) {
    const id = /^ld-[A-Za-z]+-(.+)$/.exec(tr.getAttribute("id") ?? "")?.[1];
    if (all(tr, "th").length > 0) {
      const head = cellsOf(tr);
      out.push({ name: head[1] as string, head, rows: [], notes: [] });
    } else if (id === undefined) out.at(-1)?.notes.push(squash(tr.textContent));
    else out.at(-1)?.rows.push({ id, cells: cellsOf(tr) });
  }
  return out;
}

export interface RosterDrawn {
  readonly head: readonly string[];
  readonly rows: readonly { readonly id: string; readonly sel: boolean; readonly cells: readonly string[]; readonly say: string }[];
}
/** The roster table on screen, either view. */
export function rosterDrawn(r: Rig): RosterDrawn {
  const [head, ...rows] = all(all(r.frame(), ".franchise-roster")[0] as FakeEl, "tr");
  return { head: cellsOf(head as FakeEl), rows: rows.map((tr) => ({ id: (tr.getAttribute("id") ?? "").replace(/^fr-/, ""), sel: tr.has("sel"), cells: cellsOf(tr), say: tr.getAttribute("aria-label") ?? "" })) };
}
/** The coverage line above the roster's table. */
export const covers = (r: Rig): string => all(r.frame(), ".roster-help").map((e) => squash(e.textContent)).join("|");
export const selected = (r: Rig): string | null => all(r.frame(), "tr").find((tr) => tr.has("sel"))?.getAttribute("id") ?? null;
export interface CardSeason {
  /** His season row and what is outside its columns, as card-reader.ts writes them; "" without either. */
  readonly row: string;
  /** What the numbers cover and his starts, or the state's sentence. */
  readonly note: string;
}
/** The season's part of the card on screen. */
export function cardSeason(r: Rig): CardSeason {
  const card = all(r.frame(), ".franchise-card")[0] as FakeEl;
  const parts = card.elements;
  // Before the ratings' heading: the note after it is stamina's.
  const head = parts.slice(0, parts.findIndex((e) => e.tagName === "h3"));
  return { row: cardRow(parts, "season"), note: head.filter((e) => e.has("pc-note")).map((e) => squash(e.textContent)).join("|") };
}
/** What the season row on the card on screen is called, or null with no row. */
export const seasonLabel = (r: Rig): string | null => rowLabel(all(r.frame(), ".franchise-card"), "season");
/** What the card must say for a man at `position` with these totals and starts: no count of starts at none. */
export function cardByHand(t: Tally | undefined, position: string, starts: number, covers = "Regular season"): CardSeason {
  const none = position === "OL" ? "" : "No stats yet";
  return { row: t === undefined || Object.keys(t).length === 0 ? none : wantRow(position, t as unknown as Parameters<typeof wantRow>[1]), note: `${covers}.${starts === 0 ? "" : ` ${starts} ${starts === 1 ? "start" : "starts"}.`}` };
}

/** Hub, then League's Leaders tab. */
export async function leadersOf(r: Rig, view = 0): Promise<Rig> {
  if (r.top.id !== "hub") await r.hub();
  await r.key("4");
  await r.key("5");
  for (let i = 0; i < view; i++) await r.key("v");
  return r;
}
/** Any team's roster in the stats view. */
export async function statsOf(r: Rig, teamId: string): Promise<Rig> {
  if (r.top.id !== "hub") await r.hub();
  r.hh.call("openRoster", teamId);
  await r.settle();
  await r.key("v");
  return r;
}
export const nickOf = (s: FranchiseState) => (teamId: string): string => {
  const t = s.teams.find((x) => x.id === teamId) as unknown as { nickname?: string } | undefined;
  if (t?.nickname === undefined) throw new Error(`no nickname for ${teamId}`);
  return t.nickname;
};
/** An old build's save: the same season with no stats kept. */
export function oldBuild(s: FranchiseState): FranchiseState {
  const old = structuredClone(s) as { lines?: unknown; linesFrom?: unknown };
  delete old.lines;
  delete old.linesFrom;
  return old as FranchiseState;
}
