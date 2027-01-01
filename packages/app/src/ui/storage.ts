// Settings (localStorage), the autosave (IndexedDB) and the local playtest log. Nothing leaves the
// browser. Every call tolerates blocked storage (private windows, denied permission): the game
// plays and the status line says it can't be saved.

import type { AutoAdvance, DefenseSetting, LabelContent, MarkLabelSetting, MotionSetting, SpeedSetting, TextSize } from "./screens";

export interface Settings {
  textSize: TextSize;
  reducedMotion: MotionSetting;
  markLabels: MarkLabelSetting;
  speed: SpeedSetting;
  /** What each mark's label shows: jersey number, overall rating, or both (usability pass U7). */
  labelContent: LabelContent;
  /** Plays with nothing to decide run without waiting for Space (calling screen pass Q1); Off by default. */
  autoAdvance: AutoAdvance;
  /** Who calls your defense (docs/specs/m2-auto-defense.md); Played by default. */
  defense: DefenseSetting;
}

/**
 * The mark label default: the player's overall (Joseph, 2026-11-14: one label per mark, the
 * overall by default; the setting switches to the jersey number).
 */
export const DEFAULT_LABEL_CONTENT: LabelContent = "rating";

const SETTINGS_KEY = "clipboard-football.settings";
const LOG_KEY = "clipboard-football.log";
export const DEFAULT_SETTINGS: Settings = { textSize: 100, reducedMotion: "system", markLabels: "involved", speed: "1x", labelContent: DEFAULT_LABEL_CONTENT, autoAdvance: "off", defense: "played" };

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw === null) return { ...DEFAULT_SETTINGS };
    // ratingLabels is the setting before the usability pass (true: the rating was shown), and
    // "both" a label mode that no longer exists: both migrate to the overall.
    const v = JSON.parse(raw) as Partial<Settings> & { ratingLabels?: unknown };
    return {
      textSize: [100, 125, 150, 200].includes(v.textSize as number) ? (v.textSize as TextSize) : DEFAULT_SETTINGS.textSize,
      reducedMotion: v.reducedMotion === "on" || v.reducedMotion === "off" ? v.reducedMotion : "system",
      markLabels: v.markLabels === "all" || v.markLabels === "none" ? v.markLabels : "involved",
      // Its shape only: the steps load with the game data, and the app drops a speed that isn't one then (knownSpeed).
      speed: v.speed === "skip" || (typeof v.speed === "string" && /^\d+(\.\d+)?x$/.test(v.speed)) ? v.speed : "1x",
      labelContent:
        v.labelContent === "number" || v.labelContent === "rating"
          ? v.labelContent
          : (v.labelContent as unknown) === "both" || v.ratingLabels === true
            ? "rating"
            : v.ratingLabels === false
              ? "number"
              : DEFAULT_LABEL_CONTENT,
      // A stored setting from before Q1 has no field: Off (decision 17 holds by default).
      autoAdvance: v.autoAdvance === "noDecision" || v.autoAdvance === "all" ? v.autoAdvance : "off",
      defense: v.defense === "auto" ? "auto" : "played",
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/**
 * The stacked call sheet's one-time help ("Hold a row to see it on the field..."), phone layout spec,
 * Layout (Stacked): seen once a row has been held. Kept beside the settings, not in them: it is a
 * note the app keeps, not a choice on the Settings screen.
 */
const TOUCH_HINT_KEY = "clipboard-football.touchHintSeen";

export function loadTouchHintSeen(): boolean {
  try {
    return localStorage.getItem(TOUCH_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveTouchHintSeen(): void {
  try {
    localStorage.setItem(TOUCH_HINT_KEY, "1");
  } catch {
    // Blocked storage: the help shows again next time.
  }
}

/**
 * The replay Paths toggle (docs/specs/m2-hide-paths-replay-toggle.md, decision 6): "1" when on,
 * absent when off, so the default is off. Kept beside the settings, not in them or in the save: a
 * view choice, not a Settings row. Blocked storage: it works for the page and says nothing.
 */
const REPLAY_PATHS_KEY = "clipboard-football.replayPaths";

export function loadReplayPaths(): boolean {
  try {
    return localStorage.getItem(REPLAY_PATHS_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveReplayPaths(on: boolean): void {
  try {
    if (on) localStorage.setItem(REPLAY_PATHS_KEY, "1");
    else localStorage.removeItem(REPLAY_PATHS_KEY);
  } catch {
    // Blocked storage: the toggle lasts for this page.
  }
}

/** Stores the settings; false when the browser refused (they last for this page: Settings says so). */
export function saveSettings(s: Settings): boolean {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------- autosave

const DB = "clipboard-football";
const STORE = "saves";
const KEY = "current";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = indexedDB.open(DB, 1);
    } catch (e) {
      reject(e as Error);
      return;
    }
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB failed to open"));
    req.onblocked = () => reject(new Error("IndexedDB is blocked"));
  });
}

async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const r = f(t.objectStore(STORE));
      // Written only once the transaction commits: a full disk can abort it after the request succeeds.
      t.oncomplete = () => resolve(r.result);
      t.onabort = () => reject(t.error ?? r.error ?? new Error("IndexedDB transaction aborted"));
      r.onerror = () => reject(r.error ?? new Error("IndexedDB request failed"));
    });
  } finally {
    db.close();
  }
}

