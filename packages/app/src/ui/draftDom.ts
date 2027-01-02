// The draft room's parts as DOM (docs/specs/m4-franchise-screens.md F5, F5b, F5d, F6, F9): the
// draft bug, the tracker, the board, the detail pane, the ticker, the feed, the compare table, the
// recap and the franchise roster. Each builder takes the words and numbers draftRoom.ts derived from
// the worker's replies and returns elements; none decides anything or keeps state. Colors come from
// tokens (teamInk), sizes and motion from styles.css.

import type { AvailablePlayer, DraftPickEntry, DraftThemeId, DraftView, PlayerView, Position, PositionSummary, TeamId, TeamSummary } from "@clipboard-football/shared";
import { DRAFT_THEMES, evaluateThemeFit } from "@clipboard-football/shared/draft-themes";
import { bar, h, swatch } from "./dom";
import {
  BASE,
  DRAFT_POSITIONS,
  POSITION_GROUPS,
  RATING_ABBR,
  avg,
  linesUpIn,
  playerTier,
  positionNeeds,
  positionTitle,
  rankOf,
  ratingLabel,
  rosterImpactLine,
  rosterProgress,
  rowName,
  shortName,
  slotStrip,
  startersOpenText,
  themeFitLine,
  trackerRowName,
  useText,
  type BugText,
  type RecapRow,
} from "./draftRoom";
import { ordinal, teamSlot } from "./franchiseMenu";
import { darkTier, slotOf, teamInk, type TeamInk } from "./tokens";

/** A franchise team's own colors, whoever it plays (lists, drafts, trades, its own screens). */
export function ownInk(id: TeamId, nickname: string): TeamInk {
  return teamInk(slotOf(nickname, teamSlot(id)));
}

/** A team's fill from its id (Decision 12). */
export function fillOf(id: TeamId, nickname: string): string {
  return ownInk(id, nickname).fill;
}

/** A flat team block or plate: the team's fill, the tier's inset ring, text in the slot's outline color. */
export function teamPlate(id: TeamId, nickname: string, cls: string, ...children: (HTMLElement | string | null)[]): HTMLElement {
  const ink = ownInk(id, nickname);
  const el = h("div", { class: `${cls}${darkTier(ink.fill) ? " dark" : ""}` }, ...children);
  el.style.setProperty("--team-fill", ink.fill);
  el.style.color = ink.ring;
  return el;
}

const you = (): HTMLElement => h("span", { class: "you" }, "You");

/** The draft bug (A6): round, pick, the plate of the team on the clock, the user's next pick. Not focusable. */
export function draftBug(b: BugText, nickname: (id: TeamId) => string): HTMLElement {
  const plate =
    b.team === null
      ? h("div", { class: "cell dbug-plate empty" }, h("span", { class: "dbug-name" }, "Draft"))
      : teamPlate(b.team, nickname(b.team), "cell dbug-plate", h("span", { class: "dbug-name" }, nickname(b.team)), h("span", { class: "plate-sub" }, b.you ? you() : null, h("span", { class: "dbug-small strong" }, "ON THE CLOCK")));
  return h(
    "div",
    { class: "draft-bug", role: "img", "aria-label": `Round ${b.round}, pick ${b.pick} ${b.of}, ${b.team === null ? "" : `${nickname(b.team)} on the clock`}${b.you ? " (you)" : ""}. ${b.next}${b.nextSmall === "" ? "" : `, ${b.nextSmall}`}.` },
    h("div", { class: "cell dbug-seg" }, h("span", { class: "dbug-label" }, "RD"), h("span", { class: "dbug-num" }, b.round)),
    h("div", { class: "cell dbug-seg" }, h("span", { class: "dbug-label" }, "PICK"), h("span", { class: "dbug-num" }, b.pick), h("span", { class: "dbug-small dbug-of" }, b.of)),
    plate,
    h("div", { class: "cell dbug-seg dbug-next" }, h("span", { class: "dbug-label" }, b.next), b.nextSmall === "" ? null : h("span", { class: "dbug-small dbug-away" }, b.nextSmall)),
  );
}

