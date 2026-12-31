// The parts of Close (docs/specs/m2-close-and-back.md, One tap and its lead rulings of 2026-12-28) that
// close-back-taps.spec.test.ts doesn't reach: what the second tap of a double tap finds under Close, and
// when Close counts again. Time is passed by hand.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { drawnRows, hasClose } from "../src/ui/close";
import { at, Ev, MENU, PHONE, type Browser, type El } from "./close-back-support";

vi.setConfig({ testTimeout: 30_000 });

let skip = 0;
beforeEach(() => {
  skip = 0;
  const real = performance.now.bind(performance);
  vi.spyOn(performance, "now").mockImplementation(() => real() + skip);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** A mouse press and release on `el` at a place on the page. */
const press = (b: Browser, el: El, x: number, y: number): void => {
  b.page.under = el;
  for (const type of ["pointerdown", "pointerup", "click"]) b.page.send(el, new Ev(type, { pointerType: "mouse", clientX: x, clientY: y, detail: type === "click" ? 1 : 0 }));
};
/** Close where a browser would lay it out. */
const placed = (b: Browser): El => {
  const el = b.closeButton();
  el.getBoundingClientRect = () => ({ left: 300, top: 8, right: 376, bottom: 52, width: 76, height: 44 }) as ReturnType<El["getBoundingClientRect"]>;
  return el;
};

describe("a double tap on Close", () => {
  it("picks nothing on the screen it uncovers; a tap elsewhere at once, and one there after a moment, count", async () => {
    const b = await at(MENU, { size: PHONE });
    await b.key("4");
    skip += 1000;
    press(b, placed(b), 340, 30);
    await b.settle();
    expect(b.ids).toBe("title");
    press(b, b.button("Settings"), 340, 30);
    await b.settle();
    expect(b.ids, "the second tap was Close's").toBe("title");
    press(b, b.button("Controls"), 100, 500);
    await b.settle();
    expect(b.ids, "a tap somewhere else is his next one").toBe("title > controls");
    skip += 1000;
    press(b, placed(b), 340, 30);
    await b.settle();
    skip += 1000;
    press(b, b.button("Settings"), 340, 30);
    await b.settle();
    expect(b.ids).toBe("title > settings");
  });

  it.each(["Escape", "Backspace"])("%s, then Close within the guard: one screen; after it, the next one", async (k) => {
    const b = await at(MENU);
    await b.key("4", "5");
    b.press(k);
    for (let i = 0; i < 5; i++) b.press(k, { repeat: true });
    await b.settle();
    expect(b.ids).toBe("title > settings");
    press(b, placed(b), 340, 30);
    await b.settle();
    expect(b.ids).toBe("title > settings");
    skip += 1000;
    press(b, placed(b), 340, 30);
    await b.settle();
    expect(b.ids).toBe("title");
  });
});

describe("which screens have a Close", () => {
  it("a screen added later gets one unless it is listed, and then keeps its Esc row", () => {
    const rows = [{ key: "1" }, { key: "Esc" }];
    expect([hasClose("aNewScreen"), hasClose("loadConfirm")]).toEqual([true, false]);
    expect(drawnRows("aNewScreen", rows)).toEqual([{ key: "1" }]);
    expect(drawnRows("loadConfirm", rows)).toEqual(rows);
  });
});
