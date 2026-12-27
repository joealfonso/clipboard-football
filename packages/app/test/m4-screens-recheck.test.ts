// The art-director re-check of M4 franchise screens slices 1 and 2 (2026-12-06), and the code
// review's notes: the Esc Menu button in the draft room's band, focus on open for the table screens,
// the board's off and target rows, the Auto-pick preview at large text, the measured short-window
// step for the tracker, F5d's pinned legend, the draft bug's 48 px at the capped scale, and the
// inert room's gold under an overlay. Layout itself is measured in a browser (the gate's shots);
// here the DOM, the fit logic with set boxes, and the CSS arithmetic.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AvailablePlayer, DraftView } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import * as D from "../src/ui/draftRoom";
import { ClickPicker } from "../src/ui/click";
import { boardTable } from "../src/ui/draftDom";
import { DASHBOARD } from "../src/ui/tokens";
import { FakeEl, MOTION, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
const CSS = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations for exactly `selector` (one of a rule's selectors), later rules overriding earlier ones. */
function decls(selector: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of CSS.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sels = (m[1] as string).split(",").map((x) => x.trim());
    if (!sels.includes(selector)) continue;
    for (const d of (m[2] as string).split(";")) {
      const i = d.indexOf(":");
      if (i > 0) out[d.slice(0, i).trim()] = d.slice(i + 1).trim();
    }
  }
  return out;
}

installFakeDom();

type Top = { id: string } & Record<string, unknown>;

function roomApp(o: { reduced?: boolean } = {}) {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: o.reduced === false ? { reducedMotion: "off" } : {} });
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const fs = new FranchiseSession(prepared, (m) => hh.call("onWorker", structuredClone(m)));
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: { send: (m: ToWorker) => (m.t === "franchise" ? queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req }) : undefined) },
    storage: false,
    hasSave: false,
    checking: false,
    render: () => undefined,
    renderStatus: () => undefined,
    screenTrail: { open: () => undefined, close: () => 0 },
    reducedQuery: { matches: o.reduced !== false },
    animator: { stop: () => undefined, resume: () => undefined },
    clicks: new ClickPicker<unknown>(),
  });
  const pump = (): void => {
    for (let n = 0; queue.length > 0 && n < 10_000; n++) {
      const q = queue.shift() as { id?: number; req: FranchiseRequest };
      fs.handle(structuredClone(q.req), q.id);
    }
  };
  const top = (): Top => (hh.app["stack"] as Top[]).at(-1) as Top;
  const key = (k: string): void => {
    hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    pump();
  };
  /** A pointer click on a button: the app's pointer path picks the button's data-key (rowKeyAt). */
  const click = (b: FakeEl | null | undefined): void => {
    const k = b?.getAttribute("data-key");
    if (k === null || k === undefined) throw new Error("no button");
    hh.call("pick", k);
    pump();
  };
  const frame = (): FakeEl => hh.call<FakeEl>("menuFrame");
  const menu = (hh.app as unknown as { root: { menu: FakeEl } }).root.menu;
  /** The frame placed in #main-menu, as renderMenu does. */
  const mount = (): FakeEl => {
    const f = frame();
    menu.replaceChildren(f);
    return f;
  };
  const room = (): Record<string, unknown> & { view: DraftView } => (hh.app as unknown as { fr: { room: Record<string, unknown> & { view: DraftView } } }).fr.room;
  const settings = hh.app["settings"] as { textSize: number };
  return { hh, app: hh.app, pump, top, key, click, frame, menu, mount, room, settings };
}
type A = ReturnType<typeof roomApp>;

function startDraft(a: A): void {
  (a.app as unknown as { fr: Record<string, unknown> }).fr["record"] = null;
  a.key("3");
  const f = a.top()["f"] as { seed: number; team: unknown; slot: number | "random" };
  f.seed = 2026;
  f.team = null; // F3 opened on a random seed and keeps its team by name: take this league's first, the same every run.
  (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 2026 }, "setupTeams");
  a.pump();
  f.slot = 6;
  a.key("4");
  expect(a.top().id).toBe("draft");
}

const focused = (root: FakeEl): FakeEl[] => root.all().filter((e) => e.focused);

