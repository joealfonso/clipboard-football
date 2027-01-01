// Phone layout spec (docs/specs/m2-phone-layout.md), chunk 6: the franchise screens on phones. The
// table rules (PH30), the draft room's phone form and the CSS's scope. Engineer's focused tests; the
// fake DOM measures nothing, so real widths and heights are checked in the browser, not here.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import { ClickPicker } from "../src/ui/click";
import { FRANCHISE_TABLES, fitFranchiseTable, franchiseRule, type DenseRule } from "../src/ui/denseTable";
import { emptyBoardText, extraGuard } from "../src/ui/draftRoom";
import { faceoffBand, type FaceoffTeam } from "../src/ui/faceoff";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });

const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
const chunk6 = css.slice(css.lastIndexOf("/*", css.indexOf("phone franchise screens (chunk 6)")));
const el = (x: FakeEl): HTMLElement => x as unknown as HTMLElement;

/** A table whose columns are 50 px each while shown, in a box `avail` px wide. */
function table(cls: string, heads: string[], rows: string[][], avail: number): FakeEl {
  const make = (tag: string, cells: string[], cell: string): FakeEl => {
    const tr = new FakeEl(tag);
    for (const c of cells) {
      const td = new FakeEl(cell);
      td.textContent = c;
      tr.append(td);
    }
    return tr;
  };
  const t = new FakeEl("table");
  t.className = cls;
  const thead = new FakeEl("thead");
  const tbody = new FakeEl("tbody");
  thead.append(make("tr", heads, "th"));
  for (const r of rows) tbody.append(make("tr", r, "td"));
  t.append(thead, tbody);
  const box = new FakeEl("div");
  Object.assign(box, { clientWidth: avail });
  box.append(t);
  const width = (): number => 50 * (thead.elements[0] as FakeEl).elements.filter((c) => !c.classList.contains("drop")).length;
  for (const k of ["offsetWidth", "scrollWidth", "clientWidth"]) Object.defineProperty(t, k, { get: width });
  return t;
}
const shown = (t: FakeEl): string[] => (t.querySelectorAll("tr")[0] as FakeEl).elements.filter((c) => !c.classList.contains("drop")).map((c) => c.textContent);

describe("PH30: the franchise tables on a phone never scroll sideways", () => {
  beforeAll(() => {
    (globalThis as Record<string, unknown>)["getComputedStyle"] = () => ({ paddingLeft: "0px", paddingRight: "0px" });
  });
  const HEADS = ["#", "Team", "Rec", "Avg", "Off", "Def", "ST"];
  const ROW = ["1", "Cyclones", "5-0", "64.9", "65.1", "63.1", "78.5"];

  it("no rule ever drops the name, and each table's rule is found by its class", () => {
    for (const [cls, rule] of FRANCHISE_TABLES) {
      expect(rule.drop ?? [], cls).not.toContain(rule.name);
      expect(franchiseRule(el(table(`${cls} dense`, HEADS, [], 999)))).toBe(rule);
    }
    expect(franchiseRule(el(table("box dense", HEADS, [], 999)))).toBeNull();
  });

  it("all of it, then columns in the rule's order but never the sorted one, then two lines a row with every column back", () => {
    const fit = (avail: number, sorted?: number): [string, string[]] => {
      const t = table("teams-table", HEADS, [ROW], avail);
      if (sorted !== undefined) t.setAttribute("data-sorted", String(sorted));
      return [fitFranchiseTable(el(t), franchiseRule(el(t)) as DenseRule, false), shown(t)];
    };
    expect(fit(350)).toEqual(["full", HEADS]);
    expect(fit(250)).toEqual(["dropped", ["#", "Team", "Rec", "Avg", "Off"]]);
    expect(fit(250, 5)).toEqual(["dropped", ["#", "Team", "Rec", "Avg", "Def"]]);
    expect(fit(100)).toEqual(["lines", HEADS]);
  });

  it("two lines: the place and the name lead, the rest carry their heading, an empty cell is left out; a wider window takes it all back", () => {
    const t = table("teams-table", HEADS, [["1", "Cyclones", "", "64.9", "65.1", "63.1", "78.5"]], 350);
    const rule = franchiseRule(el(t)) as DenseRule;
    expect(fitFranchiseTable(el(t), rule, true)).toBe("lines");
    const cells = (t.querySelectorAll("tr")[1] as FakeEl).elements;
    expect(cells.map((c) => c.getAttribute("data-label"))).toEqual([null, null, null, "Avg", "Off", "Def", "ST"]);
    expect([cells[0]?.classes, cells[1]?.classes, cells[2]?.classes]).toEqual([["line-lead"], ["line-name"], ["line-empty"]]);
    expect(fitFranchiseTable(el(t), rule, false)).toBe("full");
    expect(t.classList.contains("lines")).toBe(false);
  });

  it("a game's two lines are its two teams", () => {
    const t = table("week-table", ["Away", "", "Home", "", ""], [["Owls", "7", "Stags", "21", "Final"]], 100);
    expect(fitFranchiseTable(el(t), franchiseRule(el(t)) as DenseRule, false)).toBe("lines");
    expect(t.classList.contains("game")).toBe(true);
  });
});

