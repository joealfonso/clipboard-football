// Defense on Auto or Played (docs/specs/m2-auto-defense.md), the engineer's own checks: the worker's
// answers over whole games, the messages, the drive summary's words, and the App's run (its wait, what
// it animates, taking over, a failed answer, a hidden tab) against a real Session. The acceptance
// criteria have their own file.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { boxScore, checkPath } from "@clipboard-football/sim";
import { autoOwns } from "../src/engine/autoOwner";
import { FranchiseSession, prepareFranchise } from "../src/engine/franchise";
import { isFromWorker, isToWorker } from "../src/engine/messages";
import type { FranchiseReply, FromWorker, ToWorker } from "../src/engine/protocol";
import { Session, type SaveData } from "../src/engine/session";
import type { DecisionRequest, GameEvent, PlayEvent, Team } from "../src/engine/types";
import { loadFranchise } from "../../../scripts/franchise/data";
import { driveSummaryText } from "../src/ui/gamelog";
import type { Layout } from "../src/ui/layout";
import { shortFit, stackedFit } from "../src/ui/phone";
import type { DefenseSetting } from "../src/ui/screens";
import { appHarness, installFakeDom, type AppHarness, type FakeEl } from "./fake-dom";
import { askedBeforeRunoff } from "./auto-defense-support";
import { prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const store = new Map<string, string>();
beforeAll(() => {
  installFakeDom(1280, 720);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
});

type Step = Extract<FromWorker, { t: "step" }>;
const isStep = (m: FromWorker): m is Step => m.t === "step";

/** A whole game: Auto answers what it owns, the scripted human the rest. `each` sees every step and the answer that led to it. */
function walk(seed: number, human: Team, each: (s: Step, wasAuto: DecisionRequest | null) => void = () => undefined): { steps: Step[]; events: GameEvent[] } {
  const sent: FromWorker[] = [];
  const s = new Session(prepared(), (m) => sent.push(structuredClone(m)));
  s.handle({ t: "newGame", leagueSeed: 2026, seed, human });
  const steps: Step[] = [];
  const events: GameEvent[] = [];
  let auto: DecisionRequest | null = null;
  for (let guard = 0; guard < 6000; guard++) {
    const last = sent.filter((m) => m.t !== "winProbability").at(-1);
    if (last === undefined || !isStep(last)) throw new Error(`unexpected ${JSON.stringify(last)?.slice(0, 200)}`);
    steps.push(last);
    events.push(...last.events);
    each(last, auto);
    if (last.request === null) return { steps, events };
    auto = autoOwns(last.request) ? last.request : null;
    s.handle(auto === null ? { t: "answer", answer: scriptedAnswer(last.request, seed) } : { t: "autoAnswer", seq: last.request.seq });
  }
  throw new Error("the game never ended");
}

describe("the worker's answers", () => {
  it("over 6 games every Auto path is legal, a timeout only answers a call asked before the run-off, and every kind it owns comes up", () => {
    const kinds = new Set<string>();
    for (let seed = 1; seed <= 6; seed++)
      walk(seed, seed % 2 === 0 ? "home" : "away", (step, auto) => {
        if (auto === null) return;
        const a = step.save.log.at(-1);
        expect(a?.seq).toBe(auto.seq);
        expect(checkPath(auto, a?.path ?? [])).toBeNull();
        if (a?.path.includes("timeout") === true) expect(askedBeforeRunoff(auto)).toBe(true);
        kinds.add(auto.kind === "continue" ? auto.about.what : auto.kind);
      });
    expect([...kinds]).toEqual(expect.arrayContaining(["defenseCall", "theyLineUp", "penalty"]));
  });

  it("a resumed save gives the same answer, and endedDrive is the box score's drive, only for the other team", () => {
    const { steps, events } = walk(3, "home");
    const rules = prepared().data.engine.rules;
    const final = steps.at(-1) as Step;
    const box = boxScore({ events, final: final.state } as unknown as Parameters<typeof boxScore>[0], rules);
    expect(steps.map((s) => s.endedDrive).filter((d) => d != null)).toEqual(box.drives.filter((d) => d.team === "away"));
    const i = steps.findIndex((s, k) => k > 40 && s.request !== null && autoOwns(s.request));
    const sent: FromWorker[] = [];
    const s = new Session(prepared(), (m) => sent.push(structuredClone(m)));
    s.handle({ t: "resume", save: steps[i]?.save });
    s.handle({ t: "autoAnswer", seq: (steps[i] as Step).request?.seq as number });
    expect((sent.filter(isStep).at(-1) as Step).save.log).toEqual(steps[i + 1]?.save.log);
  });

  it("refuses a request that isn't Auto's and one already answered, and changes nothing", () => {
    const sent: FromWorker[] = [];
    const s = new Session(prepared(), (m) => sent.push(structuredClone(m)));
    s.handle({ t: "newGame", leagueSeed: 2026, seed: 1, human: "home" });
    const seq = (sent[0] as Step).request?.seq as number;
    for (const n of [seq, seq + 9]) {
      s.handle({ t: "autoAnswer", seq: n });
      expect(sent.at(-1)).toMatchObject({ t: "answerError", code: "autoFailed" });
    }
    expect(sent.filter(isStep)).toHaveLength(1);
  });

  it("the boundary checks both messages and the drive", () => {
    expect(isToWorker({ t: "autoAnswer", seq: 3 })).toBe(true);
    expect(isToWorker({ t: "franchise", req: { op: "autoAnswerUserGame", seq: 3 } })).toBe(true);
    for (const seq of [0, 1.5, "3", undefined]) {
      expect(isToWorker({ t: "autoAnswer", seq })).toBe(false);
      expect(isToWorker({ t: "franchise", req: { op: "autoAnswerUserGame", seq } })).toBe(false);
    }
    const step = walk(1, "home").steps.find((x) => x.endedDrive != null) as Step;
    expect(isFromWorker(step)).toBe(true);
    expect(isFromWorker({ ...step, endedDrive: { team: "home" } })).toBe(false);
  });
});

describe("a franchise game", () => {
  it("takes Auto's answers, reports the ended drive, and a reload mid-drive gives the same answer", { timeout: 120_000 }, () => {
    const data = prepareFranchise({ ok: true, data: loadFranchise(), franchiseDataHash: "3".repeat(64) }, "1".repeat(64), "2".repeat(64));
    const open = (): { fs: FranchiseSession; last: () => FranchiseReply } => {
      const out: FromWorker[] = [];
      return { fs: new FranchiseSession(data, (m) => out.push(structuredClone(m))), last: () => (out.at(-1) as Extract<FromWorker, { t: "franchise" }>).res };
    };
    const step = (r: FranchiseReply): Extract<FranchiseReply, { op: "userGame" }> => {
      if (r.op !== "userGame") throw new Error(JSON.stringify(r).slice(0, 200));
      return r;
    };
    const a = open();
    a.fs.handle({ op: "teams", seed: 7 });
    const teams = a.last();
    if (teams.op !== "teams") throw new Error(teams.op);
    a.fs.handle({ op: "create", seed: 7, userTeam: teams.teams[0]?.id as string, draftSlot: 1, standouts: true, closeCalls: true });
    a.fs.handle({ op: "setAutoDraft", on: true });
    a.fs.handle({ op: "runDraft", through: "end" });
    a.fs.handle({ op: "startUserGame" });
    let ended = 0;
    let checked = false;
    let latest: unknown = null;
    let before: unknown = null;
    for (let i = 0; i < 400 && (ended < 3 || !checked); i++) {
      const cur = step(a.last());
      const req = cur.request as DecisionRequest;
      // His own drive ending (his ball, then no drive or theirs) makes the latest one his.
      if (before === cur.human && cur.drive?.team !== cur.human) latest = null;
      before = cur.drive?.team ?? null;
      if (cur.endedDrive != null) {
        latest = cur.endedDrive;
        expect(cur.endedDrive.team).not.toBe(cur.human);
        ended++;
      }
      if (!autoOwns(req)) {
        a.fs.handle({ op: "autoAnswerUserGame", seq: req.seq });
        expect(a.last()).toMatchObject({ op: "answerError", code: "autoFailed" });
        a.fs.handle({ op: "answerUserGame", answer: scriptedAnswer(req) });
        continue;
      }
      const saved = structuredClone(a.fs.current);
      a.fs.handle({ op: "autoAnswerUserGame", seq: req.seq });
      if (!checked && req.kind === "defenseCall" && i > 20) {
        checked = true;
        const b = open();
        b.fs.handle({ op: "load", save: saved });
        b.fs.handle({ op: "startUserGame" });
        expect(step(b.last()).request?.seq).toBe(req.seq);
        // The resumed step carries the latest ended drive when it is the other team's.
        expect(step(b.last()).endedDrive ?? null).toEqual(latest);
        b.fs.handle({ op: "autoAnswerUserGame", seq: req.seq });
        expect(b.fs.current?.userGameInProgress?.log).toEqual(a.fs.current?.userGameInProgress?.log);
      }
    }
    expect(ended).toBeGreaterThanOrEqual(3);
    expect(checked).toBe(true);
  });
});

describe("the drive summary's words", () => {
  it("counts in the singular and the plural", () => {
    expect(driveSummaryText({ plays: 7, yards: 48, seconds: 192, result: "punt" })).toBe("7 plays, 48 yards, 3:12. Punt.");
    expect(driveSummaryText({ plays: 1, yards: 1, seconds: 5, result: "downs" })).toBe("1 play, 1 yard, 0:05. Turnover on downs.");
  });
});

// ---------------------------------------------------------------- the App

interface Rig {
  readonly h: AppHarness;
  readonly sent: ToWorker[];
  /** What the animator played, and what it cut to. */
  readonly drawn: { how: "play" | "cut"; label: string }[];
  readonly said: string[];
  readonly game: () => { request: DecisionRequest | null; menu: unknown; run?: { waiting: unknown } | null; driveSummary?: { result: string } | null; events: GameEvent[] };
  reply(): Promise<void>;
  key(k: string, repeat?: boolean): void;
}

/** The App over a real Session, resumed at `save`; its client holds each message until reply(). */
async function rig(save: SaveData, defense: DefenseSetting, onSend?: (m: ToWorker) => FromWorker | null): Promise<Rig> {
  const out: FromWorker[] = [];
  const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
  s.handle({ t: "resume", save });
  const first = out.filter(isStep).at(-1) as Step;
  const h = appHarness({ matchup: first.matchup, human: first.human, settings: { defense } });
  const sent: ToWorker[] = [];
  const held: ToWorker[] = [];
  const drawn: Rig["drawn"] = [];
  const said: string[] = [];
  const quiet = (): undefined => undefined;
  Object.assign(h.app, {
    client: { send: (m: ToWorker) => (sent.push(m), held.push(m)) },
    queue: Promise.resolve(),
    storage: false,
    pressed: null,
    menuEnter: null,
    screenTrail: { open: () => undefined, close: () => 0 },
    previewKey: "",
    render: quiet,
    renderStatus: quiet,
    renderTopBar: quiet,
    renderRail: quiet,
    applyMode: quiet,
    say: (t: string) => (t === "" ? undefined : said.push(t)),
    flights: { start: quiet, clear: quiet, get: () => null },
    animator: {
      play: () => (drawn.push({ how: "play", label: "" }), Promise.resolve()),
      replayMoment: () => (drawn.push({ how: "play", label: "moment" }), Promise.resolve()),
      cutTo: () => void drawn.push({ how: "cut", label: "" }),
      idle: quiet, clearRecord: quiet, setRecord: quiet, restoreLast: quiet, resume: quiet, redraw: quiet, setHidden: quiet, stop: quiet, replayRecord: () => null,
    },
  });
  const deliver = async (m: FromWorker): Promise<void> => {
    h.call("onWorker", m);
    await (h.app as unknown as { queue: Promise<void> }).queue;
  };
  await deliver(first);
  return {
    h, sent, drawn, said,
    game: () => h.app["game"] as unknown as ReturnType<Rig["game"]>,
    async reply() {
      for (const m of held.splice(0)) {
        const over = onSend?.(m) ?? null;
        const n = out.length;
        if (over !== null) out.push(over);
        else s.handle(structuredClone(m));
        for (const r of out.slice(n)) if (r.t !== "winProbability") await deliver(r);
      }
    },
    key: (k, repeat = false) => h.call("onKey", { key: k, repeat, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined }),
  };
}

/** Runs the clock and the worker until the run is over. */
async function runOut(r: Rig): Promise<void> {
  for (let i = 0; i < 80 && r.game().run != null; i++) {
    vi.advanceTimersByTime(400);
    await r.reply();
  }
  expect(r.game().run ?? null).toBeNull();
}

/** The save at the first defensive call of a drive that ends as asked. */
function driveSave(result: string): { save: SaveData; steps: Step[] } {
  for (let seed = 1; seed <= 12; seed++) {
    const { steps } = walk(seed, "home");
    for (let i = 0; i < steps.length; i++) {
      const s = steps[i] as Step;
      if (s.endedDrive?.result !== result || s.endedDrive.plays < 4) continue;
      let from = i;
      while (from > 0 && (steps[from - 1] as Step).request?.state?.possession === "away" && autoOwns((steps[from - 1] as Step).request as DecisionRequest)) from--;
      if ((steps[from] as Step).request?.kind === "defenseCall") return { save: (steps[from] as Step).save, steps: steps.slice(from, i + 1) };
    }
  }
  throw new Error(`no ${result} drive`);
}

describe("the phone fit rule: the drive summary never hides", () => {
  // 375 x 667: s = 375 / 55.3, the strip ends at 100, the summary is 58 px, or 44 on one line.
  const at = (sheetTop: number, line?: number, textScale = 1): ReturnType<typeof stackedFit> => stackedFit({ stripBottom: 100, sheetTop, s: 375 / 55.3, textScale, heights: { full: 58, ...(line === undefined ? {} : { line }) }, hasTracker: false });

  it("stacked: one line where the Last play line hides, and the board gives up the height", () => {
    expect(at(281)).toMatchObject({ step: 4, lastPlay: "hidden", board: { top: 100, bottom: 281 } });
    expect(at(281, 44)).toMatchObject({ step: 4, lastPlay: "line", board: { top: 144, bottom: 281 } });
    // No room for the board under it: the board goes, then the full form if it fits, else the one line.
    expect(at(240, 44)).toMatchObject({ step: 5, lastPlay: "full", board: null });
    expect(at(148, 44)).toMatchObject({ step: 5, lastPlay: "line", board: null });
  });

  it("stacked: shown at every sheet height and text size", () => {
    for (let top = 100; top <= 600; top++) for (const ts of [1, 1.25, 1.5, 2]) expect(at(top, 44, ts).lastPlay).not.toBe("hidden");
  });

  it("short: every step after the full form keeps the one line, and counts its height", () => {
    const fit = (room: number, line?: number): ReturnType<typeof shortFit> => shortFit({ room, last: 58, ...(line === undefined ? {} : { line }), sheet: (note, compact) => 300 - (note ? 0 : 40) - (compact ? 30 : 0) });
    expect(fit(358, 44)).toMatchObject({ step: 0, lastPlay: "full" });
    expect(fit(344, 44)).toMatchObject({ step: 1, lastPlay: "line" });
    expect(fit(300, 44)).toMatchObject({ step: 3, lastPlay: "line" });
    expect(fit(300)).toMatchObject({ step: 1, lastPlay: "hidden" });
    expect(fit(150, 44)).toMatchObject({ step: 4, lastPlay: "line" });
  });
});

describe("the App's run", () => {
  let punt: ReturnType<typeof driveSave>;
  let td: ReturnType<typeof driveSave>;
  beforeAll(() => {
    punt = driveSave("punt");
    td = driveSave("touchdown");
  });
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    (document as unknown as { hidden: boolean }).hidden = false;
  });

  it("waits 400 ms, then plays the drive to his call with its summary and one live message", async () => {
    const r = await rig(punt.save, "auto");
    vi.advanceTimersByTime(399);
    expect(r.sent).toHaveLength(0);
    vi.advanceTimersByTime(1);
    expect(r.sent).toEqual([{ t: "autoAnswer", seq: punt.save.log.length + 1 }]);
    r.said.length = 0;
    await runOut(r);
    const ended = punt.steps.at(-1)?.endedDrive;
    expect(r.game().driveSummary).toEqual(ended);
    expect(r.game().menu).not.toBeNull();
    expect(r.drawn.some((d) => d.how === "cut")).toBe(true);
    expect(r.said).toHaveLength(1);
    expect(r.said[0]).toMatch(/ drive: \d+ plays, .*Punt\.$/);
    // His panel leads with it, and his next answer takes it away.
    const words = (r.h.call<FakeEl[]>("gamePanel")[1] as FakeEl).elements.map((e) => e.classes[0]);
    expect(words).toEqual(["drive-summary", "ov-report"]);
    for (let i = 0; i < 4; i++) r.key("1");
    expect(r.game().menu).toBeNull();
    expect(r.game().driveSummary ?? null).toBeNull();
  });

  it("animates the touchdown and the scoring try, and cuts the rest", async () => {
    const r = await rig(td.save, "auto");
    const from = r.game().events.length;
    await runOut(r);
    const plays = r.game().events.slice(from).filter((e): e is PlayEvent => e.t === "play");
    const scored = plays.filter((p) => p.after.score.away !== p.before.score.away || p.after.score.home !== p.before.score.home);
    expect(scored.length).toBeGreaterThan(0);
    expect(r.drawn.filter((d) => d.how === "play")).toHaveLength(scored.length);
    expect(r.game().request?.state?.phase).toBe("kickoff");
    expect(r.said.at(-1)).toMatch(/Touchdown\.$/);
  });

  it("A during the wait sends nothing and gives him the request; a repeat does nothing; A again starts a run there", async () => {
    const r = await rig(punt.save, "auto");
    vi.advanceTimersByTime(200);
    r.key("a", true);
    expect(r.game().menu).toBeNull();
    r.key("a");
    vi.advanceTimersByTime(5000);
    expect(r.sent).toHaveLength(0);
    expect(r.game().menu).not.toBeNull();
    expect(r.h.app["status"]).toBe("Defense: Played. You have it from the next dead ball.");
    // Half-made: a package picked, then A.
    r.key("1");
    r.key("A");
    expect(r.h.app["status"]).toBe("Defense: Auto.");
    vi.advanceTimersByTime(400);
    expect(r.sent).toHaveLength(1);
  });

  it("a switch from Pause starts the run on Resume", async () => {
    const r = await rig(punt.save, "played");
    r.key("Escape");
    r.key("4");
    vi.advanceTimersByTime(1000);
    expect(r.sent).toHaveLength(0);
    r.key("1");
    vi.advanceTimersByTime(400);
    expect(r.sent).toHaveLength(1);
  });

  it("a failed answer is sent once, then the request is his and the setting stays Auto", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const r = await rig(punt.save, "auto", (m) => (m.t === "autoAnswer" ? { t: "answerError", code: "autoFailed", message: "test" } : null));
    vi.advanceTimersByTime(400);
    await r.reply();
    vi.advanceTimersByTime(5000);
    expect(r.sent).toHaveLength(1);
    expect(r.game().menu).not.toBeNull();
    expect(r.h.app["status"]).toBe("Auto defense couldn't make this call. Make it yourself.");
    expect((r.h.app["settings"] as unknown as { defense: string }).defense).toBe("auto");
    warn.mockRestore();
  });

  it("a hidden tab holds the answer until it shows", async () => {
    const r = await rig(punt.save, "auto");
    const doc = document as unknown as { hidden: boolean };
    doc.hidden = true;
    vi.advanceTimersByTime(10_000);
    expect(r.sent).toHaveLength(0);
    doc.hidden = false;
    r.h.call("onVisibility", false);
    expect(r.sent).toHaveLength(1);
  });

  it("a window too small to play holds the answer until it fits", async () => {
    const r = await rig(punt.save, "auto");
    const app = r.h.app as unknown as { layoutNow: Layout };
    const layout = app.layoutNow;
    app.layoutNow = { ...layout, tooSmall: true };
    vi.advanceTimersByTime(10_000);
    r.h.call("wakeAuto");
    expect(r.sent).toHaveLength(0);
    app.layoutNow = layout;
    r.h.call("wakeAuto");
    expect(r.sent).toHaveLength(1);
  });

  it("a reload after the closing play keeps the summary on Auto, and shows none on Played or once his own drive is the latest", async () => {
    const last = punt.steps.at(-1) as Step;
    expect((await rig(last.save, "auto")).game().driveSummary).toEqual(last.endedDrive);
    expect((await rig(last.save, "played")).game().driveSummary ?? null).toBeNull();
    const { steps } = walk(3, "home");
    const his = steps.findIndex((s, i) => i > 0 && (s.drive ?? null) === null && steps[i - 1]?.drive?.team === "home");
    expect((await rig((steps[his] as Step).save, "auto")).game().driveSummary ?? null).toBeNull();
  });

  it("Esc, L and M do nothing in a run", async () => {
    const r = await rig(punt.save, "auto");
    for (const k of ["Escape", "l", "m"]) r.key(k);
    expect((r.h.app["stack"] as unknown[]).length).toBe(1);
    expect(r.h.app["markCard"]).toBeNull();
    expect(r.game().run).not.toBeNull();
  });
});
