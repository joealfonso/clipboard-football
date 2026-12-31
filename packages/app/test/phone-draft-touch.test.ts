// The draft room by finger and by key on a phone (docs/specs/m2-phone-layout.md, Every screen, Draft
// room; review of chunk 6): a swipe scrolls and changes nothing, a double tap never drafts, the
// controls with no key of their own answer Enter and Space, and a tapped row stays above its sheet.
// The fake DOM measures nothing: boxes are set here, real drags are checked in the browser.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { hubDivisionTable } from "../src/ui/seasonDom";
import { FakeEl, installFakeDom } from "./fake-dom";
import { phoneDraft, type PhoneDraft } from "./phone-draft-support";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });

const rowsOf = (f: FakeEl): FakeEl[] => (f.querySelector(".board-table tbody") as FakeEl).elements;
const draftName = (f: FakeEl): string => f.querySelectorAll(".room-actions button")[0]?.getAttribute("aria-label") ?? "";

describe("the draft board under a finger", () => {
  let a: PhoneDraft;
  beforeEach(() => {
    a = phoneDraft(390, 660);
  });

  it("a swipe over the rows changes no selection, no Draft name, and draws nothing", () => {
    const f = a.frame();
    const name = draftName(f);
    const renders = vi.fn();
    Object.assign(a.app, { render: renders, lastPointer: "touch" });
    rowsOf(f).slice(1, 7).forEach((tr, i) => {
      tr.fire("mouseenter");
      tr.fire("pointermove", { pointerType: "touch", clientX: 100, clientY: 400 - 40 * i, movementY: -40 });
    });
    expect(a.room().sel).toBe(0);
    expect(renders).not.toHaveBeenCalled();
    expect(draftName(a.frame())).toBe(name);
  });

  it("a mouse moving over a row still takes the highlight", () => {
    Object.assign(a.app, { inputMode: "keys", lastPointer: "mouse" });
    const f = a.frame();
    rowsOf(f)[2]?.fire("pointermove", { pointerType: "mouse", clientX: 100, clientY: 90 });
    rowsOf(f)[3]?.fire("pointermove", { pointerType: "mouse", clientX: 100, clientY: 130 });
    expect(a.room().sel).toBe(3);
  });

  it("a fast double tap drafts no one; a mouse's double-click does", () => {
    const picks = (): number => (a.room()["view"] as { userRoster?: unknown[]; picks: unknown[] }).picks.length;
    const before = picks();
    Object.assign(a.app, { lastPointer: "touch" });
    const tr = rowsOf(a.frame())[2] as FakeEl;
    for (const t of ["click", "click", "dblclick"]) tr.fire(t, { detail: 1 });
    a.pump();
    expect(picks()).toBe(before);
    Object.assign(a.app, { inputMode: "keys", lastPointer: "mouse" });
    (rowsOf(a.frame())[2] as FakeEl).fire("dblclick", { detail: 2 });
    a.pump();
    expect(picks()).toBeGreaterThan(before);
  });
});

describe("the phone draft room by keyboard", () => {
  it("Enter and Space press Previous, Next, Sort and Close, reached by Tab", () => {
    const a = phoneDraft(390, 660);
    Object.assign(a.app, { inputMode: "keys" });
    const press = (sel: string, key: string, i = 0): void => {
      const f = a.frame();
      (a.app["root"] as { menu: FakeEl }).menu.replaceChildren(f);
      const doc = globalThis.document as unknown as Record<string, unknown>;
      a.key("Tab");
      doc["activeElement"] = f.querySelectorAll(sel)[i];
      a.key(key);
      doc["activeElement"] = null;
    };
    const tab = a.room()["tab"] as unknown as number;
    press(".room-step", "Enter", 1);
    expect(a.room()["tab"]).toBe(tab + 1);
    press(".room-step", " ", 0);
    expect(a.room()["tab"]).toBe(tab);
    press(".room-sort", "Enter");
    expect(a.room()["sort"]).not.toBe("overall");
    a.key("i");
    expect(a.room().detailUp).toBe(true);
    // docs/specs/m2-close-and-back.md: the sheet's own Close is the one Close button.
    press(".close-btn", "Enter");
    expect(a.room().detailUp).toBe(false);
  });

  it("I opens the player's sheet and closes it; Esc closes it before it opens the menu", () => {
    const a = phoneDraft(390, 660);
    const up = (): boolean => a.frame().querySelector(".room-detail") !== null;
    a.key("i");
    expect(up()).toBe(true);
    a.key("I");
    expect(up()).toBe(false);
    a.key("i");
    a.key("Escape");
    expect(up()).toBe(false);
    expect(a.top().id).toBe("draft");
    a.key("Escape");
    expect(a.top().id).toBe("draftMenu");
  });

  it("the pressed control keeps the focus through the rebuild", () => {
    const a = phoneDraft(390, 660);
    const f = a.frame();
    (a.app["root"] as { menu: FakeEl }).menu.replaceChildren(f);
    for (const act of ["previous", "next", "sort"]) {
      a.hh.call("focusMenuScreen", act);
      expect(f.querySelectorAll("button").find((b) => b.getAttribute("data-act") === act)?.focused, act).toBe(true);
    }
  });
});

