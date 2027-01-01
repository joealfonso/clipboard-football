// Shared by the close-back*.spec.test.ts files (docs/specs/m2-close-and-back.md): one browser tab, small
// enough to run in node. The real App is built by its own constructor on a stand-in page and driven only
// by what a player has: taps, keys and the browser's Back, Forward and reload. The sim worker runs in
// process on the repo's data. Nothing here knows how Close or Back is built: Close is found by its role
// and its word, history is read from what the App did to it.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FranchiseState } from "@clipboard-football/shared";
import { expect, vi } from "vitest";
import { FranchiseSession } from "../src/engine/franchise";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import { DEFAULT_LEAGUE_SEED, Session, uiDataOf } from "../src/engine/session";
import { App } from "../src/ui/app";
import { find, playsOf, type Found } from "./auto-defense-support";
import { drafted, ME, prepare, worker, type Prep } from "./m5-roster-spec-support";
import { prepared } from "./support";

// ---------------------------------------------------------------- a page

class Txt {
  parentNode: El | null = null;
  constructor(public data: string) {}
  get textContent(): string {
    return this.data;
  }
  remove(): void {
    this.parentNode?.drop(this);
  }
}
type Nod = El | Txt;
type Handler = (e: Ev) => void;
interface Listener {
  readonly fn: Handler;
  readonly capture: boolean;
  readonly once: boolean;
}

/**
 * The test clock, over the real one, which the plays run on: it can be moved on by hand, or stopped so
 * that two presses come with no time between them however slow the machine is.
 */
const real = performance.now.bind(performance);
const clock = { ahead: 0, stopped: null as number | null };
performance.now = () => clock.stopped ?? real() + clock.ahead;
/** What a person leaves between two separate actions: more than touch.rowGuardMs in data/ui/motion.json and Home's 500 ms double-tap window. */
const PAUSE_MS = 600;
type Point = { readonly clientX: number; readonly clientY: number };
/** The top right of a phone's window, where Close and the call screen's Menu are. */
const CORNER = { left: 300, top: 8, right: 376, bottom: 52, width: 76, height: 44, x: 300, y: 8 };

/** An event with the parts the App may read. */
export class Ev {
  defaultPrevented = false;
  stopped = false;
  now = false;
  target: unknown = null;
  currentTarget: unknown = null;
  relatedTarget: unknown = null;
  readonly timeStamp = performance.now();
  readonly isTrusted = true;
  path: Target[] = [];
  [k: string]: unknown;
  constructor(readonly type: string, init: Record<string, unknown> = {}) {
    Object.assign(this, { button: 0, buttons: 0, detail: 0, clientX: 10, clientY: 10, pointerId: 1, pointerType: "touch", isPrimary: true, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false }, init);
  }
  preventDefault(): void {
    this.defaultPrevented = true;
  }
  stopPropagation(): void {
    this.stopped = true;
  }
  stopImmediatePropagation(): void {
    this.stopped = this.now = true;
  }
  composedPath(): unknown[] {
    return this.path;
  }
}

class Target {
  private readonly ears = new Map<string, Listener[]>();
  addEventListener(type: string, fn: Handler | { handleEvent: Handler } | null, o: boolean | { capture?: boolean; once?: boolean; signal?: AbortSignal } = false): void {
    if (fn === null) return;
    const opts = typeof o === "boolean" ? { capture: o } : o;
    if (opts.signal?.aborted === true) return;
    const l: Listener = { fn: typeof fn === "function" ? fn : (e) => fn.handleEvent(e), capture: opts.capture === true, once: opts.once === true };
    (l as { was?: unknown }).was = fn;
    this.ears.set(type, [...(this.ears.get(type) ?? []), l]);
    opts.signal?.addEventListener("abort", () => this.drops(type, l));
  }
  removeEventListener(type: string, fn: unknown): void {
    this.ears.set(type, (this.ears.get(type) ?? []).filter((l) => (l as { was?: unknown }).was !== fn));
  }
  private drops(type: string, l: Listener): void {
    this.ears.set(type, (this.ears.get(type) ?? []).filter((x) => x !== l));
  }
  hear(e: Ev, phase: "capture" | "bubble" | "target"): void {
    e.currentTarget = this;
    for (const l of this.ears.get(e.type) ?? []) {
      if (e.now) return;
      if (phase !== "target" && l.capture !== (phase === "capture")) continue;
      if (l.once) this.drops(e.type, l);
      l.fn(e);
    }
    const on = (this as unknown as Record<string, unknown>)[`on${e.type}`];
    if (phase !== "capture" && typeof on === "function") (on as Handler)(e);
  }
}

const camel = (k: string): string => k.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
const kebab = (k: string): string => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