describe("Esc Menu in the draft room's band is a pointer button, last in the tab order", () => {
  afterEach(() => vi.useRealTimers());

  it("a 32 px button with an accessible name, after the legend in DOM order; a click opens the draft menu", () => {
    const a = roomApp();
    startDraft(a);
    const f = a.frame();
    const esc = f.querySelector(".draft-band .esc-menu");
    expect(esc?.tagName).toBe("button");
    expect(esc?.getAttribute("data-key")).toBe("Esc");
    expect(esc?.getAttribute("aria-label")).toBe("Draft menu");
    // Focus order (spec F5 Accessibility): the legend's buttons in the order drawn, then Esc Menu.
    const buttons = f.querySelectorAll("button");
    expect(buttons.at(-1)).toBe(esc);
    const legend = f.querySelectorAll(".legend-key");
    expect(buttons.indexOf(legend.at(-1) as FakeEl)).toBeLessThan(buttons.indexOf(esc as FakeEl));
    // CSS draws the band first and gives the button a 32 px target.
    expect(decls(".menu-frame.draft-room > .draft-band")["order"]).toBe("-1");
    expect(Number(/(\d+)px/.exec(decls(".esc-menu")["min-height"] ?? "")?.[1])).toBeGreaterThanOrEqual(32);
    a.click(esc);
    expect(a.top().id).toBe("draftMenu");
    a.key("Escape");
    expect(a.top().id).toBe("draft");
  });

  it("during Picks in the button is there and a click opens the draft menu (which pauses the beat)", () => {
    vi.useFakeTimers();
    const a = roomApp({ reduced: false });
    startDraft(a);
    vi.advanceTimersByTime(MOTION.draft.revealMaxMs);
    a.pump();
    a.key("Enter");
    const beat = a.room()["beat"] as { paused: boolean } | null;
    expect(beat).not.toBeNull();
    const esc = a.frame().querySelector(".draft-band .esc-menu");
    expect(esc?.getAttribute("data-key")).toBe("Esc");
    a.click(esc);
    expect(a.top().id).toBe("draftMenu");
    expect((a.room()["beat"] as { paused: boolean }).paused).toBe(true);
  });
});

describe("a pointer press on a legend key leaves Enter and Space to the screen (code review)", () => {
  const press = (a: A, b: FakeEl | undefined): { prevented: boolean } => {
    if (b === undefined) throw new Error("no button");
    const out = { prevented: false };
    const label = b.querySelector(".chip-label") ?? b;
    // The press lands on the button's label; the pointer path reads the button under the point.
    (globalThis as unknown as { document: Record<string, unknown> }).document["elementFromPoint"] = () => label;
    const e = { target: label, button: 0, ctrlKey: false, metaKey: false, altKey: false, clientX: 1, clientY: 1, preventDefault: () => void (out.prevented = true) };
    a.hh.call("onRowPointerDown", e);
    a.hh.call("onRowPointerUp", e);
    a.pump();
    // As if the browser had left focus on the clicked button anyway.
    (globalThis as unknown as { document: Record<string, unknown> }).document["activeElement"] = b;
    return out;
  };
  afterEach(() => {
    const d = (globalThis as unknown as { document: Record<string, unknown> }).document;
    d["activeElement"] = null;
    delete d["elementFromPoint"];
  });

  it("click A (Auto-pick), the AI picks run, arrow to another player, Enter drafts him, not the preview", () => {
    const a = roomApp();
    startDraft(a);
    a.mount();
    const before = a.room().view.userPicksMade;
    const preview = a.room()["preview"] as { playerId: string };
    const legend = a.menu.querySelectorAll(".draft-legend .legend-key");
    const auto = press(a, legend.find((b) => b.getAttribute("data-key") === "A"));
    // The press takes no focus.
    expect(auto.prevented).toBe(true);
    const r = a.room();
    expect(r.view.userPicksMade).toBe(before + 1);
    expect(r.view.picks.filter((e) => e.teamId === r.view.userTeam).at(-1)?.playerId).toBe(preview.playerId);
    expect(r.view.userOnClock).toBe(true);
    a.key("ArrowDown");
    a.key("ArrowDown");
    const want = D.boardRows(r.view, "All", r["sort"] as string)[r["sel"] as number] as AvailablePlayer;
    const next = (r["preview"] as { playerId: string }).playerId;
    expect(want.id).not.toBe(next);
    a.key("Enter");
    const mine = r.view.picks.filter((e) => e.teamId === r.view.userTeam);
    expect(mine.at(-1)?.playerId).toBe(want.id);
    expect(mine.at(-1)?.by).not.toBe("auto");
  });

  it("click T, then Enter drafts; only a Tab-reached legend key takes Enter", () => {
    const a = roomApp();
    startDraft(a);
    a.mount();
    const targets = (): number => a.room().view.user.targets.length;
    const tBtn = (): FakeEl | undefined => a.menu.querySelectorAll(".draft-legend .legend-key").find((b) => b.getAttribute("data-key") === "T");
    press(a, tBtn());
    expect(targets()).toBe(1);
    const made = a.room().view.userPicksMade;
    a.key("ArrowDown");
    a.key("Enter");
    expect(targets()).toBe(1);
    expect(a.room().view.userPicksMade).toBe(made + 1);
    // Tab to the T key (focus by keyboard), then Enter presses T.
    a.mount();
    a.key("Tab");
    (globalThis as unknown as { document: Record<string, unknown> }).document["activeElement"] = tBtn();
    const picks = a.room().view.userPicksMade;
    const t0 = targets();
    a.key("Enter");
    expect(a.room().view.userPicksMade).toBe(picks);
    // T toggled the highlighted player (the first row, a target or not).
    expect(targets()).not.toBe(t0);
  });
});

