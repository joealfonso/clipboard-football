// Dense tables on a phone (docs/specs/m2-phone-layout.md, Every screen, "Dense tables on a phone"):
// no table scrolls sideways. When a table is wider than its box, its columns drop right to left in
// the table's own priority order (`data-drop`, never the name or the sorted column); when the rest
// still overflow, or at 200% text, each row becomes two lines: the name, then "label value" pairs.
// Measured on the live DOM after layout: the table (offsetWidth, scrollWidth) against its box's content width.

/** A table's droppable columns, in the order they go (`data-drop="5,1"`): never column 0, the name. */
export function dropOrder(attr: string | undefined): number[] {
  if (attr === undefined || attr.trim() === "") return [];
  return attr
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/** True when `table` is wider than its parent's content box: it would scroll or spill sideways. */
export function tableOver(table: HTMLElement): boolean {
  const box = table.parentElement;
  if (box === null) return false;
  const cs = getComputedStyle(box);
  const avail = box.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  return table.offsetWidth > avail + 0.5 || table.scrollWidth > table.clientWidth + 0.5;
}

/** The words a header cell names its column by (the nickname, where the cell carries a code too). */
function headWord(cell: Element): string {
  return (cell.querySelector(".nick")?.textContent ?? cell.textContent ?? "").trim();
}

/**
 * Fits one dense table: back to its full form, then columns dropped in its order while it overflows,
 * then the two-line form (`lines`) when it still does or when `lines` is asked for (200% text). The
 * two-line form shows every column again: there is room for each pair, and no fact is hidden.
 * Returns the form it settled on.
 */
export function fitDenseTable(table: HTMLElement, lines: boolean): "full" | "dropped" | "lines" {
  table.classList.remove("lines");
  const rows = [...table.querySelectorAll<HTMLElement>("tr")];
  for (const c of table.querySelectorAll<HTMLElement>(".drop")) c.classList.remove("drop");
  const head = rows[0];
  if (head === undefined) return "full";
  if (!lines) {
    if (!tableOver(table)) return "full";
    for (const i of dropOrder(table.dataset["drop"])) {
      for (const r of rows) r.children[i]?.classList.add("drop");
      if (!tableOver(table)) return "dropped";
    }
    for (const c of table.querySelectorAll<HTMLElement>(".drop")) c.classList.remove("drop");
  }
  const labels = [...head.children].map(headWord);
  head.classList.add("head");
  for (const r of rows.slice(1)) [...r.children].forEach((c, i) => i > 0 && c.setAttribute("data-label", labels[i] ?? ""));
  table.classList.add("lines");
  return "lines";
}

/**
 * How a franchise table (docs/specs/m4-franchise-screens.md A2) goes narrow. `name`: the column that
 * leads each two-line row, never dropped. `lead`: columns kept beside it there (the place, the
 * position). `drop`: the columns that go, in order. `form` "game": a line holds two teams (away and
 * home), so its two lines are the teams, not a name and its values.
 * A table whose header cells don't line up with its columns gives the pairs' words in `data-labels`.
 */
export interface DenseRule {
  readonly name: number;
  readonly lead?: readonly number[];
  readonly drop?: readonly number[];
  /** The only columns the two-line form shows besides those and the sorted one; every column when left out. */
  readonly lines?: readonly number[];
  readonly form?: "game";
  /** A number that ends the name's line instead of joining the pairs (Leaders' ranked number). */
  readonly value?: number;
  /** Columns that say what they are without their heading. */
  readonly bare?: readonly number[];
  /** A column of words on its own line, under the pairs. */
  readonly own?: number;
}

/** Each franchise table's rule, by its class; the first class listed that the table has wins. */
export const FRANCHISE_TABLES: readonly (readonly [cls: string, rule: DenseRule])[] = [
  // Seed, team, holds, W-L-T, Pct.
  ["picture", { name: 1, lead: [0], drop: [4] }],
  // Place, team, W, L, T, Pct, PF, PA, Div, Conf, Strk.
  ["standings-table", { name: 1, lead: [0], drop: [10, 9, 8, 7, 6, 5] }],
  // Place or seed, team, then W, L, T (a phone shows no PF, PA or Strk: styles.css) or the record.
  ["hub-table", { name: 1, lead: [0] }],
  // #, team, record, Avg, Off, Def, ST; #, team, picks, Avg, Off, Def, ST.
  ["teams-table", { name: 1, lead: [0], drop: [6, 5, 4, 2] }],
  ["compare-table", { name: 1, lead: [0], drop: [6, 5, 4, 2] }],
  // Week, at or vs, opponent, his record, the result.
  ["schedule-table", { name: 2, lead: [0, 1], drop: [3] }],
  ["week-table", { name: 0, form: "game" }],
  ["bracket-table", { name: 0, form: "game" }],
  // Pick, team, position, player, overall.
  ["draft-log", { name: 3, lead: [0] }],
  ["feed-table", { name: 3, lead: [0] }],
  // Pos, starters, Avg, Rank, Depth.
  ["recap-table", { name: 0 }],
  // M6 A: Name, Pos, OVR, On your team.
  ["free-agents", { name: 0, drop: [1] }],
  // The season stats: never a dropped column (docs/specs/m4-season-stats-screens.md, Layout).
  // #, name, position, team, the ranked number, the rest.
  ["leaders-table", { name: 1, lead: [0], value: 4, bare: [2, 3] }],
  // Pos, depth, name, starts, his line in words.
  ["roster-stats", { name: 2, lead: [0], own: 4 }],
  // M5: Pos, depth, #, name, OVR, Snaps, the base ratings, skills. Depth, Name, OVR and Snaps stay (docs/specs/m5-rosters-design.md).
  ["roster-snaps", { name: 3, lead: [0], drop: [10, 9, 8, 7, 6, 2], lines: [1, 4, 5] }],
  // Pos, depth, #, name, OVR, SPD, STR, AGI, AWR, skills.
  ["franchise-roster", { name: 3, lead: [0], drop: [9, 8, 7, 6, 5, 2], lines: [1, 4] }],
  // Upright: Pos, name, OVR, in the offer (no Depth, tradeDom.ts).
  ["trade-short", { name: 1, lead: [0] }],
  // Pos, depth, name, OVR, in the offer.
  ["trade-table", { name: 2, lead: [0], drop: [1] }],
  ["box-team", { name: 0 }],
  ["franchise-line", { name: 0 }],
  ["compare-side", { name: 0 }],
];

/** What a two-line table of games gives up, in order, while a team's name doesn't fit its line (M3): the "You" tag beside the name, the status beside the scores, then the names for team codes. */
const GAME_STEPS = ["tag-under", "status-under", "codes"] as const;

function fitGames(table: HTMLElement): void {
  const names = [...table.querySelectorAll<HTMLElement>("tbody .team")];
  for (const step of GAME_STEPS) {
    if (!names.some((c) => c.scrollWidth > c.clientWidth + 0.5)) return;
    table.classList.add(step);
  }
}

/** The rule for a franchise table, or null for any other table. */
export function franchiseRule(table: HTMLElement): DenseRule | null {
  return FRANCHISE_TABLES.find(([cls]) => table.classList.contains(cls))?.[1] ?? null;
}

/**
 * Fits one franchise table on a phone, as fitDenseTable does for the box score: the full form, then
 * columns dropped in the rule's order (never the sorted one, `data-sorted`), then two lines a row
 * with every column back, or the rule's own `lines` (`.lines`, or `.lines.game` for two teams). Group headings and the header
 * row carry no pairs. Returns the form it settled on.
 */
export function fitFranchiseTable(table: HTMLElement, rule: DenseRule, lines: boolean): "full" | "dropped" | "lines" {
  table.classList.remove("lines", "game", ...GAME_STEPS);
  for (const c of table.querySelectorAll<HTMLElement>(".line-off")) c.classList.remove("line-off");
  for (const c of table.querySelectorAll<HTMLElement>(".drop")) c.classList.remove("drop");
  const rows = [...table.querySelectorAll<HTMLElement>("tr")].filter((r) => !r.classList.contains("group"));
  if (!lines) {
    if (!tableOver(table)) return "full";
    const sorted = Number(table.dataset["sorted"] ?? -1);
    for (const i of rule.drop ?? []) {
      if (i === sorted) continue;
      for (const r of rows) r.children[i]?.classList.add("drop");
      if (!tableOver(table)) return "dropped";
    }
    for (const c of table.querySelectorAll<HTMLElement>(".drop")) c.classList.remove("drop");
  }
  table.classList.add("lines");
  if (rule.form === "game") {
    table.classList.add("game");
    fitGames(table);
    return "lines";
  }
  const heads = rows.filter((r) => r.parentElement?.tagName.toLowerCase() === "thead");
  // Leaders' lists each have their own heading row: a line takes its words from the nearest one above.
  const listHeads = new Map([...table.querySelectorAll<HTMLElement>("tr.list-head")].map((r) => [r.parentElement, [...r.children].map(headWord)]));
  const kept = rule.lines === undefined ? null : new Set([...rule.lines, Number(table.dataset["sorted"] ?? -1)]);
  const labels = table.dataset["labels"] !== undefined ? (JSON.parse(table.dataset["labels"]) as string[]) : [...(heads.at(-1)?.children ?? [])].map(headWord);
  for (const r of rows) {
    if (heads.includes(r)) continue;
    const words = listHeads.get(r.parentElement) ?? labels;
    [...r.children].forEach((c, i) => {
      if (i === rule.name) c.classList.add("line-name");
      else if (i === rule.value) c.classList.add("line-value");
      else if (i === rule.own) c.classList.add("line-own");
      else if (rule.bare?.includes(i) === true) return;
      else if (rule.lead?.includes(i) === true) c.classList.add("line-lead");
      else if (kept !== null && !kept.has(i)) c.classList.add("line-off");
      else if ((c.textContent ?? "").trim() === "") c.classList.add("line-empty");
      else if ((words[i] ?? "") !== "") c.setAttribute("data-label", words[i] as string);
    });
  }
  return "lines";
}