// Selectors: compounds of tag, #id, .class, [attr], [attr="v"], :not(), :scope, joined by spaces or ">".
interface Step {
  readonly child: boolean;
  readonly test: (e: El, scope: El) => boolean;
}
const compiled = new Map<string, Step[][]>();
function compound(s: string): (e: El, scope: El) => boolean {
  const tests: ((e: El, scope: El) => boolean)[] = [];
  let rest = s;
  while (rest !== "") {
    let m: RegExpExecArray | null;
    if ((m = /^:not\(((?:[^()]|\([^()]*\))*)\)/.exec(rest)) !== null) {
      const inner = (m[1] as string).split(",").map((x) => compound(x.trim()));
      tests.push((e, sc) => !inner.some((f) => f(e, sc)));
    } else if ((m = /^:scope/.exec(rest)) !== null) tests.push((e, sc) => e === sc);
    else if ((m = /^:first-child/.exec(rest)) !== null) tests.push((e) => e.parentElement?.children[0] === e);
    else if ((m = /^:last-child/.exec(rest)) !== null) tests.push((e) => e.parentElement?.children.at(-1) === e);
    else if ((m = /^::?[a-z-]+(\([^)]*\))?/.exec(rest)) !== null) tests.push(() => false);
    else if ((m = /^\[([\w-]+)(?:([~^$*]?)=["']?([^"'\]]*)["']?)?\]/.exec(rest)) !== null) {
      const [, k, op, v] = m as unknown as [string, string, string | undefined, string | undefined];
      tests.push((e) => {
        const a = e.getAttribute(k);
        if (a === null || v === undefined) return a !== null;
        return op === "^" ? a.startsWith(v) : op === "$" ? a.endsWith(v) : op === "*" ? a.includes(v) : op === "~" ? a.split(/\s+/).includes(v) : a === v;
      });
    } else if ((m = /^\.([\w-]+)/.exec(rest)) !== null) {
      const c = ` ${m[1] as string} `;
      tests.push((e) => e.cls.includes(c));
    } else if ((m = /^#([\w-]+)/.exec(rest)) !== null) {
      const id = m[1] as string;
      tests.push((e) => e.id === id);
    } else if ((m = /^\*/.exec(rest)) !== null) tests.push(() => true);
    else if ((m = /^[\w-]+/.exec(rest)) !== null) {
      const t = (m[0] as string).toLowerCase();
      tests.push((e) => e.localName === t);
    } else throw new Error(`the stand-in page can't read the selector "${s}"`);
    rest = rest.slice(m[0].length);
  }
  return (e, sc) => tests.every((t) => t(e, sc));
}
function compile(sel: string): Step[][] {
  const hit = compiled.get(sel);
  if (hit !== undefined) return hit;
  const made = sel.split(/,(?![^()]*\))/).map((one) => {
    const steps: Step[] = [];
    let child = false;
    for (const part of one.trim().replace(/\s*>\s*/g, " > ").split(/\s+(?![^[]*\])/)) {
      if (part === ">") child = true;
      else {
        steps.push({ child, test: compound(part) });
        child = false;
      }
    }
    return steps;
  });
  compiled.set(sel, made);
  return made;
}
function fits(e: El, steps: readonly Step[], scope: El): boolean {
  const last = steps.at(-1) as Step;
  if (!last.test(e, scope)) return false;
  if (steps.length === 1) return !last.child || e.parentElement === scope;
  const up = steps.slice(0, -1);
  if (last.child) return e.parentElement !== null && fits(e.parentElement, up, scope);
  for (let p = e.parentElement; p !== null; p = p.parentElement) if (fits(p, up, scope)) return true;
  return false;
}

