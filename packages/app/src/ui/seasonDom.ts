// The season's screens as DOM (docs/specs/m4-franchise-screens.md, slice 3: F7 hub, F8 league,
// F11 week results, F12 champion, the franchise box score). Each builder takes the words and
// numbers season.ts derived from the worker's replies and returns elements; none decides anything or
// keeps state. Colors come from tokens (teamInk through fillOf and teamPlate), sizes and motion from
// styles.css.

import type { FranchiseTeam, SeasonResult, Standings, TeamId, TeamStanding, TeamSummary } from "@clipboard-football/shared";
import { h, swatch } from "./dom";
import { fillOf, teamPlate } from "./draftDom";
import { nameCode } from "./faceoff";
import { teamSlot } from "./franchiseMenu";
import { boxLines, bracketByeId, bracketLinks, pctText, streakText, winnerOf, wlt, type BracketColumn, type BracketGameText, type PicturePart, type ScheduleLine, type StandingGroup, type WeekGame } from "./season";
import { matchupInk, slotOf } from "./tokens";

const you = (): HTMLElement => h("span", { class: "you" }, "You");

/** A team cell (A2): swatch, nickname and the You tag on one line, never wrapped between them. `fill`: the team's own color unless given. `code`: shown for the nickname where a phone table doesn't fit (fitPhoneTables). */
export function teamCell(id: TeamId, nick: string, mine: boolean, tag: "td" | "th" = "td", fill = fillOf(id, nick), ink?: string, code?: string): HTMLElement {
  return h(tag, { class: "team", ...(tag === "th" ? { scope: "row" } : {}) }, swatch(fill, ink), ...(code === undefined ? [` ${nick}`] : [" ", ...nameCode(nick, code)]), mine ? you() : null);
}

/** A selectable table line: the select fill and gold bar when `sel` (DESIGN.md Rows), a click takes it. */
function line(id: string, sel: boolean, mine: boolean, onClick: (() => void) | null, ...cells: HTMLElement[]): HTMLElement {
  const tr = h("tr", { id, class: `${sel ? "sel" : ""}${mine ? " mine" : ""}`.trim(), "aria-selected": sel ? "true" : "false" }, ...cells);
  if (onClick !== null) tr.addEventListener("click", onClick);
  return tr;
}

const num = (s: string): HTMLElement => h("td", { class: "num" }, s);
/** "9-8-0": a W-L-T column always prints all three (F8 Playoff picture, F7 seeds). */
const wltFull = (s: TeamStanding): string => `${s.wins}-${s.losses}-${s.ties}`;
const head = (cols: readonly (readonly [string, string])[]): HTMLElement => h("thead", {}, h("tr", {}, ...cols.map(([c, cls]) => h("th", { scope: "col", class: cls }, c))));
const group = (text: string, span: number): HTMLElement => h("tr", { class: "group" }, h("th", { colspan: String(span), scope: "colgroup" }, text));

export interface PickOpts {
  readonly sel: number;
  readonly userTeam: TeamId;
  readonly nick: (id: TeamId) => string;
  readonly onRow: (i: number) => void;
}

// ---------------------------------------------------------------- F7 hub

/** F7's sheet: the user's division (W L T PF PA Strk); the narrow layout drops PF, PA and Strk by CSS. */
export function hubDivisionTable(g: StandingGroup, userTeam: TeamId, nick: (id: TeamId) => string): HTMLElement {
  const body = h("tbody", {}, ...g.lines.map((l) => h("tr", { class: l.teamId === userTeam ? "mine" : "" }, num(String(l.place)), teamCell(l.teamId, nick(l.teamId), l.teamId === userTeam), num(String(l.s.wins)), num(String(l.s.losses)), num(String(l.s.ties)), num(String(l.s.pointsFor)), num(String(l.s.pointsAgainst)), h("td", { class: "strk" }, streakText(l.s.streak)))));
  return h("table", { class: "hub-table dense", "aria-label": g.heading, "data-drop": "6,5" }, head([["", "num"], ["Team", "team"], ["W", "num"], ["L", "num"], ["T", "num"], ["PF", "num wide"], ["PA", "num wide"], ["Strk", "strk wide"]]), body);
}

