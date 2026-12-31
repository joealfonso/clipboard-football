// Independent tests for the browser's and phone's Back (docs/specs/m2-close-and-back.md, "Browser and
// phone Back"): CB11 to CB17. The real App runs on a session history of its own (close-back-support.ts),
// played both as a plain browser and as Chrome's button, which skips entries added without a touch since
// the last Back. Written from the spec, not from the build.

import { afterEach, describe, expect, it, vi } from "vitest";
import type { FromWorker } from "../src/engine/protocol";
import { wrap } from "./backup-support";
import { at, DRAFT, GAME, HALFTIME, HUB, inSeason, MENU, PHONE, PLAYED, type Browser, type Start } from "./close-back-support";

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => void vi.unstubAllGlobals());

const BROWSERS = [
  ["a plain Back", false],
  ["Chrome's Back, which skips entries added without a touch", true],
] as const;
const FRANCHISE: Start = { ...MENU, saves: inSeason };

/** Rule 2 and rule 3, as they stand after anything he does. */
const sound = (b: Browser): void => {
  expect(b.tab.held, `entries held on ${b.ids}`).toBeLessThanOrEqual(b.allowed());
  expect(b.tab.unasked, "entries added with no touch since the last Back").toBe(0);
};
/** Back with no touch between, until the site is left: the screens on the way. */
const backs = async (b: Browser, most: number): Promise<string[]> => {
  const seen: string[] = [];
  while (!b.tab.left && seen.length < most) {
    await b.back();
    seen.push(b.tab.left ? "left the site" : b.ids);
  }
  return seen;
};

describe.each(BROWSERS)("CB11, CB12: %s, several times with no touch between", (_n, skips) => {
  it("the main menu's Back leaves the site at once", async () => {
    const b = await at(MENU, { size: PHONE, skips });
    expect(await backs(b, 3)).toEqual(["left the site"]);
  });

  it("Settings, Game pace: Settings, the main menu, then out", async () => {
    const b = await at(MENU, { size: PHONE, skips });
    await b.key("4", "5");
    expect(b.ids).toBe("title > settings > gamePace");
    sound(b);
    expect(await backs(b, 5)).toEqual(["title > settings", "title", "left the site"]);
    expect(b.tab.unasked).toBe(0);
  });

  it("the same by touch", async () => {
    const b = await at(MENU, { size: PHONE, skips });
    await b.tap(b.button("Settings"));
    await b.tap(b.button("Game pace"));
    expect(b.ids).toBe("title > settings > gamePace");
    expect(await backs(b, 5)).toEqual(["title > settings", "title", "left the site"]);
  });

  it("franchise entry, New franchise, Pick your team", async () => {
    const b = await at(FRANCHISE, { size: PHONE, skips });
    await b.key("3", "2", "1", "1");
    expect(b.ids).toBe("title > franchise > franchiseNew > franchiseTeam");
    sound(b);
    expect(await backs(b, 6)).toEqual(["title > franchise > franchiseNew", "title > franchise", "title", "left the site"]);
  });

  it("hub, League, roster, player card: down to the hub, and further Backs end by leaving", async () => {
    const b = await at(HUB, { size: PHONE, skips });
    await b.key("4", "4", "Enter", "Enter");
    expect(b.ids).toBe("title > hub > league > fRoster > fCard");
    sound(b);
    const seen = await backs(b, 8);
    expect(seen.slice(0, 3)).toEqual(["title > hub > league > fRoster", "title > hub > league", "title > hub"]);
    expect(seen.at(-1), "rule 8: Backs in a row always end by leaving").toBe("left the site");
  });

  it("a call screen: Pause, then the call screen, and the game is still there", async () => {
    const b = await at(GAME, { size: PHONE, skips });
    sound(b);
    await b.back();
    expect(b.ids).toBe("game > pause");
    await b.back();
    expect([b.ids, b.call, b.tab.left]).toEqual(["game", 1, false]);
  });

  it("the third call screen: one screen a Back, then Pause", async () => {
    const b = await at(GAME, { size: PHONE, skips });
    await b.key("1");
    await b.key("1");
    const deep = b.call;
    expect(deep).toBeGreaterThanOrEqual(2);
    sound(b);
    for (let n = deep - 1; n >= 1; n--) {
      await b.back();
      expect([b.ids, b.call]).toEqual(["game", n]);
    }
    expect(b.tab.left).toBe(false);
  });
});