export class El extends Target {
  readonly attrs = new Map<string, string>();
  /** The classes, a space either side of each: the draft board has 1,700 rows to look through. */
  cls = "";
  childNodes: Nod[] = [];
  parentNode: El | null = null;
  scrollTop = 0;
  scrollLeft = 0;
  readonly clientTop = 0;
  readonly clientLeft = 0;
  readonly nodeType = 1;
  value = "";
  files: unknown[] = [];
  width = 300;
  height = 150;
  readonly style: Record<string, string>;
  readonly dataset: Record<string, string>;
  constructor(readonly localName: string, readonly page: Page) {
    super();
    const st = new Map<string, string>();
    this.style = new Proxy({} as Record<string, string>, {
      get: (_t, p) => {
        if (p === "setProperty") return (k: string, v: string) => void st.set(k, String(v));
        if (p === "removeProperty") return (k: string) => void st.delete(k);
        if (p === "getPropertyValue") return (k: string) => st.get(k) ?? "";
        return typeof p === "string" ? (st.get(kebab(p)) ?? "") : undefined;
      },
      set: (_t, p, v) => {
        st.set(kebab(String(p)), String(v));
        return true;
      },
    });
    this.dataset = new Proxy({} as Record<string, string>, {
      get: (_t, p) => (typeof p === "string" ? this.attrs.get(`data-${kebab(p)}`) : undefined),
      set: (_t, p, v) => {
        this.attrs.set(`data-${kebab(String(p))}`, String(v));
        return true;
      },
      deleteProperty: (_t, p) => (this.attrs.delete(`data-${kebab(String(p))}`), true),
      has: (_t, p) => this.attrs.has(`data-${kebab(String(p))}`),
      ownKeys: () => [...this.attrs.keys()].filter((k) => k.startsWith("data-")).map((k) => camel(k.slice(5))),
      getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
    });
  }
  get tagName(): string {
    return this.localName.toUpperCase();
  }
  get nodeName(): string {
    return this.tagName;
  }
  get parentElement(): El | null {
    return this.parentNode;
  }
  get children(): El[] {
    return this.childNodes.filter((c): c is El => c instanceof El);
  }
  get childElementCount(): number {
    return this.children.length;
  }
  get firstElementChild(): El | null {
    return this.children[0] ?? null;
  }
  get lastElementChild(): El | null {
    return this.children.at(-1) ?? null;
  }
  get firstChild(): Nod | null {
    return this.childNodes[0] ?? null;
  }
  private beside(d: number): El | null {
    const all = this.parentNode?.children ?? [];
    return all[all.indexOf(this) + d] ?? null;
  }
  get nextElementSibling(): El | null {
    return this.beside(1);
  }
  get previousElementSibling(): El | null {
    return this.parentNode?.children[0] === this ? null : this.beside(-1);
  }
  get ownerDocument(): Page {
    return this.page;
  }
  get isConnected(): boolean {
    const root = this.page.documentElement;
    return this === root || root.contains(this);
  }
  // Attributes and the properties that mirror them.
  setAttribute(k: string, v: string): void {
    this.attrs.set(k, String(v));
    if (k === "class") this.cls = ` ${v} `.replace(/\s+/g, " ");
  }
  getAttribute(k: string): string | null {
    return this.attrs.get(k) ?? null;
  }
  hasAttribute(k: string): boolean {
    return this.attrs.has(k);
  }
  removeAttribute(k: string): void {
    this.attrs.delete(k);
    if (k === "class") this.cls = "";
  }
  toggleAttribute(k: string, on = !this.attrs.has(k)): boolean {
    if (on) this.attrs.set(k, "");
    else this.attrs.delete(k);
    return on;
  }
  getAttributeNames(): string[] {
    return [...this.attrs.keys()];
  }
  get id(): string {
    return this.attrs.get("id") ?? "";
  }
  set id(v: string) {
    this.attrs.set("id", v);
  }
  get className(): string {
    return this.attrs.get("class") ?? "";
  }
  set className(v: string) {
    this.setAttribute("class", v);
  }
  get hidden(): boolean {
    return this.attrs.has("hidden");
  }
  set hidden(v: boolean) {
    this.toggleAttribute("hidden", v);
  }
  get inert(): boolean {
    return this.attrs.has("inert");
  }
  set inert(v: boolean) {
    this.toggleAttribute("inert", v);
  }
  get disabled(): boolean {
    return this.attrs.has("disabled");
  }
  set disabled(v: boolean) {
    this.toggleAttribute("disabled", v);
  }
  get tabIndex(): number {
    return Number(this.attrs.get("tabindex") ?? (this.localName === "button" ? 0 : -1));
  }
  set tabIndex(v: number) {
    this.attrs.set("tabindex", String(v));
  }
  get title(): string {
    return this.attrs.get("title") ?? "";
  }
  set title(v: string) {
    this.attrs.set("title", v);
  }
  get ariaLabel(): string | null {
    return this.getAttribute("aria-label");
  }
  set ariaLabel(v: string | null) {
    if (v === null) this.attrs.delete("aria-label");
    else this.attrs.set("aria-label", v);
  }
  readonly classList = {
    list: (): string[] => this.className.split(/\s+/).filter((c) => c !== ""),
    add: (...cs: string[]): void => void (this.className = [...new Set([...this.classList.list(), ...cs])].join(" ")),
    remove: (...cs: string[]): void => void (this.className = this.classList.list().filter((c) => !cs.includes(c)).join(" ")),
    contains: (c: string): boolean => this.cls.includes(` ${c} `),
    toggle: (c: string, on = !this.classList.contains(c)): boolean => {
      if (on) this.classList.add(c);
      else this.classList.remove(c);
      return on;
    },
  };
  // The tree.
  drop(n: Nod): void {
    const i = this.childNodes.indexOf(n);
    if (i < 0) return;
    this.childNodes.splice(i, 1);
    this.page.changes++;
    n.parentNode = null;
    // An element that leaves the page loses the focus, as in a browser.
    if (n instanceof El && this.page.focused !== null && n.contains(this.page.focused)) this.page.focused = null;
  }
  private put(at: number, nodes: readonly (Nod | string)[]): void {
    let i = at;
    this.page.changes++;
    for (const n of nodes) {
      const node = typeof n === "string" ? new Txt(n) : n;
      if (node.parentNode !== null) {
        if (node.parentNode === this && this.childNodes.indexOf(node) < i) i--;
        node.parentNode.drop(node);
      }
      node.parentNode = this;
      this.childNodes.splice(i++, 0, node);
    }
  }
  append(...nodes: (Nod | string)[]): void {
    this.put(this.childNodes.length, nodes);
  }
  appendChild(n: Nod): Nod {
    this.append(n);
    return n;
  }
  prepend(...nodes: (Nod | string)[]): void {
    this.put(0, nodes);
  }
  insertBefore(n: Nod, before: Nod | null): Nod {
    this.put(before === null ? this.childNodes.length : this.childNodes.indexOf(before), [n]);
    return n;
  }
  before(...nodes: (Nod | string)[]): void {
    this.parentNode?.put(this.parentNode.childNodes.indexOf(this), nodes);
  }
  after(...nodes: (Nod | string)[]): void {
    this.parentNode?.put(this.parentNode.childNodes.indexOf(this) + 1, nodes);
  }
  replaceChildren(...nodes: (Nod | string)[]): void {
    for (const c of [...this.childNodes]) if (!nodes.includes(c)) this.drop(c);
    this.append(...nodes);
  }
  replaceWith(...nodes: (Nod | string)[]): void {
    this.before(...nodes.filter((n) => n !== this));
    if (!nodes.includes(this)) this.remove();
  }
  remove(): void {
    this.parentNode?.drop(this);
  }
  removeChild(n: Nod): Nod {
    this.drop(n);
    return n;
  }
  contains(n: unknown): boolean {
    for (let e = n instanceof Txt ? n.parentNode : (n as El | null); e instanceof El; e = e.parentNode) if (e === this) return true;
    return false;
  }
  get textContent(): string {
    return this.childNodes.map((c) => c.textContent).join("");
  }
  set textContent(v: string) {
    this.replaceChildren(...(v === "" ? [] : [new Txt(v)]));
  }
  get innerText(): string {
    return this.textContent;
  }
  private kept: { readonly at: number; readonly list: El[] } | null = null;
  /** Every element under this one, in page order; kept until the tree changes. */
  all(): El[] {
    if (this.kept?.at === this.page.changes) return this.kept.list;
    const out: El[] = [];
    const walk = (e: El): void => {
      for (const c of e.childNodes)
        if (c instanceof El) {
          out.push(c);
          walk(c);
        }
    };
    walk(this);
    this.kept = { at: this.page.changes, list: out };
    return out;
  }
  querySelectorAll(sel: string): El[] {
    const steps = compile(sel);
    return this.all().filter((e) => steps.some((s) => fits(e, s, this)));
  }
  querySelector(sel: string): El | null {
    const steps = compile(sel);
    return this.all().find((e) => steps.some((s) => fits(e, s, this))) ?? null;
  }
  matches(sel: string): boolean {
    return compile(sel).some((s) => fits(this, s, this));
  }
  closest(sel: string): El | null {
    return this.matches(sel) ? this : (this.parentNode?.closest(sel) ?? null);
  }
  // Boxes: nothing is laid out here, so every box is the same and nothing overflows.
  get offsetWidth(): number {
    return 100;
  }
  get offsetHeight(): number {
    return 48;
  }
  get clientWidth(): number {
    return 100;
  }
  get clientHeight(): number {
    return 48;
  }
  get scrollWidth(): number {
    return 100;
  }
  get scrollHeight(): number {
    return 48;
  }
  get offsetTop(): number {
    return 0;
  }
  get offsetLeft(): number {
    return 0;
  }
  getBoundingClientRect(): Record<string, number> {
    if (this.localName === "button" && /^(Close|Menu)$/.test(words(this))) return CORNER;
    return { left: 0, top: 0, right: 100, bottom: 48, width: 100, height: 48, x: 0, y: 0 };
  }
  getClientRects(): unknown[] {
    return [this.getBoundingClientRect()];
  }
  scrollIntoView(): void {
    return;
  }
  scrollTo(): void {
    return;
  }
  scrollBy(): void {
    return;
  }
  setPointerCapture(): void {
    return;
  }
  releasePointerCapture(): void {
    return;
  }
  hasPointerCapture(): boolean {
    return false;
  }
  getAnimations(): unknown[] {
    return [];
  }
  getContext(): unknown {
    return CTX;
  }
  focus(): void {
    if (this.isConnected) this.page.focused = this;
  }
  blur(): void {
    if (this.page.focused === this) this.page.focused = null;
  }
  /** A script's click: no presses counted. The file input opens the picker instead. */
  click(): void {
    if (this.localName === "input") {
      this.page.picker = this;
      return;
    }
    this.page.send(this, new Ev("click", { detail: 0 }));
  }
}

