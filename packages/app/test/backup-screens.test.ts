// Back up and load a franchise, milestone B: the App driven by its own keys against a real
// franchise worker in Node, an in-memory IndexedDB and a stand-in for the page's file input and
// download link (docs/specs/m4-save-backup-design.md SB1 to SB10, -systems.md EX12 to EX17, EX21, EX22).

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FranchiseState } from "@clipboard-football/shared";
import { BACKUP_WAIT_MS, compareBackup } from "../src/engine/backup";
import type { FranchiseRequest, SaveFacts } from "../src/engine/protocol";
import { homeScreenApp } from "../src/ui/backupFlow";
import * as T from "../src/ui/backupText";
import { FocusTrail } from "../src/ui/overlay";
import type { ScreenModel } from "../src/ui/screens";
import { readFranchiseSave, swapFranchiseSave, writeFranchiseSave, type FranchiseRecord } from "../src/ui/storage";
import { BackupWorker, wrap } from "./backup-support";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

// ---------------------------------------------------------------- IndexedDB, one store, transactions in order

const idb = { store: new Map<string, unknown>(), abort: false, abortAfter: -1, failReads: false };
type Req = { result: unknown; error: Error | null; onsuccess: (() => void) | null; onerror: (() => void) | null };
let turn: Promise<void> = Promise.resolve();
function transaction(_s: string, mode: string) {
  const t = { error: null as Error | null, oncomplete: null as (() => void) | null, onabort: null as (() => void) | null, objectStore: () => os };
  const jobs: (() => void)[] = [];
  const draft = new Map<string, unknown>();
  const gone = new Set<string>();
  const add = (f: () => unknown): Req => {
    const r: Req = { result: undefined, error: null, onsuccess: null, onerror: null };
    jobs.push(() => {
      r.result = f();
      r.onsuccess?.();
    });
    return r;
  };
  const os = {
    get: (k: string) => add(() => structuredClone(draft.has(k) ? draft.get(k) : gone.has(k) ? undefined : idb.store.get(k))),
    put: (v: unknown, k: string) => add(() => void draft.set(k, structuredClone(v))),
    delete: (k: string) => add(() => void (gone.add(k), draft.delete(k))),
    count: () => add(() => idb.store.size),
  };
  if (mode === "readonly" && idb.failReads) throw new Error("read failed");
  turn = turn.then(async () => {
    await Promise.resolve();
    for (let j = jobs.shift(); j !== undefined; j = jobs.shift()) j();
    const writes = draft.size + gone.size > 0;
    // abortAfter: this many more writes commit, then the rest abort.
    if (writes && (idb.abort || idb.abortAfter === 0)) {
      t.error = new Error("QuotaExceededError");
      return t.onabort?.();
    }
    if (writes && idb.abortAfter > 0) idb.abortAfter--;
    for (const k of gone) idb.store.delete(k);
    for (const [k, v] of draft) idb.store.set(k, v);
    t.oncomplete?.();
  });
  return t;
}
const indexedDb = {
  open: () => {
    const r: Req = { result: { transaction, close: () => undefined }, error: null, onsuccess: null, onerror: null };
    void Promise.resolve().then(() => r.onsuccess?.());
    return r;
  },
};

// ---------------------------------------------------------------- the page

interface Input extends FakeEl {
  value: string;
  files: { size: number; text(): Promise<string> }[];
  click(): void;
}
let input: Input | null = null;
let pickerOpens = 0;
let downloads: string[] = [];

beforeEach(() => {
  installFakeDom();
  Object.assign(idb, { store: new Map(), abort: false, abortAfter: -1, failReads: false });
  input = null;
  pickerOpens = 0;
  downloads = [];
  const doc = (globalThis as unknown as { document: { createElement(t: string): FakeEl; body?: unknown } }).document;
  const make = doc.createElement;
  doc.createElement = (t) => {
    const el = make(t);
    if (t === "input") input = Object.assign(el, { value: "", files: [], click: () => void pickerOpens++ }) as Input;
    if (t === "a") Object.assign(el, { click: () => void downloads.push((el as unknown as { download: string }).download) });
    return el;
  };
  doc.body = { append: () => undefined };
  (globalThis as unknown as { window: Record<string, unknown> }).window["addEventListener"] = () => undefined;
  vi.stubGlobal("indexedDB", indexedDb);
  vi.stubGlobal("navigator", { userAgent: "Chrome", maxTouchPoints: 0 });
});
afterEach(() => vi.unstubAllGlobals());

