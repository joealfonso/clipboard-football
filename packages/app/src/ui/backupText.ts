// Back up and load a franchise (docs/specs/m4-save-backup-design.md): the words and the screen
// models. Pure: no DOM, no storage, no worker. Every sentence here is the design's; the ones it
// doesn't give are marked "not in the design".

import type { BackupRefusal, BackupVerdict, PlacePart } from "../engine/backup";
import type { SaveFacts } from "../engine/protocol";
import { recordText } from "./franchiseMenu";
import type { ScreenModel, ScreenRow } from "./screens";
import { clockText, periodText } from "./text";

export const LOAD_STORAGE_OFF = "this browser window can't keep saves";
export const LOAD_UNREAD_OFF = "couldn't check for a saved franchise, reload the page";
export const PREPARING_OFF = "preparing the file";
export const NO_SHARE_OFF = "this app can't share files here";
/** Not in the design: why Download is off after "Couldn't make the file." */
export const NO_FILE_OFF = "there is no file";

export const WORKING = "Working...";
export const CHECKING = "Checking the file...";
export const LOADING = "Loading the franchise...";
export const NO_FILE_CHOSEN = "No file chosen.";
export const COULDNT_MAKE = "Couldn't make the file. Your franchise is unchanged.";
export const NOTHING_TO_LOAD = "This backup matches what's here. There's nothing to load.";
export const HERE_CHANGED = "What's here has changed. Check again before you replace it.";
export const UNSAVED_HERE = "What's here isn't saved in this browser. Back it up first.";
export const ONLY_A_BACKUP = "Only a backup file can bring back what's here.";
export const LOAD_WARNINGS = "Made by another version. Some checks were skipped.";
export const WONT_OPEN = "a franchise that won't open.";
export const NOT_SAVED = "Not saved in this browser.";
export const FILE_KEPT = "Couldn't open it. The backup is saved in this browser. Reload the page to try again.";
export const COPY_AS_OF_NOW = "This is a copy as of now. Later weeks need a new one.";
export const SAVE_WONT_OPEN = "This version of the game can't open your saved franchise. A newer version might. You can keep a copy before you replace it.";

export const REFUSED: Readonly<Record<BackupRefusal, string>> = {
  tooBig: "That file is too big to be a franchise backup. Nothing changed.",
  unreadable: "Couldn't open that file. Nothing changed.",
  wrongFile: "That isn't a Clipboard Football franchise. Nothing changed.",
  damaged: "This file is damaged or was changed after it was made. Nothing here changed. Try another copy.",
  cantRead: "This file isn't damaged, but this version of the game can't read it. It probably came from a newer version. Nothing changed.",
};

export const downloadedText = (name: string): string => `Check your downloads for ${name}. If it isn't there, press Download again.`;

/** `nickname` null: there is a franchise here whose team can't be read. Undefined: there is none. */
export function writeFailedText(nickname: string | null | undefined): string {
  return nickname === undefined ? "Couldn't save it in this browser. Nothing was loaded." : `Couldn't save it in this browser. Your ${nickname === null ? "" : `${nickname} `}franchise is unchanged.`;
}

/** The file couldn't be opened and the old franchise couldn't be put back in storage. `nickname` null: its team can't be read. */
export const notPutBackText = (nickname: string | null): string => `Couldn't load it. Your ${nickname === null ? "" : `${nickname} `}franchise is open here but isn't saved in this browser. Back it up first.`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** "Dec 26, 2:30 PM", local time; null when the record has no readable time. Written out, so every browser gives the same words. */
export function savedTime(iso: string): string | null {
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const hour = t.getHours();
  return `${MONTHS[t.getMonth()] as string} ${t.getDate()}, ${hour % 12 === 0 ? 12 : hour % 12}:${String(t.getMinutes()).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

/** "4.4": megabytes with one decimal, never 0.0. */
export function megabytes(bytes: number): string {
  return Math.max(0.1, bytes / 1_000_000).toFixed(1);
}

// ---------------------------------------------------------------- where a copy stands

/** Where a franchise stands as the main menu says it: "week 5, 3-1", "draft, round 12", a round's name, "season complete". */
export function standing(f: SaveFacts, teams: number): string {
  switch (f.phase) {
    case "draft":
      return f.nextPick === null || teams === 0 ? "draft" : `draft, round ${Math.ceil(f.nextPick / teams)}`;
    case "regularSeason":
      return f.openWeek === null ? "regular season" : `week ${f.openWeek}, ${recordText(f.record)}`;
    case "playoffs":
      return f.openRoundName ?? "playoffs";
    case "complete":
      return "season complete";
  }
}

/** A copy's place inside its season, for "You'd go back from [here] to [file]". The two "the end of" forms are not in the design. */
function placeWord(f: SaveFacts): string {
  switch (f.phase) {
    case "draft":
      return f.nextPick === null ? "the end of the draft" : `pick ${f.nextPick}`;
    case "regularSeason":
      return f.openWeek === null ? "the regular season" : `week ${f.openWeek}`;
    case "playoffs":
      return f.openRoundName ?? "the playoffs";
    case "complete":
      return "the end of the season";
  }
}

/** The user's game in progress by its week or round: "week 5 game". */
export function gameWord(f: SaveFacts): string {
  return f.openWeek !== null ? `week ${f.openWeek} game` : f.openRoundName !== null ? `${f.openRoundName} game` : "game";
}

function clockWord(f: SaveFacts): string {
  if (f.game.status !== "kept" || f.game.plays === 0 || !f.game.peek.started) return "kickoff";
  const { period, clock, regulation } = f.game.peek;
  return `${periodText(period, regulation)} ${clockText(clock)}`;
}

function goBack(differs: PlacePart, here: SaveFacts, file: SaveFacts): string {
  const pair = (word: (f: SaveFacts) => string): string => `You'd go back from ${word(here)} to ${word(file)}`;
  switch (differs) {
    case "season":
      return `${pair((f) => `Season ${f.seasonIndex + 1}, ${placeWord(f)}`)}.`;
    case "phase":
    case "step":
      return `${pair(placeWord)}.`;
    case "games":
      return `${pair((f) => `${f.gamesFinalInOpen} ${f.gamesFinalInOpen === 1 ? "game" : "games"} final`)}.`;
    case "plays":
      return `${pair(clockWord)} in your ${gameWord(here)}.`;
  }
}

