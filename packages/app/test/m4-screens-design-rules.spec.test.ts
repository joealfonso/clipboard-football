// DESIGN.md "Franchise screens (menu mode)" (A1 to A10, from the M4 art-director gate, 2bda264),
// checked headlessly from DESIGN.md's wording: one gold cursor per franchise list screen with the
// other choices as legend key hints that still act (A1), the tab strip on one line (A3), the draft
// bug's capped bar scale (A6), the draft room fit thresholds (720 and 820 px, scaled), and the
// franchise player card's header as a team plate. Layout itself (wrapping, pixel fit) needs a browser.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AvailablePlayer, DraftView } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import * as D from "../src/ui/draftRoom";
import { teamSlot } from "../src/ui/franchiseMenu";
import type { ScreenModel } from "../src/ui/screens";
import { DASHBOARD, darkTier, teamInk } from "../src/ui/tokens";
import { ClickPicker } from "../src/ui/click";
import { FakeEl, MOTION, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
const CSS = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

installFakeDom();

type Top = { id: string } & Record<string, unknown>;

function roomApp(o: { reduced?: boolean; textSize?: 100 | 125 | 150 | 200 } = {}) {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: { ...(o.reduced === false ? { reducedMotion: "off" } : {}), ...(o.textSize === undefined ? {} : { textSize: o.textSize }) } });
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  const fs = new FranchiseSession(prepared, (m) => hh.call("onWorker", structuredClone(m)));
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: { send: (m: ToWorker) => (m.t === "franchise" ? queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req }) : undefined) },
    storage: false,
    hasSave: false,
    checking: false,
    render: () => undefined,
    renderStatus: () => undefined,
    screenTrail: { open: () => undefined, close: () => 0 },
    reducedQuery: { matches: o.reduced !== false },
    animator: { stop: () => undefined, resume: () => undefined },
  });
  const pump = (): void => {
    for (let n = 0; queue.length > 0 && n < 10_000; n++) {
      const q = queue.shift() as { id?: number; req: FranchiseRequest };
      fs.handle(structuredClone(q.req), q.id);
    }
  };
  const top = (): Top => (hh.app["stack"] as Top[]).at(-1) as Top;
  const key = (k: string): void => {
    hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    pump();
  };
  /** What a click on a legend button does: the app's pointer path picks the button's data-key. */
  const click = (b: FakeEl | undefined): void => {
    const k = b?.getAttribute("data-key");
    if (k === null || k === undefined) throw new Error("no legend button");
    hh.call("pick", k);
    pump();
  };
  const frame = (): FakeEl => hh.call<FakeEl>("menuFrame");
  const model = (): ScreenModel => hh.call<ScreenModel>("screenModel");
  const room = (): Record<string, unknown> & { view: DraftView } => (hh.app as unknown as { fr: { room: Record<string, unknown> & { view: DraftView } } }).fr.room;
  return { hh, app: hh.app, pump, top, key, click, frame, model, room };
}
type A = ReturnType<typeof roomApp>;

function startDraft(a: A): void {
  (a.app as unknown as { fr: Record<string, unknown> }).fr["record"] = null;
  a.key("3");
  const f = a.top()["f"] as { seed: number; slot: number | "random" };
  f.seed = 2026;
  (a.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 2026 }, "setupTeams");
  a.pump();
  f.slot = 6;
  a.key("4");
  expect(a.top().id).toBe("draft");
}

/** A1 on one screen: no menu rows, exactly one selected table line (the one gold), and one legend button per choice. */
function oneCursor(a: A, where: string): FakeEl[] {
  const whole = a.frame();
  // Over the room, the overlay is the screen (the room behind it is inert).
  const f = whole.querySelector(".draft-overlay") ?? whole;
  expect(f.querySelectorAll(".rows"), `${where}: menu rows`).toHaveLength(0);
  expect(f.querySelectorAll(".row.hl"), `${where}: row highlight`).toHaveLength(0);
  const selected = f.querySelectorAll("tr").filter((tr) => tr.classes.includes("sel"));
  expect(selected, `${where}: selected lines`).toHaveLength(1);
  const legend = f.querySelectorAll(".key-legend .legend-key");
  expect(legend.map((b) => b.getAttribute("data-key")), `${where}: legend`).toEqual(a.model().rows.map((r) => r.key).filter((k) => k !== "Esc"));
  // docs/specs/m2-close-and-back.md: Close is the way out, not an Esc key in the legend.
  expect(f.querySelectorAll(".close-btn"), `${where}: Close`).toHaveLength(1);
  return legend;
}
/** Presses the screen's Close. */
const shut = (a: A): void => {
  const f = a.frame();
  (f.querySelector(".draft-overlay") ?? f).querySelector(".close-btn")?.fire("click", { detail: 0 });
};

