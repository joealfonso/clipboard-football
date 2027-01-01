// A tiny fake DOM for running the App's own render methods in node (the repo has no jsdom), after
// prime-time-chunk1.spec.test.ts: elements with attributes, classes, children, text, style and a
// box that a test can set. Only what the calling screen pass's methods touch.

import { App } from "../src/ui/app";
import { catalogLabels } from "../src/ui/text";
import { uiDataOf } from "../src/engine/session";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { DEFAULT_SETTINGS, type Settings } from "../src/ui/storage";
import { layoutFor } from "../src/ui/layout";
import { FocusTrail } from "../src/ui/overlay";
import type { Matchup } from "../src/engine/protocol";
import type { GameEvent, Team } from "../src/engine/types";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { prepared } from "./support";

export class FakeText {
  constructor(readonly data: string) {}
  get textContent(): string {
    return this.data;
  }
}
type FakeNode = FakeEl | FakeText;

export class FakeEl {
  readonly attrs = new Map<string, string>();
  children: FakeNode[] = [];
  parentElement: FakeEl | null = null;
  hidden = false;
  inert = false;
  focused = false;
  rect = { left: 0, top: 0, width: 0, height: 0, right: 0, bottom: 0 };
  /** A scroller's box: what a test sets, and what the App scrolls. */
  scrollTop = 0;
  clientTop = 0;
  clientHeight = 0;
  readonly style: Record<string, string> & { setProperty(k: string, v: string): void };
  constructor(readonly tagName: string) {
    const st: Record<string, string> = {};
    this.style = Object.assign(st, { setProperty: (k: string, v: string): void => void (st[k] = v) }) as FakeEl["style"];
  }
  setAttribute(k: string, v: string): void {
    this.attrs.set(k, v);
  }
  /** data-* attributes, camel-cased, read only (a copy). */
  get dataset(): Record<string, string> {
    const d: Record<string, string> = {};
    for (const [k, v] of this.attrs) if (k.startsWith("data-")) d[k.slice(5).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = v;
    return d;
  }
  /** For vitest's printing of a failed expectation that holds an element. */
  getAttributeNames(): string[] {
    return [...this.attrs.keys()];
  }
  removeAttribute(k: string): void {
    this.attrs.delete(k);
  }
  getAttribute(k: string): string | null {
    return this.attrs.get(k) ?? null;
  }
  get classes(): string[] {
    return (this.attrs.get("class") ?? "").split(/\s+/).filter((c) => c !== "");
  }
  set className(v: string) {
    this.attrs.set("class", v);
  }
  readonly classList = {
    add: (...cs: string[]): void => void this.attrs.set("class", [...new Set([...this.classes, ...cs])].join(" ")),
    remove: (...cs: string[]): void => void this.attrs.set("class", this.classes.filter((c) => !cs.includes(c)).join(" ")),
    contains: (c: string): boolean => this.classes.includes(c),
    toggle: (c: string, on?: boolean): boolean => {
      const want = on ?? !this.classes.includes(c);
      if (want) this.classList.add(c);
      else this.classList.remove(c);
      return want;
    },
  };
  append(...nodes: (FakeNode | string)[]): void {
    for (const n of nodes) {
      const node = typeof n === "string" ? new FakeText(n) : n;
      if (node instanceof FakeEl) node.parentElement = this;
      this.children.push(node);
    }
  }
  prepend(...nodes: FakeNode[]): void {
    for (const n of nodes) if (n instanceof FakeEl) n.parentElement = this;
    this.children.unshift(...nodes);
  }
  replaceChildren(...nodes: FakeNode[]): void {
    this.children = [];
    this.append(...nodes);
  }
  remove(): void {
    if (this.parentElement !== null) this.parentElement.children = this.parentElement.children.filter((c) => c !== this);
    this.parentElement = null;
  }
  replaceWith(...nodes: FakeNode[]): void {
    const parent = this.parentElement;
    if (parent === null) return;
    const at = parent.children.indexOf(this);
    for (const n of nodes) if (n instanceof FakeEl) n.parentElement = parent;
    parent.children.splice(at, 1, ...nodes);
    this.parentElement = null;
  }
    get isConnected(): boolean {
    return this.parentElement !== null;
  }
  contains(n: unknown): boolean {
    return n === this || this.all().includes(n as FakeEl);
  }
  /** Listeners by type, so a test can fire one (fire). */
  readonly listeners = new Map<string, ((e: unknown) => void)[]>();
  addEventListener(type: string, fn: (e: unknown) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  fire(type: string, e: unknown = {}): void {
    for (const fn of this.listeners.get(type) ?? []) fn(e);
  }
  /** As a browser's click(): a click with no presses counted. */
  click(): void {
    this.fire("click", { detail: 0 });
  }
  focus(): void {
    this.focused = true;
  }
  getContext(): null {
    return null;
  }
  get textContent(): string {
    return this.children.map((c) => c.textContent).join("");
  }
  set textContent(v: string) {
    this.children = [new FakeText(v)];
  }
  get elements(): FakeEl[] {
    return this.children.filter((c): c is FakeEl => c instanceof FakeEl);
  }
  getBoundingClientRect(): FakeEl["rect"] {
    return this.rect;
  }
  all(): FakeEl[] {
    return this.elements.flatMap((e) => [e, ...e.all()]);
  }
  /** Class compounds only (".a .b.c"), or a tag name, or a tag with one attribute (`button[data-i="3"]`). */
  querySelectorAll(sel: string): FakeEl[] {
    const parts = sel.trim().split(/\s+/);
    const attr = (e: FakeEl, p: string): boolean => {
      const m = /^([a-z]*)\[([a-z-]+)(?:="([^"]*)")?\]$/.exec(p);
      return m !== null && (m[1] === "" || e.tagName === m[1]) && (m[3] === undefined ? e.attrs.has(m[2] as string) : e.attrs.get(m[2] as string) === m[3]);
    };
    const matches = (e: FakeEl, p: string): boolean => (p.startsWith(".") ? p.split(".").filter((x) => x !== "").every((c) => e.classes.includes(c)) : p.includes("[") ? attr(e, p) : e.tagName === p);
    let set: FakeEl[] = [this];
    for (const p of parts) set = [...new Set(set.flatMap((e) => e.all().filter((d) => matches(d, p))))];
    return set;
  }
  /** The nearest of this element and its ancestors matching one compound (as querySelectorAll's parts). */
  closest(sel: string): FakeEl | null {
    const hit = (e: FakeEl): boolean => e.parentElement !== null && e.parentElement.querySelectorAll(sel).includes(e);
    if (hit(this)) return this;
    for (let e = this.parentElement; e !== null; e = e.parentElement) if (hit(e)) return e;
    return null;
  }
  querySelector(sel: string): FakeEl | null {
    return this.querySelectorAll(sel)[0] ?? null;
  }
  has(cls: string): boolean {
    return this.classes.includes(cls);
  }
}

/** Installs the fake document and window (call in beforeAll). */
export function installFakeDom(width = 1280, height = 720): void {
  const g = globalThis as unknown as Record<string, unknown>;
  g["document"] = { createElement: (t: string) => new FakeEl(t), createTextNode: (s: string) => new FakeText(s), activeElement: null };
  // getComputedStyle reads the inline style only: a test sets `position` where the CSS would.
  g["window"] = { setTimeout: () => 0, clearTimeout: () => undefined, innerWidth: width, innerHeight: height, devicePixelRatio: 1, getComputedStyle: (e: FakeEl) => ({ position: e.style["position"] ?? "" }) };
  g["HTMLElement"] = FakeEl;
  g["requestAnimationFrame"] = () => 0;
  g["cancelAnimationFrame"] = () => undefined;
}

/** The parts of a pointer or mouse event a test sets. */
export interface FakeEventInit {
  readonly pointerType?: string;
  readonly detail?: number;
  readonly button?: number;
  readonly clientX?: number;
  readonly clientY?: number;
}

/**
 * Window listeners for a test that drives the app's own wiring: `dispatch` runs the window's capture
 * listeners, then the target's and its ancestors', then the window's own, as a browser does.
 */
export class FakeWindow {
  private listeners: { readonly type: string; readonly fn: (e: unknown) => void; readonly capture: boolean; readonly signal: AbortSignal | undefined }[] = [];

  /** Puts these listeners on the installed fake window (after installFakeDom). */
  install(): this {
    Object.assign(window, { addEventListener: (type: string, fn: (e: unknown) => void, o?: { capture?: boolean; signal?: AbortSignal }) => void this.listeners.push({ type, fn, capture: o?.capture === true, signal: o?.signal }) });
    return this;
  }

  dispatch(target: FakeEl, type: string, init: FakeEventInit = {}): void {
    let stopped = false;
    let halted = false;
    const e = {
      type,
      target,
      button: 0,
      detail: 0,
      clientX: 0,
      clientY: 0,
      defaultPrevented: false,
      ...init,
      preventDefault: (): void => void (e.defaultPrevented = true),
      stopPropagation: (): void => void (stopped = true),
      stopImmediatePropagation: (): void => void (stopped = halted = true),
    };
    const path: FakeEl[] = [];
    for (let el: FakeEl | null = target; el !== null; el = el.parentElement) path.push(el);
    const own = (capture: boolean): ((e: unknown) => void)[] => this.listeners.filter((l) => l.type === type && l.capture === capture && l.signal?.aborted !== true).map((l) => l.fn);
    for (const fns of [own(true), ...path.map((el) => el.listeners.get(type) ?? []), own(false)]) {
      for (const fn of fns) {
        if (halted) return;
        fn(e);
      }
      if (stopped) return;
    }
  }
}

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
export const TEMPLATES = parseTemplates(read("data/ui/templates.json"));
export const MOTION = parseMotion(read("data/ui/motion.json"));

/** The App's labels as onWorker("ready") builds them. */
export function appLabels(): Record<string, string> {
  const ui = uiDataOf(prepared(), read("data/ui/templates.json"), read("data/ui/motion.json"));
  const labels: Record<string, string> = { ...ui.labels, ...catalogLabels(ui.catalog) };
  for (const s of ui.catalog.screens) if (s.id === "offense.pass") for (const c of s.choices) labels[c.id] = `${c.label} pass`;
  return labels;
}

export interface AppHarness {
  readonly app: Record<string, unknown> & App;
  readonly game: Record<string, unknown>;
  readonly panel: FakeEl;
  readonly markCard: FakeEl;
  call<T>(name: string, ...args: unknown[]): T;
}

/** An App made with Object.create (no constructor, no worker), with a game view over `events`. */
export function appHarness(o: { matchup: Matchup; human: Team; events?: GameEvent[]; settings?: Partial<Settings> }): AppHarness {
  const ui = uiDataOf(prepared(), read("data/ui/templates.json"), read("data/ui/motion.json"));
  const panel = new FakeEl("div");
  const markCard = new FakeEl("aside");
  const game: Record<string, unknown> = {
    matchup: o.matchup,
    human: o.human,
    state: null,
    request: null,
    menu: null,
    events: o.events ?? [],
    lastPlay: null,
    result: "",
    cardResult: "",
    before: [],
    autoChain: [],
    calls: "",
    eventLines: [],
    why: null,
    save: null,
    framePossession: null,
    shownPending: null,
    requestAt: 0,
    runoffShown: 0,
    lastSame: false,
    drive: null,
  };
  const app = Object.create(App.prototype) as Record<string, unknown> & App;
  Object.assign(app, {
    root: { panel, markCard, topBar: new FakeEl("header"), live: new FakeEl("div"), main: new FakeEl("main"), canvas: new FakeEl("canvas"), rail: new FakeEl("div"), menu: new FakeEl("div"), small: new FakeEl("div") },
    game,
    ui,
    templates: TEMPLATES,
    motion: MOTION,
    labels: appLabels(),
    stack: [{ id: "game" }],
    settings: { ...DEFAULT_SETTINGS, reducedMotion: "on", ...o.settings },
    reducedQuery: { matches: true },
    layoutNow: layoutFor(1280, 720, TEMPLATES.field),
    animating: false,
    autoAdvancing: false,
    autoPlay: false,
    markCard: null,
    cardTrail: new FocusTrail(),
    previewArmed: false,
    highlight: 0,
    warned: new Set<string>(),
    box: null,
    logCache: null,
    status: "",
    fatal: null,
    loading: null,
    boardShown: null,
    boardView: null,
    cardsRow: null,
    focusLog: false,
  });
  return { app, game, panel, markCard, call: <T>(name: string, ...args: unknown[]): T => (app[name] as (...a: unknown[]) => T).apply(app, args) };
}
