// The choices on every screen that isn't a call menu, as data (the call menus are menu.ts). The
// view draws the body; these rows are the screen's choices, so one test can count every screen
// against the seven-choice cap (spec F3). A scrollable table counts as one choice (lead).

import type { OrderKeys } from "./lineup";
import type { SavePeek } from "../engine/protocol";
import { ordinal } from "./franchiseMenu";
import { backupRow, loadRow } from "./backupText";
import { DEFAULT_LABEL_CONTENT, DEFAULT_SETTINGS } from "./storage";
import type { StretchKind } from "./stretch";
import { clockText, periodText } from "./text";
import type { MatchupSwatches } from "./tokens";

export interface ScreenRow {
  /** The key that picks it: "1".."7", "T", "Esc", "Space", "Enter", "Left", "Right". */
  readonly key: string;
  readonly label: string;
  readonly on: boolean;
  readonly reason?: string;
  readonly note?: string;
  /**
   * The two team swatches of a mini bug note (Continue on the main menu, booth spec Decision 10):
   * the note's first group takes the away fill, its second the home fill.
   */
  readonly swatches?: MatchupSwatches;
  /** One team's 12 px swatch before the note (the new franchise setup's Your team row), its name always beside it. */
  readonly swatch?: string;
  readonly action: string;
}

export interface ScreenModel {
  readonly id: string;
  readonly title: string;
  readonly rows: readonly ScreenRow[];
  /** Plain lines shown above the rows (not choices). */
  readonly lines?: readonly string[];
  /** Body sentences the view draws above the rows in body type (not choices): F2c's what-is-lost line. */
  readonly body?: readonly string[];
}

const row = (key: string, label: string, action: string, extra: Partial<ScreenRow> = {}): ScreenRow => ({ key, label, on: true, action, ...extra });

export type ScreenPick = { readonly t: "act"; readonly row: ScreenRow } | { readonly t: "reason"; readonly text: string } | { readonly t: "none" };

/** What a key, Enter or a click does on a screen: an off row gives only its reason, a key with no row does nothing. */
export function pickRow(model: ScreenModel | null | undefined, key: string): ScreenPick {
  const r = model?.rows.find((x) => x.key === key);
  if (r === undefined) return { t: "none" };
  if (!r.on) return { t: "reason", text: r.reason === undefined ? "Not available." : `${r.label}: ${r.reason}.` };
  return { t: "act", row: r };
}

/**
 * Continue's mini bug note (docs/specs/m2-main-menu-booth.md, Decision 10): the away nickname and
 * score, the home nickname and score, then the bug's own game segment: the period and clock,
 * "Final", or "Coin toss" before the opening toss is settled. "Lanterns 7, Herons 10, 2nd 14:53".
 * `teamsOnly` leaves the score and clock out (Open 2's fallback).
 */
export function continueNote(p: SavePeek, teamsOnly = false): string {
  if (teamsOnly) return `${p.away.nickname}, ${p.home.nickname}`;
  return [`${p.away.nickname} ${p.score.away}`, `${p.home.nickname} ${p.score.home}`, p.started === false ? "Coin toss" : p.final ? "Final" : `${periodText(p.period, p.regulation)} ${clockText(p.clock)}`].join(", ");
}

/** The main menu's Franchise row (docs/specs/m4-franchise-screens.md, F1). */
export interface FranchiseRowState {
  /** The save check hasn't resolved: the row stays on, its note says so. */
  readonly checking?: boolean;
  /** Where the stored franchise stands ("Herons, draft, round 12"); none without a franchise. */
  readonly note?: string;
  /** Franchise data failed to load: the row is off with this reason. */
  readonly off?: string;
}

/** Quick play's note with a saved game (usability pass U9); without one the main menu holds its room with an invisible copy. */
export const QUICK_PLAY_SAVE_NOTE = "replaces your saved game";

/**
 * The browser failed to read a save: there may be one, so the menu never says there is none. The
 * action comes first, because the Franchise row's reason is one line, cut where it doesn't fit.
 */
export const SAVE_UNREAD = "reload to check for a save";
export const QUICK_PLAY_UNREAD_NOTE = "replaces any saved game";

/**
 * The main menu (docs/specs/m2-main-menu.md, decision 3, amended by docs/specs/m4-franchise-screens.md
 * F1): Quick play, Continue, Franchise, Settings, Controls. The three play rows sit together.
 * Quick play starts a random matchup at once; the pregame screen is out of the flow for now.
 * Continue is off while the save check runs ("checking"), with no save, or with storage blocked.
 * With a save the worker could read, Continue carries `continueNote` and the two team `swatches`
 * (booth spec Decision 10); otherwise it has no note. Franchise is on unless its data failed to load
 * (it can always start a new franchise), with the stored franchise's status as its note.
 */
export function titleScreen(o: {
  readonly hasSave: boolean;
  /** The save couldn't be read, so whether there is one isn't known. */
  readonly unread?: boolean;
  readonly storage: boolean;
  readonly checking?: boolean;
  readonly continueNote?: string;
  readonly swatches?: MatchupSwatches;
  readonly franchise?: FranchiseRowState;
}): ScreenModel {
  const reason = !o.storage ? "saves aren't available in this browser window" : o.checking === true ? "checking for a saved game" : o.unread === true ? SAVE_UNREAD : "no saved game";
  const can = o.hasSave && o.storage && o.checking !== true;
  const note = o.continueNote === undefined || o.continueNote === "" ? {} : { note: o.continueNote, ...(o.swatches === undefined ? {} : { swatches: o.swatches }) };
  const f = o.franchise ?? {};
  const fNote = f.checking === true ? "checking for a saved franchise" : f.note;
  return {
    id: "title",
    title: "Clipboard Football",
    // A new game replaces the autosave: say so once, as a note, not a confirm step (usability pass U9).
    rows: [
      row("1", "Quick play", "newGame", o.hasSave && o.storage ? { note: QUICK_PLAY_SAVE_NOTE } : o.unread === true && o.storage ? { note: QUICK_PLAY_UNREAD_NOTE } : {}),
      can ? row("2", "Continue", "continue", note) : row("2", "Continue", "continue", { on: false, reason }),
      f.off !== undefined ? row("3", "Franchise", "franchise", { on: false, reason: f.off }) : row("3", "Franchise", "franchise", fNote === undefined || fNote === "" ? {} : { note: fNote }),
      row("4", "Settings", "settings"),
      row("5", "Controls", "controls"),
    ],
  };
}

