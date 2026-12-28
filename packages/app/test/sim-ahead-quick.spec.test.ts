// Tests from the spec for Sim ahead in quick play (docs/specs/m3-sim-through-and-speed.md, milestone C),
// for what sim-ahead.test.ts leaves out: a game cut into stretches at random, stopped on a flag, a
// review, a run-off, a kick or a score, keys and taps during a run, a call that fails every time, the
// overtime toss, and what the next call offers. The App runs over a real worker Session on a fake
// clock with only its drawing stubbed; the games to compare with come from the worker alone.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boxScore } from "@clipboard-football/sim";
import { loadClockSense } from "../../../scripts/game/clock-sense-layer";
import { loadGameData } from "../../../scripts/game/data";
import { loadWpModel } from "../../../scripts/game/wp-data";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import { Session, prepare, type Prepared, type SaveData } from "../src/engine/session";
import type { DecisionAnswer, DecisionRequest, PlayEvent, Team } from "../src/engine/types";
import { ClickPicker } from "../src/ui/click";
import type { ScreenModel } from "../src/ui/screens";
import { readLog } from "../src/ui/storage";
import { answerByKeys, flush, installBrowser, isStep, other, playsOf, rig, scoreMoved, specOwns, specSummary, store, type Rig, type Step } from "./auto-defense-support";
import { FakeEl, MOTION } from "./fake-dom";
import { prepared } from "./support";