const byKey = (legend: FakeEl[], k: string): FakeEl | undefined => legend.find((b) => b.getAttribute("data-key") === k);

describe("A1: one cursor; the screen's other choices are legend key hints that act by key and by click", () => {
  it("F4 Pick your team: Enter by key and by click picks the highlighted team; Close goes back", () => {
    for (const how of ["key", "click"] as const) {
      const a = roomApp();
      (a.app as unknown as { fr: Record<string, unknown> }).fr["record"] = null;
      a.key("3");
      const seed = (a.top()["f"] as { seed: number }).seed;
      expect(seed).toBeGreaterThan(0);
      a.pump();
      a.key("1");
      expect(a.top().id).toBe("franchiseTeam");
      a.key("ArrowDown");
      const sel = a.top()["sel"] as number;
      const f = a.top()["f"] as { teams: { id: string }[]; team: { id: string } };
      const legend = oneCursor(a, `F4 ${how}`);
      if (how === "key") a.key("Enter");
      else a.click(byKey(legend, "Enter"));
      expect(a.top().id).toBe("franchiseNew");
      expect(f.team.id).toBe(f.teams[sel]?.id);
      a.key("1");
      oneCursor(a, "F4 again");
      shut(a);
      expect(a.top().id).toBe("franchiseNew");
    }
  });

  it("F5d Compare and F9 Roster: S sorts, Enter opens the roster, 1 changes the unit, Esc and Close close, by key and by click", () => {
    for (const how of ["key", "click"] as const) {
      const a = roomApp();
      startDraft(a);
      a.key("Enter");
      a.key("c");
      expect(a.top().id).toBe("compare");
      let legend = oneCursor(a, `F5d ${how}`);
      const sort = a.top()["sort"];
      if (how === "key") a.key("s");
      else a.click(byKey(legend, "S"));
      expect(a.top()["sort"]).not.toBe(sort);
      legend = oneCursor(a, `F5d sorted ${how}`);
      if (how === "key") a.key("Enter");
      else a.click(byKey(legend, "Enter"));
      expect(a.top().id).toBe("fRoster");
      // Mid-draft a unit can be empty ("No players in this unit yet."): go to one with players.
      for (let i = 0; i < 3 && a.hh.call<unknown[]>("rosterLines", a.top()).length === 0; i++) a.key("ArrowRight");
      expect(a.hh.call<unknown[]>("rosterLines", a.top()).length).toBeGreaterThan(0);
      legend = oneCursor(a, `F9 ${how}`);
      const unit = a.top()["unit"];
      if (how === "key") a.key("1");
      else a.click(byKey(legend, "1"));
      expect(a.top()["unit"], `F9 unit ${how}`).not.toBe(unit);
      if (how === "key") a.key("Escape");
      else shut(a);
      expect(a.top().id).toBe("compare");
      if (how === "key") a.key("Escape");
      else shut(a);
      expect(a.top().id).toBe("draft");
    }
  });

  it("F5c3 Draft log: Show toggles by key and by click; one selected line", () => {
    for (const how of ["key", "click"] as const) {
      const a = roomApp();
      startDraft(a);
      a.key("Enter");
      a.key("Escape");
      a.key("3");
      expect(a.top().id).toBe("draftLog");
      const legend = oneCursor(a, `F5c3 ${how}`);
      expect(a.model().rows[0]?.note).toBe("All picks");
      if (how === "key") a.key("1");
      else a.click(byKey(legend, "1"));
      expect(a.model().rows[0]?.note).toBe("My picks");
      oneCursor(a, `F5c3 mine ${how}`);
    }
  });

  it("legend buttons are pointer targets at least 32 px tall; gold is never a tab's or a legend key's color", () => {
    const rule = (sel: string): string => {
      const m = new RegExp(`(^|\\})\\s*${sel.replace(/\./g, "\\.")}\\s*\\{([^}]*)\\}`, "m").exec(CSS);
      if (m === null) throw new Error(`no rule ${sel}`);
      return m[2] as string;
    };
    const h = /min-height:\s*(\d+)px/.exec(rule(".legend-key"));
    expect(Number(h?.[1])).toBeGreaterThanOrEqual(32);
    for (const sel of [".tab", ".tab.sel", ".tabs", ".legend-key"]) expect(rule(sel), sel).not.toMatch(/--gold|--signal/);
    expect(rule(".tab.sel")).toMatch(/background:\s*var\(--select\)/);
    expect(rule(".tab.sel")).toMatch(/font-weight:\s*700/);
  });
});

