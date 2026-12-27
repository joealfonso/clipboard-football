// Engineer's tests for Sim ahead in quick play (docs/specs/m3-sim-through-and-speed.md, milestone C):
// the App over a real worker Session on a fake clock, only the drawing stubbed. The expected games are
// walked through the worker alone; where a stretch should end is read from the worker's own steps
// (its box score's drives, the requests' periods), not from the App's stretch.ts. C8 (the time a whole
// game takes) and the look of it need a browser: docs/PERF.md.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boxScore, type BoxScore } from "@clipboard-football/sim";
import type { FromWorker } from "../src/engine/protocol";
import { Session, type SaveData } from "../src/engine/session";
import type { DecisionRequest, PlayEvent, Team } from "../src/engine/types";
import type { MenuState } from "../src/ui/menu";
import { gamePaceScreen, pauseScreen, simAheadScreen, type ScreenModel } from "../src/ui/screens";
import type { StretchKind } from "../src/ui/stretch";
import { answerByKeys, flush, installBrowser, isStep, playsOf, rig, scoreMoved, specOwns, specSummary, store, type Rig, type Step } from "./auto-defense-support";
import { FakeEl, MOTION } from "./fake-dom";
import { prepared } from "./support";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
beforeEach(() => {
  installBrowser();
  store.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  (document as unknown as { hidden: boolean }).hidden = false;
});

interface Walked {
  readonly seed: number;
  readonly human: Team;
  /** steps[0] is the first request after the opening toss; every one after it is the coach's answer to the one before. */
  readonly steps: readonly Step[];
}
const walked = new Map<number, Walked>();
/** A whole game the coach plays from the opening toss's end, by the worker alone. */
function simmed(seed: number): Walked {
  const had = walked.get(seed);
  if (had !== undefined) return had;
  const human: Team = seed % 2 === 0 ? "home" : "away";
  const out: FromWorker[] = [];
  const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
  const last = (): Step => {
    const m = out.filter((x) => x.t !== "winProbability").at(-1) as FromWorker;
    if (!isStep(m)) throw new Error(JSON.stringify(m).slice(0, 200));
    return m;
  };
  s.handle({ t: "newGame", leagueSeed: 2026, seed, human });
  const toss = last().request as DecisionRequest;
  s.handle({ t: "answer", answer: { seq: toss.seq, path: [toss.kind === "toss" ? "defer" : "continue"] } });
  const steps = [last()];
  while (last().request !== null) {
    s.handle({ t: "autoAnswer", seq: last().request?.seq as number, stretch: true });
    steps.push(last());
  }
  const g = { seed, human, steps };
  walked.set(seed, g);
  return g;
}

const reqOf = (g: Walked, i: number): DecisionRequest | null => (g.steps[i] as Step).request;
/** The index of the step the spec's table ends a stretch at. */
function endOf(g: Walked, from: number, kind: StretchKind): number {
  const start = (reqOf(g, from) as DecisionRequest).state as NonNullable<DecisionRequest["state"]>;
  const period = start.phase === "overtimeToss" ? start.period + 1 : start.period;
  let closed = false;
  for (let i = from + 1; i < g.steps.length; i++) {
    closed ||= (g.steps[i] as Step).endedDrive != null;
    const at = reqOf(g, i)?.state;
    if (at == null) return i;
    if (kind === "drive" && closed && at.phase !== "try") return i;
    if (kind === "quarter" && (at.period !== period || at.phase === "overtimeToss")) return i;
    if (kind === "half" && at.period === 3) return i;
  }
  throw new Error("no end");
}