/** A 2D context that draws nothing. */
const CTX: unknown = new Proxy({} as Record<string | symbol, unknown>, {
  get: (t, p) => {
    if (p in t) return t[p];
    if (p === "measureText") return (s: string) => ({ width: s.length * 7, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2, fontBoundingBoxAscent: 9, fontBoundingBoxDescent: 3 });
    if (p === "getImageData" || p === "createImageData") return (...a: number[]) => { const [w, h] = a.slice(-2) as [number, number]; return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; };
    if (typeof p === "string" && p.startsWith("create")) return () => ({ addColorStop: () => undefined, setTransform: () => undefined, data: new Uint8ClampedArray(4) });
    if (p === "canvas") return { width: 300, height: 150 };
    return () => undefined;
  },
  set: (t, p, v) => {
    t[p] = v;
    return true;
  },
});

/** One document. A reload makes another. */
class Page extends Target {
  readonly documentElement: El;
  readonly body: El;
  focused: El | null = null;
  /** Counts the tree's changes. */
  changes = 0;
  picker: El | null = null;
  readonly hidden = false;
  readonly visibilityState = "visible";
  readonly fonts = { status: "loaded", ready: Promise.resolve(), load: () => Promise.resolve([]), check: () => true, addEventListener: () => undefined };
  readonly win = new Target();
  constructor() {
    super();
    this.documentElement = new El("html", this);
    this.body = new El("body", this);
    this.documentElement.append(this.body);
  }
  get activeElement(): El {
    return this.focused ?? this.body;
  }
  get defaultView(): unknown {
    return globalThis.window;
  }
  createElement(t: string): El {
    return new El(t.toLowerCase(), this);
  }
  createElementNS(_n: string, t: string): El {
    return new El(t, this);
  }
  createTextNode(s: string): Txt {
    return new Txt(s);
  }
  createDocumentFragment(): El {
    throw new Error("the stand-in page has no fragments");
  }
  getElementById(id: string): El | null {
    return this.documentElement.all().find((e) => e.id === id) ?? null;
  }
  querySelector(sel: string): El | null {
    return this.documentElement.querySelector(sel);
  }
  querySelectorAll(sel: string): El[] {
    return this.documentElement.querySelectorAll(sel);
  }
  /** What the finger is on; the tap below sets it. */
  under: El | null = null;
  elementFromPoint(): El | null {
    return this.under;
  }
  /** Capture down, bubble up, as a browser. */
  send(at: El, e: Ev): Ev {
    const up: El[] = [];
    for (let x: El | null = at; x !== null; x = x.parentNode) up.push(x);
    const live = up.at(-1) === this.documentElement;
    const path: Target[] = live ? [...up, this, this.win] : up;
    e.target = at;
    e.path = path;
    for (const t of [...path.slice(1)].reverse()) if (!e.stopped) t.hear(e, "capture");
    if (!e.stopped) at.hear(e, "target");
    for (const t of path.slice(1)) if (!e.stopped) t.hear(e, "bubble");
    return e;
  }
}

// ---------------------------------------------------------------- session history

export interface Entry {
  readonly site: "another site" | "the app";
  state: unknown;
  /** Added by the page with no touch, click or key since the last Back (CB12). */
  skipped: boolean;
}

/** The tab's session history. Traversals land later, as a browser's do: `land()` lands the next one. */
export class Tab {
  entries: Entry[] = [
    { site: "another site", state: null, skipped: false },
    { site: "the app", state: null, skipped: false },
  ];
  index = 1;
  left = false;
  /** Chrome's Back button: it skips entries added without input. False: Back is always one entry. */
  skips = false;
  /** Since the last Back, has the player touched, clicked or pressed a key other than Esc? */
  input = false;
  /** Steps the app asked for that haven't landed. */
  readonly steps: number[] = [];
  /** Every step the app has asked for. */
  asked = 0;
  /** The app started a step while another was under way. */
  overlaps = 0;
  /** Pushes made with no input since the last Back. */
  unasked = 0;
  pushes = 0;
  /** The app changed the address. */
  addresses: string[] = [];
  onPop: (state: unknown) => void = () => undefined;

  /** The entries the app holds over the page he arrived on. */
  get held(): number {
    return this.index - 1;
  }
  private lands(to: number): void {
    if (to < 0) return;
    if ((this.entries[to] as Entry).site === "another site") {
      this.left = true;
      return;
    }
    this.index = to;
    this.onPop(structuredClone((this.entries[to] as Entry).state));
  }
  /** Lands the oldest step the app asked for. */
  land(): boolean {
    const d = this.steps.shift();
    if (d === undefined) return false;
    const to = this.index + d;
    if (to >= 0 && to < this.entries.length) this.lands(to);
    return true;
  }
  /** The browser's Back button, or the phone's gesture. */
  back(): void {
    if (this.left) return;
    this.input = false;
    let i = this.index;
    const over = (): void => {
      while (this.skips && i > 0 && (this.entries[i] as Entry).skipped) i--;
    };
    over();
    i--;
    over();
    this.lands(Math.max(0, i));
  }
  get canForward(): boolean {
    return this.index < this.entries.length - 1;
  }
  forward(): void {
    if (this.canForward) this.lands(this.index + 1);
  }
  /** window.history as a page sees it. */
  readonly api = ((tab: Tab) => ({
    get length() {
      return tab.entries.length;
    },
    get state() {
      return structuredClone((tab.entries[tab.index] as Entry).state);
    },
    scrollRestoration: "auto",
    pushState(state: unknown, _t: string, url?: string) {
      if (url !== undefined && url !== null) tab.addresses.push(url);
      tab.pushes++;
      if (!tab.input) tab.unasked++;
      tab.entries.splice(tab.index + 1);
      tab.entries.push({ site: "the app", state: structuredClone(state), skipped: !tab.input });
      tab.index++;
    },
    replaceState(state: unknown, _t: string, url?: string) {
      if (url !== undefined && url !== null) tab.addresses.push(url);
      (tab.entries[tab.index] as Entry).state = structuredClone(state);
    },
    go(d = 0) {
      if (d === 0) throw new Error("the app reloaded the page");
      tab.asked++;
      if (tab.steps.length > 0) tab.overlaps++;
      tab.steps.push(d);
    },
    back() {
      this.go(-1);
    },
    forward() {
      this.go(1);
    },
  }))(this);
}

