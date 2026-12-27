// Requirement: one tap or click does exactly one thing, and no ordinary single tap or click is lost.
// Run through the App's own window and menu listeners (the real constructor wires them), with a
// browser's event order: window capture, the element's listeners, window bubble. A phone sends the
// click after the release, to whatever is under the finger on the screen the release drew.

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { App } from "../src/ui/app";
import { FakeEl, appLabels, installFakeDom, MOTION, TEMPLATES } from "./fake-dom";

type Listener = { fn: (e: unknown) => void; capture: boolean };
const listeners = new Map<string, Listener[]>();
let under: FakeEl | null = null;

const g = globalThis as unknown as Record<string, unknown>;
const saved: Record<string, unknown> = {};

beforeAll(() => {
  for (const k of ["document", "window", "HTMLElement", "requestAnimationFrame", "cancelAnimationFrame", "Worker", "localStorage", "Node"]) saved[k] = g[k];
  installFakeDom();
  const win = g["window"] as Record<string, unknown>;
  win["addEventListener"] = (type: string, fn: (e: unknown) => void, o?: { capture?: boolean }): void => {
    listeners.set(type, [...(listeners.get(type) ?? []), { fn, capture: o?.capture === true }]);
  };
  win["removeEventListener"] = () => undefined;
  win["history"] = { state: null, pushState: () => undefined, replaceState: () => undefined, back: () => undefined, go: () => undefined };
  win["matchMedia"] = () => ({ matches: true, addEventListener: () => undefined });
  win["visualViewport"] = null;
  const doc = g["document"] as Record<string, unknown>;
  doc["addEventListener"] = () => undefined;
  doc["documentElement"] = Object.assign(new FakeEl("html"), { clientWidth: 390, clientHeight: 844 });
  doc["body"] = new FakeEl("body");
  doc["hidden"] = false;
  doc["elementFromPoint"] = () => under;
  doc["fonts"] = { load: () => Promise.resolve([]), ready: Promise.resolve() };
  g["localStorage"] = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };
  g["Node"] = FakeEl;
  g["Worker"] = class {
    onmessage = null;
    onerror = null;
    onmessageerror = null;
    postMessage(): void {}
  };
});

afterAll(() => {
  for (const [k, v] of Object.entries(saved)) g[k] = v;
});

function ev(o: Record<string, unknown>): Record<string, unknown> & { stopped: boolean; defaultPrevented: boolean } {
  const e = {
    button: 0,
    pointerType: "touch",
    clientX: 10,
    clientY: 10,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    stopped: false,
    defaultPrevented: false,
    preventDefault: () => (e.defaultPrevented = true),
    stopPropagation: () => (e.stopped = true),
    stopImmediatePropagation: () => (e.stopped = true),
    ...o,
  };
  return e;
}

/** A browser's dispatch at `target`, whose ancestors (the menu) hear it after it. */
function dispatch(type: string, target: FakeEl, detail: number): void {
  const e = ev({ target, detail });
  const at = (capture: boolean): void => {
    for (const l of listeners.get(type) ?? []) if (l.capture === capture && !e.stopped) l.fn(e);
  };
  at(true);
  for (let el: FakeEl | null = target; el !== null && !e.stopped; el = el.parentElement) el.fire(type, e);
  if (!e.stopped) at(false);
}

interface Built {
  readonly app: Record<string, unknown>;
  readonly menu: FakeEl;
  readonly picks: string[];
  call<T>(name: string, ...args: unknown[]): T;
}