/** Whether this window can store a save at all. */
export async function storageAvailable(): Promise<boolean> {
  try {
    if (typeof indexedDB === "undefined") return false;
    await tx("readonly", (s) => s.count());
    return true;
  } catch {
    return false;
  }
}

export async function readSave(): Promise<unknown> {
  return tx("readonly", (s) => s.get(KEY));
}

export async function writeSave(save: unknown, now: Date = new Date()): Promise<void> {
  await tx("readwrite", (s) => s.put(save, KEY));
  // When it was written, beside the save (not in it: the save format is unchanged), so the main
  // menu opens on whichever of this and the franchise was written last (franchise screens F1, FR2).
  try {
    localStorage.setItem(QUICK_WRITTEN_KEY, now.toISOString());
  } catch {
    // Without the time the quick save counts as the older one; nothing else reads it.
  }
}

const QUICK_WRITTEN_KEY = "clipboard-football.saveWrittenAt";

/** When the quick game's save was last written (ISO), or null when this browser never stored the time. */
export function quickSaveWrittenAt(): string | null {
  try {
    return localStorage.getItem(QUICK_WRITTEN_KEY);
  } catch {
    return null;
  }
}

export async function deleteSave(): Promise<void> {
  await tx("readwrite", (s) => s.delete(KEY));
}

/**
 * Moves the current save aside under "set-aside-<time>" in the same store, so a save that can't
 * be resumed is kept for a bug report rather than deleted, and the slot is free for a new game.
 * Returns the key it was kept under, or null when there was no save. Rejects when the save couldn't
 * be read or copied: it is then still in its slot, and starting a new game would replace it.
 */
export async function setSaveAside(now: Date = new Date()): Promise<string | null> {
  const save = await readSave();
  if (save === undefined) return null;
  const key = `set-aside-${now.toISOString()}`;
  await tx("readwrite", (s) => s.put(save, key));
  // Kept now, so a slot that can't be cleared doesn't matter: the new game's first save replaces it.
  await deleteSave().catch(() => undefined);
  return key;
}

// ---------------------------------------------------------------- franchise save

/**
 * Franchise mode's save (M4 milestone H, H7): its own record in the same store, under its own key,
 * so it and the single-game autosave never overwrite each other. The record wraps the franchise
 * state the worker hands over (`save`) with the time it was written; the time lives here, never in
 * the state (spec H3). The worker checks the save in full when it is loaded.
 */
const FRANCHISE_KEY = "franchise";

export interface FranchiseRecord {
  /** ISO time of the write, for the status line. */
  readonly writtenAt: string;
  /** The franchise state as the worker's `saved` reply gave it. */
  readonly save: unknown;
}

/**
 * The stored franchise record, or undefined when there is none. Anything else under the key is
 * handed on as the save, for the worker to refuse as damaged; the record itself is left as it was.
 */
export async function readFranchiseSave(): Promise<FranchiseRecord | undefined> {
  return asRecord(await tx("readonly", (s) => s.get(FRANCHISE_KEY)));
}