describe("A3: the tab strip is one line and never wraps; where it would, the gap goes to 0", () => {
  const rule = (sel: string): string => {
    const m = new RegExp(`(^|\\})\\s*${sel.replace(/\./g, "\\.")}\\s*\\{([^}]*)\\}`, "m").exec(CSS);
    if (m === null) throw new Error(`no rule ${sel}`);
    return m[2] as string;
  };

  it("the CSS: no wrap, 4 px apart, 0 when tight; tabs 28 px, padding 0 8 px, radius.sm, type.small 600", () => {
    expect(rule(".tabs")).toMatch(/flex-wrap:\s*nowrap/);
    expect(rule(".tabs")).toMatch(/gap:\s*4px/);
    expect(rule(".tabs.tight")).toMatch(/gap:\s*0\b/);
    const tab = rule(".tab");
    expect(tab).toMatch(/white-space:\s*nowrap/);
    expect(tab).toMatch(/padding:\s*0 8px/);
    expect(tab).toMatch(/border-radius:\s*var\(--radius-sm\)/);
    expect(tab).toMatch(/28px/);
    expect(tab).toMatch(/font-weight:\s*600/);
    expect(tab).toMatch(/13px/);
  });

  it("the room's strip is one tablist, one tab stop, and tight on a board narrower than its threshold", () => {
    const a = roomApp();
    startDraft(a);
    const f = a.frame();
    const strips = f.querySelectorAll(".tabs");
    expect(strips).toHaveLength(1);
    const strip = strips[0] as FakeEl;
    expect(strip.getAttribute("role")).toBe("tablist");
    const tabs = strip.querySelectorAll(".tab");
    expect(tabs).toHaveLength(D.DRAFT_TABS.length);
    expect(tabs.filter((t) => t.getAttribute("tabindex") === "0")).toHaveLength(1);
    // 1280 x 720 at 100%: the board is 584 px.
    const lay = D.draftLayout(1280, 720, 100, DASHBOARD);
    expect(strip.classes.includes("tight")).toBe(lay.board < DASHBOARD.tabsTightUnder);
  });
});

describe("A6: the draft bug's type uses the score bug's --bar-scale, capped at 125%", () => {
  it("the bug sets --bar-scale to min(text scale, 1.25) as the score bug does, and is 48 px tall", () => {
    const blocks = [...CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ sel: (m[1] as string).trim(), body: m[2] as string }));
    const bug = blocks.find((b) => b.sel === ".draft-bug");
    expect(bug?.body).toMatch(/--bar-scale:\s*min\(var\(--text-scale\),\s*1\.25\)/);
    expect(bug?.body).toMatch(/height:\s*48px/);
    // Every font size under the bug scales by --bar-scale, never by --text-scale.
    const under = blocks.filter((b) => /\.draft-bug\b/.test(b.sel) && /font-size/.test(b.body));
    expect(under.length).toBeGreaterThan(0);
    for (const b of under) {
      expect(b.body, b.sel).toMatch(/font-size:[^;]*var\(--bar-scale\)/);
      expect(b.body, b.sel).not.toMatch(/font-size:[^;]*--text-scale/);
    }
    // Nothing sets --bar-scale from --text-scale uncapped.
    for (const b of blocks) for (const m of b.body.matchAll(/--bar-scale:\s*([^;]+);/g)) expect(m[1] as string, b.sel).not.toMatch(/^var\(--text-scale\)\s*$/);
  });
});

describe("Draft room fit: the tracker's header under 820 px and the ticker under 720 px of window, both scaled by the text size", () => {
  it("the tokens hold the gate's values", () => {
    expect(DASHBOARD.tickerHeight).toBe(720);
    expect(DASHBOARD.trackerFullHeight).toBe(820);
  });

  it("the ticker shows at 720 and hides at 719; at 125% the line is 900", () => {
    expect(D.draftLayout(1280, 720, 100, DASHBOARD).ticker).toBe(true);
    expect(D.draftLayout(1280, 719, 100, DASHBOARD).ticker).toBe(false);
    expect(D.draftLayout(1440, 900, 125, DASHBOARD).ticker).toBe(true);
    expect(D.draftLayout(1440, 899, 125, DASHBOARD).ticker).toBe(false);
  });

  it("the tracker's header collapses under 820 (1,025 at 125%)", () => {
    expect(D.draftLayout(1440, 820, 100, DASHBOARD).compactTracker).toBe(false);
    expect(D.draftLayout(1440, 819, 100, DASHBOARD).compactTracker).toBe(true);
    expect(D.draftLayout(1920, 1025, 125, DASHBOARD).compactTracker).toBe(false);
    expect(D.draftLayout(1920, 1024, 125, DASHBOARD).compactTracker).toBe(true);
  });
});

