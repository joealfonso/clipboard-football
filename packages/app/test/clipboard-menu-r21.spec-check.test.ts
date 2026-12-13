// Gap tests for docs/specs/m2-clipboard-menu.md revision 2.1 (CL41, CL48 to CL53, with R21-0, R21-3,
// R21-8), written from the spec's criteria and DESIGN.md "Main menu (menu mode)", not from the
// implementation. They fill what clipboard-menu.spec-check.test.ts, clipboard-menu.test.ts and the booth
// spec leave open; the criterion to test map is in the report.
//
// Runs in node on the repo's tiny fake DOM (no layout engine): styles.css is read as text, the App's own
// methods run on the fake DOM with the measured layout of clip-fake-layout.ts.
//
// Not covered here (needs a browser or a human): CL43 (no scroll at the listed sizes), CL44 (measured
// forms and plays), the real-pixel half of CL48 (every row's height), CL51's "longest status fits one
// line 256 px wide", CL53's browser harness (canvas edge rows) and the box-inside-column check in real
// pixels, CL54 (the play at 1280x720, 1366x768, 1470x823), CL46 (art-director screenshots), CL47
// (Joseph's playtest).

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/ui/app";
import { CLIPBOARD, wordmarkFitPx } from "../src/ui/clipboard";
import { ClickPicker } from "../src/ui/click";
import { layoutFor } from "../src/ui/layout";
import { FocusTrail } from "../src/ui/overlay";
import { QUICK_PLAY_SAVE_NOTE } from "../src/ui/screens";
import { clipRects } from "./clip-fake-layout";
import { appHarness, FakeEl, installFakeDom, TEMPLATES } from "./fake-dom";
import { simGame } from "./sim-games";

vi.mock("../src/ui/storage", async (orig) => {
  const m = await orig<typeof import("../src/ui/storage")>();
  return { ...m, readSave: async (): Promise<unknown> => undefined, writeSave: async (): Promise<void> => undefined };
});

type Any = Record<string, unknown>;
const appDir = join(import.meta.dirname, "..");
const cssRaw = readFileSync(join(appDir, "src/styles.css"), "utf8");
const css = cssRaw.replace(/\/\*[\s\S]*?\*\//g, "");
const norm = (s: string | undefined): string => (s ?? "").replace(/\s+/g, " ").trim();

interface Rule {
  readonly selectors: readonly string[];
  readonly decls: Readonly<Record<string, string>>;
}
const rules: Rule[] = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => {
  const decls: Record<string, string> = {};
  for (const d of (m[2] as string).split(";")) {
    const i = d.indexOf(":");
    if (i > 0) decls[d.slice(0, i).trim()] = norm(d.slice(i + 1));
  }
  return { selectors: (m[1] as string).split(",").map((s) => norm(s)), decls };
});
const decls = (sel: string): Readonly<Record<string, string>> => rules.find((r) => r.selectors.includes(sel))?.decls ?? {};
const rulesMatching = (re: RegExp): Rule[] => rules.filter((r) => r.selectors.some((s) => re.test(s)));

// ---------------------------------------------------------------- a fake main menu with a measured layout

// The spec's 2.1 estimates at 100% text (Estimates): brand 95, rows 363. Whatever the input mode, the save
// or the highlight, the model's heights do not change (R21-0): that is the property under test.
const MODEL = { brand: 95, tagline: 35, rows: 363, rows44: 24, footer: 40, key: 17 };
const frameOf = (e: FakeEl): FakeEl | null => {
  for (let x: FakeEl | null = e; x !== null; x = x.parentElement) if (x.has("menu-frame") && x.has("splash")) return x;
  return null;
};

function freshDom(w: number, h: number): void {
  installFakeDom(w, h);
  const doc = document as unknown as { createElement(t: string): unknown; documentElement: FakeEl };
  const make = doc.createElement.bind(doc) as (t: string) => FakeEl;
  doc.createElement = (t: string): unknown => {
    const e = make(t);
    const box = (hgt: number) => ({ left: 0, top: 0, width: 976, height: hgt, right: 976, bottom: hgt });
    Object.defineProperty(e, "getBoundingClientRect", {
      value: () => {
        if (e.has("menu-brand")) return box(MODEL.brand + (e.elements.some((c) => c.has("menu-art-col")) ? CLIPBOARD.playGap : 0));
        if (e.has("menu-rows-col")) return box(MODEL.rows);
        if (e.has("diagram-key")) return box(MODEL.key);
        const f = e.has("clip-board") || e.has("menu-art-col") ? frameOf(e) : null;
        if (f !== null) return clipRects(f, MODEL)[e.has("clip-board") ? "board" : "art"];
        return e.rect;
      },
    });
    return e;
  };
  doc.documentElement = new FakeEl("html");
}