describe("F4, F5c3, F5d and F9 focus their selected line on open", () => {
  it("F4 Pick your team: the selected team line, focusable by script only", () => {
    const a = roomApp();
    (a.app as unknown as { fr: Record<string, unknown> }).fr["record"] = null;
    a.key("3");
    a.pump();
    a.key("1");
    expect(a.top().id).toBe("franchiseTeam");
    a.key("ArrowDown");
    a.mount();
    a.hh.call("focusMenuScreen", null);
    const f = focused(a.menu);
    expect(f).toHaveLength(1);
    expect(f[0]?.tagName).toBe("tr");
    expect(f[0]?.classes).toContain("sel");
    expect(f[0]?.getAttribute("tabindex")).toBe("-1");
    expect(f[0]?.textContent).toContain((a.top()["f"] as { teams: { nickname: string }[] }).teams[1]?.nickname);
  });

  it("F5d and F5c3 over the room: the overlay's selected line, never the inert room's; a kept legend key keeps focus", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    a.key("c");
    a.key("ArrowDown");
    a.mount();
    a.hh.call("focusMenuScreen", null);
    let f = focused(a.menu);
    expect(f).toHaveLength(1);
    expect(f[0]?.classes).toContain("sel");
    expect(a.menu.querySelector(".draft-overlay")?.contains(f[0])).toBe(true);
    // Tab had reached "S Sort": a rebuild keeps it there.
    a.mount();
    a.hh.call("focusMenuScreen", "S");
    f = focused(a.menu);
    expect(f.map((e) => e.getAttribute("data-key"))).toEqual(["S"]);
    expect(f[0]?.classes).toContain("legend-key");
    a.key("Escape");
    a.key("Escape");
    a.key("3");
    expect(a.top().id).toBe("draftLog");
    a.mount();
    a.hh.call("focusMenuScreen", null);
    f = focused(a.menu);
    expect(f).toHaveLength(1);
    expect(f[0]?.tagName).toBe("tr");
    expect(f[0]?.classes).toContain("sel");
    expect(a.menu.querySelector(".draft-overlay")?.contains(f[0])).toBe(true);
  });

  it("F9 Roster: the selected player line; with an empty unit, the selected unit tab", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    a.key("c");
    a.key("Enter");
    expect(a.top().id).toBe("fRoster");
    for (let i = 0; i < 3 && a.hh.call<unknown[]>("rosterLines", a.top()).length === 0; i++) a.key("ArrowRight");
    a.mount();
    a.hh.call("focusMenuScreen", null);
    let f = focused(a.menu);
    expect(f.map((e) => e.tagName)).toEqual(["tr"]);
    expect(f[0]?.classes).toContain("sel");
    for (let i = 0; i < 3 && a.hh.call<unknown[]>("rosterLines", a.top()).length > 0; i++) a.key("ArrowRight");
    expect(a.hh.call<unknown[]>("rosterLines", a.top())).toHaveLength(0);
    a.mount();
    a.hh.call("focusMenuScreen", null);
    f = focused(a.menu);
    expect(f).toHaveLength(1);
    expect(f[0]?.classes).toEqual(expect.arrayContaining(["tab", "sel"]));
    // No focus ring of its own on the selected line (DESIGN.md Rows, Keyboard focus).
    expect(decls(".main-menu tr.sel:focus-visible")["outline"]).toBe("none");
  });
});

