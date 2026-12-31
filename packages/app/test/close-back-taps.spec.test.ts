// Independent tests for "One tap" (docs/specs/m2-close-and-back.md): CB5. A tap, a press that ends
// somewhere else, a held key and a cancelled file picker, on Close. Written from the spec, not from the build.

import { afterEach, describe, expect, it, vi } from "vitest";
import { at, DRAFT, GAME, HUB, MENU, PHONE, type Browser } from "./close-back-support";
import { SIZES, type Screen } from "./close-back-table";

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => void vi.unstubAllGlobals());

/** Tab to Close, as a keyboard does: the key first, then the focus it moves. */
const tabTo = (b: Browser): void => {
  b.press("Tab");
  b.closeButton().focus();
};

describe("CB5: one tap closes one screen", () => {
  // The finger that opened the screen is still down, or its click comes late: it lands on the new screen's Close.
  const TAPPED: readonly (readonly [string, Screen["start"], string | RegExp, string])[] = [
    ["Settings from the main menu", MENU, "Settings", "title > settings"],
    ["Controls from the main menu", MENU, "Controls", "title > controls"],
    ["New franchise from the main menu", MENU, "Franchise", "title > franchiseNew"],
    ["Pause by the Menu button", GAME, "Menu", "game > pause"],
    ["the Franchise menu by its row", HUB, "Franchise menu", "title > hub > franchiseMenu"],
    ["the Draft menu by the Menu button", DRAFT, "Menu", "title > draft > draftMenu"],
  ];
  it.each(TAPPED.flatMap((t) => SIZES.map(([w, size]) => [`${t[0]} (${w})`, t, size] as const)))("the tap that opens %s never presses its Close", async (_n, [, start, row, to], size) => {
    const b = await at(start, { size });
    b.touch(b.button(row), () => b.closes()[0] ?? null);
    await b.settle();
    expect(b.ids).toBe(to);
    expect(b.closes()).toHaveLength(1);
    // And the next tap, a real one, does close it.
    await b.close();
    expect(b.ids).toBe(to.slice(0, to.lastIndexOf(" > ")));
  });

  it("a press that started on one screen's Close and ended on another's closes nothing more", async () => {
    const b = await at(MENU, { size: PHONE });
    await b.key("4", "5");
    const first = b.closeButton();
    b.down(first);
    await b.esc();
    expect(b.ids).toBe("title > settings");
    b.up(b.closeButton());
    await b.settle();
    expect(b.ids).toBe("title > settings");
  });

  it("a press that slides off Close closes nothing", async () => {
    const b = await at(MENU, { size: PHONE });
    await b.key("4");
    b.down(b.closeButton());
    b.up(b.button("Text size"));
    await b.settle();
    expect(b.ids).toBe("title > settings");
  });

  it("a press that started on a row and ended on Close closes nothing", async () => {
    const b = await at(MENU, { size: PHONE });
    await b.key("4");
    const close = b.closeButton();
    b.down(b.button("Game pace"));
    b.up(close);
    await b.settle();
    expect(b.ids).toBe("title > settings");
  });

  it("a screen reader's or keyboard's press always counts", async () => {
    const b = await at(MENU);
    await b.key("4", "5");
    b.closeButton().click();
    await b.settle();
    expect(b.ids).toBe("title > settings");
    tabTo(b);
    await b.key("Enter");
    expect(b.ids).toBe("title");
    await b.key("4");
    tabTo(b);
    await b.key(" ");
    expect(b.ids).toBe("title");
  });

  it.each([
    ["Controls over Pause", GAME, ["Escape", "6"], "game > pause"],
    ["Settings over Pause", GAME, ["Escape", "5"], "game > pause"],
  ] as const)("Enter held down on Close closes %s and nothing under it", async (_n, start, open, to) => {
    const b = await at(start);
    await b.key(...open);
    tabTo(b);
    b.press("Enter");
    for (let i = 0; i < 8; i++) b.press("Enter", { repeat: true });
    await b.settle();
    expect(b.ids).toBe(to);
  });

  it.each([
    ["New franchise", "title > franchiseNew", MENU, ["3"], "5", "title"],
    ["franchise entry", "title > franchise", { ...MENU, saves: HUB.saves }, ["3"], "4", "title"],
  ] as const)("after a cancelled file picker on %s, the first tap on Close closes, and so does Back", async (_n, here, start, open, load, to) => {
    for (const how of ["Close", "Back"] as const) {
      const b = await at(start as Screen["start"], { size: PHONE });
      await b.key(...open, load);
      expect(b.ids).toBe(here);
      b.cancelPicker();
      // At once: no time passes for the guard that swallows the picker's own Esc.
      if (how === "Close") b.touch(b.closeButton());
      else b.tab.back();
      await b.settle();
      expect(b.ids, how).toBe(to);
      expect(b.tab.left).toBe(false);
    }
  });
});

describe("CB5, the lead rulings of 2026-12-28: no time passes between these presses", () => {
  // Desktop is a mouse, phone a finger.
  describe.each(SIZES)("%s", (_w, size) => {
    it.each(["before", "after"] as const)("a double tap on Close closes one screen (the second tap %s the page has settled)", async (when) => {
      const b = await at(MENU, { size });
      await b.key("4", "5");
      b.wait();
      b.stopClock();
      b.touch(b.closeButton());
      if (when === "after") await b.settle();
      expect(b.ids).toBe("title > settings");
      b.touch(b.closeButton(), undefined, 2);
      await b.settle();
      expect(b.ids).toBe("title > settings");
      // A separate tap counts.
      await b.close();
      expect(b.ids).toBe("title");
    });

    it.each(["Esc", "Back"] as const)("Close pressed at once after %s closes nothing more", async (how) => {
      const b = await at(MENU, { size });
      await b.key("4", "5");
      b.wait();
      b.stopClock();
      if (how === "Esc") b.press("Escape");
      else b.tab.back();
      await b.settle();
      expect(b.ids).toBe("title > settings");
      b.touch(b.closeButton());
      await b.settle();
      expect(b.ids).toBe("title > settings");
      await b.close();
      expect(b.ids).toBe("title");
    });
  });

  it.each(["Escape", "Backspace"])("%s held down closes one screen", async (k) => {
    const b = await at(MENU);
    await b.key("4", "5");
    b.wait();
    b.stopClock();
    b.press(k);
    for (let i = 0; i < 8; i++) b.press(k, { repeat: true });
    await b.settle();
    expect(b.ids).toBe("title > settings");
  });

  it("two separate quick presses of Esc close two", async () => {
    const b = await at(MENU);
    await b.key("4", "5");
    b.wait();
    b.stopClock();
    b.press("Escape");
    b.press("Escape");
    await b.settle();
    expect(b.ids).toBe("title");
  });
});