describe("CB13: entries never pile up", () => {
  it.each(["Close", "Esc", "Back"] as const)("Settings opened and closed 20 times by %s", async (how) => {
    const b = await at(MENU, { size: PHONE });
    for (let i = 0; i < 20; i++) {
      await b.key("4");
      expect(b.ids).toBe("title > settings");
      expect(b.tab.held, "one entry for Settings").toBe(1);
      sound(b);
      await b.leave(how);
      expect(b.ids).toBe("title");
      expect(b.tab.held, "none on the main menu").toBe(0);
    }
    expect(await backs(b, 3)).toEqual(["left the site"]);
  });

  it("a long evening in the franchise, every way out mixed", async () => {
    const b = await at(HUB, { size: PHONE });
    const ways = ["Close", "Back", "Esc"] as const;
    let n = 0;
    const out = async (): Promise<void> => {
      await b.leave(ways[n++ % 3] as "Close");
      sound(b);
    };
    for (let round = 0; round < 6; round++) {
      for (const open of [["4"], ["3", "Enter"], ["5", "Enter", "p"], ["Escape", "1", "5"], ["6"]]) {
        for (const k of open) {
          await b.key(k);
          sound(b);
        }
        for (let i = 0; b.ids !== "title > hub" && i < 6; i++) await out();
        expect(b.ids).toBe("title > hub");
        expect(b.tab.left).toBe(false);
      }
    }
  });

  it("a long game: menus, call screens and plays", async () => {
    const b = await at(GAME, { size: PHONE });
    const ways = ["Close", "Back", "Esc"] as const;
    for (let i = 0; i < 9; i++) {
      await b.key("Escape", "5");
      sound(b);
      await b.leave(ways[i % 3] as "Close");
      await b.leave(ways[(i + 1) % 3] as "Close");
      sound(b);
      expect(b.ids).toBe("game");
      await b.callPlay();
      sound(b);
      if (b.top.id !== "game") break;
    }
    expect(b.events).toBeGreaterThan(5);
  });
});

describe("CB14: Close and a tap at once on another row, before the browser reports the step", () => {
  it("on the main menu", async () => {
    const b = await at(MENU, { size: PHONE });
    await b.key("4");
    b.slow = true;
    // At once: the second tap is on a row, away from where Close was.
    b.wait();
    b.stopClock();
    b.touch(b.closeButton());
    await b.settle();
    expect(b.ids).toBe("title");
    b.touch(b.button("Controls"));
    await b.settle();
    expect(b.ids).toBe("title > controls");
    b.slow = false;
    await b.settle();
    expect(b.ids, "the step landing closes nothing").toBe("title > controls");
    sound(b);
    await b.back();
    expect([b.ids, b.tab.left]).toEqual(["title", false]);
    expect(await backs(b, 3)).toEqual(["left the site"]);
  });

  it("over a game: Pause closed, Pause opened again and Settings over it", async () => {
    const b = await at(GAME, { size: PHONE });
    await b.key("Escape", "5");
    b.slow = true;
    await b.close();
    expect(b.ids).toBe("game > pause");
    await b.close();
    expect(b.ids).toBe("game");
    await b.tap(b.button("Menu"));
    await b.tap(b.button("Controls"));
    expect(b.tab.steps, "the browser has still not reported the step").toHaveLength(1);
    b.slow = false;
    await b.settle();
    expect(b.ids).toBe("game > pause > controls");
    sound(b);
    await b.back();
    expect(b.ids).toBe("game > pause");
    await b.back();
    expect([b.ids, b.tab.left]).toEqual(["game", false]);
  });

  it("over a game, a double tap on Close: Settings closes, Pause stays, and one Back closes it", async () => {
    const b = await at(GAME, { size: PHONE });
    await b.key("Escape", "5");
    b.slow = true;
    b.wait();
    b.stopClock();
    b.touch(b.closeButton());
    await b.settle();
    b.touch(b.closeButton(), undefined, 2);
    await b.settle();
    expect(b.ids).toBe("game > pause");
    b.wait();
    b.slow = false;
    await b.settle();
    expect(b.ids).toBe("game > pause");
    sound(b);
    await b.back();
    expect([b.ids, b.tab.left]).toEqual(["game", false]);
  });
});

