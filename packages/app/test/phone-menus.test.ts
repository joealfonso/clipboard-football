// Phone layout spec (docs/specs/m2-phone-layout.md), chunk 5: the menu-mode screens on phones (the
// main menu field, the face-off on halftime, final and the intro, the box score and log tables,
// settings and controls). Engineer's focused tests for the pure rules, the CSS and the screens'
// structure in the fake DOM; the acceptance tests are test-writer's. The fake DOM measures nothing,
// so the measured fits (nickname size, codes, dense tables) are checked in the browser, not here.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CONTROL_KEYS, TOUCH_CONTROLS } from "../src/ui/app";
import { dropOrder, fitDenseTable } from "../src/ui/denseTable";
import { faceoffBand, fitFaceoffBand, fitNameSize, lineScoreTable, nameCode, PHONE_FACEOFF } from "../src/ui/faceoff";
import type { FieldScene } from "../src/ui/field";
import { cameraAt, COLUMN_YARDS, NO_INSETS } from "../src/ui/layout";
import { shortGeometry } from "../src/ui/phone";
import { menuScene, PHONE_MENU, phoneMenuField, portraitCameras, portraitScene, portraitView, SplashLoop, wordmarkOneLine } from "../src/ui/splash";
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

  it("the field: s from the width less the side insets over 55.3 yards; shown iff at least 30 yards, under 150% text, with Canvas 2D", () => {
    const s = 390 / COLUMN_YARDS;
    const at = (room: number, textSize = 100, canvas2d = true): ReturnType<typeof phoneMenuField> => phoneMenuField({ width: 390, room, insetLeft: 0, insetRight: 0, textSize, canvas2d });
    expect(at(200).s).toBeCloseTo(s, 10);
    expect(at(30 * s).show).toBe(true);
    expect(at(30 * s - 1).show).toBe(false);
    expect(at(30 * s).yards).toBeCloseTo(PHONE_MENU.minYards, 10);
    expect(at(400, 150).show).toBe(false);
    expect(at(400, 125).show).toBe(true);
    expect(at(400, 100, false).show).toBe(false);
    const inset = phoneMenuField({ width: 844, room: 300, insetLeft: 47, insetRight: 47, textSize: 100, canvas2d: true });
    expect(inset.s).toBeCloseTo(750 / COLUMN_YARDS, 10);
  });

  it("the portrait view: full bleed, no turn, the column inside the insets, the line of scrimmage 70% down", () => {
    const v = portraitView(390, { height: 240, insetLeft: 0, insetRight: 0 }, () => 14);
    expect(v.turn).toBeUndefined();
    expect(v.width).toBe(390);
    expect(v.columnWidth).toBe(390);
    expect(v.height).toBe(240);
    expect(v.s).toBeCloseTo(390 / COLUMN_YARDS, 10);
    const iv = portraitView(844, { height: 240, insetLeft: 47, insetRight: 47 }, () => 14);
    expect(iv.ox).toBe(47);
    expect(iv.columnWidth).toBe(750);
  });

  it("the offense attacks up: a home possession swaps the end zones, the end names and the inks; away and neutral are as menuScene draws them", () => {
    const neutral = menuScene(null);
    expect(portraitScene(neutral, "home")).toEqual(neutral);
    const scene: FieldScene = { ...neutral, topName: "TOP", bottomName: "BOTTOM", endZones: { top: { fill: "#111" }, bottom: { fill: "#222" } }, ink: { O: { fill: "#a00" }, X: { fill: "#0a0" } } } as unknown as FieldScene;
    expect(portraitScene(scene, "away")).toBe(scene);
    const flipped = portraitScene(scene, "home") as unknown as Any;
    expect(flipped["topName"]).toBe("BOTTOM");
    expect(flipped["bottomName"]).toBe("TOP");
    expect(flipped["endZones"]).toEqual({ top: { fill: "#222" }, bottom: { fill: "#111" } });
    expect(flipped["ink"]).toEqual({ O: { fill: "#0a0" }, X: { fill: "#a00" } });
  });

  it("the camera: the line of scrimmage at the game's place at the set, then a pan only when the ball nears an edge, never back", () => {
    const yards = 32;
    const steps = 4;
    // The ball at 35, then 40, 60, 62 (going up the field).
    const ball = new Float32Array([0, 35, 1, 0, 40, 1, 0, 60, 1, 0, 62, 1]);
    const cams = portraitCameras({ steps, ball }, yards, 0.7, 5);
    expect(cams[0]).toBeCloseTo(cameraAt(35, yards, 0.7), 10);
    expect(cams[1]).toBeCloseTo(cams[0] as number, 10);
    // At 60 the ball is past the top edge less 5 yards: the camera follows it.
    expect(cams[2]).toBeGreaterThan(cams[1] as number);
    expect((cams[2] as number) - 60).toBeGreaterThanOrEqual(5 - 1e-9);
    expect(cams[3]).toBeGreaterThanOrEqual(cams[2] as number);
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

  it("a hidden tab holds a running crossfade too: its start moves on by the time away (review note 2)", () => {
    const real = new SplashLoop();
    const loop = real as unknown as Any;
    loop["born"] = 1000;
    loop["fade"] = { tv: {}, fs: {}, at: 1500 };
    real.setHidden(true, 2000);
    real.setHidden(false, 4000);
    expect(loop["born"]).toBe(3000);
    expect((loop["fade"] as { at: number }).at).toBe(3500);
    // No fade running: nothing to move.
    loop["fade"] = null;
    real.setHidden(true, 5000);
    real.setHidden(false, 6000);
    expect(loop["fade"]).toBeNull();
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
    expect(chunk5).toMatch(/\.menu-band > \.menu-rows-col \{\s*order: 3;\s*margin-top: auto;/);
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
      ["Replay", "Play, step or jump with the buttons; drag or tap the bar; Paths at the top draws each player's path"],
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

  it("Controls lists the replay keys, P for Paths included, at the end of the key table in every form (replay toggle spec, criterion 19)", () => {
    expect(CONTROL_KEYS.slice(-4).map(([k]) => k)).toEqual(["R", ", .", "< >", "P"]);
    expect(CONTROL_KEYS.find(([k]) => k === "P")?.[1]).toMatch(/^Paths:/);
    for (const [k, v] of CONTROL_KEYS) expect(`${k} ${v}`).not.toMatch(/\u2014/);
    for (const [w, ht, mode] of [[390, 660, "touch"], [390, 660, "keys"], [1280, 720, "keys"]] as const) {
      const r = phoneApp(w, ht, mode);
      r.app["stack"] = [{ id: "controls" }];
      const tables = r.hh.call<FakeEl[]>("screenBody", { id: "controls" }).filter((e) => e.tagName === "table");
      const keys = tables[tables.length - 1] as FakeEl;
      expect(keys.elements).toHaveLength(CONTROL_KEYS.length);
      expect(keys.elements[keys.elements.length - 1]?.textContent).toContain("P");
      expect(keys.elements[keys.elements.length - 1]?.textContent).toContain("Paths");
    }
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
});