const settle = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await new Promise((r) => setTimeout(r, 1));
};

let clock = 0;
/** The app on the main menu after its startup check, over what is stored now. */
async function app(o: { storage?: boolean } = {}) {
  const g = simGame(41);
  const hh = appHarness({ matchup: g.matchup, human: g.human });
  const w = new BackupWorker();
  const sent: { id: number; req: FranchiseRequest }[] = [];
  const s = { hold: false, refuseLoad: false };
  if (o.storage === false) vi.stubGlobal("indexedDB", undefined);
  // Each press is a second after the last, so none counts as the key that closed the picker.
  vi.spyOn(performance, "now").mockImplementation(() => clock);
  const answer = (id: number, req: FranchiseRequest): void => hh.call("onWorker", { t: "franchise", id, res: s.refuseLoad && req.op === "load" ? { op: "loadError", reason: "damaged", message: "no" } : w.ask(req) });
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    storage: true,
    hasSave: false,
    checking: true,
    clicks: { cancel: () => undefined },
    client: {
      send: (m: { t: string; id: number; req: FranchiseRequest }) => {
        if (m.t !== "franchise") return;
        sent.push(m);
        if (!s.hold) setTimeout(() => answer(m.id, m.req), 0);
      },
    },
    animator: { stop: () => undefined },
    render: () => undefined,
    renderStatus: () => undefined,
  });
  Object.assign(hh.app, { screenTrail: new FocusTrail() });
  await hh.call("checkSaves");
  await settle();
  const model = (): ScreenModel => hh.call<ScreenModel>("screenModel");
  const a = {
    hh,
    w,
    sent,
    s,
    fr: () => (hh.app as unknown as { fr: Record<string, unknown> & { record: FranchiseRecord } }).fr,
    top: () => (hh.app["stack"] as { id: string }[]).at(-1) as { id: string } & Record<string, unknown>,
    model,
    row: () => model().rows[hh.app["highlight"] as number]?.key,
    line: (key: string) => model().rows.find((r) => r.key === key),
    status: () => hh.call<string>("statusText"),
    key: (key: string, repeat = false) => {
      if (!repeat) clock += 1000;
      hh.call("onKey", { key, repeat, preventDefault: () => undefined });
    },
    body: () => (hh.app as unknown as { backup: { body(o: unknown): FakeEl[] } }).backup.body(a.top()).map((e) => e.textContent),
    choose: async (text: string) => {
      const i = input as Input;
      i.files = [{ size: text.length, text: () => Promise.resolve(text) }];
      i.fire("change");
      await settle();
    },
    /** Presses Load where it is and picks a file. */
    load: async (text: string) => {
      a.key((model().rows.find((r) => r.action === "backupLoad") as { key: string }).key);
      await a.choose(text);
    },
  };
  return a;
}

const AT = { early: "2026-12-26T14:30:00.000Z", late: "2027-01-03T21:12:00.000Z" };
const store = (save: unknown, writtenAt: string): void => void idb.store.set("franchise", structuredClone({ writtenAt, save }));
const inStore = (): FranchiseRecord | undefined => idb.store.get("franchise") as FranchiseRecord | undefined;
const file = (save: unknown, savedAt = AT.early): string => wrap(JSON.stringify(save), { savedAt });

let draft: FranchiseState;
let week3: FranchiseState;
let week3game: FranchiseState;
let week5: FranchiseState;
let week7: FranchiseState;
let other: FranchiseState;
beforeAll(() => {
  const season = (seed: number): BackupWorker => {
    const w = new BackupWorker();
    w.want({ op: "create", seed, userTeam: "T07", draftSlot: 7, standouts: true, closeCalls: true }, "opened");
    if (seed === 2026) draft = w.save();
    w.want({ op: "setAutoDraft", on: true }, "draft");
    w.want({ op: "runDraft" }, "draft");
    return w;
  };
  const w = season(2026);
  const weeks = (n: number): void => {
    for (let i = 0; i < n; i++) w.want({ op: "simWeek", includeUser: true }, "sim");
  };
  weeks(2);
  week3 = w.save();
  weeks(2);
  week5 = w.save();
  weeks(2);
  week7 = w.save();
  const p = new BackupWorker();
  p.want({ op: "load", save: week3 }, "opened");
  p.play(30);
  week3game = p.save();
  other = season(5).save();
});