describe("the tapped row stays above the player's sheet", () => {
  /** A board from `top` to `bottom`, rows of 44 px under a 30 px heading, row `sel` tapped, the sheet's top edge at `sheet`. */
  function place(o: { top: number; bottom: number; sheet: number; sel: number }): { row: { top: number; bottom: number }; page: number } {
    const a = phoneDraft(390, 660);
    a.hh.call("roomPoint", o.sel, null);
    const f = a.frame();
    const menu = (a.app["root"] as { menu: FakeEl }).menu;
    menu.replaceChildren(f);
    const m = menu as unknown as { scrollTop: number };
    m.scrollTop = 0;
    const scroller = f.querySelector(".board-scroll") as FakeEl;
    const s = scroller as unknown as { scrollTop: number; clientHeight: number };
    Object.assign(s, { scrollTop: 0, clientHeight: o.bottom - o.top });
    const box = (top: number, bottom: number) => ({ left: 0, right: 390, width: 390, top, bottom, height: bottom - top });
    scroller.getBoundingClientRect = () => box(o.top - m.scrollTop, o.bottom - m.scrollTop);
    (f.querySelector(".room-detail") as FakeEl).getBoundingClientRect = () => box(o.sheet, 660);
    Object.assign(scroller.querySelector("thead") as FakeEl, { offsetHeight: 30 });
    const row = scroller.querySelector(".sel") as FakeEl;
    // FakeEl has no tag.class compound and no :not(): the same elements, for those selectors.
    const find = scroller.querySelector.bind(scroller);
    scroller.querySelector = (sel) => (sel === "tr.sel" ? row : find(sel));
    Object.assign(row, { offsetTop: 30 + 44 * o.sel, offsetHeight: 44 });
    row.getBoundingClientRect = () => box(o.top - m.scrollTop + 30 + 44 * o.sel - s.scrollTop, o.top - m.scrollTop + 74 + 44 * o.sel - s.scrollTop);
    const inMenu = menu.querySelector.bind(menu);
    menu.querySelector = (sel) => (sel.startsWith(".draft-room:not(") ? scroller : inMenu(sel));
    a.app["revealPending"] = true;
    a.hh.call("placeRoomScroll");
    const r = row.getBoundingClientRect();
    return { row: { top: r.top, bottom: r.bottom }, page: m.scrollTop };
  }

  it("a sheet over the board's lower part: the board scrolls the row clear of it, the page stays", () => {
    const p = place({ top: 200, bottom: 560, sheet: 320, sel: 6 });
    expect(p.row.bottom).toBeLessThanOrEqual(320);
    expect(p.row.top).toBeGreaterThanOrEqual(230);
    expect(p.page).toBe(0);
  });

  it("a sheet over all of it: the page scrolls until the row shows", () => {
    const p = place({ top: 260, bottom: 460, sheet: 230, sel: 3 });
    expect(p.row.bottom).toBeLessThanOrEqual(230);
    expect(p.row.top).toBeGreaterThanOrEqual(0);
    expect(p.page).toBeGreaterThan(0);
  });

  it("a row already in the clear moves nothing", () => {
    const p = place({ top: 200, bottom: 560, sheet: 400, sel: 1 });
    expect([p.row.top, p.page]).toEqual([274, 0]);
  });
});

describe("the hub's division table", () => {
  it("PF, PA and Strk carry `wide` in the heading and in every row, and nothing else does", () => {
    installFakeDom(1280, 720);
    const s = { wins: 3, losses: 1, ties: 0, pointsFor: 90, pointsAgainst: 70, streak: { kind: "W", length: 2 } };
    const t = hubDivisionTable({ heading: "North", lines: [1, 2].map((place) => ({ place, teamId: `T0${place}`, s })) } as never, "T01" as never, (id) => String(id)) as unknown as FakeEl;
    const wide = (tr: FakeEl): number[] => tr.elements.flatMap((c, i) => (c.has("wide") ? [i] : []));
    for (const tr of t.querySelectorAll("tr")) expect(wide(tr)).toEqual([5, 6, 7]);
  });
});
