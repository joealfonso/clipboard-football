// Asking the browser to keep saves (Joseph, 2026-12-25, second season plan decision 11): once a
// franchise has been saved, never again after a no, and never in the way
// of the save. When the app asks is in persistent-saves-app.spec.test.ts.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const REFUSED = "clipboard-football.keepSavesRefused";
const SAVE = { schemaVersion: 1, seed: 7601 };

/** Records under their keys. */
let records: Map<string, unknown>;
let local: Map<string, string>;

function request(f: () => unknown): Record<string, unknown> {
  const req: Record<string, unknown> = {};
  setTimeout(() => {
    try {
      req.result = f();
      (req.onsuccess as () => void)();
    } catch (e) {
      req.error = e;
      (req.onerror as () => void)();
    }
  }, 0);
  return req;
}

beforeEach(() => {
  records = new Map();
  local = new Map();
  const store = {
    get: (k: string) => request(() => records.get(k)),
    put: (v: unknown, k: string) =>
      request(() => {
        records.set(k, v);
        return k;
      }),
  };
  const db = { transaction: () => ({ objectStore: () => store }), close: () => {} };
  vi.stubGlobal("indexedDB", { open: () => request(() => db) });
  vi.stubGlobal("localStorage", { getItem: (k: string) => local.get(k) ?? null, setItem: (k: string, v: string) => void local.set(k, v) });
});
afterEach(() => vi.unstubAllGlobals());

/** The storage module as a freshly loaded page has it; `save` is what the app does outside a game. */
async function newPage() {
  vi.resetModules();
  const m = await import("../src/ui/storage");
  const save = async (): Promise<void> => {
    await m.writeFranchiseSave(SAVE);
    void m.askToKeepSaves();
  };
  return { ...m, save };
}

function browser(persisted: () => unknown, persist: () => unknown) {
  const storage = { persisted: vi.fn(persisted), persist: vi.fn(persist) };
  vi.stubGlobal("navigator", { storage });
  return storage;
}

const settle = () => new Promise((r) => setTimeout(r, 5));

async function saveOnNewPage(): Promise<void> {
  const page = await newPage();
  await page.save();
  await settle();
  expect((await page.readFranchiseSave())?.save).toEqual(SAVE);
}

describe("asking the browser to keep saves", () => {
  it("granted: asked once, after the save is stored, and no refusal is kept", async () => {
    let storedWhenAsked = false;
    const b = browser(
      () => Promise.resolve(false),
      () => {
        storedWhenAsked = records.has("franchise");
        return Promise.resolve(true);
      },
    );
    const page = await newPage();
    await Promise.all([page.save(), page.save()]);
    await page.save();
    await settle();
    expect(b.persist).toHaveBeenCalledTimes(1);
    expect(storedWhenAsked).toBe(true);
    expect(local.has(REFUSED)).toBe(false);
  });

  it("refused: not asked again, on this page or a later one", async () => {
    const b = browser(() => Promise.resolve(false), () => Promise.resolve(false));
    await saveOnNewPage();
    await saveOnNewPage();
    expect(b.persist).toHaveBeenCalledTimes(1);
    expect(local.get(REFUSED)).toBe("1");
  });

  it("already persisted: not asked", async () => {
    const b = browser(() => Promise.resolve(true), () => Promise.resolve(true));
    await saveOnNewPage();
    expect(b.persisted).toHaveBeenCalledTimes(1);
    expect(b.persist).not.toHaveBeenCalled();
  });

  it.each([
    ["no navigator", undefined],
    ["no navigator.storage", {}],
    ["no persist or persisted", { storage: {} }],
  ])("API missing (%s): the save works as before", async (_name, nav) => {
    vi.stubGlobal("navigator", nav);
    await saveOnNewPage();
    expect(local.has(REFUSED)).toBe(false);
  });

  const boom = () => {
    throw new Error("SecurityError");
  };
  const reject = () => Promise.reject(new Error("SecurityError"));
  const no = () => Promise.resolve(false);
  it.each([
    ["persisted throws", boom, no],
    ["persisted rejects", reject, no],
    ["persist throws", no, boom],
    ["persist rejects", no, reject],
  ])("API throwing (%s): the save works, and an error is not kept as a no", async (_name, persisted, persist) => {
    browser(persisted, persist);
    await saveOnNewPage();
    expect(local.has(REFUSED)).toBe(false);
  });

  it("blocked localStorage: the save works", async () => {
    browser(no, no);
    vi.stubGlobal("localStorage", { getItem: boom, setItem: boom });
    await saveOnNewPage();
  });

  it("a refusal that can't be stored: the save works", async () => {
    const b = browser(no, no);
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: boom });
    await saveOnNewPage();
    expect(b.persist).toHaveBeenCalledTimes(1);
  });

  it("a popup nobody has answered doesn't hold up the save", async () => {
    const b = browser(no, () => new Promise(() => {}));
    await saveOnNewPage();
    expect(b.persist).toHaveBeenCalledTimes(1);
  });
});
