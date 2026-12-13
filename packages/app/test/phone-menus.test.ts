// Phone layout spec (docs/specs/m2-phone-layout.md), chunk 5: the menu-mode screens on phones (the
// main menu field, the face-off on halftime, final and the intro, the box score and log tables,
// settings and controls). Engineer's focused tests for the pure rules, the CSS and the screens'
// structure in the fake DOM; the acceptance tests are test-writer's. The fake DOM measures nothing,
// so the measured fits (nickname size, codes, dense tables) are checked in the browser, not here.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TOUCH_CONTROLS } from "../src/ui/app";
import { dropOrder, fitDenseTable } from "../src/ui/denseTable";
import { faceoffBand, fitFaceoffBand, fitNameSize, lineScoreTable, nameCode, PHONE_FACEOFF } from "../src/ui/faceoff";
import { CLIPBOARD, clipInk, diagramBox, diagramFit } from "../src/ui/clipboard";
import { NO_INSETS } from "../src/ui/layout";
import { shortGeometry } from "../src/ui/phone";
import { clipDiagramView, loopSide, SplashLoop, wordmarkOneLine } from "../src/ui/splash";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { simGames } from "./sim-games";

const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
type Any = Record<string, unknown>;

/** The chunk 5 block of styles.css: from its banner to the end of the file. */
const chunk5 = css.slice(css.lastIndexOf("/*", css.indexOf("phone menu screens (chunk 5)")));

describe("main menu on an upright phone (Every screen, Main menu)", () => {
  it("the wordmark is one line only where it fits the frame, else two", () => {
    expect(wordmarkOneLine(358, 358)).toBe(true);
    expect(wordmarkOneLine(359, 358)).toBe(false);
    expect(wordmarkOneLine(358.4, 358)).toBe(true);
  });

  // Replaced by docs/specs/m2-clipboard-menu.md (CL4, CL19): the play on the sheet takes diagramFit on
  // the sheet's inner width and the room under the brand; the phone board's chrome is 8 px plus 16 px a side.
  it("the play: diagramFit on the sheet's inner width (the window less 2 * (8 + 16) px and the side insets) and the room under the brand", () => {
    const P = CLIPBOARD.chrome.phone;
    const inner = (w: number, insets = 0): number => w - 2 * (P.board.side + P.sheet.side) - insets;
    expect(inner(390)).toBe(342);
    // 390 by 844: plenty of room, 40 yards across the full 342 px.
    expect(diagramFit(inner(390), 400)).toMatchObject({ yards: 40, width: 342 });
    // Short of room: whole yards at 5.25 px, never under 24.
    expect(diagramFit(inner(390), 126)).toMatchObject({ s: 5.25, yards: 24 });
    expect(diagramFit(inner(390), 125)).toBeNull();
    // 320 wide: the sheet is 272 px inside, under 55.3 * 5.25, so never.
    expect(diagramFit(inner(320), 1000)).toBeNull();
    // A notch's insets come off the width.
    expect(diagramFit(inner(844, 94), 300)?.s).toBeCloseTo(Math.min(702 / 55.3, 300 / 40), 10);
  });

  it("the diagram has no camera: one view for the whole loop, the box fixed (CL13)", () => {
    const fit = diagramFit(342, 126) as NonNullable<ReturnType<typeof diagramFit>>;
    const v = clipDiagramView(fit, () => 14);
    expect(v.turn).toBeUndefined();
    expect(v.window).toBeUndefined();
    expect(v.cameraY).toBe(diagramBox(24).top);
  });

  it("the offense attacks up whoever has the ball: the markers swap with the offense, the O always the team with the ball (CL15)", () => {
    const peek = { away: { index: 0, nickname: "Lanterns" }, home: { index: 2, nickname: "Herons" } };
    const ink = clipInk(peek);
    expect(loopSide(0, "away", ink)).toEqual({ offense: "away", ink });
    expect(loopSide(0, "home", ink)).toEqual({ offense: "home", ink: { O: ink.X, X: ink.O } });
    expect(loopSide(1, "home", ink)).toEqual({ offense: "away", ink });
    // Neutral: one ink both ways.
    expect(loopSide(1, "away", clipInk(null)).ink).toEqual(clipInk(null));
  });

  it("a hidden tab pauses the loop's clock: on return it carries on from the same moment", () => {
    const loop = new SplashLoop() as unknown as Any & SplashLoop;
    loop["born"] = 1000;
    loop.setHidden(true, 2000);
    loop.setHidden(true, 2500);
    loop.setHidden(false, 4000);
    expect(loop["born"]).toBe(3000);
    loop.setHidden(false, 5000);
    expect(loop["born"]).toBe(3000);
  });

  it("a restart while the tab is hidden keeps the loop held (review note 1; source check: the fake canvas has no 2D context, so run() returns before its clock)", () => {
    const src = readFileSync(join(import.meta.dirname, "../src/ui/splash.ts"), "utf8");
    const run = src.slice(src.indexOf("  run(canvas"), src.indexOf("  setScene("));
    expect(run).not.toMatch(/this\.hiddenAt = null/);
    expect(run).toMatch(/if \(this\.hiddenAt !== null\) this\.hiddenAt = this\.born;/);
  });
});

