// Independent tests for save backup milestone B, from docs/specs/m4-save-backup-systems.md (EX12 to
// EX17, EX21, EX22), m4-save-backup-design.md (SB1, SB3 to SB10, SB12 keyboard and touch, SB14, the
// States table) and the lead's rulings for B. The App is driven by its own keys, pointer and click
// handlers and draws its own menu into a fake page; the franchise worker is real, IndexedDB and the
// file input and download link are stand-ins. The expected words are typed from the design's tables.

process.env["TZ"] = "UTC";

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FranchiseState } from "@clipboard-football/shared";
import type { FranchiseReply, FranchiseRequest, SaveFacts } from "../src/engine/protocol";
import { FocusTrail } from "../src/ui/overlay";
import { BackupWorker, HERE, wrap } from "./backup-support";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 30_000, hookTimeout: 120_000 });

// ---------------------------------------------------------------- IndexedDB stand-in

interface Req {
  result: unknown;
  error: Error | null;
  onsuccess: (() => void) | null;
  onerror: (() => void) | null;
}
const idb = {
  store: new Map<string, unknown>(),
  /** A write's requests succeed, then the transaction aborts (full disk). */
  abort: false,
  /** A write's put or delete request itself errors. */
  requestError: false,
  /** Reading a record errors; counting (is storage there at all) still works. */
  failReads: false,
  /** Transactions that changed the store. */
  writes: 0,
};
let turn: Promise<void> = Promise.resolve();
function transaction(_s: string, mode: string) {
  const t = { error: null as Error | null, oncomplete: null as (() => void) | null, onabort: null as (() => void) | null, objectStore: () => os };
  const jobs: (() => void)[] = [];
  const draft = new Map<string, unknown>();
  const gone = new Set<string>();
  let dead = false;
  const add = (f: () => unknown, writes = false, fails = (): boolean => false): Req => {
    const r: Req = { result: undefined, error: null, onsuccess: null, onerror: null };
    jobs.push(() => {
      if ((writes && idb.requestError) || fails()) {
        dead = true;
        r.error = t.error = new Error("DataError");
        r.onerror?.();
        return;
      }
      r.result = f();
      r.onsuccess?.();
    });
    return r;
  };
  const os = {
    get: (k: string) => add(() => structuredClone(draft.has(k) ? draft.get(k) : gone.has(k) ? undefined : idb.store.get(k)), false, () => mode === "readonly" && idb.failReads),
    put: (v: unknown, k: string) => add(() => void (draft.set(k, structuredClone(v)), gone.delete(k)), true),
    delete: (k: string) => add(() => void (gone.add(k), draft.delete(k)), true),
    count: () => add(() => idb.store.size),
  };
  turn = turn.then(async () => {
    await Promise.resolve();
    for (let j = jobs.shift(); j !== undefined; j = jobs.shift()) j();
    if (dead) return t.onabort?.();
    const changes = draft.size + gone.size > 0;
    if (changes && idb.abort) {
      t.error = new Error("QuotaExceededError");
      return t.onabort?.();
    }
    if (changes) idb.writes++;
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

interface Picker extends FakeEl {
  value: string;
  files: { size: number; text(): Promise<string> }[];
  click(): void;
}
let picker: Picker | null = null;
let opens: { value: string }[] = [];
let downloads: { name: string; blob: Blob | undefined }[] = [];
let blobs: Blob[] = [];
let dialogs: string[] = [];
let clock = 0;

beforeEach(() => {
  installFakeDom();
  Object.assign(idb, { store: new Map(), abort: false, requestError: false, failReads: false, writes: 0 });
  turn = Promise.resolve();
  picker = null;
  opens = [];
  downloads = [];
  blobs = [];
  dialogs = [];
  const doc = (globalThis as unknown as { document: Record<string, unknown> & { createElement(t: string): FakeEl } }).document;
  const make = doc.createElement;
  doc.createElement = (t) => {
    const el = make(t);
    // Focus is the document's, as on a real page.
    el.focus = () => void (doc["activeElement"] = el);
    Object.assign(el, { scrollIntoView: () => undefined });
    if (t === "input") picker = Object.assign(el, { value: "", files: [], click: () => void opens.push({ value: (el as Picker).value }) }) as Picker;
    if (t === "a") Object.assign(el, { click: () => void downloads.push({ name: (el as unknown as { download: string }).download, blob: blobs.at(-1) }) });
    return el;
  };
  Object.assign(doc, { createElementNS: (_n: string, t: string) => doc.createElement(t), body: { append: () => undefined }, documentElement: new FakeEl("html") });
  const win = (globalThis as unknown as { window: Record<string, unknown> }).window;
  win["addEventListener"] = () => undefined;
  win["alert"] = () => void dialogs.push("alert");
  win["confirm"] = () => void dialogs.push("confirm");
  vi.stubGlobal("alert", win["alert"]);
  vi.stubGlobal("confirm", win["confirm"]);
  vi.stubGlobal("Notification", class { constructor() { dialogs.push("notification"); } });
  vi.stubGlobal("indexedDB", indexedDb);
  vi.stubGlobal("navigator", { userAgent: "Chrome", maxTouchPoints: 0 });
  vi.spyOn(URL, "createObjectURL").mockImplementation((b) => `blob:${blobs.push(b as Blob)}`);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
  // Each press is a second after the last, so none counts as the key that closed the picker.
  vi.spyOn(performance, "now").mockImplementation(() => clock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const tick = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Until the worker, the store and the hashes have answered. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await tick(1);
};

interface Row {
  key: string;
  label: string;
  note: string;
  reason: string;
  on: boolean;
  el: FakeEl;
}
type How = "number" | "enter" | "space" | "tap" | "reader";

async function app(o: { storage?: boolean } = {}) {
  const g = simGame(41);
  const hh = appHarness({ matchup: g.matchup, human: g.human });
  const w = new BackupWorker();
  const sent: { id: number; req: FranchiseRequest }[] = [];
  const s = {
    hold: null as null | ((req: FranchiseRequest) => boolean),
    held: [] as { id: number; req: FranchiseRequest }[],
    /** Changes a reply on its way back; null sends a sim error in its place. */
    reply: (_req: FranchiseRequest, res: FranchiseReply): FranchiseReply | null => res,
    /** The worker's loads fail from here: it never takes the franchise, and this runs at that moment. */
    refuseLoad: null as null | (() => void),
  };
  if (o.storage === false) vi.stubGlobal("indexedDB", undefined);
  const answer = (id: number, req: FranchiseRequest): void => {
    let res: FranchiseReply | null;
    if (s.refuseLoad !== null && req.op === "load") {
      s.refuseLoad();
      res = { op: "loadError", reason: "damaged", message: "no" } as unknown as FranchiseReply;
    } else res = s.reply(req, w.ask(req));
    if (res === null) hh.call("onWorker", { t: "simError", franchiseId: id, error: { name: "x", message: "x", seed: null, playCount: null } });
    else hh.call("onWorker", { t: "franchise", id, res });
  };
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    storage: true,
    hasSave: false,
    checking: true,
    clicks: new (await import("../src/ui/click")).ClickPicker(),
    screenTrail: new FocusTrail(),
    client: {
      send: (m: { t: string; id: number; req: FranchiseRequest }) => {
        if (m.t !== "franchise") return;
        sent.push(m);
        if (s.hold?.(m.req)) s.held.push(m);
        else setTimeout(() => answer(m.id, m.req), 0);
      },
    },
    animator: { stop: () => undefined },
    systemBack: null,
    menuShown: null,
    menuEnter: null,
    pressed: null,
    menuHeld: null,
    heldKey: null,
  });
  const menu = (hh.app as unknown as { root: { menu: FakeEl } }).root.menu;
  // The menu only: the parts of render() that lay out a game need a real page.
  Object.assign(hh.app, { render: () => void hh.call("renderMenu"), drawMenuArt: () => undefined });
  await hh.call("checkSaves");
  await settle();

  const doc = (): { activeElement: FakeEl | null } => (globalThis as unknown as { document: { activeElement: FakeEl | null } }).document;
  /** An overlay is drawn over the screen under it: only the overlay is what he reads and presses. */
  const screen = (): FakeEl => menu.querySelector(".draft-overlay") ?? menu;
  const part = (el: FakeEl, cls: string): string => el.querySelector(`.${cls}`)?.textContent ?? "";
  /** A keydown, then what a browser does with Enter or Space on a focused button nobody stopped. */
  const send = (key: string, repeat: boolean): void => {
    let stopped = false;
    const on = doc().activeElement;
    hh.call("onKey", { key, repeat, preventDefault: () => void (stopped = true), stopPropagation: () => undefined, target: on ?? menu });
    if (!stopped && !repeat && (key === " " || key === "Enter") && on?.tagName === "button" && menu.contains(on)) on.fire("click", { detail: 0 });
  };
  const a = {
    hh,
    w,
    sent,
    s,
    menu,
    answer,
    fr: () => (hh.app as unknown as { fr: Record<string, unknown> & { record: { writtenAt: string; save: unknown } } }).fr,
    top: () => (hh.app["stack"] as { id: string }[]).at(-1)?.id,
    rows: (): Row[] =>
      screen().querySelectorAll(".rows button").map((el) => ({
        key: el.getAttribute("data-key") as string,
        label: part(el, "label"),
        note: part(el, "note"),
        reason: part(el, "reason"),
        on: el.getAttribute("aria-disabled") !== "true",
        el,
      })),
    row: (label: string): Row => {
      const r = a.rows().find((x) => x.label === label);
      if (r === undefined) throw new Error(`no row "${label}" on ${a.top()}: ${a.rows().map((x) => x.label).join(", ")}`);
      return r;
    },
    /** "key label" of every row. */
    list: () => a.rows().map((r) => `${r.key} ${r.label}`),
    /** The highlighted row's label. */
    at: () => a.rows().find((r) => r.el.classList.contains("hl"))?.label,
    focused: () => a.rows().find((r) => r.el === doc().activeElement)?.label,
    /** The screen's Close (docs/specs/m2-close-and-back.md), which stands in for a drawn Esc row where it shows. */
    close: () => screen().querySelector(".close-btn"),
    leave: (how: How) => {
      if (how === "number") return a.key("Escape");
      clock += 1000;
      const b = a.close() as FakeEl;
      if (how === "tap") b.fire("pointerdown", { button: 0, pointerType: "touch" });
      if (how === "tap" || how === "reader") return b.fire("click", { detail: how === "tap" ? 1 : 0 });
      b.focus();
      a.key(how === "enter" ? "Enter" : " ");
    },
    status: () => screen().querySelector(".status")?.textContent ?? "",
    text: () => screen().textContent,
    statusLines: () => screen().querySelectorAll(".status").length,
    title: () => screen().querySelector("h1")?.textContent ?? screen().querySelector("h2")?.textContent,
    key: (key: string, repeat = false) => {
      if (!repeat) clock += 1000;
      send(key, repeat);
    },
    /** A key in the same instant as whatever came last (the key that closed the picker). */
    atOnce: (key: string) => send(key, false),
    /** A finger down and up on the row. */
    tap: (label: string) => {
      clock += 1000;
      const el = a.row(label).el;
      Object.assign((globalThis as unknown as { document: object }).document, { elementFromPoint: () => el });
      const e = { target: el, button: 0, pointerType: "touch", clientX: 0, clientY: 0, pointerId: 1, preventDefault: () => undefined };
      hh.call("onRowPointerDown", e);
      hh.call("onRowPointerUp", e);
    },
    /** A screen reader's click, and Space on a focused button. */
    reader: (label: string) => {
      clock += 1000;
      a.row(label).el.fire("click", { detail: 0 });
    },
    use: (label: string, how: How) => {
      if (how === "tap") return a.tap(label);
      if (how === "reader") return a.reader(label);
      const r = a.row(label);
      if (how === "number") return a.key(r.key === "Esc" ? "Escape" : r.key);
      for (let i = 0; i < 8 && a.at() !== label; i++) a.key("ArrowDown");
      // The highlight stops at the ends.
      for (let i = 0; i < 8 && a.at() !== label; i++) a.key("ArrowUp");
      expect(a.at()).toBe(label);
      a.key(how === "enter" ? "Enter" : " ");
    },
    /** Chooses a file in the open picker, as a browser does: no change event for the same file left chosen. */
    choose: async (text: string | { size: number; text(): Promise<string> }) => {
      const i = picker as Picker;
      const file = typeof text === "string" ? { size: text.length, text: () => Promise.resolve(text) } : text;
      const path = "C:\\fakepath\\backup.json";
      if (i.value === path) return;
      i.value = path;
      i.files = [file];
      i.fire("change");
      await settle();
    },
    cancelPicker: () => (picker as Picker).fire("cancel"),
    load: async (text: string | { size: number; text(): Promise<string> }) => {
      a.use("Load a backup", "number");
      await a.choose(text);
    },
    /** The main menu's Franchise row. */
    franchise: async () => {
      a.key("3");
      await settle();
    },
    /** Waits for the screen's work, then presses. */
    go: async (label: string, how: How = "number") => {
      a.use(label, how);
      await settle();
    },
  };
  return a;
}
type App = Awaited<ReturnType<typeof app>>;

const AT = { early: "2026-12-26T14:30:00.000Z", late: "2027-01-03T21:12:00.000Z" };
const store = (save: unknown, writtenAt: string = AT.early): void => void idb.store.set("franchise", structuredClone({ writtenAt, save }));
const inStore = (): { writtenAt: string; save: unknown } | undefined => idb.store.get("franchise") as { writtenAt: string; save: unknown } | undefined;
/** The stored record's bytes. */
const bytes = (): string => JSON.stringify(inStore()) ?? "none";
const file = (save: unknown, savedAt = AT.early): string => wrap(JSON.stringify(save), { savedAt });

/** A franchise open in the worker and stored, on F2. */
async function f2(save: FranchiseState, writtenAt = AT.early): Promise<App> {
  store(save, writtenAt);
  const a = await app();
  a.w.want({ op: "load", save }, "opened");
  await a.franchise();
  expect(a.top()).toBe("franchise");
  return a;
}

/** F2 over `stored`, while he plays `memory`, whose write failed. */
async function ahead(stored: FranchiseState, memory: FranchiseState): Promise<App> {
  store(stored, AT.early);
  const a = await app();
  a.w.want({ op: "load", save: memory }, "opened");
  idb.abort = true;
  a.hh.call("storeFranchise", memory);
  await settle();
  idb.abort = false;
  expect(inStore()?.save).toEqual(stored);
  await a.franchise();
  return a;
}

// ---------------------------------------------------------------- the franchises

let draft40: FranchiseState;
let draft100: FranchiseState;
let week3: FranchiseState;
let week5: FranchiseState;
let week7: FranchiseState;
/** Week 3, a game 10 answers in, and the same game 40 answers in. */
let early: FranchiseState;
let later: FranchiseState;
/** The same game, saved by another build. */
let foreign: FranchiseState;
/** Another seed, before its draft. */
let other: FranchiseState;

beforeAll(() => {
  const make = (seed: number): BackupWorker => {
    const w = new BackupWorker();
    w.want({ op: "create", seed, userTeam: "T07", draftSlot: 7, standouts: true, closeCalls: true }, "opened");
    return w;
  };
  const w = make(2026);
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft", maxPicks: 40 }, "draft");
  draft40 = w.save();
  w.want({ op: "runDraft", maxPicks: 60 }, "draft");
  draft100 = w.save();
  w.want({ op: "runDraft" }, "draft");
  const weeks = (n: number): void => {
    for (let i = 0; i < n; i++) w.want({ op: "simWeek", includeUser: true }, "sim");
  };
  weeks(2);
  week3 = w.save();
  weeks(2);
  week5 = w.save();
  weeks(2);
  week7 = w.save();
  const game = (answers: number, build = HERE): FranchiseState => {
    const p = new BackupWorker(build);
    p.want({ op: "load", save: week3 }, "opened");
    p.play(answers);
    return p.save();
  };
  early = game(10);
  later = game(40);
  foreign = game(10, { ...HERE, codeHash: "another" });
  other = make(5).save();
});

const facts = (save: FranchiseState): SaveFacts => {
  const r = new BackupWorker().want({ op: "checkSave", save }, "saveChecked");
  if (!r.ok) throw new Error(r.message);
  return r.facts;
};
const team = (save: FranchiseState): { place: string; nickname: string } => save.teams.find((t) => t.id === "T07") as { place: string; nickname: string };
const nick = (save: FranchiseState = week5): string => team(save).nickname;
/** "Cobalt Bay Herons, week 5, 3-1" for a regular season save. */
const standing = (save: FranchiseState): string => {
  const f = facts(save);
  const r = f.record;
  return `${team(save).place} ${team(save).nickname}, week ${f.openWeek}, ${r.wins}-${r.losses}${r.ties > 0 ? `-${r.ties}` : ""}`;
};
/** A message is on the screen once, in the one status line. */
function said(a: App, words: string): void {
  expect(a.status()).toBe(words);
  expect(a.text().split(words)).toHaveLength(2);
  expect(a.statusLines()).toBe(1);
}

// ---------------------------------------------------------------- SB1

describe("SB1: the choices on each screen", () => {
  it("F2: Continue, New franchise, Back up, Load, Esc", async () => {
    const a = await f2(week5);
    expect(a.list()).toEqual(["1 Continue", "2 New franchise", "3 Back up to a file", "4 Load a backup"]);
    // docs/specs/m2-close-and-back.md: Close in place of the drawn Esc row, here and below.
    expect(a.close()?.getAttribute("aria-label")).toBe("Close Franchise");
  });

  it("F3 adds Load after Start the draft", async () => {
    const a = await app();
    await a.franchise();
    expect(a.list()).toEqual(["1 Your team", "2 Draft position", "3 Seed", "4 Start the draft", "5 Load a backup"]);
    expect(a.close()?.getAttribute("aria-label")).toBe("Close New franchise");
    expect(a.row("Load a backup").note).toBe("(from another browser or device)");
  });

  it("saved franchise error: New franchise, Back up, Load, Esc Main menu, opening on Back up, with the new text", async () => {
    store({ ...week5, future: 1 });
    const a = await app();
    await a.franchise();
    expect(a.list()).toEqual(["1 New franchise", "2 Back up to a file", "3 Load a backup"]);
    expect(a.close()?.getAttribute("aria-label")).toBe("Close Saved franchise");
    expect([a.at(), a.focused()]).toEqual(["Back up to a file", "Back up to a file"]);
    expect(a.text()).toContain("This version of the game can't open your saved franchise. A newer version might. You can keep a copy before you replace it.");
  });

  it("F7m adds 4 Back up to a file, and Esc from it returns there", async () => {
    const a = await f2(week5);
    await a.go("Continue");
    a.key("Escape");
    expect(a.list()).toEqual(["1 Settings", "2 Controls", "3 Save and exit to main menu", "4 Back up to a file"]);
    expect(a.close()?.getAttribute("aria-label")).toBe("Close Franchise menu");
    await a.go("Back up to a file");
    expect(a.title()).toMatch(/back up to a file/i);
    a.key("Escape");
    expect([a.top(), a.focused()]).toEqual(["franchiseMenu", "Back up to a file"]);
  });

  it("F2c says only a backup file can bring it back", async () => {
    const a = await f2(week5);
    await a.go("New franchise");
    expect(a.text()).toContain("Only a backup file can bring it back.");
    expect(a.text()).not.toContain("This can't be undone.");
    expect(a.rows()).toHaveLength(2);
  });

  it("Back up has two choices; Load confirm three, or two with nothing to replace", async () => {
    const a = await f2(week5);
    await a.go("Back up to a file");
    expect(a.list()).toEqual(["1 Download the file"]);
    expect(a.close()?.getAttribute("aria-label")).toBe("Close Back up to a file");
    a.key("Escape");
    await a.load(file(week3));
    expect(a.title()).toBe(`Replace the ${nick()} franchise?`);
    expect(a.list()).toEqual(["1 Replace with the backup", "2 Back up this one first", "Esc Back"]);
    idb.store.clear();
    const b = await app();
    await b.franchise();
    await b.load(file(week3));
    expect(b.title()).toBe("Load this franchise?");
    expect(b.list()).toEqual(["1 Load it", "Esc Back"]);
  });
});

// ---------------------------------------------------------------- Back up: its words and states

describe("Back up screen (States: preparing, ready, couldn't make, downloaded; SB5)", () => {
  /** Holds the file's checksum, so the file stays unbuilt until the returned release. */
  const holdFile = (): (() => void) => {
    let release = (): void => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const real = crypto.subtle.digest.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, "digest").mockImplementation((alg, data) => gate.then(() => real(alg, data)));
    return release;
  };

  it("SB4: preparing is off with its reason, says Working... only once slow, and ignores a press", async () => {
    const a = await f2(week5);
    const release = holdFile();
    a.use("Back up to a file", "number");
    expect(a.row("Download the file")).toMatchObject({ on: false, reason: "(preparing the file)" });
    expect(a.status()).not.toContain("Working...");
    await tick(450);
    said(a, "Working...");
    a.key("1");
    await settle();
    expect(downloads).toEqual([]);
    release();
    await settle();
    expect(a.row("Download the file").on).toBe(true);
    expect(downloads).toEqual([]);
  });

  it("SB4: once ready there is no message: Working... and the off reason are gone", async () => {
    const a = await f2(week5);
    const release = holdFile();
    a.use("Back up to a file", "number");
    await tick(450);
    release();
    await settle();
    expect(a.row("Download the file").on).toBe(true);
    expect(a.status()).toBe("");
  });

  it("SB4: ready: the read order, the file's name and size, no message", async () => {
    const a = await f2(week5);
    await a.go("Back up to a file");
    const name = `clipboard-football-${nick().toLowerCase()}-2026-12-26-1430.json`;
    const text = a.text().replaceAll("\u200b", "");
    const order = [`${standing(week5)}. Last saved Dec 26, 2:30 PM. Seed 2026.`, "This is a copy as of now. Later weeks need a new one.", name, " MB", "megabytes", "Download the file"];
    let from = 0;
    for (const words of order) {
      const i = text.indexOf(words, from);
      expect(i, `${words} in ${text}`).toBeGreaterThanOrEqual(0);
      from = i;
    }
    expect(text).not.toContain("goes with it");
    expect(a.status()).toBe("");
    expect(a.at()).toBe("Download the file");
  });

  it("SB4: with a game in progress, the third line", async () => {
    const a = await f2(early);
    await a.go("Back up to a file");
    expect(a.text()).toContain("Your week 3 game goes with it. In another version of the game it starts again from kickoff.");
  });

  it("SB4, SB5: downloaded stays open, asks him to check, never says saved, and the file is the franchise in memory", async () => {
    const a = await f2(week5);
    await a.go("Back up to a file");
    a.use("Download the file", "number");
    const name = `clipboard-football-${nick().toLowerCase()}-2026-12-26-1430.json`;
    said(a, `Check your downloads for ${name}. If it isn't there, press Download again.`);
    expect(a.status()).not.toMatch(/\bsaved\b/i);
    expect(a.top()).toBe("backup");
    expect(downloads.map((d) => d.name)).toEqual([name]);
    const got = JSON.parse(await (downloads[0]?.blob as Blob).text()) as { save: unknown; savedAt: string };
    expect(JSON.stringify(got.save)).toBe(JSON.stringify(week5));
    expect(got.savedAt).toBe(AT.early);
    a.key("ArrowDown");
    expect(a.status()).toContain("Check your downloads");
    a.key("ArrowUp");
    a.key("1");
    expect(downloads).toHaveLength(2);
    expect(idb.writes).toBe(0);
  });

  it("SB4: couldn't make the file: row 1 stays off and nothing changed", async () => {
    const a = await f2(week5);
    const before = bytes();
    a.fr().record = { writtenAt: AT.early, save: { big: 1n } };
    await a.go("Back up to a file");
    said(a, "Couldn't make the file. Your franchise is unchanged.");
    expect(a.row("Download the file").on).toBe(false);
    a.key("1");
    expect(downloads).toEqual([]);
    expect(bytes()).toBe(before);
  });

  it("SB4: saved time missing", async () => {
    const a = await f2(week5, "");
    await a.go("Back up to a file");
    expect(a.text()).toContain("Saved time unknown.");
  });

  it("EX22, SB4: after a failed write it says Not saved in this browser, not Last saved", async () => {
    const a = await ahead(week3, week7);
    await a.go("Back up to a file");
    expect(a.text()).toContain(standing(week7));
    expect(a.text()).toContain("Not saved in this browser.");
    expect(a.text()).not.toContain("Last saved");
  });
});

// ---------------------------------------------------------------- EX16, SB10

describe("EX16, SB10: storage blocked, and a stored franchise that won't open", () => {
  it("EX16, SB10: storage blocked: Load off with its reason on F2 and F3, Back up downloads the franchise", async () => {
    const a = await app({ storage: false });
    a.fr().record = { writtenAt: AT.early, save: week5 };
    await a.franchise();
    expect(a.row("Load a backup")).toMatchObject({ on: false, reason: "(this browser window can't keep saves)" });
    for (const how of ["number", "tap", "reader"] as const) a.use("Load a backup", how);
    expect(opens).toEqual([]);
    await a.go("Back up to a file");
    a.key("1");
    expect(downloads).toHaveLength(1);
    expect((JSON.parse(await (downloads[0]?.blob as Blob).text()) as { save: unknown }).save).toEqual(week5);

    const b = await app({ storage: false });
    await b.franchise();
    expect(b.top()).toBe("franchiseNew");
    expect(b.row("Load a backup")).toMatchObject({ on: false, reason: "(this browser window can't keep saves)" });
  });

  it("EX16: a stored franchise that won't open is exported exactly as stored", async () => {
    const stored = { ...week5, future: 1 };
    store(stored);
    const a = await app();
    await a.franchise();
    await a.go("Back up to a file", "enter");
    a.key("1");
    const got = JSON.parse(await (downloads[0]?.blob as Blob).text()) as { save: unknown };
    expect(JSON.stringify(got.save)).toBe(JSON.stringify(stored));
    a.key("Escape");
    expect([a.top(), a.focused()]).toEqual(["franchiseSaveError", "Back up to a file"]);
    expect(idb.writes).toBe(0);
  });
});

// ---------------------------------------------------------------- EX17

describe("EX17: no download in a Home Screen app", () => {
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15";
  it.each([
    ["iPhone, navigator.standalone", { userAgent: "iPhone", standalone: true }, false],
    ["iPad saying it is a Mac, display-mode standalone", { userAgent: mac, maxTouchPoints: 5 }, true],
  ])("EX17: %s: row 1 is off and no way of pressing it downloads", async (_n, nav, mode) => {
    vi.stubGlobal("navigator", nav);
    (globalThis as unknown as { window: Record<string, unknown> }).window["matchMedia"] = (q: string) => ({ matches: mode && q.includes("standalone") });
    const a = await f2(week5);
    const press = async (): Promise<void> => {
      expect(a.row("Share the file")).toMatchObject({ on: false, reason: "(this app can't share files here)" });
      for (const how of ["number", "enter", "space", "tap", "reader"] as const) a.use("Share the file", how);
      await settle();
      expect(downloads).toEqual([]);
      expect(blobs).toEqual([]);
      a.key("Escape");
    };
    await a.go("Back up to a file");
    await press();
    expect(a.top()).toBe("franchise");
    // The same from the confirm's row 2.
    await a.load(file(week3));
    await a.go("Back up this one first");
    await press();
    expect([a.top(), a.focused()]).toEqual(["loadConfirm", "Back up this one first"]);
    // Load still works there.
    await a.go("Replace with the backup");
    expect(inStore()?.save).toEqual(week3);
  });

  it("EX17: a Safari tab on an iPad downloads", async () => {
    vi.stubGlobal("navigator", { userAgent: mac, maxTouchPoints: 5 });
    (globalThis as unknown as { window: Record<string, unknown> }).window["matchMedia"] = () => ({ matches: false });
    const a = await f2(week5);
    await a.go("Back up to a file");
    a.key("1");
    expect(downloads).toHaveLength(1);
  });
});

// ---------------------------------------------------------------- the picker: SB2, SB7, SB9

describe("Load: the picker (SB2, SB7, SB9)", () => {
  it.each(["number", "enter", "space", "tap", "reader"] as const)("SB2: %s opens the picker inside the press itself", async (how) => {
    const a = await f2(week5);
    a.use("Load a backup", how);
    // No await: a browser only opens it while the press is being handled.
    expect(opens).toEqual([{ value: "" }]);
  });

  it("SB2: from F3 and the error screen too", async () => {
    const a = await app();
    await a.franchise();
    a.key("5");
    expect(opens).toHaveLength(1);
    store({ ...week5, future: 1 });
    const b = await app();
    await b.franchise();
    b.key("3");
    expect(opens).toHaveLength(2);
  });

  it("SB7, SB4: cancelled: says No file chosen on the same screen with focus on the row, and the closing Esc or Enter goes nowhere", async () => {
    for (const key of ["Escape", "Enter"]) {
      const a = await f2(week5);
      a.use("Load a backup", "number");
      a.cancelPicker();
      a.atOnce(key);
      await settle();
      said(a, "No file chosen.");
      expect([a.top(), a.focused()]).toEqual(["franchise", "Load a backup"]);
      expect(opens.length).toBeLessThanOrEqual(2);
    }
  });

  it("SB7: a browser that reports no cancel says nothing and keeps the screen, also on the closing Esc", async () => {
    const a = await f2(week5);
    a.use("Load a backup", "number");
    a.atOnce("Escape");
    expect([a.top(), a.status()]).toEqual(["franchise", ""]);
    a.key("Escape");
    expect(a.top()).toBe("title");
  });

  it("SB7, SB9: the same refused file twice gives its message twice, focus on the row each time", async () => {
    const a = await f2(week5);
    for (let i = 0; i < 2; i++) {
      await a.load("plain words");
      said(a, "That isn't a Clipboard Football franchise. Nothing changed.");
      expect([a.top(), a.at(), a.focused()]).toEqual(["franchise", "Load a backup", "Load a backup"]);
      a.key("ArrowUp");
      // Arrow keys don't clear a message; picking the row does.
      expect(a.status()).toContain("That isn't a Clipboard Football franchise.");
    }
    expect(opens).toEqual([{ value: "" }, { value: "" }]);
  });
});

// ---------------------------------------------------------------- EX12: refusals and Back

describe("EX12: every refusal and Back write nothing", () => {
  const cases = (): [string, string, string | { size: number; text(): Promise<string> }][] => [
    ["couldn't open", "Couldn't open that file. Nothing changed.", { size: 10, text: () => Promise.reject(new Error("gone")) }],
    ["wrong file", "That isn't a Clipboard Football franchise. Nothing changed.", "{}"],
    ["empty", "That isn't a Clipboard Football franchise. Nothing changed.", ""],
    ["cut short", "This file is damaged or was changed after it was made. Nothing here changed. Try another copy.", file(week3).slice(0, -1)],
    ["changed", "This file is damaged or was changed after it was made. Nothing here changed. Try another copy.", file(week3).replace('"seed":2026', '"seed":2027')],
    ["newer version", "This file isn't damaged, but this version of the game can't read it. It probably came from a newer version. Nothing changed.", file({ ...week3, future: 1 })],
    ["too big", "That file is too big to be a franchise backup. Nothing changed.", { size: 16 * 1024 * 1024 + 1, text: () => Promise.reject(new Error("read")) }],
    ["same file", "This backup matches what's here. There's nothing to load.", file(week5, AT.late)],
  ];

  it("EX12, SB4: each refusal says its words once on the same screen and leaves the store and the worker's franchise byte for byte", async () => {
    const a = await f2(week5);
    const before = [bytes(), JSON.stringify(a.w.save())];
    const loads = a.sent.filter((m) => m.req.op === "load").length;
    for (const [name, words, f] of cases()) {
      await a.load(f);
      expect(a.status(), name).toBe(words);
      said(a, words);
      expect([name, a.top(), a.focused()]).toEqual([name, "franchise", "Load a backup"]);
      expect([bytes(), JSON.stringify(a.w.save())], name).toEqual(before);
    }
    expect(idb.writes).toBe(0);
    expect(a.sent.filter((m) => m.req.op === "load")).toHaveLength(loads);
  });

  it("EX12, SB3: the confirm opens on Back every time; Enter, Space, Esc and a tap on Back write nothing", async () => {
    const a = await f2(week5);
    const before = [bytes(), JSON.stringify(a.w.save())];
    for (const [f, key] of [[file(week3), "Enter"], [file(week7), " "], [file(other), "Escape"], [file(early), "tap"]] as const) {
      await a.load(f);
      expect([a.top(), a.at(), a.focused()]).toEqual(["loadConfirm", "Back", "Back"]);
      if (key === "tap") a.tap("Back");
      else a.key(key);
      await settle();
      expect([a.top(), a.focused()]).toEqual(["franchise", "Load a backup"]);
      expect([bytes(), JSON.stringify(a.w.save())]).toEqual(before);
    }
    expect(idb.writes).toBe(0);
  });

  it("EX12, SB7: Back up this one first backs up what is here, and Esc returns to row 2 with nothing written", async () => {
    const a = await f2(week5);
    await a.load(file(week3));
    await a.go("Back up this one first");
    a.key("1");
    expect((JSON.parse(await (downloads[0]?.blob as Blob).text()) as { save: unknown }).save).toEqual(week5);
    a.key("Escape");
    expect([a.top(), a.at(), a.focused()]).toEqual(["loadConfirm", "Back up this one first", "Back up this one first"]);
    expect(idb.writes).toBe(0);
  });

  it("EX12: Esc drops a check; other rows wait; its late answer changes nothing", async () => {
    const a = await f2(week5);
    const before = bytes();
    a.s.hold = (r) => r.op === "checkSave";
    await a.load(file(week3));
    expect(a.status()).not.toContain("Checking the file...");
    await tick(450);
    said(a, "Checking the file...");
    for (const k of ["1", "2", "3", "4"]) a.key(k);
    a.tap("New franchise");
    a.reader("Back up to a file");
    expect([a.top(), opens.length]).toEqual(["franchise", 1]);
    a.key("Escape");
    expect([a.top(), a.status()]).toEqual(["franchise", ""]);
    a.s.hold = null;
    for (const m of a.s.held) a.answer(m.id, m.req);
    await settle();
    expect([a.top(), a.status(), bytes()]).toEqual(["franchise", "", before]);
  });
});

// ---------------------------------------------------------------- EX15, SB6: the verdicts

/** The confirm's screen text for `f` picked over `here`. */
async function confirm(here: FranchiseState, f: string, writtenAt = AT.early): Promise<App> {
  const a = await f2(here, writtenAt);
  await a.load(f);
  expect([a.top(), a.at()]).toEqual(["loadConfirm", "Back"]);
  return a;
}

describe("EX15, SB6: which copy is further along", () => {
  it("EX15, SB6: behind reads as older although the file's saved time is later, and both franchises follow the verdict", async () => {
    const a = await confirm(week7, file(week5, AT.late));
    const order = [`Replace the ${nick()} franchise?`, "This backup is older than what's here.", "You'd go back from week 7 to week 5.", "Here now:", `${standing(week7)}. Saved Dec 26, 2:30 PM. Seed 2026.`, "In the file:", `${standing(week5)}. Saved Jan 3, 9:12 PM. Seed 2026.`, "Only a backup file can bring back what's here.", "Replace with the backup"];
    let from = 0;
    for (const words of order) {
      const i = a.text().indexOf(words, from);
      expect(i, `${words} in ${a.text()}`).toBeGreaterThanOrEqual(0);
      from = i;
    }
  });

  it("EX15: ahead reads as further along", async () => {
    const a = await confirm(week5, file(week7, AT.early), AT.late);
    expect(a.text()).toContain("This backup is further along than what's here.");
    expect(a.text()).not.toContain("older");
  });

  it("EX15: same place, other contents, gives both times and calls neither ahead", async () => {
    const changed = { ...week5, settings: { ...week5.settings, closeCalls: false } };
    const a = await confirm(week5, file(changed, AT.late));
    expect(a.text()).toContain("Both are at the same point, but they aren't the same.");
    expect(a.text()).toContain("Saved Dec 26, 2:30 PM.");
    expect(a.text()).toContain("Saved Jan 3, 9:12 PM.");
    expect(a.text()).not.toMatch(/older|further along/);
  });

  it("EX15: another franchise is called different", async () => {
    const a = await confirm(week5, file(other));
    expect(a.text()).toContain("This is a different franchise.");
    expect(a.text()).not.toMatch(/older|further along/);
  });

  it("EX15: two points in one game, both ways", async () => {
    const a = await confirm(later, file(early, AT.late));
    expect(a.text()).toMatch(/This backup is older than what's here\. ?You'd go back from (1st|2nd|3rd|4th|OT) \d+:\d\d to (1st|2nd|3rd|4th|OT) \d+:\d\d in your week 3 game\./);
    idb.store.clear();
    const b = await confirm(early, file(later));
    expect(b.text()).toContain("This backup is further along than what's here.");
  });

  it("EX15: a game under way against the same week before it: back to kickoff", async () => {
    const a = await confirm(early, file(week3, AT.late));
    expect(a.text()).toMatch(/You'd go back from (1st|2nd) \d+:\d\d to kickoff in your week 3 game\./);
  });

  it("EX15, SB4: the draft goes by pick", async () => {
    const [from, to] = [facts(draft100).nextPick, facts(draft40).nextPick];
    expect(from).not.toBe(to);
    store(draft100);
    const a = await app();
    await a.franchise();
    await a.load(file(draft40, AT.late));
    expect(a.text()).toContain(`You'd go back from pick ${from} to pick ${to}.`);
  });

  it.each([
    ["season", { seasonIndex: 2, openWeek: 2 }, { openWeek: 9 }, "Season 3, week 2 to Season 1, week 9"],
    ["playoffs", { phase: "playoffs", openWeek: null, openRound: 3, openRoundName: "Conference final" }, { phase: "playoffs", openWeek: null, openRound: 1, openRoundName: "First round" }, "Conference final to First round"],
    ["same week", { gamesFinal: 73, gamesFinalInOpen: 9 }, { gamesFinal: 66, gamesFinalInOpen: 2 }, "9 games final to 2 games final"],
  ] as const)("EX15, SB4: the first difference is named (%s)", async (_n, here, there, words) => {
    const a = await f2(week5);
    const base = facts(week5);
    a.s.reply = (req, res) => (req.op === "checkSave" && res.op === "saveChecked" && res.ok ? { ...res, facts: { ...base, ...((req.save as { marker?: number; settings: { closeCalls: boolean } }).settings.closeCalls ? here : there) } as SaveFacts } : res);
    await a.load(file({ ...week5, settings: { ...week5.settings, closeCalls: false } }));
    expect(a.text()).toContain(`You'd go back from ${words}.`);
  });
});

// ---------------------------------------------------------------- the confirm's other states

describe("Load confirm: the other states (SB4)", () => {
  it("SB4: a kept game and a restarting game, said above the rows", async () => {
    const a = await confirm(week5, file(early));
    expect(a.text()).toContain("Its week 3 game picks up where it stopped.");
    idb.store.clear();
    const b = await confirm(week5, file(foreign));
    expect(b.text()).toContain("Its week 3 game starts again from kickoff. Everything else is kept.");
    expect(b.text().indexOf("starts again from kickoff")).toBeLessThan(b.text().indexOf("Replace with the backup"));
  });

  it("SB4: load warnings on the confirm, then today's hub line", async () => {
    const a = await f2(week5);
    const warnings = ["something"] as unknown as SaveFacts["warnings"];
    a.s.reply = (req, res) => {
      if (res.op === "saveChecked" && res.ok && (req as { save: FranchiseState }).save.settings.closeCalls === false) return { ...res, facts: { ...res.facts, warnings } };
      return req.op === "load" && res.op === "opened" ? { ...res, warnings } : res;
    };
    await a.load(file({ ...week3, settings: { ...week3.settings, closeCalls: false } }));
    expect(a.text()).toContain("Made by another version. Some checks were skipped.");
    await a.go("Replace with the backup");
    expect(a.top()).toBe("hub");
    a.key("ArrowDown");
    expect(a.status()).toContain("This franchise was saved by another version. Some checks were skipped.");
  });

  it("SB4: what's here won't open: said, with no older or newer line, and still offers the backup", async () => {
    store({ ...week5, future: 1 });
    const a = await app();
    await a.franchise();
    await a.load(file(week3));
    expect(a.text()).toContain("Here now: a franchise that won't open.");
    expect(a.text()).toContain("2026");
    expect(a.text()).not.toMatch(/This backup is|different franchise|same point/);
    expect(a.rows().map((r) => r.label)).toEqual(["Replace with the backup", "Back up this one first", "Back"]);
    expect(a.at()).toBe("Back");
  });

  it("SB4: saved time missing on the confirm; the place still decides", async () => {
    const a = await confirm(week7, file(week5), "");
    expect(a.text()).toContain("Saved time unknown.");
    expect(a.text()).toContain("You'd go back from week 7 to week 5.");
  });
});

// ---------------------------------------------------------------- replacing: EX14

describe("EX14: after a confirmed import", () => {
  it("EX14: stored with writtenAt = savedAt, opened, nothing of the old one left, and a reload gives the file's franchise", async () => {
    const a = await f2(other, AT.late);
    const app_ = a.hh.app as unknown as Record<string, unknown> & { wp: Record<string, unknown> };
    app_.wp["read"] = { gameId: "x", id: 1, reply: null };
    app_["box"] = { seed: 5 };
    app_["logCache"] = { seed: 5 };
    a.fr()["loadError"] = { reason: "damaged", message: "old" };
    a.fr()["warnings"] = true;
    await a.load(file(week5, AT.early));
    await a.go("Replace with the backup");
    expect(inStore()).toEqual({ writtenAt: AT.early, save: week5 });
    expect(JSON.stringify(inStore()?.save)).toBe(JSON.stringify(week5));
    expect(JSON.stringify(a.w.save())).toBe(JSON.stringify(week5));
    expect(a.top()).toBe("hub");
    const r = facts(week5).record;
    expect(a.status()).toContain(`Loaded from your backup: ${nick()}, week 5, ${r.wins}-${r.losses}`);
    expect([app_.wp["read"], app_["box"], app_["logCache"], a.fr()["loadError"], a.fr()["room"]]).toEqual([null, null, null, null, null]);
    expect(a.text()).not.toContain("saved by another version");
    a.key("Escape");
    expect(a.text()).toContain("Seed 2026");
    expect(a.status()).not.toContain("Loaded from your backup");

    const b = await app();
    await b.franchise();
    expect(b.row("New franchise").note).toBe(`(replaces the ${nick()} franchise)`);
    await b.go("Continue");
    expect(JSON.stringify(b.w.save())).toBe(JSON.stringify(week5));
  });

  it("EX14: with nothing here, a draft file opens its room with the Loaded line", async () => {
    const a = await app();
    await a.franchise();
    await a.load(file(draft40));
    a.s.hold = (r) => r.op !== "load" && r.op !== "draftView" && r.op !== "teamSummary" && r.op !== "leagueSummaries";
    await a.go("Load it");
    expect(inStore()?.writtenAt).toBe(AT.early);
    expect(a.top()).toBe("draft");
    expect(a.status()).toContain(`Loaded from your backup: ${nick(draft40)}, `);
  });

  it("EX14: a late reply meant for the old franchise doesn't land in the new one", async () => {
    const a = await f2(other, AT.late);
    const id = a.hh.call<number>("frSend", { op: "seasonView" }, "weekSave");
    await settle();
    const late = a.hh.call<number>("frSend", { op: "seasonView" }, "weekSave");
    await a.load(file(week5));
    await a.go("Replace with the backup");
    for (const i of [id, late]) a.hh.call("onWorker", { t: "franchise", id: i, res: { op: "saved", save: other } });
    await settle();
    expect(inStore()?.save).toEqual(week5);
    expect(a.top()).toBe("hub");
  });
});

// ---------------------------------------------------------------- EX13

describe("EX13: a write that fails", () => {
  it.each([
    ["aborts after the request succeeded", "abort"],
    ["errors", "requestError"],
  ] as const)("EX13, SB4: a write that %s leaves the old franchise stored and running, and says so", async (_n, mode) => {
    const a = await f2(other, AT.late);
    const before = [bytes(), JSON.stringify(a.w.save())];
    await a.load(file(week5));
    idb[mode] = true;
    await a.go("Replace with the backup");
    said(a, `Couldn't save it in this browser. Your ${nick(other)} franchise is unchanged.`);
    expect([a.top(), a.at()]).toEqual(["loadConfirm", "Back"]);
    expect(a.text()).not.toContain("Loaded from your backup");
    expect([bytes(), JSON.stringify(a.w.save())]).toEqual(before);
    expect(a.fr().record).toEqual({ writtenAt: AT.late, save: other });
    idb[mode] = false;
    a.key("Enter");
    const sent = a.sent.length;
    await a.go("Continue");
    // What Continue hands the worker is the old franchise, byte for byte.
    const loaded = a.sent.slice(sent).find((m) => m.req.op === "load")?.req as { save: unknown } | undefined;
    expect(JSON.stringify(loaded?.save)).toBe(JSON.stringify(other));
  });

  it("EX13, SB4: with nothing here: nothing was loaded, and nothing is stored", async () => {
    const a = await app();
    await a.franchise();
    await a.load(file(week5));
    idb.abort = true;
    await a.go("Load it");
    said(a, "Couldn't save it in this browser. Nothing was loaded.");
    expect([inStore(), a.top(), a.at()]).toEqual([undefined, "loadConfirm", "Back"]);
    expect(a.sent.some((m) => m.req.op === "load")).toBe(false);
  });

  it.each([
    ["refuses it", { op: "loadError", reason: "damaged", message: "no" } as unknown as FranchiseReply],
    ["fails with a sim error", null],
  ])("EX13: when the write lands but the worker %s, the old record goes back and it says the write failed", async (_n, res) => {
    const a = await f2(other, AT.late);
    const before = bytes();
    await a.load(file(week5));
    a.s.reply = (req, r) => (req.op === "load" ? res : r);
    await a.go("Replace with the backup");
    expect(a.status()).toBe(`Couldn't save it in this browser. Your ${nick(other)} franchise is unchanged.`);
    expect(bytes()).toBe(before);
    expect(a.fr().record).toEqual({ writtenAt: AT.late, save: other });
  });

  it("EX13, SB4: the worker refuses and the old record can't go back: says it is only open here, and Back up gives the old franchise", async () => {
    const a = await f2(other, AT.late);
    await a.load(file(week5));
    a.s.refuseLoad = () => void (idb.abort = true);
    await a.go("Replace with the backup");
    said(a, `Couldn't load it. Your ${nick(other)} franchise is open here but isn't saved in this browser. Back it up first.`);
    expect([a.top(), a.at()]).toEqual(["loadConfirm", "Back"]);
    expect(JSON.stringify(a.fr().record.save)).toBe(JSON.stringify(other));
    expect(JSON.stringify(a.w.save())).toBe(JSON.stringify(other));
    await a.go("Back up this one first");
    expect(a.text()).toContain("Not saved in this browser.");
    a.key("1");
    expect(JSON.stringify((JSON.parse(await (downloads[0]?.blob as Blob).text()) as { save: unknown }).save)).toBe(JSON.stringify(other));
  });

  it("EX13, SB4: the same with nothing here before: the backup is saved, reload to try again", async () => {
    const a = await app();
    await a.franchise();
    await a.load(file(week5));
    a.s.refuseLoad = () => void (idb.abort = true);
    await a.go("Load it");
    said(a, "Couldn't open it. The backup is saved in this browser. Reload the page to try again.");
    expect(a.at()).toBe("Back");
    expect(inStore()?.save).toEqual(week5);
  });

  it("EX13: another tab writes before the old record can go back: its record is left alone", async () => {
    const a = await f2(other, AT.late);
    await a.load(file(week5));
    a.s.refuseLoad = () => store(week7, AT.late);
    await a.go("Replace with the backup");
    expect(inStore()).toEqual({ writtenAt: AT.late, save: week7 });
    expect(a.text()).not.toContain("Loaded from your backup");
    expect(JSON.stringify(a.w.save())).toBe(JSON.stringify(other));
  });

  it("SB4: while writing it says Loading the franchise... and every key waits, Esc included", async () => {
    const a = await f2(other, AT.late);
    await a.load(file(week5));
    const loads = a.sent.filter((m) => m.req.op === "load").length;
    a.s.hold = (r) => r.op === "load";
    a.use("Replace with the backup", "number");
    said(a, "Loading the franchise...");
    for (const k of ["1", "2", "Escape", "Enter", " "]) a.key(k);
    for (const l of ["Replace with the backup", "Back"]) a.tap(l);
    await settle();
    expect([a.top(), a.status()]).toEqual(["loadConfirm", "Loading the franchise..."]);
    expect(idb.writes).toBe(1);
    expect(a.sent.filter((m) => m.req.op === "load")).toHaveLength(loads + 1);
    a.s.hold = null;
    for (const m of a.s.held) a.answer(m.id, m.req);
    await settle();
    expect(a.top()).toBe("hub");
  });
});

// ---------------------------------------------------------------- EX21

describe("EX21: a failed read, and another tab", () => {
  it("EX21: when the read fails at startup, it isn't treated as no franchise: nothing opens and nothing is written", async () => {
    store(week5);
    const before = bytes();
    idb.failReads = true;
    const a = await app();
    expect(a.row("Franchise").on).toBe(false);
    await a.franchise();
    expect([a.top(), opens, idb.writes, bytes()]).toEqual(["title", [], 0, before]);
  });

  it("EX21, SB4: when the read fails as F3 opens, Load there is off with its reason", async () => {
    const a = await app();
    idb.failReads = true;
    await a.franchise();
    expect(a.top()).toBe("franchiseNew");
    expect(a.row("Load a backup")).toMatchObject({ on: false, reason: "(couldn't check for a saved franchise, reload the page)" });
    for (const how of ["number", "enter", "space", "tap", "reader"] as const) a.use("Load a backup", how);
    await settle();
    expect([opens, idb.writes]).toEqual([[], 0]);
  });

  it("EX21: a read that fails after the file was picked writes nothing and turns Load off", async () => {
    const a = await f2(week5);
    const before = bytes();
    a.use("Load a backup", "number");
    idb.failReads = true;
    await a.choose(file(week3));
    expect(a.top()).toBe("franchise");
    expect(a.row("Load a backup")).toMatchObject({ on: false, reason: "(couldn't check for a saved franchise, reload the page)" });
    expect([idb.writes, bytes(), JSON.stringify(a.w.save())]).toEqual([0, before, JSON.stringify(week5)]);
  });

  it.each([
    ["a later week", () => ({ writtenAt: AT.late, save: week7 }), "from week 7 to week 3"],
    ["the same franchise saved again", () => ({ writtenAt: AT.late, save: week5 }), "from week 5 to week 3"],
  ])("EX21, SB4: another tab stored %s while the confirm was open: nothing written, redrawn on Back", async (_n, rec, words) => {
    const a = await f2(week5);
    await a.load(file(week3));
    a.key("ArrowUp");
    idb.store.set("franchise", structuredClone(rec()));
    const before = bytes();
    await a.go("Replace with the backup");
    expect([bytes(), idb.writes]).toEqual([before, 0]);
    said(a, "What's here has changed. Check again before you replace it.");
    expect([a.top(), a.at(), a.focused()]).toEqual(["loadConfirm", "Back", "Back"]);
    expect(a.text()).toContain(words);
    expect(a.text()).toContain("Saved Jan 3, 9:12 PM.");
    expect(JSON.stringify(a.w.save())).toBe(JSON.stringify(week5));
  });

  it("EX21: another tab stored a franchise while the confirm said there was none: Load it writes nothing", async () => {
    const a = await app();
    await a.franchise();
    await a.load(file(week3));
    store(week7, AT.late);
    const before = bytes();
    await a.go("Load it");
    expect([bytes(), idb.writes]).toEqual([before, 0]);
    expect(a.status()).toBe("What's here has changed. Check again before you replace it.");
    expect([a.title(), a.at()]).toEqual([`Replace the ${nick()} franchise?`, "Back"]);
  });
});

// ---------------------------------------------------------------- EX22

describe("EX22: after a failed write, what's here is the copy in memory", () => {
  it("EX22, SB4: stored behind memory, a file from between: go back from memory's week, and memory isn't saved", async () => {
    const a = await ahead(week3, week7);
    await a.load(file(week5, AT.late));
    expect(a.text()).toContain("This backup is older than what's here.");
    expect(a.text()).toContain("You'd go back from week 7 to week 5.");
    expect(a.text()).toContain("What's here isn't saved in this browser. Back it up first.");
    expect(a.text()).toContain(standing(week7));
    expect(a.text()).not.toContain("further along");
    expect(a.text()).not.toContain("nothing to load");
    // Back writes nothing and keeps the copy he is playing.
    a.key("Enter");
    expect([inStore()?.save, JSON.stringify(a.fr().record.save)]).toEqual([week3, JSON.stringify(week7)]);
    await a.load(file(week5, AT.late));
    await a.go("Replace with the backup");
    expect(a.text()).not.toContain("What's here has changed");
    expect(a.top()).toBe("hub");
    expect(inStore()?.save).toEqual(week5);
  });

  it("EX22: a file identical to the stored record, behind memory, is not nothing to load", async () => {
    const a = await ahead(week3, week7);
    await a.load(file(week3));
    // Only the stored test says nothing to load, so this one does stop, and writes nothing.
    expect(a.status()).toBe("This backup matches what's here. There's nothing to load.");
    expect([inStore()?.save, JSON.stringify(a.fr().record.save)]).toEqual([week3, JSON.stringify(week7)]);
  });

  it("EX22, SB4: a file of what he is playing says it isn't saved, and loading it saves it", async () => {
    const a = await ahead(week3, week7);
    await a.load(file(week7));
    expect(a.text()).toContain("This backup matches what you're playing, which isn't saved in this browser. Loading it saves it.");
    expect(a.text()).not.toContain("nothing to load");
    await a.go("Replace with the backup");
    expect(inStore()?.save).toEqual(week7);
    expect(a.top()).toBe("hub");
  });

  it("EX22: a file made from memory loads once storage works", async () => {
    const a = await ahead(week3, week7);
    await a.go("Back up to a file");
    a.key("1");
    const made = await (downloads[0]?.blob as Blob).text();
    a.key("Escape");
    // Storage has since moved on to week 5, from another page.
    store(week5, AT.late);
    const b = await app();
    await b.franchise();
    await b.load(made);
    expect(b.top()).toBe("loadConfirm");
    await b.go("Replace with the backup");
    expect(JSON.stringify(inStore()?.save)).toBe(JSON.stringify(week7));
  });

  it("EX22, EX21: with memory ahead, another tab's write meanwhile still stops the replace", async () => {
    const a = await ahead(week3, week7);
    await a.load(file(week5));
    store(early, AT.late);
    const writes = idb.writes;
    await a.go("Replace with the backup");
    expect([idb.writes, inStore()?.writtenAt]).toEqual([writes, AT.late]);
    expect(a.status()).toBe("What's here has changed. Check again before you replace it.");
  });
});

// ---------------------------------------------------------------- SB8, SB12, SB14

describe("SB8: a held key starts at most one", () => {
  const hold = (a: App, key: string): void => {
    for (let i = 0; i < 6; i++) a.key(key, true);
  };

  it("SB8: backup open and download, by number, Enter and Space", async () => {
    for (const key of ["3", "Enter", " "]) {
      const a = await f2(week5);
      if (key !== "3") for (let i = 0; i < 2; i++) a.key("ArrowDown");
      a.key(key);
      hold(a, key);
      await settle();
      hold(a, key);
      expect([a.top(), downloads.length]).toEqual(["backup", 0]);
      const k = key === "3" ? "1" : key;
      a.key(k);
      hold(a, k);
      expect(downloads).toHaveLength(1);
      downloads = [];
    }
  });

  it("SB8: picker, by number, Enter and Space, and a held key doesn't walk on into the next screen", async () => {
    for (const key of ["4", "Enter", " "]) {
      opens = [];
      const a = await f2(week5);
      if (key !== "4") for (let i = 0; i < 3; i++) a.key("ArrowDown");
      a.key(key);
      hold(a, key);
      expect(opens).toHaveLength(1);
      await a.choose(file(week3));
      hold(a, key);
      expect(a.top()).toBe("loadConfirm");
    }
  });

  it("SB8: replace, by a held 1", async () => {
    const a = await f2(other, AT.late);
    await a.load(file(week5));
    a.key("1");
    hold(a, "1");
    await settle();
    hold(a, "1");
    await settle();
    expect([idb.writes, a.sent.filter((m) => m.req.op === "load" && (m.req.save as FranchiseState).seed === 2026).length, a.top()]).toEqual([1, 1, "hub"]);
  });
});

describe("SB12: keyboard alone and touch alone finish a backup and a load", () => {
  it.each(["enter", "space", "number", "tap"] as const)("SB12: %s", async (how) => {
    const a = await f2(week5);
    await a.go("Back up to a file", how);
    await a.go("Download the file", how);
    expect(downloads).toHaveLength(1);
    const made = await (downloads[0]?.blob as Blob).text();
    a.leave(how);
    await settle();
    expect(a.top()).toBe("franchise");
    // Another device with nothing on it: the file goes in from New franchise setup.
    idb.store.clear();
    const b = await app();
    await b.franchise();
    await b.go("Load a backup", how);
    await b.choose(made);
    expect([b.top(), b.at()]).toEqual(["loadConfirm", "Back"]);
    await b.go("Load it", how);
    expect(b.top()).toBe("hub");
    expect(inStore()?.save).toEqual(week5);
  });

  it("SB3: with nothing here the confirm opens on Back too, and Enter writes nothing", async () => {
    const a = await app();
    await a.franchise();
    await a.load(file(week5));
    expect([a.top(), a.at(), a.focused()]).toEqual(["loadConfirm", "Back", "Back"]);
    a.key("Enter");
    await settle();
    expect([a.top(), a.focused(), idb.writes, inStore()]).toEqual(["franchiseNew", "Load a backup", 0, undefined]);
  });
});

describe("SB14: no popup, badge, reminder or seven-day warning", () => {
  it("SB14: a franchise not backed up for months shows none on F2, the hub or the franchise menu, and a backup and load raise no dialog", async () => {
    const a = await f2(week5, "2026-01-01T00:00:00.000Z");
    const nag = /remind|not backed up|haven't backed|days (ago|since)|back up (now|soon|your)/i;
    const clean = (): void => {
      expect(a.text()).not.toMatch(nag);
      expect(a.status()).toBe("");
      expect(a.menu.querySelectorAll(".badge")).toEqual([]);
    };
    clean();
    await a.go("Continue");
    expect(a.text()).not.toMatch(nag);
    a.key("Escape");
    clean();
    await a.go("Back up to a file");
    a.key("1");
    expect(a.text()).not.toMatch(nag);
    expect(dialogs).toEqual([]);
  });
});