function asRecord(r: unknown): FranchiseRecord | undefined {
  if (r === undefined) return undefined;
  const rec = r as Partial<FranchiseRecord> | null;
  return typeof rec === "object" && rec !== null && typeof rec.writtenAt === "string" && "save" in rec ? { writtenAt: rec.writtenAt, save: rec.save } : { writtenAt: "", save: r };
}

export async function writeFranchiseSave(save: unknown, now: Date = new Date()): Promise<void> {
  const record: FranchiseRecord = { writtenAt: now.toISOString(), save };
  await tx("readwrite", (s) => s.put(record, FRANCHISE_KEY));
}

/**
 * Puts `next` in place of `expected` (undefined: none) in one transaction, so no other tab can write
 * between the compare and the write. When something else is stored now, nothing is written and `now`
 * is what that is. Rejects, with the old record kept, when the read or the write fails.
 */
export async function swapFranchiseSave(expected: FranchiseRecord | undefined, next: FranchiseRecord | undefined): Promise<{ readonly written: true } | { readonly written: false; readonly now: FranchiseRecord | undefined }> {
  let same = false;
  const found = await tx("readwrite", (s) => {
    const read = s.get(FRANCHISE_KEY) as IDBRequest<unknown>;
    // An exception in here aborts the transaction.
    read.onsuccess = () => {
      same = JSON.stringify(asRecord(read.result)) === JSON.stringify(expected);
      if (!same) return;
      if (next === undefined) s.delete(FRANCHISE_KEY);
      else s.put(next, FRANCHISE_KEY);
    };
    return read;
  });
  return same ? { written: true } : { written: false, now: asRecord(found) };
}

export async function deleteFranchiseSave(): Promise<void> {
  await tx("readwrite", (s) => s.delete(FRANCHISE_KEY));
}

// ---------------------------------------------------------------- local playtest log

/** Counts for the gate playtest (design "How the gate is tested"); kept in this browser only. */
export interface PlayLog {
  gamesStarted: number;
  /** Every game's seed and league seed, so any game can be replayed (CLAUDE.md: log the seed with every game). Last 200. */
  games?: { seed: number; leagueSeed: number; at: string }[];
  gamesFinished: number;
  detailsOpens: number;
  challenges: number;
  sameCalls: number;
  /** Earlier call picks (U5); absent in a log from before the calling screen pass. */
  earlierCalls?: number;
  /** Dead balls the app continued itself (Q1); absent in an older log. */
  autoAdvanced?: number;
  /** M3 Home counters (assumption A1): calls from picks 1-3, Same call, All calls, and Why opens; absent in older logs. */
  homePick1?: number;
  homePick2?: number;
  homePick3?: number;
  homeSameCall?: number;
  homeAllCalls?: number;
  whyOpens?: number;
  escBackOuts: number;
  /** Seconds from a request appearing to the answer, last 500. */
  deadBallSeconds: number[];
  /**
   * FR18 (docs/specs/m4-franchise-screens.md): the trade screen's events, last 500; absent in an
   * older log. `open`: the screen opened; `offer`: a Propose and its answer (with both value changes
   * when the answer carries them); `closed`: Trades or Propose pressed while trading is closed, with
   * the reason; `afterNo`: what he did next after a no (changed the offer, changed partner, proposed
   * again, or left).
   */
  trades?: TradeLogEntry[];
  /** FR18: one entry per franchise draft (by seed and team); absent in an older log. */
  drafts?: DraftLogEntry[];
  /**
   * FR18 ("does he notice his auto-drafted team ranks near the top"): each time a screen that shows
   * his team's average rank opens (the recap, his roster, Compare teams, League's Teams tab), with
   * the rank shown when known. Exposure, not attention. Last 500.
   */
  rankViews?: { readonly at: string; readonly seed: number | null; readonly screen: "recap" | "roster" | "compare" | "leagueTeams"; readonly phase: string | null; readonly rank?: number }[];
}

/**
 * FR18's draft questions the app can count: when the draft started (first opened) and ended (wall
 * clock), the round of the first Auto-pick, the rounds where Auto-draft the rest was turned on (the
 * hand-off), and per user pick how it was made, the position-tab changes since his last pick, and
 * whether it went through the extra-player guard (a likely wrong pick, asked about in the playtest).
 */