describe("F4: the legend is sticky and the gold bar clears the swatch", () => {
  it("the key legend is sticky at the bottom on a color.bg backing at 0.85; 14 px before the swatch", () => {
    const l = decls(".menu-frame:not(.draft-room) .key-legend");
    expect(l["position"]).toBe("sticky");
    expect(l["bottom"]).toBe("0");
    expect(l["background"]).toBe("color-mix(in srgb, var(--bg) 85%, transparent)");
    expect(decls(".main-menu .team-list tr:not(.group) > td:first-child")["padding-left"]).toBe("14px");
  });
});

describe("the draft board: off rows, target rows, the preview at large text", () => {
  const player = (o: Partial<AvailablePlayer>): AvailablePlayer => ({ id: "P1", name: "Jalen Smith", position: "TE", overall: 80, ratings: { speed: 1, strength: 2, agility: 3, awareness: 4 }, skills: {}, positionRank: 1, legal: true, blockedBy: null, use: "starter", depthRank: 1, ...o }) as AvailablePlayer;
  const noop = (): void => undefined;

  it("a target's row has the diamond with the word Target in its mark cell (A8)", () => {
    const { rows } = boardTable({ rows: [player({ id: "P1" }), player({ id: "P2" })], columns: [], showPos: true, sortBy: "overall", targets: new Set(["P1"]), onRow: noop, onMove: noop, onDraft: noop, onSort: noop });
    const mark = (rows[0] as unknown as FakeEl).querySelector(".mark");
    expect(mark?.querySelector(".diamond")).not.toBeNull();
    expect(mark?.textContent).toBe("Target");
    expect((rows[1] as unknown as FakeEl).querySelector(".mark")?.textContent).toBe("");
  });

  it("a highlighted off row is the dashed outline only: no select fill, no gold bar (Rows, Off)", () => {
    expect(decls(".board-table tr.off.sel > *")["background"]).toBe("transparent");
    expect(decls(".board-table tr.off.sel > :first-child")["box-shadow"]).toBe("none");
    const o = decls(".board-table tr.off.sel");
    expect(o["outline"]).toMatch(/^1px dashed /);
    expect(o["outline-offset"]).toBe("-2px");
  });

  it("at 125% and 150% the status line keeps the Auto-pick preview; the skills line is a second line until the row floor; at 200% none", () => {
    for (const size of [125, 150, 200]) {
      const a = roomApp();
      a.settings.textSize = size;
      startDraft(a);
      expect(a.hh.call<{ columns: number }>("roomLayout").columns, `${size}`).toBeLessThan(3);
      expect(a.hh.call<string>("roomStatus"), `${size}`).toMatch(/^Auto-pick would take /);
      const p = D.boardRows(a.room().view, "All", "overall")[0] as AvailablePlayer;
      const skills = a.frame().querySelector(".draft-skills");
      if (size === 200) expect(skills, "200").toBeNull();
      else expect(skills?.textContent, `${size}`).toBe(D.positionSkills(p.position, (a.app["templates"] as { overallWeights: Readonly<Record<string, Readonly<Record<string, number>>>> }).overallWeights).map((k) => `${D.ratingLabel(k)} ${p.skills[k] ?? ""}`).join(", "));
    }
  });

  it("the skills line goes when it would leave the board fewer whole rows than its floor (8 at 125%)", () => {
    expect(DASHBOARD.boardRowFloor).toEqual({ 100: 10, 125: 8, 150: 6 });
    const a = roomApp();
    a.settings.textSize = 125;
    startDraft(a);
    const set = (el: FakeEl | null | undefined, box: Record<string, number>): void => void Object.assign(el as object, box);
    const lay = (rows: number): FakeEl => {
      const f = a.mount();
      const scroll = f.querySelector(".board-scroll") as FakeEl;
      set(scroll, { clientHeight: 32 + 40 * rows + 5 });
      set(scroll.querySelector("thead"), { offsetHeight: 32 });
      for (const tr of scroll.querySelectorAll("tr")) set(tr, { offsetHeight: 40 });
      return f;
    };
    lay(8);
    expect(a.hh.call<boolean>("fitRoom")).toBe(false);
    expect(a.frame().querySelector(".draft-skills")).not.toBeNull();
    // Measured once per window and text size: a later render with less room reads nothing.
    lay(7);
    expect(a.hh.call<boolean>("fitRoom")).toBe(false);
    expect(a.frame().querySelector(".draft-skills")).not.toBeNull();
    // A new window size (here: the record cleared) measures again.
    a.room()["fit"] = null;
    lay(7);
    expect(a.hh.call<boolean>("fitRoom")).toBe(true);
    expect(a.frame().querySelector(".draft-skills")).toBeNull();
    expect(a.hh.call<string>("roomStatus")).toMatch(/^Auto-pick would take /);
  });
});