// ---------------------------------------------------------------- storage

const store = { saves: new Map<string, unknown>(), local: new Map<string, string>() };
function transaction(): Record<string, unknown> {
  const t: Record<string, unknown> = { error: null, oncomplete: null, onabort: null };
  const jobs: (() => void)[] = [];
  const add = (f: () => unknown): Record<string, unknown> => {
    const r: Record<string, unknown> = { result: undefined, error: null, onsuccess: null, onerror: null };
    jobs.push(() => {
      r["result"] = f();
      (r["onsuccess"] as (() => void) | null)?.();
    });
    return r;
  };
  t["objectStore"] = () => ({
    get: (k: string) => add(() => structuredClone(store.saves.get(k))),
    put: (v: unknown, k: string) => add(() => void store.saves.set(k, structuredClone(v))),
    delete: (k: string) => add(() => void store.saves.delete(k)),
    count: () => add(() => store.saves.size),
  });
  queueMicrotask(() => {
    for (let j = jobs.shift(); j !== undefined; j = jobs.shift()) j();
    (t["oncomplete"] as (() => void) | null)?.();
  });
  return t;
}
const indexedDb = {
  open: () => {
    const r: Record<string, unknown> = { result: { transaction, close: () => undefined }, error: null, onsuccess: null };
    queueMicrotask(() => (r["onsuccess"] as (() => void) | null)?.());
    return r;
  },
};

// ---------------------------------------------------------------- the worker

const REPO = join(import.meta.dirname, "../../..");
const json = (p: string): unknown => JSON.parse(readFileSync(join(REPO, p), "utf8"));
let prep: Prep | null = null;
const franchisePrep = (): Prep => (prep ??= prepare());

/** The worker a page starts: the app's own sessions, one message at a time. */
class SimWorker {
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: unknown = null;
  onmessageerror: unknown = null;
  private readonly quick = new Session(prepared(), (m) => this.post(m));
  private readonly season = new FranchiseSession(franchisePrep(), (m) => {
    if (m.t === "franchise" && m.res.op === "userGame") this.playing = "franchise";
    this.post(m);
  });
  private playing = "quick";
  private readonly held: ToWorker[] = [];
  /** Requests the worker keeps for now (an answer that is out). */
  hold: ((m: ToWorker) => boolean) | null = null;
  busy = 0;
  dead = false;
  constructor() {
    Browser.now.worker = this;
  }
  post(m: FromWorker): void {
    const data = structuredClone(m);
    this.busy++;
    setTimeout(() => {
      this.busy--;
      if (!this.dead) this.onmessage?.({ data });
    }, 0);
  }
  postMessage(m: ToWorker): void {
    const msg = structuredClone(m);
    if (this.hold?.(msg) === true) {
      this.held.push(msg);
      return;
    }
    this.busy++;
    setTimeout(() => {
      this.busy--;
      if (!this.dead) this.take(msg);
    }, 0);
  }
  get keeping(): boolean {
    return this.held.length > 0;
  }
  release(): void {
    this.hold = null;
    for (const m of this.held.splice(0)) this.postMessage(m);
  }
  private take(m: ToWorker): void {
    if (m.t === "init") {
      this.post({ t: "ready", ui: uiDataOf(prepared(), json("data/ui/templates.json"), json("data/ui/motion.json")), leagueSeed: DEFAULT_LEAGUE_SEED } as FromWorker);
      return;
    }
    if (m.t === "franchise") this.season.handle(m.req, m.id);
    else if (m.t === "box" && m.franchise === true) this.season.box(m.tag);
    else if (m.t === "recommend" && this.playing === "franchise") this.season.recommend(m.seq);
    else {
      if (m.t !== "recommend" && m.t !== "box") this.playing = "quick";
      this.quick.handle(m);
    }
  }
  terminate(): void {
    this.dead = true;
  }
}

// ---------------------------------------------------------------- the player

export type Size = readonly [width: number, height: number];
export const DESKTOP: Size = [1280, 800];
export const PHONE: Size = [390, 844];
export const SIDEWAYS: Size = [844, 390];

type Top = { id: string } & Record<string, unknown>;
export interface Where {
  /** Every screen open, the front one last, with what each remembers. */
  readonly stack: string;
  readonly highlight: number;
  readonly status: string;
  /** What lies over the stack: a later call screen, the in-game card, replay mode. */
  readonly over: string;
}

export interface Drawn {
  readonly key: string;
  readonly text: string;
  readonly el: El;
}

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** An element's words without the key hint before them. */
export const words = (e: El): string => {
  const read = (n: Nod): string => (n instanceof El ? (n.localName === "kbd" || n.hidden ? "" : n.childNodes.map(read).join(" ")) : n.textContent);
  const text = read(e).replace(/\s+/g, " ").trim();
  const key = e.getAttribute("data-key") ?? "Esc";
  return text.startsWith(`${key} `) ? text.slice(key.length + 1) : text;
};
const shows = (e: El): boolean => {
  for (let x: El | null = e; x !== null; x = x.parentNode) if (x.hidden || x.inert || x.getAttribute("aria-hidden") === "true" || x.style["display"] === "none") return false;
  return e.isConnected;
};
const isButton = (e: El): boolean => e.localName === "button" || e.getAttribute("role") === "button";

export class Browser {
  static now: Browser;
  readonly tab: Tab;
  page!: Page;
  app!: Record<string, unknown>;
  worker!: SimWorker;
  /** While true, the app's own history steps wait: the browser hasn't reported them. */
  slow = false;
  private constructor(readonly size: Size, tab: Tab = new Tab()) {
    this.tab = tab;
  }

  /** Opens the site in a tab. */
  static async open(o: { size?: Size; skips?: boolean; settings?: Record<string, unknown>; saves?: Record<string, unknown> } = {}): Promise<Browser> {
    store.saves = new Map(Object.entries(o.saves ?? {}));
    store.local = new Map([["clipboard-football.settings", JSON.stringify({ textSize: 100, reducedMotion: "on", speed: "skip", ...o.settings })]]);
    const b = new Browser(o.size ?? DESKTOP);
    b.tab.skips = o.skips === true;
    await b.load();
    return b;
  }