/** The Load confirm's verdict: `lead` in bold, then `rest`. Null: no line (nothing here, or what's here won't open). */
export function verdictText(v: BackupVerdict, here: SaveFacts | null, file: SaveFacts): { readonly lead: string; readonly rest: string } | null {
  switch (v.verdict) {
    case "older":
      return { lead: "This backup is older than what's here.", rest: here === null ? "" : goBack(v.differs, here, file) };
    case "newer":
      return { lead: "This backup is further along than what's here.", rest: "" };
    case "samePlace":
      return { lead: "Both are at the same point, but they aren't the same.", rest: "" };
    case "different":
      return { lead: "This is a different franchise.", rest: "" };
    case "matchesUnsaved":
      return { lead: "This backup matches what you're playing, which isn't saved in this browser.", rest: "Loading it saves it." };
    case "nothingHere":
    case "hereWontOpen":
    case "identical":
      return null;
  }
}

/** What loading the file does with its game in progress, or null without one. */
export function fileGameText(f: SaveFacts): string | null {
  if (f.game.status === "none") return null;
  return f.game.status === "kept" ? `Its ${gameWord(f)} picks up where it stopped.` : `Its ${gameWord(f)} starts again from kickoff. Everything else is kept.`;
}

/** Back up's line about a game in progress, or null without one. */
export function ownGameText(f: SaveFacts): string | null {
  return f.game.status === "none" ? null : `Your ${gameWord(f)} goes with it. In another version of the game it starts again from kickoff.`;
}

/** The hub's or the draft room's status line once a backup is open. */
export const loadedText = (f: SaveFacts, teams: number): string => `Loaded from your backup: ${f.team.nickname}, ${standing(f, teams)}.`;

// ---------------------------------------------------------------- rows and screens

/** Back up to a file, wherever it sits. */
export function backupRow(key: string, note?: string): ScreenRow {
  return { key, label: "Back up to a file", on: true, action: "backupOpen", ...(note === undefined ? {} : { note }) };
}

/** Load a backup, off with a reason (`off`) when nothing may be written. */
export function loadRow(key: string, off: string | null | undefined, note?: string): ScreenRow {
  const base = { key, label: "Load a backup", action: "backupLoad", ...(note === undefined ? {} : { note }) };
  return off === null || off === undefined ? { ...base, on: true } : { key, label: base.label, action: base.action, on: false, reason: off };
}

const BACK: ScreenRow = { key: "Esc", label: "Back", on: true, action: "back" };

export function backupScreen(o: { readonly homeScreenApp: boolean; readonly off: string | null }): ScreenModel {
  const label = o.homeScreenApp ? "Share the file" : "Download the file";
  return { id: "backup", title: "Back up to a file", rows: [{ key: "1", label, action: "backupDownload", ...(o.off === null ? { on: true } : { on: false, reason: o.off }) }, BACK] };
}

/** `nickname`: writeFailedText's. */
export function loadConfirmScreen(nickname: string | null | undefined): ScreenModel {
  if (nickname === undefined) return { id: "loadConfirm", title: "Load this franchise?", rows: [{ key: "1", label: "Load it", on: true, action: "backupReplace" }, BACK] };
  return {
    id: "loadConfirm",
    title: `Replace the ${nickname ?? "current"} franchise?`,
    rows: [{ key: "1", label: "Replace with the backup", on: true, action: "backupReplace" }, { key: "2", label: "Back up this one first", on: true, action: "backupHere" }, BACK],
  };
}
