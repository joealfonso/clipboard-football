// Back up and Load confirm in the desktop split frame: independent tests from docs/specs/m2-game-day-ui.md
// GD61 to GD66 (with GD8, GD40 and ruling 21, which they lean on), and the words and focus rules of
// m4-save-backup-design.md they keep. The App is driven by its own keys and draws its own menu into a
// fake page, after backup-screens.spec.test.ts; the franchise worker is real, IndexedDB and the file
// picker are stand-ins. A fake page has no layout: what fits, wraps or is cut (GD66.3 to GD66.5, and the
// pair side by side) needs a real browser. Sizes here are what the two style sheets come to.

import { beforeAll, describe, expect, it } from "vitest";
import { stageFrameKind } from "../src/ui/stage";
import { app, AT, backUp, bytes, confirm, DESKTOP, f2, file, gameDay, idb, longest, nick, nothingHere, page, PageEl, playing, settle, stageCascade, store, type App, week3, week5 } from "./backup-stage-support";
import type * as Cascade from "./css-cascade";
import type { FakeEl } from "./fake-dom";

/** What an element is, for an order: its id, or its first class, or its tag. */
const name = (e: FakeEl): string => (e.getAttribute("id") !== null ? `#${e.getAttribute("id")}` : e.classes.length > 0 ? `.${e.classes[0]}` : e.tagName);
const names = (e: FakeEl | null): string[] => (e as FakeEl).elements.map(name);
const count = (a: App, sel: string): number => a.menu.querySelectorAll(sel).length;
const byId = (a: App, id: string): FakeEl[] => a.menu.all().filter((e) => e.getAttribute("id") === id);

const VERDICT = "This backup is older than what's here. You'd go back from week 5 to week 3.";
const HERE_CHANGED = "What's here has changed. Check again before you replace it.";
const ONLY = "Only a backup file can bring back what's here.";

// ---------------------------------------------------------------- GD61, GD66.1

describe("GD61, GD66.1: the frame", () => {
  it("both ids are split frames at desk and wide", () => {
    for (const id of ["backup", "loadConfirm"]) expect([id, stageFrameKind(id, false), stageFrameKind(id, true)]).toEqual([id, "split", "split"]);
  });

  it.each(DESKTOP)("%s: one split menu frame, its parts in GD40's order, and no phone sheet", async (stage) => {
    for (const [id, a] of [["backup", await backUp(stage)], ["loadConfirm", await confirm(stage)]] as const) {
      const f = a.frame();
      expect(a.menu.elements).toHaveLength(1);
      expect(f.classes).toEqual(expect.arrayContaining(["menu-frame", "stage-frame", "split"]));
      expect(f.getAttribute("data-screen")).toBe(id);
      // docs/specs/m2-close-and-back.md: Back up has Close, in a band over the dock; Load confirm is a question and has none.
      expect(names(f)).toEqual([".sf-head", ...(id === "backup" ? [".dock-band"] : []), ".sf-dock", ".panel-foot"]);
      expect([id, count(a, ".close-btn")]).toEqual([id, id === "backup" ? 1 : 0]);
      // The dock holds only the rows, with the status line at its foot.
      expect(names(f.querySelector(".sf-dock"))).toEqual([".rows", ".status"]);
      for (const old of [".narrow", ".sheet", ".backup-sheet", ".backup-foot"]) expect([id, old, f.classes.includes(old.slice(1)), count(a, old)]).toEqual([id, old, false, 0]);
      expect(f.querySelector(".sf-head")?.classes, "no team slab").toEqual(["sf-head"]);
      for (const color of [".swatch", ".slab", ".team-block"]) expect([id, color, count(a, color)]).toEqual([id, color, 0]);
    }
  });

  it("a phone keeps its markup: the narrow frame, one sheet, the rows and status in its foot", async () => {
    const b = await backUp("phone", playing);
    expect(b.frame().getAttribute("class")).toBe("menu-frame narrow");
    // docs/specs/m2-close-and-back.md: the title shares its line with Close.
    expect(names(b.frame())).toEqual([".head-line", ".sheet", ".panel-foot"]);
    expect(names(b.menu.querySelector(".head-line"))).toEqual([".menu-title", ".close-btn"]);
    expect(b.menu.querySelector("h1")?.getAttribute("class")).toBe("menu-title");
    expect(b.menu.querySelector(".sheet")?.getAttribute("class")).toBe("sheet backup-sheet");
    expect(names(b.menu.querySelector(".sheet"))).toEqual(["p", "p", "p", ".file-name", ".backup-foot"]);
    expect(names(b.menu.querySelector(".backup-foot"))).toEqual([".rows", ".status"]);

    const c = await longest("phone");
    expect(c.frame().getAttribute("class")).toBe("menu-frame narrow");
    expect(names(c.frame())).toEqual([".menu-title", ".sheet", ".panel-foot"]);
    expect(c.menu.querySelector("h1")?.getAttribute("class")).toBe("menu-title load-title sentence");
    expect(names(c.menu.querySelector(".sheet"))).toEqual([".load-verdict", ".load-sides", "p", "p", "p", ".backup-foot"]);
    expect(names(c.menu.querySelector(".backup-foot"))).toEqual([".rows", ".status"]);
    expect(c.rows().at(-1)?.getAttribute("aria-describedby")).toBe("load-here load-file");
    // Nothing of the desktop frame, and nothing new to focus.
    for (const a of [b, c]) {
      expect(a.menu.all().filter((e) => e.classes.some((x) => /^(sf-|stage-frame|split)/.test(x)))).toEqual([]);
      expect(a.menu.all().filter((e) => e.getAttribute("tabindex") !== null || e.getAttribute("role") === "region")).toEqual([]);
    }
  });
});