/**
 * Where the main menu's highlight opens: the row of the save written last when it is on (F1, FR2;
 * `prefer`), else Continue when it is on, else Quick play (decision 4).
 */
export function openingHighlight(m: ScreenModel, prefer?: "continue" | "franchise" | null): number {
  if (prefer === "franchise") {
    const f = m.rows.findIndex((r) => r.action === "franchise" && r.on);
    if (f >= 0) return f;
  }
  const i = m.rows.findIndex((r) => r.action === "continue" && r.on);
  return i < 0 ? 0 : i;
}

// ---------------------------------------------------------------- Franchise mode, slice 1 (F2 to F4)

/** F2. Franchise entry, shown only when a franchise exists: Continue, New franchise (via F2c), Back up, Load, Esc. `loadOff`: why Load is off. */
export function franchiseEntryScreen(o: { readonly note?: string; readonly nickname: string; readonly seed: number; readonly loadOff?: string | null }): ScreenModel {
  return {
    id: "franchise",
    title: "Franchise",
    rows: [
      row("1", "Continue", "franchiseContinue", o.note === undefined || o.note === "" ? {} : { note: o.note }),
      row("2", "New franchise", "franchiseReplace", { note: `replaces the ${o.nickname} franchise` }),
      backupRow("3"),
      loadRow("4", o.loadOff),
      row("Esc", "Back", "back"),
    ],
  };
}

/** F2's seed line under the rows ("Seed", not "League seed": C6). */
export function franchiseSeedLine(seed: number): string {
  return `Seed ${seed}.`;
}

/** F2c. Replace confirm: one body line with what is lost; the highlight opens on Esc Back (FR3). */
export function franchiseReplaceScreen(o: { readonly nickname: string; readonly body: string }): ScreenModel {
  return { id: "franchiseReplace", title: `Replace the ${o.nickname} franchise?`, body: [o.body], rows: [row("1", "Replace and start new", "franchiseNew"), row("Esc", "Back", "back")] };
}

/** A stored franchise that won't open (the worker's loadError): New franchise, Back up, Load, Esc Main menu. It opens on Back up. */
export function franchiseSaveErrorScreen(reason: "unknownVersion" | "damaged", loadOff?: string | null): ScreenModel {
  return { id: `franchiseSave-${reason}`, title: "Saved franchise", rows: [row("1", "New franchise", "franchiseNew"), backupRow("2"), loadRow("3", loadOff), row("Esc", "Main menu", "title")] };
}

export type DraftSlotChoice = number | "random";

/**
 * F3. New franchise setup: Your team, Draft position, Seed, Start the draft, Load a backup, Esc. Only Start changes
 * a save. Start is off until the league for the seed has arrived (or while it is being built).
 */
export function newFranchiseScreen(o: { readonly team: string | null; readonly swatch?: string; readonly slot: DraftSlotChoice; readonly seed: number; readonly ready: boolean; readonly building?: boolean; readonly loadOff?: string | null; readonly touch?: boolean }): ScreenModel {
  const teamNote = o.team === null ? {} : { note: o.team, ...(o.swatch === undefined ? {} : { swatch: o.swatch }) };
  return {
    id: "franchiseNew",
    title: "New franchise",
    rows: [
      o.ready ? row("1", "Your team", "franchiseTeam", teamNote) : row("1", "Your team", "franchiseTeam", { on: false, reason: "loading the league" }),
      row("2", "Draft position", "draftSlot", { note: o.slot === "random" ? "Random" : ordinal(o.slot) }),
      row("3", "Seed", "franchiseSeed", { note: `${o.seed}, ${o.touch === true ? "tap for" : "Enter draws"} a new one` }),
      o.building === true
        ? row("4", "Start the draft", "startDraft", { on: false, reason: "building the league" })
        : o.ready
          ? row("4", "Start the draft", "startDraft")
          : row("4", "Start the draft", "startDraft", { on: false, reason: "loading the league" }),
      loadRow("5", o.building === true ? "building the league" : o.loadOff, "from another browser or device"),
      row("Esc", "Back", "back"),
    ],
  };
}

/** F4. Pick your team: the list (Enter picks and returns to F3 unsaved) and Esc. */
export function pickTeamScreen(o: { readonly empty: boolean }): ScreenModel {
  return {
    id: "franchiseTeam",
    title: "Pick your team",
    rows: [o.empty ? row("Enter", "Choose the highlighted team", "chooseTeam", { on: false, reason: "no teams yet" }) : row("Enter", "Choose the highlighted team", "chooseTeam"), row("Esc", "Back", "back")],
  };
}

/**
 * The route Continue and Start the draft land on until slice 2 builds the draft room (and slice 3
 * the hub): an empty frame that says where the franchise stands. Not a draft room.
 */
export function franchiseRouteScreen(o: { readonly phase: "draft" | "season" }): ScreenModel {
  return {
    id: o.phase === "draft" ? "draftRoom" : "franchiseHub",
    title: o.phase === "draft" ? "Draft room" : "Franchise",
    body: [o.phase === "draft" ? "Your franchise is saved. The draft room isn't built yet." : "Your franchise is saved. The season screens aren't built yet."],
    rows: [row("Esc", "Main menu", "title")],
  };
}

// ---------------------------------------------------------------- Franchise mode, slice 2 (F5 to F6, F9)

/**
 * F5. The draft room, your pick: the board (Enter drafts), Target, Auto-pick, Position (one tab
 * strip: Left and Right), Sort, Compare teams, Esc Draft menu. 7 choices, 3 decisions (draft, target,
 * auto-pick). `busy`: a draft request is out, so Enter and A wait (the status line says so).
 */
