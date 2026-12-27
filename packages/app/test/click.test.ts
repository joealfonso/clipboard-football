// Click to pick (Joseph: "don't require pressing enter to pick an option. a simple click should
// work"). A press and release on one row of one screen pick it through the same path as its key,
// even when the panel is rebuilt in between; an off row (Kick outside 4th down, Continue with no
// save) only gives its reason on a click, as on its key.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Catalog } from "@clipboard-football/shared";
import type { DecisionRequest } from "../src/engine/types";
import { ClickPicker, clickPicks, guardClicks } from "../src/ui/click";
import { openMenu, press, rows, type MenuData, type MenuKey, type MenuState } from "../src/ui/menu";
import { pickRow, settingsScreen, titleScreen, type ScreenModel } from "../src/ui/screens";
import { catalogLabels } from "../src/ui/text";
import { playGame } from "./support";

const catalog = JSON.parse(readFileSync(join(import.meta.dirname, "../../../data/calls/catalog.json"), "utf8")) as Catalog;
const data: MenuData = { catalog, labels: catalogLabels(catalog) };
const requests: DecisionRequest[] = playGame(21, "home").requests;
const offenseCall = (kickLegal: boolean): DecisionRequest => {
  const r = requests.find((x) => x.kind === "offenseCall" && x.screens[0]?.options.find((o) => o.id === "kick")?.legal === kickLegal);
  if (r === undefined) throw new Error(`no offense call with kick legal = ${String(kickLegal)}`);
  return r;
};

/** A plain click: press and release on the same row of the same screen. */
function click(p: ClickPicker<unknown>, key: string | null, screen: unknown): string | null {
  p.down(key, screen, 0);
  return p.up(key, screen, 0);
}

/** A click on an in-game menu, as the app does it: the key it yields goes through press(). */
function clickMenu(m: MenuState, key: MenuKey): ReturnType<typeof press> {
  const picked = click(new ClickPicker<unknown>(), key, m);
  return picked === null ? { menu: m, effect: { t: "none" } } : press(m, picked as MenuKey, data);
}