/** The ticker (draft.ticker): one line of the most recent picks, newest at the left, whole entries only (CSS hides the ones that wrap). */
export function ticker(entries: readonly DraftPickEntry[], userTeam: TeamId, nickname: (id: TeamId) => string): HTMLElement {
  if (entries.length === 0) return h("p", { class: "draft-ticker soft" }, "No picks yet");
  return h(
    "p",
    { class: "draft-ticker", "aria-label": "Latest picks" },
    ...entries.map((e) => h("span", { class: "tick" }, `${e.overallPick} `, swatch(fillOf(e.teamId, nickname(e.teamId))), ` ${nickname(e.teamId)} `, e.teamId === userTeam ? you() : null, ` ${e.position} ${shortName(e.name)} ${e.overall}`)),
  );
}

/** One tracker row: position, starter/backup counts, the slot strip (A4), the starters' average. */
function trackerRow(s: PositionSummary, filtered: boolean, onClick: () => void): HTMLElement {
  const strip = slotStrip(s);
  const needs = positionNeeds(s);
  const cells = h("span", { class: "slot-strip", "aria-hidden": "true" });
  strip.cells.forEach((c, i) => {
    cells.append(
      c.overall === null
        ? h("span", { class: c.starting ? "slot open start" : "slot open" })
        : h("span", { class: c.starting ? "slot num start" : "slot num backup" }, String(c.overall)),
    );
    if (i === s.min - 1 && s.min < strip.cells.length) cells.append(h("span", { class: "slot-divider" }));
  });
  for (const x of strip.extra) cells.append(h("span", { class: "slot num extra" }, `+${x}`));
  const cls = [filtered ? "on" : "", needs.startersOpen > 0 ? "need-start" : needs.backupsOpen === 0 ? "pos-done" : "need-backup"].filter(Boolean).join(" ");
  const countEl =
    needs.backupsTotal > 0
      ? h(
          "td",
          { class: "mono tracker-counts", title: `Starters ${needs.startersFilled}/${needs.startersTotal}, Backups ${needs.backupsFilled}/${needs.backupsTotal}` },
          h("span", { class: needs.startersOpen > 0 ? "st-ct open" : "st-ct" }, `${needs.startersFilled}/${needs.startersTotal}`),
          h("span", { class: needs.startersOpen === 0 && needs.backupsOpen > 0 ? "bk-ct open" : "bk-ct" }, ` ${needs.backupsFilled}/${needs.backupsTotal}`),
        )
      : h(
          "td",
          { class: "mono tracker-counts", title: `Starters ${needs.startersFilled}/${needs.startersTotal}` },
          h("span", { class: needs.startersOpen > 0 ? "st-ct open" : "st-ct" }, `${needs.startersFilled}/${needs.startersTotal}`),
        );
  const tr = h(
    "tr",
    { class: cls, "aria-label": trackerRowName(s) },
    h("th", { scope: "row", class: "pos" }, s.position),
    countEl,
    h("td", { class: "strip-cell" }, cells),
    h("td", { class: "mono tracker-ovr" }, s.startersAverage === null ? "—" : s.startersAverage.toFixed(1)),
  );
  tr.addEventListener("click", onClick);
  return tr;
}