interface MenuApp {
  readonly app: Any & App;
  readonly menu: FakeEl;
  readonly picked: string[];
  call<T>(name: string, ...args: unknown[]): T;
  frame(): FakeEl;
}
function menuApp(o: { w?: number; h?: number; hasSave?: boolean; checking?: boolean; storage?: boolean; highlight?: number } = {}): MenuApp {
  const w = o.w ?? 1440;
  const h = o.h ?? 900;
  freshDom(w, h);
  (window as unknown as Any)["setTimeout"] = (): number => 1;
  const g0 = simGame(1, "away");
  const hh = appHarness({ matchup: g0.matchup, human: g0.human, settings: { textSize: 100, reducedMotion: "off" } });
  const menu = (hh.app["root"] as unknown as { menu: FakeEl }).menu;
  menu.setAttribute("class", "main-menu");
  const canvas = new FakeEl("canvas");
  canvas.setAttribute("id", "menu-art");
  canvas.setAttribute("class", "menu-art");
  canvas.setAttribute("aria-hidden", "true");
  const picked: string[] = [];
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: { send: () => undefined },
    screenTrail: new FocusTrail(),
    menuArt: canvas,
    canvas2d: true,
    storage: o.storage ?? true,
    hasSave: o.hasSave ?? false,
    checking: o.checking ?? false,
    saveFailed: false,
    storageWarning: null,
    menuShown: null,
    heroEnter: undefined,
    splashLoop: { running: false, runs: [], run: () => undefined, setScene: () => undefined, stop: () => undefined },
    menuEnter: null,
    pressed: null,
    hlShown: null,
    autoHighlight: true,
    highlight: o.highlight ?? 0,
    menuArtKey: "",
    animator: { redraw: () => undefined },
    intro: null,
    loading: null,
    reducedQuery: { matches: false, addEventListener: () => undefined },
    layoutNow: layoutFor(w, h, TEMPLATES.field),
    clicks: new ClickPicker<unknown>(),
    pick: (k: string) => picked.push(k),
  });
  return { app: hh.app, menu, picked, call: hh.call, frame: () => menu.elements[0] as FakeEl };
}
const byClass = (e: FakeEl, cls: string): FakeEl[] => e.all().filter((d) => d.has(cls));
const rowButtons = (e: FakeEl): FakeEl[] => e.all().filter((d) => d.tagName === "button" && d.has("row"));
const key = (k: string) => ({ key: k, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, preventDefault: () => undefined });

afterEach(() => {
  vi.restoreAllMocks();
});

// ================================================================= CL41, CL48, R21-0: nothing on the sheet resizes

const FIT = ["turned", "band-one", "fit-rows44", "fit-tagline", "fit-footer", "fit-wordmark", "no-art"] as const;
/** Classes that are states (colors, fills, arrows), never sizes. */
const STATE_CLASSES = new Set(["hl", "pressed", "holding", "focus"]);
/**
 * What the fake DOM can show of "the sheet's size": the board's variables, every fit class, the play's fit
 * and offset, and the structure that holds each row's height (its classes without the state ones, its
 * children's classes, whether a held room or a note is there).
 */
function sizeSignature(m: MenuApp): string {
  const f = m.frame();
  const col = byClass(f, "menu-art-col")[0];
  const rows = rowButtons(f).map((b) => JSON.stringify([b.getAttribute("data-key"), b.classes.filter((c) => !STATE_CLASSES.has(c)).sort(), b.elements.map((c) => [...c.classes].sort().join(".")), byClass(b, "note").length]));
  return JSON.stringify([
    FIT.filter((c) => f.has(c)),
    f.style["--board-w"],
    f.style["--board-h"],
    f.style["--wordmark-size"] ?? "",
    m.app["menuDiagram"],
    col?.style["--diagram-y"] ?? null,
    byClass(f, "diagram-key").length,
    byClass(f, "panel-foot").length,
    byClass(f, "status").length,
    rows,
  ]);
}