describe("words in touch mode name what to tap, not a key", () => {
  it("the draft guard and the empty Targets tab", () => {
    const rule = { position: "TE", count: 4, target: 4 } as const;
    expect(extraGuard(rule)).toBe("You have 4 of 4 tight ends. Enter again to draft a 5th.");
    expect(extraGuard(rule, true)).toBe("You have 4 of 4 tight ends. Tap Draft again to draft a 5th.");
    expect(emptyBoardText("Targets", false, true)).not.toMatch(/Press/);
  });
});

describe("a face-off's record on a phone stays on one line (R21: a city wraps at spaces)", () => {
  it("the record is its own span, the words unchanged; without it the city is one text", () => {
    installFakeDom(390, 660);
    const t: FaceoffTeam = { fill: "#000", ring: "#fff", place: "Highmoor 2-2-1", nickname: "Stags" };
    const city = (x: FaceoffTeam): FakeEl => (faceoffBand({ away: x, home: t }, { you: "home" }) as unknown as FakeEl).querySelector(".fo-city") as FakeEl;
    expect(city({ ...t, record: "2-2-1" }).textContent).toBe("Highmoor 2-2-1");
    expect(city({ ...t, record: "2-2-1" }).querySelector(".fo-record")?.textContent).toBe("2-2-1");
    expect(city(t).elements).toHaveLength(0);
  });
});

