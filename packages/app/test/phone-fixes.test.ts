// The rulings made when the phone work merged (docs/specs/m2-phone-layout.md, M3 to M7): the draft
// bar's buttons never move, a title shrinks to its longest word, tabs break into even lines, a table
// of games gives up its status and then its nicknames before it splits a name, and the in-game card.
// The real widths were measured in Chromium; here they are modeled or given.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fitFranchiseTable, franchiseRule, type DenseRule } from "../src/ui/denseTable";
import { phoneCardBox } from "../src/ui/phone";
import { fitPhoneTitles, tabLines, titleSize } from "../src/ui/phoneFit";
import { bracketTable, weekResultsTable } from "../src/ui/seasonDom";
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

describe("M6: a title shrinks until its longest word fits", () => {
  it("in proportion, never under 44 px, and never grows", () => {
    expect(titleSize(66, 200, 288)).toBe(66);
    expect(titleSize(66, 345, 288)).toBe(55);
    expect(titleSize(66, 900, 288)).toBe(44);
    expect(titleSize(40, 900, 288)).toBe(40);
  });

  it("every title on the frame, and not the wordmark", () => {
    installFakeDom(320, 568);
    const frame = new FakeEl("div");
    const made = (cls: string): FakeEl => {
      const t = Object.assign(new FakeEl("h1"), { className: cls });
      Object.defineProperty(t, "rect", { value: { left: 0, top: 0, width: 345, height: 66, right: 345, bottom: 66 } });
      frame.append(t);
      return t;
    };
    Object.assign(frame, { clientWidth: 288 });
    (globalThis as Record<string, unknown>)["getComputedStyle"] = () => ({ fontSize: "66px", paddingLeft: "0px", paddingRight: "0px" });
    const title = made("menu-title hub-title");
    const mark = made("wordmark");
    // querySelectorAll takes no selector lists on the fake DOM.
    fitPhoneTitles({ querySelectorAll: () => [title, mark] } as unknown as HTMLElement);
    expect([title.style["fontSize"], title.style["width"]]).toEqual(["55px", ""]);
    expect(mark.style["fontSize"]).toBeUndefined();
  });
});

describe("M6: the draft recap's block", () => {
  it("its nickname is fitted as a roster's is, and the two blocks share their phone padding", () => {
    const asked: string[] = [];
    fitPhoneTitles({ querySelectorAll: (q: string) => (asked.push(q), []) } as unknown as HTMLElement);
    expect(asked.join().split(/,\s*/)).toEqual(expect.arrayContaining([".recap-block > .fo-name", ".roster-block > .fo-name"]));
    expect(CSS).toMatch(/html\.layout-stacked \.recap-block,\nhtml\.layout-stacked \.roster-block \{[^}]*padding: 12px 16px;/);
    expect(CSS).toMatch(/\}\nhtml\.layout-stacked \.hub-title > \.hub-record \{\n {2}white-space: nowrap;/);
  });
});

describe("M7: tab strips in even lines", () => {
  it.each([
    [5, 3, [3, 2]],
    [6, 3, [3, 3]],
    [5, 4, [3, 2]],
    [4, 3, [2, 2]],
    [7, 3, [3, 2, 2]],
    [4, 4, [4]],
  ])("%i even tabs with room for %i a line are %j", (n, per, lines) => {
    expect(tabLines(Array<number>(n).fill(90), 90 * per + 6 * (per - 1), 6)).toEqual(lines);
  });

  it("breaks where the labels fit when the even share would cut one", () => {
    expect(tabLines([100, 100, 100, 60, 60], 290, 6)).toEqual([2, 3]);
    expect(tabLines([200, 60, 60, 60], 212, 6)).toEqual([1, 3]);
    expect(tabLines([300, 300], 200, 6)).toEqual([1, 1]);
  });
});