describe("CL41, CL48 (R21-0): hover, the highlight, a held finger, the input mode and the save change no size on the sheet", () => {
  const SIZES: [number, number][] = [[1920, 1080], [1440, 900], [1470, 823], [1366, 768], [1280, 720], [1024, 600], [800, 536]];
  const move = (b: FakeEl, x: number): void => b.fire("pointermove", { pointerType: "mouse", movementX: 1, movementY: 0, clientX: x, clientY: 10 });

  for (const [w, h] of SIZES) {
    for (const hasSave of [false, true]) {
      it(`${w}x${h} ${hasSave ? "with" : "without"} a save: arrows, hovering every row, holding every row and flipping the input mode both ways leave the fit and every row's structure unchanged, and the frame is not rebuilt for the mode flip`, () => {
        const m = menuApp({ w, h, hasSave, highlight: hasSave ? 1 : 0 });
        m.call("render");
        const base = sizeSignature(m);
        const where = (what: string): string => `${w}x${h} ${what}`;
        // The keyboard moves the highlight over every row and back.
        for (const k of ["ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowUp", "ArrowUp", "ArrowUp", "ArrowUp"]) {
          m.call("onKey", key(k));
          expect(sizeSignature(m), where(`key ${k}`)).toBe(base);
        }
        // A mouse hovers each row, on rows and off rows.
        let x = 20;
        for (const b of rowButtons(m.frame())) {
          move(b, (x += 30));
          expect(sizeSignature(m), where(`hover row ${b.getAttribute("data-key")}`)).toBe(base);
        }
        // A finger is held on each row, then lifts.
        for (const k of ["1", "2", "3", "4", "5"]) {
          m.call("holdMenuRow", k);
          expect(sizeSignature(m), where(`hold row ${k}`)).toBe(base);
          m.call("releaseMenuRow");
          expect(sizeSignature(m), where(`release row ${k}`)).toBe(base);
        }
        // The input mode, both ways: it must not rebuild the menu (no refit trigger, CL5) and changes no size.
        const frame = m.frame();
        m.call("noteInput", { type: "pointerdown", pointerType: "touch" });
        expect(document.documentElement.classList.contains("input-touch")).toBe(true);
        expect(m.frame(), where("touch")).toBe(frame);
        expect(sizeSignature(m), where("touch")).toBe(base);
        m.call("noteInput", { type: "keydown", pointerType: undefined });
        expect(document.documentElement.classList.contains("input-touch")).toBe(false);
        expect(m.frame(), where("keys")).toBe(frame);
        expect(sizeSignature(m), where("keys")).toBe(base);
      });
    }
  }

  it("the check can fail: a signature that follows the save differs (the sweep sees a held room that comes and goes)", () => {
    const a = menuApp({ hasSave: false });
    a.call("render");
    const quick = rowButtons(a.frame()).find((b) => b.getAttribute("data-key") === "1") as FakeEl;
    const before = sizeSignature(a);
    quick.elements.filter((c) => c.has("note")).forEach((c) => c.remove());
    expect(sizeSignature(a)).not.toBe(before);
  });
});

