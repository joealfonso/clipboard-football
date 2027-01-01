// docs/specs/m4-one-tap-one-action.md, rules 1 to 5 and acceptance criteria 2 to 6, as far as node
// allows: the App's own press wiring and render methods over the fake DOM, with the browser's click
// (and dblclick) played by the test onto whatever it says is under the finger. A touch's click here
// never says it came from a touch. one-tap.test.ts covers criterion 7's core.

import { beforeEach, describe, expect, it } from "vitest";
import type { AvailablePlayer, FranchiseTeam } from "@clipboard-football/shared";
import { ClickPicker } from "../src/ui/click";
import type { ScreenModel } from "../src/ui/screens";
import { appHarness, FakeEl, FakeWindow, installFakeDom, type FakeEventInit } from "./fake-dom";
import { simGame } from "./sim-games";

const team = (id: string, place: string, nickname: string): FranchiseTeam => ({ id, place, nickname, conference: "F", division: "North" });
const TEAMS = [team("T00", "Ash", "Loons"), team("T01", "Birch", "Otters"), team("T02", "Cobalt Bay", "Herons")];

type Press = "touch" | "pen" | "mouse";
const TAPS = ["touch", "pen"] as const;

/** A box every press at (50, 20) is inside. */
const BOX = { left: 0, top: 0, width: 100, height: 40, right: 100, bottom: 40 };
const AT = { clientX: 50, clientY: 20 };

/** An App whose presses are wired by its own wirePresses, and the finger that drives it. */
function harness() {
  const win = new FakeWindow().install();
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human });
  const root = hh.app["root"] as unknown as { menu: FakeEl; panel: FakeEl; canvas: FakeEl; markCard: FakeEl; topBar: FakeEl };
  Object.assign(hh.app, { clicks: new ClickPicker<unknown>(), pressed: null, menuEnter: null, client: { send: () => undefined }, render: () => undefined, renderStatus: () => undefined, screenTrail: { open: () => undefined, close: () => 0 } });
  hh.call("wirePresses");
  const stack = (): { id: string }[] => hh.app["stack"] as { id: string }[];
  const top = (): { id: string } => stack().at(-1) as { id: string };
  const under = (el: FakeEl): void => void Object.assign(document, { elementFromPoint: () => el });
  const send = (el: FakeEl, type: string, init: FakeEventInit): void => win.dispatch(el, type, { ...AT, ...init });
  const down = (el: FakeEl, pointerType: Press = "touch"): void => (under(el), send(el, "pointerdown", { pointerType }));
  const up = (el: FakeEl, pointerType: Press = "touch"): void => (under(el), send(el, "pointerup", { pointerType }));
  /** The browser's click: a pointer's counts its presses (detail 1), a key's or assistive tech's is 0. */
  const click = (el: FakeEl, detail = 1): void => send(el, "click", { detail });
  const dblclick = (el: FakeEl): void => send(el, "dblclick", { detail: 2 });
  /** A press and release on `el`, then the browser's click on `lands` (what is under the finger by then). */
  const tap = (el: FakeEl, lands: () => FakeEl = () => el, pointerType: Press = "touch"): void => {
    down(el, pointerType);
    up(el, pointerType);
    click(lands(), 1);
  };
  return { win, hh, root, stack, top, under, down, up, send, click, dblclick, tap };
}

/** New franchise with its "Your team" row and, once opened, Pick your team, drawn by the app's own methods. */
function franchise() {
  const a = harness();
  const f = { teams: TEAMS, team: TEAMS[0], seed: 1, slot: "random" };
  const render = (): void => {
    const body = a.top().id === "franchiseTeam" ? a.hh.call<FakeEl[]>("pickTeamBody", a.top()) : [a.hh.call<FakeEl>("rowsGroup", "New franchise", a.hh.call<ScreenModel>("screenModel").rows)];
    a.root.menu.replaceChildren(...body);
  };
  Object.assign(a.hh.app, { game: null, stack: [{ id: "title" }, { id: "franchiseNew", f }], render });
  render();
  const yourTeam = (): FakeEl => a.root.menu.querySelector('button[data-key="1"]') as FakeEl;
  const teamRow = (i: number): FakeEl => a.root.menu.querySelectorAll(".team-name")[i] as FakeEl;
  /** Pick your team open, with no press behind it. */
  const open = (): void => {
    a.click(yourTeam(), 0);
    a.hh.call("pick", "1");
    if (a.top().id !== "franchiseTeam") throw new Error("Pick your team did not open");
  };
  return { ...a, f, render, yourTeam, teamRow, open };
}

