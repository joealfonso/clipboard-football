// Spec-derived tests for M4 milestone H, H7 (docs/specs/m4-franchise-core.md: "The franchise save
// lives in its own IndexedDB record, apart from the single-game autosave"; H7: "The franchise save
// and the single-game autosave do not overwrite each other"). No existing app test stands in for
// IndexedDB, and adding a dependency needs the lead, so this file has a small in-memory stand-in
// with the parts of the API ui/storage.ts calls (open with an upgrade, one object store, get, put,
// delete, count; values stored as structured clones, every request answered asynchronously).

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteFranchiseSave, deleteSave, readFranchiseSave, readSave, setSaveAside, storageAvailable, writeFranchiseSave, writeSave } from "../src/ui/storage";

type Handler = (() => void) | null;
interface FakeRequest<T> {
  result: T;
  error: Error | null;
  onsuccess: Handler;
  onerror: Handler;
}

class FakeIdb {
  /** db name -> store name -> key -> value */
  readonly dbs = new Map<string, Map<string, Map<IDBValidKey, unknown>>>();

  private answer<T>(f: () => T): FakeRequest<T> {
    const req: FakeRequest<T> = { result: undefined as T, error: null, onsuccess: null, onerror: null };
    setTimeout(() => {
      try {
        req.result = f();
        req.onsuccess?.();
      } catch (e) {
        req.error = e as Error;
        req.onerror?.();
      }
    }, 0);
    return req;
  }

  open(name: string): unknown {
    const isNew = !this.dbs.has(name);
    const stores = this.dbs.get(name) ?? new Map<string, Map<IDBValidKey, unknown>>();
    this.dbs.set(name, stores);
    const db = {
      createObjectStore: (s: string) => {
        stores.set(s, new Map());
      },
      transaction: (s: string) => {
        const store = stores.get(s);
        if (store === undefined) throw new Error(`no store ${s}`);
        return {
          objectStore: () => ({
            get: (k: IDBValidKey) => this.answer(() => structuredClone(store.get(k))),
            put: (v: unknown, k: IDBValidKey) => this.answer(() => (store.set(k, structuredClone(v)), k)),
            delete: (k: IDBValidKey) => this.answer(() => void store.delete(k)),
            count: () => this.answer(() => store.size),
          }),
        };
      },
      close: () => {},
    };
    const req: FakeRequest<unknown> & { onupgradeneeded: Handler; onblocked: Handler } = { result: db, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null };
    setTimeout(() => {
      if (isNew) req.onupgradeneeded?.();
      req.onsuccess?.();
    }, 0);
    return req;
  }

  /** Every key in every store, for checking nothing else was written. */
  keys(): string[] {
    return [...this.dbs.values()].flatMap((stores) => [...stores.values()].flatMap((s) => [...s.keys()].map(String))).sort();
  }
}

let idb: FakeIdb;
beforeEach(() => {
  idb = new FakeIdb();
  vi.stubGlobal("indexedDB", idb);
});
afterEach(() => vi.unstubAllGlobals());

const GAME = { schemaVersion: 2, seed: 41, log: [{ seq: 1, path: ["receive"] }] };
const FRANCHISE = { schemaVersion: 1, seed: 7601, phase: "regularSeason", settings: { userTeam: "T05" } };
const AT = new Date("2026-11-29T12:00:00.000Z");

describe("H7: the franchise record and the single-game autosave never overwrite each other", () => {
  it("the stand-in works: storage is available and a save reads back", async () => {
    expect(await storageAvailable()).toBe(true);
    await writeSave(GAME);
    expect(await readSave()).toEqual(GAME);
  });

  it("written in either order, both read back unchanged", async () => {
    await writeSave(GAME);
    await writeFranchiseSave(FRANCHISE, AT);
    expect(await readSave()).toEqual(GAME);
    expect(await readFranchiseSave()).toEqual({ writtenAt: AT.toISOString(), save: FRANCHISE });
    const idb2 = new FakeIdb();
    vi.stubGlobal("indexedDB", idb2);
    await writeFranchiseSave(FRANCHISE, AT);
    await writeSave(GAME);
    expect(await readSave()).toEqual(GAME);
    expect(await readFranchiseSave()).toEqual({ writtenAt: AT.toISOString(), save: FRANCHISE });
    expect(idb2.keys()).toHaveLength(2);
  });

  it("rewriting one leaves the other", async () => {
    await writeSave(GAME);
    await writeFranchiseSave(FRANCHISE, AT);
    const later = new Date("2026-11-30T08:00:00.000Z");
    const next = { ...FRANCHISE, phase: "playoffs" };
    await writeFranchiseSave(next, later);
    expect(await readSave()).toEqual(GAME);
    expect(await readFranchiseSave()).toEqual({ writtenAt: later.toISOString(), save: next });
    const game2 = { ...GAME, seed: 42 };
    await writeSave(game2);
    expect(await readFranchiseSave()).toEqual({ writtenAt: later.toISOString(), save: next });
    expect(await readSave()).toEqual(game2);
  });

  it("deleting one leaves the other", async () => {
    await writeSave(GAME);
    await writeFranchiseSave(FRANCHISE, AT);
    await deleteSave();
    expect(await readSave()).toBeUndefined();
    expect(await readFranchiseSave()).toEqual({ writtenAt: AT.toISOString(), save: FRANCHISE });
    await writeSave(GAME);
    await deleteFranchiseSave();
    expect(await readFranchiseSave()).toBeUndefined();
    expect(await readSave()).toEqual(GAME);
  });

  it("setting the single-game save aside leaves the franchise record where it was", async () => {
    await writeSave(GAME);
    await writeFranchiseSave(FRANCHISE, AT);
    const key = await setSaveAside(new Date("2026-11-29T13:00:00.000Z"));
    expect(key).not.toBeNull();
    expect(await readSave()).toBeUndefined();
    expect(await readFranchiseSave()).toEqual({ writtenAt: AT.toISOString(), save: FRANCHISE });
    expect(idb.keys()).toHaveLength(2);
  });

  it("the time lives in the record, never in the state (H3)", async () => {
    await writeFranchiseSave(FRANCHISE, AT);
    const r = await readFranchiseSave();
    expect(r?.save).toEqual(FRANCHISE);
    expect(JSON.stringify(r?.save)).not.toContain("2026-11-29T");
  });

  it("with neither written, both read as absent", async () => {
    expect(await readSave()).toBeUndefined();
    expect(await readFranchiseSave()).toBeUndefined();
  });
});
