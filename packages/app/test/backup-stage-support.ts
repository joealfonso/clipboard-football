// The App on Back up and Load confirm in a fake page, for backup-stage.spec.test.ts and sentence-case.spec.test.ts:
// a real franchise worker, stand-ins for IndexedDB and the file picker, and both style sheets for css-cascade.ts.
// Importing it registers its hooks: a new page state for each test, and the franchises made once.

process.env["TZ"] = "UTC";

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, expect, vi } from "vitest";
import type { FranchiseState } from "@clipboard-football/shared";
import type { FranchiseReply, FranchiseRequest, SaveFacts } from "../src/engine/protocol";
import { ClickPicker } from "../src/ui/click";
import { FocusTrail } from "../src/ui/overlay";
import { BackupWorker, wrap } from "./backup-support";
import type * as Cascade from "./css-cascade";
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
export const idb = {
  store: new Map<string, unknown>(),
  /** A write's requests succeed, then the transaction aborts (full disk). */
  abort: false,
  /** Transactions that changed the store. */
  writes: 0,
};
let turn: Promise<void> = Promise.resolve();
function transaction() {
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
    put: (v: unknown, k: string) => add(() => void (draft.set(k, structuredClone(v)), gone.delete(k))),
    delete: (k: string) => add(() => void (gone.add(k), draft.delete(k))),
    count: () => add(() => idb.store.size),
  };
  turn = turn.then(async () => {
    await Promise.resolve();
    for (let j = jobs.shift(); j !== undefined; j = jobs.shift()) j();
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

/** fake-dom.ts reads class and tag compounds: here also lists, `.a > .b`, `:not(.x)` and `.a[attr]`. */
export class PageEl extends FakeEl {
  innerHTML = "";
  offsetHeight = 0;
  scrollHeight = 0;
  scrollWidth = 0;
  clientWidth = 0;
  get lastElementChild(): FakeEl | null {
    return this.elements.at(-1) ?? null;
  }
  scrollIntoView(): void {}
  override removeAttribute(k: string): void {
    this.attrs.delete(k);
  }
  override focus(): void {
    page().activeElement = this;
  }
  override querySelectorAll(sel: string): FakeEl[] {
    const one = (part: string): FakeEl[] => {
      const m = /^(.*\.[\w-]+)\[([\w-]+)\]$/.exec(part);
      if (m !== null) return super.querySelectorAll(m[1] as string).filter((e) => e.getAttribute(m[2] as string) !== null);
      return super.querySelectorAll(part.replace(/\s*>\s*/g, " ").replace(/:not\([^)]*\)/g, ""));
    };
    const found = sel.split(",").flatMap((p) => one(p.trim()));
    return this.all().filter((e) => found.includes(e));
  }
}
interface Picker extends PageEl {
  value: string;
  files: { size: number; text(): Promise<string> }[];
}
export const page = (): { activeElement: FakeEl | null; documentElement: FakeEl; createElement(t: string): FakeEl } => (globalThis as unknown as { document: never }).document;
let picker: Picker | null = null;
let clock = 0;

/** Desk: a desktop window under the wide stage. The sizes are GD55's and a phone's. */
const WINDOWS = { wide: [1440, 900], desk: [1024, 700], phone: [390, 844] } as const;
export type Stage = keyof typeof WINDOWS;
export const DESKTOP = ["desk", "wide"] as const;

beforeEach(() => {
  Object.assign(idb, { store: new Map(), abort: false, writes: 0 });
  turn = Promise.resolve();
  picker = null;
  vi.stubGlobal("indexedDB", indexedDb);
  // The hub, after a replace, reads its team names' size.
  vi.stubGlobal("getComputedStyle", () => ({ fontSize: "40px", position: "" }));
  vi.stubGlobal("navigator", { userAgent: "Chrome", maxTouchPoints: 0 });
  // Each press is a second after the last, so none counts as the key that closed the picker.
  vi.spyOn(performance, "now").mockImplementation(() => clock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function installPage(w: number, h: number): void {
  installFakeDom(w, h);
  Object.assign(page(), {
    documentElement: new PageEl("html"),
    body: { append: () => undefined },
    createElementNS: (_n: string, t: string) => new PageEl(t),
    createElement: (t: string) => {
      const el = new PageEl(t);
      if (t === "input") picker = Object.assign(el, { value: "", files: [], click: () => undefined }) as unknown as Picker;
      return el;
    },
  });
  Object.assign((globalThis as unknown as { window: object }).window, { addEventListener: () => undefined });
}

const tick = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Until the worker, the store and the hashes have answered. */
export const settle = async (): Promise<void> => {
  for (let i = 0; i < 12; i++) await tick(1);
};

export async function app(stage: Stage) {
  const [width, height] = WINDOWS[stage];
  installPage(width, height);
  const g = simGame(41);
  const hh = appHarness({ matchup: g.matchup, human: g.human });
  const w = new BackupWorker();
  const s = {
    hold: null as null | ((req: FranchiseRequest) => boolean),
    held: [] as { id: number; req: FranchiseRequest }[],
    /** Changes a reply on its way back. */
    reply: (_req: FranchiseRequest, res: FranchiseReply): FranchiseReply => res,
  };
  const answer = (id: number, req: FranchiseRequest): void => void hh.call("onWorker", { t: "franchise", id, res: s.reply(req, w.ask(req)) });
  const menu = new PageEl("section");
  Object.assign((hh.app as unknown as { root: object }).root, { menu });
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    storage: true,
    hasSave: false,
    checking: true,
    clicks: new ClickPicker(),
    screenTrail: new FocusTrail(),
    client: {
      send: (m: { t: string; id: number; req: FranchiseRequest }) => {
        if (m.t !== "franchise") return;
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
    layoutModeNow: stage === "phone" ? "stacked" : "desktop",
    // The menu only: the field and the parts of render() that lay out a game need a real page.
    render: () => void hh.call("renderMenu"),
    drawMenuArt: () => undefined,
    drawMenuField: () => undefined,
  });
  hh.call("applyStage");
  expect(page().documentElement.getAttribute("data-stage")).toBe(stage === "phone" ? null : stage);
  await hh.call("checkSaves");
  await settle();
  const rows = (): FakeEl[] => menu.querySelectorAll(".rows button");
  const label = (el: FakeEl | undefined): string | undefined => el?.querySelector(".label")?.textContent;
  const a = {
    hh,
    w,
    s,
    answer,
    menu,
    frame: (): FakeEl => menu.elements[0] as FakeEl,
    top: () => (hh.app["stack"] as { id: string }[]).at(-1)?.id,
    rows,
    /** "key label" of every row. */
    list: () => rows().map((r) => `${r.getAttribute("data-key")} ${label(r)}`),
    at: () => label(rows().find((r) => r.classList.contains("hl"))),
    focused: () => label(rows().find((r) => r === page().activeElement)),
    status: () => menu.querySelector(".status")?.textContent ?? "",
    /** The title column, as tall as its window or with 900 px of text in 400 px. */
    column: (over = false): PageEl => {
      const c = menu.querySelector(".sf-head") as PageEl;
      return Object.assign(c, { clientHeight: 400, scrollHeight: over ? 900 : 400 });
    },
    /** True when the App took the key, so a browser does nothing more with it. */
    key: (key: string, repeat = false): boolean => {
      if (!repeat) clock += 1000;
      let stopped = false;
      hh.call("onKey", { key, repeat, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => void (stopped = true), stopPropagation: () => undefined, target: page().activeElement ?? menu });
      return stopped;
    },
    row: (name: string): FakeEl => {
      const r = rows().find((x) => label(x) === name);
      if (r === undefined) throw new Error(`no row "${name}" on ${a.top()}: ${a.list().join(", ")}`);
      return r;
    },
    go: async (name: string): Promise<void> => {
      const r = a.row(name);
      a.key(r.getAttribute("data-key") === "Esc" ? "Escape" : (r.getAttribute("data-key") as string));
      await settle();
    },
    /** The mouse over a row: a real move over it, a click on it, or a row drawn under it while it rests. */
    move: (name: string): void => a.row(name).fire("pointermove", { pointerType: "mouse", movementX: 4, movementY: 2, clientX: 700, clientY: 300 }),
    click: async (name: string): Promise<void> => {
      a.move(name);
      const el = a.row(name);
      Object.assign(page(), { elementFromPoint: () => el });
      const e = { target: el, button: 0, pointerType: "mouse", clientX: 700, clientY: 300, pointerId: 1, preventDefault: () => undefined };
      hh.call("onRowPointerDown", e);
      hh.call("onRowPointerUp", e);
      await settle();
    },
    rest: (name: string): void => {
      a.row(name).fire("mouseenter");
      a.row(name).fire("pointermove", { pointerType: "mouse", movementX: 0, movementY: 0, clientX: 700, clientY: 300 });
    },
    load: async (text: string): Promise<void> => {
      await a.go("Load a backup");
      await a.choose(text);
    },
    choose: async (text: string): Promise<void> => {
      const i = picker as Picker;
      i.value = "C:\\fakepath\\backup.json";
      i.files = [{ size: text.length, text: () => Promise.resolve(text) }];
      i.fire("change");
      await settle();
    },
    /** Tab from the rows to the title column. */
    tabToColumn: (over = false): PageEl => {
      a.key("Tab");
      const c = a.column(over);
      c.focus();
      return c;
    },
  };
  return a;
}
export type App = Awaited<ReturnType<typeof app>>;

// ---------------------------------------------------------------- the franchises

export const AT = { early: "2026-12-26T14:30:00.000Z", late: "2027-01-03T21:12:00.000Z" };
export const store = (save: unknown, writtenAt: string = AT.early): void => void idb.store.set("franchise", structuredClone({ writtenAt, save }));
export const bytes = (): string => JSON.stringify(idb.store.get("franchise")) ?? "none";
export const file = (save: unknown): string => wrap(JSON.stringify(save), { savedAt: AT.early });

export let week3: FranchiseState;
export let week5: FranchiseState;
/** Week 3 with its game under way. */
export let playing: FranchiseState;

beforeAll(() => {
  const w = new BackupWorker();
  w.want({ op: "create", seed: 2026, userTeam: "T07", draftSlot: 7, standouts: true, closeCalls: true }, "opened");
  w.want({ op: "setAutoDraft", on: true }, "draft");
  w.want({ op: "runDraft" }, "draft");
  for (let i = 0; i < 2; i++) w.want({ op: "simWeek", includeUser: true }, "sim");
  week3 = w.save();
  for (let i = 0; i < 2; i++) w.want({ op: "simWeek", includeUser: true }, "sim");
  week5 = w.save();
  const p = new BackupWorker();
  p.want({ op: "load", save: week3 }, "opened");
  p.play(10);
  playing = p.save();
});
export const nick = (): string => (week5.teams.find((t) => t.id === "T07") as { nickname: string }).nickname;

/** F2 with `here` stored and open. */
export async function f2(stage: Stage, here: unknown = week5): Promise<App> {
  store(here);
  const a = await app(stage);
  a.w.want({ op: "load", save: here as FranchiseState }, "opened");
  a.key("3");
  await settle();
  expect(a.top()).toBe("franchise");
  return a;
}
export async function backUp(stage: Stage, here: FranchiseState = week5): Promise<App> {
  const a = await f2(stage, here);
  await a.go("Back up to a file");
  expect(a.top()).toBe("backup");
  return a;
}
export async function confirm(stage: Stage, save: FranchiseState = week3, here: FranchiseState = week5): Promise<App> {
  const a = await f2(stage, here);
  await a.load(file(save));
  expect(a.top()).toBe("loadConfirm");
  return a;
}
/** Every line there is: a game in the file, and a file another version made. */
export async function longest(stage: Stage): Promise<App> {
  const a = await f2(stage);
  a.s.reply = (_req, res) => (res.op === "saveChecked" && res.ok ? { ...res, facts: { ...res.facts, warnings: ["x"] as unknown as SaveFacts["warnings"] } } : res);
  await a.load(file(playing));
  expect(a.top()).toBe("loadConfirm");
  return a;
}
/** Load confirm with no franchise here: F3's Load a backup. */
export async function nothingHere(stage: Stage): Promise<App> {
  const a = await app(stage);
  a.key("3");
  await settle();
  await a.load(file(week3));
  expect(a.top()).toBe("loadConfirm");
  return a;
}

const src = join(import.meta.dirname, "../src");
export const gameDay = readFileSync(join(src, "game-day.css"), "utf8");
export const styles = readFileSync(join(src, "styles.css"), "utf8");

/** css-cascade.ts reads one file, and no bare [attr], `:not(.a *)`, or cqw: both sheets, with those written so it can. */
export async function stageCascade(): Promise<typeof Cascade> {
  const dir = mkdtempSync(join(tmpdir(), "backup-stage-"));
  const both = join(dir, "both.css");
  const plain = (css: string): string => css.replaceAll("html[data-stage]", 'html[data-staged="yes"]').replaceAll(":not(.clip-sheet *)", ":not(.in-clip-sheet)").replace(/([\d.]+)cqw/g, "calc($1 * var(--cqw))");
  writeFileSync(both, `${plain(styles)}\n${plain(gameDay)}`);
  vi.stubEnv("PHONE_MENUS_CSS", both);
  try {
    return await import("./css-cascade");
  } finally {
    vi.unstubAllEnvs();
    rmSync(dir, { recursive: true, force: true });
  }
}