describe("press and release (ClickPicker)", () => {
  it("one click on a row picks it: no Enter, no second click", () => {
    const p = new ClickPicker<unknown>();
    const screen = {};
    expect(click(p, "3", screen)).toBe("3");
  });

  it("release over another row, off every row, or after a press off every row picks nothing", () => {
    const p = new ClickPicker<unknown>();
    const screen = {};
    p.down("1", screen, 0);
    expect(p.up("2", screen, 0)).toBeNull();
    p.down("1", screen, 0);
    expect(p.up(null, screen, 0)).toBeNull();
    p.down(null, screen, 0);
    expect(p.up("1", screen, 0)).toBeNull();
  });

  describe("a press's leftover click (a phone sends it after the release, to whatever is there by then)", () => {
    it("reaches nothing once the release picked a row, whether or not the screen changed", () => {
      for (const after of ["same", "next"] as const) {
        const p = new ClickPicker<unknown>();
        const screen = {};
        p.begin(screen);
        expect(click(p, "1", screen)).toBe("1");
        expect(p.eats(after === "same" ? screen : {}, 1), after).toBe(true);
      }
    });

    it("reaches nothing when the screen it lands on is not the one pressed, though no row was picked", () => {
      const p = new ClickPicker<unknown>();
      p.begin({});
      expect(p.eats({}, 1)).toBe(true);
    });

    it("a click pressed and released on one screen, off the rows, goes through: a team in the list, a table line", () => {
      const p = new ClickPicker<unknown>();
      const screen = {};
      p.begin(screen);
      expect(click(p, null, screen)).toBeNull();
      expect(p.eats(screen, 1)).toBe(false);
    });

    it("only one click is lost: the next press starts fresh", () => {
      const p = new ClickPicker<unknown>();
      const [a, b] = [{}, {}];
      p.begin(a);
      click(p, "1", a);
      expect(p.eats(b, 1)).toBe(true);
      p.begin(b);
      expect(p.eats(b, 1)).toBe(false);
    });

    it("a click no pointer made (Enter, Space, assistive tech) always goes through", () => {
      const p = new ClickPicker<unknown>();
      expect(p.eats({}, 1)).toBe(false);
      p.begin({});
      click(p, "1", {});
      expect(p.eats({}, 0)).toBe(false);
    });
  });

  it("a release on a different screen picks nothing, even over the same key", () => {
    const p = new ClickPicker<unknown>();
    p.down("1", { screen: "formation" }, 0);
    expect(p.up("1", { screen: "runOrPass" }, 0)).toBeNull();
  });

  it("only the primary button picks", () => {
    const p = new ClickPicker<unknown>();
    const screen = {};
    p.down("1", screen, 2);
    expect(p.up("1", screen, 2)).toBeNull();
    p.down("1", screen, 0);
    expect(p.up("1", screen, 1)).toBeNull();
  });

  it("a cancelled pointer picks nothing, and a release picks once", () => {
    const p = new ClickPicker<unknown>();
    const screen = {};
    p.down("1", screen, 0);
    p.cancel();
    expect(p.up("1", screen, 0)).toBeNull();
    expect(click(p, "1", screen)).toBe("1");
    expect(p.up("1", screen, 0)).toBeNull();
  });

  it("a click event picks only when no pointer made it: a late touch click on the next screen never picks a second row", () => {
    // Space on a focused row and assistive tech send a click with detail 0.
    expect(clickPicks(0)).toBe(true);
    // Mouse, touch and pen clicks (detail 1 and up) were already picked on pointer up.
    expect(clickPicks(1)).toBe(false);
    expect(clickPicks(2)).toBe(false);
  });

  it("a press with a modifier held (passed as no row) picks nothing", () => {
    const p = new ClickPicker<unknown>();
    const screen = {};
    p.down(null, screen, 0);
    expect(p.up("1", screen, 0)).toBeNull();
  });
});

describe("a click picks in the game menus", () => {
  it("a click on Formation opens the formations, as its key does", () => {
    const m = openMenu(offenseCall(false));
    const formation = rows(m, data).find((r) => r.option === "formation");
    expect(formation?.on).toBe(true);
    const viaClick = clickMenu(m, formation?.key as MenuKey);
    expect(viaClick).toEqual(press(m, formation?.key as MenuKey, data));
    expect(viaClick.menu.screens.length).toBe(2);
  });

  it("a click on a formation card, then Pass, then a play card submits the call", () => {
    let m = openMenu(offenseCall(false));
    const pickOption = (option: string): void => {
      const r = rows(m, data).find((x) => x.option === option);
      if (r === undefined) throw new Error(`no ${option} row`);
      const out = clickMenu(m, r.key);
      m = out.menu;
      if (out.effect.t === "submit") m = { ...m, screens: ["submitted"] };
    };
    pickOption("formation");
    const formation = rows(m, data).find((r) => r.on && r.option !== undefined);
    pickOption(formation?.option as string);
    pickOption("pass");
    const play = rows(m, data).find((r) => r.on && r.option !== undefined);
    const last = clickMenu(m, play?.key as MenuKey);
    expect(last.effect.t).toBe("submit");
  });

  it("an off Kick (not 4th down) does not pick on a click: only its reason, the screen stays", () => {
    const m = openMenu(offenseCall(false));
    const kick = rows(m, data).find((r) => r.option === "kick");
    expect(kick).toMatchObject({ on: false, reason: "kickNotNow" });
    const out = clickMenu(m, kick?.key as MenuKey);
    expect(out.effect).toEqual({ t: "reason", reason: "kickNotNow" });
    expect(out.menu).toBe(m);
  });

  it("an on Kick picks on a click", () => {
    const m = openMenu(offenseCall(true));
    const kick = rows(m, data).find((r) => r.option === "kick");
    expect(kick?.on).toBe(true);
    const out = clickMenu(m, kick?.key as MenuKey);
    expect(out.menu).not.toBe(m);
    expect(out.effect.t).not.toBe("reason");
  });
});