describe("The franchise player card's header is a team plate: the team's flat fill and the tier's ring", () => {
  it("the header carries --team-fill for the player's team, the dark class by tier, and the CSS paints them", () => {
    const a = roomApp();
    startDraft(a);
    // Auto-draft to the recap (reduced motion: at once), then Roster opens the user's roster.
    a.key("Escape");
    a.key("2");
    a.key("1");
    expect(a.top().id).toBe("draftRecap");
    a.key("2");
    expect(a.top().id).toBe("fRoster");
    const teamId = a.top()["teamId"] as string;
    a.key("Enter");
    expect(a.top().id).toBe("fCard");
    const head = a.hh.call<FakeEl[]>("franchiseCardBody", a.top())[0]?.querySelector(".card-head");
    const ink = teamInk(teamSlot(teamId));
    expect(head?.classes).toContain("team-band");
    expect(head?.style["--team-fill"]).toBe(ink.fill);
    expect(head?.classes.includes("dark")).toBe(darkTier(ink.fill));
    expect(CSS).toMatch(/\.card-head\.team-band\s*\{[^}]*background:\s*var\(--team-fill\)[^}]*box-shadow:\s*inset 0 0 0 1px var\(--chip-ring-light\)/);
    expect(CSS).toMatch(/\.card-head\.team-band\.dark\s*\{[^}]*box-shadow:\s*inset 0 0 0 1px var\(--chip-ring-dark\)/);
  });
});

// ---------------------------------------------------------------- re-check after cf49c1f

/** Selected lines that draw the gold bar: a .sel line in a .roster table outside an inert subtree. */
function goldLines(root: FakeEl): FakeEl[] {
  const out: FakeEl[] = [];
  const walk = (e: FakeEl, inert: boolean): void => {
    const now = inert || e.attrs.has("inert") || e.inert;
    if (!now && e.tagName === "tr" && e.classes.includes("sel")) {
      let p: FakeEl | null = e.parentElement;
      while (p !== null && !p.classes.includes("roster")) p = p.parentElement;
      if (p !== null) out.push(e);
    }
    for (const c of e.elements) walk(c, now);
  };
  walk(root, false);
  return out;
}