/** data/ui/motion.json touch.rowGuardMs: how soon a second press is still the first one's double tap. */
const TAP_GUARD_MS = MOTION.touch.rowGuardMs;
const KEY: Readonly<Record<StretchKind, string>> = { drive: "1", quarter: "2", half: "3", game: "4" };
/** By keys alone: Esc to the pause menu, 4, the row. */
function start(r: Rig, kind: StretchKind): void {
  r.key("Escape");
  if (r.top() !== "pause") r.key("Escape");
  expect(r.top()).toBe("pause");
  r.key("4");
  expect(r.top()).toBe("simAhead");
  r.key(KEY[kind]);
}
const open = (g: Walked, i: number, settings: Parameters<typeof rig>[1] = { defense: "played" }, over?: Parameters<typeof rig>[2]): Promise<Rig> => rig((g.steps[i] as Step).save as SaveData, settings, over);
const menuOf = (r: Rig): MenuState | null => r.game().menu as MenuState | null;
/** Runs the stretch out: 50 ms a request, until something is his. */
async function play(r: Rig, most = 600): Promise<void> {
  for (let i = 0; i < most; i++) {
    if (r.top() !== "game" || r.game().menu !== null) return;
    vi.advanceTimersByTime(50);
    await r.reply();
  }
  throw new Error("the stretch never ended");
}
const summary = (r: Rig): string | null => {
  const s = r.h.app["game"] as unknown as { simmed?: { label: string; text: string } | null };
  return s.simmed == null ? null : `${s.simmed.label}|${s.simmed.text}`;
};
const run = (r: Rig): { stretch?: { taken: boolean } } | null => (r.h.app["game"] as unknown as { run?: { stretch?: { taken: boolean } } | null }).run ?? null;

/** The first request of the coach-played games that matches, never the last. */
function first(match: (q: DecisionRequest, g: Walked, i: number) => boolean, seeds = 60): { g: Walked; i: number } | null {
  for (let seed = 1; seed <= seeds; seed++) {
    const g = simmed(seed);
    const i = g.steps.findIndex((s, k) => s.request !== null && match(s.request, g, k));
    if (i >= 0) return { g, i };
  }
  return null;
}
const need = (match: Parameters<typeof first>[0]): { g: Walked; i: number } => {
  const f = first(match);
  if (f === null) throw new Error("no such request");
  return f;
};

describe("C1: each row ends at the request its definition names", () => {
  const STARTS: Readonly<Record<string, (q: DecisionRequest) => boolean>> = {
    "his ball": (q) => q.kind === "offenseCall",
    "their ball": (q) => q.kind === "defenseCall",
    "a kickoff": (q) => q.state?.phase === "kickoff",
    "a try": (q) => q.state?.phase === "try",
    "the overtime toss": (q) => q.state?.phase === "overtimeToss",
  };
  const cases: [string, number][] = [1, 2, 3, 4, 5].flatMap((p) => ["his ball", "their ball", "a kickoff", "a try"].map((s): [string, number] => [s, p]));
  cases.push(["the overtime toss", 4]);
  it.each(cases)("from %s in period %i", async (name, period) => {
    const f = first((q) => q.state?.period === period && (STARTS[name] as (q: DecisionRequest) => boolean)(q), 200);
    // A try in overtime is the one start the first 200 games may not have.
    if (f === null) {
      expect([name, period]).toEqual(["a try", 5]);
      return;
    }
    for (const kind of ["drive", "quarter", "half", "game"] as const) {
      if (kind === "half" && period > 2) continue;
      const r = await open(f.g, f.i);
      // The second half's kickoff is where a reload at Halftime resumes, so that opens first.
      if (r.top() === "halftime") {
        r.key("1");
        await flush();
      }
      start(r, kind);
      await play(r);
      if (r.top() === "halftime") {
        r.key("1");
        await flush();
      }
      const want = f.g.steps[endOf(f.g, f.i, kind)] as Step;
      expect(r.game().request?.seq ?? null, `${kind}, seed ${f.g.seed}`).toBe(want.request?.seq ?? null);
      expect(r.game().events).toHaveLength(want.save.log.length === 0 ? 0 : f.g.steps.slice(0, f.g.steps.indexOf(want) + 1).flatMap((s) => s.events).length);
      expect(r.sent.every((m) => m.t === "autoAnswer" && m.stretch === true)).toBe(true);
    }
  });
});

describe("C2: simming drive by drive", () => {
  it.each([3, 6])("seed %i, to Final, gives the same event log as End of the game", async (seed) => {
    const g = simmed(seed);
    const whole = await open(g, 0);
    start(whole, "game");
    await play(whole);
    const byDrive = await open(g, 0);
    let stretches = 0;
    while (byDrive.top() !== "end") {
      if (byDrive.top() === "halftime") {
        byDrive.key("1");
        await flush();
      }
      start(byDrive, "drive");
      await play(byDrive);
      stretches++;
    }
    expect(stretches).toBeGreaterThan(10);
    expect(byDrive.game().events).toEqual(whole.game().events);
    expect(whole.game().events).toEqual(g.steps.flatMap((s) => s.events));
  });
});

