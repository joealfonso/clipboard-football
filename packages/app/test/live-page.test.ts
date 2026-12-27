// The live viewer's page itself (packages/app/dev/live-play.ts), run on a small fake page with the
// real worker host: what a watcher sees and what gets saved. Written from the 2026-12-25 code review:
// the why line waits for the answer, a re-tune never relabels an old answer, two tabs never erase each
// other's, and only watching to the whistle shows the result. The clock and the frames are the test's.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveReady, LiveReply, LiveRequest } from "../dev/live-protocol";
import { FakeEl, FakeText } from "./fake-dom";
import { liveHost } from "./live-support";

const HTML = readFileSync(join(import.meta.dirname, "../dev/live-play.html"), "utf8");
const KEY = "clipboard-football.dev.live-watch-list.v1";

class PageEl extends FakeEl {
  value = "";
  width = 0;
  override clientHeight = 600;
  height = 0;
  readonly clientWidth = 700;
  click(): void {
    this.fire("click");
  }
  select(): void {}
  setPointerCapture(): void {}
  override getContext(): null {
    return CONTEXT as null;
  }
}
/** A 2D context that takes any call. */
const CONTEXT = new Proxy({} as Record<string, unknown>, {
  get: (o, k: string) => (k === "measureText" ? (s: string) => ({ width: s.length * 7 }) : k in o ? o[k] : () => undefined),
  set: (o, k: string, v) => ((o[k] = v), true),
}) as unknown;

/** The browser's storage, shared by its tabs. */
let disk: Map<string, string>;
let tabs: Tab[];

class Tab {
  readonly byId = new Map<string, PageEl>();
  readonly answerBtns: PageEl[] = [];
  readonly win = new PageEl("window");
  readonly doc = new PageEl("document");
  private readonly globals: Record<string, unknown>;
  private now = 0;
  private due: ((now: number) => void) | null = null;
  private worker: { onmessage: ((e: { data: LiveReady | LiveReply }) => void) | null } | null = null;
  private queue: LiveRequest[] = [];
  private isHidden = false;

  constructor() {
    for (const [tag, id] of HTML.matchAll(/<\w+[^>]*?\sid="([^"]+)"[^>]*>/g)) this.byId.set(id as string, this.element(tag));
    for (const [tag] of HTML.matchAll(/<button[^>]*data-q=[^>]*>/g)) this.answerBtns.push(this.element(tag));
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const tab = this;
    const make = (t: string): PageEl => new PageEl(t);
    Object.assign(this.doc, { getElementById: (id: string) => this.byId.get(id), querySelectorAll: () => this.answerBtns, createElement: make, createTextNode: (s: string) => new FakeText(s) });
    Object.defineProperty(this.doc, "hidden", { get: () => this.isHidden });
    Object.assign(this.win, { devicePixelRatio: 1 });
    this.globals = {
      document: this.doc,
      window: this.win,
      HTMLElement: PageEl,
      HTMLInputElement: class {},
      HTMLTextAreaElement: class {},
      HTMLSelectElement: class {},
      Option: class extends PageEl {
        constructor() {
          super("option");
        }
      },
      performance: { now: () => this.now },
      requestAnimationFrame: (f: (now: number) => void) => ((this.due = f), 1),
      cancelAnimationFrame: () => void (this.due = null),
      localStorage: {
        getItem: (k: string) => disk.get(k) ?? null,
        setItem: (k: string, v: string) => {
          if (disk.get(k) === v) return;
          disk.set(k, v);
          for (const t of tabs) if (t !== this) t.missed.push(k);
        },
      },
      Worker: class {
        onmessage = null;
        constructor() {
          tab.worker = this;
        }
        postMessage(r: LiveRequest): void {
          tab.queue.push(r);
        }
      },
    };
  }

  /** Storage changes other tabs made that this one hasn't been told of yet. */
  readonly missed: string[] = [];

  private element(tag: string): PageEl {
    const e = new PageEl(/^<(\w+)/.exec(tag)?.[1] as string);
    for (const [, k, v] of tag.matchAll(/([\w-]+)="([^"]*)"/g)) e.setAttribute(k as string, v as string);
    return e;
  }

  /** Runs something with this tab's page as the page. */
  in<T>(f: () => T): T {
    for (const [k, v] of Object.entries(this.globals)) vi.stubGlobal(k, v);
    return f();
  }

  async open(): Promise<this> {
    tabs.push(this);
    vi.resetModules();
    this.in(() => undefined);
    await import("../dev/live-play");
    this.in(() => {
      this.worker?.onmessage?.({ data: liveHost().ready });
      for (let r = this.queue.shift(); r !== undefined; r = this.queue.shift()) this.worker?.onmessage?.({ data: liveHost().handle(r) });
    });
    return this;
  }

  /** The browser tells this tab what the others saved. */
  hear(): void {
    this.in(() => this.missed.splice(0).forEach((key) => this.win.fire("storage", { key })));
  }

  /** `ms` pass; `step` between frames. */
  run(ms: number, step = 16): void {
    this.in(() => {
      for (const end = this.now + ms; this.now < end; ) {
        this.now += step;
        const f = this.due;
        this.due = null;
        f?.(this.now);
      }
    });
  }

  /** The page hidden (no frames) for `ms`, then back. */
  leave(ms: number): void {
    const flip = (hidden: boolean): void => {
      this.isHidden = hidden;
      this.doc.fire("visibilitychange");
    };
    this.in(() => flip(true));
    this.now += ms;
    this.in(() => flip(false));
  }

  key(key: string): void {
    this.in(() => this.win.fire("keydown", { key, target: null }));
  }

  note(text: string): void {
    this.in(() => {
      const n = this.byId.get("watch-note") as PageEl;
      n.value = text;
      n.fire("input");
    });
  }