describe("the face-off on a phone (DESIGN.md Pregame, On a phone)", () => {
  it("the band heights and the nickname's floor are the spec's", () => {
    expect(PHONE_FACEOFF.pregame).toBe(140);
    expect(PHONE_FACEOFF.hero).toBe(160);
    expect(PHONE_FACEOFF.intro).toBe(200);
    expect(PHONE_FACEOFF.pad).toBe(16);
    expect(PHONE_FACEOFF.nameFloor).toBe(22);
    expect(PHONE_FACEOFF.score).toBe(56);
  });

  it("the nickname shrinks to fit across and down, never over its size and never under 22", () => {
    expect(fitNameSize({ width: 100, height: 53, at: 56, avail: 120, room: 60 })).toBe(56);
    expect(fitNameSize({ width: 200, height: 53, at: 56, avail: 100, room: 60 })).toBe(28);
    expect(fitNameSize({ width: 100, height: 53, at: 56, avail: 120, room: 40 })).toBeCloseTo(42, 0);
    expect(fitNameSize({ width: 500, height: 53, at: 56, avail: 100, room: 60 })).toBe(22);
    expect(fitNameSize({ width: 100, height: 53, at: 56, avail: 120, room: -10 })).toBe(22);
  });

  it("R18: when either nickname fails at 22 px, both halves show their codes; when both fit, both nicknames; the band's label keeps the nicknames", () => {
    installFakeDom();
    (globalThis as Any)["getComputedStyle"] = () => ({ rowGap: "4px" });
    const team = (nickname: string, code: string) => ({ fill: "#123", ring: "#fff", place: "Glass Lake", nickname, code });
    // A fake width: 5 px a letter per px of font size over 22 (BADGERHOUNDS at 22 px is 12 * 10 = 120).
    const measure = (band: FakeEl): void => {
      (band as unknown as Any)["clientWidth"] = 320;
      for (const n of band.querySelectorAll(".fo-name")) {
        Object.defineProperty(n, "scrollWidth", { get: () => n.textContent.length * 10 * (parseFloat(n.style["font-size"] ?? n.style["fontSize"] ?? "22") / 22), configurable: true });
        Object.defineProperty(n, "offsetHeight", { get: () => 20, configurable: true });
      }
    };
    const long = faceoffBand({ away: team("Badgerhounds", "BGH"), home: team("Cranes", "CRN") }, { you: "away", scores: { away: 3, home: 0 } }) as unknown as FakeEl;
    measure(long);
    // Room: 320 / 2 - 16 - 32 - 6 = 106; "BADGERHOUNDS" at 22 is 120.
    const r = fitFaceoffBand(long as unknown as HTMLElement, PHONE_FACEOFF.hero, 1);
    expect(r.codes).toBe(true);
    expect(long.querySelectorAll(".fo-name").map((n) => n.textContent)).toEqual(["BGH", "CRN"]);
    expect(long.getAttribute("aria-label")).toBe("Badgerhounds 3, Cranes 0");
    // A second fit (a resize) starts from the nicknames again.
    (long as unknown as Any)["clientWidth"] = 2000;
    expect(fitFaceoffBand(long as unknown as HTMLElement, PHONE_FACEOFF.hero, 1).codes).toBe(false);
    expect(long.querySelectorAll(".fo-name").map((n) => n.textContent)).toEqual(["Badgerhounds", "Cranes"]);
    const short = faceoffBand({ away: team("Cranes", "CRN"), home: team("Herons", "HER") }, { you: "away" }) as unknown as FakeEl;
    measure(short);
    expect(fitFaceoffBand(short as unknown as HTMLElement, PHONE_FACEOFF.pregame, 1).codes).toBe(false);
    expect(short.querySelectorAll(".fo-name").map((n) => n.textContent)).toEqual(["Cranes", "Herons"]);
    // Desktop builds no codes: nothing to swap.
    const desk = faceoffBand({ away: { fill: "#123", ring: "#fff", place: "Glass Lake", nickname: "Badgerhounds" }, home: { fill: "#123", ring: "#fff", place: "Glass Lake", nickname: "Cranes" } }, { you: "away" }) as unknown as FakeEl;
    expect(desk.querySelectorAll(".fo-name").every((n) => n.getAttribute("data-code") === null)).toBe(true);
  });

  it("R21 2: both cities step down together, 17, 15, 13 px times the capped scale, then 13, to the first size where every word fits", () => {
    installFakeDom();
    (globalThis as Any)["getComputedStyle"] = () => ({ rowGap: "4px" });
    const team = (place: string, nickname: string) => ({ fill: "#123", ring: "#fff", place, nickname, code: nickname.slice(0, 3).toUpperCase() });
    // A fake width: a word is 0.6 em a letter; a city's min-content width is its longest word's.
    const model = (band: FakeEl, width: number): void => {
      (band as unknown as Any)["clientWidth"] = width;
      for (const n of band.querySelectorAll(".fo-name")) {
        Object.defineProperty(n, "scrollWidth", { get: () => 10, configurable: true });
        Object.defineProperty(n, "offsetHeight", { get: () => 20, configurable: true });
      }
      for (const c of band.querySelectorAll(".fo-city")) {
        Object.defineProperty(c, "offsetWidth", { get: () => (c.style["width"] === "min-content" ? Math.max(...c.textContent.split(" ").map((w) => w.length)) * 0.6 * parseFloat(c.style["fontSize"] ?? "17") : 999), configurable: true });
      }
    };
    const sizes = (band: FakeEl): string[] => band.querySelectorAll(".fo-city").map((c) => c.style["fontSize"] as string);
    // Room at 320: 106 px. "Brightwater" (11 letters): 112 at 17, 99 at 15.
    const a = faceoffBand({ away: team("Brightwater", "Owls"), home: team("Prairie Rock", "Cranes") }, { you: "home" }) as unknown as FakeEl;
    model(a, 320);
    const ra = fitFaceoffBand(a as unknown as HTMLElement, PHONE_FACEOFF.pregame, 1);
    expect([ra.city, ra.cityOver]).toEqual([15, false]);
    expect(sizes(a)).toEqual(["15px", "15px"]);
    expect(a.querySelectorAll(".fo-city").every((c) => c.style["width"] === "")).toBe(true);
    // Short cities stay at 17 times the scale (capped at 1.25 by the caller).
    const b = faceoffBand({ away: team("Elm", "Owls"), home: team("Oak Hill", "Cranes") }, { you: "home" }) as unknown as FakeEl;
    model(b, 320);
    expect(fitFaceoffBand(b as unknown as HTMLElement, PHONE_FACEOFF.pregame, 1.25).city).toBe(21.25);
    // At 125%: 21.25 and 18.75 fail for "Brightwater" (140, 124), 16.25 (107) fails, then 13 (86) fits.
    model(a, 320);
    expect(fitFaceoffBand(a as unknown as HTMLElement, PHONE_FACEOFF.pregame, 1.25).city).toBe(13);
    // Too narrow even at 13: the last step, reported.
    model(a, 200);
    expect(fitFaceoffBand(a as unknown as HTMLElement, PHONE_FACEOFF.pregame, 1)).toMatchObject({ city: 13, cityOver: true });
    // Every half's words are held to the room beside the disc.
    expect(a.querySelectorAll(".fo-words").map((w) => w.style["maxWidth"])).toEqual(["46px", "46px"]);
  });

  it("R21 1 and 2 CSS: the tape's two-line row and the pregame sheet's phone geometry, phones only", () => {
    expect(chunk5).toMatch(/html\.layout-stacked \.tape-row \{[^}]*grid-template-areas:\s*"label label label label"\s*"away-val away-bar home-bar home-val";[^}]*row-gap: 4px;/);
    for (const [cls, area] of [["tape-label", "label"], ["tape-bar\\.away", "away-bar"], ["tape-bar\\.home", "home-bar"], ["tape-val\\.home", "home-val"]]) expect(chunk5).toMatch(new RegExp(`html\\.layout-stacked \\.tape-row > \\.${cls} \\{\\s*grid-area: ${area};`));
    expect(chunk5).toMatch(/html\.layout-stacked \.menu-frame > \.sheet\.pregame-sheet \{[^}]*padding: 16px calc\(var\(--safe-right\) \+ 16px\) calc\(var\(--safe-bottom\) \+ 16px\) calc\(var\(--safe-left\) \+ 16px\);[^}]*border-radius: var\(--radius-lg\) var\(--radius-lg\) 0 0;/);
    expect(chunk5).toMatch(/html\.layout-stacked \.fo-city \{\s*overflow-wrap: normal;\s*word-break: normal;/);
    // Desktop's one-line row is untouched.
    expect(css.slice(0, css.indexOf("phone menu screens (chunk 5)"))).toMatch(/\.tape-row \{\s*display: grid;\s*grid-template-columns: auto 1fr auto 1fr auto;/);
  });

  it("halftime and final bands are marked as scored (160 px), pregame's is not (140 px)", () => {
    installFakeDom();
    const t = { fill: "#123", ring: "#fff", place: "Glass Lake", nickname: "Cranes" };
    expect((faceoffBand({ away: t, home: t }, { you: "away" }) as unknown as FakeEl).classes).toEqual(["faceoff"]);
    expect((faceoffBand({ away: t, home: t }, { you: "away", scores: { away: 3, home: 0 } }) as unknown as FakeEl).classes).toEqual(["faceoff", "scored"]);
    expect(chunk5).toMatch(/html\.layout-stacked \.faceoff \{\s*--fo-h: 140px;/);
    expect(chunk5).toMatch(/html\.layout-stacked \.faceoff\.scored \{\s*--fo-h: 160px;/);
    expect(chunk5).toMatch(/html\.layout-stacked \.intro-band \{\s*--fo-h: 200px;/);
    expect(chunk5).toMatch(/html\.layout-stacked \.fo-name \{[^}]*white-space: nowrap;/);
    expect(chunk5).toMatch(/html\.layout-stacked \.fo-score \{\s*font-size: calc\(56px \* min\(var\(--text-scale\), 1\.25\)\);/);
  });

  it("the line score carries the code beside the nickname only when given (phones); a screen reader hears the nickname", () => {
    installFakeDom();
    const row = (code?: string) => ({ fill: "#123", nickname: "Badgerhounds", ...(code === undefined ? {} : { code }), byPeriod: [0, 3, 0, 0, 7], total: 10 });
    const desktop = lineScoreTable({ heads: ["1st", "2nd", "3rd", "4th", "OT"], rows: { away: row(), home: row() } }) as unknown as FakeEl;
    expect(desktop.querySelectorAll(".code")).toHaveLength(0);
    expect(desktop.textContent).toContain(" Badgerhounds");
    const phone = lineScoreTable({ heads: ["1st", "2nd", "3rd", "4th", "OT"], rows: { away: row("BGH"), home: row("BGH") } }) as unknown as FakeEl;
    expect(phone.querySelectorAll(".nick")).toHaveLength(2);
    expect(phone.querySelectorAll(".code")).toHaveLength(2);
    const [nick, code] = nameCode("Badgerhounds", "BGH") as unknown as FakeEl[];
    expect(nick?.getAttribute("aria-hidden")).toBeNull();
    expect(code?.getAttribute("aria-hidden")).toBe("true");
    expect(chunk5).toMatch(/table\.codes \.code \{\s*display: inline;/);
    expect(chunk5).toMatch(/table\.codes \.nick \{\s*display: none;/);
  });
});

describe("dense tables on a phone", () => {
  it("drop order: listed columns in order, never the name (column 0), junk ignored", () => {
    expect(dropOrder(undefined)).toEqual([]);
    expect(dropOrder("")).toEqual([]);
    expect(dropOrder("5")).toEqual([5]);
    expect(dropOrder("5, 1")).toEqual([5, 1]);
    expect(dropOrder("0,x,2")).toEqual([2]);
  });

  it("at 200% text a table becomes two-line rows: the header row hidden, each value labelled by its column", () => {
    installFakeDom();
    const g = globalThis as Any;
    g["getComputedStyle"] = () => ({ paddingLeft: "0px", paddingRight: "0px" });
    const tr = (...cells: string[]): FakeEl => {
      const r = new FakeEl("tr");
      cells.forEach((c, i) => {
        const el = new FakeEl(i === 0 ? "th" : "td");
        el.append(c);
        r.append(el);
      });
      return r;
    };
    const table = new FakeEl("table");
    table.className = "box";
    table.append(tr("Player", "Att", "Yds"), tr("#27 H. Ridgewell (Rattlers)", "12", "54"));
    expect(fitDenseTable(table as unknown as HTMLElement, true)).toBe("lines");
    expect(table.has("lines")).toBe(true);
    const [head, body] = table.elements;
    expect(head?.has("head")).toBe(true);
    expect(body?.elements.map((c) => c.getAttribute("data-label"))).toEqual([null, "Att", "Yds"]);
    expect(chunk5).toMatch(/table\.box\.lines tr\.head \{\s*display: none;/);
    expect(chunk5).toMatch(/table\.box\.lines td::before \{\s*content: attr\(data-label\) " ";/);
  });

  it("44 px rows in touch mode, 32 with a mouse; never a sideways scroll in the chunk's CSS", () => {
    expect(chunk5).toMatch(/html\.layout-stacked table\.box tr \{\s*height: 32px;/);
    expect(chunk5).toMatch(/html\.layout-stacked\.input-touch table\.box tr \{\s*height: 44px;/);
    expect(chunk5).not.toMatch(/overflow-x:\s*(auto|scroll)/);
  });
});

describe("chunk 5 CSS: phones only, the house rules", () => {
  it("every rule is under a phone class (desktop unchanged)", () => {
    const body = chunk5.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = [...body.matchAll(/([^{}]+)\{/g)].map((m) => (m[1] as string).trim()).filter((s) => !s.startsWith("@"));
    expect(selectors.length).toBeGreaterThan(20);
    // Review note 5: the code and nickname spans' rules are scoped too.
    for (const sel of selectors) for (const one of sel.split(",").map((x) => x.trim())) expect(one.startsWith("html.layout-stacked") || one.startsWith("html.layout-short"), one).toBe(true);
  });

  it("no gradients and no touch-action: none", () => {
    expect(chunk5).not.toMatch(/gradient/i);
    expect(chunk5).not.toMatch(/touch-action:\s*none/);
  });

  it("menu-mode frames: 16 px plus the side insets, at least the window's height, rows at the bottom", () => {
    expect(chunk5).toMatch(/html\.layout-stacked \.menu-frame \{[^}]*min-height: 100%;[^}]*calc\(var\(--safe-right\) \+ 16px\)[^}]*calc\(var\(--safe-left\) \+ 16px\)/);
    expect(chunk5).toMatch(/html\.layout-stacked \.menu-frame > \.sheet > \.rows \{\s*margin-top: auto;/);
  });

  // Amended by the clipboard spec (CL6, CL19): the main menu's frame is the board, full bleed, its padding
  // the phone chrome plus the insets; the rows sit at the bottom of the sheet.
  it("the main menu on a phone: the board full bleed with no radius or ring, its padding with the insets; the rows at the bottom of the sheet", () => {
    expect(chunk5).toMatch(/html\.layout-stacked \.menu-frame\.splash \{[^}]*padding: 0;/);
    expect(chunk5).toMatch(/html\.layout-stacked \.menu-frame\.splash > \.clip-board \{[^}]*border-radius: 0;[^}]*box-shadow: none;[^}]*padding: var\(--clip-board-top\) calc\(var\(--clip-board-side\) \+ var\(--safe-right\)\) calc\(var\(--clip-board-bottom\) \+ var\(--safe-bottom\)\) calc\(var\(--clip-board-side\) \+ var\(--safe-left\)\);/);
    expect(chunk5).toMatch(/--clip-board-top: calc\(40px \+ var\(--safe-top\)\);/);
    expect(chunk5).toMatch(/\.clip-sheet > \.menu-band > \.menu-rows-col \{\s*margin-top: auto;/);
    // Sideways: the rows at the bottom of their column.
    expect(chunk5).toMatch(/html\.layout-short \.clip-sheet > \.menu-band > \.menu-rows-col \{[^}]*justify-content: flex-end;/);
  });

  it("the wordmark is a fixed 44 px on a phone (PH29, R17); titles cap at 150% (R19); the face-off words and the hero line score cap at 125%", () => {
    // R17: a fixed size, with no text-scale term.
    expect(chunk5).toMatch(/\.wordmark\.small \{\s*font-size: var\(--menu-title-size\);/);
    // R19: phone screen titles cap at 150%.
    expect(chunk5).toMatch(/html\.layout-stacked \.panel h1,\s*html\.layout-stacked \.menu-title \{\s*font-size: calc\(44px \* min\(var\(--text-scale\), 1\.5\)\);/);
    expect(chunk5).toMatch(/html\.layout-stacked \.fo-name \{\s*font-size: calc\(56px \* min\(var\(--text-scale\), 1\.25\)\);/);
    expect(chunk5).toMatch(/\.line-score\.hero \{\s*font-size: calc\(22px \* min\(var\(--text-scale\), 1\.25\)\);/);
  });
});

describe("Controls' touch table", () => {
  it("R20 c's ten lines, word for word, in the player's words (no strip, mark or tile), no em dash", () => {
    expect(TOUCH_CONTROLS).toEqual([
      ["Pick a row", "Tap it"],
      ["Preview a call", "Hold its row to see it on the field. Lift to call it, slide off to cancel"],
      ["Go back", "Tap Back, or use your phone's back gesture or button"],
      ["Pause", "Tap Menu at the top right"],
      ["Last play, details, replay", "Tap the Last play lines, or the Last play button at the top right"],
      ["Skip a play or change its speed", "Tap Skip or Speed at the bottom while the play runs"],
      ["Player card", "Tap a player on the field. Previous and Next, or a swipe on the card, page it"],
      ["Replay", "Play, step or jump with the buttons; drag or tap the bar"],
      ["Game log", "Scroll it with a finger"],
      ["Matchup intro", "Tap anywhere to skip it"],
    ]);
    for (const [what, how] of TOUCH_CONTROLS) expect(`${what} ${how}`).not.toMatch(/strip|mark|tile|\u2014/i);
  });
});

// ---------------------------------------------------------------- the screens in the fake DOM

describe("the App's chunk 5 screens", () => {
  const saved = { doc: (globalThis as Any)["document"], gcs: (globalThis as Any)["getComputedStyle"] };
  afterEach(() => {
    (globalThis as Any)["document"] = saved.doc;
    (globalThis as Any)["getComputedStyle"] = saved.gcs;
  });

  function phoneApp(w: number, h: number, input: "keys" | "touch" = "keys"): { hh: ReturnType<typeof appHarness>; app: Any } {
    installFakeDom(w, h);
    const html = new FakeEl("html");
    (globalThis as Any)["document"] = { ...(globalThis as unknown as { document: object }).document, documentElement: html };
    (globalThis as Any)["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
    const g = simGames(1)[0] as ReturnType<typeof simGames>[number];
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const app = hh.app as unknown as Any;
    const small = new FakeEl("div");
    small.append(new FakeEl("p"));
    Object.assign(app, { insetProbe: undefined, render: () => undefined, animator: { redraw: () => undefined, cameraY: () => 0 }, inputMode: input, pressed: null });
    (app["root"] as Any)["small"] = small;
    hh.call("onResize");
    return { hh, app };
  }

  const content = (r: { hh: ReturnType<typeof appHarness> }): FakeEl => {
    const wrap = new FakeEl("div");
    wrap.append(...(r.hh.call<FakeEl[]>("panelContent")));
    return wrap;
  };

  it("the box score's tabs are a wrapping strip on a phone: Back on its own line, the shown tab marked; a column of rows on desktop", () => {
    const r = phoneApp(390, 660);
    r.app["stack"] = [{ id: "game" }, { id: "box", tab: "Kicking" }];
    const rows = content(r).querySelector(".rows") as FakeEl;
    expect(rows.has("tab-strip")).toBe(true);
    const buttons = rows.querySelectorAll(".row");
    expect(buttons).toHaveLength(6);
    expect(buttons.filter((b) => b.has("shown-tab")).map((b) => b.textContent)).toEqual([expect.stringContaining("Kicking")]);
    expect(buttons.filter((b) => b.has("back-row")).map((b) => b.textContent)).toEqual([expect.stringContaining("Back")]);
    const d = phoneApp(1280, 720);
    d.app["stack"] = [{ id: "game" }, { id: "box", tab: "Kicking" }];
    expect((content(d).querySelector(".rows") as FakeEl).has("tab-strip")).toBe(false);
  });

  it("Settings' notes sit under the labels on a phone, not on desktop", () => {
    const r = phoneApp(390, 660);
    r.app["stack"] = [{ id: "game" }, { id: "settings" }];
    expect((content(r).querySelector(".rows") as FakeEl).has("notes-under")).toBe(true);
    const d = phoneApp(1280, 720);
    d.app["stack"] = [{ id: "game" }, { id: "settings" }];
    expect((content(d).querySelector(".rows") as FakeEl).has("notes-under")).toBe(false);
  });

  it("Controls leads with the touch table in touch mode on a phone, then the keys; keys only otherwise", () => {
    const touch = phoneApp(390, 660, "touch");
    touch.app["stack"] = [{ id: "controls" }];
    const body = touch.hh.call<FakeEl[]>("screenBody", { id: "controls" });
    expect(body.map((e) => e.tagName)).toEqual(["h3", "table", "h3", "table"]);
    expect(body[0]?.textContent).toBe("Touch");
    expect(body[1]?.has("touch-keys")).toBe(true);
    expect(body[1]?.elements).toHaveLength(TOUCH_CONTROLS.length);
    expect(body[2]?.textContent).toBe("Keys");
    const keys = phoneApp(390, 660, "keys");
    expect(keys.hh.call<FakeEl[]>("screenBody", { id: "controls" }).map((e) => e.tagName)).toEqual(["table"]);
    const desk = phoneApp(1280, 720, "touch");
    expect(desk.hh.call<FakeEl[]>("screenBody", { id: "controls" }).map((e) => e.tagName)).toEqual(["table"]);
  });

  it("an open Controls screen follows an input mode flip (after the press), and only when its form changes", () => {
    const r = phoneApp(390, 660, "keys");
    r.app["stack"] = [{ id: "controls" }];
    r.hh.call("screenBody", { id: "controls" });
    let renders = 0;
    r.app["render"] = () => void renders++;
    r.hh.call("controlsFollowInput");
    expect(renders).toBe(0);
    r.app["inputMode"] = "touch";
    r.hh.call("controlsFollowInput");
    expect(renders).toBe(1);
    r.app["stack"] = [{ id: "settings" }];
    r.hh.call("controlsFollowInput");
    expect(renders).toBe(1);
  });

  it.each([
    ["box", { id: "box", tab: "Team" }],
    ["halftime", { id: "halftime", done: false }],
    ["end", { id: "end" }],
    ["details", { id: "details" }],
    ["controls", { id: "controls" }],
  ] as const)("short mode: %s takes R9's split form (content left, rows right; R20 a); pause and settings stay over the side column", (_, top) => {
    const r = phoneApp(750, 360);
    expect(r.app["layoutModeNow"]).toBe("short");
    r.app["stack"] = [{ id: "game" }, top];
    expect(r.hh.call<boolean>("shortSplit")).toBe(true);
    for (const other of [{ id: "pause" }, { id: "settings" }]) {
      r.app["stack"] = [{ id: "game" }, other];
      expect(r.hh.call<boolean>("shortSplit")).toBe(false);
    }
    const s = phoneApp(390, 660);
    s.app["stack"] = [{ id: "game" }, top];
    expect(s.hh.call<boolean>("shortSplit")).toBe(false);
  });

  it("Controls in menu mode (no game) stays a centered sheet, not the split", () => {
    const r = phoneApp(750, 360);
    r.app["game"] = null;
    r.app["stack"] = [{ id: "title" }, { id: "controls" }];
    expect(r.hh.call<boolean>("shortSplit")).toBe(false);
  });

  it("fitSheetRows decides on open, resize or text size, never on a box score tab change (review note 3)", () => {
    const r = phoneApp(320, 480);
    const top: Any = { id: "box", tab: "Team" };
    r.app["stack"] = [{ id: "game" }, top];
    const sheet = (rowsH: number): { panel: FakeEl; rows: FakeEl } => {
      const panel = new FakeEl("div");
      panel.classList.add("phone-sheet");
      const section = new FakeEl("section");
      const rows = new FakeEl("div");
      rows.classList.add("rows");
      section.append(rows);
      panel.append(section);
      Object.defineProperty(panel, "clientHeight", { get: () => 400, configurable: true });
      Object.defineProperty(rows, "offsetHeight", { get: () => rowsH, configurable: true });
      panel.querySelector = (sel: string): FakeEl | null => (sel === ":scope > section > .rows" ? rows : null);
      return { panel, rows };
    };
    const a = sheet(300);
    r.hh.call("fitSheetRows", a.panel);
    expect(a.rows.has("follow")).toBe(true);
    // The Game log tab's rows measure shorter: the choice is kept.
    top.tab = "Game log";
    const b = sheet(100);
    r.hh.call("fitSheetRows", b.panel);
    expect(b.rows.has("follow")).toBe(true);
    // A text size change decides again.
    r.app["settings"] = { ...(r.app["settings"] as object), textSize: 150 };
    const c = sheet(100);
    r.hh.call("fitSheetRows", c.panel);
    expect(c.rows.has("follow")).toBe(false);
    // So does a resize.
    ((globalThis as Any)["window"] as Any)["innerHeight"] = 500;
    const d = sheet(300);
    r.hh.call("fitSheetRows", d.panel);
    expect(d.rows.has("follow")).toBe(true);
    // And a new sheet (a new overlay) at the same size.
    r.app["stack"] = [{ id: "game" }, { id: "box", tab: "Game log" }];
    const e = sheet(100);
    r.hh.call("fitSheetRows", e.panel);
    expect(e.rows.has("follow")).toBe(false);
  });

  it("a running matchup intro is placed again on a layout change (review note 4)", () => {
    const r = phoneApp(390, 660);
    const el = new FakeEl("div");
    const band = new FakeEl("div");
    band.classList.add("intro-band");
    el.append(band);
    (band as unknown as Any)["clientWidth"] = 390;
    // The fake style has setProperty only.
    for (const e of [el, band]) (e.style as Any)["removeProperty"] = (k: string): void => void delete (e.style as Any)[k];
    r.app["intro"] = { el, skip: () => undefined, setHidden: () => undefined };
    r.hh.call("onResize");
    const first = el.style["--intro-top"];
    expect(first).toMatch(/px$/);
    expect(band.style["--fo-h"]).toBe("200px");
    // Turned sideways: placed for the short layout.
    ((globalThis as Any)["window"] as Any)["innerWidth"] = 750;
    ((globalThis as Any)["window"] as Any)["innerHeight"] = 360;
    r.hh.call("onResize");
    expect(r.app["layoutModeNow"]).toBe("short");
    expect(el.style["--intro-top"]).toMatch(/px$/);
    // To a desktop window: the phone placement is taken off.
    ((globalThis as Any)["window"] as Any)["innerWidth"] = 1280;
    ((globalThis as Any)["window"] as Any)["innerHeight"] = 720;
    r.hh.call("onResize");
    expect(el.style["--intro-top"]).toBeUndefined();
  });

  it("the short main menu: brand left, rows right in the side column's width; one column at 150% text", () => {
    const r = phoneApp(750, 360);
    const lay = r.hh.call<{ mode: string; band: string; side: number }>("phoneMenuLayout");
    expect(lay.mode).toBe("short");
    expect(lay.band).toBe("two");
    expect(lay).not.toHaveProperty("hero");
    expect(lay.side).toBe(shortGeometry(750, 360, NO_INSETS).side.width);
    (r.app["settings"] as Any)["textSize"] = 150;
    expect(r.hh.call<{ band: string }>("phoneMenuLayout").band).toBe("one");
    const s = phoneApp(390, 660);
    expect(s.hh.call<{ mode: string }>("phoneMenuLayout").mode).toBe("stacked");
    const d = phoneApp(1280, 720);
    expect(d.hh.call("phoneMenuLayout")).toBeNull();
  });

  // docs/specs/m2-clipboard-menu.md CL19: upright, when the play doesn't fit the room under the brand,
  // step 1 hides the tagline (visually), step 2 takes the rows to 44 px; each is measured; if it still
  // doesn't fit, both are undone and the play is hidden. The room here is what the browser would
  // measure for the art column with the steps on.
  it("the upright fit steps, in order, each measured; undone when the play still can't fit", () => {
    const r = phoneApp(390, 664);
    expect(r.app["layoutModeNow"]).toBe("stacked");
    const run = (base: number, keyHeight = 0): { frame: FakeEl; col: FakeEl; fit: unknown } => {
      const frame = new FakeEl("div");
      frame.setAttribute("class", "menu-frame splash");
      const col = new FakeEl("div");
      col.setAttribute("class", "menu-art-col");
      frame.append(col);
      const k = (r.app["fitNow"] as { k?: number } | undefined)?.k ?? 1;
      Object.defineProperty(col, "getBoundingClientRect", {
        value: () => {
          const hgt = (base + (frame.has("fit-tagline") ? 30 : 0) + (frame.has("fit-rows44") ? 40 : 0)) * k;
          return { left: 0, top: 0, width: 342 * k, height: hgt, right: 342 * k, bottom: hgt };
        },
      });
      r.hh.call("fitPhoneClipboard", frame, col, keyHeight);
      return { frame, col, fit: r.app["menuDiagram"] };
    };
    // Room enough: no step.
    const a = run(126);
    expect([a.frame.has("fit-tagline"), a.frame.has("fit-rows44"), a.frame.has("no-art")]).toEqual([false, false, false]);
    expect(a.fit).toMatchObject({ yards: 24 });
    // The key's line comes off the room first: 126 less 25 doesn't fit, the tagline step does.
    const k = run(126, 25);
    expect([k.frame.has("fit-tagline"), k.frame.has("fit-rows44")]).toEqual([true, false]);
    // Step 1 is enough.
    const b = run(100);
    expect([b.frame.has("fit-tagline"), b.frame.has("fit-rows44"), b.frame.has("no-art")]).toEqual([true, false, false]);
    expect(b.fit).toMatchObject({ yards: 24 });
    // Both steps.
    const c = run(80);
    expect([c.frame.has("fit-tagline"), c.frame.has("fit-rows44"), c.frame.has("no-art")]).toEqual([true, true, false]);
    expect(c.fit).toMatchObject({ yards: 28 });
    // Still not: both undone, the play hidden and its column gone.
    const d = run(40);
    expect([d.frame.has("fit-tagline"), d.frame.has("fit-rows44"), d.frame.has("no-art")]).toEqual([false, false, true]);
    expect(d.fit).toBeNull();
    expect(d.col.parentElement).toBeNull();
  });

  // Coordinator FLAG 1 (CL20, CL25, seen at 844x390 with a save): the play's room ends where the board's
  // and the sheet's bottom padding leave the window, less the key's line; sideways, a board taller than
  // the window takes the rows to 44 px first. The rects are what the browser measured at 844x390.
  it("sideways: the play's room stops at the window's bottom less the chrome and the key; a board taller than the window takes fit-rows44", () => {
    const r = phoneApp(844, 390);
    expect(r.app["layoutModeNow"]).toBe("short");
    const k = (r.app["fitNow"] as { k?: number } | undefined)?.k ?? 1;
    const rect = (left: number, top: number, width: number, height: number): unknown => ({ left: left * k, top: top * k, width: width * k, height: height * k, right: (left + width) * k, bottom: (top + height) * k });
    const run = (boardH: number, rowsCut: number): { frame: FakeEl; fit: unknown } => {
      const frame = new FakeEl("div");
      frame.setAttribute("class", "menu-frame splash");
      const board = new FakeEl("div");
      board.setAttribute("class", "clip-board");
      const col = new FakeEl("div");
      col.setAttribute("class", "menu-art-col");
      frame.append(board);
      board.append(col);
      // fit-rows44 shortens the rows column, and with it the band, the art column and the board.
      const cut = (): number => (frame.has("fit-rows44") ? rowsCut : 0);
      Object.defineProperty(board, "getBoundingClientRect", { value: () => rect(0, 0, 844, boardH - cut()) });
      // The art column runs from 189 to the band's bottom, 24 px over the board's bottom (sheet 16 + board 8).
      Object.defineProperty(col, "getBoundingClientRect", { value: () => rect(24, 189, 425.5, boardH - cut() - 24 - 189) });
      r.hh.call("fitPhoneClipboard", frame, col, 25);
      return { frame, fit: r.app["menuDiagram"] };
    };
    // With a save as measured: a 430 px board; fit-rows44 takes 24 px off, still 16 px over. The play
    // fits the visible room, 390 - 24 - 189 - 25 = 152 px tall (28 yards at 5.25 px), not the 193 px the column has.
    const a = run(430, 24);
    expect(a.frame.has("fit-rows44")).toBe(true);
    expect(a.fit).toMatchObject({ yards: 28, height: 147 });
    expect(189 + (a.fit as { height: number }).height + 25).toBeLessThanOrEqual(390 - 24);
    // A board that fits: no step, and the column's own room.
    const b = run(390, 24);
    expect(b.frame.has("fit-rows44")).toBe(false);
    expect((b.fit as { height: number }).height).toBeLessThanOrEqual(390 - 24 - 189 - 25);
    // Upright never takes the sideways step on the board's height alone.
    const u = phoneApp(390, 844);
    const frame = new FakeEl("div");
    frame.setAttribute("class", "menu-frame splash");
    const board = new FakeEl("div");
    board.setAttribute("class", "clip-board");
    frame.append(board);
    Object.defineProperty(board, "getBoundingClientRect", { value: () => rect(0, 0, 390, 900) });
    u.hh.call("fitPhoneClipboard", frame, null, 0);
    expect(frame.has("fit-rows44")).toBe(false);
  });

  // Coordinator FLAG 2 (seen at 390x844 with a save) and re-review note 1: a height-limited play is
  // narrower than the sheet; upright it and its key are centered on whole pixels (a half pixel blurs
  // the 1 px rules); sideways and on desktop they stay left aligned.
  it("upright, the play and its key are centered on whole-pixel offsets; sideways and desktop stay left aligned", () => {
    expect(chunk5).toMatch(/html\.layout-stacked \.menu-art-col > \.menu-art \{\s*left: var\(--diagram-x, 0px\);\s*\}/);
    expect(chunk5).toMatch(/html\.layout-stacked \.menu-art-col > \.diagram-key \{\s*left: var\(--key-x, 0px\);\s*\}/);
    const short = /html\.layout-short \.menu-art-col > \.menu-art,\s*html\.layout-short \.menu-art-col > \.diagram-key \{\s*left: 0;\s*\}/;
    expect(chunk5).toMatch(short);
    expect(chunk5.search(short)).toBeGreaterThan(chunk5.indexOf("left: var(--key-x, 0px);"));
    // No translate anywhere on the play or its key (the half-pixel source).
    expect(css).not.toMatch(/\.menu-art[^{]*\{[^}]*translateX/);
    expect(css).not.toMatch(/\.diagram-key[^{]*\{[^}]*translateX/);
  });

  it("the offsets: floor((column - width) / 2), so an odd gap lands on a whole pixel", () => {
    const r = phoneApp(390, 844);
    const k = (r.app["fitNow"] as { k?: number } | undefined)?.k ?? 1;
    const frame = new FakeEl("div");
    frame.setAttribute("class", "menu-frame splash");
    const col = new FakeEl("div");
    col.setAttribute("class", "menu-art-col");
    const key = new FakeEl("p");
    key.setAttribute("class", "diagram-key has-save");
    col.append(key);
    frame.append(col);
    (r.app["root"] as Any)["menu"] = frame;
    const rect = (w: number, h: number): unknown => ({ left: 0, top: 0, width: w * k, height: h * k, right: w * k, bottom: h * k });
    Object.defineProperty(col, "getBoundingClientRect", { value: () => rect(342, 200) });
    let keyW = 153.3;
    Object.defineProperty(key, "getBoundingClientRect", { value: () => rect(keyW, 17) });
    r.hh.call("placeDiagram", col, { s: 290 / 55.3, yards: 33, width: 291, height: 173 });
    // (342 - 291) / 2 = 25.5: 25 px, a whole pixel. The key: (342 - 153.3) / 2 = 94.35: 94 px.
    expect(col.style["--diagram-x"]).toBe("25px");
    expect(key.style["--key-x"]).toBe("94px");
    // A new loop's key words are re-centered.
    keyW = 200;
    r.hh.call("clearDiagramKey");
    expect(key.style["--key-x"]).toBe("71px");
  });

  it("the fit-step CSS: the tagline visually hidden (still read), the rows 44 px and 4 px apart, never under 44", () => {
    expect(chunk5).toMatch(/html\.layout-stacked \.menu-frame\.splash\.fit-tagline \.tagline \{[^}]*position: absolute;[^}]*width: 1px;[^}]*height: 1px;[^}]*overflow: hidden;/);
    expect(chunk5).not.toMatch(/\.fit-tagline \.tagline \{[^}]*display: none/);
    expect(chunk5).toMatch(/\.fit-rows44 \.menu-rows-col > \.rows \{\s*gap: 4px;/);
    expect(chunk5).toMatch(/\.fit-rows44 \.menu-rows-col > \.rows > \.row \{\s*min-height: 44px;/);
  });

  it("no play at 150% text and up, or without Canvas 2D (the brand column has no art column)", () => {
    const r = phoneApp(390, 844);
    Object.assign(r.app, { menuArt: new FakeEl("canvas"), canvas2d: true, loading: null, stack: [{ id: "title" }], storage: true, saveFailed: false, hasSave: false, checking: false });
    const has = (): boolean => r.hh.call<FakeEl[]>("splashBrand", false).some((e) => e.has("menu-art-col"));
    expect(has()).toBe(true);
    (r.app["settings"] as Any)["textSize"] = 150;
    expect(has()).toBe(false);
    (r.app["settings"] as Any)["textSize"] = 100;
    r.app["canvas2d"] = false;
    expect(has()).toBe(false);
  });
});