/** The tracker (draft.tracker): your team's averages with ranks, starter/backup progress, then the 11 position rows. Read only. */
export function tracker(o: { readonly summary: TeamSummary; readonly view: DraftView; readonly nickname: string; readonly teams: number; readonly tab: string; readonly compact: boolean; readonly onPosition: (p: Position) => void }): HTMLElement {
  const { summary: s, view } = o;
  const a = s.averages;
  const r = s.ranks;
  const prog = rosterProgress(s);
  const table = h(
    "table",
    { class: "tracker-table", "aria-label": "Your roster by position" },
    h(
      "colgroup",
      {},
      h("col", { class: "col-pos" }),
      h("col", { class: "col-cnt" }),
      h("col", { class: "col-slots" }),
      h("col", { class: "col-ovr" }),
    ),
  );
  POSITION_GROUPS.forEach((g, gi) => {
    const body = h("tbody", { class: gi > 0 ? "unit-gap" : "" });
    for (const p of g) body.append(trackerRow(s.positions[p], o.tab === p, () => o.onPosition(p)));
    table.append(body);
  });
  // Display type only for the nickname and a number; a missing average is words, every rank type.note.
  const avgLabel = `Team average, the average of your projected starters: ${a.team === null ? "none yet" : a.team.toFixed(1)}${r.team === null ? "" : `, ${rankOf(r.team, o.teams)}`}`;
  const avgParts = (cls: string): (HTMLElement | null)[] =>
    a.team === null ? [h("span", { class: "note" }, "No average yet")] : [h("span", { class: cls }, a.team.toFixed(1)), r.team === null ? null : h("span", { class: "note" }, rankOf(r.team, o.teams))];
  const unit = (label: string, v: number | null, rank: number | null): HTMLElement => h("span", { class: "tracker-unit" }, v === null ? `${label} —` : `${label} ${v.toFixed(1)}${rank === null ? "" : ` ${ordinal(rank)}`}`);
  const units = h("p", { class: "note tracker-units" }, unit("Off", a.offense, r.offense), unit("Def", a.defense, r.defense), unit("ST", a.specialTeams, r.specialTeams));
  const head = o.compact
    ? [h("p", { class: "tracker-head-line", "aria-label": `${o.nickname}. ${avgLabel}` }, h("span", { class: "tracker-name" }, o.nickname), ...avgParts("big-num mid")), units]
    : [h("p", { class: "section-label" }, "Your team"), h("p", { class: "tracker-name" }, o.nickname), h("p", { class: "tracker-head-line tracker-avg", "aria-label": avgLabel }, ...avgParts("big-num")), units];
  const phaseSummary = h(
    "p",
    { class: "small tracker-progress" },
    `${view.userPicksMade} of ${view.userPicksTotal} picks · `,
    h("span", { class: prog.startersOpen > 0 ? "phase-active" : "phase-done" }, `St ${prog.startersFilled}/${prog.startersTotal}`),
    " · ",
    h("span", { class: prog.startersOpen === 0 && prog.backupsOpen > 0 ? "phase-active" : "" }, `Bk ${prog.backupsFilled}/${prog.backupsTotal}`),
  );
  const urgentOpen = view.user.mustFill.length > 0 && view.user.mustFill.length <= 5;
  const openLine = prog.startersOpen === 0 && prog.backupsOpen > 0
    ? h("p", { class: "small tracker-open" }, `All starters filled · Backups open: ${prog.backupsOpen}`)
    : h("p", { class: urgentOpen ? "small tracker-open urgent" : "small tracker-open" }, startersOpenText(view.user));
  const colsHead = h(
    "div",
    { class: "tracker-cols-head small", "aria-hidden": "true" },
    h("span", { class: "th-pos" }, "Pos"),
    h("span", { class: "th-cnt" }, "St · Bk"),
    h("span", { class: "th-slots" }, "Starters | Backups"),
    h("span", { class: "th-ovr" }, "OVR"),
  );
  return h(
    "section",
    { class: `draft-tracker phase-${prog.phase}`, "aria-label": "Your team" },
    ...head,
    phaseSummary,
    openLine,
    h("hr", { class: "hairline" }),
    colsHead,
    table,
  );
}

/** Compact Team OVR & Starter/Backup needs bar for narrow/short windows and phones, with a toggle for the full tracker drawer. */
export function needsSummaryBar(o: {
  readonly summary: TeamSummary;
  readonly teams: number;
  readonly open: boolean;
  readonly onToggle: () => void;
}): HTMLElement {
  const { summary: s, teams, open, onToggle } = o;
  const a = s.averages;
  const r = s.ranks;
  const prog = rosterProgress(s);
  const ovrText = a.team === null ? "OVR —" : `OVR ${a.team.toFixed(1)}${r.team === null ? "" : ` (${ordinal(r.team)})`}`;
  const btn = h(
    "button",
    { class: "legend-key needs-toggle", type: "button", "data-act": "needs", "aria-expanded": open ? "true" : "false", "aria-label": open ? "Hide team needs" : "Show team needs and roster" },
    h("span", { class: "chip-label" }, open ? "Hide needs" : "Needs"),
  );
  btn.addEventListener("click", onToggle);
  return h(
    "div",
    { class: "draft-needs-bar", "aria-label": `Your team: ${ovrText}, starters ${prog.startersFilled} of ${prog.startersTotal}, backups ${prog.backupsFilled} of ${prog.backupsTotal}, of ${teams} teams` },
    h(
      "div",
      { class: "needs-bar-metrics small" },
      h("span", { class: "needs-ovr" }, ovrText),
      h("span", { class: "needs-units" }, `Off ${avg(a.offense, "—")} · Def ${avg(a.defense, "—")} · ST ${avg(a.specialTeams, "—")}`),
      h("span", { class: "needs-counts" }, `Starters ${prog.startersFilled}/${prog.startersTotal} · Backups ${prog.backupsFilled}/${prog.backupsTotal}`),
    ),
    btn,
  );
}