vi.setConfig({ testTimeout: 60_000 });
beforeEach(() => {
  installBrowser();
  store.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Row = "drive" | "quarter" | "half" | "game";
const KEY: Readonly<Record<Row, string>> = { drive: "1", quarter: "2", half: "3", game: "4" };
const WAIT = 50;
const GUARD = MOTION.touch.rowGuardMs;
const FAILED = "The coach couldn't make this call. Make it yourself.";

interface Coached {
  readonly seed: number;
  readonly human: Team;
  /** steps[0]: the first request after the coin toss. Each later one is the coach's answer to the one before. */
  readonly steps: readonly Step[];
}
const games = new Map<string, Coached>();
/** A whole game answered by the coach, by the worker alone. */
function coached(seed: number): Coached {
  const had = games.get(`${seed}`);
  if (had !== undefined) return had;
  const human: Team = seed % 2 === 0 ? "home" : "away";
  let now: Step | null = null;
  const s = new Session(prepared(), (m) => {
    if (isStep(m)) now = structuredClone(m);
    else if (m.t !== "winProbability") throw new Error(JSON.stringify(m).slice(0, 200));
  });
  const last = (): Step => now as unknown as Step;
  s.handle({ t: "newGame", leagueSeed: 2026, seed, human });
  while (last().request?.state === null) {
    const q = last().request as DecisionRequest;
    s.handle({ t: "answer", answer: { seq: q.seq, path: [q.kind === "toss" ? "defer" : "continue"] } });
  }
  const steps = [last()];
  while (last().request !== null) {
    s.handle({ t: "autoAnswer", seq: (last().request as DecisionRequest).seq, stretch: true });
    steps.push(last());
  }
  const g = { seed, human, steps };
  games.set(`${seed}`, g);
  return g;
}
const stepAt = (g: Coached, i: number): Step => g.steps[i] as Step;
const req = (g: Coached, i: number): DecisionRequest => stepAt(g, i).request as DecisionRequest;
const saveAt = (g: Coached, i: number): SaveData => stepAt(g, i).save as SaveData;
const eventsTo = (g: Coached, i: number) => g.steps.slice(0, i + 1).flatMap((s) => s.events);
/** Where the first of these seeds' games has such a request. */
function where(seeds: readonly number[], match: (q: DecisionRequest, g: Coached, i: number) => boolean): { g: Coached; i: number } {
  for (const seed of seeds) {
    const g = coached(seed);
    const i = g.steps.findIndex((s, k) => s.request !== null && match(s.request, g, k));
    if (i >= 0) return { g, i };
  }
  throw new Error("no such request");
}
/** "Ends at the first request where": the spec's table, for a start in regulation. */
function endOf(g: Coached, from: number, row: Row): number {
  const period = req(g, from).state?.period;
  let closed = false;
  for (let i = from + 1; i < g.steps.length; i++) {
    closed ||= stepAt(g, i).endedDrive != null;
    const at = stepAt(g, i).request?.state;
    if (at == null) return i;
    if (row === "drive" && closed && at.phase !== "try") return i;
    if (row === "quarter" && (at.period !== period || at.phase === "overtimeToss")) return i;
    if (row === "half" && at.period === 3) return i;
  }
  throw new Error("no end");
}

const his = (r: Rig): boolean => r.game().menu !== null;
const line = (r: Rig): { label: string; text: string } | null => (r.game() as unknown as { simmed?: { label: string; text: string } | null }).simmed ?? null;
const stretching = (r: Rig): boolean => (r.game() as unknown as { run?: { stretch?: unknown } | null }).run?.stretch !== undefined;
const running = (r: Rig): boolean => (r.game() as unknown as { run?: unknown }).run != null;
const saved = (r: Rig): SaveData => (r.game() as unknown as { save: SaveData }).save;
/** Esc, 4 and the row, by keys. */
function begin(r: Rig, row: Row): void {
  r.key("Escape");
  if (r.top() !== "pause") r.key("Escape");
  r.key("4");
  expect(r.top()).toBe("simAhead");
  r.key(KEY[row]);
  expect(r.top()).toBe("game");
}
async function tick(r: Rig, ms = WAIT): Promise<void> {
  vi.advanceTimersByTime(ms);
  await r.reply();
}
/** Until something is his: a call, Halftime or Final. */
async function playOut(r: Rig, each: () => void = () => undefined): Promise<void> {
  for (let i = 0; i < 700; i++) {
    if (r.top() !== "game" || his(r)) return;
    each();
    await tick(r);
  }
  throw new Error("the stretch never ended");
}
async function pastHalftime(r: Rig): Promise<void> {
  if (r.top() !== "halftime") return;
  r.key("1");
  await flush();
}
const open = (g: Coached, i: number, defense: "auto" | "played" = "played", over?: (m: ToWorker) => FromWorker | null): Promise<Rig> => rig(saveAt(g, i), { defense }, over);

describe("the same answers give the same game, however it is cut up", () => {
  /** A small fixed sequence, so each run of the test makes the same cuts. */
  const cuts = (n: number) => () => {
    n = (Math.imul(n, 1103515245) + 12345) & 0x7fffffff;
    return (n >>> 8) / (0x7fffffff >>> 8);
  };

  it.each([2, 5, 8, 23])("seed %i: stretches of every kind, Take over, reloads (some with an answer out) and Defense flipped", async (seed) => {
    const g = coached(seed);
    const next = cuts(seed);
    const did = { take: 0, reload: 0, out: 0, auto: 0 };
    let r = await open(g, 0, "played");
    for (let guard = 0; r.top() !== "end"; guard++) {
      if (guard > 3000) throw new Error("the game never ended");
      if (r.top() === "halftime") await pastHalftime(r);
      else if (his(r)) {
        const rows = (["drive", "quarter", "half", "game"] as const).filter((k) => k !== "half" || (r.game().request?.state?.period ?? 9) < 3);
        begin(r, rows[Math.floor(next() * rows.length)] as Row);
      } else {
        const x = next();
        if (x < 0.04 && stretching(r)) {
          did.take++;
          r.key("a");
        } else if (x < 0.08) {
          // The page goes away, now and then with the worker's answer never read.
          did.reload++;
          if (next() < 0.5) {
            vi.advanceTimersByTime(400);
            did.out++;
          }
          const defense = next() < 0.5 ? "auto" : "played";
          r = await rig(saved(r), { defense });
        } else {
          if (running(r) && !stretching(r)) did.auto++;
          await tick(r, stretching(r) ? WAIT : 400);
        }
      }
    }
    expect(Math.min(did.take, did.reload, did.out), JSON.stringify(did)).toBeGreaterThan(0);
    expect(r.game().events).toEqual(eventsTo(g, g.steps.length - 1));
    expect(r.game().state).toEqual(stepAt(g, g.steps.length - 1).state);
  });

  it("every answer is handed to the save as it is taken, one at a time", async () => {
    const g = coached(5);
    const r = await open(g, 3);
    const logs: number[] = [];
    Object.assign(r.h.app, { persist: (s: SaveData) => void logs.push(s.log.length) });
    begin(r, "quarter");
    await playOut(r);
    const from = saveAt(g, 3).log.length;
    expect(logs).toEqual(Array.from({ length: endOf(g, 3, "quarter") - 3 }, (_, i) => from + i + 1));
  });

  it("the box score and the win probability chart are the ones the same calls made by hand give", async () => {
    const withChart: Prepared = prepare(loadGameData(), loadClockSense(), "test-data-hash", "test-code-hash", {}, loadWpModel());
    const g = coached(5);
    /** The game from its 30th request, answered either way: its last step and its win probability. */
    const finish = (answer: (i: number, q: DecisionRequest) => ToWorker): FromWorker[] => {
      const out: FromWorker[] = [];
      const s = new Session(withChart, (m) => void out.push(structuredClone(m)));
      s.handle({ t: "resume", save: saveAt(g, 30) });
      for (let i = 30; i < g.steps.length - 1; i++) s.handle(answer(i, req(g, i)));
      s.handle({ t: "box" } as ToWorker);
      return out;
    };
    const log = saveAt(g, g.steps.length - 1).log;
    const simmed = finish((_i, q) => ({ t: "autoAnswer", seq: q.seq, stretch: true }));
    const byHand = finish((_i, q) => ({ t: "answer", answer: log.find((a) => a.seq === q.seq) as DecisionAnswer }));
    const chart = (out: FromWorker[]) => out.find((m) => m.t === "winProbability");
    const box = (out: FromWorker[]) => out.find((m) => m.t === "box");
    expect(chart(simmed)).toEqual(chart(byHand));
    expect(JSON.stringify(chart(simmed))).toContain('"points"');
    expect(box(simmed)).toBeDefined();
    expect(box(simmed)).toEqual(box(byHand));
    // On the page: Final, with that chart's series and no Halftime on the way.
    const r = await open(g, 0);
    const tops = new Set<string>();
    begin(r, "game");
    await playOut(r, () => tops.add(r.top()));
    expect([...tops, r.top()]).toEqual(["game", "end"]);
    r.h.call("onWorker", chart(simmed));
    expect((r.h.app as unknown as { wp: { quick: unknown } }).wp.quick).toMatchObject({ seed: 5 });
  });
});

describe("C1, C7: a stretch started where the game had stopped on something else", () => {
  const STARTS: readonly (readonly [string, readonly number[], (q: DecisionRequest) => boolean])[] = [
    ["a flag on his snap", [1], (q) => q.kind === "penalty" && q.state?.possession === q.team && q.state.phase === "scrimmage"],
    ["a flag on theirs", [2], (q) => q.kind === "penalty" && q.state?.possession !== q.team],
    ["a flag on his kickoff", [3, 7], (q) => q.kind === "penalty" && q.state?.phase === "kickoff"],
    ["his challenge", [1], (q) => q.kind === "challenge"],
    ["a review", [3], (q) => q.kind === "continue" && q.about.what === "underReview"],
    ["the run-off", [8], (q) => q.kind === "runoff"],
    ["his try, after a touchdown", [2, 8], (q) => q.kind === "try"],
    ["their try", [3], (q) => q.kind === "continue" && q.state?.phase === "try"],
    ["his kickoff, after a score", [2], (q) => q.kind === "kickoff" && (q.state?.score.home ?? 0) + (q.state?.score.away ?? 0) > 0],
    ["their kickoff", [1], (q) => q.kind === "continue" && q.state?.phase === "kickoff"],
    ["their kick on 4th down", [1], (q) => q.kind === "continue" && q.state?.phase === "scrimmage" && q.about.what === "theyLineUp"],
  ];

  it.each(STARTS)("%s: each row ends where the table says, and its line counts the log", async (_name, seeds, match) => {
    const { g, i } = where(seeds, match);
    const start = req(g, i).state as NonNullable<DecisionRequest["state"]>;
    for (const row of ["drive", "quarter", "half"] as const) {
      if (row === "half" && start.period > 2) continue;
      const r = await open(g, i);
      await pastHalftime(r);
      begin(r, row);
      await playOut(r);
      const end = endOf(g, i, row);
      const text = line(r);
      const plays = playsOf(eventsTo(g, end).slice(eventsTo(g, i).length));
      const summed = r.game().events;
      await pastHalftime(r);
      expect([row, r.game().request?.seq]).toEqual([row, stepAt(g, end).request?.seq]);
      expect(summed).toEqual(eventsTo(g, end));
      const nick = (t: Team): string => stepAt(g, 0).matchup[t].nickname;
      const drives = g.steps.slice(i + 1, end + 1).flatMap((s) => (s.endedDrive == null ? [] : [s.endedDrive]));
      if (row === "drive") {
        const d = drives.at(-1) as (typeof drives)[number];
        expect(text).toMatchObject({ label: `${nick(d.team)} drive`, text: specSummary(d) });
      } else if (drives.length > 1) {
        const after = (plays.at(-1) as PlayEvent).after.score;
        const [me, them] = [g.human, other(g.human)];
        expect(text).toMatchObject({ label: "Simmed", text: `${plays.length} plays. ${nick(me)} ${after[me] - start.score[me]}, ${nick(them)} ${after[them] - start.score[them]}.` });
      }
      // The box score is the log's.
      const rules = prepared().data.engine.rules;
      const box = (events: unknown, final: unknown) => boxScore({ events, final } as Parameters<typeof boxScore>[0], rules);
      expect(box(r.game().events, r.game().state)).toEqual(box(eventsTo(g, end), stepAt(g, end).state));
    }
  });

  it("Take over before a drive has ended says how many plays ran and the points in them", async () => {
    const { g, i } = where([1], (q, h, k) => q.kind === "offenseCall" && [1, 2, 3].every((n) => stepAt(h, k + n).endedDrive == null && req(h, k + n).kind === "offenseCall"));
    const r = await open(g, i);
    begin(r, "drive");
    await tick(r);
    await tick(r);
    r.key("a");
    const n = playsOf(eventsTo(g, i + 2).slice(eventsTo(g, i).length)).length;
    const [me, them] = [g.human, other(g.human)];
    expect(line(r)).toMatchObject({ label: "Simmed", text: `${n} play${n === 1 ? "" : "s"}. ${stepAt(g, 0).matchup[me].nickname} 0, ${stepAt(g, 0).matchup[them].nickname} 0.` });
  });
});

describe("overtime", () => {
  it.each([["his", 24], ["theirs", 117]] as const)("the toss is %s: End of the 4th quarter stops there, and End of the game plays on to a Final", async (_whose, seed) => {
    const { g, i } = where([seed], (q) => q.kind === "offenseCall" && q.state?.period === 4);
    const toss = g.steps.findIndex((s) => s.request?.state?.phase === "overtimeToss");
    const r = await open(g, i);
    begin(r, "quarter");
    await playOut(r);
    expect(r.game().request?.seq).toBe(req(g, toss).seq);
    expect(r.game().events).toEqual(eventsTo(g, toss));
    begin(r, "game");
    await playOut(r);
    expect(r.top()).toBe("end");
    expect(r.game().events).toEqual(eventsTo(g, g.steps.length - 1));
  });

  it("taking over at the toss leaves the choice to him, and the coach goes on from the one he made", async () => {
    const { g, i } = where([24], (q) => q.kind === "overtimeToss" && q.state?.possession === q.team);
    const r = await open(g, i);
    begin(r, "game");
    r.key("a");
    expect(r.sent).toEqual([]);
    const opts = r.game().request?.screens[0]?.options.map((o) => o.id) ?? [];
    const kick = opts.find((o) => o !== "receive") as string;
    r.h.call("sendAnswer", r.game(), { seq: r.game().request?.seq, path: [kick] });
    await r.reply();
    vi.advanceTimersByTime(GUARD);
    if (his(r)) begin(r, "game");
    await playOut(r);
    expect(r.top()).toBe("end");
    expect(saved(r).log.find((a) => a.seq === req(g, i).seq)?.path).toEqual([kick]);
  });
});

describe("keys, taps and a hidden page during a run", () => {
  const MASH = ["Escape", "l", "m", "d", "t", "r", "Backspace", "1", "2", "3", "4", "5", "7", "Enter", " ", "ArrowDown", "ArrowLeft"];

  it("no key but A changes what happens: one answer a request, the same game and nothing opened", async () => {
    const { g, i } = where([5], (q) => q.kind === "offenseCall" && q.state?.period === 1);
    const r = await open(g, i);
    begin(r, "quarter");
    const mash = (): void => {
      for (const k of MASH) if (stretching(r)) r.key(k);
      expect(r.top()).toBe("game");
    };
    await playOut(r, () => {
      mash();
      vi.advanceTimersByTime(WAIT);
      // The answer is out.
      mash();
    });
    const end = endOf(g, i, "quarter");
    expect(r.sent.map((m) => (m.t === "autoAnswer" ? [m.seq, m.stretch] : m))).toEqual(g.steps.slice(i, end).map((s) => [s.request?.seq, true]));
    expect(r.game().events).toEqual(eventsTo(g, end));
    expect(r.setting()).toBe("played");
  });

  it("Space skips the play being shown and S changes the speed, without ending the stretch", async () => {
    const { g, i } = where([1, 2, 3], (q, h, k) => h.steps[k + 1] !== undefined && playsOf(stepAt(h, k + 1).events).some(scoreMoved) && q.kind === "offenseCall");
    const r = await open(g, i);
    const skip = vi.fn();
    (r.h.app["animator"] as unknown as { skip: unknown }).skip = skip;
    begin(r, "game");
    const go = r.holdAnimation();
    await tick(r);
    expect(r.animated).toHaveLength(1);
    r.key(" ");
    r.key("s");
    expect(skip).toHaveBeenCalledTimes(1);
    expect((r.h.app["settings"] as unknown as { speed: string }).speed).toBe("2x");
    expect(stretching(r)).toBe(true);
    // Nothing is answered while the play is on the field.
    vi.advanceTimersByTime(5000);
    expect(r.sent).toHaveLength(1);
    go();
    await flush();
    await tick(r);
    expect(r.sent).toHaveLength(2);
  });

  it("every play that scored or turned the ball over is shown, and most others are not", async () => {
    for (const seed of [1, 2, 3]) {
      const g = coached(seed);
      const r = await open(g, 0);
      r.animated.length = 0;
      begin(r, "game");
      await playOut(r);
      const plays = playsOf(r.game().events);
      const shown = new Set(r.animated);
      expect(plays.filter(scoreMoved).filter((p) => !shown.has(p))).toEqual([]);
      expect(shown.size).toBeLessThan(plays.length / 3);
    }
  });

  it("a row pressed twice starts one stretch and sends one answer", async () => {
    const { g, i } = where([1], (q) => q.kind === "offenseCall");
    for (const row of ["drive", "game"] as const) {
      const r = await open(g, i);
      begin(r, row);
      r.key(KEY[row]);
      r.key(KEY[row], true);
      vi.advanceTimersByTime(WAIT);
      vi.advanceTimersByTime(1000);
      expect(r.sent).toEqual([{ t: "autoAnswer", seq: req(g, i).seq, stretch: true }]);
    }
  });

  it("C9: by touch alone: Menu, Sim ahead, a row; Take over; another row to its end", async () => {
    const { g, i } = where([1], (q) => q.kind === "offenseCall" && q.state?.period === 1);
    const r = await open(g, i);
    Object.assign(r.h.app, { inputMode: "touch", clicks: new ClickPicker<unknown>(), heldKey: null });
    /** A finger down and up on the row with this key. */
    const tap = (key: string): void => {
      const b = new FakeEl("button");
      b.setAttribute("data-key", key);
      r.h.panel.replaceChildren(b);
      (document as unknown as { elementFromPoint: unknown }).elementFromPoint = () => b;
      const e = { clientX: 5, clientY: 5, button: 0, pointerType: "touch", target: b, preventDefault: () => undefined };
      r.h.call("onRowPointerDown", e);
      vi.advanceTimersByTime(60);
      r.h.call("onRowPointerUp", e);
    };
    /** The play bar's button with these words, as drawn now. */
    const bar = (words: string): void => {
      const app = r.h.app as unknown as { root: { rail: FakeEl } };
      Object.assign(app, { phoneChrome: () => ({ left: 0, width: 390, bandBottom: 60, stripBottom: 100, height: 844 }), railPlay: null, phoneStrip: () => new FakeEl("div"), measureThisPlay: () => undefined });
      r.h.call("renderPhoneRail");
      const all = app.root.rail.all();
      expect(all.filter((e) => e.has("bar-btn")).map((e) => e.textContent.replace(/ \S*x$/, ""))).toEqual(["Speed", "Skip", "Take over"]);
      const b = all.find((e) => e.has("bar-btn") && e.textContent.startsWith(words)) as FakeEl;
      b.fire("pointerdown", { pointerType: "touch" });
      b.click();
    };
    const rows = (): string[] => r.h.call<ScreenModel>("screenModel").rows.map((x) => x.key);
    tap("Esc");
    if (r.top() !== "pause") tap("Esc");
    expect(r.top()).toBe("pause");
    expect(rows().length).toBeLessThanOrEqual(7);
    tap("4");
    expect(r.top()).toBe("simAhead");
    vi.advanceTimersByTime(GUARD);
    expect(rows().length).toBeLessThanOrEqual(7);
    tap("3");
    expect(stretching(r)).toBe(true);
    await tick(r);
    // The phone's "This play" block: where it is going, then the last play in short.
    r.h.call("renderPhoneRail");
    const app = r.h.app as unknown as { root: { rail: FakeEl } };
    const at = r.sent.length;
    if (stretching(r) && !his(r)) bar("Take over");
    const said = app.root.rail.all().filter((e) => e.has("run-line")).map((e) => e.textContent);
    expect(said[0]).toBe("Simming to the end of the half");
    expect(said).toHaveLength(2);
    expect(said[1]).not.toBe("");
    vi.advanceTimersByTime(5000);
    expect(r.sent).toHaveLength(at);
    expect(his(r)).toBe(true);
    tap("Esc");
    if (r.top() !== "pause") tap("Esc");
    tap("4");
    vi.advanceTimersByTime(GUARD);
    tap("3");
    await playOut(r);
    expect(r.top()).toBe("halftime");
  });

  it("C11: the page hidden with an answer out: the reply is taken, and the next answer waits until it shows", async () => {
    const { g, i } = where([1], (q, h, k) => q.kind === "offenseCall" && [1, 2].every((n) => !playsOf(stepAt(h, k + n).events).some(scoreMoved)));
    const r = await open(g, i);
    begin(r, "game");
    vi.advanceTimersByTime(WAIT);
    const doc = document as unknown as { hidden: boolean };
    doc.hidden = true;
    await r.reply();
    vi.advanceTimersByTime(60_000);
    expect(r.sent).toHaveLength(1);
    // Take over's key while it is hidden never comes; back, the stretch goes on where it was.
    doc.hidden = false;
    r.h.call("onVisibility", false);
    expect(r.sent).toHaveLength(2);
    expect(r.sent[1]).toEqual({ t: "autoAnswer", seq: req(g, i + 1).seq, stretch: true });
    doc.hidden = false;
  });
});

describe("C10: a call the coach can't make", () => {
  const fail = (m: ToWorker, seq: number): FromWorker | null => (m.t === "autoAnswer" && m.seq === seq ? { t: "answerError", code: "autoFailed", message: "forced" } : null);

  it("on their snap with Defense on Auto: it is his, once, and Auto doesn't try it either", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { g, i } = where([1, 2], (q, h, k) => q.kind === "offenseCall" && specOwns(req(h, k + 1)));
    const bad = req(g, i + 1).seq;
    const r = await open(g, i, "auto", (m) => fail(m, bad));
    begin(r, "game");
    await playOut(r);
    vi.advanceTimersByTime(10_000);
    await r.reply();
    expect(r.sent.filter((m) => m.t === "autoAnswer" && m.seq === bad)).toHaveLength(1);
    expect([r.game().request?.seq, r.status(), his(r), running(r)]).toEqual([bad, FAILED, true, false]);
    expect(r.setting()).toBe("auto");
  });

  it("a flag on their snap with Defense on Auto: the same, though its play has still to be shown", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { g, i } = where([1, 2, 3], (q) => q.kind === "penalty" && specOwns(q));
    const bad = req(g, i).seq;
    const r = await open(g, i - 1, "auto", (m) => fail(m, bad));
    // Auto has their snap before the flag: it is taken over, then handed to the stretch with Defense on Auto again.
    if (!his(r)) r.key("a");
    begin(r, "game");
    Object.assign(r.h.app["settings"] as object, { defense: "auto" });
    await playOut(r);
    vi.advanceTimersByTime(10_000);
    await r.reply();
    vi.advanceTimersByTime(10_000);
    expect(r.sent.filter((m) => m.t === "autoAnswer" && m.seq === bad)).toHaveLength(1);
    expect([r.game().request?.seq, r.status(), his(r), running(r)]).toEqual([bad, FAILED, true, false]);
  });

  it("the very first call: he makes it, and the next stretch goes on to Final", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { g, i } = where([2], (q) => q.kind === "offenseCall" && q.state?.period === 4);
    const bad = req(g, i).seq;
    const r = await open(g, i, "played", (m) => fail(m, bad));
    begin(r, "game");
    await playOut(r);
    expect([r.sent.length, r.status(), r.game().request?.seq]).toEqual([1, FAILED, bad]);
    // Asked again, it fails again: still his, never a hang.
    begin(r, "game");
    await playOut(r);
    expect([r.sent.length, r.status(), r.game().request?.seq]).toEqual([2, FAILED, bad]);
    await answerByKeys(r);
    await r.reply();
    if (his(r)) begin(r, "game");
    await playOut(r);
    expect(r.top()).toBe("end");
    expect(r.game().events.slice(0, eventsTo(g, i).length)).toEqual(eventsTo(g, i));
  });
});