/** An element whose only behavior is a plain click listener, as the app's lists have, mounted in `parent`. */
function control(parent: FakeEl, rect = BOX): { el: FakeEl; clicks: () => number } {
  let n = 0;
  const el = new FakeEl("button");
  el.rect = rect;
  el.addEventListener("click", () => n++);
  parent.append(el);
  return { el, clicks: () => n };
}

beforeEach(() => installFakeDom(390, 844));

describe("rules 1 and 4: a tap that acted is used up, and the next press is fresh", () => {
  for (const kind of TAPS) {
    it(`${kind}: the tap on Your team leaves the team; an immediate second ${kind} tap picks`, () => {
      const a = franchise();
      a.tap(a.yourTeam(), () => a.teamRow(1), kind);
      expect(a.top().id).toBe("franchiseTeam");
      expect(a.f.team).toBe(TEAMS[0]);
      a.tap(a.teamRow(2), undefined, kind);
      expect(a.top().id).toBe("franchiseNew");
      expect(a.f.team).toBe(TEAMS[2]);
    });
  }

  it("anywhere on the page: the eaten click reaches no listener outside the menu either", () => {
    const a = franchise();
    const elsewhere = control(new FakeEl("body"));
    let atWindow = 0;
    window.addEventListener("click", () => atWindow++);
    a.tap(a.yourTeam(), () => elsewhere.el);
    expect(elsewhere.clicks()).toBe(0);
    expect(atWindow).toBe(0);
  });

  it("a press that scrolls (pointercancel, no click) leaves nothing over for the next press", () => {
    const a = franchise();
    a.open();
    a.down(a.teamRow(1));
    a.send(a.teamRow(1), "pointercancel", { pointerType: "touch" });
    a.tap(a.teamRow(2));
    expect(a.f.team).toBe(TEAMS[2]);
  });

  it("a tap that acted and got no click from the browser leaves nothing over", () => {
    const a = franchise();
    a.down(a.yourTeam());
    a.up(a.yourTeam());
    a.tap(a.teamRow(2));
    expect(a.f.team).toBe(TEAMS[2]);
  });

  it("a released-off press on an opensOnPress element did nothing: the click still works (rule 3)", () => {
    const a = harness();
    let opened = 0;
    const el = control(new FakeEl("div"), { ...BOX, left: 200, right: 300 });
    a.hh.call("opensOnPress", el.el, () => opened++);
    const near = control(new FakeEl("div"));
    a.tap(el.el, () => near.el);
    expect(opened).toBe(0);
    expect(near.clicks()).toBe(1);
  });
});

describe("rule 2: the screen changed between press and click", () => {
  it("a screen that opened by itself during the press: the click does nothing, and the next tap works", () => {
    const a = franchise();
    const blank = new FakeEl("div");
    a.down(blank);
    a.up(blank);
    a.stack().push({ id: "franchiseTeam", f: a.f, sel: 0 } as { id: string });
    a.render();
    a.click(a.teamRow(1));
    expect(a.f.team).toBe(TEAMS[0]);
    expect(a.top().id).toBe("franchiseTeam");
    a.tap(a.teamRow(2));
    expect(a.f.team).toBe(TEAMS[2]);
  });

  it("in a game, a new menu (a worker reply or auto-advance) is another screen", () => {
    const a = harness();
    const game = a.hh.game;
    game["menu"] = { n: 1 };
    const c = control(a.root.panel);
    a.down(c.el);
    a.up(c.el);
    game["menu"] = { n: 2 };
    a.click(c.el);
    expect(c.clicks()).toBe(0);
    a.tap(c.el);
    expect(c.clicks()).toBe(1);
  });

  it("the double click of a pair whose first tap began on another screen does nothing", () => {
    const a = harness();
    const game = a.hh.game;
    game["menu"] = { n: 1 };
    const c = control(a.root.panel);
    let doubles = 0;
    c.el.addEventListener("dblclick", () => doubles++);
    a.tap(c.el);
    game["menu"] = { n: 2 };
    a.tap(c.el);
    a.dblclick(c.el);
    expect(doubles).toBe(0);
  });
});