/** F7 in the playoffs: the user's conference's seeds (seed, team, record). */
export function hubSeedsTable(part: PicturePart, userTeam: TeamId, nick: (id: TeamId) => string): HTMLElement {
  const body = h("tbody", {}, ...part.seeds.map((l) => h("tr", { class: l.teamId === userTeam ? "mine" : "" }, num(String(l.place)), teamCell(l.teamId, nick(l.teamId), l.teamId === userTeam), num(wltFull(l.s)))));
  return h("table", { class: "hub-table dense", "aria-label": `${part.heading} seeds` }, head([["Seed", "num"], ["Team", "team"], ["W-L-T", "num"]]), body);
}

// ---------------------------------------------------------------- F8 standings, schedule, teams

const recordCells = (s: TeamStanding): HTMLElement[] => [num(String(s.wins)), num(String(s.losses)), num(String(s.ties)), num(pctText(s.pct))];

/** F8 Standings, Division and Conference: groups under type.label headings; place, team, W L T Pct PF PA Div Conf Strk. */
export function standingsTable(groups: readonly StandingGroup[], o: PickOpts): { readonly table: HTMLElement; readonly count: number } {
  const body = h("tbody", {});
  let i = 0;
  for (const g of groups) {
    body.append(group(g.heading, 11));
    for (const l of g.lines) {
      const at = i++;
      const mine = l.teamId === o.userTeam;
      body.append(line(`lg-${l.teamId}`, at === o.sel, mine, () => o.onRow(at), num(String(l.place)), teamCell(l.teamId, o.nick(l.teamId), mine), ...recordCells(l.s), num(String(l.s.pointsFor)), num(String(l.s.pointsAgainst)), num(wlt(l.s.divisionRecord)), num(wlt(l.s.conferenceRecord)), h("td", { class: "strk" }, streakText(l.s.streak))));
    }
  }
  const table = h("table", { class: "standings-table dense roster", "aria-label": "Standings" }, head([["", "num"], ["Team", "team"], ["W", "num"], ["L", "num"], ["T", "num"], ["Pct", "num"], ["PF", "num"], ["PA", "num"], ["Div", "num"], ["Conf", "num"], ["Strk", "strk"]]), body);
  return { table, count: i };
}

/** F8 Playoff picture: per conference the seeds with what each holds, "Playoff line", then the teams outside with W-L-T and Pct. */
export function pictureTable(parts: readonly PicturePart[], o: PickOpts): { readonly table: HTMLElement; readonly count: number } {
  const body = h("tbody", {});
  let i = 0;
  for (const p of parts) {
    body.append(group(p.heading, 5));
    for (const l of p.seeds) {
      const at = i++;
      const mine = l.teamId === o.userTeam;
      body.append(line(`lg-${l.teamId}`, at === o.sel, mine, () => o.onRow(at), num(String(l.place)), teamCell(l.teamId, o.nick(l.teamId), mine), h("td", { class: "holds" }, l.holds), num(wltFull(l.s)), num(pctText(l.s.pct))));
    }
    body.append(h("tr", { class: "group playoff-line" }, h("th", { colspan: "5", scope: "colgroup" }, "Playoff line")));
    for (const l of p.outside) {
      const at = i++;
      const mine = l.teamId === o.userTeam;
      body.append(line(`lg-${l.teamId}`, at === o.sel, mine, () => o.onRow(at), num(""), teamCell(l.teamId, o.nick(l.teamId), mine), h("td", { class: "holds" }, ""), num(wltFull(l.s)), num(pctText(l.s.pct))));
    }
  }
  const table = h("table", { class: "standings-table picture dense roster", "aria-label": "Playoff picture" }, head([["Seed", "num"], ["Team", "team"], ["Holds", "holds"], ["W-L-T", "num"], ["Pct", "num"]]), body);
  return { table, count: i };
}

