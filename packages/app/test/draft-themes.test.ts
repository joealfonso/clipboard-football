// Tests for user-selectable draft themes (Strong O-Line, Fast WRs, Great Linebackers, Good Pass
// Defense, Pass Rush, Power Run, Franchise QB): pure scoring/fit rules, sim auto-pick & auto-draft
// integration, FranchiseSession worker protocol, and desktop + phone draft room UI.

import { describe, expect, it, vi } from "vitest";
import { DRAFT_THEMES, draftThemeBonus, evaluateThemeFit, normalizeDraftThemes, type AvailablePlayer, type DraftView, type TeamSummary } from "@clipboard-football/shared";
import { autoPick, autoPickPreview, createFranchiseSave, runDraft, setAutoDraft } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import type { FranchiseReply, FranchiseRequest, FromWorker, ToWorker } from "../src/engine/protocol";
import * as D from "../src/ui/draftRoom";
import * as S from "../src/ui/screens";
import { FakeEl, appHarness, installFakeDom } from "./fake-dom";
import { phoneDraft } from "./phone-draft-support";
import { simGame } from "./sim-games";

vi.setConfig({ testTimeout: 180_000 });

installFakeDom();

const data = loadFranchise();
const build = { dataHash: "1".repeat(64), franchiseDataHash: "3".repeat(64), codeHash: "2".repeat(64) };
const prepared = prepareFranchise({ ok: true, data, franchiseDataHash: build.franchiseDataHash }, build.dataHash, build.codeHash);

function workerSession() {
  let last: FromWorker | null = null;
  const fs = new FranchiseSession(prepared, (m) => (last = structuredClone(m)));
  return {
    ask(req: FranchiseRequest): FranchiseReply {
      fs.handle(structuredClone(req));
      if (last === null || last.t !== "franchise") throw new Error(`no reply for ${req.op}`);
      return last.res;
    },
  };
}

function desktopDraftApp() {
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
  const frame = (): FakeEl => hh.call<FakeEl>("menuFrame");
  const status = (): string => hh.call<string>("roomStatus");
  const room = (): Record<string, unknown> & { view: DraftView } => (hh.app as unknown as { fr: { room: Record<string, unknown> & { view: DraftView } } }).fr.room;
  return { hh, pump, key, frame, status, room };
}

describe("draft themes: shared catalog, scoring, and trait fit", () => {
  it("lists Joseph's four requested themes first and normalizes ids cleanly", () => {
    expect(DRAFT_THEMES.slice(0, 4).map((t) => t.label)).toEqual(["Strong O-Line", "Fast WRs", "Great Linebackers", "Good Pass Defense"]);
    expect(normalizeDraftThemes(["passDefense", "strongOL", "strongOL", "bogus"])).toEqual(["strongOL", "passDefense"]);
    expect(normalizeDraftThemes([])).toEqual([]);
  });

  it("fastWR rewards speedy receivers and rejects slow receivers below the speed floor", () => {
    const burner = { position: "WR" as const, overall: 86, ratings: { speed: 95, strength: 64, agility: 88, awareness: 80 }, skills: { hands: 84, routeRunning: 86 } };
    const possession = { position: "WR" as const, overall: 87, ratings: { speed: 75, strength: 78, agility: 82, awareness: 85 }, skills: { hands: 93, routeRunning: 91 } };

    const fastBonus = draftThemeBonus(burner, "starter", ["fastWR"]);
    const slowBonus = draftThemeBonus(possession, "starter", ["fastWR"]);
    expect(fastBonus.matchedTheme).toBe("fastWR");
    expect(fastBonus.bonus).toBeGreaterThan(8);
    expect(slowBonus.bonus).toBe(0);

    const fastFit = evaluateThemeFit(burner, ["fastWR"]);
    expect(fastFit?.strong).toBe(true);
    expect(fastFit?.matches[0]?.highlights[0]).toEqual({ key: "speed", value: 95 });
    expect(evaluateThemeFit(possession, ["fastWR"])).toBeNull();
  });

  it("strongOL, greatLB, passDefense, franchiseQB respect positions, starter vs depth, and extra cap", () => {
    const ol = { position: "OL" as const, overall: 88, ratings: { speed: 62, strength: 93, agility: 70, awareness: 84 }, skills: { passBlock: 90, runBlock: 89 } };
    const lb = { position: "LB" as const, overall: 86, ratings: { speed: 84, strength: 85, agility: 82, awareness: 87 }, skills: { tackling: 91, coverage: 85 } };
    const cb = { position: "CB" as const, overall: 88, ratings: { speed: 91, strength: 68, agility: 88, awareness: 84 }, skills: { coverage: 92, ballSkills: 89 } };
    const qb = { position: "QB" as const, overall: 90, ratings: { speed: 74, strength: 76, agility: 78, awareness: 88 }, skills: { accuracy: 92, throwPower: 90 } };

    expect(evaluateThemeFit(ol, ["strongOL"])?.strong).toBe(true);
    expect(evaluateThemeFit(lb, ["greatLB"])?.strong).toBe(true);
    expect(evaluateThemeFit(cb, ["passDefense"])?.strong).toBe(true);

    // Extra slots never receive theme bonuses, preventing positional hoarding.
    expect(draftThemeBonus(ol, "extra", ["strongOL"]).bonus).toBe(0);
    // Franchise QB boosts starter QB1 only, not backups.
    expect(draftThemeBonus(qb, "starter", ["franchiseQB"]).bonus).toBeGreaterThan(8);
    expect(draftThemeBonus(qb, "depth", ["franchiseQB"]).bonus).toBe(0);

    // Synergy when multiple themes match the same player (Strong O-Line + Power Run on OL).
    const single = draftThemeBonus(ol, "starter", ["strongOL"]).bonus;
    const both = draftThemeBonus(ol, "starter", ["strongOL", "powerRun"]).bonus;
    expect(both).toBeGreaterThan(single);
  });
});