describe("rule 3 and criterion 5: a press that did nothing, redrawn on the same screen", () => {
  for (const kind of TAPS) {
    it(`${kind}: the panel is rebuilt between release and click: the click on the new row still picks`, () => {
      const a = franchise();
      a.open();
      const before = a.teamRow(2);
      a.down(before, kind);
      a.up(before, kind);
      a.render();
      expect(a.teamRow(2)).not.toBe(before);
      a.click(a.teamRow(2));
      expect(a.f.team).toBe(TEAMS[2]);
    });
  }

  it("a tap in a gap that the browser sends to a nearby control still works", () => {
    const a = franchise();
    a.open();
    const gap = new FakeEl("div");
    a.tap(gap, () => a.teamRow(1));
    expect(a.f.team).toBe(TEAMS[1]);
  });
});

describe("rule 5 and criterion 2: mouse, keyboard and clicks no pointer made", () => {
  it("mouse: a click on Your team opens the list with the team unchanged, a click on a team picks it", () => {
    const a = franchise();
    // A mouse's click goes to the element pressed; the row is gone by then, so it has nowhere to land.
    a.down(a.yourTeam(), "mouse");
    a.up(a.yourTeam(), "mouse");
    expect(a.top().id).toBe("franchiseTeam");
    expect(a.f.team).toBe(TEAMS[0]);
    a.tap(a.teamRow(1), undefined, "mouse");
    expect(a.f.team).toBe(TEAMS[1]);
  });

  it("a mouse's click after a press that acted is not eaten", () => {
    const a = franchise();
    const elsewhere = control(new FakeEl("div"));
    a.tap(a.yourTeam(), () => elsewhere.el, "mouse");
    expect(elsewhere.clicks()).toBe(1);
  });

  it("a detail 0 click after a used-up tap still works (Space, assistive tech)", () => {
    const a = franchise();
    a.tap(a.yourTeam(), () => a.teamRow(1));
    a.click(a.teamRow(1), 0);
    expect(a.f.team).toBe(TEAMS[1]);
  });

  it("keyboard after a used-up tap: arrows and Enter pick as before", () => {
    const a = franchise();
    a.tap(a.yourTeam(), () => a.teamRow(1));
    const key = (k: string): void => void a.hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    key("ArrowDown");
    key("Enter");
    expect(a.top().id).toBe("franchiseNew");
    expect(a.f.team).toBe(TEAMS[1]);
  });
});

describe("rule 1: a press that acted without changing the screen", () => {
  for (const kind of TAPS) {
    it(`${kind}: a row picked on the release (a setting that redraws in place, an off row giving its reason) uses up the tap`, () => {
      const a = harness();
      const picked: string[] = [];
      Object.assign(a.hh.app, { pick: (k: string) => picked.push(k) });
      const row = new FakeEl("button");
      row.setAttribute("data-key", "3");
      a.root.panel.append(row);
      const under = control(a.root.panel);
      a.tap(row, () => under.el, kind);
      expect(picked).toEqual(["3"]);
      expect(under.clicks()).toBe(0);
      a.tap(under.el, undefined, kind);
      expect(under.clicks()).toBe(1);
    });
  }

  it("a press on a row slid off before the release picked nothing: its click still works (rule 3)", () => {
    const a = harness();
    const picked: string[] = [];
    Object.assign(a.hh.app, { pick: (k: string) => picked.push(k) });
    const row = new FakeEl("button");
    row.setAttribute("data-key", "3");
    a.root.panel.append(row);
    const near = control(a.root.panel);
    a.down(row);
    a.up(near.el);
    a.click(near.el);
    expect(picked).toEqual([]);
    expect(near.clicks()).toBe(1);
  });
});

