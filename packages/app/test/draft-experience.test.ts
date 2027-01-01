// Tests for the pro-league draft experience upgrades: starter/backup progress tracking,
// positional starter vs backup counts, player caliber tiers, roster impact lines, backup-phase
// prompts, and the always-accessible Needs & Roster drawer on phones and narrow/short frames.

import { describe, expect, it, vi } from "vitest";
import type { AvailablePlayer, DraftView, PositionSummary, TeamSummary } from "@clipboard-football/shared";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseRequest, ToWorker } from "../src/engine/protocol";
import * as D from "../src/ui/draftRoom";
import { detailPane, needsSummaryBar, tracker } from "../src/ui/draftDom";
import * as S from "../src/ui/screens";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { phoneDraft } from "./phone-draft-support";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 120_000 });

installFakeDom();

const data = loadFranchise();
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));

describe("pro-league draft helpers: tiers, starter/backup progress, roster impact, backup phase", () => {
  it("playerTier maps Madden-style pro overalls into clear caliber tiers", () => {
    expect(D.playerTier(99)).toBe("Superstar");
    expect(D.playerTier(92)).toBe("Superstar");
    expect(D.playerTier(91)).toBe("Pro Bowler");
    expect(D.playerTier(85)).toBe("Pro Bowler");
    expect(D.playerTier(84)).toBe("Starter");
    expect(D.playerTier(76)).toBe("Starter");
    expect(D.playerTier(75)).toBe("Backup");
    expect(D.playerTier(67)).toBe("Backup");
    expect(D.playerTier(66)).toBe("Depth");
    expect(D.playerTier(54)).toBe("Depth");
  });

  it("positionNeeds and rosterProgress separate starters from backups across all 11 positions", () => {
    const pos = (p: PositionSummary["position"], min: number, target: number, overalls: number[]): PositionSummary => ({
      position: p,
      players: overalls.map((o, i) => ({ id: `${p}${i}`, name: `Player ${i}`, position: p, number: null, overall: o, ratings: { speed: o, strength: o, agility: o, awareness: o }, skills: {} })),
      count: overalls.length,
      min,
      target,
      max: target + 2,
      neededToStart: Math.max(0, min - overalls.length),
      neededToTarget: Math.max(0, target - overalls.length),
      startersAverage: overalls.length === 0 ? null : Math.round((overalls.slice(0, min).reduce((a, b) => a + b, 0) / Math.min(min, overalls.length)) * 10) / 10,
    });
    const qb = pos("QB", 1, 3, [94, 74]);
    expect(D.positionNeeds(qb)).toEqual({ startersFilled: 1, startersTotal: 1, startersOpen: 0, backupsFilled: 1, backupsTotal: 2, backupsOpen: 1, backupAverage: 74 });

    const positions = Object.fromEntries([
      ["QB", qb],
      ["RB", pos("RB", 1, 4, [88])],
      ["WR", pos("WR", 4, 6, [95, 86, 81, 78, 71])],
      ["TE", pos("TE", 3, 4, [84, 79, 75])],
      ["OL", pos("OL", 6, 9, [91, 86, 83, 81, 79, 77])],
      ["DL", pos("DL", 5, 8, [93, 85, 82, 80, 78])],
      ["LB", pos("LB", 4, 7, [89, 84, 80, 77])],
      ["CB", pos("CB", 4, 6, [92, 85, 81, 78])],
      ["S", pos("S", 3, 4, [87, 82, 79])],
      ["K", pos("K", 1, 1, [83])],
      ["P", pos("P", 1, 1, [81])],
    ]) as TeamSummary["positions"];
    const summary: TeamSummary = {
      teamId: "T00",
      playerCount: 35,
      positions,
      averages: { offense: 84.1, defense: 83.2, specialTeams: 82.0, team: 83.5, roster: 82.9 },
      ranks: { offense: 4, defense: 6, specialTeams: 9, team: 3, roster: 5 },
    };
    const prog = D.rosterProgress(summary);
    expect(prog).toEqual({ startersFilled: 33, startersTotal: 33, startersOpen: 0, backupsFilled: 2, backupsTotal: 20, backupsOpen: 18, extraCount: 0, phase: "backups" });
    expect(D.backupPhaseNote(prog, 18)).toBe("All 33 starters filled — drafting backups (18 picks left; Esc to auto-draft backups).");
    expect(D.backupPhaseNote({ startersTotal: 33, startersOpen: 2 }, 22)).toBeNull();
  });

  it("rosterImpactLine reports open starting spots, starter upgrades, backup spots, and extra depth", () => {
    const mk = (overalls: number[], min: number, target: number): Pick<PositionSummary, "players" | "count" | "min" | "target" | "neededToStart" | "neededToTarget"> => ({
      players: overalls.map((o, i) => ({ id: `P${i}`, name: `Alex Player${i}`, position: "QB", number: null, overall: o, ratings: { speed: 75, strength: 75, agility: 75, awareness: 75 }, skills: {} })),
      count: overalls.length,
      min,
      target,
      neededToStart: Math.max(0, min - overalls.length),
      neededToTarget: Math.max(0, target - overalls.length),
    });
    expect(D.rosterImpactLine({ position: "QB", overall: 95, depthRank: 1 }, mk([], 1, 3))).toBe("Fills your #1 starting QB spot.");
    expect(D.rosterImpactLine({ position: "WR", overall: 86, depthRank: 2 }, mk([91], 4, 6))).toBe("Fills open starting WR spot (2nd on depth chart).");
    expect(D.rosterImpactLine({ position: "QB", overall: 93, depthRank: 1 }, mk([79], 1, 3))).toBe("Upgrades starter A. Player0 (79 -> 93, +14 OVR).");
    expect(D.rosterImpactLine({ position: "QB", overall: 74, depthRank: 2 }, mk([91], 1, 3))).toBe("Fills backup QB spot (2nd of 3).");
    expect(D.rosterImpactLine({ position: "QB", overall: 70, depthRank: 4 }, mk([91, 76, 72], 1, 3))).toBe("Extra depth at QB (4th; target 3 met).");
  });

  it("draftMenuScreen switches row 2 to Auto-draft remaining backups once startersOpen is 0", () => {
    const m = S.draftMenuScreen({ picksLeft: 20, seed: 2026, canAuto: true, startersOpen: 0 });
    expect(m.rows[1]?.label).toBe("Auto-draft remaining backups");
    expect(m.rows[1]?.note).toBe("all starters filled — your 20 backup picks are made for you");
  });
});

