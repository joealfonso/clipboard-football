// The rulings made when the phone work merged (docs/specs/m2-phone-layout.md, M3 to M7): the draft
// bar's buttons never move, a title shrinks to its longest word, tabs break into even lines, a table
// of games gives up its status and then its nicknames before it splits a name, and the in-game card.
// The real widths were measured in Chromium; here they are modeled or given.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { FakeEl, installFakeDom } from "./fake-dom";
import { phoneDraft } from "./phone-draft-support";

const CSS = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
const block = (selector: string): string => {
  const at = CSS.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return CSS.slice(at, CSS.indexOf("}", at));
};

describe("M4: no button of the draft bar moves", () => {
  const EM = 15;
  const GAP = 6;
  /** The bar as flex lays it out: each button its own width, a new line when one doesn't fit, each line's spare shared. */
  const rects = (bar: FakeEl, room: number): string[] => {
    const draft = Number(/min-width: ([\d.]+)em/.exec(block('html.layout-stacked .main-menu .room-actions > [data-key="Enter"]'))?.[1]) * EM;
    const width = (b: FakeEl): number => (b.getAttribute("data-key") === "Enter" ? draft : 16 + b.textContent.length * EM * 0.56 + b.querySelectorAll(".diamond").length * 14);
    const lines: { key: string; w: number }[][] = [[]];
    for (const b of bar.querySelectorAll("button")) {
      const item = { key: b.getAttribute("data-key") ?? "", w: width(b) };
      const line = lines.at(-1) as { key: string; w: number }[];
      const used = line.reduce((s, x) => s + x.w + GAP, 0);
      if (line.length > 0 && used + item.w > room) lines.push([item]);
      else line.push(item);
    }
    return lines.flatMap((line, y) => {
      const spare = (room - GAP * (line.length - 1) - line.reduce((s, x) => s + x.w, 0)) / line.length;
      let x = 0;
      return line.map((b) => {
        const r = `${b.key} ${y} ${x.toFixed(1)} ${(b.w + spare).toFixed(1)}`;
        x += b.w + spare + GAP;
        return r;
      });
    });
  };

  it.each([320, 360, 375, 390, 430])("setting and clearing a target at %i wide", (w) => {
    const a = phoneDraft(w, 660);
    const at = (): string[] => rects(a.frame().querySelector(".room-actions") as FakeEl, w - 32);
    const before = at();
    expect(before.map((r) => r[0])).toEqual(["E", "T", "A"]);
    a.key("t");
    expect(at()).toEqual(before);
    a.key("t");
    expect(at()).toEqual(before);
    for (let i = 0; i < 6; i++) {
      a.key("ArrowDown");
      expect(at(), `player ${i + 2}`).toEqual(before);
    }
  });

  it("the diamond's room is held while it is off, and Draft always has two lines", () => {
    expect(block("html.layout-stacked .room-actions .diamond.none")).toContain("visibility: hidden");
    expect(block('html.layout-stacked .main-menu .room-actions > [data-key="Enter"]')).toContain("min-height: calc(2lh + 12px)");
  });
});