/** The replay strip and the scrub bar the App builds, their presses acting on a stubbed replay. */
describe("criterion 3: replay mode and the scrub bar act on the press", () => {
  const replay = () => {
    const a = harness();
    const acts: string[] = [];
    Object.assign(a.hh.app, {
      replayChrome: null,
      replayPaths: true,
      replay: { t: 0 },
      replayDrag: null,
      replayRepeat: undefined,
      replayMove: () => acts.push("step"),
      replayAt: () => acts.push("seek"),
      endReplayDrag: () => undefined,
      replayToggle: () => acts.push("play"),
      scrubBar: null,
      scrubOn: true,
      scrubDrag: null,
      closeHoverCard: () => undefined,
      endDrag: () => undefined,
      scrubAt: () => acts.push("scrub"),
    });
    const next = control(new FakeEl("div"));
    return { ...a, acts, next };
  };
  /** The press, the release, and the browser's click on a control that came under the finger. */
  const press = (a: ReturnType<typeof replay>, el: FakeEl): void => a.tap(el, () => a.next.el);

  it("a step button steps once, a play button toggles once, and neither tap's click does more", () => {
    const a = replay();
    const { bar } = a.hh.call<{ bar: { buttons: Record<string, FakeEl>; track: FakeEl & { setPointerCapture?: unknown }; tAt: (x: number) => number } }>("replayDom");
    for (const [name, act] of [["stepForward", "step"], ["play", "play"]] as const) {
      const b = bar.buttons[name] as FakeEl;
      b.rect = BOX;
      a.acts.length = 0;
      press(a, b);
      expect(a.acts).toEqual([act]);
      expect(a.next.clicks()).toBe(0);
    }
  });

  it("the replay track and the scrub track move on the press, and the tap's click does nothing", () => {
    const a = replay();
    for (const [build, act] of [["replayDom", "seek"], ["scrubDom", "scrub"]] as const) {
      const built = a.hh.call<{ bar?: { track: FakeEl; tAt: (x: number) => number }; track?: FakeEl; tAt?: (x: number) => number }>(build);
      const bar = (built.bar ?? built) as { track: FakeEl; tAt: (x: number) => number };
      bar.tAt = () => 100;
      Object.assign(bar.track, { setPointerCapture: () => undefined });
      a.acts.length = 0;
      a.down(bar.track);
      expect(a.acts).toEqual([act]);
      a.click(a.next.el);
      expect(a.next.clicks()).toBe(0);
    }
  });
});

/** A phone game with two marks on the field, the card wired by the app's own wireMarkCard. */
function fieldGame() {
  const a = harness();
  const marks = [{ id: "one", x: 50, y: 20 }, { id: "two", x: 300, y: 300 }];
  const next = control(new FakeEl("div"));
  Object.assign(a.hh.app, {
    board: new FakeEl("canvas"),
    phone: () => true,
    phoneMarks: () => marks,
    animator: { marks: () => marks, pause: () => undefined, resume: () => undefined, redraw: () => undefined, plate: () => null },
    cardTrail: { open: () => undefined, close: () => null },
    requestRanks: () => undefined,
    requestBox: () => undefined,
    pageNow: () => ({ width: 390 }),
    pageK: () => 1,
    swipeFrom: null,
    markCardHovered: false,
    render: () => a.root.markCard.replaceChildren(...(a.hh.app["markCard"] === null ? [] : [a.hh.call<FakeEl>("cardFooter")])),
  });
  a.root.canvas.rect = { left: 0, top: 0, width: 390, height: 500, right: 390, bottom: 500 };
  a.hh.call("wireMarkCard");
  const card = (): unknown => a.hh.app["markCard"];
  const foot = (label: "Previous" | "Next" | "Close"): FakeEl => a.root.markCard.querySelectorAll(".bar-btn").find((b) => b.textContent === label) as FakeEl;
  return { ...a, card, foot, next };
}

