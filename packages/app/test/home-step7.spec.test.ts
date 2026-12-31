// Independent spec tests for Step 7 of M3 calling screen ("First slice", Step 7, "Protocol and
// data", "The Why sheet", FS-21, FS-22, FS-Q2 of docs/specs/m3-calling-screen-playbook-and-routes.md).
// Written directly from the spec text using fresh seeds (71-85 for quick play, 8101 for franchise).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { staffSchema, type FranchiseState, type Recommendation, type Staff } from "@clipboard-football/shared";
import { staffFor } from "@clipboard-football/sim";
import { loadFranchise } from "../../../scripts/franchise/data";
import { loadRecommendData } from "../../../scripts/recommend/data";
import type { RecommendFiles } from "../src/engine/advice";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isFromWorker } from "../src/engine/messages";
import type { FranchiseReply, FranchiseRequest, FromWorker, Matchup, TeamSummary, ToWorker } from "../src/engine/protocol";
import { Session, uiDataOf } from "../src/engine/session";
import type { DecisionRequest, Team } from "../src/engine/types";
import { CONTROL_KEYS, TOUCH_CONTROLS } from "../src/ui/app";
import { HomeAdvice, HOME_ON, type HomePick } from "../src/ui/home";
import { current, HOME, onHome, openMenu, press, type MenuState } from "../src/ui/menu";
import { franchiseMatchup } from "../src/ui/season";
import { readLog, type PlayLog, type Settings } from "../src/ui/storage";
import { advisedData } from "./advice-support";
import { drawingStubs, flush, installBrowser, isStep, store, type GameNow, type Step } from "./auto-defense-support";
import { appHarness, FakeEl, type AppHarness } from "./fake-dom";
import { scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const REPO = join(import.meta.dirname, "../../..");
const PLAY_LOG_KEY = "clipboard-football.log";
const readJson = (p: string): unknown => JSON.parse(readFileSync(join(REPO, p), "utf8"));
const stylesCss = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const gameDayCss = readFileSync(new URL("../src/game-day.css", import.meta.url), "utf8");
const indexHtml = readFileSync(new URL("../index.html", import.meta.url), "utf8");

interface Snap {
  readonly seed: number;
  readonly step: Step;
  readonly request: DecisionRequest;
  readonly recommendation: Recommendation | null;
}

interface Samples {
  offense: Snap | null;
  offenseSameLegal: Snap | null;
  offenseSameIllegal: Snap | null;
  defense: Snap | null;
  defenseOnTry: Snap | null;
  trySnap: Snap | null;
  clockSnap: Snap | null;
  kickoff: Snap | null;
  continueWithTimeout: Snap | null;
  continuePlain: Snap | null;
}

const samples: Samples = {
  offense: null,
  offenseSameLegal: null,
  offenseSameIllegal: null,
  defense: null,
  defenseOnTry: null,
  trySnap: null,
  clockSnap: null,
  kickoff: null,
  continueWithTimeout: null,
  continuePlain: null,
};

/** Collects real snaps from real seeded quick-play games (fresh seeds 71..85). */
function collectSamples(): void {
  const prep = advisedData(true);
  for (let seed = 71; seed <= 85; seed++) {
    const out: FromWorker[] = [];
    const session = new Session(prep, (m) => out.push(structuredClone(m)));
    const human: Team = seed % 2 === 1 ? "home" : "away";
    session.handle({ t: "newGame", leagueSeed: 7071, seed, human });
    for (let guard = 0; guard < 5000; guard++) {
      const step = out.splice(0).find(isStep);
      if (step === undefined || step.request === null) break;
      const req = step.request;
      session.handle({ t: "recommend", seq: req.seq });
      const recMsg = out.splice(0).find((m): m is Extract<FromWorker, { t: "recommendation" }> => m.t === "recommendation");
      const recommendation = recMsg?.recommendation ?? null;
      const snap: Snap = { seed, step, request: req, recommendation };

      if (req.kind === "offenseCall" && recommendation !== null && recommendation.plays.length >= 3) {
        const sameOpt = req.screens[0]?.options.find((o) => o.id === "sameCall");
        if (samples.offense === null && recommendation.clock === null && recommendation.decision === null) samples.offense = snap;
        if (samples.offenseSameIllegal === null && sameOpt?.legal === false && recommendation.decision === null) samples.offenseSameIllegal = snap;
        if (samples.offenseSameLegal === null && sameOpt?.legal === true && recommendation.decision === null) samples.offenseSameLegal = snap;
      }
      if (req.kind === "defenseCall" && recommendation !== null && recommendation.plays.length >= 3) {
        if (samples.defense === null && !req.onTry) samples.defense = snap;
        if (samples.defenseOnTry === null && req.onTry) samples.defenseOnTry = snap;
      }
      if (req.kind === "try" && samples.trySnap === null && recommendation !== null && (recommendation.decision?.options.length ?? 0) >= 2) {
        samples.trySnap = snap;
      }
      if ((req.kind === "offenseCall" || req.kind === "defenseCall") && samples.clockSnap === null && recommendation !== null && recommendation.clock !== null && recommendation.plays.length >= 1) {
        samples.clockSnap = snap;
      }
      if (req.kind === "kickoff" && samples.kickoff === null) samples.kickoff = snap;
      if (req.kind === "continue") {
        const hasTo = req.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true;
        if (hasTo && samples.continueWithTimeout === null) samples.continueWithTimeout = snap;
        if (!hasTo && samples.continuePlain === null) samples.continuePlain = snap;
      }

      const haveAll =
        samples.offense !== null &&
        samples.offenseSameLegal !== null &&
        samples.offenseSameIllegal !== null &&
        samples.defense !== null &&
        samples.trySnap !== null &&
        samples.clockSnap !== null &&
        samples.kickoff !== null &&
        samples.continuePlain !== null &&
        samples.continueWithTimeout !== null &&
        samples.defenseOnTry !== null;
      if (haveAll) return;

      session.handle({ t: "answer", answer: scriptedAnswer(req, seed) });
    }
  }
}

interface TestRig {
  readonly h: AppHarness;
  readonly sent: ToWorker[];
  readonly live: FakeEl;
  readonly panel: FakeEl;
  readonly markCard: FakeEl;
  game(): GameNow & { menu: MenuState | null };
  key(k: string, repeat?: boolean): void;
  advice(rec: Recommendation | null, seq?: number): void;
  renderPanel(): FakeEl[];
  footer(inGame?: boolean): FakeEl;
}

/** Builds an App harness wired with HomeAdvice (using its default constructor unless `homeOn` is passed). */
async function mountSnap(
  snap: Snap,
  opts: {
    readonly homeOn?: boolean;
    readonly settings?: Partial<Settings>;
    readonly reducedMatches?: boolean;
    readonly deliverAdvice?: boolean;
    readonly desk?: boolean;
  } = {},
): Promise<TestRig> {
  const prep = advisedData(true);
  const ui = uiDataOf(prep, readJson("data/ui/templates.json"), readJson("data/ui/motion.json"));
  const h = appHarness({ matchup: snap.step.matchup, human: snap.step.human, settings: { defense: "played", ...opts.settings } });
  const sent: ToWorker[] = [];
  const animated: never[] = [];
  const said: string[] = [];
  const now = (): GameNow & { menu: MenuState | null } => h.app["game"] as unknown as GameNow & { menu: MenuState | null };
  const stubs = drawingStubs({ animated, said, now, hold: () => null });
  // Keep App.prototype.say intact so root.live receives real polite live announcements.
  delete stubs["say"];
  const home = opts.homeOn === undefined ? new HomeAdvice() : new HomeAdvice(opts.homeOn);
  const root = h.app["root"] as unknown as { panel: FakeEl; markCard: FakeEl; live: FakeEl };

  Object.assign(h.app, stubs, {
    ui,
    game: null,
    home,
    desk: opts.desk ?? true,
    wide: false,
    startIntro: () => undefined,
    reducedQuery: { matches: opts.reducedMatches ?? (opts.settings?.reducedMotion === "on") },
    client: { send: (m: ToWorker) => (m.t === "box" ? undefined : void sent.push(m)) },
    render: () => {
      const g = now();
      if (g !== null && g.menu !== null && (h.app["stack"] as unknown as { id: string }[]).at(-1)?.id === "game") {
        const nodes = h.call<FakeEl[]>("gamePanel");
        root.panel.replaceChildren(...nodes);
      }
      const why = h.app["why"] as { el: FakeEl } | null | undefined;
      if (why != null) root.markCard.replaceChildren(why.el);
      else root.markCard.replaceChildren();
    },
  });

  h.call("onWorker", structuredClone(snap.step));
  await flush();

  const rig: TestRig = {
    h,
    sent,
    live: root.live,
    panel: root.panel,
    markCard: root.markCard,
    game: now,
    key: (k, repeat = false) => h.call("onKey", { key: k, repeat, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined }),
    advice: (rec, seq = snap.request.seq) => {
      h.call("onWorker", { t: "recommendation", seq, recommendation: rec === null ? null : structuredClone(rec) });
    },
    renderPanel: () => {
      const nodes = h.call<FakeEl[]>("gamePanel");
      root.panel.replaceChildren(...nodes);
      return nodes;
    },
    footer: (inGame = true) => h.call<FakeEl>("footer", inGame),
  };

  if (opts.deliverAdvice !== false && snap.recommendation !== null) {
    rig.advice(snap.recommendation);
  }
  return rig;
}

/** Extracts the key-hint chips from a footer element as `[keyText, labelText]` pairs. */
function footerChips(foot: FakeEl): [string, string][] {
  return foot.querySelectorAll(".keys-line .chip").map((chip) => [
    chip.querySelector("kbd")?.textContent ?? "",
    chip.querySelector(".chip-label")?.textContent ?? chip.textContent.replace(chip.querySelector("kbd")?.textContent ?? "", "").trim(),
  ]);
}

beforeAll(() => {
  collectSamples();
  installBrowser(1280, 720);
});

beforeEach(() => {
  store.clear();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------- 1. HOME_ON default

describe("Step 7 — HOME_ON default", () => {
  it("exports HOME_ON === true and defaults new HomeAdvice().on to true", () => {
    expect(HOME_ON).toBe(true);
    expect(new HomeAdvice().on).toBe(true);
    expect(new HomeAdvice(false).on).toBe(false);
  });

  it("default App opens Home on offense, defense (including try defense), and two-point tries, and not on kickoff or continue", async () => {
    expect(samples.offense).not.toBeNull();
    expect(samples.defense).not.toBeNull();
    expect(samples.trySnap).not.toBeNull();
    expect(samples.kickoff).not.toBeNull();
    expect(samples.continuePlain).not.toBeNull();

    // Offense opens on Home.
    const off = await mountSnap(samples.offense!, { deliverAdvice: false });
    expect((off.h.app["home"] as unknown as HomeAdvice).on).toBe(true);
    expect(off.game().menu).not.toBeNull();
    expect(onHome(off.game().menu!)).toBe(true);
    expect(current(off.game().menu!)).toBe(HOME);

    // Defense opens on Home.
    const def = await mountSnap(samples.defense!, { deliverAdvice: false });
    expect(onHome(def.game().menu!)).toBe(true);
    expect(current(def.game().menu!)).toBe(HOME);

    // Defense against a try opens on Home too (FS3).
    if (samples.defenseOnTry !== null) {
      const defTry = await mountSnap(samples.defenseOnTry, { deliverAdvice: false });
      expect(onHome(defTry.game().menu!)).toBe(true);
      expect(current(defTry.game().menu!)).toBe(HOME);
    }

    // Try opens on offense.try (two rows), and picking Go for two opens Home for two-point plays.
    const tr = await mountSnap(samples.trySnap!, { deliverAdvice: true });
    expect(onHome(tr.game().menu!)).toBe(false);
    expect(current(tr.game().menu!)).toBe("offense.try");
    const goKey = tr.h.call<{ key: string; option?: string }[]>("currentRows").find((r) => r.option === "goForTwo")?.key;
    expect(goKey).toBeDefined();
    tr.key(goKey!);
    expect(onHome(tr.game().menu!)).toBe(true);
    expect(current(tr.game().menu!)).toBe(HOME);

    // Kickoff and Continue do NOT open Home (FS3).
    const ko = await mountSnap(samples.kickoff!, { deliverAdvice: false });
    expect(onHome(ko.game().menu!)).toBe(false);
    const cont = await mountSnap(samples.continuePlain!, { deliverAdvice: false });
    expect(onHome(cont.game().menu!)).toBe(false);
  });

  it("openMenu(req, new HomeAdvice().on) opens Home for offenseCall, defenseCall, and try after goForTwo", () => {
    expect(onHome(openMenu(samples.offense!.request, new HomeAdvice().on))).toBe(true);
    expect(onHome(openMenu(samples.defense!.request, new HomeAdvice().on))).toBe(true);
    const tryMenu = openMenu(samples.trySnap!.request, new HomeAdvice().on);
    expect(onHome(tryMenu)).toBe(false);
    const ui = uiDataOf(advisedData(true), readJson("data/ui/templates.json"), readJson("data/ui/motion.json"));
    const afterGo = press(tryMenu, "2", { catalog: ui.catalog, labels: ui.labels });
    expect(onHome(afterGo.menu)).toBe(true);
  });
});

// ---------------------------------------------------------------- 2. Franchise staffs (FS-Q2)

describe("Step 7 — Franchise staffs (FS-Q2)", () => {
  const FRANCHISE_SEED = 8101;
  const frData = loadFranchise();
  const recLoaded = loadRecommendData(frData.game);
  const recFiles: RecommendFiles = { staff: recLoaded.staff, config: recLoaded.config, reasons: recLoaded.reasons };

  function openFranchiseSession(rec: RecommendFiles | null | undefined): (req: FranchiseRequest) => FranchiseReply {
    let last: FromWorker | null = null;
    const prepared =
      rec === undefined
        ? prepareFranchise({ ok: true, data: frData, franchiseDataHash: "a".repeat(64) }, "b".repeat(64), "c".repeat(64))
        : prepareFranchise({ ok: true, data: frData, franchiseDataHash: "a".repeat(64) }, "b".repeat(64), "c".repeat(64), null, rec);
    const fs = new FranchiseSession(prepared, (msg) => {
      last = structuredClone(msg);
    });
    return (req) => {
      last = null;
      fs.handle(req);
      const msg = last as FromWorker | null;
      if (msg === null || msg.t !== "franchise") throw new Error(`${req.op}: unexpected reply ${JSON.stringify(msg)}`);
      expect(isFromWorker(msg), `isFromWorker(${req.op})`).toBe(true);
      return msg.res;
    };
  }

  let draftedSave: FranchiseState;

  beforeAll(() => {
    const ask = openFranchiseSession(recFiles);
    const teams = ask({ op: "teams", seed: FRANCHISE_SEED });
    if (teams.op !== "teams") throw new Error(teams.op);
    const userTeam = teams.teams[2]!.id;
    const created = ask({ op: "create", seed: FRANCHISE_SEED, userTeam, draftSlot: 3, standouts: true, closeCalls: true });
    if (created.op !== "opened") throw new Error(created.op);
    ask({ op: "setAutoDraft", on: true });
    ask({ op: "runDraft", through: "end" });
    const saved = ask({ op: "save" });
    if (saved.op !== "saved") throw new Error(saved.op);
    draftedSave = saved.save;
  });

  it("startUserGame, answerUserGame, and resumed startUserGame carry staffs matching staffSchema and staffFor (and quick play)", () => {
    const ask = openFranchiseSession(recFiles);
    expect(ask({ op: "load", save: draftedSave }).op).toBe("opened");

    const started = ask({ op: "startUserGame" });
    expect(started.op).toBe("userGame");
    if (started.op !== "userGame") return;

    expect(started.staffs).toBeDefined();
    expect(staffSchema.safeParse(started.staffs!.home).success).toBe(true);
    expect(staffSchema.safeParse(started.staffs!.away).success).toBe(true);

    const expectedHome = staffFor(FRANCHISE_SEED, started.home, { staff: recFiles.staff, ratings: frData.game.engine.ratings, names: frData.game.engine.names });
    const expectedAway = staffFor(FRANCHISE_SEED, started.away, { staff: recFiles.staff, ratings: frData.game.engine.ratings, names: frData.game.engine.names });
    expect(started.staffs!.home).toEqual(expectedHome);
    expect(started.staffs!.away).toEqual(expectedAway);

    // Quick play with the same leagueSeed produces staffs through the exact same contract.
    const qpOut: FromWorker[] = [];
    const qp = new Session(advisedData(true), (m) => qpOut.push(structuredClone(m)));
    qp.handle({ t: "matchup", leagueSeed: FRANCHISE_SEED, seed: 71 });
    const qpMatchup = qpOut.find((m): m is Extract<FromWorker, { t: "matchup" }> => m.t === "matchup");
    expect(qpMatchup?.matchup.home.staff).toBeDefined();
    expect(staffSchema.safeParse(qpMatchup!.matchup.home.staff).success).toBe(true);
    expect(qpMatchup!.matchup.home.staff).toEqual(
      staffFor(FRANCHISE_SEED, qpMatchup!.matchup.home.name, { staff: recFiles.staff, ratings: frData.game.engine.ratings, names: frData.game.engine.names }),
    );

    // answerUserGame also carries identical staffs.
    expect(started.request).not.toBeNull();
    const answered = ask({ op: "answerUserGame", answer: scriptedAnswer(started.request!, 71) });
    expect(answered.op).toBe("userGame");
    if (answered.op !== "userGame") return;
    expect(answered.staffs).toEqual({ home: expectedHome, away: expectedAway });

    // Franchise save JSON must NOT store staffs (neither top-level nor under userGameInProgress).
    const midSave = ask({ op: "save" });
    expect(midSave.op).toBe("saved");
    if (midSave.op !== "saved") return;
    const saveJson = JSON.stringify(midSave.save);
    expect(saveJson).not.toContain('"staffs"');
    expect(saveJson).not.toContain('"staff"');
    expect(midSave.save.userGameInProgress).not.toBeNull();
    expect("staffs" in (midSave.save.userGameInProgress as object)).toBe(false);

    // Resumed game in a fresh FranchiseSession carries the same staffs.
    const askResumed = openFranchiseSession(recFiles);
    expect(askResumed({ op: "load", save: midSave.save }).op).toBe("opened");
    const resumed = askResumed({ op: "startUserGame" });
    expect(resumed.op).toBe("userGame");
    if (resumed.op !== "userGame") return;
    expect(resumed.resumed).toBe(true);
    expect(resumed.staffs).toEqual({ home: expectedHome, away: expectedAway });
  });

  it("omits staffs cleanly without error when recommend is null or absent", () => {
    for (const rec of [null, undefined] as const) {
      const ask = openFranchiseSession(rec);
      expect(ask({ op: "load", save: draftedSave }).op).toBe("opened");

      const started = ask({ op: "startUserGame" });
      expect(started.op).toBe("userGame");
      if (started.op !== "userGame") continue;
      expect("staffs" in started).toBe(false);
      expect(started.staffs).toBeUndefined();

      const answered = ask({ op: "answerUserGame", answer: scriptedAnswer(started.request!, 72) });
      expect(answered.op).toBe("userGame");
      if (answered.op !== "userGame") continue;
      expect("staffs" in answered).toBe(false);
      expect(answered.staffs).toBeUndefined();
    }
  });

  it("franchiseMatchup and App.stepFranchiseGame populate matchup.home.staff and matchup.away.staff", async () => {
    const ask = openFranchiseSession(recFiles);
    expect(ask({ op: "load", save: draftedSave }).op).toBe("opened");
    const started = ask({ op: "startUserGame" });
    if (started.op !== "userGame" || started.staffs === undefined) throw new Error("expected userGame with staffs");

    const baseHome: TeamSummary = { ...samples.offense!.step.matchup.home };
    const baseAway: TeamSummary = { ...samples.offense!.step.matchup.away };
    delete (baseHome as { staff?: Staff }).staff;
    delete (baseAway as { staff?: Staff }).staff;

    // Without staffs: omitted cleanly.
    const withoutStaffs = franchiseMatchup({ seed: started.seed ?? 71, franchiseSeed: FRANCHISE_SEED, playoffs: false, home: baseHome, away: baseAway });
    expect(withoutStaffs.home.staff).toBeUndefined();
    expect(withoutStaffs.away.staff).toBeUndefined();

    // With staffs: populated without mutating input teams.
    const withStaffs = franchiseMatchup({ seed: started.seed ?? 71, franchiseSeed: FRANCHISE_SEED, playoffs: false, home: baseHome, away: baseAway, staffs: started.staffs });
    expect(withStaffs.home.staff).toEqual(started.staffs.home);
    expect(withStaffs.away.staff).toEqual(started.staffs.away);
    expect(baseHome.staff).toBeUndefined();
    expect(baseAway.staff).toBeUndefined();

    // App.stepFranchiseGame attaches res.staffs onto play.matchup and passes it to onStep.
    const rig = await mountSnap(samples.offense!, { deliverAdvice: false });
    const frSent: FranchiseRequest[] = [];
    const stepped: Matchup[] = [];
    Object.assign(rig.h.app, {
      frSend: (req: FranchiseRequest) => void frSent.push(req),
      onStep: async (step: { matchup: Matchup }) => {
        stepped.push(step.matchup);
      },
    });

    const play = {
      matchup: withoutStaffs,
      starting: true,
      result: null,
    };
    rig.h.call("stepFranchiseGame", play, started);
    await flush();

    expect(play.matchup.home.staff).toEqual(started.staffs.home);
    expect(play.matchup.away.staff).toEqual(started.staffs.away);
    expect(stepped).toHaveLength(1);
    expect(stepped[0]!.home.staff).toEqual(started.staffs.home);
    expect(stepped[0]!.away.staff).toEqual(started.staffs.away);
    expect(frSent.some((r) => r.op === "save")).toBe(true);
  });
});

// ---------------------------------------------------------------- 3. Calling screen legend (footer)

describe("Step 7 — Calling screen legend (footer)", () => {
  it("shows W Why on Home and Try when picks are present", async () => {
    const off = await mountSnap(samples.offense!, { deliverAdvice: true });
    const offChips = footerChips(off.footer(true));
    expect(offChips).toContainEqual(["W", "Why"]);

    // Try with picks present.
    const tr = await mountSnap(samples.trySnap!, { deliverAdvice: true });
    expect(current(tr.game().menu!)).toBe("offense.try");
    expect(footerChips(tr.footer(true))).toContainEqual(["W", "Why"]);

    // Go for two -> two-point Home with picks present.
    const goKey = tr.h.call<{ key: string; option?: string }[]>("currentRows").find((r) => r.option === "goForTwo")?.key;
    tr.key(goKey!);
    expect(onHome(tr.game().menu!)).toBe(true);
    expect(footerChips(tr.footer(true))).toContainEqual(["W", "Why"]);
  });

  it("omits W when waiting for picks, when picks are empty/failed, on 4 All calls, on Kickoff, on Continue, and when Home is off", async () => {
    // Waiting for picks.
    const waiting = await mountSnap(samples.offense!, { deliverAdvice: false });
    expect(footerChips(waiting.footer(true)).some(([k]) => k === "W")).toBe(false);

    // Null / failed reply.
    waiting.advice(null);
    expect(footerChips(waiting.footer(true)).some(([k]) => k === "W")).toBe(false);

    // Empty plays reply.
    const empty = await mountSnap(samples.offense!, { deliverAdvice: false });
    empty.advice({ ...samples.offense!.recommendation!, plays: [], decision: null });
    expect(footerChips(empty.footer(true)).some(([k]) => k === "W")).toBe(false);

    // On 4 All calls (even after picks arrived on Home).
    const allCalls = await mountSnap(samples.offense!, { deliverAdvice: true });
    expect(footerChips(allCalls.footer(true))).toContainEqual(["W", "Why"]);
    allCalls.key("4");
    expect(onHome(allCalls.game().menu!)).toBe(false);
    expect(footerChips(allCalls.footer(true)).some(([k]) => k === "W")).toBe(false);

    // On Kickoff.
    const ko = await mountSnap(samples.kickoff!, { deliverAdvice: false });
    expect(footerChips(ko.footer(true)).some(([k]) => k === "W")).toBe(false);

    // On Continue (both plain and with a legal timeout + advice).
    const contPlain = await mountSnap(samples.continuePlain!, { deliverAdvice: false });
    expect(footerChips(contPlain.footer(true)).some(([k]) => k === "W")).toBe(false);
    if (samples.continueWithTimeout !== null) {
      const contTo = await mountSnap(samples.continueWithTimeout, { deliverAdvice: true });
      expect(footerChips(contTo.footer(true)).some(([k]) => k === "W")).toBe(false);
    }

    // When Home is explicitly off.
    const offHome = await mountSnap(samples.offense!, { homeOn: false, deliverAdvice: true });
    expect(onHome(offHome.game().menu!)).toBe(false);
    expect(footerChips(offHome.footer(true)).some(([k]) => k === "W")).toBe(false);
  });

  it("lists only the Why keys while the Why sheet is open, matching the available pick numbers", async () => {
    // 3 picks on Home.
    const off = await mountSnap(samples.offense!, { deliverAdvice: true });
    off.key("w");
    const foot3 = off.footer(true);
    expect(footerChips(foot3)).toEqual([
      ["1 2 3", "Switch pick"],
      ["Up Down", "Scroll"],
      ["Esc", "Close"],
    ]);
    // Mark labels legend remains present.
    expect(foot3.querySelector(".legend")).not.toBeNull();

    // 2 picks on Try.
    const tr = await mountSnap(samples.trySnap!, { deliverAdvice: true });
    tr.key("w");
    expect(footerChips(tr.footer(true))).toEqual([
      ["1 2", "Switch pick"],
      ["Up Down", "Scroll"],
      ["Esc", "Close"],
    ]);

    // 1 pick on Home: Switch pick omitted.
    const one = await mountSnap(samples.offense!, { deliverAdvice: false });
    one.advice({ ...samples.offense!.recommendation!, plays: [samples.offense!.recommendation!.plays[0]!], decision: null });
    one.key("w");
    expect(footerChips(one.footer(true))).toEqual([
      ["Up Down", "Scroll"],
      ["Esc", "Close"],
    ]);
  });
});

// ---------------------------------------------------------------- 4. Controls page (CONTROL_KEYS & TOUCH_CONTROLS)

describe("Step 7 — Controls page (CONTROL_KEYS & TOUCH_CONTROLS)", () => {
  it("CONTROL_KEYS documents W, Home preview/Enter/4/T behavior, keeps replay keys last, and contains no em-dashes", () => {
    const whyRow = CONTROL_KEYS.find(([k]) => k === "W");
    expect(whyRow).toBeDefined();
    expect(whyRow![1]).toMatch(/why/i);
    expect(whyRow![1]).toMatch(/W or Esc closes/i);

    const numRow = CONTROL_KEYS.find(([k]) => k === "1-7");
    expect(numRow).toBeDefined();
    expect(numRow![1]).toMatch(/Home/);
    expect(numRow![1]).toMatch(/1-3.*5.*preview/i);
    expect(numRow![1]).toMatch(/Enter/i);
    expect(numRow![1]).toMatch(/4.*T.*at once/i);

    expect(CONTROL_KEYS.slice(-4).map(([k]) => k)).toEqual(["R", ", .", "< >", "P"]);

    for (const [k, v] of CONTROL_KEYS) {
      expect(k, `em-dash in key ${k}`).not.toContain("\u2014");
      expect(v, `em-dash in description for ${k}`).not.toContain("\u2014");
    }
  });

  it("TOUCH_CONTROLS lists Why and contains no banned words (strip, mark, tile, em-dash)", () => {
    const whyRow = TOUCH_CONTROLS.find(([k]) => k === "Why");
    expect(whyRow).toBeDefined();
    expect(whyRow![1]).toMatch(/Why/i);

    const banned = /\b(strip|mark|tile)s?\b|\u2014/i;
    for (const [k, v] of TOUCH_CONTROLS) {
      expect(k, `banned word in touch key "${k}"`).not.toMatch(banned);
      expect(v, `banned word in touch description for "${k}"`).not.toMatch(banned);
    }
  });

  it("renders CONTROL_KEYS on desktop and TOUCH_CONTROLS + CONTROL_KEYS in phone touch mode", async () => {
    const rig = await mountSnap(samples.offense!, { deliverAdvice: false });
    Object.assign(rig.h.app, { phone: () => false, inputMode: "keyboard" });
    const desktopNodes = rig.h.call<FakeEl[]>("screenBody", { id: "controls" });
    expect(desktopNodes.some((n) => n.has("touch-keys"))).toBe(false);
    const desktopText = desktopNodes.map((n) => n.textContent).join("\n");
    expect(desktopText).toContain("Why: coordinator's reasons");

    Object.assign(rig.h.app, { phone: () => true, inputMode: "touch" });
    const phoneNodes = rig.h.call<FakeEl[]>("screenBody", { id: "controls" });
    const touchTable = phoneNodes.find((n) => n.has("touch-keys"));
    expect(touchTable).toBeDefined();
    expect(touchTable!.textContent).toContain("Tap Why on the calling screen");
  });
});

// ---------------------------------------------------------------- 5. Local PlayLog counters (assumption A1)

describe("Step 7 — Local PlayLog counters (assumption A1)", () => {
  it("increments homePick1, homePick2, homePick3, homeSameCall, homeAllCalls, and whyOpens via keyboard", async () => {
    // 1 + Enter -> homePick1 (and pressing 1 alone increments nothing).
    const r1 = await mountSnap(samples.offense!, { deliverAdvice: true });
    r1.key("1");
    expect(readLog()?.homePick1 ?? 0).toBe(0);
    r1.key("Enter");
    expect(readLog()?.homePick1).toBe(1);
    expect(readLog()?.homePick2).toBe(0);
    expect(readLog()?.homePick3).toBe(0);

    // 2 + Enter -> homePick2.
    const r2 = await mountSnap(samples.offense!, { deliverAdvice: true });
    r2.key("2");
    r2.key("Enter");
    expect(readLog()?.homePick2).toBe(1);

    // 3 + Enter -> homePick3.
    const r3 = await mountSnap(samples.offense!, { deliverAdvice: true });
    r3.key("3");
    r3.key("Enter");
    expect(readLog()?.homePick3).toBe(1);

    // 5 + Enter (legal Same call) -> homeSameCall & sameCalls.
    expect(samples.offenseSameLegal).not.toBeNull();
    const r5 = await mountSnap(samples.offenseSameLegal!, { deliverAdvice: true });
    r5.key("5");
    expect(readLog()?.homeSameCall ?? 0).toBe(0);
    r5.key("Enter");
    expect(readLog()?.homeSameCall).toBe(1);
    expect(readLog()?.sameCalls).toBe(1);

    // 4 (immediate) -> homeAllCalls; Enter at rest on 4 -> homeAllCalls again.
    const r4 = await mountSnap(samples.offense!, { deliverAdvice: true });
    r4.key("4");
    expect(readLog()?.homeAllCalls).toBe(1);
    const r4Enter = await mountSnap(samples.offense!, { deliverAdvice: true });
    r4Enter.key("Enter");
    expect(readLog()?.homeAllCalls).toBe(2);

    // w opens Why -> whyOpens increments; pressing w again closes it without incrementing.
    const rw = await mountSnap(samples.offense!, { deliverAdvice: true });
    rw.key("w");
    expect(readLog()?.whyOpens).toBe(1);
    rw.key("w");
    expect(readLog()?.whyOpens).toBe(1);
  });

  it("increments homePick1, homePick2, homePick3, homeSameCall, homeAllCalls, and whyOpens via mouse/touch clicks", async () => {
    for (const [key, field] of [
      ["1", "homePick1"],
      ["2", "homePick2"],
      ["3", "homePick3"],
    ] as const) {
      const rig = await mountSnap(samples.offense!, { deliverAdvice: true });
      const btn = rig.panel.querySelector(`button[data-key="${key}"]`);
      expect(btn, `pick ${key} button`).not.toBeNull();
      btn!.click();
      expect(readLog()?.[field]).toBe(1);
    }

    // Legal 5 Same call click.
    const r5 = await mountSnap(samples.offenseSameLegal!, { deliverAdvice: true });
    const sameBtn = r5.panel.querySelector('button[data-key="5"]');
    expect(sameBtn).not.toBeNull();
    sameBtn!.click();
    expect(readLog()?.homeSameCall).toBe(1);
    expect(readLog()?.sameCalls).toBe(1);

    // 4 All calls click.
    const r4 = await mountSnap(samples.offense!, { deliverAdvice: true });
    const allBtn = r4.panel.querySelector('button[data-key="4"]');
    expect(allBtn).not.toBeNull();
    allBtn!.click();
    expect(readLog()?.homeAllCalls).toBe(1);

    // W Why button click (.home-ask).
    const rw = await mountSnap(samples.offense!, { deliverAdvice: true });
    const askBtn = rw.panel.querySelector(".home-ask");
    expect(askBtn).not.toBeNull();
    askBtn!.click();
    expect(readLog()?.whyOpens).toBe(1);
  });

  it("increments nothing for an off 5 Same call, opening Why with no picks, Esc from Home, or Same call inside All calls", async () => {
    // Off 5 Same call via keyboard and click.
    expect(samples.offenseSameIllegal).not.toBeNull();
    const offSame = await mountSnap(samples.offenseSameIllegal!, { deliverAdvice: true });
    offSame.key("5");
    offSame.key("Enter");
    offSame.panel.querySelector('button[data-key="5"]')?.click();
    expect(readLog()?.homeSameCall ?? 0).toBe(0);
    expect(readLog()?.sameCalls ?? 0).toBe(0);
    expect(readLog()?.homePick1 ?? 0).toBe(0);
    expect(readLog()?.homePick2 ?? 0).toBe(0);
    expect(readLog()?.homePick3 ?? 0).toBe(0);
    expect(readLog()?.homeAllCalls ?? 0).toBe(0);
    expect(readLog()?.whyOpens ?? 0).toBe(0);

    // Opening Why while waiting or after null reply increments nothing.
    const noPicks = await mountSnap(samples.offense!, { deliverAdvice: false });
    noPicks.key("w");
    noPicks.h.call("openWhy");
    noPicks.advice(null);
    noPicks.key("w");
    noPicks.h.call("openWhy");
    expect(readLog()?.whyOpens ?? 0).toBe(0);

    // Calling Same call from inside 4 All calls increments sameCalls and homeAllCalls (from entering 4), NOT homeSameCall.
    const viaAll = await mountSnap(samples.offenseSameLegal!, { deliverAdvice: true });
    viaAll.key("4");
    expect(readLog()?.homeAllCalls).toBe(1);
    expect(readLog()?.homeSameCall).toBe(0);
    // Inside offense.playType, key "4" is Same call.
    viaAll.key("4");
    expect(readLog()?.homeAllCalls).toBe(1);
    expect(readLog()?.homeSameCall).toBe(0);
    expect(readLog()?.sameCalls).toBe(1);

    // Esc from two-point Home returns to Try without bumping homeAllCalls.
    const tr = await mountSnap(samples.trySnap!, { deliverAdvice: true });
    const goKey = tr.h.call<{ key: string; option?: string }[]>("currentRows").find((r) => r.option === "goForTwo")?.key;
    tr.key(goKey!);
    expect(onHome(tr.game().menu!)).toBe(true);
    const beforeAll = readLog()?.homeAllCalls ?? 0;
    tr.key("Escape");
    expect(current(tr.game().menu!)).toBe("offense.try");
    expect(readLog()?.homeAllCalls ?? 0).toBe(beforeAll);
  });

  it("readLog() defaults all six Home counters to 0 on legacy logs missing them", () => {
    expect(readLog()).toBeNull();

    const legacy: Omit<PlayLog, "homePick1" | "homePick2" | "homePick3" | "homeSameCall" | "homeAllCalls" | "whyOpens" | "earlierCalls" | "autoAdvanced"> = {
      gamesStarted: 7,
      gamesFinished: 5,
      detailsOpens: 12,
      challenges: 1,
      sameCalls: 9,
      escBackOuts: 4,
      deadBallSeconds: [2.1, 3.4],
    };
    store.set(PLAY_LOG_KEY, JSON.stringify(legacy));

    const parsed = readLog();
    expect(parsed).not.toBeNull();
    expect(parsed!.gamesStarted).toBe(7);
    expect(parsed!.sameCalls).toBe(9);
    expect(parsed!.homePick1).toBe(0);
    expect(parsed!.homePick2).toBe(0);
    expect(parsed!.homePick3).toBe(0);
    expect(parsed!.homeSameCall).toBe(0);
    expect(parsed!.homeAllCalls).toBe(0);
    expect(parsed!.whyOpens).toBe(0);
    expect(parsed!.earlierCalls).toBe(0);
    expect(parsed!.autoAdvanced).toBe(0);
  });
});

// ---------------------------------------------------------------- 6. FS-21 (reduced motion & screen reader live message)

describe("Step 7 — FS-21 (reduced motion & screen reader live message)", () => {
  it("with reduced motion enabled (setting or system), opening Why omits sheet-in and menu transitions do not set menuEnter", async () => {
    for (const cfg of [
      { settings: { reducedMotion: "on" as const }, reducedMatches: false },
      { settings: { reducedMotion: "system" as const }, reducedMatches: true },
    ]) {
      const rig = await mountSnap(samples.offense!, { deliverAdvice: true, ...cfg });
      rig.key("w");
      const sheet = rig.markCard.querySelector(".why-sheet");
      expect(sheet).not.toBeNull();
      expect(sheet!.has("sheet-in")).toBe(false);
      rig.key("Escape");

      // Menu transitions (Home -> All calls -> Esc back to Home) must not set menuEnter.
      rig.h.app["menuEnter"] = null;
      rig.key("4");
      expect(rig.h.app["menuEnter"]).toBeNull();
      rig.key("Escape");
      expect(rig.h.app["menuEnter"]).toBeNull();
    }

    // Control check: with reduced motion OFF, opening Why adds sheet-in and leaving Home sets menuEnter.
    const animated = await mountSnap(samples.offense!, { deliverAdvice: true, settings: { reducedMotion: "off" }, reducedMatches: false });
    animated.key("w");
    const animatedSheet = animated.markCard.querySelector(".why-sheet");
    expect(animatedSheet).not.toBeNull();
    expect(animatedSheet!.has("sheet-in")).toBe(true);
    animated.key("Escape");
    animated.h.app["menuEnter"] = null;
    animated.key("4");
    expect(animated.h.app["menuEnter"]).not.toBeNull();
  });

  it("styles.css disables animations and transitions under both @media (prefers-reduced-motion: reduce) and .reduce-motion", () => {
    expect(stylesCss).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\*\s*,\s*\*::before\s*,\s*\*::after\s*\{[^}]*transition:\s*none\s*!important;[^}]*animation:\s*none\s*!important;/s);
    expect(stylesCss).toMatch(/\.reduce-motion\s+\*\s*,\s*\.reduce-motion\s+\*::before\s*,\s*\.reduce-motion\s+\*::after\s*\{[^}]*transition:\s*none\s*!important;[^}]*animation:\s*none\s*!important;/s);
    // game-day.css must not use !important on animations or transitions that would defeat the reduced-motion rule.
    expect(gameDayCss).not.toMatch(/(?:animation|transition)[^;]*!important/);
  });

  it("exposes screen-reader semantics on Home picks and the Why dialog (aria-hidden squares, aria-label/description, dialog/tabs)", async () => {
    expect(indexHtml).toMatch(/id="live"[^>]*aria-live="polite"/);

    const rig = await mountSnap(samples.offense!, { deliverAdvice: true });
    const pick1Btn = rig.panel.querySelector('button[data-key="1"]');
    expect(pick1Btn).not.toBeNull();
    expect(pick1Btn!.getAttribute("aria-label")).toMatch(/^1,/);
    expect(pick1Btn!.getAttribute("aria-description")).toBeTruthy();
    const squares = pick1Btn!.querySelector(".home-squares");
    expect(squares?.getAttribute("aria-hidden")).toBe("true");

    rig.key("w");
    const sheet = rig.markCard.querySelector(".why-sheet");
    expect(sheet?.getAttribute("role")).toBe("dialog");
    expect(sheet?.getAttribute("aria-label") || sheet?.getAttribute("aria-labelledby")).toMatch(/^Why /);
    expect(sheet?.querySelector('[role="tablist"]')).not.toBeNull();
    const tabs = sheet?.querySelectorAll('[role="tab"]') ?? [];
    expect(tabs.length).toBeGreaterThanOrEqual(2);
  });

  it("interacts cleanly with Close & Back: backLevel tracks Home -> All calls and Home -> Why", async () => {
    const rig = await mountSnap(samples.offense!, { deliverAdvice: true });
    // At rest on Home (first screen of the game): level 1 (the game over the site), spare true (Esc opens pause menu).
    const atHome = rig.h.call<{ level: number; spare: boolean }>("backLevel");
    expect(atHome).toEqual({ level: 1, spare: true });

    // Opening Why increments backLevel (and clears spare) so browser/phone Back closes Why.
    rig.key("w");
    expect(rig.h.call<{ level: number; spare: boolean }>("backLevel")).toEqual({ level: 2, spare: false });
    rig.key("Escape");
    expect(rig.h.call<{ level: number; spare: boolean }>("backLevel")).toEqual({ level: 1, spare: true });

    // Opening 4 All calls increments backLevel (and clears spare) so browser/phone Back returns to Home.
    rig.key("4");
    expect(onHome(rig.game().menu!)).toBe(false);
    expect(rig.h.call<{ level: number; spare: boolean }>("backLevel")).toEqual({ level: 2, spare: false });
    rig.key("Escape");
    expect(onHome(rig.game().menu!)).toBe(true);
    expect(rig.h.call<{ level: number; spare: boolean }>("backLevel")).toEqual({ level: 1, spare: true });
  });

  it("FS-21: announces picks in the polite live region when picks arrive on Home", async () => {
    const rig = await mountSnap(samples.offense!, { deliverAdvice: false });
    rig.live.textContent = "";

    rig.advice(samples.offense!.recommendation!);
    const picks = (rig.h.app["home"] as unknown as HomeAdvice).picks(rig.game(), samples.offense!.request) as readonly HomePick[];
    expect(picks.length).toBeGreaterThanOrEqual(1);

    // Collect every polite live announcement surface: #live (aria-live="polite") and any role="status" / aria-live="polite" in panel.
    const liveTexts = [
      rig.live.textContent.trim(),
      ...rig.panel.querySelectorAll('[role="status"]').map((e) => e.textContent.trim()),
      ...rig.panel.querySelectorAll('[aria-live="polite"]').map((e) => e.textContent.trim()),
    ].filter((t) => t !== "");

    const combined = liveTexts.join(" ");
    expect(combined, "polite live message must be non-empty when picks arrive").not.toBe("");
    expect(combined).toContain(picks[0]!.title);
    expect(combined.toLowerCase()).toContain(picks[0]!.confidence.toLowerCase());
  });

  it("FS-21: announces the clock line first before the picks when clock advice arrives on Home", async () => {
    expect(samples.clockSnap).not.toBeNull();
    const rig = await mountSnap(samples.clockSnap!, { deliverAdvice: false });
    rig.live.textContent = "";

    rig.advice(samples.clockSnap!.recommendation!);
    const home = rig.h.app["home"] as unknown as HomeAdvice;
    const clock = home.clock(rig.game(), samples.clockSnap!.request);
    const picks = home.picks(rig.game(), samples.clockSnap!.request);
    expect(clock).not.toBeNull();
    expect(picks.length).toBeGreaterThanOrEqual(1);

    const liveTexts = [
      rig.live.textContent.trim(),
      ...rig.panel.querySelectorAll('[role="status"]').map((e) => e.textContent.trim()),
      ...rig.panel.querySelectorAll('[aria-live="polite"]').map((e) => e.textContent.trim()),
    ].filter((t) => t !== "");

    const combined = liveTexts.join(" ");
    const clockIdx = combined.indexOf(clock!.call);
    const pickIdx = combined.indexOf(picks[0]!.title);
    expect(clockIdx, `expected clock line "${clock!.call}" in live announcement: "${combined}"`).toBeGreaterThanOrEqual(0);
    expect(pickIdx, `expected pick "${picks[0]!.title}" in live announcement: "${combined}"`).toBeGreaterThan(clockIdx);
  });

  it("FS-21: stays silent when advice arrives behind Pause, after leaving Home for All calls, or as a null reply", async () => {
    const behindPause = await mountSnap(samples.offense!, { deliverAdvice: false });
    behindPause.key("Escape");
    expect((behindPause.h.app["stack"] as unknown as { id: string }[]).at(-1)?.id).toBe("pause");
    behindPause.live.textContent = "";
    behindPause.advice(samples.offense!.recommendation!);
    expect(behindPause.live.textContent).toBe("");

    const onAllCalls = await mountSnap(samples.offense!, { deliverAdvice: false });
    onAllCalls.key("4");
    onAllCalls.live.textContent = "";
    onAllCalls.advice(samples.offense!.recommendation!);
    expect(onAllCalls.live.textContent).toBe("");

    const nullReply = await mountSnap(samples.offense!, { deliverAdvice: false });
    nullReply.live.textContent = "";
    nullReply.advice(null);
    expect(nullReply.live.textContent).toBe("");
  });
});
