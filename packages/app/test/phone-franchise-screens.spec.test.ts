// Spec checks for the phone layout, chunk 6 (docs/specs/m2-phone-layout.md): the franchise screens on
// a phone, from "Every screen", "Touch for every key", Decision 6, PH15 and PH30, run on the screens a
// real franchise builds. Beside phone-franchise.test.ts, which checks the table rules on made-up
// tables and the draft room's bug, position steps and player sheet. Screens are reached by real taps
// (press and release on the button), with no key pressed. The fake DOM measures nothing: a table's
// width is set here, so real widths, 44 px targets and rows at the bottom need a browser.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import { ClickPicker } from "../src/ui/click";
import { franchiseRule, type DenseRule } from "../src/ui/denseTable";
import type { ScreenModel } from "../src/ui/screens";
import { declaredValue, el, htmlFor, type El } from "./css-cascade";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 600_000, hookTimeout: 600_000 });

const prepared = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");

// The App's private fields and the franchise's replies, read loosely: these tests only look.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = Record<string, any>;
type Top = { id: string } & Any;

const inInert = (e: FakeEl): boolean => {
  for (let p: FakeEl | null = e; p !== null; p = p.parentElement) if (p.getAttribute("inert") !== null) return true;
  return false;
};
/** What a player in touch mode reads: the text less the key hints (kbd and .key, hidden by CSS). */
const read = (e: FakeEl): string =>
  e.children.map((c) => (!(c instanceof FakeEl) ? c.textContent : c.tagName === "kbd" || c.has("key") || inInert(c) ? "" : read(c))).join(" ");

/** The App on a `w` by `hgt` window in touch mode, with a real franchise session behind its client. */
function phoneApp(w: number, hgt: number, settings: Any = {}) {
  installFakeDom(w, hgt);
  const g1 = globalThis as unknown as Any;
  g1["document"] = { ...g1["document"], documentElement: new FakeEl("html") };
  g1["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings });
  const app = hh.app as unknown as Any;
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const fs = new FranchiseSession(prepared, (m) => hh.call("onWorker", structuredClone(m)));
  const small = new FakeEl("div");
  small.append(new FakeEl("p"));
  Object.assign(app, {
    game: null,
    stack: [{ id: "title" }],
    client: { send: (m: ToWorker) => (m.t === "franchise" ? queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req }) : 0) },
    storage: false,
    hasSave: false,
    checking: false,
    pressed: null,
    render: () => undefined,
    renderStatus: () => undefined,
    screenTrail: { open: () => undefined, close: () => 0 },
    insetProbe: undefined,
    animator: { redraw: () => undefined, cameraY: () => 0, stop: () => undefined, resume: () => undefined },
    inputMode: "touch",
    clicks: new ClickPicker<unknown>(),
  });
  app["root"].small = small;
  hh.call("onResize");

  const pump = (): void => {
    for (let n = 0, q = queue.shift(); q !== undefined && n < 100_000; n++, q = queue.shift()) fs.handle(structuredClone(q.req), q.id);
  };
  const top = (): Top => (app["stack"] as Top[]).at(-1) as Top;
  const frame = (): FakeEl => hh.call<FakeEl>("menuFrame");
  const model = (): ScreenModel => hh.call<ScreenModel>("screenModel");
  /** The part of the screen that takes taps: the sheet over it when one is open, else the screen. */
  const scope = (f: FakeEl): FakeEl => f.querySelector(".draft-overlay-panel") ?? f;
  const buttonFor = (f: FakeEl, key: string): FakeEl | undefined => scope(f).querySelectorAll("button").find((b) => b.getAttribute("data-key") === key && !inInert(b));
  /** A finger down and up on `el`, on the screen as drawn now. */
  const press = (f: FakeEl, el: FakeEl): void => {
    (app["root"].menu as FakeEl).replaceChildren(f);
    (g1["document"] as Any)["elementFromPoint"] = () => el;
    const e = { button: 0, pointerType: "touch", clientX: 0, clientY: 0, target: el, preventDefault: () => undefined };
    hh.call("onRowPointerDown", e);
    hh.call("onRowPointerUp", e);
    pump();
  };
  const tap = (key: string): void => {
    const f = frame();
    // docs/specs/m2-close-and-back.md: where a screen has Close, that is what a finger presses in place of its Esc key.
    const close = key === "Esc" ? scope(f).querySelector(".close-btn") : null;
    if (close !== null) {
      expect(buttonFor(f, key), `no Esc button beside Close on ${top().id}`).toBeUndefined();
      app["closedAt"] = null; // a moment after his last one
      close.fire("pointerdown", { button: 0, pointerType: "touch" });
      close.fire("click", { detail: 1 });
      pump();
      return;
    }
    const b = buttonFor(f, key);
    if (b === undefined) throw new Error(`no button "${key}" to tap on ${top().id}`);
    press(f, b);
  };
  /** A control with its own click listener (a tab, a table row, Previous and Next, the sort line). */
  const click = (sel: string, i = 0): void => {
    const el = scope(frame()).querySelectorAll(sel)[i] ?? frame().querySelectorAll(sel)[i];
    if (el === undefined) throw new Error(`no ${sel} [${i}] on ${top().id}`);
    el.fire("click", { detail: 1 });
    pump();
  };
  return { hh, app, pump, top, frame, model, scope, buttonFor, tap, click };
}
type Phone = ReturnType<typeof phoneApp>;