describe("C3: Take over", () => {
  it.each(["played", "auto"] as const)("during a wait, Defense %s: no answer goes out and that request shows", async (defense) => {
    const f = need((q) => q.kind === "offenseCall");
    const r = await open(f.g, f.i, { defense });
    start(r, "game");
    expect(run(r)?.stretch).toBeDefined();
    vi.advanceTimersByTime(49);
    r.key("a");
    vi.advanceTimersByTime(5000);
    expect(r.sent).toEqual([]);
    expect(menuOf(r)).not.toBeNull();
    expect(r.setting()).toBe(defense);
    expect(summary(r)).toBeNull();
  });

  it("while an animated play runs: the next request is his, a second A does nothing", async () => {
    // His own touchdown: the next request is his try.
    const f = need((q, g, i) => q.kind === "offenseCall" && playsOf((g.steps[i + 1] as Step).events).some(scoreMoved) && reqOf(g, i + 1)?.kind === "try");
    const r = await open(f.g, f.i);
    start(r, "game");
    const go = r.holdAnimation();
    vi.advanceTimersByTime(50);
    await r.reply();
    expect(r.animated).toHaveLength(1);
    r.key("a");
    r.key("a");
    expect(run(r)?.stretch?.taken).toBe(true);
    go();
    await flush();
    vi.advanceTimersByTime(5000);
    expect(r.sent).toHaveLength(1);
    expect(r.game().request?.seq).toBe(reqOf(f.g, f.i + 1)?.seq);
    expect(menuOf(r)).not.toBeNull();
    expect(r.setting()).toBe("played");
  });

  it("the phone's Take over does the same", async () => {
    const f = need((q) => q.kind === "offenseCall");
    const r = await open(f.g, f.i);
    start(r, "game");
    // The play bar's third button calls switchDefense, as A does.
    r.h.call("switchDefense");
    expect(menuOf(r)).not.toBeNull();
    expect(r.setting()).toBe("played");
    expect(r.sent).toEqual([]);
  });
});

describe("C4: with Defense on Auto, a stretch that ends on their snap goes on as Auto", () => {
  it("the next answer waits 400 ms and isn't a stretch's; Take over then flips Defense, as today", async () => {
    const f = need((q, g, i) => q.kind === "offenseCall" && specOwns(reqOf(g, endOf(g, i, "quarter")) ?? q));
    const r = await open(f.g, f.i, { defense: "auto" });
    start(r, "quarter");
    const n = endOf(f.g, f.i, "quarter") - f.i;
    for (let i = 0; i < n; i++) {
      vi.advanceTimersByTime(50);
      await r.reply();
    }
    expect(r.sent).toHaveLength(n);
    expect(r.game().request?.seq).toBe(reqOf(f.g, f.i + n)?.seq);
    expect(run(r)).not.toBeNull();
    expect(run(r)?.stretch).toBeUndefined();
    vi.advanceTimersByTime(399);
    expect(r.sent).toHaveLength(n);
    vi.advanceTimersByTime(1);
    expect(r.sent.at(-1)).toEqual({ t: "autoAnswer", seq: r.game().request?.seq });
  });

  it("Take over on a request of Auto's hands it to Auto's run, and the setting stays", async () => {
    const f = need((q) => q.kind === "defenseCall");
    const r = await open(f.g, f.i, { defense: "played" });
    start(r, "game");
    (r.h.app["settings"] as unknown as { defense: string }).defense = "auto";
    r.key("a");
    expect(run(r)).not.toBeNull();
    expect(run(r)?.stretch).toBeUndefined();
    expect(r.setting()).toBe("auto");
    // A second press, not a double tap's (below).
    vi.advanceTimersByTime(TAP_GUARD_MS);
    r.key("a");
    expect(run(r)).toBeNull();
    expect(menuOf(r)).not.toBeNull();
    expect(r.setting()).toBe("played");
    expect(r.sent).toEqual([]);
  });
});