export function draftRoomScreen(o: { readonly empty: boolean; readonly emptyReason?: string; readonly preview: boolean; readonly busy?: boolean }): ScreenModel {
  const off = o.empty ? { on: false, reason: o.emptyReason ?? "no player highlighted" } : o.busy === true ? { on: false, reason: "still drafting" } : {};
  return {
    id: "draftRoom",
    title: "Draft room",
    rows: [
      row("Enter", "Draft", "draftPick", off),
      row("T", "Target", "draftTarget", o.empty ? { on: false, reason: o.emptyReason ?? "no player highlighted" } : {}),
      o.busy === true ? row("A", "Auto-pick", "draftAuto", { on: false, reason: "still drafting" }) : o.preview ? row("A", "Auto-pick", "draftAuto") : row("A", "Auto-pick", "draftAuto", { on: false, reason: "auto-pick isn't available" }),
      row("Left", "Position", "draftTab"),
      row("S", "Sort", "draftSort"),
      row("C", "Compare teams", "draftCompare"),
      row("Esc", "Menu", "draftMenu"),
    ],
  };
}

/**
 * F5b. Picks in, between hand picks: Skip to my pick, Pause or Resume, Esc Draft menu. Nothing here is
 * a decision. One form only (revision 3): auto-draft has no beat. `auto` is ignored.
 */
export function draftFeedScreen(o: { readonly paused: boolean; readonly auto?: boolean }): ScreenModel {
  return {
    id: "draftFeed",
    title: "Picks since yours",
    rows: [row("Space", "Skip to my pick", "feedSkip"), row("P", o.paused ? "Resume" : "Pause", "feedPause"), row("Esc", "Menu", "draftMenu")],
  };
}

/** Auto-drafting (revision 3): one request out, every input ignored until the recap. No choices. */
export function autoDraftingScreen(picks: number): ScreenModel {
  return { id: "draftAutoRunning", title: autoDraftingLine(picks), rows: [] };
}

/** "Auto-drafting your 41 picks..." (the count at the confirm). */
export function autoDraftingLine(picks: number): string {
  return `Auto-drafting your ${picks} ${picks === 1 ? "pick" : "picks"}...`;
}

/** F5c. The draft menu (Esc): Resume, Auto-draft the rest, Draft log, Settings, Save and exit. Esc is Resume. */
export function draftMenuScreen(o: { readonly picksLeft: number; readonly seed: number; readonly canAuto: boolean; readonly startersOpen?: number }): ScreenModel {
  const backupsOnly = o.startersOpen === 0 && o.canAuto;
  const autoLabel = backupsOnly ? "Auto-draft remaining backups" : "Auto-draft the rest";
  const autoNote = backupsOnly
    ? `all starters filled — your ${o.picksLeft} backup ${o.picksLeft === 1 ? "pick is" : "picks are"} made for you`
    : `your ${o.picksLeft} ${o.picksLeft === 1 ? "pick" : "picks"} left are made for you`;
  return {
    id: "draftMenu",
    title: "Draft menu",
    lines: [franchiseSeedLine(o.seed)],
    rows: [
      row("1", "Resume", "resume"),
      o.canAuto ? row("2", autoLabel, "draftAutoAsk", { note: autoNote }) : row("2", "Auto-draft the rest", "draftAutoAsk", { on: false, reason: "you have no picks left" }),
      row("3", "Draft log", "draftLog"),
      row("4", "Settings", "settings"),
      row("5", "Save and exit to main menu", "draftExit", { note: "saved after every pick" }),
    ],
  };
}

/**
 * F5c2. Auto-draft confirm: "Auto-draft your 41 remaining picks?", one body line, Auto-draft, Esc. The
 * body is the same at every Animation speed (revision 3): auto-draft runs at Skip pace and can't be
 * stopped. `instant` is ignored.
 */
export function autoDraftConfirmScreen(o: { readonly picksLeft: number; readonly instant?: boolean; readonly themes?: readonly string[] }): ScreenModel {
  const themeLine = o.themes !== undefined && o.themes.length > 0 ? [`Active themes: ${o.themes.join(", ")}.`] : [];
  return {
    id: "draftAutoConfirm",
    title: `Auto-draft your ${o.picksLeft} remaining ${o.picksLeft === 1 ? "pick" : "picks"}?`,
    body: ["Targets are taken first when the roster can use them. The draft will finish at once and can't be stopped.", ...themeLine],
    rows: [row("1", "Auto-draft", "draftAutoGo"), row("Esc", "Back", "back")],
  };
}

/** F5c3. The draft log: the list, Show (All picks, My picks), Esc. */
export function draftLogScreen(o: { readonly mine: boolean }): ScreenModel {
  return { id: "draftLog", title: "Draft log", rows: [row("1", "Show", "logShow", { note: o.mine ? "My picks" : "All picks" }), row("Esc", "Back", "back")] };
}

/** F5d. Compare teams: the list, Sort, Enter Roster, Esc Close. */
export function compareTeamsScreen(o: { readonly sort: string }): ScreenModel {
  return { id: "compareTeams", title: "Compare teams", rows: [row("S", "Sort", "compareSort", { note: o.sort }), row("Enter", "Roster", "compareRoster"), row("Esc", "Close", "back")] };
}

/**
 * Move up and Automatic (docs/specs/m5-rosters-design.md), on the user's roster and on the card of one
 * of his players. `order`: why each is off (lineup.ts orderKeys); null, and neither is drawn.
 */
function orderRows(order: OrderKeys | null | undefined): ScreenRow[] {
  if (order === null || order === undefined) return [];
  const off = (reason: string | null): Partial<ScreenRow> => (reason === null ? {} : { on: false, reason });
  return [row("M", "Move up", "fMoveUp", off(order.move)), row("A", "Automatic", "fAutomatic", off(order.auto))];
}

/** Roster's V key names where it goes: this, or "Ratings". */
export const SEASON_STATS = "Season stats";

