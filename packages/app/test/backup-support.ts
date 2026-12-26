// Shared by the franchise backup tests: the committed fixture files, a franchise worker driven in
// Node, and backup files made or changed by hand.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import type { FranchiseBuild, FranchiseState } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import type { ReadBackup } from "../src/engine/backup";
import { BACKUP_FORMAT, readBackup } from "../src/engine/backup";
import { FranchiseSession } from "../src/engine/franchise";
import { isFromWorker, isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";
import { sha256Pure } from "../src/engine/sha256";
import { scriptedAnswer } from "./support";

const DIR = join(import.meta.dirname, "../../../test/fixtures/franchise-backup");
/** Every committed backup file (written by scripts/franchise/backup-fixture.ts, never regenerated). */
export const FIXTURES: readonly string[] = readdirSync(DIR).filter((f) => f.endsWith(".json.gz")).sort();
export const OLDER_BUILD = "before-m5-rosters-398fbd6.json.gz";
export const M5_ROSTERS = "m5-rosters-6e47e6a.json.gz";
/** A fixture's text, as the file it was. */
export const fixtureText = (name: string): string => gunzipSync(readFileSync(join(DIR, name))).toString("utf8");
export const fixtureSave = (name: string): FranchiseState => (JSON.parse(fixtureText(name)) as { save: FranchiseState }).save;

export const data = loadFranchise();
/** The build the test workers run under: no fixture was written by it. */
export const HERE: FranchiseBuild = { dataHash: "data", franchiseDataHash: "franchise", codeHash: "code" };

export type Reply<O extends FranchiseReply["op"]> = Extract<FranchiseReply, { op: O }>;

export class BackupWorker {
  readonly fs: FranchiseSession;
  readonly sent: FromWorker[] = [];
  constructor(build: FranchiseBuild = HERE) {
    this.fs = new FranchiseSession({ ok: true, data, build }, (m) => void this.sent.push(structuredClone(m)));
  }
  /** One request, checked and cloned both ways as postMessage would, and its one reply. */
  ask(req: FranchiseRequest): FranchiseReply {
    const msg: unknown = structuredClone({ t: "franchise", req });
    if (!isToWorker(msg)) throw new Error(`the worker would drop ${req.op}`);
    const before = this.sent.length;
    this.fs.handle((msg as { req: FranchiseRequest }).req);
    const m = this.sent[before];
    if (this.sent.length !== before + 1 || !isFromWorker(m) || m.t !== "franchise") throw new Error(`${req.op}: ${JSON.stringify(this.sent.slice(before)).slice(0, 300)}`);
    return m.res;
  }
  want<O extends FranchiseReply["op"]>(req: FranchiseRequest, op: O): Reply<O> {
    const r = this.ask(req);
    if (r.op !== op) throw new Error(`${req.op}: ${JSON.stringify(r).slice(0, 300)}`);
    return r as Reply<O>;
  }
  /** readBackup's `check`. */
  readonly check = (save: unknown): Promise<FranchiseReply> => Promise.resolve(this.ask({ op: "checkSave", save }));
  /** The franchise as `save` hands it over. */
  save(): FranchiseState {
    return this.want({ op: "save" }, "saved").save;
  }
  /** Starts or resumes the user's game and answers it `n` times. */
  play(n: number): void {
    let step = this.want({ op: "startUserGame" }, "userGame");
    for (let i = 0; i < n && step.request !== null; i++) step = this.want({ op: "answerUserGame", answer: scriptedAnswer(step.request) }, "userGame");
  }
}

export const fileOf = (text: string): { size: number; text(): Promise<string> } => ({ size: new TextEncoder().encode(text).length, text: () => Promise.resolve(text) });
export const read = (text: string, w: BackupWorker = new BackupWorker()): Promise<ReadBackup> => readBackup(fileOf(text), w.check);

export const digestOf = (json: string): string => sha256Pure(new TextEncoder().encode(json));
/** A file written by hand around `save`'s JSON, its checksum right unless `over` says otherwise. */
export const wrap = (json: string, over: Record<string, unknown> = {}): string =>
  `${JSON.stringify({ format: BACKUP_FORMAT, fileVersion: 1, savedAt: "2026-12-26T14:30:00.000Z", sha256: digestOf(json), ...over }).slice(0, -1)},"save":${json}}`;