describe("Accessibility: the pointer alone completes the draft flow; focus order ends with Esc Menu", () => {
  afterEach(() => vi.useRealTimers());

  it("from the main menu to F9's player card by clicks only: rows, tabs, a board line, legend buttons, the Esc Menu button", () => {
    const a = roomApp();
    const onKey = vi.fn();
    a.app["onKey"] = onKey;
    // Set by a real pointer press; none here (the harness's App has no constructor).
    a.app["pressed"] = null;
    const button = (k: string, scope?: string): FakeEl => {
      const f = a.frame();
      const root = scope === undefined ? f : f.querySelector(scope);
      const b = (root ?? f).querySelectorAll("button").find((x) => x.getAttribute("data-key") === k && !x.classes.includes("off"));
      if (b === undefined) throw new Error(`no button ${k} on ${a.top().id}`);
      return b;
    };
    (a.app as unknown as { fr: Record<string, unknown> }).fr["record"] = null;
    // The main menu's splash frame needs the menu art to build here: click its Franchise row by the row's key.
    const franchiseRow = a.model().rows.find((r) => r.label === "Franchise");
    const rowButton = new FakeEl("button");
    rowButton.setAttribute("data-key", franchiseRow?.key ?? "");
    a.click(rowButton);
    expect(a.top().id).toBe("franchiseNew");
    a.pump();
    a.click(button("4"));
    expect(a.top().id).toBe("draft");
    // A tab by click (QB), a board line by click, then the legend's Draft button.
    const tabs = a.frame().querySelectorAll(".tabs .tab");
    tabs[2]?.fire("click");
    a.pump();
    expect(D.DRAFT_TABS[a.room()["tab"] as number]).toBe("QB");
    const lines = a.frame().querySelectorAll(".board-table tbody tr");
    lines[1]?.fire("click");
    expect(a.room()["sel"]).toBe(1);
    const want = D.boardRows(a.room().view, "QB", a.room()["sort"] as string)[1] as AvailablePlayer;
    a.click(button("Enter", ".draft-legend"));
    expect(a.room().view.picks.find((e) => e.playerId === want.id)?.teamId).toBe(a.room().view.userTeam);
    a.click(button("A", ".draft-legend"));
    expect(a.room().view.userPicksMade).toBe(2);
    // The band's Esc Menu button, the menu's rows, the confirm's row.
    a.click(button("Esc", ".draft-band"));
    expect(a.top().id).toBe("draftMenu");
    a.click(button("2"));
    expect(a.top().id).toBe("draftAutoConfirm");
    a.click(button("1"));
    expect(a.top().id).toBe("draftRecap");
    a.click(button("2"));
    expect(a.top().id).toBe("fRoster");
    a.click(button("Enter"));
    expect(a.top().id).toBe("fCard");
    expect(onKey).not.toHaveBeenCalled();
  });

  it("in the Picks in beat the focus order is Skip, Pause, then Esc Menu last", () => {
    vi.useFakeTimers();
    const a = roomApp({ reduced: false });
    startDraft(a);
    vi.advanceTimersByTime(MOTION.draft.revealMaxMs);
    a.pump();
    a.key("Enter");
    expect(a.room()["beat"]).not.toBeNull();
    const keys = a.frame().querySelectorAll("button").filter((b) => b.getAttribute("tabindex") !== "-1").map((b) => b.getAttribute("data-key"));
    expect(keys).toEqual(["Space", "P", "Esc"]);
  });
});

describe("DESIGN.md Rows, Off: the dashed outline only on a highlighted off row", () => {
  it("an off row not highlighted has no outline; highlighted it has the dashed outline and no gold", () => {
    const blocks = [...CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)].map((m) => ({ sels: (m[1] as string).split(",").map((x) => x.trim()), body: m[2] as string }));
    const offOnly = blocks.filter((b) => b.sels.some((x) => /tr\.off(?!\.sel)\b/.test(x) && !/\.sel/.test(x)));
    for (const b of offOnly) expect(b.body, b.sels.join(",")).not.toMatch(/outline\s*:\s*[^;]*dashed|border[^:]*:\s*[^;]*dashed/);
    const a = roomApp();
    startDraft(a);
    const r = a.room();
    const ids = D.boardRows(r.view, "All", "overall").slice(0, 2).map((p) => p.id);
    r.view = { ...r.view, available: r.view.available.map((p) => (ids.includes(p.id) ? { ...p, legal: false, blockedBy: "positionMax" } : p)) } as DraftView;
    r["cache"] = null;
    a.key("ArrowDown");
    const rows = a.frame().querySelectorAll(".board-table tbody tr");
    expect(rows[0]?.classes).toContain("off");
    expect(rows[0]?.classes).not.toContain("sel");
    expect(rows[1]?.classes).toEqual(expect.arrayContaining(["off", "sel"]));
  });
});

describe("A8: the diamond is always with the word Target, on the board, the detail pane and the feed", () => {
  afterEach(() => vi.useRealTimers());

  it("every diamond drawn in the room sits with the word Target in its line", () => {
    vi.useFakeTimers();
    const a = roomApp({ reduced: false });
    startDraft(a);
    vi.advanceTimersByTime(MOTION.draft.revealMaxMs);
    a.pump();
    // Mark the top three as targets, highlight the first (the detail pane shows him).
    for (let i = 0; i < 3; i++) {
      a.key("t");
      a.key("ArrowDown");
    }
    a.key("Home");
    const check = (where: string): number => {
      const f = a.frame();
      const ds = f.querySelectorAll(".diamond");
      for (const d of ds) expect(d.parentElement?.textContent, where).toContain("Target");
      return ds.length;
    };
    expect(check("board")).toBeGreaterThanOrEqual(3);
    expect(a.frame().querySelector(".draft-detail")?.querySelector(".diamond"), "detail pane").not.toBeNull();
    // Draft someone else: the AI picks after may take targets, shown in the feed with the mark.
    a.key("End");
    a.key("Enter");
    if (a.room()["beat"] !== null) check("feed");
  });
});