// ---------------------------------------------------------------- GD61, GD66.2

describe("GD66.2: one order, one of each part, the same names", () => {
  it.each(DESKTOP)("%s, Load confirm with every line: title, verdict, here, file, its game, the warning, what is lost, rows, status, legend", async (stage) => {
    const a = await longest(stage);
    const block = a.menu.querySelector(".sf-block") as FakeEl;
    expect(names(a.menu.querySelector(".sf-head"))).toEqual([".sf-block"]);
    expect(names(block)).toEqual([".sf-title", ".load-verdict", ".load-sides", "p", "p", "p"]);
    expect(names(a.menu.querySelector(".load-sides"))).toEqual(["#load-here", "#load-file"]);
    expect(block.elements.slice(3).map((p) => p.textContent)).toEqual(["Its week 3 game picks up where it stopped.", "Made by another version. Some checks were skipped.", ONLY]);
    // The whole page, read down.
    const parts = ["h1", ".load-verdict", "#load-here", "#load-file", ".rows", ".status", ".panel-foot"];
    const found = a.menu.all().flatMap((e) => parts.filter((p) => (p.startsWith("#") ? e.getAttribute("id") === p.slice(1) : p.startsWith(".") ? e.has(p.slice(1)) : e.tagName === p)));
    expect(found).toEqual(parts);
  });

  it.each(DESKTOP)("%s, Back up: the title, which franchise, how current, the game, the file's name, then rows, status, legend", async (stage) => {
    const a = await backUp(stage, playing);
    const block = a.menu.querySelector(".sf-block") as FakeEl;
    expect(names(block)).toEqual([".sf-title", "p", "p", "p", ".file-name"]);
    expect(block.elements[0]?.textContent).toMatch(/^back up to a file$/i);
    expect(block.elements[1]?.textContent).toContain(nick());
    expect(block.elements[2]?.textContent).toBe("This is a copy as of now. Later weeks need a new one.");
    for (const sel of ["h1", ".rows", ".status", ".panel-foot", ".file-name"]) expect([sel, count(a, sel)]).toEqual([sel, 1]);
    expect(a.list()).toEqual(["1 Download the file"]);
  });

  it.each(DESKTOP)("%s: the rows' group and Back's description", async (stage) => {
    const a = await confirm(stage);
    const title = `Replace the ${nick()} franchise?`;
    expect(a.menu.querySelector("h1")?.textContent).toBe(title);
    expect(a.menu.querySelector(".load-verdict")?.textContent).toBe(VERDICT);
    expect(a.menu.querySelector(".rows")?.getAttribute("aria-label")).toBe(`${title} ${VERDICT}`);
    expect(a.rows().map((r) => r.getAttribute("aria-describedby"))).toEqual([null, null, "load-here load-file"]);
    // What it points to is on the page.
    expect(byId(a, "load-here").map((e) => e.textContent.startsWith("Here now:"))).toEqual([true]);
    expect(byId(a, "load-file").map((e) => e.textContent.startsWith("In the file:"))).toEqual([true]);

    const b = await backUp(stage);
    expect(b.menu.querySelector(".rows")?.getAttribute("aria-label")).toBe(b.menu.querySelector("h1")?.textContent);
    expect(b.rows().map((r) => r.getAttribute("aria-describedby"))).toEqual([null]);
  });
});