/** F8 Schedule, My team: week, at or vs, the opponent and his record, the result or Bye. */
export function myScheduleTable(lines: readonly ScheduleLine[], st: Standings | null, o: PickOpts): HTMLElement {
  const rec = new Map((st?.teams ?? []).map((t) => [t.teamId, wlt(t)]));
  const body = h(
    "tbody",
    {},
    ...lines.map((l, i) =>
      line(`sch-${l.week}`, i === o.sel, false, () => o.onRow(i), num(String(l.week)), h("td", {}, l.opponent === null ? "" : l.home ? "vs" : "at"), l.opponent === null ? h("td", { class: "team" }, "") : teamCell(l.opponent, o.nick(l.opponent), false), num(l.opponent === null ? "" : (rec.get(l.opponent) ?? "")), h("td", { class: "sched-result" }, l.result)),
    ),
  );
  return h("table", { class: "schedule-table dense roster", "aria-label": "Your schedule" }, head([["Week", "num"], ["", ""], ["Opponent", "team"], ["Record", "num"], ["Result", "sched-result"]]), body);
}

/** One game as a table line's cells: away swatch, nickname and score, home swatch, nickname and score; the winner weight 600 (and "won" for screen readers). */
function gameCells(g: WeekGame, r: Pick<SeasonResult, "score"> | null, userTeam: TeamId, nick: (id: TeamId) => string, code?: (id: TeamId) => string | undefined): HTMLElement[] {
  const w = r === null ? null : winnerOf(r);
  const side = (s: "away" | "home"): HTMLElement[] => {
    const id = g[s];
    const won = w === s;
    const cell = teamCell(id, nick(id), id === userTeam, undefined, undefined, undefined, code?.(id));
    const score = num(r === null ? "-" : String(r.score[s]));
    if (won) {
      cell.classList.add("won");
      score.classList.add("won");
      cell.append(h("span", { class: "sr-only" }, " won"));
    }
    return [cell, score];
  };
  return [...side("away"), ...side("home")];
}

/** F8 Schedule, By week: away, score, home, score, status; the winner weight 600; unplayed: no scores. */
export function weekScheduleTable(lines: readonly { readonly game: WeekGame; readonly result: SeasonResult | null }[], o: PickOpts): HTMLElement {
  const body = h("tbody", {}, ...lines.map((l, i) => line(`wk-${l.game.id}`, i === o.sel, l.game.home === o.userTeam || l.game.away === o.userTeam, () => o.onRow(i), ...gameCells(l.game, l.result, o.userTeam, o.nick), h("td", { class: "game-status" }, l.result === null ? "" : l.result.score.home === l.result.score.away ? (l.result.overtime ? "Tie, OT" : "Tie") : l.result.overtime ? "Final, OT" : "Final"))));
  return h("table", { class: "week-table dense roster", "aria-label": "Games this week" }, head([["Away", "team"], ["", "num"], ["Home", "team"], ["", "num"], ["", "game-status"]]), body);
}

/** F8 Teams (the Compare teams component as a full screen, with records): #, team, record, Avg, Off, Def, ST. */
export function teamsTable(order: readonly TeamSummary[], st: Standings | null, o: PickOpts & { readonly keep?: readonly ("offense" | "defense" | "specialTeams")[] }): HTMLElement {
  const rec = new Map((st?.teams ?? []).map((t) => [t.teamId, wlt(t)]));
  const units = (["offense", "defense", "specialTeams"] as const).filter((u) => o.keep === undefined || o.keep.includes(u));
  const cell = (v: number | null): HTMLElement => num(v === null ? "-" : v.toFixed(1));
  const body = h(
    "tbody",
    {},
    ...order.map((s, i) => {
      const mine = s.teamId === o.userTeam;
      return line(`tm-${s.teamId}`, i === o.sel, mine, () => o.onRow(i), num(String(i + 1)), teamCell(s.teamId, o.nick(s.teamId), mine), num(rec.get(s.teamId) ?? ""), cell(s.averages.team), ...units.map((u) => cell(s.averages[u])));
    }),
  );
  const label: Readonly<Record<string, string>> = { offense: "Off", defense: "Def", specialTeams: "ST" };
  return h("table", { class: "teams-table dense roster", "aria-label": "Teams" }, head([["#", "num"], ["Team", "team"], ["Record", "num"], ["Avg", "num"], ...units.map((u) => [label[u] as string, "num"] as const)]), body);
}

// ---------------------------------------------------------------- F8 bracket