it("C5: a reload mid-stretch resumes at the last saved answer, on his call, with no stretch", async () => {
  const f = need((q) => q.kind === "offenseCall");
  const r = await open(f.g, f.i);
  start(r, "game");
  for (let i = 0; i < 9; i++) {
    vi.advanceTimersByTime(50);
    await r.reply();
  }
  const save = (r.h.app["game"] as unknown as { save: SaveData }).save;
  expect(save.log).toEqual((f.g.steps[f.i + 9] as Step).save.log);
  const b = await rig(save, { defense: "played" });
  vi.advanceTimersByTime(5000);
  expect(b.sent).toEqual([]);
  expect(b.game().request?.seq).toBe(reqOf(f.g, f.i + 9)?.seq);
  expect(menuOf(b)).not.toBeNull();
  expect(summary(b)).toBeNull();
});

describe("C6: Halftime and Final", () => {
  it("End of the half opens Halftime; End of the game doesn't, and ends on Final", async () => {
    const g = simmed(3);
    const half = await open(g, 0);
    start(half, "half");
    await play(half);
    expect(half.top()).toBe("halftime");
    const game = await open(g, 0);
    const tops = new Set<string>();
    start(game, "game");
    for (let i = 0; i < 600 && game.top() === "game"; i++) {
      vi.advanceTimersByTime(50);
      await game.reply();
      tops.add(game.top());
    }
    expect([...tops]).toEqual(["game", "end"]);
  });

  it("the last drive of the half opens Halftime too, since the stretch ends there", async () => {
    const f = need((q, g, i) => q.state?.period === 2 && q.kind === "offenseCall" && reqOf(g, endOf(g, i, "drive"))?.state?.period === 3);
    const r = await open(f.g, f.i);
    start(r, "drive");
    await play(r);
    expect(r.top()).toBe("halftime");
  });
});

describe("quitting where a stretch stopped", () => {
  it.each([["Halftime", "half", "halftime"], ["a quarter's end", "quarter", "game"]] as const)("at %s: nothing more is sent, and the next game starts", async (_name, kind, top) => {
    const g = simmed(3);
    const r = await open(g, 0);
    start(r, kind);
    await play(r);
    expect(r.top()).toBe(top);
    const n = r.sent.length;
    r.h.call("act", { id: "pause" }, { key: "7", label: "", on: true, action: "quit" });
    vi.advanceTimersByTime(5000);
    await flush();
    expect([r.top(), r.sent.length]).toEqual(["title", n]);
    (r.h.app as unknown as { client: { send(m: unknown): void } }).client.send({ t: "newGame", leagueSeed: 2026, seed: 99, human: "home" });
    await r.reply();
    expect(r.top()).toBe("game");
    expect(r.game().matchup.seed).toBe(99);
  });

  it("in the middle of a wait: the timer dies with the game", async () => {
    const r = await open(simmed(3), 0);
    start(r, "game");
    r.h.call("act", { id: "pause" }, { key: "7", label: "", on: true, action: "quit" });
    vi.advanceTimersByTime(5000);
    await flush();
    expect(r.sent).toEqual([]);
    expect(r.top()).toBe("title");
  });
});

