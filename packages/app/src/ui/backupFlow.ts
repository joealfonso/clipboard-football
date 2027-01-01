// Back up and load a franchise (docs/specs/m4-save-backup-design.md, m4-save-backup-systems.md
// "Replacing and failure"): the two screens' state, the picker, the download, and replacing the
// stored franchise. The app hands over what it needs (BackupHost) and calls in at a few points.

import { buildBackup, compareBackup, readBackup, within, type BackupVerdict, type BuiltBackup } from "../engine/backup";
import type { FranchiseReply, FranchiseRequest, SaveFacts } from "../engine/protocol";
import { SLOW_MS } from "../engine/client";
import * as T from "./backupText";
import { h } from "./dom";
import { readStoredFranchise } from "./franchiseMenu";
import { noteSaveStored } from "./keepStorage";
import type { ScreenModel } from "./screens";
import { readFranchiseSave, swapFranchiseSave, type FranchiseRecord } from "./storage";
import { placeOf } from "./tokens";

/** Back up: `file` is undefined while it is being made, `facts` until the worker answers; `facts` null when the save won't open here. `unsaved`: the confirm it was opened from said so. */
export interface BackupScreen {
  readonly id: "backup";
  readonly record: FranchiseRecord;
  readonly unsaved: boolean;
  file?: BuiltBackup;
  facts?: SaveFacts | null;
}

interface LoadedFile {
  readonly savedAt: string;
  readonly save: unknown;
  readonly facts: SaveFacts;
}

/** What the confirm was drawn from. `here` is what he would lose (null: nothing), `stored` what was in storage then. */
interface Comparison {
  readonly stored: FranchiseRecord | undefined;
  readonly here: { readonly record: FranchiseRecord; readonly facts: SaveFacts | null; readonly unsaved: boolean } | null;
  readonly verdict: BackupVerdict;
}

export interface LoadScreen {
  readonly id: "loadConfirm";
  readonly file: LoadedFile;
  at: Comparison;
}

export type BackupOverlay = BackupScreen | LoadScreen;

export interface BackupHost {
  top(): unknown;
  /** Whether this window can store saves. */
  storage(): boolean;
  /** The franchise in memory, and whether its last write failed. */
  memory(): { readonly record: FranchiseRecord | undefined; readonly unsaved: boolean };
  /** Asks the worker; rejects when it fails in place of answering. */
  ask(req: FranchiseRequest): Promise<FranchiseReply>;
  /** Opens a screen; closing it comes back to the row with `from`'s action. */
  open(o: BackupOverlay, from: string): void;
  back(): void;
  render(): void;
  /** Sets the status line's message and shows it. */
  message(text: string): void;
  /** Puts the highlight and focus on the row with this action. */
  toRow(action: string): void;
  /** The screen was redrawn with other facts: from the top, highlight on Back, no press carried over. */
  redrawn(): void;
  /** Replies still out were meant for the franchise just replaced. */
  dropReplies(): void;
  /** The backup is stored and the worker has it open: everything of the old franchise goes, and it opens. */
  loaded(record: FranchiseRecord, opened: Extract<FranchiseReply, { op: "opened" }>, message: string): void;
  /** Takes `text` off the status line if it is still there. */
  unsay(text: string): void;
  /** Keeps this record in memory, stored or not: storage now holds something else than what the app last knew. */
  keep(record: FranchiseRecord, unsaved: boolean): void;
}

/** A check or a write in progress. */
interface Run {
  readonly screen: unknown;
  readonly text: string;
  /** Esc drops it. */
  readonly drops: boolean;
  shown: boolean;
}

/** How long after the picker closes its own Esc or Enter may still arrive. */
const PICKER_KEY_MS = 300;
/** A Blob URL is given back once the browser has surely started the download. */
const REVOKE_MS = 60_000;
const BACKUP_ACTIONS: ReadonlySet<string> = new Set(["backupOpen", "backupLoad", "backupDownload", "backupReplace", "backupHere"]);