// ---------------------------------------------------------------- GD66.6, GD65

describe("GD66.6, GD65: the starting row and the states", () => {
  it.each(DESKTOP)("%s: Load confirm opens on Back, and Enter there writes nothing", async (stage) => {
    const a = await confirm(stage);
    const before = [bytes(), JSON.stringify(a.w.save())];
    expect(a.list()).toEqual(["1 Replace with the backup", "2 Back up this one first", "Esc Back"]);
    expect([a.at(), a.focused()]).toEqual(["Back", "Back"]);
    a.key("Enter");
    await settle();
    expect([a.top(), a.focused()]).toEqual(["franchise", "Load a backup"]);
    expect([bytes(), JSON.stringify(a.w.save()), idb.writes]).toEqual([...before, 0]);
  });

  it.each(DESKTOP)("%s: Back up opens on its first row", async (stage) => {
    const a = await backUp(stage);
    expect([a.at(), a.focused()]).toEqual(["Download the file", "Download the file"]);
  });

  it.each(DESKTOP)("%s: nothing here: the file alone, no verdict or loss, two rows on Back, and Enter writes nothing", async (stage) => {
    const a = await nothingHere(stage);
    expect(a.menu.querySelector("h1")?.textContent).toBe("Load this franchise?");
    expect(names(a.menu.querySelector(".sf-block"))).toEqual([".sf-title", ".load-sides"]);
    expect(names(a.menu.querySelector(".load-sides"))).toEqual(["#load-file"]);
    expect(a.menu.textContent).not.toContain("Here now");
    expect(a.menu.textContent).not.toContain("Only a backup file");
    expect(a.menu.querySelector(".rows")?.getAttribute("aria-label")).toBe("Load this franchise?");
    expect(a.list()).toEqual(["1 Load it", "Esc Back"]);
    expect([a.at(), a.focused()]).toEqual(["Back", "Back"]);
    a.key("Enter");
    await settle();
    expect([a.top(), idb.store.size, idb.writes]).toEqual(["franchiseNew", 0, 0]);
  });

  it.each(DESKTOP)("%s: what's here won't open: both sides, no verdict", async (stage) => {
    store({ ...week5, future: 1 });
    const a = await app(stage);
    a.key("3");
    await settle();
    await a.load(file(week3));
    expect(names(a.menu.querySelector(".sf-block"))).toEqual([".sf-title", ".load-sides", "p"]);
    expect(names(a.menu.querySelector(".load-sides"))).toEqual(["#load-here", "#load-file"]);
    expect(byId(a, "load-here")[0]?.textContent).toContain("Here now: a franchise that won't open.");
    expect(a.at()).toBe("Back");
  });

  it.each(DESKTOP)("%s: a refused file never opens Load confirm: its message is in the split frame he picked from", async (stage) => {
    const a = await f2(stage);
    await a.load("{}");
    expect(a.top()).toBe("franchise");
    expect(a.frame().has("split")).toBe(true);
    expect(a.menu.querySelector(".sf-dock")?.querySelector(".status")?.textContent).toBe("That isn't a Clipboard Football franchise. Nothing changed.");
    expect(a.focused()).toBe("Load a backup");
  });

  it.each(DESKTOP)("%s: a failed write: said at the dock's foot, on Back, the text where it was", async (stage) => {
    const a = await confirm(stage);
    const words = a.menu.querySelector(".sf-head")?.textContent;
    a.column(true).scrollTop = 120;
    idb.abort = true;
    await a.go("Replace with the backup");
    expect(a.menu.querySelector(".sf-dock")?.elements.at(-1)?.textContent).toBe(`Couldn't save it in this browser. Your ${nick()} franchise is unchanged.`);
    expect([a.at(), a.focused(), a.menu.querySelector(".sf-head")?.textContent, a.column().scrollTop]).toEqual(["Back", "Back", words, 120]);
  });
});

