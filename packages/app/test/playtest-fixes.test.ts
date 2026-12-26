// Playtest fixes on the franchise screens (2026-12-07): the board's highlight moves without a rebuild
// (the All tab's ~1,800 rows), announcements don't outlive their screen, F11's one-game wording, and
// FR18's draft questions the log could not answer (Compare and roster opens by round, rank exposure,
// active draft time).

import { describe, expect, it, vi } from "vitest";
import type { DraftView } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import * as SE from "../src/ui/season";
import { DRAFT_IDLE_MS, bumpLog, readLog } from "../src/ui/storage";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

installFakeDom();
const store = new Map<string, string>();
(globalThis as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };

type Top = { id: string } & Record<string, unknown>;

function roomApp() {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: {} });
  const queue: { id?: number; req: FranchiseRequest }[] = [];
  let renders = 0;
  const fs = new FranchiseSession(prepared, (m) => hh.call("onWorker", structuredClone(m)));
  Object.assign(hh.app, {
    game: null,
    stack: [{ id: "title" }],
    client: { send: (m: ToWorker) => (m.t === "franchise" ? queue.push({ ...(m.id === undefined ? {} : { id: m.id }), req: m.req }) : undefined) },
    storage: false,
    hasSave: false,
    checking: false,
    render: () => void renders++,
    renderStatus: () => undefined,
    screenTrail: { open: () => undefined, close: () => 0 },
    reducedQuery: { matches: true },
    animator: { stop: () => undefined, resume: () => undefined },
  });
  const pump = (): void => {
    for (let n = 0; queue.length > 0 && n < 100_000; n++) {
      const q = queue.shift() as { id?: number; req: FranchiseRequest };
      fs.handle(structuredClone(q.req), q.id);
    }
  };
  const top = (): Top => (hh.app["stack"] as Top[]).at(-1) as Top;
  const key = (k: string): void => {
    hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    pump();
  };
  const menu = (hh.app as unknown as { root: { menu: FakeEl; live: FakeEl } }).root.menu;
  const live = (hh.app as unknown as { root: { live: FakeEl } }).root.live;
  const mount = (): FakeEl => {
    const f = hh.call<FakeEl>("menuFrame");
    menu.replaceChildren(f);
    return f;
  };
  const room = (): Record<string, unknown> & { view: DraftView; sel: number } => (hh.app as unknown as { fr: { room: Record<string, unknown> & { view: DraftView; sel: number } } }).fr.room;
  return { hh, pump, top, key, menu, live, mount, room, renders: () => renders };
}

/** A new franchise for seed 2026 from the user's slot `slot`; the draft room opens. */
function startDraft(a: ReturnType<typeof roomApp>, slot: number): void {
  (a.hh.app as unknown as { fr: Record<string, unknown> }).fr["record"] = null;
  a.key("3");
  const f = a.top()["f"] as { seed: number; slot: number | "random" };
  f.seed = 2026;
  (a.hh.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 2026 }, "setupTeams");
  a.pump();
  f.slot = slot;
  a.key("4");
  expect(a.top().id).toBe("draft");
}

describe("the board's highlight moves without a rebuild (playtest: ~200 ms a Down on All)", () => {
  it("Down on the All tab patches two lines and the detail pane in place: no render, the same table, nothing rebuilt", () => {
    const a = roomApp();
    startDraft(a, 1);
    const v = a.room().view;
    expect(v.userOnClock).toBe(true);
    const frame = a.mount();
    const table = frame.querySelector(".board-table") as FakeEl;
    const lines = table.querySelectorAll("tr").filter((tr) => tr.getAttribute("id")?.startsWith("board-") === true);
    // Revision 3: All leaves kickers and punters out.
    expect(lines.length).toBe(v.available.filter((p) => p.position !== "K" && p.position !== "P").length);
    const before = a.renders();
    a.key("ArrowDown");
    a.key("ArrowDown");
    expect(a.room().sel).toBe(2);
    expect(a.renders()).toBe(before);
    expect(a.menu.elements[0]).toBe(frame);
    expect(frame.querySelector(".board-table")).toBe(table);
    expect(lines.filter((tr) => tr.classList.contains("sel")).map((tr) => lines.indexOf(tr))).toEqual([2]);
    expect(lines[2]?.getAttribute("aria-selected")).toBe("true");
    expect(lines[0]?.getAttribute("aria-selected")).toBe("false");
    const p = v.available.filter((x) => x.position !== "K" && x.position !== "P")[2] as { id: string; name: string };
    expect(table.getAttribute("aria-activedescendant")).toBe(`board-${p.id}`);
    const detail = frame.querySelector(".draft-detail");
    if (detail !== null) expect(detail.textContent).toContain(p.name);
    // Off the live board (another screen on top, nothing mounted): the full render path as before.
    a.menu.replaceChildren();
    a.key("ArrowDown");
    expect(a.renders()).toBe(before + 1);
  });
});

