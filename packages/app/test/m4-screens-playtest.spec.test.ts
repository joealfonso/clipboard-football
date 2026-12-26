// Spec checks after the M4 playtest fixes (b809ef6), from docs/specs/m4-franchise-screens.md:
// F5 (the highlighted row is the decision, the detail pane follows it, the status line), FR5 (every
// number is the worker's field), and FR18's questions the play log can now answer: did he check his
// needs around round 10 without leaving the room, did he see his team's rank, how long the draft
// took. Harness copied from playtest-fixes.test.ts.

import { describe, expect, it, vi } from "vitest";
import type { AvailablePlayer, DraftView } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import * as D from "../src/ui/draftRoom";
import { readLog } from "../src/ui/storage";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

installFakeDom();
const store = new Map<string, string>();
(globalThis as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };

type Top = { id: string } & Record<string, unknown>;

function roomApp(o: { textSize?: 100 | 125 } = {}) {
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human, settings: o.textSize === undefined ? {} : { textSize: o.textSize } });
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
  const f = a.top()["f"] as { seed: number; team: unknown; slot: number | "random" };
  f.seed = 2026;
  f.team = null; // F3 opened on a random seed and keeps its team by name: take this league's first, the same every run.
  (a.hh.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 2026 }, "setupTeams");
  a.pump();
  f.slot = slot;
  a.key("4");
  expect(a.top().id).toBe("draft");
}

/** What the patched DOM shows for the highlight: the selected line's player id, the active descendant, the detail pane's and the status line's text. */
function shown(f: FakeEl): { sel: string[]; active: string | null; detail: string | null; status: string | null } {
  const table = f.querySelector(".board-table");
  const sel = (table?.querySelectorAll("tr") ?? []).filter((tr) => tr.classes.includes("sel")).map((tr) => tr.getAttribute("id") ?? "");
  return { sel, active: table?.getAttribute("aria-activedescendant") ?? null, detail: f.querySelector(".draft-detail")?.textContent ?? null, status: f.querySelector(".draft-status")?.textContent ?? null };
}

describe("F5 after many moves on All: the patched board, detail pane and status agree with the model and with a fresh render", () => {
  for (const size of [100, 125] as const) {
    it(`at ${size}% text`, () => {
      const a = roomApp({ textSize: size });
      startDraft(a, 1);
      const frame = a.mount();
      const moves = ["ArrowDown", "ArrowDown", "PageDown", "ArrowUp", "PageDown", "PageDown", "ArrowDown", "End", "PageUp", "ArrowUp", "Home", "ArrowDown", ...Array.from({ length: 40 }, (_, i) => (i % 5 === 4 ? "ArrowUp" : "ArrowDown"))];
      for (const k of moves) a.key(k);
      const r = a.room();
      const rows = D.boardRows(r.view, "All", (r as unknown as { sort: string }).sort);
      const p = rows[r.sel] as AvailablePlayer;
      expect(r.sel).toBeGreaterThan(20);
      const patched = shown(frame);
      expect(patched.sel).toEqual([`board-${p.id}`]);
      expect(patched.active).toBe(`board-${p.id}`);
      const status = a.hh.call<string>("roomStatus");
      if (patched.detail !== null) {
        expect(patched.detail).toContain(p.name);
        expect(patched.detail).toContain(String(p.overall));
      }
      if (size === 125) {
        // No detail pane: the highlighted player's position skills take the status line's place (fit step 1) or a skills line.
        const skills = frame.querySelector(".draft-skills")?.textContent ?? status;
        const weights = (a.hh.app["templates"] as { overallWeights: Readonly<Record<string, Readonly<Record<string, number>>>> }).overallWeights;
        expect(skills).toBe(D.positionSkills(p.position, weights).map((k) => `${D.ratingLabel(k)} ${p.skills[k] ?? ""}`).join(", "));
      }
      // A fresh full render of the same state draws the same highlight, pane and status.
      const fresh = shown(a.hh.call<FakeEl>("menuFrame"));
      expect(fresh.sel).toEqual(patched.sel);
      expect(fresh.active).toBe(patched.active);
      expect(fresh.detail).toBe(patched.detail);
      if (patched.status !== null && patched.status !== "") expect(patched.status).toBe(status);
    });
  }
});

describe("FR18: the questions the play log can now answer", () => {
  it("needs check at round 10 (Compare and a roster opened then, with the round); rank seen on the recap equals the shown rank; active time recorded", () => {
    store.clear();
    const a = roomApp();
    startDraft(a, 1);
    // Auto-pick to round 10.
    for (let n = 0; n < 20 && (a.room().view.round as number) < 10; n++) a.key("a");
    expect(a.room().view.round).toBe(10);
    a.key("c");
    expect(a.top().id).toBe("compare");
    a.key("Enter");
    expect(a.top().id).toBe("fRoster");
    const team = a.top()["teamId"];
    a.key("Escape");
    a.key("Escape");
    expect(a.top().id).toBe("draft");
    // Hand the rest off and land on the recap.
    a.key("Escape");
    a.key("2");
    a.key("1");
    expect(a.top().id).toBe("draftRecap");
    const l = readLog();
    const d = l?.drafts?.at(-1);
    // "whether he could say what his team needed at round 10 without leaving the room"
    const at10 = (d?.views ?? []).filter((x) => x.round === 10);
    expect(at10.map((x) => x.what)).toEqual(expect.arrayContaining(["compare", "roster"]));
    expect(at10.find((x) => x.what === "roster")?.teamId).toBe(team);
    // "whether he notices his auto-drafted team ranks near the top": the rank the recap showed.
    const v = a.room().view;
    const mine = v.summaries.find((s) => s.teamId === v.userTeam);
    const seen = (l?.rankViews ?? []).filter((x) => x.screen === "recap").at(-1);
    expect(seen?.rank).toBe(mine?.ranks.team);
    expect(seen?.phase).not.toBe("draft");
    // "draft time": active time is a number, and the draft's start and end stamps are there.
    expect(typeof d?.activeMs).toBe("number");
    expect(typeof d?.startedAt).toBe("string");
    expect(typeof d?.endedAt).toBe("string");
    expect(Date.parse(d?.endedAt ?? "") >= Date.parse(d?.startedAt ?? "")).toBe(true);
  });
});