  /** Clicks the scrub bar at a share of its length. */
  scrub(share: number): void {
    const track = (this.byId.get("live-scrub") as PageEl).all().find((e) => e.has("scrub-track")) as PageEl;
    for (const e of [track, ...track.all()]) e.rect = { left: 0, top: 0, width: 100, height: 32, right: 100, bottom: 32 };
    this.in(() => track.fire("pointerdown", { pointerId: 1, clientX: 100 * share }));
  }

  text(id: string): string {
    return (this.byId.get(id) as PageEl).textContent;
  }

  pressed(): (string | null)[] {
    return this.answerBtns.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.getAttribute("aria-keyshortcuts"));
  }
}

const saved = (): Record<string, Record<string, unknown>> => (JSON.parse(disk.get(KEY) ?? "{}") as { answers?: Record<string, Record<string, unknown>> }).answers ?? {};
/** Longer than play 1, its set and hold included. */
const WHOLE = 6000;
const HELD = /^The why line shows after you answer/;

beforeEach(() => {
  disk = new Map();
  tabs = [];
});
afterEach(() => {
  vi.unstubAllGlobals();
});

/** The first watch-list play's line, as the re-tuned sim plays it (docs/DECISIONS.md, "Milestone 4: a running back is not whistled, and Strength matters"). */
const WHY = "Gideon Carraway stuffed Rowan Calderwick for no gain.";

describe("the why line waits for the answer", () => {
  it("the whistle shows the result and holds the why line; answering shows it; taking the answer back leaves it", async () => {
    const p = await new Tab().open();
    expect(p.text("live-result")).not.toMatch(/Whistle/);
    p.run(WHOLE);
    expect(p.text("live-result")).toMatch(/^0 yd, tackled\. Whistle at 1\.75 s\.$/);
    expect(p.text("live-why")).toMatch(HELD);
    p.key("1");
    expect(p.text("live-why")).toMatch(HELD);
    p.key("5");
    expect(p.text("live-why")).toBe(WHY);
    p.key("5");
    expect(p.pressed()).toEqual(["1"]);
    expect(p.text("live-why")).toBe(WHY);
  });

  it("answered before the whistle, it still waits for the whistle", async () => {
    const p = await new Tab().open();
    p.run(500);
    p.key("4");
    expect(p.text("live-why")).toBe("");
    p.run(WHOLE);
    expect(p.text("live-why")).toBe(WHY);
  });
});

it("after a re-tune the page shows no old mark as current, and one typed letter keeps the old answer apart", async () => {
  const old = { length: "short", toldWhy: true, lookedWrong: false, note: "Old note", saw: { yards: 99, seconds: 9 } };
  disk.set(KEY, JSON.stringify({ at: 0, answers: { 6000000: old } }));
  const p = await new Tab().open();
  expect(p.pressed()).toEqual([]);
  expect(p.text("watch-count")).toBe("0 of 20 answered");
  expect(p.text("watch-changed")).toContain("It was +99 yd, whistle at 9.00 s.");
  p.note("x");
  expect(saved()["6000000"]).toMatchObject({ note: "x", earlier: [old] });
  expect(saved()["6000000"]).not.toHaveProperty("length");
});

describe("two tabs", () => {
  it("a mark in an older tab keeps what the other saved, on other plays and on the same one", async () => {
    const a = await new Tab().open();
    const b = await new Tab().open();
    b.key("n");
    b.key("1");
    b.key("p");
    b.key("4");
    // Tab a hasn't heard yet.
    a.key("3");
    expect(saved()).toMatchObject({ 6000000: { length: "long", toldWhy: true }, 6000001: { length: "short" } });
  });

  it("an open tab shows what the other saved", async () => {
    const a = await new Tab().open();
    const b = await new Tab().open();
    for (const k of ["2", "4", "7"]) b.key(k);
    a.hear();
    expect(a.pressed()).toEqual(["2", "4", "7"]);
    expect(a.text("watch-count")).toBe("1 of 20 answered");
  });

  it("moving between plays writes no marks", async () => {
    const a = await new Tab().open();
    const b = await new Tab().open();
    b.key("1");
    const before = disk.get(KEY);
    a.key("n");
    a.key("n");
    a.key("p");
    expect(disk.get(KEY)).toBe(before);
  });
});

describe("only watching to the whistle shows the result", () => {
  it("leaving mid-play stops it there and waits; a replay then shows the result", async () => {
    const p = await new Tab().open();
    p.run(900);
    p.leave(20_000);
    p.run(WHOLE);
    expect(p.text("live-result")).toBe("Paused while you were away. Press Replay to watch it from the snap.");
    expect(p.text("live-why")).toBe("");
    p.key("s");
    expect(p.text("live-result")).not.toMatch(/Paused|Whistle at/);
    p.run(WHOLE);
    expect(p.text("live-result")).toMatch(/Whistle at/);
  });

  it("a long stall with the page in view doesn't jump the whistle", async () => {
    const p = await new Tab().open();
    p.run(900);
    p.run(20_000, 20_000);
    expect(p.text("live-result")).not.toMatch(/Whistle at/);
    p.run(WHOLE);
    expect(p.text("live-result")).toMatch(/Whistle at/);
  });

  it("scrubbing to the end, or playing on from there, doesn't count as watching", async () => {
    const p = await new Tab().open();
    p.run(300);
    p.scrub(0.99);
    expect(p.text("live-result")).not.toMatch(/Whistle at/);
    p.key("r");
    p.run(WHOLE);
    expect(p.text("live-result")).not.toMatch(/Whistle at/);
    // A replay from the snap does, however early he scrubbed.
    p.key("s");
    p.run(WHOLE);
    expect(p.text("live-result")).toMatch(/Whistle at/);
  });
});