function bracketSlot(s: BracketGameText["top"], userTeam: TeamId, nick: (id: TeamId) => string): HTMLElement {
  if (s === null) return h("div", { class: "br-slot tbd" }, h("span", { class: "br-tbd" }, "To be decided"));
  return h("div", { class: `br-slot${s.won ? " won" : ""}${s.score !== null && !s.won ? " lost" : ""}` }, h("span", { class: "br-seed" }, String(s.seed)), swatch(fillOf(s.teamId, nick(s.teamId))), h("span", { class: "br-name" }, nick(s.teamId), s.teamId === userTeam ? you() : null, s.won ? h("span", { class: "sr-only" }, " won") : null), h("span", { class: "br-score" }, s.score === null ? "" : String(s.score)));
}

function slotWords(s: BracketGameText["top"], nick: (id: TeamId) => string): string {
  return s === null ? "To be decided" : `${s.seed} ${nick(s.teamId)}${s.score === null ? "" : ` ${s.score}`}${s.won ? ", won" : ""}`;
}

/** F8 Bracket on the stage (A5): one column per round, a game as two 24 px lines, connectors only for decided pairings. */
export function bracketView(cols: readonly BracketColumn[], o: PickOpts & { readonly provisional: boolean; readonly conferenceName: (id: string) => string; readonly champion?: { readonly id: TeamId; readonly team: FranchiseTeam | undefined } | null }): HTMLElement {
  let i = 0;
  const grid = h("div", { class: "bracket roster", role: "grid", "aria-label": o.provisional ? "Bracket, if the season ended today" : "Bracket" });
  // The connectors, drawn after layout by drawBracketLinks (they need the games' measured places).
  grid.dataset["links"] = JSON.stringify(bracketLinks(cols));
  // One conference flows in from the left, the other from the right, the title game in the middle: their names head the three parts.
  const left = cols[0]?.conference ?? null;
  const right = cols.at(-1)?.conference ?? null;
  const title = cols.find((c) => c.conference === null)?.name ?? "";
  const wrap = h("div", { class: "bracket-wrap" }, h("div", { class: "br-confs", "aria-hidden": "true" }, h("span", { class: "br-conf" }, left === null ? "" : o.conferenceName(left)), h("span", { class: "br-conf title" }, title), h("span", { class: "br-conf right" }, right === null ? "" : o.conferenceName(right))), grid);
  cols.forEach((c, ci) => {
    const col = h("div", { class: `br-col${c.conference === null ? " title" : ""}${ci > cols.length / 2 ? " right" : ""}`, role: "rowgroup", "aria-label": c.name }, h("p", { class: "section-label br-round" }, c.name));
    for (const b of c.byes) col.append(h("div", { id: bracketByeId(b.teamId), class: "br-bye" }, h("span", { class: "br-seed" }, String(b.seed)), swatch(fillOf(b.teamId, o.nick(b.teamId))), h("span", { class: "br-name" }, o.nick(b.teamId), b.teamId === o.userTeam ? you() : null), h("span", { class: "note soft" }, "bye")));
    for (const g of c.games) {
      const at = i++;
      const el = h("div", { id: `br-${at}`, class: `br-game${g.decided ? " decided" : ""}${at === o.sel ? " sel" : ""}`, role: "row", "aria-selected": at === o.sel ? "true" : "false", "aria-label": `${c.name}: ${slotWords(g.top, o.nick)} at ${slotWords(g.bottom, o.nick)}` }, bracketSlot(g.top, o.userTeam, o.nick), bracketSlot(g.bottom, o.userTeam, o.nick));
      el.addEventListener("click", () => o.onRow(at));
      col.append(el);
    }
    // The champion (DESIGN.md Bracket): a flat team block under the title game once it is played.
    if (c.conference === null && o.champion !== undefined && o.champion !== null) col.append(bracketChampion(o.champion.id, o.champion.team, o.champion.id === o.userTeam));
    grid.append(col);
  });
  return wrap;
}

/** The bracket's champion: a flat team block (inset ring, the outline color's nickname), the You tag when his. */
function bracketChampion(id: TeamId, t: FranchiseTeam | undefined, mine: boolean): HTMLElement {
  return teamPlate(id, t?.nickname ?? id, "team-block br-champion", h("span", { class: "br-champion-label" }, "Champion", mine ? you() : null), h("span", { class: "fo-name" }, t?.nickname ?? id));
}