/**
 * An iPhone or iPad Home Screen app, where a download can strand him (systems spec, Platforms).
 * iPadOS says it is a Mac, so a touch screen tells them apart.
 */
export function homeScreenApp(): boolean {
  if (typeof navigator === "undefined") return false;
  if ((navigator as Navigator & { standalone?: unknown }).standalone === true) return true;
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return ios && typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches;
}

const isBackup = (o: unknown): o is BackupScreen => (o as { id?: unknown } | undefined)?.id === "backup";
const isConfirm = (o: unknown): o is LoadScreen => (o as { id?: unknown } | undefined)?.id === "loadConfirm";
const teamsIn = (save: unknown): number => {
  const teams = (save as { teams?: unknown } | null)?.teams;
  return Array.isArray(teams) ? teams.length : 0;
};
const hereSave = (at: Comparison): unknown => at.here?.record.save;

export class BackupFlow {
  private run: Run | null = null;
  /** The last read of the stored franchise failed: there may be one, so nothing may be written. */
  private unread = false;
  private input: HTMLInputElement | null = null;
  /** The screen the picker was opened from; a file chosen on any other screen is ignored. */
  private pickedFrom: unknown = null;
  private pickerOpen = false;
  private pickerClosedAt = Number.NEGATIVE_INFINITY;
  /** The key now down picked a backup row: its repeats do nothing, on the next screen either. */
  private held = false;
  /** "Loaded from your backup": it stays until the next key. */
  private loadedNote: string | null = null;

  constructor(private readonly host: BackupHost) {}

  // ---------------------------------------------------------------- hooks

  /** Why Load a backup is off, or null. */
  loadOff(): string | null {
    return !this.host.storage() ? T.LOAD_STORAGE_OFF : this.unread ? T.LOAD_UNREAD_OFF : null;
  }

  /** A screen with a Load row opened: storage is read again, so Load goes off after a failed read and comes back after one that works. */
  opened(screen: unknown): void {
    if (!this.host.storage()) return;
    const settle = (unread: boolean): void => {
      if (this.unread === unread) return;
      this.unread = unread;
      if (this.host.top() === screen) this.host.render();
    };
    readFranchiseSave().then(() => settle(false), () => settle(true));
  }

  /** What the status line says while something runs here ("" before it is slow), or null when nothing does. */
  waiting(): string | null {
    return this.run === null || this.run.screen !== this.host.top() ? null : this.run.shown ? this.run.text : "";
  }

  /** A pick while a check or a write runs: only Esc does something, and only to a check. True when it was taken. */
  blocks(key: string): boolean {
    const run = this.run;
    if (run === null || run.screen !== this.host.top() || isBackup(run.screen)) return false;
    if (key === "Esc" && run.drops) {
      this.run = null;
      this.host.message("");
    }
    return true;
  }

  /** Keys before the app sees them. `actionOf`: the action of the row a key would pick. True when nothing else may take it. */
  key(e: KeyboardEvent, actionOf: (key: string) => string | undefined): boolean {
    if (!e.repeat && this.loadedNote !== null) {
      this.host.unsay(this.loadedNote);
      this.loadedNote = null;
    }
    if (e.key === "Tab") return false;
    const top = this.host.top();
    const mine = isBackup(top) || isConfirm(top) || (/^[1-7 ]$|^Enter$/.test(e.key) && BACKUP_ACTIONS.has(actionOf(e.key) ?? ""));
    if (e.repeat && !/^(Arrow|Page|Home$|End$)/.test(e.key) && (this.held || mine)) return true;
    // Its repeats do nothing until another key goes down.
    if (!e.repeat) this.held = true;
    // The Esc or Enter that closed the picker. Some browsers never say that it closed.
    const open = this.pickerOpen;
    this.pickerOpen = false;
    if ((e.key === "Escape" || e.key === "Enter") && (open || performance.now() - this.pickerClosedAt < PICKER_KEY_MS)) return true;
    if (this.blocks(e.key === "Escape" || e.key === "Backspace" ? "Esc" : "")) return true;
    if (!e.repeat) this.held = mine;
    return false;
  }