// The static half: no rule that a state turns on (hover, focus, the highlight, a held finger, a press, the
// input mode, an off row) sets a property that sizes a box on the sheet. Color, fill, outline, visibility,
// transform (a press scales by 0.98 about its own box, no layout) and font-weight (CL10 sets the selected
// label to 600; the spec lists no size for it) are the allowed ones.
describe("CL41 (R21-0): no state rule on the main menu's sheet sets a layout property", () => {
  const SIZING = /^(width|height|min-width|max-width|min-height|max-height|padding(-[a-z]+)?|margin(-[a-z]+)?|border(-[a-z]+)?|font-size|line-height|letter-spacing|display|white-space|gap|row-gap|column-gap|flex(-[a-z]+)?|grid(-[a-z]+)?|position|content|overflow(-[a-z]+)?)$/;
  const STATE = /:hover|:focus|:active|\.hl(?![-\w])|\.holding(?![-\w])|\.pressed(?![-\w])|\.input-touch|\.input-keys|\.off(?![-\w])/;
  const onSheet = /\.clip-sheet|\.menu-frame\.splash|\.main-menu|\.menu-rows-col|\.menu-brand/;

  it("hover, focus, highlight, hold, press, the input mode and an off row set no width, height, padding, margin, border, size, wrap or display", () => {
    const hits: string[] = [];
    for (const r of rules) {
      for (const s of r.selectors) {
        if (!onSheet.test(s) || !STATE.test(s)) continue;
        // The held slots' arrow position is the highlight's own box, out of the flow (position absolute, top only).
        for (const p of Object.keys(r.decls)) if (SIZING.test(p)) hits.push(`${s} { ${p}: ${r.decls[p]} }`);
      }
    }
    // The only sizing declarations a state may carry: the arrow's `top` is not in SIZING; `.input-touch` hides footer keys by visibility.
    expect(hits).toEqual([]);
  });

  it("the check can fail: a rule that resized a hovered row would be caught by the same filter", () => {
    const sample = ".clip-sheet .row:hover { padding: 12px 14px }";
    const m = /([^{}]+)\{([^{}]*)\}/.exec(sample) as RegExpExecArray;
    expect(onSheet.test(m[1] as string) && STATE.test(m[1] as string) && SIZING.test("padding")).toBe(true);
  });

  it("the status box, desktop: its two lines are reserved by min-height only, and no state rule changes its padding, border, margin or line height", () => {
    const status = rulesMatching(/\.status\b/).filter((r) => r.selectors.some((s) => STATE.test(s)));
    expect(status.map((r) => r.selectors.join(", "))).toEqual([]);
    const d = decls(".clip-sheet .status");
    expect(d["min-height"]).toBe("calc(2 * 1.4em)");
    // 1.4 is the line height the status line renders at (.status), so two lines reserved are two lines rendered.
    expect(decls(".status")["line-height"]).toBe("1.4");
    for (const p of ["padding", "border", "margin", "line-height", "font-size", "height", "max-height"]) expect(d[p], p).toBeUndefined();
  });

  it("the status box, phones (stacked and sideways): exactly one line, held by height and min-height, cut with an ellipsis, in both modes", () => {
    const d = decls("html.layout-stacked .clip-sheet .status");
    expect([d["height"], d["min-height"]]).toEqual(["1.4em", "1.4em"]);
    expect([d["white-space"], d["overflow"], d["text-overflow"]]).toEqual(["nowrap", "hidden", "ellipsis"]);
    // The sideways phone is a stacked page too (app.ts sets both classes), so there is no separate sideways status rule,
    // and no input-mode rule that takes the line away or adds one.
    expect(rulesMatching(/layout-short.*\.status\b/).filter((r) => r.selectors.some((s) => /clip-sheet/.test(s)))).toEqual([]);
    expect(rulesMatching(/input-touch.*\.status\b/)).toEqual([]);
  });
});

// ================================================================= CL50, R21-8 a: the ghost note