/** F9. A franchise roster: Unit (a tab strip: 1, Left and Right), V (season stats or ratings, after the draft), the list (Enter opens the card), Move up and Automatic on the user's own, Esc. */
export function franchiseRosterScreen(o: { readonly team: string; readonly unit: string; readonly empty: boolean; readonly order?: OrderKeys | null; /** The stats view is on; null where a roster has none (the draft). */ readonly stats?: boolean | null; readonly pick?: { readonly off: string | null } }): ScreenModel {
  // The full roster of Pick your guy: Enter picks him instead of opening his card.
  if (o.pick !== undefined) return { id: "franchiseRoster", title: `${o.team}: pick your guy`, rows: [row("1", "Unit", "fUnit", { note: o.unit }), o.pick.off === null ? row("Enter", "Make him your guy", "fPick") : row("Enter", "Make him your guy", "fPick", { on: false, reason: o.pick.off }), row("Esc", "Back", "back")] };
  return {
    id: "franchiseRoster",
    title: `${o.team}: roster`,
    rows: [row("1", "Unit", "fUnit", { note: o.unit }), ...(o.stats == null ? [] : [row("V", o.stats ? "Ratings" : SEASON_STATS, "fStats")]), o.empty ? row("Enter", "Player card", "fCard", { on: false, reason: "no players" }) : row("Enter", "Player card", "fCard"), ...orderRows(o.order), row("Esc", "Back", "back")],
  };
}

/** The franchise player card: previous, next, Move up and Automatic on one of the user's own, Esc. No rating-detail row: franchise cards show no rating ranks (Decision 13). */
export function franchiseCardScreen(o: { readonly hasPrev: boolean; readonly hasNext: boolean; readonly order?: OrderKeys | null; readonly cut?: { readonly off: string | null } | null }): ScreenModel {
  return {
    id: "franchiseCard",
    title: "Player card",
    rows: [row("Left", "Previous player", "fPrev", o.hasPrev ? {} : { on: false, reason: "first player" }), row("Right", "Next player", "fNext", o.hasNext ? {} : { on: false, reason: "last player" }), ...orderRows(o.order), ...(o.cut == null ? [] : [row("C", "Cut", "fCut", o.cut.off === null ? {} : { on: false, reason: o.cut.off })]), row("Esc", "Back", "back")],
  };
}

/**
 * F6, the draft recap: Start the season (navigation to the hub, C1), Roster, League (on its Teams
 * tab), Esc Franchise menu. No decision: the schedule already exists.
 */
export function draftRecapScreen(): ScreenModel {
  return { id: "draftRecap", title: "Draft complete", rows: [row("1", "Start the season", "seasonHub"), row("2", "Roster", "recapRoster"), row("3", "League", "recapLeague"), row("Esc", "Franchise menu", "franchiseMenu")] };
}

// ---------------------------------------------------------------- Franchise mode, slice 3 (F7, F7m, F8, F11, F12)

/** What the hub's Play and Sim rows know (F7 States), from season.ts hubState. */
export type HubRowState = "loading" | "game" | "bye" | "ownFinal" | "inProgress" | "out" | "firstRoundBye" | "complete";

/**
 * The hub's Trades row (slice 4, F7): open with "Open until after week 9" (W1), off with the closed
 * reason (F7's table, trade.ts tradeClosedReason), or off while the season loads.
 */
export type HubTrades = { readonly open: true; readonly note: string } | { readonly open: false; readonly reason: string };

/** The hub's Front office row (docs/specs/m6a-screens-build.md), in place of Trades in a franchise with roster moves. */
export type HubOffice = HubTrades;

/**
 * F7. The hub: Play this game (or Resume the game), Sim this week (worded by state), Roster, League,
 * Trades, Esc Franchise menu. Decisions: Play and Sim (Trades opens a screen). `resumeNote`: the
 * peek's note for Resume (W4), none while it is pending or null. `trades`: the Trades row (slice 4);
 * without it the row is not drawn (the slice 3 hub). `guy`: row 6, your guy (docs/specs/m5-your-guy-design.md),
 * the hub's last free row; not drawn until the training view is in. `office`: Front office is row 5, not Trades. `hurt`: the Roster row's note (docs/specs/m5-rosters-design.md), none when everyone is healthy.
 */
export function hubScreen(o: { readonly state: HubRowState; readonly playoffs: boolean; readonly resumeNote?: string; readonly restarted?: boolean; readonly trades?: HubTrades; readonly office?: HubOffice; readonly guy?: { readonly label: string; readonly note?: string } | null; readonly hurt?: string | null }): ScreenModel {
  const s = o.state;
  const play = ((): ScreenRow => {
    switch (s) {
      case "loading":
        return row("1", "Play this game", "hubPlay", { on: false, reason: "loading the season" });
      case "game":
        return row("1", "Play this game", "hubPlay");
      case "inProgress":
        return row("1", "Resume the game", "hubPlay", o.resumeNote === undefined || o.resumeNote === "" ? {} : { note: o.resumeNote });
      case "bye":
        return row("1", "Play this game", "hubPlay", { on: false, reason: "no game this week" });
      case "firstRoundBye":
        return row("1", "Play this game", "hubPlay", { on: false, reason: "no game this round" });
      case "ownFinal":
        return row("1", "Play this game", "hubPlay", { on: false, reason: "your game is final" });
      case "out":
        return row("1", "Play this game", "hubPlay", { on: false, reason: "your season is over" });
      case "complete":
        return row("1", "Play this game", "hubPlay", { on: false, reason: "the season is complete" });
    }
  })();
  const sim = ((): ScreenRow => {
    const unit = o.playoffs ? "round" : "week";
    switch (s) {
      case "loading":
        return row("2", `Sim this ${unit}`, "hubSim", { on: false, reason: "loading the season" });
      case "game":
        return row("2", `Sim this ${unit}`, "hubSim", { note: "your game is simmed too" });
      case "inProgress":
        return row("2", `Sim the rest of the ${unit}`, "hubSim", o.restarted === true ? { on: false, reason: RESTARTED_REASON } : { note: "your game goes on from where you stopped" });
      case "bye":
      case "firstRoundBye":
      case "out":
        return row("2", `Sim the ${unit}`, "hubSim");
      case "ownFinal":
        return row("2", `Sim the rest of the ${unit}`, "hubSim");
      case "complete":
        return row("2", "Sim this week", "hubSim", { on: false, reason: "the season is complete" });
    }
  })();
  return {
    id: "franchiseHub",
    title: "Franchise",
    rows: [
      play,
      sim,
      row("3", "Roster", "hubRoster", o.hurt === undefined || o.hurt === null ? {} : { note: o.hurt }),
      row("4", "League", "hubLeague", { note: "Standings, schedule, leaders" }),
      ...(o.office !== undefined ? [o.office.open ? row("5", "Front office", "hubOffice", { note: o.office.note }) : row("5", "Front office", "hubOffice", { on: false, reason: o.office.reason })] : o.trades === undefined ? [] : [o.trades.open ? row("5", "Trades", "hubTrades", { note: o.trades.note }) : row("5", "Trades", "hubTrades", { on: false, reason: o.trades.reason })]),
      ...(o.guy === undefined || o.guy === null ? [] : [row("6", o.guy.label, "hubGuy", o.guy.note === undefined ? {} : { note: o.guy.note })]),
      row("Esc", "Franchise menu", "franchiseMenu"),
    ],
  };
}