  /** Close or the phone's Back: no key, so the one that closed the picker isn't waited for any more. */
  noKey(): void {
    this.pickerOpen = false;
    this.pickerClosedAt = Number.NEGATIVE_INFINITY;
  }

  /** A row's action. True when it was one of these. */
  act(action: string): boolean {
    const top = this.host.top();
    switch (action) {
      case "backupOpen": {
        const { record } = this.host.memory();
        if (record !== undefined) this.openBackup(record, false, action);
        return true;
      }
      case "backupHere":
        if (isConfirm(top) && top.at.here !== null) this.openBackup(top.at.here.record, top.at.here.unsaved, action);
        return true;
      case "backupDownload":
        if (isBackup(top)) this.download(top);
        return true;
      case "backupLoad":
        this.pickFile(top);
        return true;
      case "backupReplace":
        if (isConfirm(top)) void this.replace(top);
        return true;
      default:
        return false;
    }
  }

  model(o: BackupOverlay): ScreenModel {
    if (o.id === "loadConfirm") return T.loadConfirmScreen(o.at.here === null ? undefined : this.nickname(o.at));
    const app = homeScreenApp();
    return T.backupScreen({ homeScreenApp: app, off: app ? T.NO_SHARE_OFF : o.file === undefined ? T.PREPARING_OFF : o.file.ok ? null : T.NO_FILE_OFF });
  }

  // ---------------------------------------------------------------- back up

  private openBackup(record: FranchiseRecord, unsaved: boolean, from: string): void {
    const o: BackupScreen = { id: "backup", record, unsaved };
    const run = this.begin(o, T.WORKING, true);
    this.host.open(o, from);
    // No file where it can't be handed over.
    const file: Promise<BuiltBackup> = homeScreenApp() ? Promise.resolve({ ok: false }) : buildBackup(record, new Date());
    const show = (): void => {
      if (this.host.top() === o) this.host.render();
    };
    void file.then((built) => {
      if (this.run === run) this.run = null;
      o.file = built;
      show();
      if (!built.ok && !homeScreenApp() && this.host.top() === o) this.host.message(T.COULDNT_MAKE);
    });
    // The download never waits for the worker: its lines fill in when it answers.
    void this.factsOf(record.save).then((facts) => {
      o.facts = facts;
      show();
    });
  }

