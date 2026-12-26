// A save the browser failed to read is not "no save" (docs/DECISIONS.md, Save fixes): the main menu
// says it couldn't check, and a franchise can't be started over one that may be there.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as S from "../src/ui/screens";
import { appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

const store = vi.hoisted(() => ({ game: undefined as unknown, franchise: undefined as unknown, fail: [] as string[], writes: 0 }));
vi.mock("../src/ui/storage", async (original) => {
  const read = (what: "game" | "franchise") => (): Promise<unknown> => (store.fail.includes(what) ? Promise.reject(new Error("read failed")) : Promise.resolve(store[what]));
  const write = (): Promise<void> => (store.writes++, Promise.resolve());
  return { ...(await original<typeof import("../src/ui/storage")>()), storageAvailable: () => Promise.resolve(true), readSave: read("game"), readFranchiseSave: read("franchise"), writeSave: write, writeFranchiseSave: write };
});

const FRANCHISE = { writtenAt: "2026-12-26T00:00:00.000Z", save: { seed: 7, phase: "draft", settings: { userTeam: "T07" }, teams: [] } };

beforeEach(() => {
  installFakeDom();
  Object.assign(store, { game: undefined, franchise: undefined, fail: [], writes: 0 });
});
afterEach(() => vi.unstubAllGlobals());

/** The app on the main menu after its startup check. */
async function menu() {
  const game = simGame(41);
  const hh = appHarness({ matchup: game.matchup, human: game.human });
  const sent: { t: string; req?: { op: string } }[] = [];
  Object.assign(hh.app, { game: null, stack: [{ id: "title" }], checking: true, client: { send: (m: never) => void sent.push(m) }, render: () => undefined, renderStatus: () => undefined, openOverlay: (o: unknown) => (hh.app["stack"] as unknown[]).push(o) });
  await hh.call("checkSaves");
  const rows = (): S.ScreenRow[] => (hh.call("screenModel") as S.ScreenModel).rows as S.ScreenRow[];
  const top = (): string => ((hh.app["stack"] as { id: string }[]).at(-1) as { id: string }).id;
  return { hh, sent, rows, top };
}

describe("a failed read at startup", () => {
  it("the franchise: its row is off with the reason, and pressing it starts nothing", async () => {
    store.franchise = FRANCHISE;
    store.fail = ["franchise"];
    const a = await menu();
    expect(a.rows()[2]).toMatchObject({ label: "Franchise", on: false, reason: S.SAVE_UNREAD });
    a.hh.call("pick", "3");
    expect(a.top()).toBe("title");
    expect(a.sent).toEqual([]);
    expect(store.writes).toBe(0);
  });

  it("the quick game: Continue says it couldn't check, Quick play says what it replaces, and the franchise still opens", async () => {
    store.game = { seed: 1 };
    store.franchise = FRANCHISE;
    store.fail = ["game"];
    const a = await menu();
    expect(a.rows()[0]).toMatchObject({ label: "Quick play", on: true, note: S.QUICK_PLAY_UNREAD_NOTE });
    expect(a.rows()[1]).toMatchObject({ label: "Continue", on: false, reason: S.SAVE_UNREAD });
    expect(a.rows()[2]).toMatchObject({ label: "Franchise", on: true });
  });

  it("a game saved after it turns Continue on", async () => {
    store.fail = ["game"];
    const a = await menu();
    a.hh.call("persist", { seed: 2 });
    await new Promise((r) => setTimeout(r, 0));
    expect(a.rows()[1]).toMatchObject({ label: "Continue", on: true });
  });
});

describe("a read that works", () => {
  it("nothing stored: Continue says so, and Franchise opens the setup", async () => {
    const a = await menu();
    expect(a.rows()[0]?.note).toBeUndefined();
    expect(a.rows()[1]).toMatchObject({ on: false, reason: "no saved game" });
    a.hh.call("pick", "3");
    expect(a.top()).toBe("franchiseNew");
  });

  it("a stored franchise opens its own screen", async () => {
    store.franchise = FRANCHISE;
    const a = await menu();
    a.hh.call("pick", "3");
    expect(a.top()).toBe("franchise");
  });
});
