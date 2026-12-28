// Independent tests for leaving a screen (docs/specs/m2-close-and-back.md), on a phone: CB4, each screen with a
// Close left once by Esc, once by Backspace, once by a tap on Close and once by the browser's Back. The other size is in its own file, for time.

import { afterEach, describe, expect, it, vi } from "vitest";
import { at, PHONE } from "./close-back-support";
import { each, YES } from "./close-back-table";

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => void vi.unstubAllGlobals());

describe("CB4: Close, Esc and Back from the same start land in the same place, with the same state", () => {
  it.each(each(YES, [["phone", PHONE]]))("%s", async (_n, s, size) => {
    let b = await at(s.start, { size });
    const left: Record<string, unknown> = {};
    for (const how of ["Esc", "Backspace", "Close", "Back"] as const) {
      // Backspace has never closed the in-game card, and the spec's "still" doesn't ask it to.
      if (how === "Backspace" && s.id === "game") continue;
      await s.open(b);
      expect(b.top.id).toBe(s.id);
      try {
        await (how === "Backspace" ? b.key(how) : b.leave(how));
        left[how] = b.tab.left ? "left the site" : { ids: b.ids, ...b.where() };
      } catch (e) {
        left[how] = (e as Error).message;
      }
      if (b.tab.left || b.ids !== s.to) {
        b = await at(s.start, { size });
      }
    }
    expect(left["Esc"], "Esc goes where the table says").toMatchObject({ ids: s.to });
    const same = left["Esc"];
    expect(left).toEqual({ Esc: same, ...(s.id === "game" ? {} : { Backspace: same }), Close: same, Back: same });
  });
});
