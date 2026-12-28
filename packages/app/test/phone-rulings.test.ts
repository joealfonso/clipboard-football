// The design rulings on chunk 6 (docs/specs/m2-phone-layout.md, "Design review of chunk 6"), by the
// parts that need no layout: what a tile, a note, a table and a card say, and what the fit steps keep.
// Positions and sizes were checked in the browser; the fake DOM measures nothing.

import { beforeAll, describe, expect, it, vi } from "vitest";
import { statLine } from "../src/ui/app";
import { fitFranchiseTable, franchiseRule, type DenseRule } from "../src/ui/denseTable";
import { firstInputMode } from "../src/ui/input";
import { orderNote } from "../src/ui/lineup";
import { NOTHING_GONE, shortFit, stackedFit } from "../src/ui/phone";
import { pauseScreen } from "../src/ui/screens";
import { tradeTable } from "../src/ui/tradeDom";
import { FakeEl, installFakeDom } from "./fake-dom";
import { phoneDraft } from "./phone-draft-support";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });

const el = (x: unknown): FakeEl => x as FakeEl;

describe("within one call a block may hide but not come back", () => {
  const at = (sheetTop: number, gone = NOTHING_GONE) => stackedFit({ stripBottom: 100, sheetTop, s: 7, textScale: 1, heights: { full: 58 }, hasTracker: true, gone });

  it("upright: the tracker, the Last play line and the board each stay gone where there is room again", () => {
    expect(at(500)).toMatchObject({ step: 0, tracker: true, lastPlay: "full" });
    expect(at(500, { ...NOTHING_GONE, tracker: true })).toMatchObject({ step: 1, tracker: false, lastPlay: "full" });
    expect(at(500, { ...NOTHING_GONE, tracker: true, last: true })).toMatchObject({ step: 4, lastPlay: "hidden" });
    expect(at(500, { driveLine: true, tracker: true, last: true, board: true })).toMatchObject({ step: 5, lastPlay: "hidden", board: null });
  });

  it("sideways: the Last play line stays the strip's button", () => {
    const fit = (lastGone: boolean) => shortFit({ room: 300, last: 58, sheet: () => 200, lastGone });
    expect(fit(false)).toMatchObject({ step: 0, lastPlay: "full" });
    expect(fit(true)).toMatchObject({ step: 1, lastPlay: "hidden" });
  });
});

describe("words", () => {
  it("one tackle, not 1 tackles", () => {
    const l = (tackles: number) => statLine({ defense: { tackles, sacks: 0, interceptions: 0 } } as unknown as Parameters<typeof statLine>[0]);
    expect(l(1)).toContain("1 tackle,");
    expect(l(2)).toContain("2 tackles,");
  });

  it("the pause rows name their keys only when a keyboard is in use", () => {
    const notes = (touch: boolean) => pauseScreen({ hasPlay: true, ...(touch ? { touch: true } : {}) }).rows.slice(1, 3).map((r) => r.note);
    expect(notes(false)).toEqual(["D", "L"]);
    expect(notes(true)).toEqual([undefined, undefined]);
  });

  it("your order's line names the Automatic button in touch mode, its key otherwise", () => {
    const men = [{ id: "a", name: "Al A", position: "RB" }] as unknown as Parameters<typeof orderNote>[1];
    const facts = { depth: true, hurt: [], order: { byUser: ["RB"], closed: null } } as unknown as Parameters<typeof orderNote>[0];
    expect(orderNote(facts, men, men[0], 1)).toBe("RB: your order. A goes back to automatic.");
    expect(orderNote(facts, men, men[0], 1, true)).toBe("RB: your order. Automatic goes back to best overall first.");
  });

  it("a phone starts in touch mode, before any touch", () => {
    expect([firstInputMode(true), firstInputMode(false)]).toEqual(["touch", "keys"]);
  });
});

describe("the call tiles", () => {
  it("personnel only where a choice puts players on the field; an off Kick's note leaves its rule to the tile", () => {
    const a = phoneDraft(390, 660);
    const rows = [
      { key: "1", label: "Nickel", option: "nickel", on: true },
      { key: "6", label: "Same call", option: "sameCall", on: true },
      { key: "7", label: "Earlier call", option: "earlierCall", on: true },
      { key: "T", label: "Timeout", option: "timeout", on: true, note: "3 left" },
    ];
    const menu = { request: { kind: "defenseCall" }, screens: ["defense.package"], picks: [] };
    const out = a.hh.call<{ note?: string }[]>("withPersonnel", menu, rows);
    expect(out.map((r) => r.note)).toEqual(["4 DL, 2 LB, 5 DB", undefined, undefined, "3 left"]);
    const note = (on: boolean) => a.hh.call<string>("tileNote", { key: "3", label: "Kick", option: "kick", on, ...(on ? {} : { reason: "kickNotNow" }) });
    expect(note(true)).toContain("Only on 4th down");
    expect(note(false)).toBe("Punt it away or try a field goal.");
  });
});