describe("M3: a table of games never splits a team's name", () => {
  const teams: Record<string, string> = { a: "Badgerhounds", b: "Prospectors" };
  const opts = { sel: 0, userTeam: "b", nick: (id: string) => teams[id] as string, onRow: () => undefined };
  const code = (n: string): string => (n === "Badgerhounds" ? "BHD" : "PRS");
  const week = (o: object = {}): FakeEl => weekResultsTable([{ id: "g", week: 1, away: "a", home: "b" }] as never, { ...opts, results: new Map(), status: () => "Final", ...o } as never) as unknown as FakeEl;
  const fit = (t: FakeEl, over: () => boolean): string[] => {
    installFakeDom(320, 568);
    (globalThis as Record<string, unknown>)["getComputedStyle"] = () => ({ paddingLeft: "0px", paddingRight: "0px" });
    const box = Object.assign(new FakeEl("div"), { clientWidth: 100 });
    box.append(t);
    Object.assign(t, { offsetWidth: 300, scrollWidth: 300, clientWidth: 300 });
    for (const c of t.querySelectorAll(".team")) Object.defineProperties(c, { clientWidth: { get: () => 100 }, scrollWidth: { get: () => (over() ? 200 : 100) } });
    const el = t as unknown as HTMLElement;
    expect(fitFranchiseTable(el, franchiseRule(el) as DenseRule, false)).toBe("lines");
    return ["tag-under", "status-under", "codes"].filter((c) => t.has(c));
  };

  it("first the tag and Final go under, then the whole table shows codes, and only as far as it needs", () => {
    installFakeDom(320, 568);
    expect(fit(week({ code }), () => false)).toEqual([]);
    const t = week({ code });
    expect(fit(t, () => !t.has("status-under"))).toEqual(["tag-under", "status-under"]);
    expect(fit(week({ code }), () => true)).toEqual(["tag-under", "status-under", "codes"]);
  });

  it("on a phone the nickname is what is read out, and a desktop table carries no code", () => {
    installFakeDom(320, 568);
    const cell = week({ code }).querySelectorAll(".team").at(-2) as FakeEl;
    expect(cell.querySelector(".nick")?.textContent).toBe("Badgerhounds");
    expect(cell.querySelector(".code")?.getAttribute("aria-hidden")).toBe("true");
    expect(week().querySelectorAll(".code")).toEqual([]);
    const cols = [{ name: "First round", conference: null, byes: [], games: [{ top: { teamId: "a", seed: 7, won: false, score: null }, bottom: { teamId: "b", seed: 2, won: false, score: null } }] }];
    const bracket = bracketTable(cols as never, { ...opts, code, conferenceName: (x: string) => x } as never) as unknown as FakeEl;
    expect(bracket.querySelectorAll("tbody .team").map((c) => c.querySelector(".code")?.textContent)).toEqual(["BHD", "PRS"]);
    expect(bracket.querySelector("tbody .team")?.textContent).toContain("7 Badgerhounds");
  });

  it("no name breaks inside a word", () => {
    expect(block("html.layout-stacked .main-menu table.lines.game tbody tr > .team")).toContain("white-space: nowrap");
  });
});

describe("M5: the in-game card at large text", () => {
  const at = (top: number, textScale: number) => phoneCardBox({ top, bottom: top + 14 }, { windowHeight: 640, stripBottom: 100, bandBottom: 56, textScale });

  it("opens below its mark only with 240 px times the text scale, up to 150%", () => {
    // 250 px below, 260 px above the mark.
    expect(at(360, 1).from).toBe("bottom");
    expect(at(360, 1.25)).toMatchObject({ from: "top", top: 56 });
    // 360 px is the most it asks for.
    expect(at(249, 2).from).toBe("bottom");
    expect(at(251, 2)).toEqual(at(251, 1.5));
  });

  it.each([1, 1.25, 1.5, 2])("never covers its mark at %f", (s) => {
    for (let y = 100; y < 600; y += 7) {
      const box = at(y, s);
      expect(box.bottom <= y || box.top >= y + 14, `mark at ${y}`).toBe(true);
    }
  });

  it("the whole header stops at 125%", () => {
    expect(block("html.layout-stacked .mark-card .card-head")).toContain("min(var(--text-scale), 1.25)");
  });
});