/** The main menu to F3 to the draft room, by taps only. */
function toDraft(a: Phone): void {
  a.app["fr"].record = null;
  a.hh.call("pick", "3");
  a.pump();
  const f = a.top()["f"] as Any;
  f.seed = 2026;
  a.hh.call("frSend", { op: "teams", seed: 2026 }, "setupTeams");
  a.pump();
  f.slot = 6;
  a.tap("4");
  expect(a.top().id).toBe("draft");
}

/** Draft menu, Auto-draft the rest, its confirm, Start the season: the hub. */
function toRecap(a: Phone): void {
  a.tap("Esc");
  a.tap("2");
  a.tap("1");
  expect(a.top().id).toBe("draftRecap");
}

// ---------------------------------------------------------------- one walk, screen by screen

interface Shot {
  readonly id: string;
  readonly name: string;
  readonly frame: FakeEl;
  readonly model: ScreenModel;
  readonly buttons: readonly FakeEl[];
  readonly steps: number;
  readonly sortLine: boolean;
}

/** Every franchise screen on an upright phone, reached by taps from the new franchise to week results and on. */
function walk(): Shot[] {
  const a = phoneApp(390, 660);
  const shots: Shot[] = [];
  const shot = (name: string): void => {
    const f = a.frame();
    shots.push({ id: a.top().id, name, frame: f, model: a.model(), buttons: a.scope(f).querySelectorAll("button").filter((b) => !inInert(b)), steps: f.querySelectorAll(".room-step").length, sortLine: f.querySelector(".room-sort") !== null });
  };
  a.app["fr"].record = null;
  a.hh.call("pick", "3");
  const f3 = a.top()["f"] as Any;
  f3.seed = 2026;
  a.hh.call("frSend", { op: "teams", seed: 2026 }, "setupTeams");
  a.pump();
  shot("F3 setup");
  a.tap("1");
  shot("F4 pick your team");
  a.tap("Esc");
  f3.slot = 6;
  a.tap("4");
  shot("draft room");
  a.tap("C");
  shot("compare teams");
  a.tap("Esc");
  a.tap("Esc");
  shot("draft menu");
  a.tap("3");
  shot("draft log");
  a.tap("Esc");
  a.tap("2");
  shot("auto-draft confirm");
  a.tap("1");
  shot("draft recap");
  a.tap("1");
  // A new franchise is asked for its guy first (player training, PR 61).
  shot("pick your guy");
  a.tap("1");
  shot("hub");
  a.tap(a.model().rows.find((r) => r.action === "hubGuy")?.key as string);
  shot("your guy");
  a.tap("Esc");
  a.tap("3");
  shot("roster");
  a.tap("Enter");
  shot("player card");
  a.tap("Esc");
  a.tap("Esc");
  a.tap("4");
  shot("league standings");
  a.tap("V");
  a.tap("V");
  shot("league playoff picture");
  a.click(".tab", 1);
  shot("league schedule");
  a.click(".tab", 2);
  shot("league bracket");
  a.click(".tab", 3);
  shot("league teams");
  a.tap("Esc");
  a.tap("5");
  shot("trade partner list");
  a.tap("Enter");
  shot("trade");
  a.tap("Esc");
  if (a.top().id !== "hub") a.tap("Esc");
  a.tap("Esc");
  shot("franchise menu");
  a.tap("Esc");
  a.tap("2");
  shot("week results");
  a.tap("Enter");
  shot("franchise box score");
  a.tap("Esc");
  // The rest of the season, week by week, to the champion.
  for (let i = 0; i < 90 && a.top().id !== "champion"; i++) a.tap(a.top().id === "weekResults" ? "Space" : "2");
  shot("champion");
  return shots;
}