/** FR18's active draft time: a gap between inputs in the draft room counts at most this (the player stepped away). */
export const DRAFT_IDLE_MS = 60_000;

export interface DraftLogEntry {
  readonly seed: number;
  readonly userTeam: string;
  readonly startedAt: string;
  endedAt?: string;
  firstAutoPickRound?: number;
  handOffRounds?: number[];
  /** Active time in the draft room, ms: time hidden is not counted, and a gap between inputs counts at most DRAFT_IDLE_MS. */
  activeMs?: number;
  /** Compare teams and roster screens opened during the draft, with the round open then ("did he check needs at round 10"). Last 500 per draft. */
  views?: { readonly what: "compare" | "roster"; readonly round: number; readonly teamId?: string; readonly at: string }[];
  /** Each of the user's picks: how it was made, his position and the board's tab then (FR18: the first K and P pick and how). */
  readonly picks: { readonly overallPick: number; readonly round: number; readonly by: "hand" | "autoPick" | "autoDraft"; readonly position?: string; readonly tab?: string; readonly tabChanges: number; readonly extra?: boolean; readonly at: string }[];
}

export interface TradeLogEntry {
  readonly at: string;
  readonly event: "open" | "offer" | "closed" | "afterNo";
  readonly seed: number | null;
  readonly phase: string | null;
  readonly week: number | null;
  readonly partner?: string;
  readonly give?: number;
  readonly get?: number;
  readonly answer?: string;
  readonly userGap?: number;
  /** Logged, never shown (F10): the partner's gap, so the playtest can see whether he finds the acceptance line. */
  readonly partnerGap?: number;
  /** The meter's word for the partner when the offer was proposed: "They gain", "They lose" or "No change". */
  readonly meterWord?: string;
  readonly reason?: string;
  readonly next?: "changed" | "partner" | "proposedAgain" | "left";
}

/** The stored log, its counters from later passes defaulted to 0 (an old log has none); null with no log or blocked storage. */
export function readLog(): PlayLog | null {
  try {
    const raw = localStorage.getItem(LOG_KEY);
    if (raw === null) return null;
    const l = JSON.parse(raw) as PlayLog;
    return {
      ...l,
      earlierCalls: l.earlierCalls ?? 0,
      autoAdvanced: l.autoAdvanced ?? 0,
      homePick1: l.homePick1 ?? 0,
      homePick2: l.homePick2 ?? 0,
      homePick3: l.homePick3 ?? 0,
      homeSameCall: l.homeSameCall ?? 0,
      homeAllCalls: l.homeAllCalls ?? 0,
      whyOpens: l.whyOpens ?? 0,
    };
  } catch {
    return null;
  }
}

export function bumpLog(f: (l: PlayLog) => void): void {
  try {
    const l: PlayLog = readLog() ?? { gamesStarted: 0, gamesFinished: 0, detailsOpens: 0, challenges: 0, sameCalls: 0, earlierCalls: 0, autoAdvanced: 0, homePick1: 0, homePick2: 0, homePick3: 0, homeSameCall: 0, homeAllCalls: 0, whyOpens: 0, escBackOuts: 0, deadBallSeconds: [] };
    f(l);
    if (l.deadBallSeconds.length > 500) l.deadBallSeconds = l.deadBallSeconds.slice(-500);
    if (l.games !== undefined && l.games.length > 200) l.games = l.games.slice(-200);
    if (l.trades !== undefined && l.trades.length > 500) l.trades = l.trades.slice(-500);
    if (l.drafts !== undefined && l.drafts.length > 20) l.drafts = l.drafts.slice(-20);
    if (l.rankViews !== undefined && l.rankViews.length > 500) l.rankViews = l.rankViews.slice(-500);
    for (const d of l.drafts ?? []) if (d.views !== undefined && d.views.length > 500) d.views = d.views.slice(-500);
    localStorage.setItem(LOG_KEY, JSON.stringify(l));
  } catch {
    // The log is a convenience for the playtest; losing it never blocks play.
  }
}