/**
 * F10. Trade: Partner (P), the focused roster (Enter adds or removes the highlighted player), the
 * other roster (Tab), Unit (U, the focused roster's), Propose (Space), Esc. Six choices; one decision,
 * Propose (building an offer changes nothing until it). `proposeOff`: why Propose is off, or null.
 * `toggleOff`: why Enter does nothing on the focused roster (no players in its unit), or null. `cuts`:
 * Who goes (C), in a franchise with roster moves only (docs/specs/m6a-screens-build.md 4.7): the seventh choice.
 */
export function tradeScreen(o: { readonly partner: string | null; readonly unit: string; readonly proposeOff: string | null; readonly toggleOff?: string | null; readonly cuts?: { readonly off: string | null; readonly note?: string } }): ScreenModel {
  const off = (reason: string | null | undefined): Partial<ScreenRow> => (reason === null || reason === undefined ? {} : { on: false, reason: reason.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase()) });
  return {
    id: "trade",
    title: "Trade",
    rows: [
      row("P", "Partner", "tradePartner", o.partner === null ? {} : { note: o.partner }),
      row("Enter", "Add or remove", "tradeToggle", off(o.toggleOff)),
      row("Tab", "Other side", "tradeSide"),
      row("U", "Unit", "tradeUnit", { note: o.unit }),
      ...(o.cuts === undefined ? [] : [row("C", "Who goes?", "tradeCuts", o.cuts.off === null ? (o.cuts.note === undefined ? {} : { note: o.cuts.note }) : { on: false, reason: o.cuts.off })]),
      row("Space", "Propose", "tradePropose", { note: "If they accept, the trade is made.", ...off(o.proposeOff) }),
      row("Esc", "Back", "back"),
    ],
  };
}

/** F10's partner list (an overlay over the trade screen): the list (Enter picks the team), Esc. No decision. */
export function tradePartnerScreen(o: { readonly empty: boolean }): ScreenModel {
  return { id: "tradePartner", title: "Trade with", rows: [o.empty ? row("Enter", "Choose", "tradePartnerPick", { on: false, reason: "loading the teams" }) : row("Enter", "Choose", "tradePartnerPick"), row("Esc", "Back", "back")] };
}

/**
 * Pick your guy (docs/specs/m5-your-guy-design.md, Screens 1): five players at most, the full roster, Esc.
 * `off`: why nobody can be picked now. `list` null: the training view is out.
 */
export function pickGuyScreen(o: { readonly list: readonly { readonly playerId: string; readonly text: string }[] | null; readonly none: boolean; readonly threshold: number; readonly off: string | null; readonly back: boolean }): ScreenModel {
  const off: Partial<ScreenRow> = o.off === null ? {} : { on: false, reason: o.off };
  const list = o.list ?? [];
  return {
    id: "pickGuy",
    title: "Pick your guy",
    body: [`Train him every week. At ${o.threshold} in a star rating, star plays turn on.`, ...(o.list === null ? ["Loading your roster..."] : o.none ? [`Nobody can reach ${o.threshold} this season.`] : [])],
    rows: [...list.map((c, i) => row(String(i + 1), c.text, `guyPick:${c.playerId}`, off)), row(String(list.length + 1), "Full roster", "guyRoster", off), row("Esc", o.back ? "Back" : "Not now", "back")],
  };
}

/** Your guy (Screens 3): the drills and Change your guy (training.ts drillRows), Esc. */
export function guyScreen(o: { readonly title: string; readonly rows: readonly ScreenRow[] }): ScreenModel {
  return { id: "guy", title: o.title, rows: [...o.rows, row("Esc", "Back", "back")] };
}

/** F7m. The Franchise menu (Esc from the hub, the recap and week results): Settings, Controls, Save and exit, Back up, Esc Back. */
export function franchiseMenuScreen(o: { readonly seed: number }): ScreenModel {
  return {
    id: "franchiseMenu",
    title: "Franchise menu",
    lines: [franchiseSeedLine(o.seed)],
    rows: [row("1", "Settings", "settings"), row("2", "Controls", "controls"), row("3", "Save and exit to main menu", "franchiseExit", { note: "saved after every change" }), backupRow("4"), row("Esc", "Back", "back")],
  };
}

export const LEAGUE_TABS = ["Standings", "Schedule", "Bracket", "Teams", "Leaders"] as const;
export type LeagueTab = (typeof LEAGUE_TABS)[number];

/**
 * F8. League: the tab strip (keys 1 to 5, one choice), View (V; "Sort" on Teams; none on Bracket, which has one view, or on Leaders with nothing counted), the list (Enter
 * opens), Week (Left and Right, Schedule's By week only), Esc. At most five choices, no decision.
 * `open`: what Enter opens on the highlighted line, or off with its reason.
 */