describe("chunk 6: every franchise screen on an upright phone, by touch", () => {
  let shots: Shot[];
  const at = (name: string): Shot => shots.find((s) => s.name === name) as Shot;
  beforeAll(() => {
    shots = walk();
  });

  it("the walk reached each screen", () => {
    expect(shots.map((s) => s.id)).toEqual(["franchiseNew", "franchiseTeam", "draft", "compare", "draftMenu", "draftLog", "draftAutoConfirm", "draftRecap", "pickGuy", "hub", "guy", "fRoster", "fCard", "league", "league", "league", "league", "league", "tradePartner", "trade", "franchiseMenu", "weekResults", "fBox", "champion"]);
  });

  it("Touch for every key: each key a screen offers has a control to tap for it", () => {
    for (const s of shots) {
      // Close is Esc's control where a screen has it (docs/specs/m2-close-and-back.md).
      const has = (k: string): boolean => s.buttons.some((b) => b.getAttribute("data-key") === k || (k === "Esc" && b.has("close-btn")));
      const missing = s.model.rows
        .map((r) => r.key)
        // The draft room's Position (Left and Right) is Previous and Next, its Sort the sort line.
        .filter((k) => !has(k) && !(s.name === "draft room" && ((k === "Left" && s.steps === 2) || (k === "S" && s.sortLine))));
      expect(missing, s.name).toEqual([]);
    }
  });

  it("PH15: no words on a franchise screen name a key to press", () => {
    // ", S." after a name is his position, safety (Pick your guy), not the S key.
    for (const s of shots) expect(read(s.frame).replace(/(\b[A-Z]\. \S+), S\./g, "$1."), s.name).not.toMatch(/\b(Press|Esc|Enter|Backspace|Spacebar)\b|[:,] [PSUTAVC]\.(\s|$)/);
  });

  it("PH30: every dense franchise table has a rule, and its name column is the one that names the row", () => {
    const seen = new Set<string>();
    for (const s of shots) {
      for (const t of s.frame.querySelectorAll("table")) {
        // The draft board has forms of its own (below).
        if (!t.has("dense") || t.has("board-table") || t.has("box-team") || t.has("box")) continue;
        const rule = franchiseRule(t as unknown as HTMLElement);
        expect(rule, `${s.name}: ${t.getAttribute("class")}`).not.toBeNull();
        const heads = (t.querySelectorAll("thead tr").at(-1)?.elements ?? []).map((c) => c.textContent);
        const name = heads[(rule as DenseRule).name];
        if (heads.length > 0 && (rule as DenseRule).form !== "game" && !t.has("compare-side") && !t.has("recap-table")) expect(name, `${s.name}: ${t.getAttribute("class")}`).toMatch(/^(Team|Player|Name|Opponent)/);
        for (const c of t.classes) seen.add(c);
      }
    }
    for (const c of ["standings-table", "picture", "schedule-table", "teams-table", "compare-table", "compare-side", "hub-table", "recap-table", "week-table", "bracket-table", "draft-log", "franchise-roster", "trade-table"]) expect([...seen], c).toContain(c);
  });

  // "Chunk 6 as built", Drop orders (first to go first), read against the headings the screens draw.
  const ORDERS: readonly (readonly [screen: string, cls: string, goes: readonly string[]])[] = [
    ["league standings", "standings-table", ["Strk", "Conf", "Div", "PA", "PF", "Pct"]],
    ["league playoff picture", "picture", ["Pct"]],
    ["league schedule", "schedule-table", ["Record"]],
    ["league teams", "teams-table", ["ST", "Def", "Off", "Record"]],
    ["compare teams", "compare-table", ["ST", "Def", "Off", "Picks"]],
    ["roster", "franchise-roster", ["Skills", "AWR", "AGI", "STR", "SPD", "#"]],
    // Upright the trade table has no Depth to drop (ruled 2026-12-26).
    ["trade", "trade-table", []],
  ];

  it("PH30: each screen's table drops its columns in the spec's order, then takes two lines with every column back", () => {
    const a = phoneApp(390, 660);
    for (const [screen, cls, goes] of ORDERS) {
      const f = at(screen).frame;
      const t = f.querySelectorAll("table").find((x) => x.has(cls)) as FakeEl;
      const heads = t.querySelectorAll("thead tr").at(-1)?.elements as FakeEl[];
      const word = (c: FakeEl): string => c.querySelector(".nick")?.textContent ?? c.textContent;
      // Fit with no sorted column, 50 px a column, in a box one column narrower each time.
      t.attrs.delete("data-sorted");
      const box = t.parentElement as FakeEl;
      for (const k of ["offsetWidth", "scrollWidth", "clientWidth"]) Object.defineProperty(t, k, { configurable: true, get: () => 50 * heads.filter((c) => !c.has("drop")).length });
      const fit = (cols: number): string[] => {
        Object.assign(box, { clientWidth: 50 * cols });
        a.hh.call("fitPhoneTables", f);
        return heads.filter((c) => c.has("drop")).map(word);
      };
      expect(fit(heads.length), `${screen} with room`).toEqual([]);
      for (let n = 1; n <= goes.length; n++) expect([...fit(heads.length - n)].sort(), `${screen}, ${n} to go`).toEqual([...goes.slice(0, n)].sort());
      expect(fit(1), `${screen}, too narrow`).toEqual([]);
      expect(t.has("lines"), screen).toBe(true);
      expect(t.querySelectorAll("tbody td").some((c) => c.getAttribute("data-label") !== null), screen).toBe(true);
      expect(fit(heads.length), `${screen}, wide again`).toEqual([]);
      expect(t.has("lines"), screen).toBe(false);
    }
  });

  it("PH30: the recap is two lines a row upright, however much room there is", () => {
    const a = phoneApp(390, 660);
    const f = at("draft recap").frame;
    const t = f.querySelector(".recap-table") as FakeEl;
    Object.assign(t.parentElement as FakeEl, { clientWidth: 5000 });
    a.hh.call("fitPhoneTables", f);
    expect(t.has("lines")).toBe(true);
  });

  it("the hub's rows come right after the band, the division table after them (ruled 2026-12-26), and it shows W, L and T only", () => {
    const f = at("hub").frame;
    const cols = (f.querySelector(".hub-cols") as FakeEl).elements;
    expect([cols[0]?.querySelector(".rows") !== null, cols[1]?.querySelector(".hub-table") !== null]).toEqual([true, true]);
    const heads = (f.querySelector(".hub-table thead tr") as FakeEl).elements.map((c) => c.textContent);
    expect(heads.slice(2, 5)).toEqual(["W", "L", "T"]);
    // Everything from the sixth column on (PF, PA, Strk) is hidden on a phone.
    expect(heads.slice(5)).toEqual(["PF", "PA", "Strk"]);
    expect(css).toMatch(/html\.layout-stacked \.main-menu table\.hub-table tr > :nth-child\(n \+ 6\) \{\s*display: none;/);
  });

  it("the trade screen shows one roster at a time, with Propose in its bar", () => {
    const f = at("trade").frame;
    expect(f.querySelectorAll(".trade-side")).toHaveLength(1);
    expect((f.querySelector(".key-legend") as FakeEl).querySelectorAll("button").map((b) => b.getAttribute("data-key"))).toContain("Space");
  });

  // On an upright phone the roster was a heading over an empty box: the sheet clipped, and the rows' own
  // scroll box started from no height (flex 1 1 0) in a side that never grew, so it came to 0 px.
  describe("the trade screen's roster rows take their full height and scroll with the page", () => {
    const boxes = (html: El): Record<"sheet" | "scroll" | "legend", El> => {
      const under = (e: FakeEl, parent: El): El => el(e.tagName, e.classes, parent);
      const one = (from: FakeEl, sel: string): FakeEl => {
        const found = from.querySelector(sel);
        if (found === null) throw new Error(`no ${sel} on the trade screen`);
        return found;
      };
      const f = at("trade").frame;
      const side = one(f, ".trade-side");
      const scroll = one(side, ".trade-scroll");
      expect(scroll.querySelectorAll("tbody tr").length).toBeGreaterThan(0);
      const frame = under(f, el("section", ["main-menu"], el("body", [], html)));
      const sheet = under(one(f, ".trade-sheet"), frame);
      return { sheet, scroll: under(scroll, under(side, sheet)), legend: under(one(f, ".key-legend"), frame) };
    };

    for (const [width, height] of [[390, 844], [320, 568], [430, 932], [768, 1400]] as const)
      for (const text of [100, 125, 150, 200])
        it(`${width}x${height} at ${text}% text`, () => {
          const env = { width, height };
          const b = boxes(htmlFor("stacked", text, ["input-touch"]));
          for (const box of ["sheet", "scroll"] as const) {
            expect(declaredValue(b[box], "flex", env), `${box} flex`).toBe("none");
            expect(declaredValue(b[box], "overflow", env), `${box} overflow`).toBe("visible");
          }
          // At 150% text and up the bar follows the rows instead (R20 e), by selectors css-cascade.ts can't read.
          if (text < 150) expect(declaredValue(b.legend, "position", env), "Propose's bar").toBe("sticky");
        });

    it("a desktop window keeps the rows' own scroll inside the sheet", () => {
      const env = { width: 1280, height: 800 };
      const b = boxes(el("html", [], null));
      expect([declaredValue(b.sheet, "overflow", env), declaredValue(b.scroll, "flex", env), declaredValue(b.scroll, "overflow-y", env)]).toEqual(["hidden", "1 1 0", "auto"]);
    });
  });

  it("F4's team block hides on a phone", () => {
    const f = at("F4 pick your team").frame;
    expect(f.querySelector(".team-list")).not.toBeNull();
    expect(f.querySelector(".team-block")).toBeNull();
  });

  it("the draft room: the digest and the needs line, and the board's rank, mark, name, Pos, OVR and Use", () => {
    const f = at("draft room").frame;
    expect(f.querySelector(".draft-digest")?.textContent ?? "").toMatch(/\S/);
    expect(f.querySelector(".draft-needs")?.textContent ?? "").toMatch(/\S/);
    expect(f.querySelector(".draft-tracker")).toBeNull();
    expect((f.querySelector(".board-table thead tr") as FakeEl).elements.map((c) => c.textContent)).toEqual(["#", "", "Name", "Pos", "OVR", "Use"]);
  });
});

/** The frame inside the menu, as on the page: the fake DOM's selectors only look below an element. */
const placed = (f: FakeEl): FakeEl => {
  const menu = new FakeEl("div");
  menu.append(f);
  return menu;
};

describe("PH30 on a real franchise: the draft board and 200% text", () => {
  it("the draft board gives up the rank, then Use, then takes two lines a row; with room it keeps all", () => {
    for (const [over, want] of [
      [0, []],
      [1, ["no-rank"]],
      [2, ["no-rank", "no-use"]],
      [3, ["lines"]],
    ] as const) {
      const a = phoneApp(390, 660);
      toDraft(a);
      const f = a.frame();
      const t = f.querySelector(".board-table") as FakeEl;
      // Too wide in its first `over` forms (all of it, no rank, no Use), then it fits.
      const worn = (): number => (t.has("lines") ? 3 : t.has("no-use") ? 2 : t.has("no-rank") ? 1 : 0);
      for (const k of ["offsetWidth", "scrollWidth", "clientWidth"]) Object.defineProperty(t, k, { get: () => (worn() < over ? 400 : 300) });
      Object.assign(t.parentElement as FakeEl, { clientWidth: 300 });
      a.hh.call("fitPhoneTables", placed(f));
      expect(["no-rank", "no-use", "lines"].filter((c) => t.has(c)), `${over} forms too wide`).toEqual(want);
    }
  });

  it("at 200% text every franchise table and the board are two lines a row, with room to spare", () => {
    const a = phoneApp(390, 660, { textSize: 200 });
    toDraft(a);
    const lines = (cls: string): boolean => {
      const f = a.frame();
      for (const t of f.querySelectorAll("table")) Object.assign(t.parentElement as FakeEl, { clientWidth: 5000 });
      a.hh.call("fitPhoneTables", placed(f));
      return (f.querySelector(cls) as FakeEl).has("lines");
    };
    expect(lines(".board-table")).toBe(true);
    toRecap(a);
    a.tap("1");
    a.tap("Esc");
    expect(lines(".hub-table")).toBe(true);
    a.tap("4");
    expect(lines(".standings-table")).toBe(true);
  });
});

// ---------------------------------------------------------------- the draft room's actions

describe("chunk 6: the draft room's actions by touch", () => {
  const picks = (a: Phone): { teamId: string; name: string; position: string }[] => {
    const v = a.app["fr"].room.view;
    return v.picks.filter((e: Any) => e.teamId === v.userTeam);
  };
  const label = (a: Phone): string => (a.buttonFor(a.frame(), "Enter")?.querySelector(".chip-label") as FakeEl).textContent;

  it("Draft drafts the player it names", () => {
    const a = phoneApp(390, 660);
    toDraft(a);
    a.hh.call("roomPoint", 2, null);
    const want = label(a);
    expect(want).toMatch(/^Draft [A-Z]\. \S+/);
    a.tap("Enter");
    expect(picks(a)).toHaveLength(1);
    expect(want.endsWith((picks(a)[0]?.name.split(" ").slice(1).join(" ") ?? "?") as string)).toBe(true);
  });

  it("Target marks the highlighted player, and Auto-pick takes one pick", () => {
    const a = phoneApp(390, 660);
    toDraft(a);
    a.hh.call("roomPoint", 3, null);
    expect(a.app["fr"].room.view.user.targets).toHaveLength(0);
    a.tap("T");
    expect(a.app["fr"].room.view.user.targets).toHaveLength(1);
    expect(picks(a)).toHaveLength(0);
    a.tap("A");
    expect(picks(a)).toHaveLength(1);
  });

  it("the sort line sorts by the next rating, and the board shows that rating beside OVR", () => {
    const a = phoneApp(390, 660);
    toDraft(a);
    a.click(".room-sort");
    const f = a.frame();
    const by = f.querySelector(".room-sort")?.textContent ?? "";
    expect(by).not.toBe("Sorted by Overall");
    const heads = (f.querySelector(".board-table thead tr") as FakeEl).elements.map((c) => c.textContent);
    expect(heads).toHaveLength(7);
    expect(heads.indexOf("OVR")).toBe(4);
    expect(heads[6]).toBe("Use");
  });

  it("an unusual pick needs a second tap on Draft, and the line says to tap", () => {
    const a = phoneApp(390, 660);
    toDraft(a);
    // Step the position to QB, then draft quarterbacks until the guard stops one.
    const name = (): string => a.frame().querySelector(".room-position")?.textContent ?? "";
    for (let i = 0; i < 20 && name() !== "Position: QB"; i++) a.click(".room-step", 1);
    expect(name()).toBe("Position: QB");
    let stopped = false;
    for (let i = 0; i < 8 && !stopped; i++) {
      const had = picks(a).length;
      a.tap("Enter");
      stopped = picks(a).length === had;
    }
    expect(stopped).toBe(true);
    const status = a.hh.call<string>("roomStatus");
    expect(status).toMatch(/Tap Draft again/);
    expect(status).not.toMatch(/Enter/);
    const had = picks(a).length;
    a.tap("Enter");
    expect(picks(a)).toHaveLength(had + 1);
    expect(picks(a).at(-1)?.position).toBe("QB");
  });

  it("while the picks come in, Skip to my pick and Pause are in the bar", () => {
    const a = phoneApp(390, 660, { reducedMotion: "off" });
    a.app["reducedQuery"] = { matches: false };
    toDraft(a);
    // Picks before yours come in first.
    if (a.app["fr"].room.beat !== null) a.tap("Space");
    a.tap("Enter");
    expect(a.app["fr"].room.beat).not.toBeNull();
    const bar = a.frame().querySelector(".room-actions") as FakeEl;
    expect(bar.querySelectorAll("button").map((b) => b.getAttribute("data-key"))).toEqual(["Space", "P"]);
    expect(a.frame().querySelector(".feed")).not.toBeNull();
    a.tap("P");
    expect(a.app["fr"].room.beat.paused).toBe(true);
    a.tap("Space");
    expect(a.app["fr"].room.beat).toBeNull();
  });

  it("Compare has the list first, upright (until a team is picked, ruled 2026-12-26) and sideways", () => {
    for (const [w, hgt, first] of [
      [390, 660, "compare-scroll"],
      [750, 360, "compare-scroll"],
    ] as const) {
      const a = phoneApp(w, hgt);
      toDraft(a);
      a.tap("C");
      const grid = a.frame().querySelector(".compare-grid") as FakeEl;
      expect(grid.elements[0]?.classes[0], `${w}x${hgt}`).toBe(first);
      expect(grid.elements).toHaveLength(2);
    }
  });

  it("turning the phone keeps the position and the highlighted player", () => {
    const a = phoneApp(390, 660);
    toDraft(a);
    a.click(".room-step", 1);
    a.hh.call("roomPoint", 4, null);
    const before = [a.frame().querySelector(".room-position")?.textContent, label(a)];
    Object.assign((globalThis as unknown as Any)["window"], { innerWidth: 750, innerHeight: 360 });
    a.hh.call("onResize");
    expect(a.app["layoutModeNow"]).toBe("short");
    expect(a.frame().has("phone-room")).toBe(true);
    expect([a.frame().querySelector(".room-position")?.textContent, label(a)]).toEqual(before);
    expect(a.app["fr"].room.sel).toBe(4);
  });
});

describe("chunk 6: team list and setup by touch", () => {
  it("F3's draft position cycles on a tap", () => {
    const a = phoneApp(390, 660);
    a.app["fr"].record = null;
    a.hh.call("pick", "3");
    a.pump();
    const f = a.top()["f"] as Any;
    const seen = [f.slot];
    for (let i = 0; i < 3; i++) {
      a.tap("2");
      seen.push(f.slot);
    }
    expect(seen).toEqual(["random", 1, 2, 3]);
  });

  it("a tap on a team in F4's list picks that team", () => {
    const a = phoneApp(390, 660);
    a.app["fr"].record = null;
    a.hh.call("pick", "3");
    a.pump();
    const f = a.top()["f"] as Any;
    f.seed = 2026;
    a.hh.call("frSend", { op: "teams", seed: 2026 }, "setupTeams");
    a.pump();
    a.tap("1");
    const list = a.frame().querySelector(".team-list") as FakeEl;
    const row = list.querySelectorAll("tr").filter((r) => !r.has("group"))[5] as FakeEl;
    const name = row.querySelector(".team-name")?.textContent ?? "";
    row.fire("click", { detail: 1 });
    a.pump();
    expect(a.top().id).toBe("franchiseNew");
    const team = (f.teams as Any[]).find((t) => `${t.place} ${t.nickname}` === name) as Any;
    expect(f.team).toMatchObject({ id: team.id });
  });
});

describe("chunk 6 leaves the desktop franchise screens alone", () => {
  it("at 1280x720 the draft room has no phone form and the hub's rows keep their own dock", () => {
    const a = phoneApp(1280, 720);
    a.app["inputMode"] = "keys";
    toDraft(a);
    const room = a.frame();
    expect([room.has("phone-room"), room.querySelector(".room-position"), room.querySelector(".room-actions")]).toEqual([false, null, null]);
    toRecap(a);
    a.tap("1");
    a.tap("Esc");
    // The desktop hub is the stage's hero frame (docs/specs/m2-game-day-ui.md GD45): the season in its
    // body, the commands in its own dock, none of the phone hub's columns.
    const f = a.frame();
    expect([f.has("stage-frame"), f.querySelector(".hub-cols")]).toEqual([true, null]);
    expect(f.querySelector(".sf-body .hub-table")).not.toBeNull();
    const dock = f.querySelector(".sf-dock") as FakeEl;
    expect([dock.querySelector(".hub-table"), dock.querySelectorAll(".row").length > 0]).toEqual([null, true]);
    a.hh.call("fitPhoneTables", f);
    expect(f.querySelectorAll("table").some((t) => t.has("lines") || t.querySelector(".drop") !== null)).toBe(false);
  });
});