describe("A8 on a narrow board: the target's mark is counted before Use is cut", () => {
  it("while the table is wider than its sheet, rating columns drop from the right (AWR, then AGI), never Use or the word", () => {
    expect(D.dropColumns(["speed", "strength", "agility", "awareness"], 2, "overall")).toEqual(["speed", "strength"]);
    expect(D.dropColumns(["speed", "strength", "agility", "awareness"], 1, "awareness")).toEqual(["speed", "strength", "awareness"]);
    expect(D.dropColumns(["speed", "strength", "agility"], 5, "overall")).toEqual(["speed", "strength"]);
    const a = roomApp();
    startDraft(a);
    a.key("ArrowDown");
    a.key("t");
    const cols = (): string[] => a.hh.call<{ columns: string[] }>("roomBoard").columns;
    expect(cols()).toEqual(["speed", "strength", "agility", "awareness"]);
    const lay = (over: number): void => {
      const f = a.mount();
      const scroll = f.querySelector(".board-scroll") as FakeEl;
      Object.assign(scroll, { clientWidth: 550 });
      Object.assign(scroll.querySelector(".board-table") as FakeEl, { scrollWidth: 550 + over });
    };
    lay(58);
    expect(a.hh.call<boolean>("fitBoardWidth")).toBe(true);
    expect(cols()).toEqual(["speed", "strength", "agility"]);
    lay(3);
    expect(a.hh.call<boolean>("fitBoardWidth")).toBe(true);
    expect(cols()).toEqual(["speed", "strength"]);
    lay(0);
    expect(a.hh.call<boolean>("fitBoardWidth")).toBe(false);
    // Fitted: later renders read nothing, and the word stays in the row.
    lay(40);
    expect(a.hh.call<boolean>("fitBoardWidth")).toBe(false);
    expect(a.frame().querySelectorAll(".board-table .mark .target-mark").map((m) => m.textContent)).toEqual(["Target"]);
    expect(a.frame().querySelector(".board-table thead")?.textContent).toContain("Use");
    // Untargeted, the table is laid out afresh with all four.
    a.key("t");
    expect(cols()).toEqual(["speed", "strength", "agility", "awareness"]);
  });
});