/**
 * After layout: the bracket's connectors as one SVG over the grid, 1 px hairlineStrong with square
 * corners, from each feeding game's outer edge out, along and into the game it feeds (A5).
 * `pageScale`: the page's scale k (phone layout spec, Decision 15); the rects are in window px, so
 * each offset is its distance over k.
 */
export function drawBracketLinks(root: ParentNode, pageScale = 1): void {
  const grid = root.querySelector<HTMLElement>(".bracket[data-links]");
  if (grid === null || typeof document.createElementNS !== "function") return;
  grid.querySelector(":scope > svg.br-links")?.remove();
  const links = JSON.parse(grid.dataset["links"] ?? "[]") as { from: string; to: string }[];
  if (links.length === 0) return;
  const box = grid.getBoundingClientRect();
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "br-links");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("width", String(Math.ceil(grid.scrollWidth)));
  svg.setAttribute("height", String(Math.ceil(grid.scrollHeight)));
  const px = (n: number): number => Math.round(n) + 0.5;
  for (const l of links) {
    const a = grid.querySelector<HTMLElement>(`#${l.from}`)?.getBoundingClientRect();
    const b = grid.querySelector<HTMLElement>(`#${l.to}`)?.getBoundingClientRect();
    if (a === undefined || b === undefined) continue;
    const ay = (a.top + a.height / 2 - box.top) / pageScale;
    const by = (b.top + b.height / 2 - box.top) / pageScale;
    const rightward = a.left < b.left;
    const sx = ((rightward ? a.right : a.left) - box.left) / pageScale;
    const ex = ((rightward ? b.left : b.right) - box.left) / pageScale;
    const mx = (sx + ex) / 2;
    const path = document.createElementNS(NS, "path");
    path.setAttribute("d", `M${px(sx)} ${px(ay)}H${px(mx)}V${px(by)}H${px(ex)}`);
    svg.append(path);
  }
  grid.prepend(svg);
}

/** F8 Bracket as a dense table (under 1100 px of frame, or at 150% text and up): one group per round, the same data. */
export function bracketTable(cols: readonly BracketColumn[], o: PickOpts & { readonly conferenceName: (id: string) => string; readonly champion?: { readonly id: TeamId } | null }): HTMLElement {
  const body = h("tbody", {});
  let i = 0;
  for (const c of cols) {
    body.append(group(c.conference === null ? c.name : `${c.name}, ${o.conferenceName(c.conference)}`, 5));
    for (const b of c.byes) body.append(h("tr", { class: "bye" }, teamCell(b.teamId, `${b.seed} ${o.nick(b.teamId)}`, b.teamId === o.userTeam, "td", fillOf(b.teamId, o.nick(b.teamId))), num(""), h("td", { class: "at" }, "bye"), h("td", {}, ""), num("")));
    for (const g of c.games) {
      const at = i++;
      const cellOf = (s: BracketGameText["top"]): HTMLElement[] => {
        if (s === null) return [h("td", { class: "team tbd" }, "To be decided"), num("")];
        const team = teamCell(s.teamId, `${s.seed} ${o.nick(s.teamId)}`, s.teamId === o.userTeam, "td", fillOf(s.teamId, o.nick(s.teamId)));
        if (s.won) team.classList.add("won");
        return [team, h("td", { class: `num${s.won ? " won" : ""}` }, s.score === null ? "" : String(s.score), s.won ? h("span", { class: "sr-only" }, " won") : null)];
      };
      body.append(line(`br-${at}`, at === o.sel, false, () => o.onRow(at), ...cellOf(g.top), h("td", { class: "at" }, "at"), ...cellOf(g.bottom)));
    }
  }
  // The champion: its own group line, then the team with its swatch (DESIGN.md Bracket).
  const champ = o.champion ?? null;
  if (champ !== null) body.append(group("Champion", 5), h("tr", { class: "champion" }, teamCell(champ.id, o.nick(champ.id), champ.id === o.userTeam), h("td", { colspan: "4" }, "")));
  return h("table", { class: "bracket-table dense roster", "aria-label": "Bracket" }, head([["Away", "team"], ["", "num"], ["", ""], ["Home", "team"], ["", "num"]]), body);
}