describe("announcements belong to their screen; F11's one-game wording", () => {
  it("'Draft complete.' is cleared once another screen is up", () => {
    const a = roomApp();
    startDraft(a, 6);
    a.key("Escape");
    a.key("2");
    a.key("1");
    expect(a.top().id).toBe("draftRecap");
    // Revision 3: after auto-draft the announcement carries the recap's line.
    // Revision 3: after auto-draft the announcement carries the recap's line (startDraft made no pick by hand: all 53).
    const done = "Draft complete. 53 of your picks were auto-drafted.";
    expect(a.live.textContent).toBe(done);
    a.hh.call("clearStaleLive");
    expect(a.live.textContent).toBe(done);
    a.key("1");
    // Start the season offers Pick your guy, once (docs/specs/m5-your-guy-design.md); Esc is Not now.
    expect(a.top().id).toBe("pickGuy");
    a.key("Escape");
    expect(a.top().id).toBe("hub");
    a.hh.call("clearStaleLive");
    expect(a.live.textContent).toBe("");
    // And it doesn't come back on the screens after (League, the hub again).
    a.key("4");
    a.hh.call("clearStaleLive");
    expect(a.live.textContent).not.toContain("Draft complete.");
  });

  it("the play that ends the game or the half stays announced on Final and Halftime (screens the app opens in the same turn)", () => {
    const a = roomApp();
    const stack = a.hh.app["stack"] as Top[];
    for (const next of [{ id: "end" }, { id: "halftime", done: () => undefined }]) {
      stack.splice(0, stack.length, { id: "game" });
      a.hh.call("pick", "9");
      // onStep: the last play is announced, then the app pushes Final (or waits on Halftime) and renders.
      a.hh.call("say", "Touchdown. Comets 24, Herons 21.");
      stack.push(next);
      a.hh.call("clearStaleLive");
      expect(a.live.textContent, next.id).toBe("Touchdown. Comets 24, Herons 21.");
      // Still there on a later render of the same screen; gone once a later choice opens another screen.
      a.hh.call("clearStaleLive");
      expect(a.live.textContent, next.id).toBe("Touchdown. Comets 24, Herons 21.");
      a.hh.call("nextTurn");
      stack.push({ id: "pause" });
      a.hh.call("clearStaleLive");
      expect(a.live.textContent, next.id).toBe("");
    }
  });

  it("one game: 'The game is final.'; more: 'All 16 games are final.'", () => {
    expect(SE.progressText(1, 1)).toBe("The game is final.");
    expect(SE.progressText(16, 16)).toBe("All 16 games are final.");
    expect(SE.progressText(0, 1)).toBe("Simulating: 0 of 1 game");
  });
});

describe("FR18: what the draft log can now answer", () => {
  it("Compare and roster opens during the draft with the round; rank exposure on the recap, roster, Compare and League Teams; active time", () => {
    store.clear();
    const a = roomApp();
    startDraft(a, 1);
    const round = a.room().view.round as number;
    a.key("c");
    expect(a.top().id).toBe("compare");
    a.key("Escape");
    // The draft's active time: inputs 10 s apart count; a 5 minute gap counts DRAFT_IDLE_MS; hidden time none.
    const act = (hidden: boolean, now: number): void => a.hh.call("draftActivity", hidden, now);
    const clock = (a.hh.app as unknown as { draftClock: () => { last: number | null; pending: number } }).draftClock.call(a.hh.app);
    clock.last = null;
    clock.pending = 0;
    act(false, 1_000);
    act(false, 11_000);
    act(false, 311_000);
    act(true, 312_000);
    act(false, 900_000);
    act(false, 901_000);
    a.hh.call("flushDraftClock", a.room().view);
    a.key("Escape");
    a.key("2");
    a.key("1");
    expect(a.top().id).toBe("draftRecap");
    a.key("2");
    expect(a.top().id).toBe("fRoster");
    a.key("Escape");
    a.key("3");
    expect(a.top().id).toBe("league");
    const l = readLog();
    const d = l?.drafts?.at(-1);
    expect(d?.views?.[0]).toMatchObject({ what: "compare", round });
    // 10 s, the idle cap for the 5 minute gap, 1 s before hiding, 1 s after the page came back (plus the keys' own few ms).
    expect(d?.activeMs ?? 0).toBeGreaterThanOrEqual(10_000 + DRAFT_IDLE_MS + 1_000 + 1_000);
    expect(d?.activeMs ?? 0).toBeLessThan(10_000 + DRAFT_IDLE_MS + 1_000 + 1_000 + 60_000);
    const screens = (l?.rankViews ?? []).map((r) => r.screen);
    expect(screens).toEqual(expect.arrayContaining(["compare", "recap", "roster", "leagueTeams"]));
    expect(l?.rankViews?.find((r) => r.screen === "compare")).toMatchObject({ phase: "draft", seed: 2026 });
    // Before his first pick his team has no average, so no rank is logged; the recap shows one.
    expect(l?.rankViews?.find((r) => r.screen === "compare")?.rank).toBeUndefined();
    expect(typeof l?.rankViews?.find((r) => r.screen === "recap")?.rank).toBe("number");
  });
});

describe("FR18: the log stays bounded", () => {
  it("a draft's views keep the last 500", () => {
    store.clear();
    bumpLog((l) => (l.drafts = [{ seed: 1, userTeam: "T01", startedAt: "x", picks: [], views: Array.from({ length: 510 }, (_, i) => ({ what: "compare" as const, round: i, at: "x" })) }]));
    const v = readLog()?.drafts?.[0]?.views ?? [];
    expect(v).toHaveLength(500);
    expect(v[0]?.round).toBe(10);
  });
});
