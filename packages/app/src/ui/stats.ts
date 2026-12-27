// The season's player stats in words (docs/specs/m4-season-stats-screens.md): Leaders' views, columns
// and rows, a player's line, and what a screen says while there is nothing to show. Every number is a
// field of the worker's reply, made text (a comma, one decimal); nothing here adds, sorts or rates.

import type { LeaderList, LeaderRow, LeaderStat, LeagueLeaders, Position, SeasonLine, StatsCoverage } from "@clipboard-football/shared";
import { count, positionName, shortName, yardsText } from "./draftRoom";
import { ordinal } from "./text";

type Phase = "draft" | "regularSeason" | "playoffs" | "complete";

const some = (n: number, one: string, many = `${one}s`): string => `${count(n)} ${n === 1 ? one : many}`;
const rating = (n: number | null | undefined): string => (n == null ? "-" : n.toFixed(1));

// ---------------------------------------------------------------- Leaders: views and columns

/** A column: its heading, its cell, and the cell said in full. */
interface StatColumn {
  readonly head: string;
  readonly text: (l: SeasonLine) => string;
  readonly say: (l: SeasonLine) => string;
}
const column = (head: string, n: (l: SeasonLine) => number | undefined, say: (n: number) => string): StatColumn => ({ head, text: (l) => count(n(l) ?? 0), say: (l) => say(n(l) ?? 0) });
const longest = (n: (l: SeasonLine) => number | undefined): StatColumn => ({ head: "Long", text: (l) => (n(l) === undefined ? "-" : count(n(l) as number)), say: (l) => (n(l) === undefined ? "no longest" : `longest ${count(n(l) as number)}`) });
const yards = (n: (l: SeasonLine) => number | undefined): StatColumn => column("Yds", n, (x) => some(x, "yard"));
const touchdowns = (n: (l: SeasonLine) => number | undefined): StatColumn => column("TD", n, (x) => some(x, "touchdown"));
const interceptions = (n: (l: SeasonLine) => number | undefined): StatColumn => column("INT", n, (x) => some(x, "interception"));

const PASSING: readonly StatColumn[] = [
  { head: "C/A", text: (l) => `${l.passing?.completions ?? 0}/${l.passing?.attempts ?? 0}`, say: (l) => `${l.passing?.completions ?? 0} of ${l.passing?.attempts ?? 0}` },
  yards((l) => l.passing?.yards),
  touchdowns((l) => l.passing?.touchdowns),
  interceptions((l) => l.passing?.interceptions),
  column("Sk", (l) => l.passing?.sacked, (x) => `sacked ${some(x, "time")}`),
  { head: "Rating", text: (l) => rating(l.passing?.rating), say: (l) => (l.passing?.rating == null ? "no rating" : `rating ${rating(l.passing.rating)}`) },
];
const RUSHING: readonly StatColumn[] = [column("Att", (l) => l.rushing?.attempts, (x) => some(x, "carry", "carries")), yards((l) => l.rushing?.yards), touchdowns((l) => l.rushing?.touchdowns), longest((l) => l.rushing?.long)];
const RECEIVING: readonly StatColumn[] = [column("Tgt", (l) => l.receiving?.targets, (x) => some(x, "target")), column("Rec", (l) => l.receiving?.catches, (x) => some(x, "catch", "catches")), yards((l) => l.receiving?.yards), touchdowns((l) => l.receiving?.touchdowns), longest((l) => l.receiving?.long)];
const DEFENSE: readonly StatColumn[] = [
  column("Tkl", (l) => l.defense?.tackles, (x) => some(x, "tackle")),
  column("Sk", (l) => l.defense?.sacks, (x) => some(x, "sack")),
  interceptions((l) => l.defense?.interceptions),
  column("FF", (l) => l.defense?.forcedFumbles, (x) => some(x, "forced fumble")),
  column("FR", (l) => l.defense?.recoveries, (x) => some(x, "recovery", "recoveries")),
];
const KICKING: readonly StatColumn[] = [
  column("Made", (l) => l.kicking?.fieldGoalsMade, (x) => `${count(x)} made`),
  column("Att", (l) => l.kicking?.fieldGoalAttempts, (x) => some(x, "attempt")),
  longest((l) => l.kicking?.long),
  { head: "XP", text: (l) => `${l.kicking?.extraPointsMade ?? 0}/${l.kicking?.extraPointAttempts ?? 0}`, say: (l) => `extra points ${l.kicking?.extraPointsMade ?? 0} of ${l.kicking?.extraPointAttempts ?? 0}` },
];

/** One of a view's lists: its stat, its name, its name said in full, and the column it is ranked by. */
export interface LeaderListText {
  readonly stat: LeaderStat;
  readonly name: string;
  readonly say: string;
  readonly ranked: string;
}
const list = (stat: LeaderStat, name: string, ranked: string, say = name.toLowerCase()): LeaderListText => ({ stat, name, say, ranked });

