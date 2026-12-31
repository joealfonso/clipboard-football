// Independent tests for the Close button (docs/specs/m2-close-and-back.md): CB1 with the phone sideways,
// CB6's arrows, CB7, CB9 and CB18. Written from the spec, not from the build.

import { afterEach, describe, expect, it, vi } from "vitest";
import { at, DESKTOP, GAME, MENU, PHONE, PLAYED, SIDEWAYS, words, type El } from "./close-back-support";
import { each, open, SIZES, YES } from "./close-back-table";

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => void vi.unstubAllGlobals());

describe("CB1, sideways", () => {
  it.each(each(YES, [["sideways", SIDEWAYS]]))("%s shows one Close", async (_n, s, size) => {
    expect((await open(s, size)).closes()).toHaveLength(1);
  });
});

describe("CB6: keys on a screen whose Esc row isn't drawn", () => {
  // Lists and tables move their own cursor; these are the screens whose rows the arrows walk.
  const WALKED = YES.filter((s) => ["settings", "gamePace", "saveError", "franchiseSaveError", "franchise", "franchiseNew", "backup", "franchiseMenu", "draftMenu", "simAhead", "box", "details", "pickGuy", "guy", "pregame", "pause"].includes(s.id) && !(s.from ?? "").includes("game log"));
  it.each(each(WALKED, [["desktop", DESKTOP]]))("arrows on %s stay on drawn rows, and Enter there doesn't go back", async (_n, s, size) => {
    const b = await open(s, size);
    const seen = new Set<string | undefined>();
    for (const k of [...Array<string>(9).fill("ArrowDown"), ...Array<string>(9).fill("ArrowUp")]) {
      await b.key(k);
      seen.add(b.at);
    }
    const drawn = b.rows().map((r) => r.key);
    expect([...seen].filter((k) => k === undefined || k === "Esc" || !drawn.includes(k))).toEqual([]);
  });
});

describe("CB7: with nothing else to pick, Close has the focus and Enter closes", () => {
  it.each(each(YES.filter((s) => ["controls", "fBox", "ratingDetail"].includes(s.id))))("%s", async (_n, s, size) => {
    const b = await open(s, size);
    expect(b.page.activeElement === b.closeButton(), "Close is focused").toBe(true);
    await b.key("Enter");
    expect(b.ids).toBe(s.to);
  });
});

describe("CB9: the in-game card and replay mode on a phone", () => {
  it("the card's footer reads Previous, Next, Close, and Close closes the card only", async () => {
    const b = await at(PLAYED, { size: PHONE });
    await b.openCard();
    // The card itself (docs/specs/m2-player-cards.md), over the field: the man on it and its own footer.
    const card = b.page.body.querySelector("#mark-card [data-player]") as El;
    expect(card.getAttribute("data-player")).toBe(b.app["markCard"]);
    const name = (card.getAttribute("aria-label") ?? "").split(",")[0] as string;
    expect(name).not.toBe("");
    expect(card.textContent).toContain(name);
    expect(b.buttons().filter((e) => card.contains(e)).map(words)).toEqual(["Previous", "Next", "Close"]);
    expect(card.contains(b.closeButton())).toBe(true);
    await b.close();
    expect([b.ids, b.app["markCard"], b.call]).toEqual(["game", null, 1]);
  });

  it("replay mode still shows Done, and no Close", async () => {
    const b = await at(PLAYED, { size: PHONE });
    await b.key("r");
    expect(b.button("Done")).toBeDefined();
    expect(b.closes()).toHaveLength(0);
  });
});

describe("CB18: Controls says what is so", () => {
  it.each(SIZES)("its line on going back (%s)", async (word, size) => {
    const b = await at(MENU, { size });
    if (word === "phone") await b.tap(b.button("Controls"));
    else await b.key("5");
    const line = b.page.body.all().filter((e) => e.localName === "tr").map((e) => e.children.map((c) => c.textContent.trim())).find(([k]) => k === (word === "phone" ? "Go back" : "Esc, Backspace"));
    expect(line?.[1]).toBe(word === "phone" ? "Tap Close or Back, or use your phone's back gesture or button" : "Close or go back one screen. On the first call screen and the franchise hub, open the menu");
  });

  it("\"Tap Menu at the top right\": the first call screen's Menu pauses, a later one's Back goes back", async () => {
    const b = await at(GAME, { size: PHONE });
    await b.tap(b.button("Menu"));
    expect(b.ids).toBe("game > pause");
    await b.esc();
    await b.key("4");
    expect(b.call).toBe(2);
    await b.tap(b.button("Back"));
    expect([b.ids, b.call]).toEqual(["game", 1]);
  });
});