describe("Auto-pick shows its pick before you commit, at every text size", () => {
  it("at 125%, 150% and 200% the status line names the player and A drafts that player", () => {
    for (const size of [125, 150, 200] as const) {
      const a = roomApp({ textSize: size });
      startDraft(a);
      const preview = a.room()["preview"] as { playerId: string; name: string } | null;
      expect(preview, `${size}`).not.toBeNull();
      const status = a.hh.call<string>("roomStatus");
      expect(status, `${size}`).toContain(`Auto-pick would take`);
      expect(status, `${size}`).toContain(D.shortName(preview?.name ?? ""));
      a.key("a");
      const mine = a.room().view.picks.filter((e) => e.teamId === a.room().view.userTeam);
      expect(mine.at(-1)?.playerId, `${size}`).toBe(preview?.playerId);
    }
  });
});

describe("A1 under an overlay: one gold mark on screen while F5d or F5c3 is open", () => {
  it("the room behind is inert and the only gold line is the overlay's; the CSS drops the inert room's bar", () => {
    const a = roomApp();
    startDraft(a);
    a.key("Enter");
    expect(goldLines(a.frame())).toHaveLength(1);
    for (const open of [() => a.key("c"), () => (a.key("Escape"), a.key("Escape"), a.key("3"))]) {
      open();
      expect(["compare", "draftLog"]).toContain(a.top().id);
      const f = a.frame();
      const room = f.querySelector(".draft-room");
      expect(room?.attrs.has("inert") === true || room?.inert === true, a.top().id).toBe(true);
      const gold = goldLines(f);
      expect(gold, a.top().id).toHaveLength(1);
      expect(f.querySelector(".draft-overlay")?.contains(gold[0]), a.top().id).toBe(true);
    }
    expect(CSS).toMatch(/\.draft-room\[inert\] \.roster tr\.sel > :first-child\s*\{[^}]*box-shadow:\s*none/);
  });
});

// ---------------------------------------------------------------- re-check after 3cc7f4b: mixed keyboard and pointer

describe("Accessibility: keyboard and pointer mixed; a pointer press never hands Enter to the clicked key", () => {
  const doc = (): Record<string, unknown> => (globalThis as unknown as { document: Record<string, unknown> }).document;
  afterEach(() => {
    doc()["activeElement"] = null;
    delete doc()["elementFromPoint"];
  });
  /** A pointer press on `b`, through the app's pointer path; the browser leaves focus on it anyway. */
  const press = (a: A, b: FakeEl | undefined): void => {
    if (b === undefined) throw new Error("no button");
    const label = b.querySelector(".chip-label") ?? b;
    doc()["elementFromPoint"] = () => label;
    const e = { target: label, button: 0, ctrlKey: false, metaKey: false, altKey: false, clientX: 1, clientY: 1, preventDefault: () => undefined };
    a.hh.call("onRowPointerDown", e);
    a.hh.call("onRowPointerUp", e);
    a.pump();
    doc()["activeElement"] = b;
  };
  const mount = (a: A): FakeEl => {
    const f = a.frame();
    (a.app["root"] as unknown as { menu: FakeEl }).menu.replaceChildren(f);
    return f;
  };

  it("click Esc Menu, then Enter acts on the draft menu's highlighted row (Draft log), not Esc; Tab to C, then Enter opens Compare", () => {
    const a = roomApp();
    // What the App's constructor would set: the click tracker, no row pressed.
    Object.assign(a.app, { pressed: null, clicks: new ClickPicker<unknown>() });
    startDraft(a);
    const esc = mount(a).querySelector(".draft-band .esc-menu");
    press(a, esc ?? undefined);
    expect(a.top().id).toBe("draftMenu");
    // Highlight row 3, Draft log. Enter must open it; a repeat of the clicked Esc would resume the room.
    a.key("ArrowDown");
    a.key("ArrowDown");
    expect(a.model().rows[a.app["highlight"] as number]?.label).toBe("Draft log");
    a.key("Enter");
    expect(a.top().id).toBe("draftLog");
    a.key("Escape");
    a.key("Escape");
    expect(a.top().id).toBe("draft");
    // Keyboard focus on a legend key: Tab reaches C, Enter presses it (and drafts nobody).
    const picks = a.room().view.userPicksMade;
    const f = mount(a);
    a.key("Tab");
    doc()["activeElement"] = f.querySelectorAll(".draft-legend .legend-key").find((b) => b.getAttribute("data-key") === "C");
    a.key("Enter");
    expect(a.top().id).toBe("compare");
    expect(a.room().view.userPicksMade).toBe(picks);
  });
});