describe("After it", () => {
  /** A stretch that ends on his call, with a call of the coach's behind it. */
  const ended = (): { g: Coached; i: number } => where([1, 2, 3, 4, 5, 6], (q, h, k) => q.kind === "offenseCall" && q.state?.period === 1 && stepAt(h, endOf(h, k, "quarter")).request?.kind === "offenseCall");

  it("Same call is the coach's last call, not his own from before", async () => {
    const { g, i } = ended();
    const r = await open(g, i);
    begin(r, "quarter");
    await playOut(r);
    const end = endOf(g, i, "quarter");
    const want = req(g, end);
    expect(want.kind === "offenseCall" && want.sameCall).toBeTruthy();
    expect(r.game().request).toEqual(want);
    // The last call in the log that was a play of his offense, by the ids in its path.
    const calls = saveAt(g, end).log.filter((a) => g.steps.some((s) => s.request?.seq === a.seq && s.request.kind === "offenseCall") && a.path.length > 1);
    const last = calls.at(-1) as DecisionAnswer;
    expect(calls.indexOf(last)).toBeGreaterThan(0);
    expect(JSON.stringify((want as Extract<DecisionRequest, { kind: "offenseCall" }>).sameCall)).toContain(last.path.at(-1) as string);
    const same = r.h.call<{ option?: string; label: string }[]>("currentRows").find((x) => x.option === "sameCall");
    expect(same?.label).toMatch(/^Same call: ./);
  });

  it("no seconds per call are logged for simmed calls; his next one counts from the end of the stretch", async () => {
    const { g, i } = ended();
    const r = await open(g, i);
    vi.advanceTimersByTime(7000);
    begin(r, "quarter");
    await playOut(r);
    expect(readLog()?.deadBallSeconds ?? []).toEqual([]);
    vi.advanceTimersByTime(3000);
    await answerByKeys(r);
    expect(readLog()?.deadBallSeconds).toEqual([3]);
    // The same after Take over: from the press, not from when the coach's wait began.
    store.clear();
    const t = await open(g, i);
    vi.advanceTimersByTime(7000);
    begin(t, "game");
    vi.advanceTimersByTime(20);
    t.key("a");
    vi.advanceTimersByTime(2000);
    await answerByKeys(t);
    expect(readLog()?.deadBallSeconds).toEqual([2]);
  });

  it("a half-made call is dropped: the coach answers the whole request", async () => {
    const { g, i } = where([1], (q) => q.kind === "offenseCall");
    const r = await open(g, i);
    r.key("1");
    expect((r.game().menu as { screens: unknown[] }).screens.length).toBeGreaterThan(1);
    begin(r, "drive");
    await tick(r);
    expect(saved(r).log).toEqual(saveAt(g, i + 1).log);
  });
});