/** Draft theme toggle strip: multi-select team-building priorities that guide auto-pick, auto-draft, and board fit cues. */
export function themeBar(o: {
  readonly active: readonly DraftThemeId[];
  readonly sortByTheme: boolean;
  readonly onToggle: (id: DraftThemeId) => void;
  readonly onSortFit: () => void;
  readonly onClear: () => void;
}): HTMLElement {
  const on = new Set(o.active);
  const group = h("div", { class: "draft-themes", role: "group", "aria-label": "Draft themes" }, h("span", { class: "small draft-themes-label" }, "Themes"));
  for (const theme of DRAFT_THEMES) {
    const active = on.has(theme.id);
    const btn = h(
      "button",
      {
        class: active ? "theme-chip on" : "theme-chip",
        type: "button",
        "data-theme": theme.id,
        "aria-pressed": active ? "true" : "false",
        title: theme.description,
      },
      active ? h("span", { class: "theme-mark", "aria-hidden": "true" }, "✓") : null,
      theme.label,
    );
    btn.addEventListener("click", () => o.onToggle(theme.id));
    group.append(btn);
  }
  if (o.active.length > 0) {
    const sortBtn = h(
      "button",
      {
        class: o.sortByTheme ? "theme-chip theme-sort on" : "theme-chip theme-sort",
        type: "button",
        "data-theme-action": "sort",
        "aria-pressed": o.sortByTheme ? "true" : "false",
        title: "Sort the draft board by active theme fit",
      },
      o.sortByTheme ? h("span", { class: "theme-mark", "aria-hidden": "true" }, "✓") : null,
      "Sort: Fit",
    );
    sortBtn.addEventListener("click", o.onSortFit);
    const clearBtn = h(
      "button",
      {
        class: "theme-chip theme-clear",
        type: "button",
        "data-theme-action": "clear",
        "aria-label": "Clear draft themes",
      },
      "Clear",
    );
    clearBtn.addEventListener("click", o.onClear);
    group.append(sortBtn, clearBtn);
  }
  return group;
}

/** The tab strip (A3, hud.tabs): one control, one tab stop; the selected tab has the select fill. */
export function tabStrip(tabs: readonly { readonly label: string; readonly name: string }[], sel: number, label: string, onClick: (i: number) => void): HTMLElement {
  const strip = h("div", { class: "tabs", role: "tablist", "aria-label": label });
  tabs.forEach((t, i) => {
    const b = h("button", { class: i === sel ? "tab sel" : "tab", role: "tab", "aria-selected": i === sel ? "true" : "false", tabindex: i === sel ? "0" : "-1", "aria-label": t.name, type: "button" }, t.label);
    b.addEventListener("click", () => onClick(i));
    strip.append(b);
  });
  return strip;
}

/** The target mark (A8): a filled diamond, always with the word. */
export function targetMark(): HTMLElement {
  return h("span", { class: "target-mark" }, h("span", { class: "diamond", "aria-hidden": "true" }), "Target");
}

/**
 * The board's table (dense table, A2): rank, the target diamond, name, Pos (All and Targets only),
 * OVR, the rating columns, Use. Rows carry their accessible name; off rows are drawn as Rows, Off.
 */