const NICK = (): string => (week5.teams.find((t) => t.id === "T07") as { nickname: string }).nickname;

// ---------------------------------------------------------------- the storage swap

describe("swapFranchiseSave", () => {
  const rec = (n: number): FranchiseRecord => ({ writtenAt: AT.early, save: { n } });

  it("writes only over the record it was given, and says what is there otherwise", async () => {
    expect(await swapFranchiseSave(undefined, rec(1))).toEqual({ written: true });
    expect(await swapFranchiseSave(undefined, rec(2))).toEqual({ written: false, now: rec(1) });
    expect(await swapFranchiseSave({ ...rec(1), writtenAt: AT.late }, rec(2))).toEqual({ written: false, now: rec(1) });
    expect(inStore()).toEqual(rec(1));
    expect(await swapFranchiseSave(rec(1), undefined)).toEqual({ written: true });
    expect(inStore()).toBeUndefined();
  });

  it("another tab's write can't land between the compare and the write", async () => {
    store({ n: 1 }, AT.early);
    const [swap] = await Promise.all([swapFranchiseSave(rec(1), rec(2)), writeFranchiseSave({ n: 3 }, new Date(AT.late))]);
    expect(swap).toEqual({ written: true });
    expect(inStore()?.save).toEqual({ n: 3 });
  });

  it("rejects on an abort and keeps the old record", async () => {
    store({ n: 1 }, AT.early);
    idb.abort = true;
    await expect(swapFranchiseSave(rec(1), rec(2))).rejects.toThrow();
    expect(await readFranchiseSave()).toEqual(rec(1));
  });
});

// ---------------------------------------------------------------- the screens

describe("Back up", () => {
  it("from F2: the file is made on opening, Download starts one download, and Esc returns to its row", async () => {
    store(week5, AT.early);
    const a = await app();
    a.key("3");
    a.key("3");
    expect(a.line("1")).toMatchObject({ on: false, reason: "preparing the file" });
    await settle();
    expect(a.line("1")).toMatchObject({ label: "Download the file", on: true });
    expect(a.body()[1]).toBe(T.COPY_AS_OF_NOW);
    a.key("1");
    for (let i = 0; i < 5; i++) a.key("1", true);
    expect(downloads).toHaveLength(1);
    expect(a.status()).toBe(T.downloadedText(downloads[0] as string));
    a.key("Escape");
    expect([a.top().id, a.row()]).toEqual(["franchise", "3"]);
  });

  it("a held key never carries from one screen to the next", async () => {
    store(week5, AT.early);
    const a = await app();
    a.key("3");
    for (let i = 0; i < 5; i++) a.key("3", true);
    expect(a.top().id).toBe("franchise");
    a.key("4");
    for (let i = 0; i < 5; i++) a.key("4", true);
    expect(pickerOpens).toBe(1);
  });

  it("EX16: works with storage blocked, where Load is off with its reason", async () => {
    const a = await app({ storage: false });
    a.fr().record = { writtenAt: AT.early, save: week5 };
    a.key("3");
    expect(a.line("4")).toMatchObject({ on: false, reason: T.LOAD_STORAGE_OFF });
    a.key("4");
    expect(pickerOpens).toBe(0);
    a.key("3");
    await settle();
    expect(a.line("1")?.on).toBe(true);
  });

  it("EX16: a stored franchise that won't open is backed up from its error screen, which opens on that row", async () => {
    store({ ...week5, future: 1 }, AT.early);
    const a = await app();
    a.key("3");
    expect([a.top().id, a.row()]).toEqual(["franchiseSaveError", "2"]);
    a.key("Enter");
    await settle();
    expect(a.line("1")?.on).toBe(true);
  });

  it("a franchise that can't be made into a file says so", async () => {
    store(week5, AT.early);
    const a = await app();
    a.fr().record = { writtenAt: AT.early, save: { big: 1n } };
    a.key("3");
    a.key("3");
    await settle();
    expect(a.status()).toBe(T.COULDNT_MAKE);
    expect(a.line("1")?.on).toBe(false);
  });

  it("EX17: in a Home Screen app the row is off and no download starts", async () => {
    vi.stubGlobal("navigator", { userAgent: "iPhone", standalone: true });
    store(week5, AT.early);
    const a = await app();
    a.key("3");
    a.key("3");
    await settle();
    expect(a.line("1")).toMatchObject({ label: "Share the file", on: false, reason: T.NO_SHARE_OFF });
    a.key("1");
    expect(downloads).toEqual([]);
    a.key("Escape");
    expect(a.top().id).toBe("franchise");
  });

  it("EX17: what counts as a Home Screen app", () => {
    const at = (nav: object, standalone: boolean): boolean => {
      vi.stubGlobal("navigator", nav);
      (globalThis as unknown as { window: Record<string, unknown> }).window["matchMedia"] = () => ({ matches: standalone });
      return homeScreenApp();
    };
    const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15";
    expect(at({ userAgent: "iPhone", standalone: false }, false)).toBe(false);
    expect(at({ userAgent: "iPhone" }, true)).toBe(true);
    expect(at({ userAgent: mac, maxTouchPoints: 5 }, true)).toBe(true);
    expect(at({ userAgent: mac, maxTouchPoints: 0 }, true)).toBe(false);
    expect(at({ userAgent: "Android Chrome", maxTouchPoints: 5 }, true)).toBe(false);
  });
});