describe("draft themes: sim auto-pick, auto-draft, and worker protocol", () => {
  it("guides user autoPickPreview, autoPick, and auto-draft without altering AI teams", () => {
    const created = createFranchiseSave(data, { seed: 2026, userTeam: "T05", draftSlot: 6 }, build);
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const open = runDraft(created.value, data, { through: "nextUserPick" });
    expect(open.ok).toBe(true);
    if (!open.ok) return;

    const basePreview = autoPickPreview(open.value.state, data);
    expect(basePreview).not.toBeNull();
    expect(basePreview?.themeId).toBeUndefined();

    // Selecting Strong O-Line pivots autoPickPreview and autoPick to an OL and tags themeId.
    const olPreview = autoPickPreview(open.value.state, data, ["strongOL"]);
    expect(olPreview?.position).toBe("OL");
    expect(olPreview?.themeId).toBe("strongOL");
    expect(D.autoPickLine(olPreview)).toContain("(Strong O-Line).");

    const picked = autoPick(open.value.state, data, ["strongOL"]);
    expect(picked.ok).toBe(true);
    if (!picked.ok) return;
    expect(picked.value.pick.playerId).toBe(olPreview?.playerId);

    // Full auto-draft with Good Pass Defense + Great Linebackers boosts defensive starters vs balanced.
    const autoOn = setAutoDraft(open.value.state, true);
    expect(autoOn.ok).toBe(true);
    if (!autoOn.ok) return;
    const baseDone = runDraft(autoOn.value, data, { through: "end" });
    const defDone = runDraft(autoOn.value, data, { through: "end", themes: ["greatLB", "passDefense"] });
    expect(baseDone.ok && defDone.ok).toBe(true);
    if (!baseDone.ok || !defDone.ok) return;

    // First 5 AI picks before user's pick 6 are identical, and all rosters finish legal.
    expect(defDone.value.state.phase).toBe("regularSeason");
    expect(defDone.value.state.draft.picks.slice(0, 5)).toEqual(baseDone.value.state.draft.picks.slice(0, 5));

    const summaryOf = (st: typeof baseDone.value.state): TeamSummary => {
      const ws = workerSession();
      const loaded = ws.ask({ op: "load", save: st });
      expect(loaded.op).toBe("opened");
      const s = ws.ask({ op: "teamSummary", teamId: "T05" });
      if (s.op !== "teamSummary") throw new Error("expected teamSummary");
      return s.summary;
    };
    const baseSum = summaryOf(baseDone.value.state);
    const defSum = summaryOf(defDone.value.state);
    expect((defSum.averages.defense ?? 0)).toBeGreaterThan(baseSum.averages.defense ?? 0);
  });

  it("FranchiseSession setDraftThemes updates autoPickPreview and clears cleanly", () => {
    const ws = workerSession();
    ws.ask({ op: "create", seed: 2026, userTeam: "T05", draftSlot: 6, standouts: false, closeCalls: false });
    ws.ask({ op: "runDraft", through: "nextUserPick" });
    const p0 = ws.ask({ op: "autoPickPreview" });
    expect(p0.op).toBe("autoPickPreview");
    const p1 = ws.ask({ op: "setDraftThemes", themes: ["fastWR"] });
    expect(p1.op).toBe("autoPickPreview");
    if (p1.op === "autoPickPreview") {
      expect(p1.preview?.position).toBe("WR");
      expect(p1.preview?.themeId).toBe("fastWR");
    }
    const p2 = ws.ask({ op: "setDraftThemes", themes: [] });
    expect(p2.op).toBe("autoPickPreview");
    if (p0.op === "autoPickPreview" && p2.op === "autoPickPreview") {
      expect(p2.preview).toEqual(p0.preview);
    }
  });
});