describe("criterion 3: the player card from a field tap", () => {
  for (const kind of TAPS) {
    it(`${kind}: the tap on a mark opens the card and does nothing else; the next tap on Close closes it`, () => {
      const a = fieldGame();
      a.tap(a.root.canvas, () => a.foot("Close"), kind);
      expect(a.card()).toBe("one");
      a.tap(a.foot("Close"), undefined, kind);
      expect(a.card()).toBe(null);
    });

    it(`${kind}: the opening tap's click on Next does not page; the next tap on Next and Previous page one each`, () => {
      const a = fieldGame();
      a.tap(a.root.canvas, () => a.foot("Next"), kind);
      expect(a.card()).toBe("one");
      a.tap(a.foot("Next"), undefined, kind);
      expect(a.card()).toBe("two");
      a.tap(a.foot("Previous"), undefined, kind);
      expect(a.card()).toBe("one");
    });
  }

  it("a swipe that pages the card does so once: a click that follows it is eaten", () => {
    const a = fieldGame();
    a.tap(a.root.canvas);
    const close = a.foot("Close");
    a.under(close);
    a.send(close, "pointerdown", { pointerType: "touch", clientX: 300, clientY: 20 });
    a.send(close, "pointerup", { pointerType: "touch", clientX: 100, clientY: 20 });
    expect(a.card()).toBe("two");
    a.click(a.foot("Close"));
    expect(a.card()).toBe("two");
  });

  it("a tap on empty field does nothing, so its click still works (rule 3)", () => {
    const a = fieldGame();
    const at = { pointerType: "touch", clientX: 200, clientY: 120 };
    a.send(a.root.canvas, "pointerdown", at);
    a.send(a.root.canvas, "pointerup", at);
    a.click(a.next.el);
    expect(a.card()).toBe(null);
    expect(a.next.clicks()).toBe(1);
  });
});

describe("criterion 3: opensOnPress elements", () => {
  for (const kind of TAPS) {
    it(`${kind}: opens once on the release, its click does nothing on what opened, and the next tap there works`, () => {
      const a = harness();
      let opened = 0;
      const host = new FakeEl("div");
      const el = control(host);
      const row = control(new FakeEl("div"));
      a.hh.call("opensOnPress", el.el, () => opened++);
      a.tap(el.el, () => row.el, kind);
      expect(opened).toBe(1);
      expect(row.clicks()).toBe(0);
      a.tap(row.el, undefined, kind);
      expect(row.clicks()).toBe(1);
    });
  }

  it("a keyboard click (detail 0) still opens it after a used-up tap", () => {
    const a = harness();
    let opened = 0;
    const el = control(new FakeEl("div"));
    a.hh.call("opensOnPress", el.el, () => opened++);
    a.tap(el.el);
    a.click(el.el, 0);
    expect(opened).toBe(2);
  });

  it("the calling strip's Last play button: one tap, and its click lands on nothing", () => {
    const a = harness();
    let sheets = 0;
    Object.assign(a.hh.app, { openLastPlaySheet: () => sheets++ });
    a.hh.game["menu"] = null;
    const strip = a.hh.call<FakeEl>("phoneStrip", a.hh.game, null, true);
    a.root.panel.append(strip);
    const last = strip.querySelector(".strip-last") as FakeEl;
    last.rect = BOX;
    const row = control(new FakeEl("div"));
    a.tap(last, () => row.el);
    expect(sheets).toBe(1);
    expect(row.clicks()).toBe(0);
  });
});