export function leagueScreen(o: { readonly tab: LeagueTab; readonly view: string; readonly open: { readonly label: string } | { readonly label: string; readonly reason: string }; readonly byWeek: boolean; readonly viewOff?: string }): ScreenModel {
  return {
    id: "league",
    title: "League",
    rows: [
      row("1", "Tab", "leagueTab", { note: o.tab }),
      // A tab with one view (Bracket) has no V: a key that does nothing is not a key hint (DESIGN.md HUD).
      ...(o.viewOff === undefined ? [row("V", o.tab === "Teams" ? "Sort" : "View", "leagueView", { note: o.view })] : []),
      "reason" in o.open ? row("Enter", o.open.label, "leagueOpen", { on: false, reason: o.open.reason }) : row("Enter", o.open.label, "leagueOpen"),
      ...(o.byWeek ? [row("Left", "Week", "leagueWeek")] : []),
      row("Esc", "Back", "back"),
    ],
  };
}

/**
 * F11. Week results: Continue (navigation; off while games run), the list (Enter opens a box score),
 * Standings, Esc Franchise menu. No decision: the sim is the hub's.
 */
export function weekResultsScreen(o: { readonly running: boolean; readonly canOpen: boolean; readonly openReason?: string }): ScreenModel {
  return {
    id: "weekResults",
    title: "Week results",
    rows: [
      o.running ? row("Space", "Continue", "weekContinue", { on: false, reason: "games still running" }) : row("Space", "Continue", "weekContinue"),
      o.canOpen ? row("Enter", "Box score", "weekBox") : row("Enter", "Box score", "weekBox", { on: false, reason: o.openReason ?? "not played yet" }),
      row("2", "Standings", "weekStandings"),
      row("Esc", "Franchise menu", "franchiseMenu"),
    ],
  };
}

/** F12. The champion: Continue (to the hub, season complete) and Bracket. */
export function championScreen(): ScreenModel {
  return { id: "champion", title: "Champions", rows: [row("1", "Continue", "championContinue"), row("2", "Bracket", "championBracket")] };
}

/** A franchise game's box score (F8, F11): the Team tab and the line score only (core FC1), Esc. */
export function franchiseBoxScreen(): ScreenModel {
  return { id: "franchiseBox", title: "Box score", rows: [row("Esc", "Back", "back")] };
}

/** F13: Pregame in a franchise: a game to start, or the one in progress to resume. */
export interface FranchisePregame {
  /** A game is in progress (SeasonView.inProgress): Start resumes it and Finish it for me is offered. */
  readonly resume: boolean;
  /** Both rosters have arrived (teamSummary): Start waits for them (the rosters open F9, which loads its own). */
  readonly ready: boolean;
  /** startUserGame was sent and hasn't answered. */
  readonly starting?: boolean;
  /** Finish it for me was sent and hasn't answered. */
  readonly finishing?: boolean;
  /** The resume row's note, from the peek (W4). */
  readonly resumeNote?: string;
  /** This version dropped the game's answers and he has given none since: it can't be finished for him. */
  readonly restarted?: boolean;
}

/** A game in progress whose answers this version couldn't keep (H4): the line, and why its sim rows are off. */
export const RESTARTED_LINE = "Your game couldn't be resumed in this version. It starts again from kickoff.";
export const RESTARTED_REASON = "it starts again from kickoff in this version";

/**
 * The words for handing the rest of a franchise game in progress to the coach (Decision 14 as changed
 * 2026-12-25): it goes on from where you stopped, and once final it can't be played again (no re-roll).
 */
export const FINISH_GAME_NOTE = "it goes on from where you stopped";
export const FINISH_GAME_ASK = "Finish it for me? Your coach plays the rest from where you stopped, and you can't take it back over. Press 4 again to finish it.";
/** The same on a phone in touch mode, where the row has no key. */
export const FINISH_GAME_ASK_TOUCH = FINISH_GAME_ASK.replace("Press 4 again to finish it.", "Tap it again to finish it.");

/**
 * Pregame. Quick play: Start, Coach the other team, New matchup, the two rosters, Esc. In a franchise
 * (F13): 1 Start (Resume with a game in progress), 2 Your roster, 3 Their roster, Esc Back; with a game
 * in progress also 4 Finish it for me (simGame). No Coach the other team or New matchup.
 */
export function pregameScreen(franchise?: FranchisePregame): ScreenModel {
  if (franchise !== undefined) {
    const f = franchise;
    const busy = f.starting === true ? { on: false, reason: "starting the game" } : f.finishing === true ? { on: false, reason: "finishing your game" } : null;
    const start = busy !== null ? busy : !f.ready ? { on: false, reason: "loading the teams" } : f.resume && f.resumeNote !== undefined && f.resumeNote !== "" ? { note: f.resumeNote } : {};
    return {
      id: "pregame",
      title: "Pregame",
      rows: [
        row("1", f.resume ? "Resume the game" : "Start", "start", start),
        row("2", "Your roster", "yourRoster"),
        row("3", "Their roster", "theirRoster"),
        ...(f.resume ? [row("4", "Finish it for me", "frFinishGame", busy ?? (f.restarted === true ? { on: false, reason: RESTARTED_REASON } : null) ?? { note: FINISH_GAME_NOTE })] : []),
        row("Esc", "Back", "back"),
      ],
    };
  }
  return {
    id: "pregame",
    title: "Pregame",
    rows: [row("1", "Start", "start"), row("2", "Coach the other team", "swap"), row("3", "New matchup", "newMatchup"), row("4", "Your roster", "yourRoster"), row("5", "Their roster", "theirRoster"), row("Esc", "Back", "back")],
  };
}

export const UNITS = ["Offense", "Defense", "Special teams"] as const;
export type Unit = (typeof UNITS)[number];

export function rosterScreen(o: { readonly team: string; readonly unit: Unit; readonly empty: boolean }): ScreenModel {
  return {
    id: "roster",
    title: `${o.team}: roster`,
    rows: [
      row("1", "Unit", "unit", { note: o.unit }),
      o.empty ? row("Enter", "Open the selected player", "open", { on: false, reason: "no players" }) : row("Enter", "Open the selected player", "open"),
      row("Esc", "Back", "back"),
    ],
  };
}

export function cardScreen(o: { readonly hasPrev: boolean; readonly hasNext: boolean }): ScreenModel {
  return {
    id: "card",
    title: "Player card",
    rows: [
      row("Left", "Previous player", "prev", o.hasPrev ? {} : { on: false, reason: "first player" }),
      row("Right", "Next player", "next", o.hasNext ? {} : { on: false, reason: "last player" }),
      row("1", "Rating detail", "ratingDetail"),
      row("Esc", "Back", "back"),
    ],
  };
}

