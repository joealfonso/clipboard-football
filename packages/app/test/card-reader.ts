/** Reads the player card's stat table (docs/specs/m2-player-cards.md) as one string a row, and writes the string a stat line should give. */

import type { PlayerLine } from "@clipboard-football/shared";
import { otherStats, type StatLine } from "../src/ui/playerCard";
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

/** "CMP 12, ATT 19, ...; 1 carry, 3 yards" for the row's numbers and its "Also this ..." line; the row's words when it has no numbers; "" with no row. */
export function cardRow(els: readonly FakeEl[], row: Row): string {
  const every = all(els);
  const heads = every.filter((e) => e.tagName === "th" && e.getAttribute("scope") === "col").map((e) => e.textContent);
  const tr = every.find((e) => e.tagName === "tr" && e.elements[0]?.textContent === `This ${row}`);
  if (tr === undefined) return "";
  const cells = tr.elements.slice(1).map((e) => e.textContent);
  const label = `Also this ${row}: `;
  const also = every.find((e) => e.tagName === "p" && e.textContent.startsWith(label))?.textContent.slice(label.length, -1);
  const own = cells.length === 1 ? (cells[0] as string) : cells.map((c, i) => `${heads[i]} ${c}`).join(", ");
  return also === undefined ? own : `${own}; ${also}`;
}

/** What cardRow should read for this line. */
export function wantRow(position: string, line: PlayerLine | StatLine): string {
  const [group, columns] = COLUMNS[position] as (typeof COLUMNS)[string];
  const own = line[group] as unknown as Readonly<Record<string, number>> | undefined;
  const cell = (field: string): string => {
    if (own === undefined || (field === "long" && own[LONGEST_OF[group] as string] === 0)) return "-";
    return field === "average" ? (own[field] as number).toFixed(1) : (own[field] as number).toLocaleString("en-US");
  };
  const cells = Object.entries(columns).map(([head, field]) => `${head} ${cell(field)}`);
  const also = otherStats(position, line);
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
