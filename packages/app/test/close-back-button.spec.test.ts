// Independent tests for the Close button (docs/specs/m2-close-and-back.md): CB1, with what CB6 and CB8 say of what is drawn.
// Every screen of the spec's table is opened as a player opens it. Written from the spec, not from the
// build. CB2, CB3 and CB10, and CB8's contrast, need a laid-out page and are checked in a browser.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { words, type El } from "./close-back-support";
import { each, NO, open, YES, type Screen } from "./close-back-table";

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => void vi.unstubAllGlobals());

const says = (e: El): string => (e.getAttribute("aria-label") ?? "").toLowerCase();
/** The in-game card keeps Close in its footer, as one of three plain buttons. */
const inFooter = (s: Screen): boolean => s.id === "game";

describe("CB1: the table rules on every screen", () => {
  it("every overlay the App can open is in it", () => {
    const src = (f: string): string => readFileSync(join(import.meta.dirname, "../src/ui", f), "utf8");
    const app = src("app.ts");
    const from = app.indexOf("\ntype Overlay =");
    const union = app.slice(from, app.indexOf("\n\n", from));
    const ids = [...union.matchAll(/^ {2}\| \{ readonly id: "(\w+)"/gm), ...src("backupFlow.ts").matchAll(/^ {2}readonly id: "(\w+)";/gm)].map((m) => m[1] as string);
    expect(ids.length, "the ids were read").toBeGreaterThanOrEqual(39);
    const ruled = new Set([...YES, ...NO].map((s) => s.id));
    expect([...new Set(ids)].filter((id) => !ruled.has(id))).toEqual([]);
  });

  it.each(each(YES))("%s shows one Close, named for the screen, and no other way that does the same", async (_n, s, size) => {
    const b = await open(s, size);
    const all = b.closes();
    expect(all.map(words), "buttons that say Close").toEqual(["Close"]);
    // The in-game card is a small card over the call screen, whose own Menu button stays.
    if (inFooter(s)) return;
    // CB6: no Esc row, bar button or legend hint beside it.
    // The draft room under the phone's player sheet keeps its own Menu button.
    const others = b.buttons().filter((e) => e !== all[0] && !(s.id === "draft" && words(e) === "Menu"));
    expect(others.filter((e) => e.getAttribute("data-key") === "Esc" || e.getAttribute("aria-keyshortcuts") === "Escape").map((e) => e.textContent), "drawn Esc rows").toEqual([]);
    expect(b.rows().filter((r) => /^(Back|Main menu|Not now)$/.test(r.text)).map((r) => r.text)).toEqual([]);
    expect(b.text(all[0])).not.toMatch(/\bEsc (Back|Close|Not now|Main menu)\b(?! or)/);
    // CB8.
    const close = b.closeButton();
    expect(says(close)).toMatch(/^close \S/);
    if (s.id !== "draft") expect(says(close)).toContain(b.title.toLowerCase());
    expect(close.getAttribute("aria-keyshortcuts")).toBe("Escape");
    // Decision 5: no number, no highlight, not one of the choices the numbers and arrows reach.
    expect(close.getAttribute("data-i")).toBeNull();
    expect(close.classList.contains("hl")).toBe(false);
  });

  it.each(each(NO))("%s shows no Close", async (_n, s, size) => {
    const b = await open(s, size);
    expect(b.closes()).toHaveLength(0);
  });
});