describe("the draft room", () => {
  it("the bar's Target button keeps its word and its diamond's room, and is pressed on a target (M4)", () => {
    const a = phoneDraft(390, 660);
    const btn = (): FakeEl => a.frame().querySelectorAll(".room-actions button")[1] as FakeEl;
    const seen = (): unknown[] => [btn().getAttribute("aria-label"), btn().textContent.endsWith("Target"), btn().getAttribute("aria-pressed"), btn().querySelector(".diamond")?.has("none")];
    expect(seen()).toEqual(["Target", true, "false", true]);
    a.key("t");
    expect(seen()).toEqual(["Target", true, "true", false]);
    a.key("t");
    expect(seen()).toEqual(["Target", true, "false", true]);
  });

  it("at 150% text and up, upright, the lines come after the board", () => {
    const a = phoneDraft(390, 660);
    const order = (textSize: number): string[] => {
      (a.app["settings"] as Record<string, unknown>)["textSize"] = textSize;
      return a.frame().elements.map((x) => (x.querySelector(".draft-digest") !== null || x.querySelector(".draft-next") !== null ? "lines" : x.querySelector(".board-table") !== null ? "board" : "")).filter((x) => x !== "");
    };
    expect(order(125)).toEqual(["lines", "board"]);
    expect(order(150)).toEqual(["board", "lines"]);
  });
});

describe("the tables", () => {
  beforeAll(() => {
    installFakeDom(390, 660);
    (globalThis as Record<string, unknown>)["getComputedStyle"] = () => ({ paddingLeft: "0px", paddingRight: "0px" });
  });
  const p = (id: string) => ({ id, name: `Al ${id}`, position: "QB", number: 1, overall: 70, ratings: {}, skills: {} });
  const trade = (o: object): FakeEl => el(tradeTable([{ p: p("one"), depth: "Starter", inOffer: true }, { p: p("two"), depth: "2nd", inOffer: false }] as unknown as Parameters<typeof tradeTable>[0], { side: "user", sel: 0, label: "x", onRow: () => undefined, ...o }));
  const heads = (t: FakeEl): string[] => (t.querySelectorAll("tr")[0] as FakeEl).elements.map((x) => x.textContent);

  it("trades: no Depth upright, and In on every line, heard as In the offer only on the offered ones", () => {
    const t = trade({ phone: true, short: true });
    expect(heads(t)).not.toContain("Depth");
    expect(t.querySelectorAll(".offer-in").map((x) => [x.textContent, x.classList.contains("none")])).toEqual([["In", false], ["In", true]]);
    expect(t.querySelectorAll(".sr-only").map((x) => x.textContent)).toEqual(["In the offer"]);
    expect(heads(trade({}))).toContain("Depth");
  });

  it("trades upright: a man who is out says so under his name, since there is no Depth", () => {
    const t = el(tradeTable([{ p: p("one"), depth: "Out 3 games", inOffer: false, hurt: true }, { p: p("two"), depth: "1st", inOffer: false }] as unknown as Parameters<typeof tradeTable>[0], { side: "user", sel: 0, label: "x", phone: true, short: true, onRow: () => undefined }));
    expect(t.querySelectorAll(".trade-hurt").map((x) => x.textContent)).toEqual(["Out 3 games"]);
  });

  it("with Snaps, columns go in order until Depth, Name, OVR and Snaps are left", () => {
    const t = new FakeEl("table");
    t.className = "franchise-roster dense roster roster-snaps";
    expect(franchiseRule(t as unknown as HTMLElement)).toMatchObject({ name: 3, drop: [10, 9, 8, 7, 6, 2], lines: [1, 4, 5] });
  });

  it("the roster's two lines keep the position, depth, name, overall and the sorted column", () => {
    const HEADS = ["Pos", "Depth", "#", "Name", "OVR", "SPD", "STR", "AGI", "AWR", "Skills"];
    const row = (tag: string, cell: string, cells: string[]): FakeEl => {
      const tr = new FakeEl(tag);
      for (const c of cells) {
        const td = new FakeEl(cell);
        td.textContent = c;
        tr.append(td);
      }
      return tr;
    };
    const t = new FakeEl("table");
    t.className = "franchise-roster dense";
    t.setAttribute("data-sorted", "6");
    const thead = new FakeEl("thead");
    const tbody = new FakeEl("tbody");
    thead.append(row("tr", "th", HEADS));
    tbody.append(row("tr", "td", HEADS));
    t.append(thead, tbody);
    fitFranchiseTable(t as unknown as HTMLElement, franchiseRule(t as unknown as HTMLElement) as DenseRule, true);
    const cells = (tbody.elements[0] as FakeEl).elements;
    expect(cells.filter((c) => !c.classList.contains("line-off")).map((c) => c.textContent)).toEqual(["Pos", "Depth", "Name", "OVR", "STR"]);
  });
});