// ---------------------------------------------------------------- GD64

describe("GD64, ruling 21: the title column", () => {
  it.each(DESKTOP)("%s: takes focus and is named, on these two screens only", async (stage) => {
    for (const a of [await backUp(stage), await confirm(stage), await nothingHere(stage)]) {
      const c = a.column();
      expect([c.getAttribute("tabindex"), c.getAttribute("role"), c.getAttribute("aria-label")]).toEqual(["0", "region", `${a.menu.querySelector("h1")?.textContent}, details`]);
      expect(count(a, ".sf-head"), "one of them").toBe(1);
      expect(a.menu.all().filter((e) => e.getAttribute("tabindex") === "0")).toEqual([c]);
    }
    const f = (await f2(stage)).column();
    expect([f.getAttribute("tabindex"), f.getAttribute("role"), f.getAttribute("aria-label")]).toEqual([null, null, null]);
  });

  it.each(DESKTOP)("%s: Load confirm opens at the top, though the screen before was scrolled", async (stage) => {
    const a = await f2(stage);
    a.column(true).scrollTop = 200;
    await a.load(file(week3));
    expect([a.top(), a.column().scrollTop, a.focused()]).toEqual(["loadConfirm", 0, "Back"]);
  });

  it.each(DESKTOP)("%s: a rebuild from the same facts keeps the place, the highlight and the focus", async (stage) => {
    const a = await confirm(stage);
    const first = a.column(true);
    first.scrollTop = 120;
    a.key("ArrowUp");
    expect([a.at(), a.column().scrollTop]).toEqual(["Back up this one first", 120]);
    a.hh.call("renderMenu");
    expect(a.column()).not.toBe(first);
    expect([a.column().scrollTop, a.at(), a.focused()]).toEqual([120, "Back up this one first", "Back up this one first"]);
    // Tab brought focus to the column: a rebuild leaves it there.
    a.tabToColumn(true).scrollTop = 150;
    a.hh.call("renderMenu");
    expect(page().activeElement).toBe(a.menu.querySelector(".sf-head"));
    expect(a.column().scrollTop).toBe(150);
  });

  it.each(DESKTOP)("%s: Back up keeps its place when the worker's lines and the file arrive", async (stage) => {
    const a = await f2(stage);
    a.s.hold = (r) => r.op === "checkSave";
    await a.go("Back up to a file");
    const before = a.menu.querySelector(".sf-block")?.textContent;
    a.tabToColumn(true).scrollTop = 90;
    for (const m of a.s.held) a.answer(m.id, m.req);
    await settle();
    expect(a.menu.querySelector(".sf-block")?.textContent).not.toBe(before);
    expect(a.column().scrollTop).toBe(90);
    expect(page().activeElement).toBe(a.column());
  });

  it.each(DESKTOP)("%s: redrawn from new facts it goes back to the top, on Back, though Tab had the column", async (stage) => {
    const a = await confirm(stage);
    a.tabToColumn(true).scrollTop = 120;
    store({ ...week5, settings: { ...week5.settings, closeCalls: false } }, AT.late);
    const before = bytes();
    await a.go("Replace with the backup");
    expect(a.status()).toBe(HERE_CHANGED);
    expect(byId(a, "load-here")[0]?.textContent, "the new facts").toContain("Saved Jan 3, 9:12 PM.");
    expect([a.column().scrollTop, a.at(), a.focused()]).toEqual([0, "Back", "Back"]);
    expect([bytes(), idb.writes]).toEqual([before, 0]);
  });

  it.each(DESKTOP)("%s: focused with more than fits, the arrows and page keys are the browser's and move no row", async (stage) => {
    for (const a of [await confirm(stage), await backUp(stage)]) {
      const row = a.at();
      const c = a.tabToColumn(true);
      for (const k of ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "End", "Home"]) expect([k, a.key(k)]).toEqual([k, false]);
      expect([a.at(), page().activeElement]).toEqual([row, c]);
    }
  });

  it.each(DESKTOP)("%s: focused with nothing to scroll, an arrow moves the rows and takes the focus back", async (stage) => {
    const a = await confirm(stage);
    a.tabToColumn();
    a.key("ArrowUp");
    expect([a.at(), a.focused()]).toEqual(["Back up this one first", "Back up this one first"]);
  });

  it.each(DESKTOP)("%s: Page Down and Page Up move it from the rows", async (stage) => {
    for (const open of [confirm, backUp]) {
      const a = await open(stage);
      const row = a.at();
      const c = a.column(true);
      a.key("PageDown");
      expect(c.scrollTop).toBeCloseTo(360, 6);
      a.key("PageUp");
      expect(c.scrollTop).toBeCloseTo(0, 6);
      expect([a.at(), a.focused()]).toEqual([row, row]);
    }
  });

  it.each(DESKTOP)("%s: a held Page Down goes on scrolling Controls, the frame ruling 21 names (the reference for the next test)", async (stage) => {
    const r = await app(stage);
    r.hh.call("openOverlay", { id: "controls" });
    const keys = Object.assign(r.menu.querySelector(".sf-keys") as PageEl, { clientHeight: 400, scrollHeight: 1900 });
    r.key("PageDown");
    r.key("PageDown", true);
    expect(keys.scrollTop).toBeCloseTo(720, 6);
  });

  it.each(DESKTOP)("%s: a held Page Down goes on scrolling Load confirm's column too", async (stage) => {
    const a = await confirm(stage);
    const c = Object.assign(a.column(), { scrollHeight: 1900 });
    a.key("PageDown");
    a.key("PageDown", true);
    expect(c.scrollTop).toBeCloseTo(720, 6);
  });
});