describe("C7: the line after it", () => {
  const nick = (g: Walked, t: Team): string => (g.steps[0] as Step).matchup[t].nickname;

  it("its plays and points are the event log's between start and end, and the box score is the log's", async () => {
    for (const seed of [1, 2, 3, 4]) {
      const g = simmed(seed);
      const from = 20;
      const r = await open(g, from);
      start(r, "quarter");
      await play(r);
      const steps = g.steps.slice(from + 1, endOf(g, from, "quarter") + 1);
      const theirs: Team = g.human === "home" ? "away" : "home";
      const plays = playsOf(steps.flatMap((s) => s.events));
      const was = (reqOf(g, from) as DecisionRequest).state?.score as { home: number; away: number };
      const now = (plays.at(-1) as PlayEvent).after.score;
      expect(summary(r)).toBe(`Simmed|${plays.length} plays. ${nick(g, g.human)} ${now[g.human] - was[g.human]}, ${nick(g, theirs)} ${now[theirs] - was[theirs]}.`);
      const rules = prepared().data.engine.rules;
      const box = (events: readonly unknown[], final: unknown): BoxScore => boxScore({ events, final } as unknown as Parameters<typeof boxScore>[0], rules);
      expect(box(r.game().events, r.game().state)).toEqual(box(g.steps.slice(0, endOf(g, from, "quarter") + 1).flatMap((s) => s.events), (g.steps[endOf(g, from, "quarter")] as Step).state));
    }
  });

  it.each(["his", "their"])("one drive reads as the drive summary, %s", async (whose) => {
    const f = need((q, g, i) => q.kind === (whose === "his" ? "offenseCall" : "defenseCall") && (g.steps[endOf(g, i, "drive")] as Step).request !== null && reqOf(g, endOf(g, i, "drive"))?.state?.period === q.state?.period);
    const r = await open(f.g, f.i);
    start(r, "drive");
    await play(r);
    const drive = f.g.steps.slice(f.i + 1, endOf(f.g, f.i, "drive") + 1).map((s) => s.endedDrive).find((d) => d != null) as Parameters<typeof specSummary>[0] & { team: Team };
    expect(drive.team === f.g.human).toBe(whose === "his");
    expect(r.summary()).toBe(`${nick(f.g, drive.team)} drive|${specSummary(drive)}`);
  });

  it("it stays until he answers a request", async () => {
    const f = need((q, g, i) => q.kind === "offenseCall" && reqOf(g, endOf(g, i, "quarter"))?.kind === "offenseCall");
    const r = await open(f.g, f.i);
    start(r, "quarter");
    await play(r);
    const block = (): boolean => r.panel().some((e) => [e, ...e.all()].some((x: FakeEl) => x.attrs.get("aria-label") === "Simmed"));
    expect(block()).toBe(true);
    r.key("Escape");
    r.key("Escape");
    expect(summary(r)).not.toBeNull();
    await answerByKeys(r);
    expect(summary(r)).toBeNull();
  });
});

describe("a stretch that ends with a quarter shows the line score, as playing it by hand does", () => {
  it.each([1, 4, 6])("seed %i, the 1st quarter", async (seed) => {
    const g = simmed(seed);
    const end = endOf(g, 0, "quarter");
    const last = (g.steps[end] as Step).events;
    // The last play and the quarter's end come in one step.
    expect(last.some((e) => e.t === "endPeriod")).toBe(true);
    expect(playsOf(last).length).toBeGreaterThan(0);
    const periodEnd = (r: Rig): unknown => (r.game() as unknown as { periodEnd?: number | null }).periodEnd ?? null;
    const hand = await open(g, end - 1);
    const path = ((g.steps[end] as Step).save as SaveData).log.at(-1);
    hand.h.call("sendAnswer", hand.game(), path);
    await hand.reply();
    expect(periodEnd(hand)).toBe(1);
    const r = await open(g, 0);
    start(r, "quarter");
    await play(r);
    expect(periodEnd(r)).toBe(1);
    // The next play ends it.
    start(r, "game");
    for (let n = playsOf(r.game().events).length; playsOf(r.game().events).length === n; ) {
      vi.advanceTimersByTime(50);
      await r.reply();
    }
    expect(periodEnd(r)).toBeNull();
  });
});