  /** The page loads: at the start, and on a reload. Session history and storage stay. */
  async load(): Promise<void> {
    if (this.worker !== undefined) this.worker.terminate();
    Browser.now = this;
    this.wait();
    const page = (this.page = new Page());
    const [width, height] = this.size;
    const phone = width < 800 || height < 536;
    const media = (q: string): unknown => ({ matches: q.includes("coarse") ? phone : false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined });
    const win = Object.assign(page.win, {
      innerWidth: width,
      innerHeight: height,
      devicePixelRatio: 1,
      history: this.tab.api,
      location: { href: "https://app.test/", pathname: "/", search: "", hash: "", reload: () => { throw new Error("the app reloaded the page"); } },
      document: page,
      matchMedia: media,
      getComputedStyle: (e: El) => ({ position: e.style["position"] ?? "", paddingTop: "0px", fontSize: "16px", lineHeight: "20px", getPropertyValue: () => "" }),
      setTimeout: (f: () => void, ms?: number) => setTimeout(f, ms),
      clearTimeout: (t: ReturnType<typeof setTimeout>) => clearTimeout(t),
      setInterval: (f: () => void, ms?: number) => setInterval(f, ms),
      clearInterval: (t: ReturnType<typeof setInterval>) => clearInterval(t),
      requestAnimationFrame: (f: (t: number) => void) => setTimeout(() => f(performance.now()), 4),
      cancelAnimationFrame: (t: ReturnType<typeof setTimeout>) => clearTimeout(t),
      scrollTo: () => undefined,
    });
    for (const [k, v] of Object.entries({
      window: win, document: page, history: this.tab.api, location: win.location, matchMedia: media, getComputedStyle: win.getComputedStyle,
      requestAnimationFrame: win.requestAnimationFrame, cancelAnimationFrame: win.cancelAnimationFrame,
      HTMLElement: El, Element: El, HTMLButtonElement: El, HTMLCanvasElement: El, HTMLInputElement: El, Node: El,
      Worker: SimWorker, indexedDB: indexedDb, navigator: { userAgent: "Chrome", maxTouchPoints: phone ? 5 : 0 },
      localStorage: { getItem: (k: string) => store.local.get(k) ?? null, setItem: (k: string, v: string) => void store.local.set(k, v), removeItem: (k: string) => void store.local.delete(k) },
    })) vi.stubGlobal(k, v);
    this.tab.onPop = (state) => page.win.hear(Object.assign(new Ev("popstate"), { state }), "target");
    this.tab.input = false;
    // index.html's own parts, as main.ts hands them over.
    const part = (tag: string, id: string, hidden = false, parent: El = page.body): El => {
      const e = page.createElement(tag);
      e.id = id;
      e.hidden = hidden;
      parent.append(e);
      return e;
    };
    const menu = part("section", "main-menu");
    const topBar = part("header", "top-bar", true);
    const main = part("main", "layout", true);
    const canvas = part("canvas", "field", false, main);
    const panel = part("section", "panel", false, main);
    const markCard = part("section", "mark-card", true, main);
    const rail = part("aside", "play-rail", true, main);
    const live = part("div", "live");
    const small = part("div", "too-small", true);
    this.app = new App({ topBar, panel, canvas, live, small, markCard, main, menu, rail } as unknown as ConstructorParameters<typeof App>[0]) as unknown as Record<string, unknown>;
    await this.settle();
    expect(this.top.id, "the page opens on the main menu").toBe("title");
  }

  /** Until the worker, the store, the plays and the app's own history steps have settled. */
  async settle(): Promise<void> {
    for (let idle = 0, n = 0; idle < 3; n++) {
      if (n > 3000) throw new Error(`the page never settled on ${this.top.id}`);
      await tick();
      if (!this.slow && this.tab.land()) idle = 0;
      else idle = this.worker.busy > 0 || this.app["animating"] === true || (this.app["checking"] === true && !this.worker.keeping) ? 0 : idle + 1;
    }
    expect(this.tab.overlaps, "the app starts one history step at a time").toBe(0);
    expect(this.tab.addresses, "the address never changes").toEqual([]);
  }
  async until(what: string, ok: () => boolean): Promise<void> {
    for (let i = 0; i < 400; i++) {
      if (ok()) return;
      await this.settle();
      await tick(5);
    }
    throw new Error(`never reached ${what}; on ${this.top.id}, "${this.status}"`);
  }

  // ---- what he does
  // key, tap, esc, back, forward, close and leave are separate actions, a person's pause before each.
  // press, touch, down and up come at once.

  /** Time passes on the test clock, which runs again if it was stopped. */
  wait(ms = PAUSE_MS): void {
    if (clock.stopped !== null) clock.ahead = clock.stopped - real();
    clock.stopped = null;
    clock.ahead += ms;
  }
  /** No time passes until the next wait. For menus only: a play needs the clock to run. */
  stopClock(): void {
    clock.stopped ??= performance.now();
  }
  /** The middle of an element. */
  private middle(e: El): Point {
    const r = e.getBoundingClientRect() as typeof CORNER;
    return { clientX: (r.left + r.right) / 2, clientY: (r.top + r.bottom) / 2 };
  }