describe("a held key other than the arrows, Page Up and Down, Home and End does nothing on Load confirm", () => {
  const REPLACE = "Replace with the backup";
  /** The repeats of a held key: the App takes every one, so the browser presses nothing either. */
  const hold = async (a: App, key: string): Promise<void> => {
    for (let i = 0; i < 6; i++) expect(a.key(key, true), `repeat of "${key}" let through`).toBe(true);
    await settle();
  };
  const toReplace = (a: App): void => {
    for (let i = 0; i < 4 && a.at() !== REPLACE; i++) a.key("ArrowUp");
    expect([a.at(), a.focused()]).toEqual([REPLACE, REPLACE]);
  };

  it.each(DESKTOP)("%s: Enter, Space and every digit, held since before it opened, never replace, on Back or on Replace", async (stage) => {
    const a = await confirm(stage);
    const before = [bytes(), idb.writes];
    for (const on of ["Back", REPLACE]) {
      if (on === REPLACE) toReplace(a);
      for (const key of ["Enter", " ", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0"]) await hold(a, key);
      expect([a.top(), a.at(), bytes(), idb.writes]).toEqual(["loadConfirm", on, ...before]);
    }
  });

  it.each(DESKTOP)("%s: held Page Down, Page Up, Home and End write nothing, and Enter's repeats after them still don't", async (stage) => {
    const a = await confirm(stage);
    a.column(true);
    const before = [bytes(), idb.writes];
    toReplace(a);
    for (const key of ["PageDown", "PageUp", "Home", "End"]) {
      a.key(key);
      for (let i = 0; i < 4; i++) a.key(key, true);
      await hold(a, "Enter");
    }
    expect([a.top(), bytes(), idb.writes]).toEqual(["loadConfirm", ...before]);
  });

  it.each(DESKTOP)("%s: after a failed write, the key still held doesn't try again; a new press does", async (stage) => {
    for (const key of ["Enter", "digit"]) {
      const a = await confirm(stage);
      const k = key === "digit" ? (a.row(REPLACE).getAttribute("data-key") as string) : key;
      const before = [bytes(), idb.writes];
      if (key === "Enter") toReplace(a);
      idb.abort = true;
      a.key(k);
      await settle();
      idb.abort = false;
      expect(a.status()).toContain("Couldn't save it in this browser.");
      await hold(a, k);
      expect([a.top(), bytes(), idb.writes]).toEqual(["loadConfirm", ...before]);
      if (key === "Enter") toReplace(a);
      a.key(k);
      await settle();
      expect(bytes(), "a new press replaces").not.toBe(before[0]);
    }
  });
});

describe("GD64: a pointer at rest never takes Load confirm's highlight from Back; a real move does", () => {
  const REPLACE = "Replace with the backup";
  /** The mouse rests where Replace is drawn: still on Back, and Enter leaves without writing. */
  async function restsOnBack(a: App): Promise<void> {
    const before = [bytes(), idb.writes];
    expect([a.top(), a.at(), a.focused()]).toEqual(["loadConfirm", "Back", "Back"]);
    a.rest(REPLACE);
    expect([a.at(), a.focused()]).toEqual(["Back", "Back"]);
    a.key("Enter");
    await settle();
    expect([bytes(), idb.writes], "Enter wrote").toEqual(before);
    expect(a.top()).toBe("franchise");
  }

  it.each(DESKTOP)("%s: on opening", async (stage) => {
    const a = await f2(stage);
    await a.click("Load a backup");
    await a.choose(file(week3));
    await restsOnBack(a);
  });

  it.each(DESKTOP)("%s: after What's here has changed", async (stage) => {
    const a = await confirm(stage);
    store({ ...week5, settings: { ...week5.settings, closeCalls: false } }, AT.late);
    await a.click(REPLACE);
    expect(a.status()).toBe(HERE_CHANGED);
    await restsOnBack(a);
  });

  it.each(DESKTOP)("%s: after a failed write", async (stage) => {
    const a = await confirm(stage);
    idb.abort = true;
    await a.click(REPLACE);
    idb.abort = false;
    expect(a.status()).toContain("Couldn't save it in this browser.");
    await restsOnBack(a);
  });

  it.each(DESKTOP)("%s: a real move takes it, in each of the three", async (stage) => {
    const a = await f2(stage);
    await a.click("Load a backup");
    await a.choose(file(week3));
    a.move(REPLACE);
    expect(a.at()).toBe(REPLACE);
    idb.abort = true;
    await a.click(REPLACE);
    idb.abort = false;
    expect(a.at()).toBe("Back");
    a.move(REPLACE);
    expect(a.at()).toBe(REPLACE);
    store({ ...week5, settings: { ...week5.settings, closeCalls: false } }, AT.late);
    await a.click(REPLACE);
    expect([a.status(), a.at()]).toEqual([HERE_CHANGED, "Back"]);
    a.move(REPLACE);
    expect(a.at()).toBe(REPLACE);
  });
});

// ---------------------------------------------------------------- GD62, GD63, GD66.7: the CSS


describe("GD62, GD63: sizes, as styles.css and game-day.css come to", () => {
  let c: typeof Cascade;
  const env = { width: 1440, height: 900 };

  beforeAll(async () => {
    c = await stageCascade();
  });

  interface Look {
    readonly stage: "desk" | "wide";
    readonly screen?: string;
    readonly text?: number;
    /** The title column's width, px. */
    readonly column?: number;
    readonly k?: number;
  }
  /** `sel` as the App drew it on this screen, for the cascade. */
  const chain = (root: FakeEl, el: FakeEl, o: Look): Cascade.El => {
    const html = c.el("html", [], null, { "--text-scale": String(o.text ?? 1), "--display-k": String(o.k ?? 1), "--cqw": `${(o.column ?? 2000) / 100}px` }, { "data-stage": o.stage, "data-staged": "yes" });
    const path: FakeEl[] = [];
    for (let n: FakeEl | null = el; n !== null && n !== root; n = n.parentElement) path.unshift(n);
    return path.reduce((p, n) => c.el(n.tagName, n.classes, p, {}, Object.fromEntries(n.getAttributeNames().map((k) => [k, n.getAttribute(k) as string]))), c.el("section", ["main-menu"], html));
  };
  /** A property where it is set, on the element or the nearest one above. */
  const inherited = (e: Cascade.El, prop: string): string | null => {
    for (let n: Cascade.El | null = e; n !== null; n = n.parent) {
      const v = c.declaredValue(n, prop, env);
      if (v !== null && v !== "inherit") return v;
    }
    return null;
  };

  it("Load confirm's title, both titles: 72 px k or 12cqw wide, 40 px or 12cqw desk, times the text size", async () => {
    for (const stage of DESKTOP)
      for (const a of [await confirm(stage), await nothingHere(stage)]) {
        const size = (o: Omit<Look, "stage">): number => c.fontSizePx(chain(a.menu, a.menu.querySelector("h1") as FakeEl, { stage, ...o }), env);
        const px = stage === "wide" ? 72 : 40;
        expect(size({})).toBeCloseTo(px, 6);
        expect(size({ text: 1.25 })).toBeCloseTo(px * 1.25, 6);
        expect(size({ column: 300 })).toBeCloseTo(36, 6);
        expect(size({ column: 300, text: 2 })).toBeCloseTo(36, 6);
        if (stage === "wide") expect(size({ k: 1.5 })).toBeCloseTo(108, 6);
      }
  });

  it("Back up's title is the split frame's: 160 px k or 20cqw wide, 72 px or 20cqw desk", async () => {
    for (const stage of DESKTOP) {
      const a = await backUp(stage);
      const size = (o: Omit<Look, "stage">): number => c.fontSizePx(chain(a.menu, a.menu.querySelector("h1") as FakeEl, { stage, ...o }), env);
      expect(size({})).toBeCloseTo(stage === "wide" ? 160 : 72, 6);
      expect(size({ column: 300 })).toBeCloseTo(60, 6);
    }
  });

  it("every line, both headings and both sides: 17 px k wide, 15 px desk, times the text size, line height 1.4, in chalk", async () => {
    for (const stage of DESKTOP)
      for (const a of [await longest(stage), await backUp(stage, playing)]) {
        const block = a.menu.querySelector(".sf-block") as FakeEl;
        const lines = [...block.querySelectorAll("p"), ...block.querySelectorAll("h3"), ...block.querySelectorAll(".strong")];
        expect(lines.length).toBeGreaterThan(4);
        for (const e of lines) {
          const what = `${stage} ${name(e)} "${e.textContent.slice(0, 30)}"`;
          const px = stage === "wide" ? 17 : 15;
          const el = chain(a.menu, e, { stage });
          expect(c.fontSizePx(el, env), what).toBeCloseTo(px, 6);
          expect(c.fontSizePx(chain(a.menu, e, { stage, text: 2 }), env), what).toBeCloseTo(px * 2, 6);
          if (stage === "wide") expect(c.fontSizePx(chain(a.menu, e, { stage, k: 1.5 }), env), what).toBeCloseTo(25.5, 6);
          expect(inherited(el, "line-height"), what).toBe("1.4");
          expect(inherited(el, "color"), what).toBe("var(--chalk)");
        }
      }
  });

  it("the lead, the two headings and Back up's team are weight 600", async () => {
    for (const stage of DESKTOP) {
      const a = await confirm(stage);
      const strong = a.menu.querySelector(".sf-block")?.querySelectorAll(".strong") as FakeEl[];
      expect(strong.map((e) => e.textContent)).toEqual(["This backup is older than what's here.", "Here now:", "In the file:"]);
      const b = await backUp(stage);
      const team = b.menu.querySelector(".sf-block")?.querySelectorAll(".strong") as FakeEl[];
      expect(team).toHaveLength(1);
      for (const e of strong) expect(inherited(chain(a.menu, e, { stage }), "font-weight")).toBe("600");
      expect(inherited(chain(b.menu, team[0] as FakeEl, { stage }), "font-weight")).toBe("600");
    }
  });

  it("lines are at most 44ch, but the verdict and the pair take the block's width, and a file alone is 44ch again", async () => {
    for (const stage of DESKTOP) {
      const a = await longest(stage);
      const width = (e: FakeEl): string => c.declaredValue(chain(a.menu, e, { stage }), "max-width", env) ?? "none";
      const block = a.menu.querySelector(".sf-block") as FakeEl;
      expect(block.elements.slice(1).map((e) => [name(e), width(e)])).toEqual([[".load-verdict", "none"], [".load-sides", "none"], ["p", "44ch"], ["p", "44ch"], ["p", "44ch"]]);
      expect(block.querySelector(".load-sides")?.elements.map(width)).toEqual(["none", "none"]);
      const b = await backUp(stage, playing);
      for (const e of (b.menu.querySelector(".sf-block") as FakeEl).elements.slice(1)) expect(c.declaredValue(chain(b.menu, e, { stage }), "max-width", env)).toBe("44ch");
    }
    // css-cascade.ts reads no :only-child, so this one is the rule itself.
    expect(gameDay.replace(/\s+/g, " ")).toMatch(/html\[data-stage\] [^{}]*\.load-sides > (section)?:only-child \{ max-width: 44ch; \}/);
  });

  it("the pair: columns of 13.5em or more, 24 px apart, or 16 px one over the other", async () => {
    for (const stage of DESKTOP) {
      const a = await confirm(stage);
      const of = (sel: string, prop: string): string | null => c.declaredValue(chain(a.menu, a.menu.querySelector(sel) as FakeEl, { stage }), prop, env);
      expect([of(".load-sides", "display"), of(".load-sides", "gap")]).toEqual(["grid", "16px 24px"]);
      expect(of(".load-sides", "grid-template-columns")).toBe("repeat(auto-fit, minmax(min(100%, 13.5em), 1fr))");
      // The gap alone sets them apart.
      for (const id of ["load-here", "load-file"]) {
        const e = chain(a.menu, byId(a, id)[0] as FakeEl, { stage });
        expect(c.declaredValue(e, "margin", env)).toBe("0");
      }
    }
  });

  it("only the column scrolls: down, never across", async () => {
    for (const stage of DESKTOP) {
      const a = await confirm(stage);
      expect(c.declaredValue(chain(a.menu, a.menu.querySelector(".sf-head") as FakeEl, { stage }), "overflow", env)).toBe("hidden auto");
      const b = await backUp(stage);
      expect(c.declaredValue(chain(b.menu, b.menu.querySelector(".file-name") as FakeEl, { stage }), "overflow-wrap", env), "the file's name breaks").toBe("anywhere");
    }
  });
});

describe("GD66.7: GD59's scan of the rules for these screens", () => {
  const rules = [...gameDay.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: (m[1] as string).trim().replace(/\s+/g, " "), decls: (m[2] as string).trim() }));
  const mine = rules.filter((r) => /load-|loadConfirm|"backup"|file-name|\.sf-block|\.sf-head/.test(r.selector));

  it("finds them (a check on this scan)", () => {
    for (const part of ['[data-screen="loadConfirm"]', ".load-verdict", ".load-sides", ".file-name", ".sf-head"]) expect(mine.some((r) => r.selector.includes(part)), part).toBe(true);
  });

  it("GD64: the column has its own 10 px bar in chalk-soft, on these two screens only", () => {
    const bar = (part: string): string | undefined => mine.find((r) => r.selector === `html[data-stage] .sf-head[tabindex]::-webkit-scrollbar${part}`)?.decls;
    expect(bar("")).toBe("width: 10px;");
    expect(bar("-thumb")).toBe("background: var(--chalk-soft);");
    // Either of these set on the column would make Chrome drop that bar for the system's own.
    expect(mine.filter((r) => r.selector.includes(".sf-head") && /scrollbar-(width|color)/.test(r.decls))).toEqual([]);
  });

  it("every selector is scoped to the desktop stage", () => {
    expect(mine.flatMap((r) => r.selector.split(/,(?![^(]*\))/)).filter((s) => !/^\s*html\[data-stage(="(desk|wide)")?\]\s/.test(s))).toEqual([]);
  });

  it("no gradient, blur, glow, slant or window units; no gold; colors by token; type through --text-scale", () => {
    const bad = (re: RegExp): string[] => mine.filter((r) => re.test(r.decls)).map((r) => `${r.selector} { ${r.decls} }`);
    expect(bad(/gradient|blur|backdrop|shadow|filter/)).toEqual([]);
    expect(bad(/skew|rotate|matrix|clip-path|italic|oblique/)).toEqual([]);
    expect(bad(/\d[dsl]?v(w|h|min|max|i|b)\b/)).toEqual([]);
    expect(bad(/gold|signal|cursor/)).toEqual([]);
    expect(bad(/#[0-9a-f]{3,8}\b|\b(rgba?|hsla?|oklch|lab|lch)\(/i)).toEqual([]);
    expect(mine.flatMap((r) => r.decls.split(";")).filter((d) => /^\s*font-size:/.test(d) && !d.includes("var(--text-scale)"))).toEqual([]);
  });
});
