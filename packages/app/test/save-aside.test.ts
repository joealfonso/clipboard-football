// "Start a new game" over a save that can't be resumed promises to keep the old one
// (docs/DECISIONS.md, Save fixes): when the copy fails, no game starts and the old save stays.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

const store = vi.hoisted(() => ({ aside: (): Promise<string | null> => Promise.resolve(null) }));
vi.mock("../src/ui/storage", async (original) => ({ ...(await original<typeof import("../src/ui/storage")>()), setSaveAside: () => store.aside() }));

beforeEach(() => installFakeDom());

/** Row 1 pressed on the save error screen, and the copy answered. */
async function startNew() {
  const game = simGame(41);
  const hh = appHarness({ matchup: game.matchup, human: game.human });
  const sent: { t: string }[] = [];
  Object.assign(hh.app, { game: null, stack: [{ id: "title" }, { id: "saveError", reason: "damaged" }], hasSave: true, status: "", client: { send: (m: never) => void sent.push(m) }, render: () => undefined, renderStatus: () => undefined });
  hh.call("pick", "1");
  await new Promise((r) => setTimeout(r, 0));
  return { app: hh.app, sent: sent.map((m) => m.t), top: (hh.app["stack"] as { id: string }[]).at(-1)?.id };
}

describe("Start a new game on the save error screen", () => {
  it("the copy failed: no game starts, the screen stays and says so, and the save still counts", async () => {
    store.aside = () => Promise.reject(new Error("full"));
    const a = await startNew();
    expect(a.sent).toEqual([]);
    expect(a.top).toBe("saveError");
    expect(a.app["hasSave"]).toBe(true);
    expect(a.app["status"]).toBe("Couldn't keep your old save, so no new game was started. It's still here.");
  });

  it("the copy worked: the new game starts and the old save is said to be kept", async () => {
    store.aside = () => Promise.resolve("set-aside-x");
    const a = await startNew();
    expect(a.sent).toEqual(["newGame"]);
    expect(a.app["status"]).toBe("Your old save is kept.");
  });
});

describe("the save error screen opens", () => {
  it("on Start a new game, not on Delete save, whatever row Continue was on", () => {
    const game = simGame(41);
    const hh = appHarness({ matchup: game.matchup, human: game.human });
    Object.assign(hh.app, { game: null, stack: [{ id: "title" }], highlight: 1, render: () => undefined });
    hh.call("onWorker", { t: "saveError", reason: "damaged" });
    const rows = hh.call<{ rows: { action: string }[] }>("screenModel").rows;
    expect(rows[hh.app["highlight"] as number]?.action).toBe("newGameAside");
  });
});