export function boardTable(o: {
  readonly rows: readonly AvailablePlayer[];
  readonly columns: readonly string[];
  readonly showPos: boolean;
  readonly sortBy: string;
  readonly targets: ReadonlySet<string>;
  readonly themes?: readonly DraftThemeId[];
  /** mouseenter (a hover, unless a key came after the pointer's last move). */
  readonly onRow: (i: number) => void;
  /** A real pointer move over the row, or a click: it takes the highlight. */
  readonly onMove: (i: number, e: PointerEvent | null) => void;
  readonly onDraft: (i: number) => void;
  readonly onSort: (key: string) => void;
}): { readonly table: HTMLElement; readonly rows: readonly HTMLElement[] } {
  const head = h("tr", {});
  const th = (key: string | null, text: string, cls: string, title?: string): HTMLElement => {
    const el = h("th", { scope: "col", class: `${cls}${key !== null && key === o.sortBy ? " sorted" : ""}`, ...(title === undefined ? {} : { title }) }, text);
    if (key !== null) el.addEventListener("click", () => o.onSort(key));
    return el;
  };
  head.append(th(null, "#", "num rank-col"), th(null, "", "mark"), th(null, "Name", "name"));
  if (o.showPos) head.append(th(null, "Pos", "pos"));
  head.append(th("overall", "OVR", "num ovr-col", "Overall"));
  for (const c of o.columns) head.append(th(c, RATING_ABBR[c] ?? c, "num stat-col", ratingLabel(c)));
  head.append(th(null, "Use", "use"));
  const body = h("tbody", {});
  const hasThemes = o.themes !== undefined && o.themes.length > 0;
  const rows = o.rows.map((p, i) => {
    const target = o.targets.has(p.id);
    const fit = hasThemes ? evaluateThemeFit(p, o.themes) : null;
    const fitTitle = fit === null ? "" : (themeFitLine(fit) ?? "");
    const useClass = !p.legal ? "use use-off" : `use use-${p.use}`;
    const ovrCls = `num ovr-col${o.sortBy === "overall" ? " sorted-col" : ""}${p.overall >= 90 ? " ovr-elite" : ""}`;
    const ovrCell =
      p.overall >= 90
        ? h("td", { class: ovrCls }, h("span", { class: "elite-star", "aria-hidden": "true" }, "★"), String(p.overall))
        : h("td", { class: ovrCls }, String(p.overall));
    const rowCls = [p.legal ? "" : "off", fit === null ? "" : "theme-fit"].filter(Boolean).join(" ");
    const tr = h(
      "tr",
      { id: `board-${p.id}`, class: rowCls, role: "row", "aria-label": rowName(p, target, fit) },
      h("td", { class: "num rank-col" }, String(i + 1)),
      // A8: the diamond always with the word, in the row.
      h("td", { class: "mark" }, target ? targetMark() : null),
      h("td", { class: "name" }, shortName(p.name), fit === null ? null : h("span", { class: fit.strong ? "theme-fit-tag strong" : "theme-fit-tag", title: fitTitle }, "Fit")),
      o.showPos ? h("td", { class: "pos" }, p.position) : null,
      ovrCell,
      ...o.columns.map((c) => h("td", { class: `num stat-col${c === o.sortBy ? " sorted-col" : ""}` }, String((p.ratings as Readonly<Record<string, number>>)[c] ?? p.skills[c] ?? ""))),
      h("td", { class: useClass }, useText(p)),
    );
    tr.addEventListener("mouseenter", () => o.onRow(i));
    tr.addEventListener("pointermove", (e) => o.onMove(i, e as PointerEvent));
    tr.addEventListener("click", () => o.onMove(i, null));
    tr.addEventListener("dblclick", () => o.onDraft(i));
    body.append(tr);
    return tr;
  });
  const table = h("table", { class: "board-table dense roster", role: "grid", "aria-label": "Available players" }, h("thead", {}, head), body);
  return { table, rows };
}