describe("the draft room on a phone (Every screen, Draft room)", () => {
  type Any = Record<string, unknown>;
  let a: ReturnType<typeof draft>;
  /** A franchise in its draft room, the App on a phone of this size in touch mode. */
  function draft(w: number, hgt: number) {
    installFakeDom(w, hgt);
    (globalThis as Any)["document"] = { ...(globalThis as unknown as { document: object }).document, documentElement: new FakeEl("html") };
    (globalThis as Any)["getComputedStyle"] = () => ({ paddingTop: "0px", paddingRight: "0px", paddingBottom: "0px", paddingLeft: "0px" });
    const g = simGame(1, "away");
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const app = hh.app as unknown as Any & { fr: { room: Any; record: unknown } };
    const queue: { id?: number; req: FranchiseRequest }[] = [];
    const fs = new FranchiseSession(prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64)), (m) => hh.call("onWorker", structuredClone(m)));
    const small = new FakeEl("div");
    small.append(new FakeEl("p"));
    Object.assign(app, {
      game: null,
      stack: [{ id: "title" }],
      client: { send: (m: ToWorker) => (m.t === "franchise" ? queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req }) : 0) },
      storage: false,
      hasSave: false,
      checking: false,
      render: () => undefined,
      renderStatus: () => undefined,
      screenTrail: { open: () => undefined, close: () => 0 },
      insetProbe: undefined,
      animator: { redraw: () => undefined, cameraY: () => 0 },
      inputMode: "touch",
      pressed: null,
    });
    (app["root"] as Any)["small"] = small;
    hh.call("onResize");
    const pump = (): void => {
      for (let q = queue.shift(); q !== undefined; q = queue.shift()) fs.handle(structuredClone(q.req), q.id);
    };
    const key = (k: string): void => {
      hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
      pump();
    };
    app.fr.record = null;
    key("3");
    const f = ((app["stack"] as Any[]).at(-1) as { f: Any }).f;
    f["seed"] = 2026;
    hh.call("frSend", { op: "teams", seed: 2026 }, "setupTeams");
    pump();
    f["slot"] = 6;
    key("4");
    const frame = (): FakeEl => hh.call<FakeEl>("draftFrame", (app["stack"] as Any[]).at(-1));
    return { hh, app, pump, frame, room: () => app.fr.room as Any & { sel: number; tab?: string; detailUp?: boolean } };
  }
  const labels = (f: FakeEl, sel: string): string[] => (f.querySelector(sel) as FakeEl).querySelectorAll("button").map((b) => b.querySelector(".chip-label")?.textContent ?? "");

  beforeAll(() => {
    a = draft(390, 660);
  });

  it("the bug with Compare and Menu, Position as one control, the sort line, and a bar that acts on the player and names him", () => {
    const f = a.frame();
    expect(f.classList.contains("phone-room")).toBe(true);
    expect(labels(f, ".draft-band")).toEqual(["Compare", "Menu"]);
    expect(f.querySelector(".room-position")?.textContent).toBe("Position: All");
    expect(f.querySelector(".room-sort")?.textContent).toBe("Sort: Overall");
    const first = f.querySelectorAll(".name")[1] as FakeEl;
    expect(labels(f, ".room-actions")).toEqual([`Draft ${first.textContent}`, "Target", "Auto-pick"]);
    expect(f.querySelector(".draft-tabs")).toBeNull();
  });

  it("Next and Previous step the position", () => {
    const step = (i: number): void => (a.frame().querySelectorAll(".room-step")[i] as FakeEl).fire("click");
    step(1);
    expect(a.frame().querySelector(".room-position")?.textContent).toBe("Position: Targets 0");
    expect(a.frame().querySelector(".board-empty")?.textContent).toBe("No targets yet. Tap a player, then Target, to mark him.");
    step(0);
    expect(a.frame().querySelector(".room-position")?.textContent).toBe("Position: All");
  });

  it("a tap on a row selects him and brings up his sheet, a second tap puts it away, and neither drafts", () => {
    const picks = (a.room()["view"] as { picks: unknown[] }).picks.length;
    a.hh.call("roomPoint", 2, null);
    a.pump();
    expect(a.room().sel).toBe(2);
    expect(a.frame().querySelector(".room-detail")).not.toBeNull();
    a.hh.call("roomPoint", 2, null);
    a.pump();
    expect(a.frame().querySelector(".room-detail")).toBeNull();
    a.hh.call("roomPoint", 1, null);
    expect(a.frame().querySelector(".room-detail")).not.toBeNull();
    // docs/specs/m2-close-and-back.md: the sheet's own Close is the one Close button.
    ((a.frame().querySelector(".room-detail") as FakeEl).querySelector(".close-btn") as FakeEl).fire("click");
    expect(a.frame().querySelector(".room-detail")).toBeNull();
    expect((a.room()["view"] as { picks: unknown[] }).picks).toHaveLength(picks);
  });
});

describe("a tap that picks a row does nothing else", () => {
  it("the browser's click for the same press stops there; a keyboard's click, and the next press's, pass", () => {
    installFakeDom(390, 660);
    const g = simGame(1, "away");
    const hh = appHarness({ matchup: g.matchup, human: g.human });
    const picked: string[] = [];
    let under: string | null = "1";
    Object.assign(hh.app, { rowKeyAt: () => under, clickScreen: () => "s", tileAt: () => null, splashScreen: () => false, releaseTile: () => undefined, pick: (k: string) => picked.push(k), animating: false, clicks: new ClickPicker<unknown>() });
    const press = (): void => {
      hh.call("onRowPointerDown", { target: null, button: 0, pointerType: "touch", preventDefault: () => undefined });
      hh.call("onRowPointerUp", { target: null, button: 0, pointerType: "touch" });
    };
    const stopped = (detail: number): boolean => {
      let hit = false;
      hh.call("onRowClick", { detail, stopPropagation: () => (hit = true) });
      return hit;
    };
    press();
    expect(picked).toEqual(["1"]);
    expect(stopped(1)).toBe(true);
    expect(stopped(0)).toBe(false);
    under = null;
    press();
    expect(picked).toEqual(["1"]);
    expect(stopped(1)).toBe(false);
  });
});

describe("chunk 6 CSS", () => {
  it("44 px rows and buttons in touch mode, no sideways scroll, a visible line under each two-line row", () => {
    expect(chunk6).toMatch(/\.input-touch table\.dense:not\(\.lines\) tbody tr:not\(\.group\) \{\s*height: max\(44px/);
    expect(chunk6).toMatch(/\.main-menu \.legend-key \{\s*min-height: 44px;\s*min-width: 44px;/);
    expect(chunk6).not.toMatch(/overflow-x:\s*(auto|scroll)/);
    expect(chunk6).toMatch(/env\(|--safe-bottom/);
  });
});
