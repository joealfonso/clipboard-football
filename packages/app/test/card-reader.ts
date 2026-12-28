/** Reads the player card's stat table (docs/specs/m2-player-cards.md) as one string a row, and writes the string a stat line should give. */

import type { PlayerLine } from "@clipboard-football/shared";
import type { StatLine } from "../src/ui/playerCard";
import type { FakeEl } from "./fake-dom";

/** What `long` is the longest of: "-" with none of them. */
const LONGEST_OF: Readonly<Record<string, string>> = { rushing: "attempts", receiving: "catches", kicking: "fieldGoalsMade" };

type Row = "game" | "season";

/** The columns by hand from the spec's table, not from the app: heading, then the line's field. */
const PASSING = { CMP: "completions", ATT: "attempts", YDS: "yards", TD: "touchdowns", INT: "interceptions", SCK: "sacked" };
const RUSHING = { CAR: "attempts", YDS: "yards", TD: "touchdowns", LNG: "long" };
const RECEIVING = { TGT: "targets", REC: "catches", YDS: "yards", TD: "touchdowns", LNG: "long" };
const DEFENSE = { TKL: "tackles", SCK: "sacks", INT: "interceptions", FF: "forcedFumbles", FR: "recoveries" };
const KICKING = { FGM: "fieldGoalsMade", FGA: "fieldGoalAttempts", LNG: "long", XPM: "extraPointsMade", XPA: "extraPointAttempts" };
const PUNTING = { NO: "punts", YDS: "yards", AVG: "average" };
const COLUMNS: Readonly<Record<string, readonly [keyof StatLine, Readonly<Record<string, string>>]>> = {
  QB: ["passing", PASSING],
  RB: ["rushing", RUSHING],
  WR: ["receiving", RECEIVING],
  TE: ["receiving", RECEIVING],
  DL: ["defense", DEFENSE],
  LB: ["defense", DEFENSE],
  CB: ["defense", DEFENSE],
  S: ["defense", DEFENSE],
  K: ["kicking", KICKING],
  P: ["punting", PUNTING],
};

const all = (els: readonly FakeEl[]): FakeEl[] => els.flatMap((e) => [e, ...e.all()]);

/** What each row may be called: a season counted from week 6 is "Since week 6", never "This season". */
const NAMED: Readonly<Record<Row, RegExp>> = { game: /^This game$/, season: /^(This season|Since week \d+)$/ };
const rowOf = (els: readonly FakeEl[], row: Row): FakeEl | undefined => all(els).find((e) => e.tagName === "tr" && NAMED[row].test(e.elements[0]?.textContent ?? ""));

/** The row's own label, or null with no such row. */
export const rowLabel = (els: readonly FakeEl[], row: Row): string | null => rowOf(els, row)?.elements[0]?.textContent ?? null;

/** "CMP 12, ATT 19, ...; 1 carry, 3 yards" for the row's numbers and its "Also this ..." line; the row's words when it has no numbers; "" with no row. */
export function cardRow(els: readonly FakeEl[], row: Row): string {
  const every = all(els);
  const heads = every.filter((e) => e.tagName === "th" && e.getAttribute("scope") === "col").map((e) => e.textContent);
  const tr = rowOf(els, row);
  const label = row === "game" ? /^Also this game: (.*)\.$/ : /^Also (?:this season|since week \d+): (.*)\.$/;
  const also = every.filter((e) => e.tagName === "p").map((e) => label.exec(e.textContent)?.[1]).find((x) => x !== undefined);
  if (tr === undefined) return also ?? "";
  const cells = tr.elements.slice(1).map((e) => e.textContent);
  const own = cells.length === 1 ? (cells[0] as string) : cells.map((c, i) => `${heads[i]} ${c}`).join(", ");
  return also === undefined ? own : `${own}; ${also}`;
}

/** What he did outside his position's columns, by hand from the spec's words. */
function alsoByHand(own: string | undefined, line: Readonly<Record<string, Readonly<Record<string, number>> | undefined>>): string {
  const said: string[] = [];
  const say = (group: string, words: (n: (field: string, one: string, many?: string) => string, x: Readonly<Record<string, number>>) => (string | false)[]): void => {
    const x = line[group];
    if (x === undefined || group === own) return;
    const n = (field: string, one: string, many = `${one}s`): string => `${(x[field] ?? 0).toLocaleString("en-US")} ${x[field] === 1 ? one : many}`;
    said.push(...words(n, x).filter((w): w is string => w !== false));
  };
  say("passing", (n, x) => [`${x["completions"]} of ${n("attempts", "pass", "passes")}`, n("yards", "yard"), !!x["touchdowns"] && n("touchdowns", "TD"), !!x["interceptions"] && n("interceptions", "interception"), !!x["sacked"] && `sacked ${n("sacked", "time")}`]);
  say("rushing", (n, x) => [n("attempts", "carry", "carries"), n("yards", "yard"), !!x["touchdowns"] && n("touchdowns", "TD")]);
  say("receiving", (n, x) => (x["catches"] === 0 ? [n("targets", "target"), "0 catches"] : [n("catches", "catch", "catches"), n("yards", "yard"), !!x["touchdowns"] && n("touchdowns", "TD")]));
  say("defense", (n, x) => [!!x["tackles"] && n("tackles", "tackle"), !!x["sacks"] && n("sacks", "sack"), !!x["interceptions"] && n("interceptions", "interception"), !!x["forcedFumbles"] && n("forcedFumbles", "forced fumble"), !!x["recoveries"] && n("recoveries", "fumble recovery", "fumble recoveries")]);
  say("kicking", (n, x) => [!!x["fieldGoalAttempts"] && `${x["fieldGoalsMade"]} of ${n("fieldGoalAttempts", "field goal")}`, !!x["extraPointAttempts"] && `${x["extraPointsMade"]} of ${n("extraPointAttempts", "extra point")}`]);
  say("punting", (n) => [n("punts", "punt"), n("yards", "yard")]);
  return said.join(", ");
}

/** What cardRow should read for this line: only its words for a lineman, who has no table. */
export function wantRow(position: string, line: PlayerLine | StatLine): string {
  const at = COLUMNS[position];
  const also = alsoByHand(at?.[0], line as unknown as Parameters<typeof alsoByHand>[1]);
  if (at === undefined) return also;
  const [group, columns] = at;
  const own = line[group] as unknown as Readonly<Record<string, number>> | undefined;
  const cell = (field: string): string => {
    if (own === undefined || (field === "long" && own[LONGEST_OF[group] as string] === 0)) return "-";
    // Totals added up by hand have no average of their own.
    return field === "average" ? (own[field] ?? (own["yards"] as number) / (own["punts"] as number)).toFixed(1) : (own[field] as number).toLocaleString("en-US");
  };
  const cells = Object.entries(columns).map(([head, field]) => `${head} ${cell(field)}`);
  return `${cells.join(", ")}${also === "" ? "" : `; ${also}`}`;
}

/** Everything the card says, its rows as cardRow writes them. */
export function cardText(els: readonly FakeEl[]): string {
  return [...els.map((e) => e.textContent), cardRow(els, "game"), cardRow(els, "season")].join(" ");
}

/** The items of his last play, none when it says he has none. */
export function lastPlay(els: readonly FakeEl[], none: string): string[] {
  const p = all(els).find((e) => e.has("pc-last"));
  const words = p?.textContent.replace(/^Last play\s*/, "") ?? "";
  return words === "" || words === none ? [] : words.split("; ");
}