// ---------------------------------------------------------------- F11 week results

/** F11's sheet: one line per game (your game first, with the You tag): away, score, home, score, status. */
export function weekResultsTable(games: readonly WeekGame[], o: PickOpts & { readonly code?: (id: TeamId) => string | undefined; readonly results: ReadonlyMap<string, SeasonResult>; readonly status: (g: WeekGame) => string }): HTMLElement {
  const body = h(
    "tbody",
    {},
    ...games.map((g, i) => {
      const r = o.results.get(g.id) ?? null;
      const tie = r !== null && winnerOf(r) === "tie";
      const cells = gameCells(g, r, o.userTeam, o.nick, o.code);
      const status = tie && r !== null ? (r.overtime ? "Tie, OT" : "Tie") : o.status(g);
      // On a phone too narrow for the status column (.tight), only what the scores don't say stays: overtime, or a game that failed.
      const odd = r === null ? (status === "Couldn't finish" ? status : "") : r.overtime ? "Overtime" : "";
      if (odd !== "") cells[0]?.append(h("span", { class: "tight-status" }, odd));
      return line(`wr-${g.id}`, i === o.sel, g.home === o.userTeam || g.away === o.userTeam, () => o.onRow(i), ...cells, h("td", { class: "game-status" }, status));
    }),
  );
  return h("table", { class: "week-table results dense roster", "aria-label": "This week's games" }, head([["Away", "team"], ["", "num"], ["Home", "team"], ["", "num"], ["Status", "game-status"]]), body);
}

/** F11's progress bar under the header: the value in words beside it (spec F11, "a progress bar (value in words)"). */
export function progressBar(done: number, total: number, words: string): HTMLElement {
  const fill = h("span", { class: "bar-fill" });
  fill.style.width = `${total === 0 ? 100 : Math.round((done / total) * 100)}%`;
  return h("div", { class: "week-progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(total), "aria-valuenow": String(done), "aria-valuetext": words }, h("span", { class: "bar-track", "aria-hidden": "true" }, fill), h("span", { class: "note" }, words));
}

// ---------------------------------------------------------------- box score, champion

/** A franchise game's box score: the line score (byPeriod) and the Team tab's lines (FC1: no player lines, no drives). */
export function boxView(r: SeasonResult, heads: readonly string[], nick: (id: TeamId) => string): HTMLElement[] {
  const pad = (a: readonly number[]): number[] => heads.map((_, i) => a[i] ?? 0);
  // The matchup's colors, as the chart under it and the week results hero: one sheet never shows a team in two (chart spec decision 3).
  const inks = matchupInk(slotOf(nick(r.away), teamSlot(r.away)), slotOf(nick(r.home), teamSlot(r.home)));
  const lineRow = (side: "away" | "home"): HTMLElement => h("tr", {}, teamCell(r[side], nick(r[side]), false, "th", inks[side].fill, inks[side].ring), ...pad(r.box[side].byPeriod).map((n) => num(String(n))), h("td", { class: "num total" }, String(r.score[side])));
  const ls = h("table", { class: "line-score franchise-line", "aria-label": "Score by quarter" }, head([["", "team"], ...heads.map((x) => [x, "num"] as const), ["T", "num"]]), h("tbody", {}, lineRow("away"), lineRow("home")));
  const stats = h("table", { class: "box-team dense", "aria-label": "Team stats" }, head([["", ""], [nick(r.away), "num"], [nick(r.home), "num"]]), h("tbody", {}, ...boxLines(r.box).map(([label, a, b]) => h("tr", {}, h("th", { scope: "row" }, label), num(a), num(b)))));
  return [ls, stats];
}

/** F12's champion block: the flat team block full width, the nickname in type.faceoffName, the You tag when it is the user's. */
export function championBlock(t: FranchiseTeam | undefined, id: TeamId, mine: boolean): HTMLElement {
  return teamPlate(id, t?.nickname ?? id, "team-block champion-block", h("span", { class: "fo-city" }, t?.place ?? "", mine ? you() : null), h("span", { class: "fo-name" }, t?.nickname ?? id));
}