  /** A key down and up, and what the browser does with Enter or Space on a focused button nobody stopped. */
  press(key: string, o: { repeat?: boolean } = {}): void {
    if (key !== "Escape") this.tab.input = true;
    const on = this.page.activeElement;
    const e = this.page.send(on, new Ev("keydown", { key, repeat: o.repeat === true }));
    if (!e.defaultPrevented && (key === "Enter" || key === " ") && isButton(on) && shows(on)) this.page.send(on, new Ev("click", { detail: 0 }));
    if (this.page.activeElement.isConnected) this.page.send(this.page.activeElement, new Ev("keyup", { key }));
  }
  async key(...keys: string[]): Promise<void> {
    for (const k of keys) {
      this.wait();
      this.press(k);
      await this.settle();
    }
  }
  /**
   * One finger tap or mouse click where `at` is. The point is hit again for each event: what is there
   * when the click comes can be something the press just drew. The same screen drawn again has the same
   * button there; on another screen it is what `then` finds, or nothing.
   */
  touch(at: El, then?: () => El | null, presses = 1): void {
    this.tab.input = true;
    const pointer = this.size === DESKTOP ? "mouse" : "touch";
    const screen = (): string => `${this.ids}|${this.call}`;
    const was = screen();
    const point = this.middle(at);
    const [key, word] = [at.getAttribute("data-key"), words(at)];
    const hit = (): El => {
      if (shows(at)) return at;
      const again = screen() === was ? this.buttons().find((e) => e.getAttribute("data-key") === key && words(e) === word) : then?.();
      return again ?? this.page.body;
    };
    const go = (type: string, detail = 0): void => {
      const el = hit();
      this.page.under = el;
      this.page.send(el, new Ev(type, { ...point, pointerType: pointer, detail }));
    };
    go("pointerdown");
    if (pointer === "mouse") go("mousedown", presses);
    go("pointerup");
    if (pointer === "touch") go("mousedown", presses);
    go("mouseup", presses);
    go("click", presses);
  }
  /** The press half of a tap, on `at`. */
  down(at: El): void {
    this.tab.input = true;
    this.page.under = at;
    this.page.send(at, new Ev("pointerdown", this.middle(at)));
  }
  /** The release half, on `at`: where a browser puts the click depends on it, so the hardest case is played, the click on `at`. */
  up(at: El): void {
    this.page.under = at;
    const point = this.middle(at);
    this.page.send(at, new Ev("pointerup", point));
    for (const type of ["mousedown", "mouseup", "click"]) this.page.send(at, new Ev(type, { ...point, detail: 1 }));
  }
  async tap(at: El, then?: () => El | null): Promise<void> {
    this.wait();
    this.touch(at, then);
    await this.settle();
  }
  async esc(): Promise<void> {
    await this.key("Escape");
  }
  /** The browser's Back button or the phone's gesture: no touch reaches the page. */
  async back(): Promise<void> {
    this.wait();
    this.tab.back();
    await this.settle();
  }
  async forward(): Promise<void> {
    this.wait();
    this.tab.forward();
    await this.settle();
  }
  async close(): Promise<void> {
    await this.tap(this.closeButton());
  }
  async leave(how: "Close" | "Esc" | "Back"): Promise<void> {
    if (how === "Close") await this.close();
    else if (how === "Esc") await this.esc();
    else await this.back();
  }

  // ---- what he sees

  /** Buttons on the page that he can press. */
  buttons(): El[] {
    return this.page.documentElement.all().filter((e) => isButton(e) && shows(e));
  }
  /** Buttons that say "Close", found by role and word. */
  closes(): El[] {
    return this.buttons().filter((e) => words(e) === "Close");
  }
  closeButton(): El {
    const all = this.closes();
    if (all.length !== 1) throw new Error(`${this.top.id} shows ${all.length} Close buttons, not 1`);
    return all[0] as El;
  }
  /** The choices drawn: menu rows, legend keys and tiles, by their key. */
  rows(): Drawn[] {
    return this.buttons().filter((e) => e.hasAttribute("data-key") && words(e) !== "Close").map((el) => ({ key: el.getAttribute("data-key") as string, text: words(el), el }));
  }
  button(text: string | RegExp): El {
    const found = this.buttons().filter((e) => (typeof text === "string" ? words(e).startsWith(text) : text.test(words(e))));
    if (found[0] === undefined) throw new Error(`no button "${String(text)}" on ${this.top.id}: ${this.buttons().map(words).join(" | ")}`);
    return found[0];
  }
  /** Every word on the page, but not those in `but`. */
  text(but?: El): string {
    return this.page.body.all().filter((e) => e.children.length === 0 && shows(e) && but?.contains(e) !== true).map((e) => e.textContent).join(" ").replace(/\s+/g, " ");
  }
  get stack(): Top[] {
    return this.app["stack"] as Top[];
  }
  get top(): Top {
    return this.stack.at(-1) as Top;
  }
  get ids(): string {
    return this.stack.map((o) => o.id).join(" > ");
  }
  get status(): string {
    return this.app["status"] as string;
  }
  get call(): number {
    const menu = (this.app["game"] as { menu: { screens: unknown[]; home?: boolean } | null } | null)?.menu;
    return menu == null ? 0 : menu.screens.length + (menu.home === false ? 1 : 0);
  }
  /** The player sheet over a phone's draft room. */
  get sheet(): boolean {
    return (this.app["fr"] as { room: { detailUp?: boolean } | null }).room?.detailUp === true && this.top.id === "draft";
  }
  where(): Where {
    const seen = new WeakSet<object>();
    const stack = JSON.stringify(this.stack, (_k, v: unknown) => {
      if (typeof v !== "object" || v === null) return typeof v === "function" ? "f" : v;
      if (seen.has(v)) return "again";
      seen.add(v);
      return v instanceof Map ? [...(v as Map<unknown, unknown>)] : v;
    });
    return { stack, highlight: this.app["highlight"] as number, status: this.status, over: JSON.stringify([this.call, this.app["markCard"] ?? null, this.app["replay"] != null, this.sheet]) };
  }
  /** Rule 2: one entry for each screen to close to reach the main menu, and one more where Esc opens a menu. */
  allowed(): number {
    const base = this.stack[0]?.id === "title" ? 0 : 1;
    const over = Math.max(0, this.call - 1) + (this.app["markCard"] == null ? 0 : 1) + (this.app["replay"] == null ? 0 : 1) + (this.sheet ? 1 : 0);
    const spare = over === 0 && ["game", "draft", "draftRecap", "hub", "weekResults", "halftime"].includes(this.top.id) ? 1 : 0;
    return base + this.stack.length - 1 + over + spare;
  }
  /** The file chooser is closed with no file, as a browser says it: focus back, then cancel. */
  cancelPicker(): void {
    this.page.win.hear(new Ev("focus"), "target");
    this.page.send(this.page.picker as El, new Ev("cancel"));
  }
  /** Chooses a file in the open file chooser. */
  choose(text: string): void {
    const input = this.page.picker as El;
    input.value = "backup.json";
    input.files = [{ size: text.length, text: () => Promise.resolve(text) }];
    this.page.win.hear(new Ev("focus"), "target");
    this.page.send(input, new Ev("change"));
  }
  /** The window changes size. */
  async resize(size: Size): Promise<void> {
    Object.assign(this.page.win, { innerWidth: size[0], innerHeight: size[1] });
    this.page.win.hear(new Ev("resize"), "target");
    await this.settle();
  }
  /** The screen's own words for itself. */
  get title(): string {
    return (this.app["screenModel"] as () => { title: string } | null).call(this.app)?.title ?? "";
  }
  /** The row the highlight is on, by key. */
  get at(): string | undefined {
    return (this.app["screenModel"] as () => { rows: { key: string }[] } | null).call(this.app)?.rows[this.app["highlight"] as number]?.key;
  }
  get events(): number {
    return (this.app["game"] as { events: unknown[] } | null)?.events.length ?? 0;
  }
  /** Calls plays by the first open row until something happens on the field or a screen opens. */
  async callPlay(): Promise<void> {
    const n = this.events;
    for (let i = 0; i < 10 && this.events === n && this.top.id === "game"; i++) {
      const r = this.rows().find((x) => x.key !== "Esc" && x.key !== "T" && x.el.getAttribute("aria-disabled") !== "true");
      if (r === undefined) throw new Error("nothing to call");
      await this.key(r.key === "Space" ? " " : r.key);
    }
    await this.until("the next call", () => this.top.id !== "game" || this.call > 0);
  }
  /** The in-game player card. A phone's tap on a mark needs a laid-out field, so there the App opens it. */
  async openCard(): Promise<void> {
    if (this.size === DESKTOP) return this.key("m");
    this.nudge();
    const [mark] = (this.app["animator"] as { marks(): { id: string }[] }).marks();
    (this.app["openMarkCard"] as (id: string) => void).call(this.app, (mark as { id: string }).id);
    await this.settle();
  }