describe("the tracker's short-window step is measured", () => {
  it("when the 11 rows overflow the tracker it becomes the needs line above the board; when they fit nothing changes", () => {
    const a = roomApp();
    startDraft(a);
    let f = a.mount();
    const t = f.querySelector(".draft-tracker") as FakeEl;
    Object.assign(t, { scrollHeight: 400, clientHeight: 400 });
    expect(a.hh.call<boolean>("fitRoom")).toBe(false);
    expect(a.frame().querySelector(".draft-tracker")).not.toBeNull();
    f = a.mount();
    Object.assign(f.querySelector(".draft-tracker") as FakeEl, { scrollHeight: 433, clientHeight: 400 });
    expect(a.hh.call<boolean>("fitRoom")).toBe(true);
    f = a.mount();
    expect(f.querySelector(".draft-tracker")).toBeNull();
    expect(f.classes).toContain("no-tracker");
    const needs = f.querySelector(".draft-needs");
    expect(needs?.textContent).toMatch(/^Open: .*Starters open: \d+\.$/);
    // Above the board: before the columns in the frame.
    expect(f.elements.indexOf(needs as FakeEl)).toBeLessThan(f.elements.indexOf(f.querySelector(".draft-cols") as FakeEl));
    expect(a.hh.call<boolean>("fitRoom")).toBe(false);
    // A new window size measures again from the full tracker.
    (globalThis as unknown as { window: { innerHeight: number } }).window.innerHeight = 900;
    try {
      expect(a.frame().querySelector(".draft-tracker")).not.toBeNull();
    } finally {
      (globalThis as unknown as { window: { innerHeight: number } }).window.innerHeight = 720;
    }
  });
});

describe("F5c3 and F5d: the legend is pinned to the overlay's bottom edge", () => {
  it("the legend is the panel's last child, sticky at bottom 0 on color.overlay; the panel has no bottom padding under it", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    a.key("c");
    const panel = a.frame().querySelector(".draft-overlay-panel") as FakeEl;
    expect(panel.elements.at(-1)?.classes).toContain("key-legend");
    const l = decls(".draft-overlay-panel .key-legend");
    expect(l["position"]).toBe("sticky");
    expect(l["bottom"]).toBe("0");
    expect(l["background"]).toBe("var(--overlay)");
    expect(decls(".draft-overlay-panel.wide")["padding-bottom"]).toBe("0");
  });
});

describe("A1 under an overlay: the inert room shows no gold", () => {
  it("the inert room's selected line drops the gold bar", () => {
    expect(decls(".draft-room[inert] .roster tr.sel > :first-child")["box-shadow"]).toBe("none");
  });
});

describe("draft.bug: the plate (and every segment) fits 48 px at the capped bar scale", () => {
  it("by the CSS's own sizes at --bar-scale 1.25", () => {
    const cap = Number(/min\(var\(--text-scale\),\s*([\d.]+)\)/.exec(decls(".draft-bug")["--bar-scale"] ?? "")?.[1]);
    expect(cap).toBe(1.25);
    expect(decls(".draft-bug")["height"]).toBe("48px");
    const px = (v: string | undefined): number => {
      const m = /calc\((\d+(?:\.\d+)?)px \* var\(--bar-scale\)\)/.exec(v ?? "");
      return m !== null ? Number(m[1]) * cap : Number(/^(\d+(?:\.\d+)?)px/.exec(v ?? "")?.[1]);
    };
    const lh = (sel: string): number => Number(decls(sel)["line-height"]);
    // The plate: the name, the gap, then the second line ("You" pill and ON THE CLOCK) at line height 1.
    const name = px(decls(".dbug-name")["font-size"]) * lh(".dbug-name");
    const gap = px(decls(".dbug-plate")["gap"]);
    expect(lh(".dbug-plate .plate-sub")).toBe(1);
    const pad = Number(/^(\d+)px/.exec(decls(".you")["padding"] ?? "")?.[1]);
    const pill = px(decls(".draft-bug .you")["font-size"]) * lh(".you") + 2 * pad;
    const small = px(decls(".dbug-small")["font-size"]) * lh(".dbug-plate .plate-sub");
    const plate = name + gap + Math.max(pill, small);
    expect(plate).toBeLessThanOrEqual(48);
    expect(plate).toBeCloseTo(46.5, 5);
    // The next-pick segment: the label (type.bugPeriod, line height 1), the gap, then bug small at 1.2.
    const next = px(decls(".dbug-label")["font-size"]) * lh(".dbug-label") + px(decls(".dbug-next")["gap"]) + px(decls(".dbug-small")["font-size"]) * lh(".dbug-next .dbug-small");
    expect(next).toBeLessThanOrEqual(48);
  });
});