/** Leaders' five views in V's order, each with its lists top to bottom and its columns. */
export const LEADER_VIEWS: readonly { readonly name: string; readonly columns: readonly StatColumn[]; readonly lists: readonly LeaderListText[] }[] = [
  { name: "Passing", columns: PASSING, lists: [list("passingYards", "Passing yards", "Yds"), list("passingTouchdowns", "Touchdowns", "TD", "passing touchdowns"), list("passerRating", "Passer rating", "Rating")] },
  { name: "Rushing", columns: RUSHING, lists: [list("rushingYards", "Rushing yards", "Yds"), list("rushingTouchdowns", "Touchdowns", "TD", "rushing touchdowns")] },
  { name: "Receiving", columns: RECEIVING, lists: [list("catches", "Catches", "Rec"), list("receivingYards", "Receiving yards", "Yds"), list("receivingTouchdowns", "Touchdowns", "TD", "receiving touchdowns")] },
  { name: "Defense", columns: DEFENSE, lists: [list("tackles", "Tackles", "Tkl"), list("sacks", "Sacks", "Sk"), list("interceptions", "Interceptions", "INT")] },
  { name: "Kicking", columns: KICKING, lists: [list("fieldGoalsMade", "Field goals made", "Made")] },
];

/** A list's ranked value as text: one decimal for the passer rating, a comma in a thousand. */
export const leaderValue = (stat: LeaderStat, value: number): string => (stat === "passerRating" ? rating(value) : count(value));

/** One view's lists as the reply has them, each with the columns after its ranked one. */
export function leaderLists(reply: LeagueLeaders, view: number): { readonly text: LeaderListText; readonly list: LeaderList; readonly columns: readonly StatColumn[] }[] {
  const v = LEADER_VIEWS[view] ?? LEADER_VIEWS[0];
  if (v === undefined) return [];
  return v.lists.map((text) => ({ text, list: reply.lists.find((l) => l.stat === text.stat) ?? { stat: text.stat, rows: [], moreTied: 0 }, columns: v.columns.filter((c) => c.head !== text.ranked) }));
}

/** The view's rows in the cursor's order, through all its lists. */
export function leaderRows(reply: LeagueLeaders, view: number): { readonly stat: LeaderStat; readonly row: LeaderRow }[] {
  return leaderLists(reply, view).flatMap((l) => l.list.rows.map((row) => ({ stat: l.text.stat, row })));
}

/** "3 more tied at 7", or null when nobody else is level with the last row. */
export function tiedText(l: LeaderList): string | null {
  const last = l.rows.at(-1);
  return l.moreTied === 0 || last === undefined ? null : `${count(l.moreTied)} more tied at ${leaderValue(l.stat, last.value)}`;
}

export const emptyListText = (stat: LeaderStat): string => (stat === "passerRating" ? "Nobody qualifies yet." : "Nobody has one yet.");
export const RATING_NOTE = "Needs enough attempts for his team's games.";

/** A Leaders row said in full. */
export function leaderSay(text: LeaderListText, r: LeaderRow, columns: readonly StatColumn[], team: string, mine: boolean): string {
  return `${ordinal(r.rank)} in ${text.say}. ${shortName(r.name)}, ${positionName(r.position)}, ${team}${mine ? ", your team" : ""}. ${leaderValue(text.stat, r.value)}. ${columns.map((c) => c.say(r.line)).join(", ")}.`;
}

// ---------------------------------------------------------------- what the numbers cover

/** What a stats screen has: `words` when there is nothing to show, else what the numbers cover. */
export type StatsState = { readonly shown: false; readonly loading: boolean; readonly words: string } | { readonly shown: true; readonly covers: string; readonly note: string };

/** The states in their order: a season that started too late can send a week too, so `kept` is read first. */
export function statsState(reply: StatsCoverage | null | undefined, empty: boolean, phase: Phase | undefined): StatsState {
  if (reply == null) return { shown: false, loading: true, words: "Working..." };
  if (!reply.kept) return { shown: false, loading: false, words: "This season started before stats were kept." };
  if (empty) return { shown: false, loading: false, words: reply.from === null ? "No games played yet." : `Stats start with week ${reply.from}. Nothing counted yet.` };
  return { shown: true, covers: reply.from === null ? "Regular season" : `Since week ${reply.from}`, note: phase === "playoffs" || phase === "complete" ? "Playoff games aren't counted." : "" };
}

/** "Regular season", "Since week 6. Playoff games aren't counted.": the label over Leaders. */
export const coversText = (s: Extract<StatsState, { shown: true }>): string => (s.note === "" ? s.covers : `${s.covers}. ${s.note}`);