/** The detail pane (draft.detail): the player card's content on the stage. No league rating ranks (Decision 13). */
export function detailPane(o: {
  readonly p: AvailablePlayer;
  readonly view: DraftView;
  readonly target: boolean;
  readonly skills: readonly string[];
  readonly personnel: Parameters<typeof linesUpIn>[2] | null;
  readonly posSummary?: PositionSummary | undefined;
  readonly themes?: readonly DraftThemeId[] | undefined;
}): HTMLElement {
  const p = o.p;
  const left = o.view.user.positions[p.position].available;
  const ratings = p.ratings as Readonly<Record<string, number>>;
  const lines = o.personnel === null ? null : linesUpIn(p.position, p.depthRank, o.personnel);
  const tier = playerTier(p.overall);
  const impact = o.posSummary === undefined ? null : rosterImpactLine(p, o.posSummary);
  const themeLine = o.themes === undefined || o.themes.length === 0 ? null : themeFitLine(evaluateThemeFit(p, o.themes));
  const ratedBar = (k: string, v: number): HTMLElement => {
    const el = bar(ratingLabel(k), v, v / 100);
    if (v >= 90) el.classList.add("elite");
    return el;
  };
  const skillBars = o.skills.map((k) => ratedBar(k, p.skills[k] ?? 0));
  const baseBars = BASE.map((k) => ratedBar(k, ratings[k] ?? 0));
  const footParts = [`Would be your ${ordinal(p.depthRank)} ${p.position}.`, ...(lines === null ? [] : [lines])];
  return h(
    "section",
    { class: "draft-detail", "aria-label": `${p.name}, ${positionTitle(p.position).toLowerCase()}` },
    h("p", { class: "section-label" }, positionTitle(p.position)),
    h("h2", { class: "detail-name" }, p.name),
    h(
      "p",
      { class: "detail-ovr" },
      h("span", { class: "big-num" }, String(p.overall)),
      " ",
      h("span", { class: "note" }, `Overall · ${tier}`),
      o.target ? targetMark() : null,
    ),
    h("p", { class: "small detail-rank" }, `${ordinal(p.positionRank)} of ${left} ${p.position} left`),
    impact === null ? null : h("p", { class: "small detail-fit" }, impact),
    themeLine === null ? null : h("p", { class: "small detail-theme" }, themeLine),
    skillBars.length === 0 ? null : h("div", { class: "detail-group detail-skills" }, h("p", { class: "small detail-group-label" }, "Position skills"), ...skillBars),
    h("hr", { class: "hairline" }),
    h("div", { class: "detail-group detail-base" }, h("p", { class: "small detail-group-label" }, "Base ratings"), ...baseBars),
    h("p", { class: "small detail-foot" }, footParts.join(" ")),
  );
}

/** The Picks in feed (F5b): the picks revealed so far, newest on top. Read only. */
export function feedTable(picks: readonly DraftPickEntry[], o: { readonly userTeam: TeamId; readonly targets: ReadonlySet<string>; readonly nickname: (id: TeamId) => string }): HTMLElement {
  const body = h("tbody", {});
  for (const e of [...picks].reverse()) {
    body.append(
      h(
        "tr",
        { class: e.teamId === o.userTeam ? "mine" : "" },
        h("td", { class: "num" }, String(e.overallPick)),
        h("td", { class: "team" }, swatch(fillOf(e.teamId, o.nickname(e.teamId))), ` ${o.nickname(e.teamId)}`, e.teamId === o.userTeam ? you() : null),
        h("td", { class: "pos" }, e.position),
        h("td", { class: "name" }, e.name, o.targets.has(e.playerId) ? targetMark() : null),
        h("td", { class: "num" }, String(e.overall)),
      ),
    );
  }
  return h("table", { class: "feed-table dense", "aria-label": "Picks since yours" }, body);
}