describe("CL50 (R21-8a): Quick play's ghost note holds the row's height with no save, aria-hidden and invisible", () => {
  const ghostOf = (m: MenuApp): FakeEl[] => byClass(m.frame(), "note-ghost");
  const quickOf = (m: MenuApp): FakeEl => rowButtons(m.frame()).find((b) => b.getAttribute("data-key") === "1") as FakeEl;

  for (const [label, st] of [
    ["no save", { hasSave: false, checking: false, storage: true }],
    ["checking the save", { hasSave: false, checking: true, storage: true }],
    ["no storage", { hasSave: false, checking: false, storage: false }],
  ] as const) {
    for (const phone of [false, true]) {
      it(`${label}, ${phone ? "phone" : "desktop"}: Quick play carries exactly one note, a ghost (aria-hidden, the saved-game words); no other row has one`, () => {
        const m = menuApp(st);
        Object.assign(m.app, { phone: () => phone });
        const rows = m.call<FakeEl[]>("splashRows")[0] as FakeEl;
        const at = (k: string): FakeEl => rows.querySelectorAll(".row").find((b) => b.getAttribute("data-key") === k) as FakeEl;
        const notes = byClass(at("1"), "note");
        expect(notes).toHaveLength(1);
        const g = notes[0] as FakeEl;
        expect(g.has("note-ghost")).toBe(true);
        expect(g.getAttribute("aria-hidden")).toBe("true");
        expect(norm(g.textContent)).toBe(`(${QUICK_PLAY_SAVE_NOTE})`);
        expect(g.attrs.has("tabindex")).toBe(false);
        for (const k of ["2", "3", "4", "5"]) expect(byClass(at(k), "note-ghost"), `row ${k}`).toHaveLength(0);
      });
    }
  }

  it("with a save the real note is there, with the same words, and no ghost (so the row has one note with the same text in both states)", () => {
    const withSave = menuApp({ hasSave: true, checking: false, storage: true });
    withSave.call("render");
    expect(ghostOf(withSave)).toHaveLength(0);
    const real = byClass(quickOf(withSave), "note");
    expect(real).toHaveLength(1);
    const without = menuApp({ hasSave: false });
    without.call("render");
    const ghost = byClass(quickOf(without), "note");
    expect(ghost).toHaveLength(1);
    expect(norm(real[0]?.textContent)).toBe(norm(ghost[0]?.textContent));
    expect(real[0]?.getAttribute("aria-hidden")).not.toBe("true");
  });

  it("the ghost stays through every state of the built menu (highlight on Quick play, a hold, touch mode) and is the only aria-hidden text on the rows", () => {
    const m = menuApp({ hasSave: false });
    m.call("render");
    m.call("holdMenuRow", "1");
    m.call("noteInput", { type: "pointerdown", pointerType: "touch" });
    expect(ghostOf(m)).toHaveLength(1);
    const hiddenText = rowButtons(m.frame()).flatMap((b) => b.all().filter((e) => e.getAttribute("aria-hidden") === "true" && norm(e.textContent) !== ""));
    expect(hiddenText.map((e) => norm(e.textContent))).toEqual([`(${QUICK_PLAY_SAVE_NOTE})`]);
  });

  it("CSS: the ghost is visibility: hidden and nothing else (it keeps its box); no rule shows it again", () => {
    const ghostRules = rulesMatching(/note-ghost/);
    expect(ghostRules).toHaveLength(1);
    expect(ghostRules[0]?.decls).toEqual({ visibility: "hidden" });
    // No rule that can match a note on the sheet turns visibility on, hides it with display, or fades it.
    for (const r of rulesMatching(/\.row\b.*\.note\b|\.clip-sheet.*\.note\b/)) {
      for (const p of ["display", "opacity", "position", "height", "max-height", "font-size", "line-height"]) {
        if (r.selectors.some((s) => /note-ghost/.test(s))) expect(r.decls[p], `${r.selectors.join(", ")}: ${p}`).toBeUndefined();
      }
      expect(r.decls["visibility"], r.selectors.join(", ")).not.toBe("visible");
    }
  });
});

// ================================================================= CL50, R21-8 b: held rooms at the top

describe("CL50 (R21-8b): in a held slot the label and note sit at the top, the key on the label's first line, the arrow with it", () => {
  const slots = (sel: string): string[] => [`${sel}.bug-slot`, `${sel}.note-slot`];
  it("desktop and phone slots are top-aligned (a held slot has spare height below, not above)", () => {
    for (const s of [".clip-sheet .row.bug-slot", ".clip-sheet .row.note-slot"]) {
      const d = decls(s);
      expect(["flex-start", "start"], `${s} align-items`).toContain(d["align-items"]);
      expect(d["align-content"], `${s} align-content`).toBe("start");
    }
    for (const s of ["html.layout-stacked .rows.notes-under > .row.bug-slot", "html.layout-stacked .rows.notes-under > .row.note-slot"]) {
      const d = rulesMatching(/^html\.layout-stacked \.rows\.notes-under > \.row\.(bug|note)-slot$/).find((r) => r.selectors.includes(s) && r.decls["align-items"] !== undefined)?.decls ?? {};
      expect(["flex-start", "start"], `${s} align-items`).toContain(d["align-items"]);
      expect(d["align-content"], `${s} align-content`).toBe("start");
    }
    expect(slots("x")).toHaveLength(2);
  });

  it("the key's chip (24 px) is centered on the label's first line (22.1 px at the text scale), and the arrow's center is 11.05 px of that line under the row's padding", () => {
    for (const s of [".clip-sheet .row.bug-slot > .key", ".clip-sheet .row.note-slot > .key"]) {
      const d = decls(s);
      expect(["flex-start", "start"], s).toContain(d["align-self"]);
      expect(d["margin-top"], s).toBe("calc((22.1px - 24px) * var(--text-scale) / 2)");
    }
    const arrow = (sel: string): string => rulesMatching(new RegExp(sel.replace(/[.()>*]/g, "\\$&"))).find((r) => r.decls["top"] !== undefined)?.decls["top"] ?? "";
    expect(arrow(".clip-sheet .rows:has(> .row.hl.bug-slot) > .row-hl > .hl-arrow")).toBe("calc(10px + 11.05px * var(--text-scale))");
    expect(arrow(".clip-sheet .rows:has(> .row.hl.note-slot) > .row-hl > .hl-arrow")).toBe("calc(10px + 11.05px * var(--text-scale))");
    // Under fit step 1 the held slots' padding is 8 px and so is the arrow's lead.
    expect(arrow(".menu-frame.splash.fit-rows44 .menu-rows-col > .rows:has(> .row.hl.bug-slot) > .row-hl > .hl-arrow")).toBe("calc(8px + 11.05px * var(--text-scale))");
  });

  it("Continue's mini bug groups sit at the top of their line so each note line is one type.note line", () => {
    expect(decls(".clip-sheet .row .bug-group")["vertical-align"]).toBe("top");
  });
});