/** Roster's line over the table in its stats view. */
export const rosterCovers = (s: StatsState): string => (s.shown ? `Season stats. ${s.covers}.${s.note === "" ? "" : ` ${s.note}`}` : s.words);

/** What V says on Roster: "Season stats, regular season.", or that there is nothing yet. */
export const rosterSay = (s: StatsState): string => (s.shown ? `Season stats, ${s.covers.charAt(0).toLowerCase()}${s.covers.slice(1)}.` : `Season stats. ${s.words}`);

// ---------------------------------------------------------------- a player's line in words

type Group = "passing" | "rushing" | "receiving" | "defense" | "kicking" | "punting";
const GROUPS: readonly Group[] = ["passing", "rushing", "receiving", "defense", "kicking", "punting"];
const OWN: Readonly<Partial<Record<Position, Group>>> = { QB: "passing", RB: "rushing", WR: "receiving", TE: "receiving", DL: "defense", LB: "defense", CB: "defense", S: "defense", K: "kicking", P: "punting" };

/** One group's words, or null when he has none. `full`: said, with no short forms. */
function groupText(l: SeasonLine, g: Group, full: boolean): string | null {
  const yds = (n: number): string => yardsText(n, full ? "yard" : "yd");
  const later = (n: number, short: string, one: string): string[] => (n === 0 ? [] : [full ? some(n, one) : `${count(n)} ${short}`]);
  const more = (n: number, one: string, many?: string): string[] => (n === 0 ? [] : [some(n, one, many)]);
  switch (g) {
    case "passing": {
      const p = l.passing;
      return p === undefined ? null : [`${count(p.completions)} of ${count(p.attempts)}`, yds(p.yards), ...later(p.touchdowns, "TD", "touchdown"), ...later(p.interceptions, "INT", "interception")].join(", ");
    }
    case "rushing":
      return l.rushing === undefined ? null : [some(l.rushing.attempts, "carry", "carries"), yds(l.rushing.yards), ...later(l.rushing.touchdowns, "TD", "touchdown")].join(", ");
    case "receiving":
      return l.receiving === undefined ? null : [some(l.receiving.catches, "catch", "catches"), yds(l.receiving.yards), ...later(l.receiving.touchdowns, "TD", "touchdown")].join(", ");
    case "defense": {
      const d = l.defense;
      return d === undefined ? null : [some(d.tackles, "tackle"), ...more(d.sacks, "sack"), ...more(d.interceptions, "interception"), ...more(d.forcedFumbles, "forced fumble"), ...more(d.recoveries, "recovery", "recoveries")].join(", ");
    }
    case "kicking":
      return l.kicking === undefined ? null : `field goals ${l.kicking.fieldGoalsMade} of ${l.kicking.fieldGoalAttempts}, extra points ${l.kicking.extraPointsMade} of ${l.kicking.extraPointAttempts}`;
    case "punting":
      return l.punting === undefined ? null : `${some(l.punting.punts, "punt")}, ${l.punting.average.toFixed(1)} average`;
  }
}

/** His line: his position's group, then any other he has a stat in, each ended with a period when another follows. Null with none. */
export function lineText(l: SeasonLine | undefined, position: Position, full = false): string | null {
  if (l === undefined) return null;
  const own = OWN[position];
  const parts = [...(own === undefined ? [] : [own]), ...GROUPS.filter((g) => g !== own)].map((g) => groupText(l, g, full)).filter((x): x is string => x !== null);
  return parts.length === 0 ? null : parts.join(". ");
}

/** "5 starts". */
export const startsText = (l: SeasonLine | undefined): string => some(l?.starts ?? 0, "start");

/** The player card's line: its bold lead, then the rest. */
export function cardSeason(s: StatsState, l: SeasonLine | undefined, position: Position): { readonly lead: string; readonly rest: string } {
  if (s.shown) {
    const line = lineText(l, position);
    return { lead: s.covers.startsWith("Since") ? `${s.covers}:` : "This season:", rest: `${startsText(l)}.${line === null ? "" : ` ${line}.`}` };
  }
  if (s.loading) return { lead: "This season:", rest: "loading..." };
  return s.words === "No games played yet." ? { lead: "This season:", rest: "no games played yet." } : { lead: "", rest: s.words };
}

/** A Roster row said in full: name, position, depth, starts and his line. */
export function rosterRowSay(p: { readonly name: string; readonly position: Position }, depth: string, stats: { readonly line: SeasonLine | undefined } | null): string {
  const who = [shortName(p.name), positionName(p.position), depth].filter((x) => x !== "").join(", ");
  return stats === null ? `${who}.` : `${who}, ${startsText(stats.line)}, ${lineText(stats.line, p.position, true) ?? "no stats"}.`;
}
