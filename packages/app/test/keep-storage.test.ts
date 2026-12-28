// Asking the browser to keep the saves (docs/specs/m2-phone-polish.md B2, PP9): the asking itself,
// then the app's three call sites, with `navigator.storage` and the save writes stubbed.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

const writes = vi.hoisted(() => ({ fail: false }));
vi.mock("../src/ui/storage", async (original) => {
  const write = (): Promise<void> => (writes.fail ? Promise.reject(new Error("full")) : Promise.resolve());
  return { ...(await original<typeof import("../src/ui/storage")>()), writeSave: write, writeFranchiseSave: write };
});

const CHROME = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const FIREFOX = "Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0";
const FIREFOX_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/140.0 Mobile/15E148 Safari/605.1.15";

function browser(userAgent: string, o: { already?: boolean; answer?: () => Promise<boolean> } = {}) {
  const persisted = vi.fn(() => Promise.resolve(o.already ?? false));
  const persist = vi.fn(o.answer ?? (() => Promise.resolve(true)));
  vi.stubGlobal("navigator", { userAgent, storage: { persisted, persist } });
  return { persisted, persist };
}
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  // A new page life: the module's once-only flags start over.
  vi.resetModules();
  writes.fail = false;
});
afterEach(() => vi.unstubAllGlobals());

describe("PP9: asking", () => {
  it("asks after the first stored save, once per page life", async () => {
    const b = browser(CHROME);
    const k = await import("../src/ui/keepStorage");
    k.noteSaveStored();
    k.noteSaveStored();
    await settle();
    k.noteSaveStored();
    k.noteGameFinished();
    await settle();
    expect(b.persist).toHaveBeenCalledTimes(1);
  });

  it("doesn't ask when the browser already keeps the saves", async () => {
    const b = browser(CHROME, { already: true });
    const k = await import("../src/ui/keepStorage");
    k.noteSaveStored();
    await settle();
    expect(b.persisted).toHaveBeenCalledTimes(1);
    expect(b.persist).not.toHaveBeenCalled();
  });

  it("Firefox, which shows a popup, waits for a finished game", async () => {
    const b = browser(FIREFOX);
    const k = await import("../src/ui/keepStorage");
    k.noteSaveStored();
    await settle();
    expect(b.persisted).not.toHaveBeenCalled();
    k.noteGameFinished();
    await settle();
    expect(b.persist).toHaveBeenCalledTimes(1);
  });

  it("Firefox on iPhone is Safari underneath: no popup, no wait", async () => {
    const b = browser(FIREFOX_IPHONE);
    const k = await import("../src/ui/keepStorage");
    k.noteSaveStored();
    await settle();
    expect(b.persist).toHaveBeenCalledTimes(1);
  });

  it("a finished game with nothing stored asks for nothing", async () => {
    const b = browser(CHROME);
    const k = await import("../src/ui/keepStorage");
    k.noteGameFinished();
    await settle();
    expect(b.persisted).not.toHaveBeenCalled();
  });

  it("a refusal, an error or a missing API is silent", async () => {
    for (const answer of [() => Promise.resolve(false), () => Promise.reject(new Error("no"))]) {
      vi.resetModules();
      const b = browser(CHROME, { answer });
      const k = await import("../src/ui/keepStorage");
      k.noteSaveStored();
      await settle();
      expect(b.persist).toHaveBeenCalledTimes(1);
    }
    for (const nav of [{ userAgent: CHROME }, { userAgent: CHROME, storage: {} }, undefined]) {
      vi.resetModules();
      vi.stubGlobal("navigator", nav);
      const k = await import("../src/ui/keepStorage");
      expect(() => {
        k.noteSaveStored();
        k.noteGameFinished();
      }).not.toThrow();
      await settle();
    }
  });
});

describe("PP9: where the app asks", () => {
  async function app() {
    // Built from the same fresh modules as this page life's keepStorage.
    const dom = (await import("./fake-dom")) as { appHarness: typeof appHarness; installFakeDom: typeof installFakeDom };
    const g = simGame(1, "away");
    dom.installFakeDom();
    const hh = dom.appHarness({ matchup: g.matchup, human: g.human, events: g.events });
    Object.assign(hh.app, { storage: true, hasSave: true, storageWarning: null, render: () => undefined, renderStatus: () => undefined, client: { send: () => undefined } });
    return hh;
  }

  it("a stored quick save asks; a failed one doesn't", async () => {
    const b = browser(CHROME);
    const a = await app();
    writes.fail = true;
    a.call("persist", { seed: 1 });
    await settle();
    expect(b.persisted).not.toHaveBeenCalled();
    writes.fail = false;
    a.call("persist", { seed: 1 });
    await settle();
    expect(b.persist).toHaveBeenCalledTimes(1);
  });

  it("a stored franchise save asks, and its own follow-up still runs", async () => {
    const b = browser(CHROME);
    const a = await app();
    const written = vi.fn();
    a.call("storeFranchise", { seed: 1 }, undefined, written);
    await settle();
    expect(b.persist).toHaveBeenCalledTimes(1);
    expect(written).toHaveBeenCalledTimes(1);
  });

  it("on Firefox the Final screen asks, not the plays before it", async () => {
    const b = browser(FIREFOX);
    const a = await app();
    const g = simGame(1, "away");
    a.call("persist", { seed: 1 });
    await settle();
    expect(b.persisted).not.toHaveBeenCalled();
    await a.call<Promise<void>>("onStep", { t: "step", matchup: g.matchup, human: g.human, events: [], request: null, state: g.state, save: null, resumed: false, drive: null });
    await settle();
    expect((a.app["stack"] as { id: string }[]).at(-1)?.id).toBe("end");
    expect(b.persist).toHaveBeenCalledTimes(1);
  });
});