// ================================================================= CL51: the phone's status

describe("CL51 (R21-3): a phone's main-menu status never carries an off row's reason, in either mode, whichever row is highlighted or held; desktop says why; the whole text stays in role=status", () => {
  const REASON = "Continue: no saved game.";
  const m0 = (): MenuApp => {
    const m = menuApp({ hasSave: false });
    m.call("render");
    return m;
  };
  for (const inputMode of ["keys", "touch"] as const) {
    for (const held of [null, "2"]) {
      it(`phone, ${inputMode}, ${held === null ? "no hold" : "holding Continue"}: no reason on any highlighted row`, () => {
        const m = m0();
        Object.assign(m.app, { phone: () => true, inputMode, menuHeld: held });
        for (let i = 0; i < 5; i++) {
          m.app["highlight"] = i;
          expect(m.call<{ text: string }[]>("statusParts").map((p) => p.text), `row ${i + 1}`).toEqual([]);
        }
      });
    }
  }

  it("desktop, both modes: the highlighted off row's reason is the status, once; an on row adds nothing", () => {
    const m = m0();
    for (const inputMode of ["keys", "touch"] as const) {
      Object.assign(m.app, { phone: () => false, inputMode });
      m.app["highlight"] = 1;
      expect(m.call<{ text: string }[]>("statusParts").map((p) => p.text), inputMode).toEqual([REASON]);
      m.app["highlight"] = 0;
      expect(m.call<{ text: string }[]>("statusParts"), inputMode).toEqual([]);
    }
  });

  it("on a phone the reason is on the Continue row itself (both modes), and a press on the off row sets no status", () => {
    const m = menuApp({ hasSave: false });
    Object.assign(m.app, { phone: () => true });
    for (const inputMode of ["keys", "touch"] as const) {
      m.app["inputMode"] = inputMode;
      m.call("render");
      const cont = rowButtons(m.frame()).find((b) => b.getAttribute("data-key") === "2") as FakeEl;
      expect(cont.has("off"), inputMode).toBe(true);
      expect(norm(cont.textContent).toLowerCase(), inputMode).toContain("no saved game");
      (App.prototype as unknown as { pick(this: unknown, k: string): void }).pick.call(m.app, "2");
      expect(m.app["status"], inputMode).toBe("");
    }
  });

  it("a status longer than its line is cut by CSS only: the role=status element holds the whole text, joined, on a phone", () => {
    const m = menuApp({ hasSave: false });
    Object.assign(m.app, { phone: () => true, inputMode: "keys", status: "Something went wrong with a very long sentence that is wider than a 256 px line can show at one hundred percent text size." });
    m.call("render");
    const el = byClass(m.frame(), "status")[0] as FakeEl;
    expect(el.getAttribute("role")).toBe("status");
    expect(norm(el.textContent)).toBe("Something went wrong with a very long sentence that is wider than a 256 px line can show at one hundred percent text size.");
    expect(norm(el.textContent)).not.toMatch(/\.\.\.|…/);
  });
});

// ================================================================= CL52: the desktop footer keys

