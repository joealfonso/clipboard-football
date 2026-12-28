// The franchise backup file (docs/specs/m4-save-backup-systems.md): building one, reading one, and
// saying which of two copies is further along. Runs on the UI thread, so it imports no value from
// the sim or the shared root; only the worker can say whether a save loads (`checkSave`). Nothing
// here writes anything.

import type { FranchisePhase } from "@clipboard-football/shared";
import type { FranchiseReply, SaveFacts } from "./protocol";
import { sha256 } from "./sha256";

export const BACKUP_FORMAT = "clipboard-football-franchise";
export const BACKUP_FILE_VERSION = 1;
/** The largest file read (designed): 16 MB. */
export const BACKUP_MAX_BYTES = 16 * 1024 * 1024;
/** How far into a file that doesn't parse our format string still marks it as ours. */
const HEADER_CHARS = 200;
/**
 * Nesting past this counts as damage. Whether JSON.stringify overflows on deep nesting depends on the
 * browser, so the limit is set here. A save is about ten levels deep.
 */
const MAX_DEPTH = 1000;
/** The longest a file read or a worker check may take (designed), so a stuck one ends in a refusal. */
export const BACKUP_WAIT_MS = 60_000;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A time exactly as toISOString writes it. */
function isIsoTime(v: unknown): v is string {
  if (typeof v !== "string") return false;
  const t = new Date(v);
  return !Number.isNaN(t.getTime()) && t.toISOString() === v;
}

const digest = (json: string): Promise<string> => sha256(new TextEncoder().encode(json));

// ---------------------------------------------------------------- building

/** The user's team nickname as the file name takes it, or null when the save doesn't give one (a stored franchise that won't open is still exported). */
function nicknameSlug(save: unknown): string | null {
  if (!isObj(save) || !isObj(save["settings"]) || !Array.isArray(save["teams"])) return null;
  const me = save["settings"]["userTeam"];
  const team = (save["teams"] as unknown[]).find((t) => isObj(t) && typeof me === "string" && t["id"] === me);
  const nickname = isObj(team) ? team["nickname"] : undefined;
  if (typeof nickname !== "string") return null;
  const slug = nickname.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "");
  return slug === "" ? null : slug;
}

function fileName(save: unknown, savedAt: string): string {
  const t = new Date(savedAt);
  const two = (n: number): string => String(n).padStart(2, "0");
  return `clipboard-football-${nicknameSlug(save) ?? "franchise"}-${t.getFullYear()}-${two(t.getMonth() + 1)}-${two(t.getDate())}-${two(t.getHours())}${two(t.getMinutes())}.json`;
}

/** `bytes`: the file's size. */
export type BuiltBackup = { readonly ok: true; readonly name: string; readonly text: string; readonly bytes: number } | { readonly ok: false };

/** The backup file for a franchise record (ui/storage.ts FranchiseRecord). `ok: false` when the save can't be turned into JSON. */
export async function buildBackup(record: { readonly writtenAt: string; readonly save: unknown }, now: Date): Promise<BuiltBackup> {
  try {
    const json = JSON.stringify(record.save) as string | undefined;
    if (json === undefined) return { ok: false };
    const savedAt = isIsoTime(record.writtenAt) ? record.writtenAt : now.toISOString();
    const header = JSON.stringify({ format: BACKUP_FORMAT, fileVersion: BACKUP_FILE_VERSION, savedAt, sha256: await digest(json) });
    const text = `${header.slice(0, -1)},"save":${json}}`;
    return { ok: true, name: fileName(record.save, savedAt), text, bytes: new TextEncoder().encode(text).length };
  } catch {
    return { ok: false };
  }
}

// ---------------------------------------------------------------- reading

export type BackupRefusal = "tooBig" | "unreadable" | "wrongFile" | "damaged" | "cantRead";
export type ReadBackup = { readonly ok: true; readonly savedAt: string; readonly save: unknown; readonly facts: SaveFacts } | { readonly ok: false; readonly reason: BackupRefusal };

/** The promise `start` gives, or a rejection when it throws, rejects or takes longer than BACKUP_WAIT_MS. */
export function within<T>(start: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("no answer in time")), BACKUP_WAIT_MS);
    const settle = <A>(f: (a: A) => void) => (a: A): void => {
      clearTimeout(timer);
      f(a);
    };
    Promise.resolve().then(start).then(settle(resolve), settle(reject));
  });
}

/** Level by level, so depth itself can't overflow the stack. */
function deeperThan(limit: number, root: unknown): boolean {
  let level: unknown[] = [root];
  for (let depth = 0; level.length > 0; depth++) {
    if (depth > limit) return true;
    const next: unknown[] = [];
    for (const v of level) if (typeof v === "object" && v !== null) for (const x of Object.values(v)) if (typeof x === "object" && x !== null) next.push(x);
    level = next;
  }
  return false;
}

