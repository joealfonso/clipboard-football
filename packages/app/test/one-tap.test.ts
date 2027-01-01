// One tap does one thing (docs/specs/m4-one-tap-one-action.md, criterion 7): on a phone the tap that
// opened Pick your team also picked the team under the finger, since the row acts on pointer up and
// the browser's click lands on the next screen. Driven through the app's own listeners.

import { beforeEach, describe, expect, it } from "vitest";
import type { FranchiseTeam } from "@clipboard-football/shared";
import { ClickPicker } from "../src/ui/click";
import type { ScreenModel } from "../src/ui/screens";
import { appHarness, FakeEl, FakeWindow, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

const team = (id: string, place: string, nickname: string): FranchiseTeam => ({ id, place, nickname, conference: "F", division: "North" });
const TEAMS = [team("T00", "Ash", "Loons"), team("T01", "Birch", "Otters"), team("T02", "Cobalt Bay", "Herons")];

/** The New franchise screen in an App whose presses are wired as the constructor wires them. */
function setup() {
  const win = new FakeWindow().install();
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human });
  const menu = (hh.app["root"] as unknown as { menu: FakeEl }).menu;
  const f = { teams: TEAMS, team: TEAMS[0], seed: 1, slot: "random" };
  const top = (): { id: string } => (hh.app["stack"] as { id: string }[]).at(-1) as { id: string };
  const render = (): void => {
    const body = top().id === "franchiseTeam" ? hh.call<FakeEl[]>("pickTeamBody", top()) : [hh.call<FakeEl>("rowsGroup", "New franchise", hh.call<ScreenModel>("screenModel").rows)];
    menu.replaceChildren(...body);
  };
  Object.assign(hh.app, { game: null, stack: [{ id: "title" }, { id: "franchiseNew", f }], clicks: new ClickPicker<unknown>(), pressed: null, menuEnter: null, client: { send: () => undefined }, render, renderStatus: () => undefined, screenTrail: { open: () => undefined, close: () => 0 } });
  hh.call("wirePresses");
  render();
  const yourTeam = (): FakeEl => menu.querySelector('button[data-key="1"]') as FakeEl;
  const teamRow = (i: number): FakeEl => menu.querySelectorAll(".team-name")[i] as FakeEl;
  /** A press and release on `el`; the browser's click then goes to what `click` finds there. */
  const tap = (el: FakeEl, click: () => FakeEl, pointerType = "touch"): void => {
    Object.assign(document, { elementFromPoint: () => el });
    win.dispatch(el, "pointerdown", { pointerType });
    win.dispatch(el, "pointerup", { pointerType });
    // The click doesn't say it came from a touch: not every browser's does.
    win.dispatch(click(), "click", { detail: 1 });
  };
  return { win, f, top, yourTeam, teamRow, tap };
}

describe("one tap on Your team", () => {
  beforeEach(() => installFakeDom(390, 844));

  it("opens the list and leaves the team; the next tap picks", () => {
    const a = setup();
    a.tap(a.yourTeam(), () => a.teamRow(1));
    expect(a.top().id).toBe("franchiseTeam");
    expect(a.f.team).toBe(TEAMS[0]);
    a.tap(a.teamRow(2), () => a.teamRow(2));
    expect(a.top().id).toBe("franchiseNew");
    expect(a.f.team).toBe(TEAMS[2]);
  });

  it("a click no pointer made (detail 0) still picks after that tap", () => {
    const a = setup();
    a.tap(a.yourTeam(), () => a.teamRow(1));
    a.win.dispatch(a.teamRow(1), "click", { detail: 0 });
    expect(a.top().id).toBe("franchiseNew");
    expect(a.f.team).toBe(TEAMS[1]);
  });
});

/** A pointer's compatibility mouse event, as the browser sends it to `el` alone (enter and leave don't bubble). */
const mouse = (el: FakeEl, type: string): void => el.fire(type, { relatedTarget: null, clientX: 0, clientY: 0 });

