// Independent tests for the screens without a Close (docs/specs/m2-close-and-back.md): CB17, where the
// browser's Back does what Esc does, and CB6, where their own Esc row stays. Written from the spec.

import { afterEach, describe, expect, it, vi } from "vitest";
import { each, NO, open } from "./close-back-table";

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => void vi.unstubAllGlobals());

describe("CB17, the screens without a Close: Back does what Esc does", () => {
  it.each(each(NO.filter((s) => s.id !== "title" && s.id !== "simError")))("%s", async (_n, s, size) => {
    const b = await open(s, size);
    const before = { ids: b.ids, ...b.where() };
    if (s.esc) expect(b.buttons().some((e) => /^(Esc)?\s*(Back|Menu|Main menu|Franchise menu|Done)$/.test(e.textContent.trim())) || /Esc or Enter: close/.test(b.text()), "its own Esc row, button or hint stays").toBe(true);
    await b.esc();
    const esc = { ids: b.ids, ...b.where() };
    if (s.esc) expect(esc).not.toEqual(before);
    else expect(esc).toEqual(before);
    const c = await open(s, size);
    await c.back();
    expect(c.tab.left, "Back stays in the app").toBe(false);
    // Another run of the same steps: only what he sees of it is compared.
    expect({ ids: c.ids, highlight: c.where().highlight, status: c.status, over: c.where().over }).toEqual({ ids: esc.ids, highlight: esc.highlight, status: esc.status, over: esc.over });
  });
});