export function ratingDetailScreen(): ScreenModel {
  return { id: "ratingDetail", title: "Rating detail", rows: [row("Esc", "Back", "back")] };
}

export function noticeScreen(id: string, title: string): ScreenModel {
  return { id, title, rows: [row("Space", "Continue", "continue")] };
}

export function halftimeScreen(): ScreenModel {
  return { id: "halftime", title: "Halftime", rows: [row("1", "Continue", "continue"), row("2", "Box score", "box"), row("Esc", "Menu", "pause")] };
}

/** The Final screen. In a franchise (F13): Box score and Continue (to the rest of the week, F11); no Rematch, New matchup or Esc. */
export function endScreen(o: { readonly franchise?: boolean } = {}): ScreenModel {
  if (o.franchise === true) return { id: "end", title: "Final", rows: [row("1", "Box score", "box"), row("2", "Continue", "frFinalContinue")] };
  return { id: "end", title: "Final", rows: [row("1", "Box score", "box"), row("2", "Rematch", "rematch"), row("3", "New matchup", "newMatchup"), row("Esc", "Main menu", "title")] };
}

/** Tab 5 is the game log (calling screen pass Q2; it was "Drives"): drives and every play, newest first. */
export const BOX_TABS = ["Team", "Offense players", "Defense players", "Kicking", "Game log"] as const;
export type BoxTab = (typeof BOX_TABS)[number];

export function boxScreen(tab: BoxTab): ScreenModel {
  return {
    id: "box",
    title: "Box score",
    rows: [...BOX_TABS.map((t, i) => row(String(i + 1), t, `tab:${t}`, t === tab ? { note: "shown" } : {})), row("Esc", "Back", "back")],
  };
}

/** An animation speed: a step of data/ui/motion.json playSpeeds ("3x"), or skip (speed.ts). */
export type SpeedSetting = `${number}x` | "skip";

/** The game's seeds, so any game can be replayed (shown in the Esc menu; Joseph moved them off Pregame). */
export function seedLine(seed: number, leagueSeed: number): string {
  return `Seed ${seed}, league seed ${leagueSeed}.`;
}

/** F13: a franchise game's seeds in the Esc menu: the game's own seed, then the franchise's ("Seed", as C6). */
export function franchiseGameSeedLine(seed: number, franchiseSeed: number): string {
  return `Game seed ${seed}, franchise seed ${franchiseSeed}.`;
}

/**
 * The Esc menu in a game. In a franchise (F13) row 7 is "Quit to the hub": the game stays in progress
 * (resumed, never re-rolled, O7) and the hub offers Resume the game. `touch`: no row names its key.
 */
export function pauseScreen(o: { readonly hasPlay: boolean; readonly seed?: number; readonly leagueSeed?: number; readonly franchise?: boolean; readonly touch?: boolean; /** Why Sim ahead is off. */ readonly simOff?: string | null } & PaceSettings): ScreenModel {
  const seeds = o.seed === undefined || o.leagueSeed === undefined ? null : o.franchise === true ? franchiseGameSeedLine(o.seed, o.leagueSeed) : seedLine(o.seed, o.leagueSeed);
  return {
    id: "pause",
    title: "Paused",
    ...(seeds === null ? {} : { lines: [seeds] }),
    rows: [
      row("1", "Resume", "resume"),
      o.hasPlay ? row("2", "Last play details", "details", o.touch === true ? {} : { note: "D" }) : row("2", "Last play details", "details", { on: false, reason: "no plays yet" }),
      row("3", "Box score", "box", o.touch === true ? {} : { note: "L" }),
      row("4", "Sim ahead", "simAhead", o.simOff == null ? {} : { on: false, reason: o.simOff }),
      row("5", "Settings", "settings"),
      row("6", "Controls", "controls"),
      o.franchise === true ? row("7", "Quit to the hub", "frQuit", { note: "your game is kept to resume" }) : row("7", "Quit to main menu", "quit", { note: "save kept" }),
    ],
  };
}

/** Sim ahead (docs/specs/m3-sim-through-and-speed.md): the stretches the coach can play for you, and Defense, which Pause has no row for. */
export function simAheadScreen(o: { readonly ends: Readonly<Record<StretchKind, string>>; readonly halfOver: boolean } & PaceSettings): ScreenModel {
  const to = (key: string, kind: StretchKind, extra: Partial<ScreenRow> = {}): ScreenRow => row(key, `E${o.ends[kind].slice(1)}`, `sim:${kind}`, extra);
  return {
    id: "simAhead",
    title: "Sim ahead",
    rows: [
      to("1", "drive"),
      to("2", "quarter"),
      to("3", "half", o.halfOver ? { on: false, reason: "use the quarter or the game" } : {}),
      to("4", "game"),
      row("5", "Defense", "defense", { note: DEFENSE_TEXT[o.defense ?? DEFAULT_SETTINGS.defense] }),
      row("Esc", "Back", "back"),
    ],
  };
}

export type TextSize = 100 | 125 | 150 | 200;
export type MotionSetting = "system" | "on" | "off";
export type MarkLabelSetting = "involved" | "all" | "none";
/** Q1: Off; skip qualifying dead balls when you can't call a timeout there; skip them even when you could. */
export type AutoAdvance = "off" | "noDecision" | "all";
export const AUTO_ADVANCE_TEXT: Readonly<Record<AutoAdvance, string>> = { off: "Off", noDecision: "When there's nothing to decide", all: "Also skip my timeout chances" };

/** Who calls your defense: you, or the average coach with their possession played out fast (docs/specs/m2-auto-defense.md). */
export type DefenseSetting = "played" | "auto";
export const DEFENSE_TEXT: Readonly<Record<DefenseSetting, string>> = { played: "Played", auto: "Auto" };

/** The settings that set a game's pace, in the Game pace screen's order. Pause and Settings take them whole and show what they have a row for. */
export interface PaceSettings {
  readonly defense?: DefenseSetting;
  readonly autoAdvance?: AutoAdvance;
  readonly speed?: SpeedSetting;
}