describe("C12: before the coin toss is settled", () => {
  it("off at the toss and at its result, whichever team called it, and on at the first real request", async () => {
    const seen = new Set<string>();
    for (const [seed, human] of [[5, "home"], [5, "away"], [6, "home"], [6, "away"]] as const) {
      let now: Step | null = null;
      const s = new Session(prepared(), (m) => void (isStep(m) && (now = structuredClone(m))));
      s.handle({ t: "newGame", leagueSeed: 2026, seed, human });
      for (let settled = false; !settled; ) {
        const step = now as unknown as Step;
        const q = step.request as DecisionRequest;
        settled = q.state !== null;
        if (!settled) seen.add(q.kind);
        const r = await rig(step.save as SaveData, { defense: "played" });
        r.key("Escape");
        if (r.top() !== "pause") r.key("Escape");
        const row = r.h.call<ScreenModel>("screenModel").rows.find((x) => x.label === "Sim ahead");
        expect(row).toMatchObject(settled ? { on: true } : { on: false, reason: "after the coin toss" });
        if (!settled) s.handle({ t: "answer", answer: { seq: q.seq, path: [q.kind === "toss" ? "defer" : "continue"] } });
      }
    }
    expect([...seen].sort()).toEqual(["continue", "toss"]);
  });
});