describe("CL52: the footer keys keep their line in touch mode (visibility), go only with .fit-footer, and never show on a phone's main menu", () => {
  it("CSS: touch mode is visibility: hidden alone (never display: none), .fit-footer is display: none whatever the mode, a phone's .panel-foot is display: none", () => {
    const touch = rulesMatching(/input-touch.*\.panel-foot/);
    expect(touch.length).toBeGreaterThan(0);
    for (const r of touch) expect(r.decls, r.selectors.join(", ")).toEqual({ visibility: "hidden" });
    const fit = rulesMatching(/fit-footer/);
    expect(fit.map((r) => r.decls)).toEqual([{ display: "none" }]);
    expect(fit[0]?.selectors.every((s) => !/input-/.test(s))).toBe(true);
    expect(decls("html.layout-stacked .panel-foot")["display"]).toBe("none");
    // Nothing turns the footer back on in touch mode or at a state.
    for (const r of rulesMatching(/\.panel-foot/)) expect(r.decls["visibility"], r.selectors.join(", ")).not.toBe("visible");
  });

  it("DOM: the footer keys are in the rows column in both modes (touch mode hides them, it doesn't remove them), under the status line", () => {
    const m = menuApp({ hasSave: false });
    m.call("render");
    const col = byClass(m.frame(), "menu-rows-col")[0] as FakeEl;
    const kids = (): string[] => col.elements.map((c) => c.tagName + (c.has("panel-foot") ? ".panel-foot" : ""));
    const before = kids();
    expect(before).toContain("footer.panel-foot");
    m.call("noteInput", { type: "pointerdown", pointerType: "touch" });
    expect(kids()).toEqual(before);
    const keys = norm(byClass(col, "keys-line")[0]?.textContent);
    expect(keys).toContain("Arrows");
    expect(keys).toContain("Enter");
    // The status line sits between the rows and the footer.
    expect(before.indexOf("p")).toBeGreaterThan(before.indexOf("div"));
    expect(before.indexOf("footer.panel-foot")).toBeGreaterThan(before.indexOf("p"));
  });
});

// ================================================================= CL40 (R21-2, R21-5): the fitted wordmark