describe("Load: refusals and Back write nothing (EX12)", () => {
  it("each refusal gives its words on the same screen, twice for the same file", async () => {
    store(week5, AT.early);
    const before = structuredClone(inStore());
    const a = await app();
    a.key("3");
    const cases: [string, string][] = [
      ["{}", T.REFUSED.wrongFile],
      [file(week5).slice(0, -1), T.REFUSED.damaged],
      [file({ ...week5, future: 1 }), T.REFUSED.cantRead],
      [file(week5, AT.late), T.NOTHING_TO_LOAD],
    ];
    for (const [text, words] of cases)
      for (let i = 0; i < 2; i++) {
        await a.load(text);
        expect([a.status(), a.top().id, a.row()]).toEqual([words, "franchise", "4"]);
      }
    expect(inStore()).toEqual(before);
  });

  it("opens on Back, and Enter there writes nothing", async () => {
    store(week5, AT.early);
    const a = await app();
    a.key("3");
    await a.load(file(other));
    expect([a.top().id, a.row()]).toEqual(["loadConfirm", "Esc"]);
    expect(a.body()[0]).toBe("This is a different franchise.");
    a.key("Enter");
    expect([a.top().id, a.row()]).toEqual(["franchise", "4"]);
    expect(inStore()?.save).toEqual(week5);
  });

  it("a cancelled picker says so, and the Esc or Enter that closed it doesn't reach the game", async () => {
    store(week5, AT.early);
    const a = await app();
    a.key("3");
    a.key("4");
    (input as Input).fire("cancel");
    expect(a.status()).toBe(T.NO_FILE_CHOSEN);
    for (const key of ["Escape", "Enter"]) a.hh.call("onKey", { key, repeat: false, preventDefault: () => undefined });
    expect([a.top().id, a.status()]).toEqual(["franchise", T.NO_FILE_CHOSEN]);
    a.key("Escape");
    expect(a.top().id).toBe("title");
  });

  it("Esc drops a check, other rows wait for it, and its late answer changes nothing", async () => {
    store(week5, AT.early);
    const a = await app();
    a.key("3");
    a.s.hold = true;
    a.key("4");
    await a.choose(file(week3));
    a.key("1");
    a.key("4");
    expect([a.top().id, pickerOpens]).toEqual(["franchise", 1]);
    const check = a.sent.at(-1) as { id: number; req: FranchiseRequest };
    expect(check.req.op).toBe("checkSave");
    a.key("Escape");
    expect(a.top().id).toBe("franchise");
    a.hh.call("onWorker", { t: "franchise", id: check.id, res: a.w.ask(check.req) });
    await settle();
    expect([a.top().id, a.status()]).toEqual(["franchise", ""]);
  });

  it("EX21: Load goes off when the stored franchise can't be read, and comes back once it can", async () => {
    store(week5, AT.early);
    const a = await app();
    idb.failReads = true;
    a.key("3");
    await settle();
    expect(a.line("4")).toMatchObject({ on: false, reason: T.LOAD_UNREAD_OFF });
    idb.failReads = false;
    a.key("Escape");
    a.key("3");
    await settle();
    expect(a.line("4")?.on).toBe(true);
    // The read fails only after the file was picked.
    idb.failReads = true;
    await a.load(file(week3));
    expect(a.top().id).toBe("franchise");
    expect(a.line("4")).toMatchObject({ on: false, reason: T.LOAD_UNREAD_OFF });
  });
});