describe.each(BROWSERS)("CB15: Forward, with %s", (_n, skips) => {
  it.each(["Back", "Esc", "Close"] as const)("after Settings closed by %s, Forward changes nothing and the next Back leaves", async (how) => {
    const b = await at(MENU, { size: PHONE, skips });
    await b.key("4");
    await b.leave(how);
    const before = { ids: b.ids, ...b.where() };
    expect(b.tab.canForward, "there is an old entry to go forward to").toBe(true);
    await b.forward();
    expect({ ids: b.ids, ...b.where() }).toEqual(before);
    expect(await backs(b, 3)).toEqual(["left the site"]);
  });

  it("in a game: Forward after Back opens and closes nothing, and Back still works after a touch", async () => {
    const b = await at(GAME, { size: PHONE, skips });
    await b.key("Escape", "5");
    await b.back();
    const before = { ids: b.ids, ...b.where() };
    expect(before.ids).toBe("game > pause");
    await b.forward();
    expect({ ids: b.ids, ...b.where() }).toEqual(before);
    await b.key("ArrowDown");
    await b.back();
    expect([b.ids, b.tab.left]).toEqual(["game", false]);
  });
});

describe.each(BROWSERS)("CB16: a reload in Game pace, with %s", (_n, skips) => {
  it("shows the main menu, adds and steps nothing, and Settings then closes by Back", async () => {
    const b = await at(MENU, { size: PHONE, skips });
    await b.key("4", "5");
    const { pushes, asked } = b.tab;
    expect(pushes, "Settings and Game pace each have an entry").toBe(2);
    await b.load();
    expect(b.ids).toBe("title");
    expect([b.tab.pushes, b.tab.asked]).toEqual([pushes, asked]);
    await b.key("4");
    expect(b.tab.pushes, "the old entries are used first").toBe(pushes);
    await b.back();
    expect([b.ids, b.tab.left]).toEqual(["title", false]);
  });

  it.each([1, 2, 3, 4])("%i reloads, then the main menu's Back leaves in two presses at most", async (times) => {
    const b = await at(MENU, { size: PHONE, skips });
    for (let i = 0; i < times; i++) {
      await b.key("4", "5");
      expect(b.tab.held, "entries don't add up over reloads").toBeLessThanOrEqual(2);
      await b.load();
    }
    const seen = await backs(b, 6);
    expect(seen.at(-1)).toBe("left the site");
    expect(seen.length).toBeLessThanOrEqual(2);
  });
});

describe("CB17: Back in a game never loses the game", () => {
  it("Back after every touch, over and over, stays in the game", async () => {
    const b = await at(PLAYED, { size: PHONE });
    for (let i = 0; i < 12; i++) {
      await b.key(i % 2 === 0 ? "ArrowDown" : "ArrowUp");
      await b.back();
      expect(b.tab.left).toBe(false);
      expect(b.ids).toMatch(/^game( > pause)?$/);
      expect(b.app["game"]).not.toBeNull();
    }
  });

  it("Back over and over without a touch leaves at last, and the save is there to continue", async () => {
    const b = await at(PLAYED, { size: PHONE });
    const events = b.events;
    const seen = await backs(b, 6);
    expect(seen.at(-1)).toBe("left the site");
    expect(seen.length, "no trap, but not at the first press").toBeGreaterThan(1);
    // He comes back to the site.
    b.tab.left = false;
    await b.load();
    await b.key("2");
    await b.until("the game", () => b.call > 0);
    expect([b.ids, b.events]).toEqual(["game", events]);
  });

  it("Halftime: Pause, Halftime, never the last page", async () => {
    const b = await at(HALFTIME, { size: PHONE });
    await b.back();
    expect(b.ids).toBe("game > halftime > pause");
    await b.back();
    expect([b.ids, b.tab.left]).toEqual(["game > halftime", false]);
  });

  it("a play that failed: Back takes the main menu's way out, as Esc", async () => {
    const b = await at(GAME, { size: PHONE });
    b.worker.post({ t: "simError", error: { name: "Error", message: "x", seed: 1, playCount: 1 } } as FromWorker);
    await b.until("the error", () => b.top.id === "simError");
    await b.back();
    expect([b.ids, b.tab.left]).toEqual(["title", false]);
  });
});