/** What a mark's one label shows (usability pass U7; Joseph, 2026-11-14: the overall by default). */
export type LabelContent = "rating" | "number";
export const LABEL_CONTENT_TEXT: Readonly<Record<LabelContent, string>> = { rating: "Overall rating", number: "Jersey number" };
/** The legend line in the panel footer: what the number beside each mark is. */
export const LABEL_LEGEND: Readonly<Record<LabelContent, string>> = {
  rating: "Mark labels: overall ratings",
  number: "Mark labels: jersey numbers",
};

export const MARK_LABEL_TEXT: Readonly<Record<MarkLabelSetting, string>> = { involved: "Named players during the play", all: "All", none: "None" };
export const MOTION_TEXT: Readonly<Record<MotionSetting, string>> = { system: "Follow the system", on: "On", off: "Off" };

/** What each Settings row changes, shown under the rows for the highlighted row (decision 7). Animation speed's is speed.ts speedDescription, which names the data's steps. */
export const SETTINGS_DESCRIPTION: Readonly<Record<string, string>> = {
  textSize: "Changes every screen, including this one.",
  reducedMotion: "On: plays jump to their last frame and the camera cuts instead of panning.",
  markLabels: "Which marks keep their label while a play runs. Every mark gets its label back at the whistle.",
  labelContent: "What the number beside each mark is: the player's overall rating or his jersey number.",
  gamePace: "Who calls your defense, auto-advance and animation speed.",
  defense: "Auto: the average coach calls your defense and their possession plays out fast. Played: you call it. A switches it during a game.",
  autoAdvance: "Plays with nothing for you to choose (their kickoffs, punts, field goals, extra points, kneels and spikes) run without waiting for Space. Off by default. The middle setting still stops when you could call a timeout.",
};

/** The line Settings shows when a change couldn't be stored (decision 12). */
export const SETTINGS_NOT_STORED = "Settings last until you close this page.";

export function settingsScreen(o: {
  readonly textSize: TextSize;
  readonly reducedMotion: MotionSetting;
  readonly markLabels: MarkLabelSetting;
  readonly labelContent?: LabelContent;
  /** What prefers-reduced-motion says now, for the "Follow the system" note. */
  readonly systemReduced?: boolean;
} & PaceSettings): ScreenModel {
  const motion = o.reducedMotion === "system" && o.systemReduced !== undefined ? `${MOTION_TEXT.system} (now: ${o.systemReduced ? "on" : "off"})` : MOTION_TEXT[o.reducedMotion];
  return {
    id: "settings",
    title: "Settings",
    rows: [
      row("1", "Text size", "textSize", { note: `${o.textSize}%` }),
      row("2", "Reduced motion", "reducedMotion", { note: motion }),
      row("3", "Mark labels", "markLabels", { note: MARK_LABEL_TEXT[o.markLabels] }),
      row("4", "Mark label shows", "labelContent", { note: LABEL_CONTENT_TEXT[o.labelContent ?? DEFAULT_LABEL_CONTENT] }),
      // Every field of Settings has a row (decision 6): the pace settings' are on their own screen.
      row("5", "Game pace", "gamePace"),
      row("Esc", "Back", "back"),
    ],
  };
}

/** Settings, Game pace (docs/specs/m2-auto-defense.md, Switching). */
export function gamePaceScreen(o: PaceSettings): ScreenModel {
  return {
    id: "gamePace",
    title: "Game pace",
    rows: [
      row("1", "Defense", "defense", { note: DEFENSE_TEXT[o.defense ?? DEFAULT_SETTINGS.defense] }),
      row("2", "Auto-advance", "autoAdvance", { note: AUTO_ADVANCE_TEXT[o.autoAdvance ?? DEFAULT_SETTINGS.autoAdvance] }),
      row("3", "Animation speed", "speed", { note: o.speed ?? DEFAULT_SETTINGS.speed }),
      row("Esc", "Back", "back"),
    ],
  };
}

export function controlsScreen(): ScreenModel {
  return { id: "controls", title: "Controls", rows: [row("Esc", "Back", "back")] };
}

export function detailsScreen(): ScreenModel {
  return { id: "details", title: "Last play details", rows: [row("1", "Copy details", "copy"), row("Esc", "Back", "back")] };
}

/**
 * The Last play sheet on a phone (phone layout spec, Decision 7): D's details merged into the Last
 * play card. Copy details is off with its reason before any play; Game log is L's touch path.
 */
/** The Replay row's off reason when the last play has no replay record (Joseph, 2026-12-06, in the sheet's off-row form). */
export const NO_REPLAY_REASON = "no replay for this play";

/**
 * The phone's Last play sheet (phone layout spec, Decision 7; Open question 9): Copy details, Game
 * log, Replay (key R), Back. Replay is off, never hidden, without a record: before the first play
 * with Copy details' reason, else "no replay for this play". `hasReplay`: a record exists.
 */
export function lastPlaySheetScreen(o: { readonly hasPlay: boolean; readonly hasReplay?: boolean }): ScreenModel {
  const replay = !o.hasPlay ? { on: false, reason: "no play yet" } : o.hasReplay === true ? {} : { on: false, reason: NO_REPLAY_REASON };
  return { id: "details", title: "Last play", rows: [row("1", "Copy details", "copy", o.hasPlay ? {} : { on: false, reason: "no play yet" }), row("2", "Game log", "log"), row("R", "Replay", "replay", replay), row("Esc", "Back", "back")] };
}

export function saveErrorScreen(reason: "older" | "damaged"): ScreenModel {
  // Starting new keeps the bad save aside (storage.setSaveAside); Delete removes it for good.
  return { id: `save-${reason}`, title: "Saved game", rows: [row("1", "Start a new game", "newGameAside", { note: "the old save is kept aside" }), row("2", "Delete save", "deleteSave"), row("Esc", "Back", "back")] };
}

export function simErrorScreen(): ScreenModel {
  return { id: "simError", title: "Something went wrong in the game engine.", rows: [row("1", "Copy details", "copy"), row("2", "Restart from last save", "restart"), row("Esc", "Main menu", "title")] };
}