describe("Load: replacing", () => {
  it("EX14: stores the file with its saved time, opens it, and keeps nothing of the old franchise", async () => {
    store(other, AT.late);
    const a = await app();
    a.key("3");
    await a.load(file(week5));
    const wp = (a.hh.app as unknown as { wp: Record<string, unknown> }).wp;
    wp["read"] = { gameId: "x", id: 1, reply: null };
    Object.assign(a.hh.app, { box: { seed: 5 } });
    a.fr()["loadError"] = { reason: "damaged", message: "old" };
    a.key("1");
    for (let i = 0; i < 5; i++) a.key("1", true);
    await settle();
    expect(inStore()).toEqual({ writtenAt: AT.early, save: week5 });
    expect(a.top().id).toBe("hub");
    expect(a.status()).toContain(`Loaded from your backup: ${NICK()}, week 5, `);
    expect([wp["read"], a.hh.app["box"], a.fr()["loadError"]]).toEqual([null, null, null]);
    expect(a.w.save().seed).toBe(2026);
    a.key("ArrowDown");
    expect(a.status()).not.toContain("Loaded");
  });

  it("with nothing here: two rows, and a draft opens its room", async () => {
    const a = await app();
    a.key("3");
    await settle();
    await a.load(file(draft));
    expect(a.model()).toMatchObject({ title: "Load this franchise?" });
    expect(a.model().rows.map((r) => r.label)).toEqual(["Load it", "Back"]);
    a.key("1");
    await settle();
    expect(a.top().id).toBe("draft");
    expect(a.status()).toBe(`Loaded from your backup: ${NICK()}, draft, round 1.`);
    // The room drafts on to his first pick and saves.
    expect((inStore()?.save as FranchiseState).seed).toBe(2026);
  });

  it("a late reply meant for the old franchise doesn't land in the new one", async () => {
    store(other, AT.late);
    const a = await app();
    a.key("3");
    await a.load(file(week5));
    const id = a.hh.call<number>("frSend", { op: "seasonView" }, "weekSave");
    a.key("1");
    await settle();
    a.hh.call("onWorker", { t: "franchise", id, res: { op: "saved", save: other } });
    a.hh.call("onWorker", { t: "simError", franchiseId: id, error: { name: "x", message: "x", seed: null, playCount: null } });
    await settle();
    expect(inStore()?.save).toEqual(week5);
    expect(a.top().id).toBe("hub");
  });

  it("EX13: a write that aborts leaves the old franchise stored and running, and says so", async () => {
    store(other, AT.late);
    const a = await app();
    const nick = (other.teams.find((t) => t.id === "T07") as { nickname: string }).nickname;
    a.key("3");
    await a.load(file(week5));
    idb.abort = true;
    a.key("1");
    expect(a.status()).toBe(T.LOADING);
    a.key("Escape");
    expect(a.top().id).toBe("loadConfirm");
    await settle();
    expect([a.status(), a.row()]).toEqual([`Couldn't save it in this browser. Your ${nick} franchise is unchanged.`, "Esc"]);
    expect(inStore()).toEqual({ writtenAt: AT.late, save: other });
    expect(a.fr().record.save).toEqual(other);
  });

  it.each([true, false])("a file the worker then won't load goes back out of storage (a franchise here: %s)", async (here) => {
    if (here) store(other, AT.late);
    const a = await app();
    a.key("3");
    await settle();
    await a.load(file(week5));
    a.s.refuseLoad = true;
    a.key("1");
    await settle();
    expect(a.top().id).toBe("loadConfirm");
    expect(a.status()).toMatch(here ? /is unchanged\.$/ : /Nothing was loaded\.$/);
    expect(inStore()?.save).toEqual(here ? other : undefined);
  });

  it("EX21: another tab's save meanwhile stops the write and redraws the confirm on Back", async () => {
    store(week5, AT.early);
    const a = await app();
    a.key("3");
    await a.load(file(week3));
    expect(a.body()[0]).toBe("This backup is older than what's here. You'd go back from week 5 to week 3.");
    store(week7, AT.late);
    a.key("1");
    await settle();
    expect(inStore()?.save).toEqual(week7);
    expect([a.status(), a.row()]).toEqual([T.HERE_CHANGED, "Esc"]);
    expect(a.body()[0]).toContain("from week 7 to week 3");
    a.key("1");
    await settle();
    expect(inStore()?.save).toEqual(week3);
  });

  it("Back up this one first backs up what the confirm shows, and Esc comes back to its row", async () => {
    store(week5, AT.early);
    const a = await app();
    a.key("3");
    await a.load(file(week3));
    a.key("2");
    expect((a.top()["record"] as FranchiseRecord).save).toEqual(week5);
    a.key("Escape");
    expect([a.top().id, a.row()]).toEqual(["loadConfirm", "2"]);
  });
});