describe.each(BROWSERS)("CB17: where Esc does nothing, repeated Backs leave, with %s", (_n, skips) => {
  /** The page's Backs change nothing on it until the one that leaves. */
  const leavesUnchanged = async (b: Browser): Promise<void> => {
    await b.esc();
    const before = { ids: b.ids, ...b.where() };
    for (let i = 0; i < 8 && !b.tab.left; i++) {
      await b.back();
      if (!b.tab.left) expect({ ids: b.ids, ...b.where() }).toEqual(before);
    }
    expect(b.tab.left).toBe(true);
  };

  it("auto-drafting", async () => {
    const b = await at(DRAFT, { size: PHONE, skips });
    await b.key("Escape", "2");
    b.worker.hold = (m) => m.t === "franchise" && m.req.op === "runDraft";
    await b.key("1");
    expect(b.text()).toMatch(/Auto-drafting your/);
    await leavesUnchanged(b);
  });

  it("Champions", async () => {
    const b = await at(HUB, { size: PHONE, skips });
    await b.put({ id: "champion" });
    await leavesUnchanged(b);
  });

  it("the window too small", async () => {
    const b = await at(GAME, { size: PHONE, skips });
    await b.resize([200, 200]);
    expect((b.app["layoutNow"] as { tooSmall: boolean }).tooSmall).toBe(true);
    await leavesUnchanged(b);
  });

  it("a page error counts as the main menu: one Back leaves", async () => {
    const b = await at(MENU, { size: PHONE, skips });
    await b.key("4", "5");
    b.worker.post({ t: "dataError", file: "rules.json", message: "x" } as FromWorker);
    await b.settle();
    expect(b.app["fatal"]).not.toBeNull();
    expect(await backs(b, 4)).toEqual(["left the site"]);
  });
});

describe("Trade while an answer is out: it stays and says so", () => {
  it.each(["Close", "Esc", "Back"] as const)("%s", async (how) => {
    const b = await at(HUB, { size: PHONE });
    await b.key("5", "Enter", "Enter", "Tab", "Enter");
    b.worker.hold = (m) => m.t === "franchise" && m.req.op === "proposeTrade";
    await b.key(" ");
    expect(b.worker.keeping, "the offer is with the other team").toBe(true);
    await b.leave(how);
    expect([b.ids, b.status, b.tab.left]).toEqual(["title > hub > trade", "Waiting for the answer...", false]);
    b.worker.release();
    await b.settle();
    expect(b.ids).toBe("title > hub > trade");
    // The answer is in: his next way out works again.
    await b.key("ArrowDown");
    await b.leave(how);
    expect([b.ids, b.tab.left]).toEqual(["title > hub", false]);
  });
});

describe("Franchise entry while a backup is being checked: the first press drops the check", () => {
  it.each(["Close", "Esc", "Back"] as const)("%s", async (how) => {
    const b = await at(FRANCHISE, { size: PHONE });
    await b.key("3", "4");
    b.worker.hold = (m) => m.t === "franchise" && m.req.op === "checkSave";
    b.choose(wrap(JSON.stringify((inSeason()["franchise"] as { save: unknown }).save)));
    for (let i = 0; i < 50 && !b.worker.keeping; i++) await b.settle();
    expect(b.worker.keeping, "the check is out").toBe(true);
    await b.leave(how);
    expect([b.ids, b.tab.left]).toEqual(["title > franchise", false]);
    b.worker.release();
    await b.settle();
    expect(b.ids, "the dropped check opens nothing").toBe("title > franchise");
    await b.key("ArrowDown");
    await b.leave(how);
    expect([b.ids, b.tab.left]).toEqual(["title", false]);
  });
});