describe("a touch's compatibility mouse events hover nothing (Decision 6)", () => {
  beforeEach(() => {
    installFakeDom(390, 844);
    (globalThis as unknown as Record<string, unknown>)["Node"] = FakeEl;
  });

  /** An App with a player card open over the field, its pointers wired as the constructor wires them. */
  function cardOpen(inputMode: "touch" | "keys", lastPointer: string) {
    const win = new FakeWindow().install();
    const g = simGame(1, "away");
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const root = hh.app["root"] as unknown as { canvas: FakeEl; markCard: FakeEl };
    const board = new FakeEl("canvas");
    const marks = ["one", "two", "three"].map((id) => ({ id, x: 0, y: 0 }));
    const still = (): void => undefined;
    Object.assign(hh.app, { board, inputMode, lastPointer, phone: () => true, phoneMarks: () => marks, animator: { pause: still, resume: still, redraw: still }, cardTrail: { open: still, close: () => null }, screenTrail: { open: still, close: () => 0 }, requestRanks: still, requestBox: still, pageNow: () => ({ width: 390 }), pageK: () => 1, swipeFrom: null, markCard: "one", markCardHovered: true });
    Object.assign(hh.app, { render: () => root.markCard.replaceChildren(...(hh.app["markCard"] === null ? [] : [hh.call<FakeEl>("cardFooter")])) });
    hh.call("wireMarkCard");
    hh.call("render");
    const button = (label: string): FakeEl => root.markCard.querySelectorAll("button").find((b) => b.textContent === label) as FakeEl;
    return { win, hh, root, board, button, card: () => hh.app["markCard"] };
  }

  it("Next, Previous and a swipe page the card, and the mouseleave after each leaves it open; Back closes it", () => {
    const a = cardOpen("touch", "touch");
    const leave = (): void => [a.root.markCard, a.root.canvas, a.board].forEach((el) => mouse(el, "mouseleave"));
    a.button("Next").fire("click", { detail: 1 });
    leave();
    expect(a.card()).toBe("two");
    a.button("Previous").fire("click", { detail: 1 });
    leave();
    expect(a.card()).toBe("one");
    a.win.dispatch(a.root.markCard, "pointerdown", { pointerType: "touch", clientX: 300, clientY: 20 });
    a.win.dispatch(a.root.markCard, "pointerup", { pointerType: "touch", clientX: 100, clientY: 20 });
    leave();
    expect(a.card()).toBe("two");
    a.button("Close").fire("click", { detail: 1 });
    expect(a.card()).toBeNull();
  });

  it.each(["canvas", "markCard", "board"] as const)("a touch's mouseleave on the %s keeps the card; a mouse's closes it", (where) => {
    const el = (a: ReturnType<typeof cardOpen>): FakeEl => (where === "board" ? a.board : a.root[where]);
    const touch = cardOpen("touch", "touch");
    mouse(el(touch), "mouseleave");
    expect(touch.card()).toBe("one");
    const real = cardOpen("keys", "mouse");
    mouse(el(real), "mouseleave");
    expect(real.card()).toBeNull();
  });

  describe("a tap outside the open card, on a phone", () => {
    /** The card open during a play: Skip counts its clicks, and each render replaces the button, as the play bar's does. */
    function playing() {
      const a = cardOpen("touch", "touch");
      Object.assign(a.hh.app, { clicks: new ClickPicker<unknown>() });
      a.hh.call("wirePresses");
      const bar = new FakeEl("div");
      const log: string[] = [];
      const draw = a.hh.app["render"] as unknown as () => void;
      const render = (): void => {
        draw();
        const skip = new FakeEl("button");
        skip.addEventListener("click", () => log.push(`skip, card ${String(a.card())}`));
        bar.replaceChildren(skip);
      };
      Object.assign(a.hh.app, { render });
      render();
      const skip = (): FakeEl => bar.elements[0] as FakeEl;
      const send = (el: FakeEl, type: string, pointerType: string, clientX = 0): void => a.win.dispatch(el, type, { pointerType, clientX, detail: type === "click" ? 1 : 0 });
      return { ...a, bar, skip, log, send };
    }

    it("touch: Skip closes the card on the release, and its click then skips the play", () => {
      const a = playing();
      a.send(a.skip(), "pointerdown", "touch");
      expect(a.card(), "nothing closes on the press").toBe("one");
      a.send(a.skip(), "pointerup", "touch");
      expect(a.card()).toBeNull();
      a.send(a.skip(), "click", "touch");
      expect(a.log).toEqual(["skip, card null"]);
    });

    it("pen: the button stays in place until its click, which skips and closes the card", () => {
      const a = playing();
      const pressed = a.skip();
      a.send(pressed, "pointerdown", "pen");
      a.send(pressed, "pointerup", "pen");
      expect(a.skip()).toBe(pressed);
      a.send(pressed, "click", "pen");
      expect(a.log).toHaveLength(1);
      expect(a.card()).toBeNull();
    });

    it.each(["touch", "pen"])("%s: a control that opens on the release still opens, and the card is closed", (kind) => {
      const a = playing();
      const last = new FakeEl("section");
      a.hh.call("opensOnPress", last, () => a.hh.call("openOverlay", { id: "details" }));
      a.send(last, "pointerdown", kind);
      a.send(last, "pointerup", kind);
      expect((a.hh.app["stack"] as { id: string }[]).at(-1)?.id).toBe("details");
      expect(a.card()).toBeNull();
    });

    it("a press on the card, the field or the board leaves it open: its buttons, a swipe, an empty spot", () => {
      const a = playing();
      for (const el of [a.root.canvas, a.board, a.root.markCard]) {
        // Off every mark.
        a.win.dispatch(el, "pointerdown", { pointerType: "touch", clientX: 200, clientY: 300 });
        a.win.dispatch(el, "pointerup", { pointerType: "touch", clientX: 200, clientY: 300 });
        expect(a.card()).toBe("one");
      }
      const next = a.button("Next");
      for (const type of ["pointerdown", "pointerup", "click"]) a.send(next, type, "touch");
      expect(a.card()).toBe("two");
      a.send(a.button("Next"), "pointerdown", "touch", 300);
      a.send(a.root.markCard, "pointerup", "touch", 100);
      expect(a.card()).toBe("three");
    });

    it("a cancelled press closes nothing, nor does the next release; a press that opened the card keeps it", () => {
      const a = playing();
      a.send(a.skip(), "pointerdown", "touch");
      a.send(a.skip(), "pointercancel", "touch");
      a.send(a.root.markCard, "pointerup", "touch");
      expect(a.card()).toBe("one");
      a.hh.call("closeMarkCard");
      a.send(a.skip(), "pointerdown", "touch");
      a.hh.call("openMarkCard", "two");
      a.send(a.skip(), "pointerup", "touch");
      expect(a.card()).toBe("two");
    });

    it("a mouse's click outside closes nothing by itself, as before", () => {
      const a = playing();
      for (const type of ["pointerdown", "pointerup", "click"]) a.send(a.skip(), type, "mouse");
      expect(a.log).toHaveLength(1);
      expect(a.card()).toBe("one");
    });
  });

  it("the draft board: a touch's mouseenter leaves the highlight, a click takes it, a mouse's hover still moves it", () => {
    const g = simGame(1, "away");
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const room = { sel: 0, sort: "overall", cache: null, view: { user: { targets: [] } }, teams: [], beat: null, scroll: 0 };
    (hh.app as unknown as { fr: { room: unknown } }).fr.room = room;
    const rows = [0, 1, 2].map((i) => ({ id: `P${i}`, name: `Player ${i}`, position: "QB", overall: 80 - i, ratings: {}, skills: {}, legal: true }));
    Object.assign(hh.app, { render: () => undefined, patchRoomMove: () => true, keyedSinceMove: false, inputMode: "touch", lastPointer: "touch" });
    const trs = hh.call<FakeEl>("boardElement", "All", [], rows).querySelectorAll("tr").filter((r) => r.getAttribute("id") !== null);
    mouse(trs[2] as FakeEl, "mouseenter");
    expect(room.sel).toBe(0);
    trs[2]?.fire("click", { detail: 1 });
    expect(room.sel).toBe(2);
    Object.assign(hh.app, { inputMode: "keys", lastPointer: "mouse" });
    mouse(trs[1] as FakeEl, "mouseenter");
    expect(room.sel).toBe(1);
  });
});