describe("a refused file whose old record can't go back", () => {
  const otherNick = (): string => (other.teams.find((t) => t.id === "T07") as { nickname: string }).nickname;

  it("the put back aborts: it says so, shows the franchise in memory as unsaved, and the next Replace works", async () => {
    store(week5, AT.late);
    const a = await app();
    a.key("3");
    await a.load(file(week3));
    a.s.refuseLoad = true;
    idb.abortAfter = 1;
    a.key("1");
    await settle();
    expect(inStore()?.save).toEqual(week3);
    expect([a.top().id, a.status(), a.row()]).toEqual(["loadConfirm", T.notPutBackText(NICK()), "Esc"]);
    expect(a.body()[0]).toContain("from week 5 to week 3");
    expect(a.body()[1]).toContain(T.UNSAVED_HERE);
    expect(a.fr().record.save).toEqual(week5);
    a.key("2");
    await settle();
    expect(a.body()[0]).toContain(T.NOT_SAVED);
    a.key("Escape");
    idb.abortAfter = -1;
    a.s.refuseLoad = false;
    a.key("1");
    await settle();
    expect([a.top().id, inStore()?.save]).toEqual(["hub", week3]);
  });

  it("a franchise only another tab had stored is kept in memory", async () => {
    const a = await app();
    a.key("3");
    await settle();
    store(other, AT.late);
    await a.load(file(week3));
    a.s.refuseLoad = true;
    idb.abortAfter = 1;
    a.key("1");
    await settle();
    expect(a.status()).toBe(T.notPutBackText(otherNick()));
    expect(a.fr().record.save).toEqual(other);
    expect(a.body()[1]).toContain(T.UNSAVED_HERE);
  });

  it("nothing was here: the backup stays stored, and the menu knows", async () => {
    const a = await app();
    a.key("3");
    await settle();
    await a.load(file(week3));
    a.s.refuseLoad = true;
    idb.abortAfter = 1;
    a.key("1");
    await settle();
    expect([a.top().id, a.status()]).toEqual(["loadConfirm", T.FILE_KEPT]);
    expect([inStore()?.save, a.fr().record.save]).toEqual([week3, week3]);
    a.s.refuseLoad = false;
    idb.abortAfter = -1;
    a.key("1");
    await settle();
    expect(a.top().id).toBe("hub");
  });

  it("refused again once the disk works: his franchise is stored again, and only then called unchanged", async () => {
    store(week5, AT.late);
    const a = await app();
    a.key("3");
    await a.load(file(week3));
    a.s.refuseLoad = true;
    idb.abortAfter = 1;
    a.key("1");
    await settle();
    expect(inStore()?.save).toEqual(week3);
    idb.abortAfter = -1;
    a.key("1");
    await settle();
    expect(inStore()?.save).toEqual(week5);
    expect([a.top().id, a.status(), a.row()]).toEqual(["loadConfirm", T.writeFailedText(NICK()), "Esc"]);
    expect(a.body()[1]).not.toContain(T.UNSAVED_HERE);
    a.key("2");
    await settle();
    expect(a.body()[0]).not.toContain(T.NOT_SAVED);
  });

  it("refused again with nothing here before: it still says the backup is stored", async () => {
    const a = await app();
    a.key("3");
    await settle();
    await a.load(file(week3));
    a.s.refuseLoad = true;
    idb.abortAfter = 1;
    a.key("1");
    await settle();
    idb.abortAfter = -1;
    a.key("1");
    await settle();
    expect([a.status(), inStore()?.save]).toEqual([T.FILE_KEPT, week3]);
  });

  it.each([true, false])("another tab wrote first: theirs stays, and the confirm is drawn again (a franchise here: %s)", async (here) => {
    if (here) store(week5, AT.early);
    const a = await app();
    a.key("3");
    await settle();
    await a.load(file(week3));
    a.s.hold = true;
    a.key("1");
    await settle();
    const load = a.sent.at(-1) as { id: number; req: FranchiseRequest };
    expect(load.req.op).toBe("load");
    store(week7, AT.late);
    a.s.hold = false;
    a.hh.call("onWorker", { t: "franchise", id: load.id, res: { op: "loadError", reason: "damaged", message: "no" } });
    await settle();
    expect(inStore()?.save).toEqual(week7);
    expect([a.status(), a.row()]).toEqual([T.HERE_CHANGED, "Esc"]);
    expect(a.body()[0]).toContain(`from week ${here ? 5 : 7} to week 3`);
    expect((a.body()[1] as string).includes(T.UNSAVED_HERE)).toBe(here);
  });

  it("a worker that never answers: after its time the old record goes back", async () => {
    store(week5, AT.late);
    const a = await app();
    a.key("3");
    await a.load(file(week3));
    a.s.hold = true;
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      a.key("1");
      await vi.advanceTimersByTimeAsync(BACKUP_WAIT_MS - 1);
      expect([a.status(), inStore()?.save]).toEqual([T.LOADING, week3]);
      await vi.advanceTimersByTimeAsync(10);
    } finally {
      vi.useRealTimers();
    }
    await settle();
    expect(inStore()).toEqual({ writtenAt: AT.late, save: week5 });
    expect(a.status()).toBe(T.writeFailedText(NICK()));
  });
});

