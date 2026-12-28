// The season's player stats as DOM (docs/specs/m4-season-stats-screens.md): Leaders' table (one per
// view, each list under its own heading row) and Roster's stats view. The words come from stats.ts.
// Both tables take one line a row or two (denseTable.ts, `stat-table`), on desktop too, and never
// drop a column.

import type { LeagueLeaders, SeasonLine } from "@clipboard-football/shared";
import { h } from "./dom";
import type { RosterLine } from "./draftDom";
import { shortName } from "./draftRoom";
import { teamCell, type PickOpts } from "./seasonDom";
import { emptyListText, leaderLists, leaderSay, leaderValue, lineText, rosterRowSay, RATING_NOTE, tiedText } from "./stats";

/** Leaders: rank, name, position, team, the ranked number, then the view's other columns. The cursor runs through every list. */
export function leadersTable(reply: LeagueLeaders, view: number, name: string, o: PickOpts): HTMLElement {
  let i = 0;
  const lists = leaderLists(reply, view).map(({ text, list, columns }) => {
    const span = String(5 + columns.length);
    const note = (words: string): HTMLElement => h("tr", { class: "group list-note" }, h("td", { class: "num blank" }, ""), h("td", { colspan: String(Number(span) - 1) }, words));
    const tied = tiedText(list);
    return h(
      "tbody",
      {},
      h("tr", { class: "group list-head" }, h("td", { class: "num blank" }, ""), h("th", { scope: "col", class: "list-name" }, text.name), h("th", { scope: "col" }, "Pos"), h("th", { scope: "col", class: "team" }, "Team"), h("th", { scope: "col", class: "num ranked" }, text.ranked), ...columns.map((c) => h("th", { scope: "col", class: "num" }, c.head))),
      text.stat === "passerRating" && list.rows.length > 0 ? note(RATING_NOTE) : null,
      ...list.rows.map((r) => {
        const at = i++;
        const mine = r.teamId === o.userTeam;
        const tr = h(
          "tr",
          { id: `ld-${text.stat}-${r.playerId}`, class: `${at === o.sel ? "sel" : ""}${mine ? " mine" : ""}`.trim(), "aria-selected": at === o.sel ? "true" : "false", "aria-label": leaderSay(text, r, columns, o.nick(r.teamId), mine) },
          h("td", { class: "num" }, String(r.rank)),
          h("td", { class: "name" }, shortName(r.name)),
          h("td", {}, r.position),
          teamCell(r.teamId, o.nick(r.teamId), mine),
          h("td", { class: "num ranked" }, leaderValue(text.stat, r.value)),
          ...columns.map((c) => h("td", { class: "num" }, c.text(r.line))),
        );
        tr.addEventListener("click", () => o.onRow(at));
        return tr;
      }),
      list.rows.length === 0 ? note(emptyListText(text.stat)) : tied === null ? null : note(tied),
    );
  });
  return h("table", { class: "leaders-table stat-table dense roster", "aria-label": `${name} leaders` }, ...lists);
}

/** Roster's stats view: Pos, Depth, Name, then Starts and his line in words once a game counts (`players`; null draws neither). */
export function rosterStatsTable(lines: readonly RosterLine[], o: { readonly players: Readonly<Record<string, SeasonLine>> | null; readonly sel: number; readonly label: string; readonly guy?: string; readonly onRow: (i: number, e?: MouseEvent) => void }): HTMLElement {
  const players = o.players;
  const head = h("tr", {}, ...[["Pos", ""], ["Depth", ""], ["Name", ""], ...(players === null ? [] : [["Starts", "num"], ["Stats", "stats"]])].map(([c, cls]) => h("th", { scope: "col", class: cls as string }, c as string)));
  const body = h(
    "tbody",
    {},
    ...lines.map((l, i) => {
      const line = players?.[l.p.id];
      const words = lineText(line, l.p.position);
      const tr = h(
        "tr",
        { id: `fr-${l.p.id}`, class: i === o.sel ? "sel" : "", "aria-selected": i === o.sel ? "true" : "false", "aria-label": rosterRowSay(l.p, `${l.depth}${l.yours === true ? ", your order" : ""}${l.p.id === o.guy ? ", your guy" : ""}`, players === null ? null : { line }) },
        h("td", {}, l.p.position),
        h("td", { class: "depth" }, l.depth, l.yours === true ? h("span", { class: "guy-tag" }, " Your order") : null),
        h("td", { class: "name" }, shortName(l.p.name), l.p.id === o.guy ? h("span", { class: "guy-tag" }, " Your guy") : null),
        players === null ? null : h("td", { class: "num" }, String(line?.starts ?? 0)),
        players === null ? null : h("td", { class: "stats" }, words ?? "-"),
      );
      tr.addEventListener("click", (e) => o.onRow(i, e));
      return tr;
    }),
  );
  return h("table", { class: "franchise-roster stat-table roster-stats dense roster", "aria-label": `${o.label} season stats` }, h("thead", {}, head), body);
}