  /** A tap on nothing: what the App opens next follows a touch, as it would by a row. */
  private nudge(): void {
    this.touch(this.page.body);
  }
  /** Opens a screen the menus have no row to (Pregame of a quick game), as the App opens any. */
  async put(o: Record<string, unknown>): Promise<void> {
    this.nudge();
    (this.app["openOverlay"] as (x: unknown) => void).call(this.app, o);
    await this.settle();
  }
}

// ---------------------------------------------------------------- where a test starts

const AT = "2026-12-26T14:30:00.000Z";
let fresh: FranchiseState | null = null;
let officeFresh: FranchiseState | null = null;
let drafting: FranchiseState | null = null;
/** A franchise with its draft done and week 1 ahead, as the store holds it. */
export function inSeason(): Record<string, unknown> {
  fresh ??= drafted(franchisePrep(), 7);
  return { franchise: { writtenAt: AT, save: fresh } };
}
/** The same with M6 A roster moves on, so the Front office screens can be reached. */
export function inOfficeSeason(): Record<string, unknown> {
  if (officeFresh === null) {
    const w = worker(franchisePrep());
    w.want({ op: "create", seed: 7, userTeam: ME, draftSlot: 1, standouts: true, closeCalls: true, office: { moves: true, opinions: false, money: false } }, "opened");
    w.want({ op: "setAutoDraft", on: true }, "draft");
    w.want({ op: "runDraft" }, "draft");
    officeFresh = structuredClone(w.state);
  }
  return { franchise: { writtenAt: AT, save: officeFresh } };
}
/** A new franchise with every pick to make. */
export function inDraft(): Record<string, unknown> {
  if (drafting === null) {
    const w = worker(franchisePrep());
    w.want({ op: "create", seed: 7, userTeam: ME, draftSlot: 1, standouts: true, closeCalls: true }, "opened");
    drafting = structuredClone(w.state);
  }
  return { franchise: { writtenAt: AT, save: drafting } };
}

const calls = (): Found => find("a first call with a play before it", (s) => s.request?.kind === "offenseCall" && playsOf(s.events).length > 0, (_g, i) => i);
const half = (): Found => find("the first half's last call", (s, i, g) => g.auto[i] !== true && g.steps[i - 1]?.request?.state?.period === 2 && s.request?.state?.period === 3);
const last = (): Found => find("the last call of a game", (s, i, g) => s.request === null && g.auto[i] !== true);

export interface Start {
  readonly saves?: () => Record<string, unknown>;
  readonly go: (b: Browser) => Promise<void>;
}
const resume = async (b: Browser): Promise<void> => {
  await b.key("2");
  await b.until("the call screen", () => b.call > 0);
};
export const MENU: Start = { go: () => Promise.resolve() };
export const GAME: Start = { saves: () => ({ current: calls().save }), go: resume };
/** The same, one play later, so there is a last play to look at. */
export const PLAYED: Start = {
  ...GAME,
  go: async (b) => {
    await resume(b);
    await b.callPlay();
    expect(b.ids).toBe("game");
  },
};
export const HALFTIME: Start = {
  saves: () => ({ current: half().save }),
  go: async (b) => {
    await resume(b);
    await b.callPlay();
    expect(b.top.id).toBe("halftime");
  },
};
export const FINAL: Start = {
  saves: () => ({ current: last().save }),
  go: async (b) => {
    await resume(b);
    await b.callPlay();
    expect(b.top.id).toBe("end");
  },
};
export const TOSS: Start = {
  go: async (b) => {
    await b.key("1");
    await b.until("the coin toss", () => b.call > 0);
  },
};
export const HUB: Start = {
  saves: inSeason,
  go: async (b) => {
    await b.key("3", "1");
    await b.until("the hub", () => b.top.id === "hub" && b.rows().some((r) => r.key === "6"));
  },
};
export const OFFICE_HUB: Start = {
  saves: inOfficeSeason,
  go: async (b) => {
    await b.key("3", "1");
    await b.until("the hub with Front office", () => b.top.id === "hub" && b.rows().some((r) => r.key === "6"));
  },
};
export const DRAFT: Start = {
  saves: inDraft,
  go: async (b) => {
    await b.key("3", "1");
    await b.until("the draft room", () => b.top.id === "draft");
  },
};
/** Opens the site and goes to where a test starts. */
export async function at(start: Start, o: { size?: Size; skips?: boolean; settings?: Record<string, unknown> } = {}): Promise<Browser> {
  const b = await Browser.open({ ...o, ...(start.saves === undefined ? {} : { saves: start.saves() }) });
  await start.go(b);
  return b;
}