describe("criterion 4: a tap that skips the matchup intro", () => {
  const start = () => {
    const a = fieldGame();
    const body = new FakeEl("body");
    Object.assign(document, { body, hidden: false });
    Object.assign(a.hh.app, { intro: null, placeIntro: () => undefined, onVisibility: () => undefined, reducedMotion: () => true });
    a.hh.call("startIntro", a.hh.game);
    const el = body.elements[0] as FakeEl;
    return { ...a, body, el };
  };

  for (const kind of TAPS) {
    it(`${kind}: skips, and neither the click nor the release does anything underneath`, () => {
      const a = start();
      const row = control(a.root.panel);
      a.down(a.el, kind);
      expect(a.body.elements).toEqual([]);
      a.up(a.root.canvas, kind);
      a.click(row.el);
      expect(a.card()).toBe(null);
      expect(row.clicks()).toBe(0);
      a.tap(row.el, undefined, kind);
      expect(row.clicks()).toBe(1);
    });
  }
});

const player = (i: number): AvailablePlayer =>
  ({ id: `p${i}`, name: `Sam Number${i}`, position: "QB", overall: 70 - i, legal: true, ratings: {}, skills: {}, depthRank: 1, use: "starter" }) as unknown as AvailablePlayer;

/** The draft board drawn by the App's own boardElement; a draft is recorded, not sent. */
function board() {
  const a = harness();
  const rows = [player(0), player(1), player(2)];
  const drafted: number[] = [];
  const room = { sel: 0, sort: "overall", cache: null, view: { user: { targets: [] } }, teams: [], beat: null, scroll: 0 };
  (a.hh.app as unknown as { fr: { room: unknown } }).fr.room = room;
  Object.assign(a.hh.app, { game: null, stack: [{ id: "title" }, { id: "draft" }], roomAction: () => drafted.push(room.sel) });
  const render = (): void => a.root.menu.replaceChildren(a.hh.call<FakeEl>("boardElement", "All", [], rows));
  Object.assign(a.hh.app, { render });
  render();
  const tr = (i: number): FakeEl => a.root.menu.querySelectorAll("tr").filter((r) => r.getAttribute("id") !== null)[i] as FakeEl;
  /** A tap on row i as a browser delivers the second of a quick pair: its click, then the dblclick. */
  const secondTap = (i: number, pointerType: Press = "touch"): void => {
    a.tap(tr(i), undefined, pointerType);
    a.dblclick(tr(i));
  };
  return { ...a, room, drafted, tr, secondTap };
}

describe("criterion 6: the draft board", () => {
  for (const kind of TAPS) {
    it(`${kind}: a genuine double tap on the board still drafts, once`, () => {
      const a = board();
      a.tap(a.tr(1), undefined, kind);
      a.secondTap(1, kind);
      expect(a.drafted).toEqual([1]);
    });

    it(`${kind}: a quick tap after a tap on another screen only selects`, () => {
      const a = board();
      a.stack().push({ id: "draftMenu" });
      const resume = control(new FakeEl("div"));
      resume.el.addEventListener("click", () => a.stack().pop());
      a.tap(resume.el, undefined, kind);
      a.secondTap(2, kind);
      expect(a.room.sel).toBe(2);
      expect(a.drafted).toEqual([]);
    });

    it(`${kind}: a quick tap after a tap that acted on its release only selects, and a further double tap drafts`, () => {
      const a = board();
      a.stack().push({ id: "draftMenu" });
      let n = 0;
      const resume = control(new FakeEl("div"));
      a.hh.call("opensOnPress", resume.el, () => (n++, a.stack().pop()));
      a.tap(resume.el, () => a.tr(1), kind);
      expect(a.room.sel).toBe(0);
      a.secondTap(2, kind);
      expect(a.room.sel).toBe(2);
      expect(a.drafted).toEqual([]);
      a.secondTap(2, kind);
      expect(a.drafted).toEqual([2]);
      expect(n).toBe(1);
    });
  }

  it("mouse: a double click drafts, whatever came before", () => {
    const a = board();
    a.stack().push({ id: "draftMenu" });
    const resume = control(new FakeEl("div"));
    resume.el.addEventListener("click", () => a.stack().pop());
    a.tap(resume.el, undefined, "mouse");
    a.secondTap(1, "mouse");
    expect(a.drafted).toEqual([1]);
  });
});