describe("a click picks on the overlay screens (title, settings)", () => {
  /** A click on a screen, as the app does it: the key it yields goes through pickRow(). */
  const clickScreen = (model: ScreenModel, key: string): ReturnType<typeof pickRow> => {
    const picked = click(new ClickPicker<unknown>(), key, model);
    return picked === null ? { t: "none" } : pickRow(model, picked);
  };

  it("Quick play and Settings act on one click", () => {
    const t = titleScreen({ hasSave: true, storage: true });
    expect(clickScreen(t, "1")).toMatchObject({ t: "act", row: { action: "newGame" } });
    // Settings is row 4 since the main menu gained Franchise as row 3 (docs/specs/m4-franchise-screens.md F1).
    expect(clickScreen(t, "4")).toMatchObject({ t: "act", row: { action: "settings" } });
    const s = settingsScreen({ textSize: 100, reducedMotion: "system", markLabels: "involved" });
    const first = s.rows[0];
    expect(clickScreen(s, first?.key as string)).toEqual({ t: "act", row: first });
  });

  it("an off Continue (no saved game) does not act on a click: only its reason", () => {
    const t = titleScreen({ hasSave: false, storage: true });
    expect(clickScreen(t, "2")).toEqual({ t: "reason", text: "Continue: no saved game." });
  });

  it("a key with no row does nothing", () => {
    expect(pickRow(titleScreen({ hasSave: true, storage: true }), "7")).toEqual({ t: "none" });
  });
});

describe("guardClicks: the page's own events", () => {
  /** The window, with one page listener after the guard, where the capture phase puts every listener on the page. */
  function page(): { clicks: ClickPicker<unknown>; go(screen: unknown): void; fire(type: string, detail?: number): Event; heard: number[] } {
    const win = new EventTarget();
    const clicks = new ClickPicker<unknown>();
    const heard: number[] = [];
    let screen: unknown = "new franchise";
    guardClicks(win, clicks, () => screen);
    win.addEventListener("click", (e) => heard.push((e as MouseEvent).detail));
    return {
      clicks,
      heard,
      go: (s) => (screen = s),
      fire: (type, detail = 0) => {
        const e = new Event(type, { cancelable: true, bubbles: true });
        Object.defineProperty(e, "detail", { value: detail });
        win.dispatchEvent(e);
        return e;
      },
    };
  }

  it("a tap that opened the next screen leaves a click no listener hears; the next tap there is heard", () => {
    const p = page();
    p.fire("pointerdown");
    expect(click(p.clicks, "1", "new franchise")).toBe("1");
    p.go("pick your team");
    expect(p.fire("click", 1).defaultPrevented).toBe(true);
    expect(p.heard).toEqual([]);
    p.fire("pointerdown");
    p.fire("click", 1);
    expect(p.heard).toEqual([1]);
  });

  it("an ordinary click, and one from the keyboard, are heard untouched", () => {
    const p = page();
    p.fire("pointerdown");
    expect(p.fire("click", 1).defaultPrevented).toBe(false);
    p.go("pick your team");
    p.fire("click", 0);
    expect(p.heard).toEqual([1, 0]);
  });

  it("both listeners are in the capture phase, before any on the page", () => {
    const added: unknown[] = [];
    guardClicks({ addEventListener: (type: string, _f: unknown, o: unknown) => added.push([type, o]) }, new ClickPicker<unknown>(), () => null);
    expect(added).toEqual([["pointerdown", { capture: true }], ["click", { capture: true }]]);
  });

  it("the app installs it on its window", () => {
    expect(readFileSync(join(import.meta.dirname, "../src/ui/app.ts"), "utf8")).toMatch(/^ {4}guardClicks\(window, this\.clicks, \(\) => this\.clickScreen\(\)\);$/m);
  });
});