describe("draft themes: desktop & phone draft room UI", () => {
  it("desktop draft room toggles multi-select themes, highlights board fits, sorts by Theme fit, and shows detail & confirm text", () => {
    const a = desktopDraftApp();
    const f0 = a.frame();
    const chips0 = f0.querySelectorAll(".draft-themes .theme-chip");
    expect(chips0).toHaveLength(DRAFT_THEMES.length);
    expect(chips0.every((c) => c.getAttribute("aria-pressed") === "false")).toBe(true);
    expect(f0.querySelectorAll(".theme-fit-tag")).toHaveLength(0);

    // Toggle Strong O-Line and Fast WRs on.
    chips0.find((c) => c.getAttribute("data-theme") === "strongOL")?.fire("click");
    a.pump();
    const f1 = a.frame();
    f1.querySelectorAll(".draft-themes .theme-chip").find((c) => c.getAttribute("data-theme") === "fastWR")?.fire("click");
    a.pump();

    const f2 = a.frame();
    expect(f2.querySelectorAll(".theme-chip.on").map((c) => c.getAttribute("data-theme")).filter(Boolean)).toEqual(["strongOL", "fastWR"]);
    expect(f2.querySelectorAll(".theme-fit-tag").length).toBeGreaterThan(0);
    expect(a.status()).toMatch(/Strong O-Line|Fast WRs/);

    // Sort by Theme fit via the Sort: Fit chip.
    f2.querySelector(".theme-sort")?.fire("click");
    a.pump();
    const f3 = a.frame();
    expect(f3.querySelector(".board-head")?.textContent).toContain("Sorted by Theme fit.");
    // Top highlighted player is a theme fit, so detail pane shows Theme fit line.
    const detailText = f3.querySelector(".draft-detail .detail-theme")?.textContent ?? "";
    expect(detailText).toMatch(/^Theme fit: (Strong O-Line|Fast WRs)/);
    const topRow = D.boardRows(a.room().view, "All", D.THEME_SORT_KEY, ["strongOL", "fastWR"])[0] as AvailablePlayer;
    expect(["OL", "WR"]).toContain(topRow.position);

    // Auto-draft confirm screen lists active themes.
    const confirm = S.autoDraftConfirmScreen({ picksLeft: 20, themes: ["Strong O-Line", "Fast WRs"] });
    expect(confirm.body?.join(" ")).toContain("Active themes: Strong O-Line, Fast WRs.");

    // Clear resets themes, sort, and fit tags.
    f3.querySelector(".theme-clear")?.fire("click");
    a.pump();
    const f4 = a.frame();
    expect(f4.querySelectorAll(".theme-chip.on")).toHaveLength(0);
    expect(f4.querySelectorAll(".theme-fit-tag")).toHaveLength(0);
    expect(f4.querySelector(".board-head")?.textContent).toContain("Sorted by Overall.");
  });

  it("phone draft room renders theme chips and toggles them cleanly", () => {
    const a = phoneDraft(390, 660);
    const f0 = a.frame();
    const chips = f0.querySelectorAll(".draft-themes .theme-chip");
    expect(chips).toHaveLength(DRAFT_THEMES.length);
    chips.find((c) => c.getAttribute("data-theme") === "greatLB")?.fire("click");
    a.pump();
    const f1 = a.frame();
    expect(f1.querySelectorAll(".theme-chip.on").map((c) => c.getAttribute("data-theme")).filter(Boolean)).toEqual(["greatLB"]);
    expect(f1.querySelectorAll(".theme-fit-tag").length).toBeGreaterThan(0);
  });
});