describe("a double tap on Take over", () => {
  /** The play bar's Take over as a finger finds it now: down, then up `ms` later, on the button drawn at the down. */
  const tap = (r: Rig, ms = 60): void => {
    const app = r.h.app as unknown as { root: { rail: FakeEl } };
    // The bar is all this looks at: the phone's own drawing is stubbed.
    Object.assign(app, { phoneChrome: () => ({ left: 0, width: 390, bandBottom: 60, stripBottom: 100, height: 844 }), railPlay: null, phoneStrip: () => new FakeEl("div"), measureThisPlay: () => undefined });
    r.h.call("renderPhoneRail");
    const b = app.root.rail.all().find((e) => e.has("bar-btn") && e.textContent === "Take over");
    if (b === undefined) throw new Error("no Take over button");
    b.fire("pointerdown", { pointerType: "touch" });
    vi.advanceTimersByTime(ms);
    b.click();
  };
  const ways = [
    ["A", (r: Rig) => r.key("a")],
    ["the play bar", (r: Rig) => tap(r, 20)],
  ] as const;

  for (const [how, press] of ways) {
    it(`by ${how}: the second of two quick presses leaves Defense on Auto, and a later one flips it`, async () => {
      const f = need((q) => q.kind === "defenseCall");
      const r = await open(f.g, f.i, { defense: "played" });
      start(r, "game");
      (r.h.app["settings"] as unknown as { defense: string }).defense = "auto";
      press(r);
      expect(run(r)?.stretch).toBeUndefined();
      // Two more, each quick after the last.
      for (let i = 0; i < 2; i++) {
        vi.advanceTimersByTime(120);
        press(r);
        expect(r.setting()).toBe("auto");
        expect(store.get("clipboard-football.settings") ?? "").not.toContain('"played"');
      }
      vi.advanceTimersByTime(TAP_GUARD_MS);
      press(r);
      expect(r.setting()).toBe("played");
    });

    it(`by ${how}: the same when the worker's answer comes between the presses`, async () => {
      const f = need((q, g, i) => q.kind === "offenseCall" && [1].every((n) => specOwns(reqOf(g, i + n) ?? q)));
      const r = await open(f.g, f.i, { defense: "auto" });
      start(r, "game");
      vi.advanceTimersByTime(50);
      expect(r.sent).toHaveLength(1);
      press(r);
      expect(run(r)?.stretch?.taken).toBe(true);
      // A slow answer: the presses are far apart, but the second still meant the stretch.
      vi.advanceTimersByTime(900);
      await r.reply();
      expect(run(r)).not.toBeNull();
      expect(run(r)?.stretch).toBeUndefined();
      vi.advanceTimersByTime(20);
      press(r);
      expect(r.setting()).toBe("auto");
      vi.advanceTimersByTime(TAP_GUARD_MS);
      press(r);
      expect(r.setting()).toBe("played");
    });
  }

  it("by A when the call is his: the second press doesn't flip Defense on the calling screen either", async () => {
    const f = need((q) => q.kind === "offenseCall");
    const r = await open(f.g, f.i, { defense: "auto" });
    start(r, "game");
    r.key("a");
    vi.advanceTimersByTime(120);
    r.key("a");
    expect(menuOf(r)).not.toBeNull();
    expect(r.setting()).toBe("auto");
  });

  it("a finger already down when Auto's button appears doesn't count, however long it stays", async () => {
    const f = need((q) => q.kind === "defenseCall");
    const r = await open(f.g, f.i, { defense: "played" });
    start(r, "game");
    (r.h.app["settings"] as unknown as { defense: string }).defense = "auto";
    r.key("a");
    tap(r, TAP_GUARD_MS + 50);
    expect(r.setting()).toBe("auto");
  });
});

describe("the stretch's line goes once a play runs after it", () => {
  it("Auto's drive after a stretch shows its own summary, never the stretch's score", async () => {
    const f = need((q, g, i) => {
      const end = endOf(g, i, "quarter");
      return q.kind === "offenseCall" && q.state?.period === 1 && specOwns(reqOf(g, end) ?? q);
    });
    const r = await open(f.g, f.i, { defense: "auto" });
    start(r, "quarter");
    const n = endOf(f.g, f.i, "quarter") - f.i;
    for (let i = 0; i < n; i++) {
      vi.advanceTimersByTime(50);
      await r.reply();
    }
    expect(run(r)?.stretch).toBeUndefined();
    expect(summary(r)).not.toBeNull();
    let drive: (Parameters<typeof specSummary>[0] & { team: Team }) | null = null;
    const plays = playsOf(r.game().events).length;
    for (let i = f.i + n + 1; r.game().menu === null && r.top() === "game"; i++) {
      vi.advanceTimersByTime(400);
      await r.reply();
      drive = ((f.g.steps[i] as Step | undefined)?.endedDrive as typeof drive | undefined) ?? drive;
    }
    expect(playsOf(r.game().events).length).toBeGreaterThan(plays);
    expect(summary(r)).toBeNull();
    expect(drive).not.toBeNull();
    const d = drive as unknown as Parameters<typeof specSummary>[0] & { team: Team };
    expect(r.summary()).toBe(`${(f.g.steps[0] as Step).matchup[d.team].nickname} drive|${specSummary(d)}`);
  });
});

