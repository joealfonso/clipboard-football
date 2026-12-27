// AI teams calling through their coordinators in the app (docs/specs/m3-recommendations.md H5, and CR8
// in docs/specs/m3-m4-reconciliation.md): on in quick play and in new franchises, off for good in a
// franchise from before, and what happens to old saves. Through the real worker module where it can be.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseState, Recommendation, StaffConfig } from "@clipboard-football/shared";
import { createFranchise, gameSetup, styledCoaches, withStyles, averageCoachFor } from "@clipboard-football/sim";
import { loadFranchise, withoutClockSense } from "../../../scripts/franchise/data";
import { loadStaffConfig } from "../../../scripts/recommend/data";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { loadData, STAFF_FILES } from "../src/engine/data";
import { PLAY_COACH_STYLES } from "../src/engine/playSettings";
import { checkSave, prepare, SAVE_SCHEMA_VERSION, Session } from "../src/engine/session";
import type { FranchiseReply, FranchiseRequest, FromWorker } from "../src/engine/protocol";
import { openFranchise, repoFetch, startWorker } from "./worker-harness";
import { prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const staff: StaffConfig = loadStaffConfig();
type Step = Extract<FromWorker, { t: "step" }>;
let w: Awaited<ReturnType<typeof startWorker>>;
beforeAll(async () => {
  w = await startWorker();
});

/** Plays a quick game's first `answers` answers in a session of its own, with or without styles. */
function quick(withStaff: StaffConfig | null, answers: number, seed = 41): { step: Step; events: unknown[]; session: Session; sent: FromWorker[] } {
  const sent: FromWorker[] = [];
  const session = new Session(prepare(prepared().data, prepared().clockSense, "d", "c", undefined, undefined, undefined, withStaff), (m) => sent.push(m));
  const events: unknown[] = [];
  session.handle({ t: "newGame", leagueSeed: 2026, seed, human: "home" });
  for (let i = 0; ; i++) {
    const step = sent.filter((m) => m.t === "step").at(-1) as Step;
    events.push(...step.events);
    if (i === answers || step.request === null) return { step, events, session, sent };
    session.handle({ t: "answer", answer: scriptedAnswer(step.request, seed) });
  }
}

/** Every factor label in the advice of a franchise game's first `n` requests. */
function opponentFactors(n: number): { labels: Set<string>; advised: number } {
  const labels = new Set<string>();
  let advised = 0;
  let r = w.franchise({ op: "startUserGame" });
  for (let i = 0; i < n; i++) {
    if (r.op !== "userGame") throw new Error(JSON.stringify(r).slice(0, 300));
    if (r.request === null) break;
    const advice: Recommendation | null = w.recommend(r.request.seq);
    if (advice !== null) advised++;
    for (const p of advice?.plays ?? []) for (const f of p.factors) if (f.contribution !== 0) labels.add(f.id);
    r = w.franchise({ op: "answerUserGame", answer: scriptedAnswer(r.request, 5) });
  }
  return { labels, advised };
}

describe("quick play", () => {
  it("is on in the app: the worker's game and save say so, and its teams call through their styles", () => {
    expect(PLAY_COACH_STYLES).toBe(true);
    const step = w.send({ t: "newGame", leagueSeed: 2026, seed: 41, human: "home" }).find((m) => m.t === "step") as Step;
    expect(step.save).toMatchObject({ schemaVersion: 7, coachStyles: true });
    const setup = w.quick()?.setup;
    const average = averageCoachFor(prepared().data);
    for (const t of [setup?.home, setup?.away]) expect(Object.keys(t?.coach ?? {}).sort()).toEqual(Object.keys(average).sort());
    expect(setup?.home.coach).not.toBe(setup?.away.coach);
  });

  it("styles change the game, and a save resumes to the same game", () => {
    const on = quick(staff, 400);
    expect(on.events).not.toEqual(quick(null, 400).events);
    expect(quick(staff, 400).events).toEqual(on.events);
    const half = quick(staff, 60);
    half.sent.length = 0;
    half.session.handle({ t: "resume", save: structuredClone(half.step.save) });
    const back = half.sent.find((m) => m.t === "step") as Step;
    expect(back.request).toEqual(half.step.request);
    expect(back.events).toEqual(half.events);
  });

  it("a save from before, or with the other setting, reads as older and never as damaged", () => {
    const { save } = quick(staff, 20).step;
    expect(checkSave(save, "d", "c")).toEqual({ ok: true, save });
    const { coachStyles: _, ...v6 } = save;
    void _;
    const old: unknown[] = [{ ...v6, schemaVersion: 6 }, { ...save, coachStyles: false }, { ...v6 }];
    for (const s of old) expect(checkSave(s, "d", "c"), JSON.stringify(s).slice(0, 80)).toEqual({ ok: false, reason: "older" });
    const { session, sent } = quick(staff, 0);
    sent.length = 0;
    session.handle({ t: "resume", save: old[0] });
    expect(sent).toEqual([{ t: "saveError", reason: "older" }]);
    expect(SAVE_SCHEMA_VERSION).toBe(7);
  });
});

describe("the coordinators' files are game data", () => {
  const load = async (patch: Readonly<Record<string, string>>) => {
    const was = globalThis.fetch;
    vi.stubGlobal("fetch", repoFetch(patch));
    try {
      return await loadData(() => {});
    } finally {
      vi.stubGlobal("fetch", was);
    }
  };

  it("another centering makes other saves, and the records' hashes stay the calibration's", async () => {
    const base = await load({});
    expect(base.staff).toEqual(staff);
    const file = JSON.stringify({ schemaVersion: 1, designed: true, note: "x", centering: { passLean: 0.01, fourthDown: 0, blitzLean: 0 } });
    const changed = await load({ [STAFF_FILES.centering[0]]: file });
    expect(changed.staff.centering?.passLean).toBe(0.01);
    expect(changed.dataHash).not.toBe(base.dataHash);
    expect(changed.data.dataHashes).toEqual(base.data.dataHashes);
    for (const [f] of Object.values(STAFF_FILES)) expect(Object.keys(base.data.dataHashes)).not.toContain(f);
  });

  it.each(Object.values(STAFF_FILES).map(([f]) => f))("%s broken stops the load and is named", async (file) => {
    await expect(load({ [file]: "{}" })).rejects.toMatchObject({ name: "DataError", file });
  });
});

describe("franchises", () => {
  const data = loadFranchise();
  const build = { dataHash: "1".repeat(64), franchiseDataHash: "3".repeat(64), codeHash: "2".repeat(64) };
  const teamsOf = (s: FranchiseState) => Object.keys(s.rosters);

  function session(): { ask(req: FranchiseRequest): FranchiseReply; fs: FranchiseSession } {
    const out: FromWorker[] = [];
    const fs = new FranchiseSession(prepareFranchise({ ok: true, data, franchiseDataHash: build.franchiseDataHash }, build.dataHash, build.codeHash), (m) => void out.push(structuredClone(m)));
    return {
      fs,
      ask(req) {
        fs.handle(structuredClone(req));
        const m = out.pop();
        if (m?.t !== "franchise") throw new Error("no reply");
        return m.res;
      },
    };
  }

  it("a new one has styles, in its stored settings and in its games", () => {
    const s = openFranchise(w, 8);
    expect(s.settings.coachStyles).toBe(true);
    const { labels, advised } = opponentFactors(120);
    expect(advised).toBeGreaterThan(20);
    expect([...labels].some((l) => l === "opponentTendency" || l === "opponentStyle"), [...labels].join()).toBe(true);
    const start = w.franchiseGame()?.setup;
    expect(start?.home.coach).not.toBe(start?.away.coach);
  });

  it("one from before keeps its average coaches, saved backups included, and its advice reads no style", () => {
    // As an old franchise is stored: made without the option, then through plain JSON as a backup goes.
    const made = session();
    const opened = made.ask({ op: "create", seed: 8, userTeam: "T00", draftSlot: 1, standouts: true, closeCalls: true });
    expect(opened.op).toBe("opened");
    made.ask({ op: "setAutoDraft", on: true });
    made.ask({ op: "runDraft", through: "end" });
    const now = made.fs.current as FranchiseState;
    const old = JSON.parse(JSON.stringify({ ...now, settings: { ...now.settings, coachStyles: false } })) as FranchiseState;

    expect(w.franchise({ op: "load", save: old }).op).toBe("opened");
    const { labels, advised } = opponentFactors(120);
    expect(advised).toBeGreaterThan(20);
    expect([...labels].filter((l) => l === "opponentTendency" || l === "opponentStyle")).toEqual([]);
    const setup = w.franchiseGame()?.setup;
    expect(setup?.home.coach).toBe(setup?.away.coach);
    const saved = w.franchise({ op: "save" });
    expect(saved.op === "saved" && saved.save.settings.coachStyles).toBe(false);
  });

  it("the sim's default is off, and on without the coordinators' data is an error that names the file", () => {
    const o = { seed: 8, userTeam: "T00" };
    const off = createFranchise(data, o);
    expect(off.ok && off.value.settings.coachStyles).toBe(false);
    const { staff: _, ...without } = data;
    void _;
    expect(createFranchise(without, { ...o, coachStyles: true })).toEqual({ ok: false, error: { code: "rosterDataMissing", files: ["data/coach/staff.json"] } });
    expect(createFranchise(without, o).ok).toBe(true);
  });

  it("each team's coach is the one its league seed and name give, and both sides differ", () => {
    const made = session();
    made.ask({ op: "create", seed: 12, userTeam: "T00", draftSlot: 1, standouts: true, closeCalls: true });
    made.ask({ op: "setAutoDraft", on: true });
    made.ask({ op: "runDraft", through: "end" });
    const s = made.fs.current as FranchiseState;
    expect(teamsOf(s).length).toBe(32);
    const game = s.season.schedule[0] as Parameters<typeof gameSetup>[2];
    // Clock sense goes over the styled coach (packages/sim/test/coach/play.test.ts); off, he is the styled coach himself.
    const plain = withoutClockSense(data);
    const on = gameSetup(s, plain, game, "regularSeason");
    const coaches = styledCoaches({ game: data.game, staff: withStyles(staff, true) }, s.seed);
    const text = (c: object): string => Object.values(c).map(String).join();
    expect(text(on.home.coach)).toBe(text(coaches({ name: on.home.name })));
    const off = gameSetup({ ...s, settings: { ...s.settings, coachStyles: false } }, plain, game, "regularSeason");
    expect(off.home.coach).toBe(off.away.coach);
    expect({ ...on, home: { ...on.home, coach: null }, away: { ...on.away, coach: null } }).toEqual({ ...off, home: { ...off.home, coach: null }, away: { ...off.away, coach: null } });
  });
});