describe("the worker is slow, or the screen changed", () => {
  it("Download is on before the worker answers, and the lines fill in when it does", async () => {
    store(week5, AT.early);
    const a = await app();
    a.key("3");
    a.s.hold = true;
    a.key("3");
    await settle();
    expect(a.line("1")?.on).toBe(true);
    expect(a.body()[0]).not.toContain("week 5");
    a.key("1");
    expect(downloads).toHaveLength(1);
    const ask = a.sent.at(-1) as { id: number; req: FranchiseRequest };
    a.hh.call("onWorker", { t: "franchise", id: ask.id, res: a.w.ask(ask.req) });
    await settle();
    expect(a.body()[0]).toContain("week 5");
  });

  it.each(["refused", "read failed"])("a check that ends on another screen changes nothing there (%s)", async (how) => {
    store(week5, AT.early);
    const a = await app();
    a.key("3");
    a.s.hold = true;
    a.key("4");
    await a.choose(file(week3));
    const ask = a.sent.at(-1) as { id: number; req: FranchiseRequest };
    a.hh.app["stack"] = [{ id: "simError", info: { name: "x", message: "x", seed: null, playCount: null } }];
    Object.assign(a.hh.app, { status: "Kept.", highlight: 2 });
    if (how === "read failed") idb.failReads = true;
    a.hh.call("onWorker", { t: "franchise", id: ask.id, res: how === "refused" ? { op: "saveChecked", ok: false, message: "no" } : a.w.ask(ask.req) });
    await settle();
    expect([a.hh.app["status"], a.hh.app["highlight"]]).toEqual(["Kept.", 2]);
  });
});