describe("C8: a cut play isn't drawn until the stretch ends", () => {
  type Drawn = { play: PlayEvent; at: number };
  const watch = (r: Rig): Drawn[] => {
    const drawn: Drawn[] = [];
    (r.h.app as unknown as { rebuildRecord: unknown })["rebuildRecord"] = (_g: unknown, play: PlayEvent) => drawn.push({ play, at: r.sent.length }) > 0;
    return drawn;
  };

  it("one whistle frame, the last play's, and none when that play was animated", async () => {
    let [cut, shown] = [0, 0];
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const g = simmed(seed);
      for (const kind of ["drive", "quarter"] as const) {
        const r = await open(g, 20);
        const drawn = watch(r);
        r.animated.length = 0;
        start(r, kind);
        await play(r);
        const last = playsOf(r.game().events).at(-1);
        if (r.animated.at(-1) === last) {
          shown++;
          expect(drawn).toEqual([]);
        } else {
          cut++;
          expect(drawn).toEqual([{ play: last, at: r.sent.length }]);
        }
      }
    }
    expect(Math.min(cut, shown)).toBeGreaterThan(0);
  });

  it("Take over in a wait draws the last play", async () => {
    const f = need((q, g, i) => q.kind === "offenseCall" && [1, 2, 3].every((n) => reqOf(g, i + n)?.kind === "offenseCall" && !playsOf((g.steps[i + n] as Step).events).some(scoreMoved)));
    const r = await open(f.g, f.i);
    const drawn = watch(r);
    r.animated.length = 0;
    start(r, "game");
    for (let i = 0; i < 3; i++) {
      vi.advanceTimersByTime(50);
      await r.reply();
    }
    expect(drawn).toEqual([]);
    r.key("a");
    expect(menuOf(r)).not.toBeNull();
    const last = playsOf(r.game().events).at(-1);
    expect(drawn.map((d) => d.play)).toEqual(r.animated.at(-1) === last ? [] : [last]);
  });
});

describe("C9: keys and rows", () => {
  it("no screen has over seven choices, and the rows are the spec's", async () => {
    const f = need((q) => q.kind === "offenseCall" && q.state?.period === 2);
    const r = await open(f.g, f.i);
    r.key("Escape");
    expect(r.h.call<ScreenModel>("screenModel").rows).toHaveLength(7);
    r.key("4");
    expect(r.h.call<ScreenModel>("screenModel").rows.map((x) => `${x.key} ${x.label}`)).toEqual(["1 End of this drive", "2 End of the 2nd quarter", "3 End of the half", "4 End of the game", "5 Defense", "Esc Back"]);
    r.key("5");
    expect(r.setting()).toBe("auto");
    expect(r.top()).toBe("simAhead");
    r.key("Escape");
    expect(r.top()).toBe("pause");
    expect(gamePaceScreen({}).rows[0]?.label).toBe("Defense");
  });

  it("Esc, L and M do nothing during it; S changes the speed", async () => {
    const f = need((q) => q.kind === "offenseCall");
    const r = await open(f.g, f.i);
    start(r, "game");
    for (const k of ["Escape", "l", "m", "1", "t"]) r.key(k);
    expect(r.top()).toBe("game");
    expect(run(r)?.stretch).toBeDefined();
    r.key("s");
    expect((r.h.app["settings"] as unknown as { speed: string }).speed).toBe("2x");
  });

  it("no drive open: the first row is the next drive; overtime has its own name", async () => {
    const k = need((q) => q.state?.phase === "kickoff");
    const r = await open(k.g, k.i);
    r.key("Escape");
    if (r.top() !== "pause") r.key("Escape");
    r.key("4");
    expect(r.h.call<ScreenModel>("screenModel").rows[0]?.label).toBe("End of the next drive");
    const ot = first((q) => q.kind === "offenseCall" && q.state?.period === 5, 200) as { g: Walked; i: number };
    const o = await open(ot.g, ot.i);
    o.key("Escape");
    o.key("4");
    expect(o.h.call<ScreenModel>("screenModel").rows[1]?.label).toBe("End of overtime");
  });
});