/** F5d's right side: your team and the highlighted one, one line per position (count of target, starters' average); the higher average in weight 600 and words. */
export function compareSide(mine: TeamSummary, other: TeamSummary | null, names: { readonly mine: string; readonly other: string }, teams: number): HTMLElement {
  // Each team has two headed columns, Count and Avg, with its name spanning both (A2: a heading over its columns).
  const names2 = h("tr", {}, h("th", { scope: "col" }, ""), h("th", { scope: "colgroup", colspan: "2", class: "team" }, h("span", { class: "you" }, "You"), ` ${names.mine}`), other === null ? null : h("th", { scope: "colgroup", colspan: "2", class: "team" }, names.other));
  const sub = (): HTMLElement[] => [h("th", { scope: "col", class: "num" }, "Count"), h("th", { scope: "col", class: "num" }, "Avg")];
  const head = h("tr", {}, h("th", { scope: "col" }, ""), ...sub(), ...(other === null ? [] : sub()));
  const line = (label: string, a: { c: string; v: number | null }, b: { c: string; v: number | null } | null, rank?: [number | null, number | null]): HTMLElement => {
    const win = b === null ? null : a.v === b.v ? "level" : a.v === null ? "b" : b.v === null ? "a" : a.v > b.v ? "a" : "b";
    const cell = (x: { c: string; v: number | null }, side: "a" | "b", r: number | null | undefined): HTMLElement[] => [
      h("td", { class: "num" }, x.c),
      h("td", { class: `num${win === side ? " higher" : ""}` }, x.v === null ? "" : x.v.toFixed(1), r === undefined || r === null ? "" : ` ${ordinal(r)}`, win === side ? h("span", { class: "sr-only" }, " higher") : win === "level" && x.v !== null ? h("span", { class: "sr-only" }, " level") : null),
    ];
    return h("tr", {}, h("th", { scope: "row" }, label), ...cell(a, "a", rank?.[0]), ...(b === null ? [] : cell(b, "b", rank?.[1])));
  };
  const body = h("tbody", {}, line("Avg", { c: "", v: mine.averages.team }, other === null ? null : { c: "", v: other.averages.team }, [mine.ranks.team, other?.ranks.team ?? null]));
  for (const p of DRAFT_POSITIONS) {
    const a = mine.positions[p];
    const b = other?.positions[p] ?? null;
    body.append(line(p, { c: `${a.count}/${a.target}`, v: a.startersAverage }, b === null ? null : { c: `${b.count}/${b.target}`, v: b.startersAverage }));
  }
  return h("table", { class: "compare-side dense", "aria-label": `Your team against ${other === null ? "itself" : names.other}, of ${teams} teams` }, h("thead", {}, names2, head), body);
}

/** F5d's and the Teams tab's table: rank, swatch and nickname (You tag), Picks, Avg, Off, Def, ST. */
export function compareTable(order: readonly TeamSummary[], o: { readonly sel: number; readonly userTeam: TeamId; readonly nickname: (id: TeamId) => string; readonly onRow: (i: number) => void; readonly keep?: readonly ("offense" | "defense" | "specialTeams")[] }): { readonly table: HTMLElement; readonly rows: readonly HTMLElement[] } {
  // At large text the list keeps #, Team, Picks, Avg and the sorted unit column (`keep`); the sorted column is never dropped.
  const units = (["offense", "defense", "specialTeams"] as const).filter((u) => o.keep === undefined || o.keep.includes(u));
  const cell = (v: number | null): HTMLElement => h("td", { class: "num" }, v === null ? "-" : v.toFixed(1));
  const body = h("tbody", {});
  const rows = order.map((s, i) => {
    const mine = s.teamId === o.userTeam;
    const tr = h(
      "tr",
      { id: `cmp-${s.teamId}`, class: `${i === o.sel ? "sel" : ""}${mine ? " mine" : ""}`, "aria-selected": i === o.sel ? "true" : "false" },
      h("td", { class: "num" }, String(i + 1)),
      h("td", { class: "team" }, swatch(fillOf(s.teamId, o.nickname(s.teamId))), ` ${o.nickname(s.teamId)}`, mine ? you() : null),
      h("td", { class: "num" }, String(s.playerCount)),
      cell(s.averages.team),
      ...units.map((u) => cell(s.averages[u])),
    );
    tr.addEventListener("click", () => o.onRow(i));
    body.append(tr);
    return tr;
  });
  const label: Readonly<Record<string, string>> = { offense: "Off", defense: "Def", specialTeams: "ST" };
  const head = h("tr", {}, ...[["#", "num"], ["Team", "team"], ["Picks", "num"], ["Avg", "num"], ...units.map((u) => [label[u] as string, "num"])].map(([c, cls]) => h("th", { scope: "col", class: cls as string }, c as string)));
  return { table: h("table", { class: "compare-table dense roster", "aria-label": "Teams" }, h("thead", {}, head), body), rows };
}