describe("EX22: after a failed write, what's here is the copy in memory", () => {
  /** Stored at week 3, playing at week 7. */
  async function ahead() {
    store(week3, AT.early);
    const a = await app();
    idb.abort = true;
    a.hh.call("storeFranchise", week7);
    await settle();
    idb.abort = false;
    a.key("3");
    return a;
  }

  it("the confirm compares with it and says it isn't saved", async () => {
    const a = await ahead();
    await a.load(file(week5));
    expect(a.body()[0]).toBe("This backup is older than what's here. You'd go back from week 7 to week 5.");
    expect(a.body()[1]).toContain(T.UNSAVED_HERE);
    a.key("1");
    await settle();
    expect(inStore()?.save).toEqual(week5);
  });

  it("a file of what he is playing loads, and that saves it", async () => {
    const a = await ahead();
    await a.load(file(week7));
    expect(a.body()[0]).toBe("This backup matches what you're playing, which isn't saved in this browser. Loading it saves it.");
    a.key("1");
    await settle();
    expect(inStore()?.save).toEqual(week7);
  });

  it("a later write that works clears it, also when the failure settles last", async () => {
    store(week3, AT.early);
    const a = await app();
    idb.abort = true;
    a.hh.call("storeFranchise", week5);
    const first = a.fr().record;
    a.hh.call("storeFranchise", week7);
    await settle();
    // Both failed: only the record in memory now decides, whichever failure settled last.
    const unsaved = a.fr()["unsaved"] as WeakSet<object>;
    expect([unsaved.has(first), unsaved.has(a.fr().record)]).toEqual([true, true]);
    idb.abort = false;
    a.hh.call("storeFranchise", week7);
    await settle();
    unsaved.add(first);
    a.key("3");
    await a.load(file(week5));
    expect(a.body()[1]).not.toContain(T.UNSAVED_HERE);
  });
});

// ---------------------------------------------------------------- the words

describe("verdicts and lines", () => {
  const facts = (save: FranchiseState): SaveFacts => {
    const r = new BackupWorker().want({ op: "checkSave", save }, "saveChecked");
    if (!r.ok) throw new Error(r.message);
    return r.facts;
  };

  it("matchesUnsaved only when the stored copy differs", () => {
    const f = { save: week7, facts: facts(week7) };
    expect(compareBackup(f, { facts: f.facts, stored: week3, unsaved: week7 })).toEqual({ verdict: "matchesUnsaved" });
    expect(compareBackup(f, { facts: f.facts, stored: undefined, unsaved: week7 })).toEqual({ verdict: "matchesUnsaved" });
    expect(compareBackup(f, { facts: f.facts, stored: week7, unsaved: week7 })).toEqual({ verdict: "identical" });
  });

  it("each kind of older place", () => {
    const base = facts(week3);
    const game = facts(week3game);
    const say = (here: Partial<SaveFacts>, there: Partial<SaveFacts>): string => {
      const h = { ...base, ...here } as SaveFacts;
      const f = { ...base, ...there } as SaveFacts;
      return T.verdictText(compareBackup({ save: 1, facts: f }, { facts: h, stored: 2 }), h, f)?.rest ?? "";
    };
    expect(say({ seasonIndex: 2, openWeek: 2 }, { openWeek: 9 })).toBe("You'd go back from Season 3, week 2 to Season 1, week 9.");
    expect(say({ phase: "draft", picksMade: 411, nextPick: 412 }, { phase: "draft", picksMade: 70, nextPick: 71 })).toBe("You'd go back from pick 412 to pick 71.");
    expect(say({ phase: "playoffs", openRound: 2, openRoundName: "Second round" }, { phase: "playoffs", openRound: 1, openRoundName: "First round" })).toBe("You'd go back from Second round to First round.");
    expect(say({ gamesFinal: 41, gamesFinalInOpen: 9 }, { gamesFinal: 34, gamesFinalInOpen: 2 })).toBe("You'd go back from 9 games final to 2 games final.");
    expect(say(game, {})).toMatch(/^You'd go back from \d\w\w \d+:\d\d to kickoff in your week 3 game\.$/);
  });

  it("a game in progress, times and sizes", () => {
    const game = facts(week3game);
    expect(T.fileGameText(game)).toBe("Its week 3 game picks up where it stopped.");
    expect(T.fileGameText({ ...game, game: { status: "restarts" } })).toBe("Its week 3 game starts again from kickoff. Everything else is kept.");
    expect(T.fileGameText(facts(week3))).toBeNull();
    expect(T.savedTime(new Date(2026, 11, 26, 14, 30).toISOString())).toBe("Dec 26, 2:30 PM");
    expect(T.savedTime(new Date(2026, 0, 3, 0, 5).toISOString())).toBe("Jan 3, 12:05 AM");
    expect(T.savedTime("")).toBeNull();
    expect([T.megabytes(4_390_000), T.megabytes(900)]).toEqual(["4.4", "0.1"]);
  });
});