it("C10: a failed answer ends the stretch on that request, says so and isn't retried", async () => {
  const f = need((q) => q.kind === "offenseCall");
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  let n = 0;
  const r = await open(f.g, f.i, { defense: "auto" }, (m) => (m.t === "autoAnswer" && ++n === 4 ? { t: "answerError", code: "autoFailed", message: "forced" } : null));
  start(r, "game");
  await play(r);
  vi.advanceTimersByTime(5000);
  expect(r.sent).toHaveLength(4);
  expect(r.game().request?.seq).toBe(reqOf(f.g, f.i + 3)?.seq);
  expect(r.status()).toBe("The coach couldn't make this call. Make it yourself.");
  expect(menuOf(r)).not.toBeNull();
  warn.mockRestore();
});

it("C11: a hidden tab sends nothing until it shows, and the stretch says one thing, at its end", async () => {
  const f = need((q) => q.kind === "offenseCall");
  const r = await open(f.g, f.i);
  // The resumed game said its last play.
  r.said.length = 0;
  start(r, "quarter");
  vi.advanceTimersByTime(50);
  await r.reply();
  const doc = document as unknown as { hidden: boolean };
  doc.hidden = true;
  vi.advanceTimersByTime(10_000);
  expect(r.sent).toHaveLength(1);
  doc.hidden = false;
  r.h.call("onVisibility", false);
  expect(r.sent).toHaveLength(2);
  expect(r.said).toEqual([]);
  await r.reply();
  await play(r);
  expect(r.said).toEqual([(summary(r) as string).replace("|", ": ")]);
});

describe("C12: each off state shows its reason and starts nothing", () => {
  const row4 = (r: Rig) => r.h.call<ScreenModel>("screenModel").rows.find((x) => x.key === "4");

  it("before the opening toss is settled", async () => {
    const out: FromWorker[] = [];
    for (const human of ["home", "away"] as const) {
      new Session(prepared(), (m) => out.push(structuredClone(m))).handle({ t: "newGame", leagueSeed: 2026, seed: 5, human });
      const r = await rig((out.at(-1) as Step).save as SaveData, { defense: "played" });
      r.key("Escape");
      expect(row4(r)).toMatchObject({ label: "Sim ahead", on: false, reason: "after the coin toss" });
      r.key("4");
      expect(r.top()).toBe("pause");
    }
  });

  it("at halftime, until he continues", async () => {
    const g = simmed(3);
    const r = await open(g, 0);
    start(r, "half");
    await play(r);
    r.key("Escape");
    expect(row4(r)).toMatchObject({ on: false, reason: "start the second half first" });
    r.key("4");
    expect(r.top()).toBe("pause");
    r.key("1");
    r.key("1");
    await flush();
    r.key("Escape");
    if (r.top() !== "pause") r.key("Escape");
    expect(row4(r)).toMatchObject({ on: true });
    r.key("4");
    expect(r.h.call<ScreenModel>("screenModel").rows[2]).toMatchObject({ label: "End of the half", on: false, reason: "use the quarter or the game" });
    const sent = r.sent.length;
    r.key("3");
    vi.advanceTimersByTime(1000);
    expect(r.top()).toBe("simAhead");
    expect(r.sent).toHaveLength(sent);
  });

  it("once the game is final", async () => {
    const g = simmed(3);
    const r = await open(g, g.steps.length - 1);
    expect(r.h.call("simOff")).toBe("the game is over");
    expect(pauseScreen({ hasPlay: true, simOff: "the game is over" }).rows[3]).toMatchObject({ on: false, reason: "the game is over" });
    r.h.call("simAhead", "game");
    expect(r.sent).toEqual([]);
  });

  it("the screen itself: six rows, the half's reason after halftime", () => {
    const m = simAheadScreen({ halfOver: true, ends: { drive: "end of this drive", quarter: "end of the 4th quarter", half: "end of the half", game: "end of the game" } });
    expect(m.rows).toHaveLength(6);
    expect(m.rows[2]?.on).toBe(false);
  });
});