/** F6's unit rows: the value in display 28, the rank, a rating bar (never team color). */
export function recapUnits(s: TeamSummary, teams: number): HTMLElement {
  const unit = (label: string, v: number | null, r: number | null): HTMLElement =>
    h("div", { class: "recap-unit" }, h("span", { class: "recap-unit-label" }, label), h("span", { class: "recap-unit-value" }, avg(v, "none")), h("span", { class: "note" }, rankOf(r, teams)), h("span", { class: "recap-bar" }, bar(label, v === null ? 0 : Math.round(v), (v ?? 0) / 100)));
  return h("div", { class: "recap-units" }, unit("Offense", s.averages.offense, s.ranks.offense), unit("Defense", s.averages.defense, s.ranks.defense), unit("Special teams", s.averages.specialTeams, s.ranks.specialTeams));
}

/** F6's position table (the one sheet): Pos, Starters, Avg, Rank, Depth. */
export function recapTable(rows: readonly RecapRow[], teams: number): HTMLElement {
  const head = h("tr", {}, ...[["Pos", ""], ["Starters", "list"], ["Avg", "num"], ["Rank", "num"], ["Depth", "list"]].map(([c, cls]) => h("th", { scope: "col", class: cls as string }, c as string)));
  return h(
    "table",
    { class: "recap-table dense", "aria-label": "Your roster by position" },
    h("thead", {}, head),
    h("tbody", {}, ...rows.map((r) => h("tr", {}, h("th", { scope: "row" }, r.position), h("td", { class: "mono list" }, r.starters.join(" ")), h("td", { class: "num" }, avg(r.average, "")), h("td", { class: "num" }, r.rank === null ? "" : ordinal(r.rank), h("span", { class: "sr-only" }, r.rank === null ? "" : ` of ${teams}`)), h("td", { class: "mono list" }, r.depth.join(" "))))),
  );
}

/** One roster line. `snaps`: the Snaps cell (M5), its column drawn only with `RosterTableOptions.snaps`; `yours`: the position is in the user's order, said on this line. */
export interface RosterLine {
  readonly p: PlayerView;
  readonly depth: string;
  readonly skills: string;
  readonly snaps?: string;
  readonly yours?: boolean;
}

/**
 * F9's table: Pos, Depth, #, Name, OVR, Snaps (M5), SPD, STR, AGI, AWR, Skills (dropped when narrow or
 * at large text by CSS classes; on a phone denseTable.ts drops what doesn't fit, Depth, Name,
 * OVR and Snaps last).
 */
export function rosterTable(lines: readonly RosterLine[], o: { readonly snaps?: boolean; readonly sel: number; readonly label: string; readonly onRow: (i: number, e?: MouseEvent) => void; readonly guy?: string }): { readonly table: HTMLElement; readonly rows: readonly HTMLElement[] } {
  const head = h("tr", {}, ...[["Pos", ""], ["Depth", ""], ["#", "num"], ["Name", ""], ["OVR", "num"], ...(o.snaps === true ? [["Snaps", "num"]] : []), ["SPD", "num base"], ["STR", "num base"], ["AGI", "num base"], ["AWR", "num base"], ["Skills", "skills"]].map(([c, cls]) => h("th", { scope: "col", class: cls as string }, c as string)));
  const body = h("tbody", {});
  const rows = lines.map((l, i) => {
    const r = l.p.ratings as Readonly<Record<string, number>>;
    const tr = h(
      "tr",
      { id: `fr-${l.p.id}`, class: i === o.sel ? "sel" : "", "aria-selected": i === o.sel ? "true" : "false" },
      h("td", {}, l.p.position),
      h("td", { class: "depth" }, l.depth, l.yours === true ? h("span", { class: "guy-tag" }, " Your order") : null),
      h("td", { class: "num jersey" }, l.p.number === null ? "" : String(l.p.number)),
      h("td", { class: "name" }, shortName(l.p.name), l.p.id === o.guy ? h("span", { class: "guy-tag" }, " Your guy") : null),
      h("td", { class: "num" }, String(l.p.overall)),
      o.snaps === true ? h("td", { class: "num" }, l.snaps ?? "") : null,
      ...BASE.map((k) => h("td", { class: "num base" }, String(r[k] ?? ""))),
      h("td", { class: "skills" }, l.skills),
    );
    tr.addEventListener("click", (e) => o.onRow(i, e));
    body.append(tr);
    return tr;
  });
  return { table: h("table", { class: `franchise-roster dense roster${o.snaps === true ? " roster-snaps" : ""}`, "aria-label": o.label }, h("thead", {}, head), body), rows };
}