/** A constructed App on the New franchise setup screen; `pick` records and draws the next screen. */
function build(): Built {
  listeners.clear();
  under = null;
  const el = (t = "div"): FakeEl => new FakeEl(t);
  const root = { topBar: el("header"), panel: el(), canvas: el("canvas"), live: el(), small: el(), markCard: el("aside"), main: el("main"), menu: el(), rail: el() };
  Object.assign(root.canvas, { getContext: () => null, width: 0, height: 0 });
  // The real constructor runs, to wire the listeners; only its drawing methods are held off.
  const render = (App.prototype as unknown as Record<string, unknown>)["render"];
  const resize = (App.prototype as unknown as Record<string, unknown>)["onResize"];
  const text = (App.prototype as unknown as Record<string, unknown>)["applyTextSize"];
  const proto = App.prototype as unknown as Record<string, unknown>;
  const rendered: Record<string, unknown>[] = [];
  proto["render"] = function (this: Record<string, unknown>) {
    rendered.push(this);
  };
  proto["onResize"] = function () {};
  proto["applyTextSize"] = function () {};
  try {
    new App(root as never);
  } finally {
    proto["render"] = render;
    proto["onResize"] = resize;
    proto["applyTextSize"] = text;
  }
  const a = rendered[0];
  if (a === undefined) throw new Error("the App never rendered");
  const picks: string[] = [];
  Object.assign(a, { render: () => undefined, labels: appLabels(), templates: TEMPLATES, motion: MOTION, loading: null, stack: [{ id: "title" }] });
  return { app: a, menu: root.menu, picks, call: <T>(name: string, ...args: unknown[]): T => (a[name] as (...x: unknown[]) => T).apply(a, args) };
}

const team = (id: string, nickname: string): Record<string, unknown> => ({ id, place: "Testville", nickname, conference: "c1", division: "North" });

/** The setup screen's "Your team" row in the menu, and a pick that opens Pick your team, as the App's does. */
function setup(): { h: Built; yourTeam: FakeEl; list: () => { top: { sel: number }; rows: FakeEl[] } } {
  const h = build();
  const teams = [team("T00", "Alphas"), team("T01", "Bravos"), team("T02", "Charlies")];
  const f = { teams, team: teams[0], building: false };
  const stack = [{ id: "title" }, { id: "franchiseNew", f }] as Record<string, unknown>[];
  let body: FakeEl[] = [];
  Object.assign(h.app, {
    stack,
    pick: (key: string) => {
      h.picks.push(key);
      if (key !== "1") return;
      const top = { id: "franchiseTeam", f, sel: 0 };
      stack.push(top);
      body = h.call<FakeEl[]>("pickTeamBody", top);
      // The list is drawn in the menu, so its presses and lifts reach the menu's listeners too.
      h.menu.replaceChildren(...body);
    },
  });
  const yourTeam = new FakeEl("button");
  yourTeam.setAttribute("data-key", "1");
  h.menu.replaceChildren(yourTeam);
  return {
    h,
    yourTeam,
    list: () => ({ top: stack.at(-1) as unknown as { sel: number }, rows: body.flatMap((e) => e.querySelectorAll("tr")).filter((r) => !r.has("group")) }),
  };
}

function press(target: FakeEl): void {
  under = target;
  dispatch("pointerdown", target, 0);
  dispatch("pointerup", target, 0);
}

describe("one tap does one thing, through the App's listeners", () => {
  let s: ReturnType<typeof setup>;
  beforeAll(() => {
    s = setup();
  });

  it("the tap on Your team opens the list, and its late click on a team picks nothing", () => {
    s = setup();
    press(s.yourTeam);
    expect(s.h.picks).toEqual(["1"]);
    const { top, rows } = s.list();
    dispatch("click", rows[2] as FakeEl, 1);
    expect(top.sel).toBe(0);
    expect(s.h.picks).toEqual(["1"]);
  });

  it("the next tap on a team counts: one choice of that team", () => {
    s = setup();
    press(s.yourTeam);
    const { top, rows } = s.list();
    dispatch("click", rows[2] as FakeEl, 1);
    press(rows[1] as FakeEl);
    dispatch("click", rows[1] as FakeEl, 1);
    expect(top.sel).toBe(1);
    expect(s.h.picks).toEqual(["1", "Enter"]);
  });

  it("quick taps on the same line each count", () => {
    s = setup();
    press(s.yourTeam);
    const { rows } = s.list();
    dispatch("click", rows[2] as FakeEl, 1);
    for (let i = 1; i <= 3; i++) {
      press(rows[1] as FakeEl);
      dispatch("click", rows[1] as FakeEl, i);
    }
    expect(s.h.picks).toEqual(["1", "Enter", "Enter", "Enter"]);
  });

  it("a click no pointer made (assistive tech) is never eaten, even right after a tap's release", () => {
    s = setup();
    press(s.yourTeam);
    const { top, rows } = s.list();
    dispatch("click", rows[2] as FakeEl, 0);
    expect(top.sel).toBe(2);
  });
});