  private download(o: BackupScreen): void {
    if (homeScreenApp() || o.file?.ok !== true) return;
    const url = URL.createObjectURL(new Blob([o.file.text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = o.file.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), REVOKE_MS);
    this.host.message(T.downloadedText(o.file.name));
  }

  // ---------------------------------------------------------------- load

  /** Opens the file picker, inside the key press or tap that asked for it. */
  private pickFile(screen: unknown): void {
    const input = (this.input ??= this.makeInput());
    this.pickedFrom = screen;
    // The same file twice is a change both times.
    input.value = "";
    this.pickerOpen = true;
    this.host.message("");
    input.click();
  }

  private makeInput(): HTMLInputElement {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.hidden = true;
    const closed = (): void => {
      if (!this.pickerOpen) return;
      this.pickerOpen = false;
      this.pickerClosedAt = performance.now();
    };
    input.addEventListener("change", () => {
      closed();
      const file = input.files?.[0];
      const screen = this.pickedFrom;
      if (file !== undefined && this.host.top() === screen) void this.check(file, screen);
    });
    input.addEventListener("cancel", () => {
      closed();
      if (this.host.top() === this.pickedFrom && this.waiting() === null) this.settle(T.NO_FILE_CHOSEN);
    });
    window.addEventListener("focus", closed);
    document.body.append(input);
    return input;
  }

  /** Reads and checks a file, then opens the confirm. Writes nothing. */
  private async check(file: File, screen: unknown): Promise<void> {
    if (this.waiting() !== null) return;
    const run = this.begin(screen, T.CHECKING, true);
    const read = await readBackup(file, (save) => this.host.ask({ op: "checkSave", save }));
    if (this.run !== run) return;
    if (this.host.top() !== screen) {
      this.run = null;
      return;
    }
    if (!read.ok) {
      this.run = null;
      return this.settle(T.REFUSED[read.reason]);
    }
    let stored: FranchiseRecord | undefined;
    try {
      stored = await readFranchiseSave();
      this.unread = false;
    } catch {
      this.unread = true;
      if (this.run !== run) return;
      this.run = null;
      if (this.host.top() !== screen) return;
      this.host.render();
      return this.settle("");
    }
    const at = await this.compare(read, stored);
    if (this.run !== run) return;
    this.run = null;
    if (this.host.top() !== screen) return;
    if (at.verdict.verdict === "identical") return this.settle(T.NOTHING_TO_LOAD);
    this.host.message("");
    this.host.open({ id: "loadConfirm", file: read, at }, "backupLoad");
  }

  /** The file against what's here: the copy in memory after a failed write (he is playing it), else the stored one, which another tab may have moved on. */
  private async compare(file: LoadedFile, stored: FranchiseRecord | undefined, was?: Comparison): Promise<Comparison> {
    const memory = this.host.memory();
    const unsaved = memory.record !== undefined && (memory.unsaved || stored === undefined);
    const record = unsaved ? memory.record : stored;
    if (record === undefined) return { stored, here: null, verdict: compareBackup(file, null) };
    const facts = was?.here?.record === record ? was.here.facts : await this.factsOf(record.save);
    return { stored, here: { record, facts, unsaved }, verdict: compareBackup(file, { facts, stored: stored?.save, ...(unsaved ? { unsaved: record.save } : {}) }) };
  }

  /** Writes the backup, then opens it. Until both have worked, the old franchise stays stored and running. */
  private async replace(o: LoadScreen): Promise<void> {
    if (this.waiting() !== null) return;
    const run = this.begin(o, T.LOADING, false);
    const next: FranchiseRecord = { writtenAt: o.file.savedAt, save: o.file.save };
    const failed = (): void => {
      this.run = null;
      if (this.host.top() !== o) return;
      this.host.toRow("back");
      this.host.message(T.writeFailedText(o.at.here === null ? undefined : this.nickname(o.at)));
    };
    let swapped: Awaited<ReturnType<typeof swapFranchiseSave>>;
    try {
      swapped = await swapFranchiseSave(o.at.stored, next);
    } catch {
      return failed();
    }
    if (!swapped.written) return this.redraw(o, run, await this.compare(o.file, swapped.now), T.HERE_CHANGED);
    this.host.dropReplies();
    const reply = await within(() => this.host.ask({ op: "load", save: next.save })).catch(() => null);
    if (reply?.op !== "opened") {
      // After an earlier put-back failed, what is stored is this file itself: writing it over itself would put nothing back.
      const { stored, here } = o.at;
      const fileStored = stored !== undefined && JSON.stringify(stored.save) === JSON.stringify(next.save);
      if (fileStored && here === null) return this.notPutBack(o, run, next, null);
      const old = fileStored && here !== null ? here.record : stored;
      const back = await swapFranchiseSave(next, old).catch(() => null);
      if (back?.written !== true) return this.notPutBack(o, run, next, back);
      if (old === stored || old === undefined) return failed();
      // His franchise was only in memory, and now it is stored again.
      this.host.keep(old, false);
      return this.redraw(o, run, await this.compare(o.file, old, o.at), T.writeFailedText(this.nickname(o.at)));
    }
    noteSaveStored();
    this.run = null;
    this.loadedNote = T.loadedText(o.file.facts, teamsIn(next.save));
    this.host.loaded(next, reply, this.loadedNote);
  }

  /**
   * The worker refused the file and the old record isn't back in storage. `back`: another tab wrote
   * first; null: the write failed, so the file (`next`) is still stored.
   */
  private async notPutBack(o: LoadScreen, run: Run, next: FranchiseRecord, back: { readonly now: FranchiseRecord | undefined } | null): Promise<void> {
    const was = o.at;
    const now = back === null ? await readFranchiseSave().catch(() => next) : back.now;
    // The franchise he had is only in memory now. With none, memory follows storage, so the menu doesn't say there is nothing.
    if (was.here !== null) this.host.keep(was.here.record, true);
    else if (now !== undefined) this.host.keep(now, false);
    if (back === null && was.here === null) return this.redraw(o, run, { ...was, stored: now }, T.FILE_KEPT);
    const at = await this.compare(o.file, now, was);
    // Storage may hold this very file: what counts here is how it compares with the franchise in memory.
    const verdict = at.verdict.verdict === "identical" && at.here !== null && at.here.unsaved ? compareBackup(o.file, { facts: at.here.facts, stored: undefined, unsaved: at.here.record.save }) : at.verdict;
    this.redraw(o, run, { ...at, verdict }, back === null ? T.notPutBackText(this.nickname(at)) : T.HERE_CHANGED);
  }

  /** The confirm again, from other facts. */
  private redraw(o: LoadScreen, run: Run, at: Comparison, message: string): void {
    if (this.run === run) this.run = null;
    if (this.host.top() !== o) return;
    if (at.verdict.verdict === "identical") {
      this.host.back();
      return this.settle(T.NOTHING_TO_LOAD);
    }
    o.at = at;
    this.host.redrawn();
    this.host.message(message);
  }

  // ---------------------------------------------------------------- shared

  /** `slow`: its text shows only once it has taken SLOW_MS. */
  private begin(screen: unknown, text: string, slow: boolean): Run {
    const run: Run = { screen, text, drops: slow, shown: !slow };
    this.run = run;
    if (slow) {
      setTimeout(() => {
        if (this.run !== run) return;
        run.shown = true;
        this.host.message("");
      }, SLOW_MS);
    }
    this.host.message("");
    return run;
  }

  /** Back on the Load row, with what came of it. */
  private settle(text: string): void {
    this.host.toRow("backupLoad");
    this.host.message(text);
  }

  /** Where a save stands, from the worker; null when it won't open here. */
  private factsOf(save: unknown): Promise<SaveFacts | null> {
    return within(() => this.host.ask({ op: "checkSave", save })).then(
      (r) => (r.op === "saveChecked" && r.ok ? r.facts : null),
      () => null,
    );
  }

  /** The nickname of the franchise here, null when it can't be read. */
  private nickname(at: Comparison): string | null {
    return at.here?.facts?.team.nickname ?? readStoredFranchise(hereSave(at))?.team.nickname ?? null;
  }

  // ---------------------------------------------------------------- drawing

  /** The screen's text, over its rows. */
  body(o: BackupOverlay): HTMLElement[] {
    return o.id === "backup" ? this.backupBody(o) : this.confirmBody(o);
  }

  private backupBody(o: BackupScreen): HTMLElement[] {
    const { facts, file } = o;
    const known = readStoredFranchise(o.record.save);
    const team = facts?.team ?? known?.team;
    const time = T.savedTime(o.record.writtenAt);
    const seed = facts?.seed ?? known?.seed;
    const where = facts === null || facts === undefined ? "" : `, ${T.standing(facts, teamsIn(o.record.save))}`;
    const memory = this.host.memory();
    const unsaved = o.unsaved || (memory.unsaved && memory.record === o.record);
    const rest = `${unsaved ? T.NOT_SAVED : time === null ? "Saved time unknown." : `Last saved ${time}.`}${seed === undefined ? "" : ` Seed ${seed}.`}`;
    const game = facts === null || facts === undefined ? null : T.ownGameText(facts);
    return [
      h("p", {}, team === undefined ? null : h("span", { class: "strong" }, `${placeOf(team.nickname, team.place)} ${team.nickname}`), team === undefined ? rest : `${where}. ${rest}`),
      h("p", {}, T.COPY_AS_OF_NOW),
      ...(game === null ? [] : [h("p", {}, game)]),
      ...(file?.ok === true ? [h("p", { class: "file-name" }, ...breakable(file.name), ", ", h("span", { "aria-hidden": "true" }, `${T.megabytes(file.bytes)} MB`), h("span", { class: "visually-hidden" }, `${T.megabytes(file.bytes)} megabytes`))] : []),
    ];
  }

  private confirmBody(o: LoadScreen): HTMLElement[] {
    const { file, at } = o;
    const verdict = T.verdictText(at.verdict, at.here?.facts ?? null, file.facts);
    const game = T.fileGameText(file.facts);
    const side = (id: string, heading: string, line: string, more: string | null = null): HTMLElement =>
      h("section", { id }, h("h3", { class: "strong" }, heading), " ", h("p", {}, line), more === null ? null : h("p", { class: "load-unsaved" }, more));
    const here = at.here;
    return [
      ...(verdict === null ? [] : [h("p", { class: "load-verdict" }, h("span", { class: "strong" }, verdict.lead), verdict.rest === "" ? null : ` ${verdict.rest}`)]),
      h(
        "div",
        { class: "load-sides" },
        // After a matching copy, "Back it up first" would contradict the verdict, which already says it isn't saved.
        here === null ? null : side("load-here", "Here now:", copyLine(here.record.writtenAt, here.record.save, here.facts), here.unsaved && at.verdict.verdict !== "matchesUnsaved" ? T.UNSAVED_HERE : null),
        side("load-file", "In the file:", copyLine(file.savedAt, file.save, file.facts)),
      ),
      ...(game === null ? [] : [h("p", {}, game)]),
      ...(file.facts.warnings.length === 0 ? [] : [h("p", {}, T.LOAD_WARNINGS)]),
      ...(here === null ? [] : [h("p", {}, T.ONLY_A_BACKUP)]),
    ];
  }

  /** What the rows' group is called: on the confirm the title and the verdict, so focus on Back reads them first. */
  groupLabel(o: BackupOverlay, title: string): string {
    const v = o.id === "backup" ? null : T.verdictText(o.at.verdict, o.at.here?.facts ?? null, o.file.facts);
    return v === null ? title : `${title} ${v.lead}${v.rest === "" ? "" : ` ${v.rest}`}`;
  }
}

/** One franchise on the confirm: "Cobalt Bay Herons, week 5, 3-1. Saved Dec 26, 2:30 PM. Seed 2026." */
function copyLine(savedAt: string, save: unknown, facts: SaveFacts | null): string {
  const time = T.savedTime(savedAt);
  const saved = time === null ? "Saved time unknown." : `Saved ${time}.`;
  if (facts !== null) return `${placeOf(facts.team.nickname, facts.team.place)} ${facts.team.nickname}, ${T.standing(facts, teamsIn(save))}. ${saved} Seed ${facts.seed}.`;
  const known = readStoredFranchise(save);
  return `${T.WONT_OPEN} ${known === null ? "" : `${placeOf(known.team.nickname, known.team.place)} ${known.team.nickname}. `}${saved}${known === null ? "" : ` Seed ${known.seed}.`}`;
}

/**
 * On a phone the rows stay at the bottom while the text scrolls, unless they would take more than half
 * the height (large text): then they follow it.
 */
export function fitBackupFoot(menu: HTMLElement): void {
  const foot = menu.querySelector<HTMLElement>(".backup-foot");
  foot?.classList.toggle("follow", foot.offsetHeight > menu.clientHeight / 2);
}

/** The name with a break allowed after each hyphen. */
function breakable(name: string): (HTMLElement | string)[] {
  return name.split("-").flatMap((part, i, all) => (i === all.length - 1 ? [part] : [`${part}-`, h("wbr")]));
}