describe("draft room DOM: upgraded tracker, detail pane, and phone/narrow Needs drawer", () => {
  it("desktop tracker renders column headers, starter/backup progress, and detail pane shows tier + roster impact", () => {
    const g = simGame(1, "away");
    const hh = appHarness({ matchup: g.matchup, human: g.human });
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
      reducedQuery: { matches: true },
      animator: { stop: () => undefined, resume: () => undefined },
    });
    const pump = (): void => {
      for (let n = 0; queue.length > 0 && n < 10_000; n++) {
        const q = queue.shift() as { id?: number; req: FranchiseRequest };
        fs.handle(structuredClone(q.req), q.id);
      }
    };
    const key = (k: string): void => {
      hh.call("onKey", { key: k, repeat: false, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
      pump();
    };
    (hh.app as unknown as { fr: Record<string, unknown> }).fr["record"] = null;
    key("3");
    const f = ((hh.app["stack"] as { f: { seed: number; slot: number | "random" } }[]).at(-1) as { f: { seed: number; slot: number | "random" } }).f;
    f.seed = 2026;
    (hh.app as unknown as { frSend: (r: FranchiseRequest, i: string) => void }).frSend({ op: "teams", seed: 2026 }, "setupTeams");
    pump();
    f.slot = 6;
    key("4");
    const frame = hh.call<FakeEl>("menuFrame");
    const trk = frame.querySelector(".draft-tracker") as FakeEl;
    expect(trk.querySelector(".tracker-cols-head")?.textContent).toContain("St · Bk");
    expect(trk.querySelector(".tracker-progress")?.textContent).toContain("St 0/33");
    expect(trk.querySelector(".tracker-progress")?.textContent).toContain("Bk 0/20");
    const detail = frame.querySelector(".draft-detail") as FakeEl;
    expect(detail.querySelector(".detail-ovr")?.textContent).toMatch(/Overall · (Superstar|Pro Bowler|Starter|Backup|Depth)/);
    expect(detail.querySelector(".detail-fit")?.textContent).toMatch(/Fills your #1 starting/);
    // Also check standalone needsSummaryBar renders OVR, units, starter/backup counts and toggle button.
    const view = (hh.app as unknown as { fr: { room: { view: DraftView } } }).fr.room.view;
    const mine = view.summaries.find((s) => s.teamId === view.userTeam) as TeamSummary;
    const barEl = needsSummaryBar({ summary: mine, teams: 32, open: false, onToggle: () => undefined }) as unknown as FakeEl;
    expect(barEl.textContent).toContain("Starters 0/33");
    expect(barEl.textContent).toContain("Backups 0/20");
    expect(barEl.querySelector(".needs-toggle")?.textContent).toBe("Needs");
    // And tracker renders cleanly with 11 position rows.
    const standalone = tracker({ summary: mine, view, nickname: "Stags", teams: 32, tab: "All", compact: true, onPosition: () => undefined }) as unknown as FakeEl;
    expect(standalone.querySelectorAll(".tracker-table tr")).toHaveLength(11);
    const topPlayer = D.boardRows(view, "All", "overall")[0] as AvailablePlayer;
    const dp = detailPane({ p: topPlayer, view, target: false, skills: D.positionSkills(topPlayer.position, data.overallWeights), personnel: null, posSummary: mine.positions[topPlayer.position] }) as unknown as FakeEl;
    expect(dp.querySelector(".detail-fit")?.textContent).toContain("starting");
    // Decluttered detail hierarchy: roster impact sits above rating groups, position skills come before base ratings, and 90+ bars use .elite rather than ★ in labels.
    const groups = dp.querySelectorAll(".detail-group");
    expect(groups.map((g) => g.classes.find((c) => c === "detail-skills" || c === "detail-base"))).toEqual(["detail-skills", "detail-base"]);
    expect(dp.elements.indexOf(dp.querySelector(".detail-fit") as FakeEl)).toBeLessThan(dp.elements.indexOf(groups[0] as FakeEl));
    for (const lbl of dp.querySelectorAll(".bar-label")) expect(lbl.textContent).not.toContain("★");
    // Tracker table defines a 4-column colgroup aligned with .tracker-cols-head and carries its phase class.
    expect(standalone.classes).toContain("phase-starters");
    expect(standalone.querySelectorAll(".tracker-table col")).toHaveLength(4);
    // Board table marks secondary stat columns quietly and highlights only the active sort column.
    const firstRow = frame.querySelector(".board-table tbody tr") as FakeEl;
    expect(firstRow.querySelector(".ovr-col")?.classes).toContain("sorted-col");
    expect(firstRow.querySelectorAll(".stat-col.sorted-col")).toHaveLength(0);
    key("s");
    const sortedRow = hh.call<FakeEl>("menuFrame").querySelector(".board-table tbody tr") as FakeEl;
    expect(sortedRow.querySelector(".ovr-col")?.classes).not.toContain("sorted-col");
    expect(sortedRow.querySelectorAll(".stat-col.sorted-col")).toHaveLength(1);
  });

  it("phone draft room shows Team OVR & Needs bar and opens/filters/closes the interactive Needs sheet", () => {
    const a = phoneDraft(390, 660);
    const f0 = a.frame();
    const bar = f0.querySelector(".draft-needs-bar") as FakeEl;
    expect(bar).not.toBeNull();
    expect(bar.textContent).toContain("Starters 0/33");
    expect(bar.textContent).toContain("Backups 0/20");
    const toggle = bar.querySelector(".needs-toggle") as FakeEl;
    toggle.fire("click");
    const f1 = a.frame();
    const sheet = f1.querySelector(".room-needs-sheet") as FakeEl;
    expect(sheet).not.toBeNull();
    expect(sheet.querySelectorAll(".tracker-table tr")).toHaveLength(11);
    // Esc closes the Needs sheet without opening the draft menu.
    a.key("Escape");
    expect(a.top().id).toBe("draft");
    expect(a.frame().querySelector(".room-needs-sheet")).toBeNull();
    // Clicking a position row inside the Needs sheet filters the board to that position and closes the sheet.
    toggle.fire("click");
    const qbRow = a.frame().querySelectorAll(".room-needs-sheet .tracker-table tr")[0] as FakeEl;
    qbRow.fire("click");
    expect(a.frame().querySelector(".room-needs-sheet")).toBeNull();
    expect(D.DRAFT_TABS[a.room()["tab"] as unknown as number]).toBe("QB");
  });
});