/**
 * The spec's import checks 1 to 6, in order; the first that fails names the refusal. `check` sends
 * the save to the worker (`checkSave`) and resolves its reply. Never rejects.
 */
export async function readBackup(file: { readonly size: number; text(): Promise<string> }, check: (save: unknown) => Promise<FranchiseReply>): Promise<ReadBackup> {
  const refuse = (reason: BackupRefusal): ReadBackup => ({ ok: false, reason });
  if (file.size > BACKUP_MAX_BYTES) return refuse("tooBig");
  let text: string;
  try {
    text = (await within(() => file.text())).replace(/^\uFEFF/, "");
  } catch {
    return refuse("unreadable");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return refuse(text.trimStart().startsWith("{") && text.slice(0, HEADER_CHARS).includes(BACKUP_FORMAT) ? "damaged" : "wrongFile");
  }
  if (!isObj(parsed) || parsed["format"] !== BACKUP_FORMAT) return refuse("wrongFile");
  const version = parsed["fileVersion"];
  if (version !== BACKUP_FILE_VERSION) return refuse(Number.isInteger(version) && (version as number) > BACKUP_FILE_VERSION ? "cantRead" : "damaged");

  const { savedAt, save } = parsed;
  if (!isIsoTime(savedAt) || save === undefined) return refuse("damaged");
  try {
    if (deeperThan(MAX_DEPTH, save) || (await digest(JSON.stringify(save))) !== parsed["sha256"]) return refuse("damaged");
  } catch {
    return refuse("damaged");
  }

  try {
    const reply = await within(() => check(save));
    return reply.op === "saveChecked" && reply.ok ? { ok: true, savedAt, save, facts: reply.facts } : refuse("cantRead");
  } catch {
    return refuse("cantRead");
  }
}

// ---------------------------------------------------------------- comparing

/**
 * What to compare a file with. `facts`: the worker's check of the franchise here, the copy in memory
 * when there is one. Null: it won't open. `stored`: the save in this browser's storage, undefined when there is none.
 * `unsaved`: the copy in memory when its write failed, so it is ahead of the stored one.
 */
export interface FranchiseHere {
  readonly facts: SaveFacts | null;
  readonly stored: unknown;
  readonly unsaved?: unknown;
}

/**
 * The first part of the place that differs. `step`: the draft pick, the open week or the open
 * round. `games`: the games final. `plays`: the plays called in the game in progress.
 */
export type PlacePart = "season" | "phase" | "step" | "games" | "plays";

export type BackupVerdict =
  | { readonly verdict: "nothingHere" }
  /** The file holds exactly what is stored. */
  | { readonly verdict: "identical" }
  /** The file holds exactly what he is playing, which isn't what is stored: loading it saves it. */
  | { readonly verdict: "matchesUnsaved" }
  | { readonly verdict: "hereWontOpen" }
  /** Another seed or another team. */
  | { readonly verdict: "different" }
  /** The file against what's here. */
  | { readonly verdict: "older" | "newer"; readonly differs: PlacePart }
  | { readonly verdict: "samePlace" };

const PHASE_ORDER: Readonly<Record<FranchisePhase, number>> = { draft: 0, regularSeason: 1, playoffs: 2, complete: 3 };

function place(f: SaveFacts): readonly (readonly [PlacePart, number])[] {
  const step = f.phase === "draft" ? f.picksMade : f.phase === "playoffs" ? f.openRound : f.openWeek;
  return [
    ["season", f.seasonIndex],
    ["phase", PHASE_ORDER[f.phase]],
    ["step", step ?? 0],
    ["games", f.gamesFinal],
    // A game that restarts is at its kickoff once loaded.
    ["plays", f.game.status === "kept" ? f.game.plays : 0],
  ];
}

function sameJson(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a) === JSON.stringify(b);
  } catch {
    return false;
  }
}

/** The Load confirm's verdict on a file that passed readBackup. Goes by place, never by saved time. `here` null: no franchise here. */
export function compareBackup(file: { readonly save: unknown; readonly facts: SaveFacts }, here: FranchiseHere | null): BackupVerdict {
  if (here === null) return { verdict: "nothingHere" };
  if (here.stored !== undefined && sameJson(file.save, here.stored)) return { verdict: "identical" };
  if (here.unsaved !== undefined && sameJson(file.save, here.unsaved)) return { verdict: "matchesUnsaved" };
  if (here.facts === null) return { verdict: "hereWontOpen" };
  if (file.facts.seed !== here.facts.seed || file.facts.team.id !== here.facts.team.id) return { verdict: "different" };
  const mine = place(here.facts);
  for (const [i, [part, at]] of place(file.facts).entries()) {
    const now = (mine[i] as readonly [PlacePart, number])[1];
    if (at !== now) return { verdict: at < now ? "older" : "newer", differs: part };
  }
  return { verdict: "samePlace" };
}