describe("CL40: the fitted one-line wordmark is clamp(28, floor(44 * column / one-line width at 44), 44) px, or two lines at 44 when 28 doesn't fit", () => {
  it("wordmarkFitPx: the spec's formula, at the edges", () => {
    // Fits at 44 already: the formula's cap.
    expect(wordmarkFitPx(300, 318)).toBe(44);
    expect(wordmarkFitPx(318, 318)).toBe(44);
    expect(wordmarkFitPx(420, 318)).toBe(33);
    expect(wordmarkFitPx(440, 300)).toBe(30);
    // 28 is the floor: floor(44 * 318 / 499) = 28; 500 gives 27.98 -> 27 < 28, nothing fits.
    expect(wordmarkFitPx(499, 318)).toBe(28);
    expect(wordmarkFitPx(500, 318)).toBeNull();
    expect(CLIPBOARD.wordmarkFit).toEqual({ max: 44, min: 28 });
  });

  /** A frame with a wordmark that measures `one` px on one line at 44 px in a `col` px column; fitClipboard runs on it, the board overflowing by over(frame). */
  function fitWith(w: number, h: number, one: number, col: number, over: (f: FakeEl) => number = () => 0): { frame: FakeEl; wm: FakeEl } {
    freshDom(w, h);
    (document as unknown as Any)["documentElement"] = new FakeEl("html");
    (globalThis as Any)["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
    const g = simGame(1, "away");
    const hh = appHarness({ matchup: g.matchup, human: g.human, settings: { textSize: 100 } });
    Object.assign(hh.app, { insetProbe: undefined, render: () => undefined, animator: { redraw: () => undefined, cameraY: () => 0 }, inputMode: "keys", pressed: null });
    (hh.app["root"] as Any)["small"] = (() => {
      const s = new FakeEl("div");
      s.append(new FakeEl("p"));
      return s;
    })();
    hh.call("onResize");
    Object.assign(hh.app, { stack: [{ id: "title" }], loading: null, fatal: null });
    const frame = new FakeEl("div");
    frame.setAttribute("class", "menu-frame splash");
    const board = new FakeEl("div");
    board.setAttribute("class", "clip-board");
    const sheet = new FakeEl("div");
    sheet.setAttribute("class", "clip-sheet");
    const wm = new FakeEl("h1");
    wm.setAttribute("class", "wordmark");
    Object.defineProperty(wm, "scrollWidth", { get: () => one });
    Object.defineProperty(wm, "clientWidth", { get: () => col });
    frame.append(board);
    board.append(sheet);
    sheet.append(wm);
    Object.defineProperty(board, "getBoundingClientRect", {
      value: () => {
        const bh = Number.parseFloat(frame.style["--board-h"] ?? "0") + over(frame);
        return { left: 0, top: 0, width: 0, height: bh, right: 0, bottom: bh };
      },
    });
    hh.call("fitClipboard", frame);
    return { frame, wm };
  }

  it("a sideways phone fits the one line at the formula's size from the first count (no step 3 on a sideways phone)", () => {
    const a = fitWith(844, 390, 420, 318);
    expect(a.frame.has("turned")).toBe(true);
    expect(a.frame.style["--wordmark-size"]).toBe("33px");
    expect(a.wm.has("one-line")).toBe(true);
    // Fits at 44 already: no size, one line.
    const b = fitWith(844, 390, 300, 318);
    expect(b.frame.style["--wordmark-size"] ?? "").toBe("");
    expect(b.wm.has("one-line")).toBe(true);
    // Not even 28 fits: 44 px on two lines.
    const c = fitWith(844, 390, 700, 318);
    expect(c.frame.style["--wordmark-size"] ?? "").toBe("");
    expect(c.wm.has("one-line")).toBe(false);
  });

  it("an upright phone fits the wordmark only once step 3 (.fit-wordmark) is on; a desktop never does (44 px, one line where it fits, else two)", () => {
    // The board overflows until the fitted wordmark is on: the ladder reaches step 3, floor(44 * 326 / 420) = 34.
    const up = fitWith(390, 664, 420, 326, (f) => (f.has("fit-wordmark") ? 0 : 50));
    expect(up.frame.has("fit-wordmark")).toBe(true);
    expect(up.frame.style["--wordmark-size"]).toBe("34px");
    expect(up.wm.has("one-line")).toBe(true);
    // No overflow: the wordmark stays 44 px on two lines (R21-5: the two-line one stays wherever the sheet fits without it).
    const roomy = fitWith(390, 844, 420, 326);
    expect(roomy.frame.has("fit-wordmark")).toBe(false);
    expect(roomy.frame.style["--wordmark-size"] ?? "").toBe("");
    expect(roomy.wm.has("one-line")).toBe(false);
    const desk = fitWith(1440, 900, 700, 440);
    expect(desk.frame.style["--wordmark-size"] ?? "").toBe("");
    expect(desk.wm.has("one-line")).toBe(false);
    const deskFits = fitWith(1440, 900, 400, 440);
    expect(deskFits.frame.style["--wordmark-size"] ?? "").toBe("");
    expect(deskFits.wm.has("one-line")).toBe(true);
  });

  it("when even 28 px doesn't fit the column at step 3, the fit clears the size and the wordmark is two lines", () => {
    const up = fitWith(390, 664, 700, 326, (f) => (f.has("fit-wordmark") ? 0 : 50));
    expect(up.frame.style["--wordmark-size"] ?? "").toBe("");
    expect(up.wm.has("one-line")).toBe(false);
  });
});

// ================================================================= CL23: no gradient anywhere in the app

describe("CL23: no gradient anywhere in the app's source, styles or page (the whole tree, not a list)", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => {
      const p = join(dir, n);
      return statSync(p).isDirectory() ? walk(p) : [p];
    });
  const files = [...walk(join(appDir, "src")).filter((f) => /\.(ts|css|html|svg)$/.test(f)), join(appDir, "index.html")];

  it("no CSS gradient function (linear, radial, conic, repeating, or the -webkit- forms) and no canvas gradient call in any file", () => {
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/(?:-webkit-)?(?:repeating-)?(?:linear|radial|conic)-gradient|createLinearGradient|createRadialGradient|createConicGradient|\bmask-image\b|\bborder-image\b/);
  });

  it("no SVG gradient, pattern or filter element in the clip's markup, the index page or the source", () => {
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/<(linearGradient|radialGradient|pattern|filter|feGaussianBlur|feDropShadow)\b/i);
  });

  it("no shadowBlur set to anything but 0 in the splash and clipboard painters, and no filter on the clipboard's canvas", () => {
    for (const f of ["src/ui/splash.ts", "src/ui/clipboard.ts"]) {
      const src = readFileSync(join(appDir, f), "utf8");
      for (const m of src.matchAll(/shadowBlur\s*=\s*([^;\n]+)/g)) expect(m[1]?.trim(), f).toBe("0");
      expect(src, f).not.toMatch(/\.filter\s*=/);
    }
  });
});
