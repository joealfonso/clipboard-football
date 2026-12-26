// Defense on Auto, the App's run (docs/specs/m2-auto-defense.md): Played by default (AD1), the wait
// (AD8), what plays (AD9), the drive summary (AD10 to AD12, AD14), Halftime (AD19) and the one live
// message (AD22). The App runs over a real worker Session on a fake clock; only the drawing is stubbed.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { boxScore, type Drive } from "@clipboard-football/sim";
import type { GameEvent, PlayEvent } from "../src/engine/types";
import type { SaveData } from "../src/engine/session";
import { playMoment } from "../src/ui/moments";
import { loadSettings } from "../src/ui/storage";
import { answerByKeys, find, flush, game, installBrowser, other, playsOf, rig, runStart, scoreMoved, specOwns, specSummary, store, untilHis, walk, type Found, type Rig, type Step } from "./auto-defense-support";
import type { FakeEl } from "./fake-dom";
import { MOTION } from "./fake-dom";
import { playGame, prepared, scriptedAnswer } from "./support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });
beforeAll(() => installBrowser());
beforeEach(() => {
  store.clear();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  (document as unknown as { hidden: boolean }).hidden = false;
});

const rules = prepared().data.engine.rules;
/** "Only a committed play whose playMoment has a banner or whose score changed." */
function shows(p: PlayEvent, f: Pick<Found, "g">): boolean {
  const ctx = { teams: (f.g.steps[0] as Step).matchup, human: f.g.human, endZoneYards: rules.field.endZoneYards, penalties: rules.penalties ?? {}, moments: MOTION.moments, regulationPeriods: rules.game.regulationPeriods };
  return playMoment(p, ctx).banner !== null || scoreMoved(p);
}
const boxDrives = (r: Rig): readonly Drive[] => boxScore({ events: r.game().events, final: r.game().state } as unknown as Parameters<typeof boxScore>[0], rules).drives;
const label = (f: Found): string => `${(f.g.steps[0] as Step).matchup[other(f.g.human)].nickname} drive`;

/** Their drive that ended this way on Auto, from the first request of the run; his next request in the same half. */
const theirDrive = (result: string, more: (s: Step, i: number, f: Found["g"]) => boolean = () => true): Found =>
  find(`their ${result} drive`, (s, i, g) => g.auto[i] === true && s.endedDrive?.result === result && s.endedDrive.plays >= 3 && !s.events.some((e) => e.t === "endPeriod") && more(s, i, g), runStart);

describe("AD1: Defense is Played with nothing stored", () => {
  it("a missing or unknown stored value is Played; Auto is kept", () => {
    expect(loadSettings().defense).toBe("played");
    store.set("clipboard-football.settings", JSON.stringify({ speed: "2x" }));
    expect(loadSettings().defense).toBe("played");
    store.set("clipboard-football.settings", JSON.stringify({ defense: "sometimes" }));
    expect(loadSettings().defense).toBe("played");
    store.set("clipboard-football.settings", JSON.stringify({ defense: "auto" }));
    expect(loadSettings().defense).toBe("auto");
  });

  it("on Played the App waits on every request, and the game's requests and events are the hand-played ones", async () => {
    const g = playGame(4, "away");
    const first = g.sent.find((m) => m.t === "step") as Step;
    const r = await rig(first.save as SaveData, loadSettings());
    for (const [i, a] of g.answers.entries()) {
      vi.advanceTimersByTime(5000);
      await r.reply();
      while (r.top() !== "game") {
        r.key("Enter");
        await flush();
      }
      expect(r.sent).toHaveLength(i);
      expect(r.game().request).toEqual(g.requests[i]);
      expect(r.summary()).toBeNull();
      r.h.call("sendAnswer", r.game(), a);
      await r.reply();
    }
    expect(r.sent.every((m) => m.t === "answer")).toBe(true);
    expect(r.game().events).toEqual(g.events);
  });
});

describe("AD8: the wait before an answer", () => {
  const cases: [string, () => Found][] = [
    ["defenseCall", () => find("a defense call", (_s, i, g) => g.auto[i] === true && g.steps[i - 1]?.request?.kind === "defenseCall")],
    ["theyLineUp", () => find("a line-up", (_s, i, g) => { const q = g.steps[i - 1]?.request; return q?.kind === "continue" && q.about.what === "theyLineUp"; })],
  ];
  for (const [name, at] of cases)
    for (const speed of ["1x", "2x", "skip"] as const)
      it(`${name} at ${speed}: nothing at 399 ms, the answer at 400 ms`, async () => {
        const f = at();
        const r = await rig(f.save, { defense: "auto", speed, reducedMotion: "off" });
        vi.advanceTimersByTime(399);
        expect(r.sent).toEqual([]);
        vi.advanceTimersByTime(1);
        expect(r.sent).toEqual([{ t: "autoAnswer", seq: r.game().request?.seq }]);
        vi.advanceTimersByTime(5000);
        expect(r.sent).toHaveLength(1);
      });

  it("reduced motion waits as long", async () => {
    const r = await rig((cases[0] as (typeof cases)[number])[1]().save, { defense: "auto", reducedMotion: "on" });
    vi.advanceTimersByTime(399);
    expect(r.sent).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(r.sent).toHaveLength(1);
  });

  for (const kind of ["penalty", "challenge", "underReview", "reviewResult"])
    it(`${kind} is answered at once, and its ruled play isn't shown`, async () => {
      const f = find(kind, (_s, i, g) => { const q = g.steps[i - 1]?.request; return g.auto[i] === true && (q?.kind === "continue" ? q.about.what : q?.kind) === kind; });
      const r = await rig(f.save, { defense: "auto" });
      vi.advanceTimersByTime(0);
      expect(r.sent).toEqual([{ t: "autoAnswer", seq: r.game().request?.seq }]);
      expect(r.animated).toEqual([]);
    });
});

describe("AD9: what plays in a run", () => {
  const play = (what: string, m: (p: PlayEvent) => boolean): Found => find(what, (s, i, g) => g.auto[i] === true && playsOf(s.events).some(m) && playsOf(s.events).length === 1);
  const gain = (p: PlayEvent): number => (p.after.possession === p.before.possession ? p.after.spot - p.before.spot : Number.NaN);
  const cases: [string, number, () => Found][] = [
    ["a 6-yard gain", 0, () => play("a 6-yard gain", (p) => p.play.kind === "run" && p.penalty === null && p.after.phase === "scrimmage" && gain(p) === 6)],
    ["a punt", 0, () => play("a punt", (p) => p.play.kind === "punt" && p.after.phase === "scrimmage" && p.after.possession !== p.before.possession)],
    ["a missed field goal", 0, () => play("a missed field goal", (p) => p.play.kind === "fieldGoal" && !p.play.good)],
    ["a touchdown", 1, () => play("a touchdown", (p) => p.after.phase === "try" && p.after.possession === p.before.possession)],
    ["a made extra point", 1, () => play("a made extra point", (p) => p.play.kind === "extraPoint" && scoreMoved(p))],
    ["a made field goal", 1, () => play("a made field goal", (p) => p.play.kind === "fieldGoal" && p.play.good && scoreMoved(p))],
    ["an interception", 1, () => play("an interception", (p) => p.play.kind === "pass" && p.play.turnover === "interception" && p.after.phase === "scrimmage" && p.after.possession !== p.before.possession)],
    ["a turnover on downs", 1, () => play("a turnover on downs", (p) => p.before.down === 4 && ["run", "pass", "sack"].includes(p.play.kind) && !("turnover" in p.play && p.play.turnover !== undefined && p.play.turnover !== null) && p.after.phase === "scrimmage" && p.after.possession !== p.before.possession)],
  ];
  for (const [name, times, at] of cases)
    it(`${name} plays ${times === 0 ? "never" : "once"}`, async () => {
      const f = at();
      const r = await rig(f.save, { defense: "auto" });
      vi.advanceTimersByTime(400);
      await r.reply();
      const ev = playsOf(f.step.events)[0];
      expect(playsOf(r.game().events).at(-1)).toEqual(ev);
      expect(r.animated.filter((p) => JSON.stringify(p) === JSON.stringify(ev))).toHaveLength(times);
    });

  it("over whole games: in a run exactly the banner and scoring plays, each once; and the App and the worker give the same game", async () => {
    for (const seed of [6, 9]) {
      const g = game(seed);
      const r = await rig((g.steps[0] as Step).save as SaveData, { defense: "auto" });
      const want: PlayEvent[] = [];
      for (let i = 0; i + 1 < g.steps.length; i++) {
        const next = g.steps[i + 1] as Step;
        if (g.auto[i + 1] === true) {
          want.push(...playsOf(next.events).filter((p) => shows(p, { g })));
          vi.advanceTimersByTime(400);
        } else {
          const from = r.animated.length;
          r.h.call("sendAnswer", r.game(), scriptedAnswer(r.game().request as NonNullable<Step["request"]>, seed));
          await r.reply();
          while (r.top() === "halftime") {
            r.key("Enter");
            await flush();
          }
          r.animated.splice(from);
          continue;
        }
        const from = r.animated.length;
        await r.reply();
        while (r.top() === "halftime") {
          r.key("Enter");
          await flush();
        }
        // A request of his that follows the run may show its own ruled play; it commits none.
        if (next.request !== null && !specOwns(next.request) && r.animated.length > from + playsOf(next.events).filter((p) => shows(p, { g })).length) r.animated.pop();
      }
      expect(r.game().events).toEqual(g.events);
      expect(r.animated).toEqual(want);
      expect(want.length).toBeGreaterThan(3);
    }
  });
});

describe("AD10 to AD12 and AD14: the drive summary", () => {
  it("AD10: after their punt, his calling screen's summary is the box score's drive, and the game log lists every play", async () => {
    const f = theirDrive("punt", (s) => s.request?.kind === "offenseCall");
    const r = await rig(f.save, { defense: "auto" });
    await untilHis(r);
    expect(r.game().request?.kind).toBe("offenseCall");
    const box = boxDrives(r).filter((d) => d.team === other(f.g.human)).at(-1) as Drive;
    expect(box).toEqual(f.step.endedDrive);
    expect(r.summary()).toBe(`${label(f)}|${specSummary(box)}`);
    expect(specSummary(box)).toMatch(/Punt\.$/);
    // The box score's own count agrees with the plays in the log.
    const b = boxScore({ events: r.game().events, final: r.game().state } as unknown as Parameters<typeof boxScore>[0], rules);
    Object.assign(r.h.app, { box: { box: b, players: [], events: r.game().events.length, seed: r.game().matchup.seed } });
    const els = r.h.call<FakeEl[]>("gameLogBody", r.game()).flatMap((e) => [e, ...e.all()]);
    const rows = els.filter((e) => /(^|\s)log-play(\s|$)/.test(e.attrs.get("class") ?? ""));
    expect(rows).toHaveLength(playsOf(r.game().events).length);
  });

  it("AD10: it sits directly above the Last play block, which has the last committed play", async () => {
    const f = theirDrive("punt", (s) => s.request?.kind === "offenseCall");
    const r = await rig(f.save, { defense: "auto" });
    await untilHis(r);
    const all = r.panel().flatMap((e) => [e, ...e.all()]);
    const last = all.find((e) => e.attrs.get("aria-label") === "Last play") as FakeEl;
    const kids = (last.parentElement as FakeEl).elements;
    expect(kids[kids.indexOf(last) - 1]?.attrs.get("aria-label")).toBe(label(f));
    expect(r.h.app["game"]).toMatchObject({ lastPlay: playsOf(r.game().events).at(-1) });
  });

  it("it stays while he moves through his menus, and goes when he answers", async () => {
    const f = theirDrive("punt", (s) => s.request?.kind === "offenseCall");
    const r = await rig(f.save, { defense: "auto" });
    await untilHis(r);
    r.key("1");
    expect(r.game().menu).not.toBeNull();
    expect(r.summary()).not.toBeNull();
    r.key("Escape");
    expect(r.summary()).not.toBeNull();
    await answerByKeys(r);
    await r.reply();
    if (r.game().menu === null) await untilHis(r);
    expect(r.summary()).toBeNull();
  });

  const scored = (): Found => theirDrive("touchdown", (s) => s.request?.kind === "defenseCall" || (s.request?.kind === "continue" && s.request.state?.phase === "try"));

  it("AD11: after their touchdown Auto answers the try, and the summary is on the kickoff Continue", async () => {
    const f = scored();
    const r = await rig(f.save, { defense: "auto" });
    await untilHis(r);
    expect(r.game().request).toMatchObject({ kind: "continue", about: { what: "theyKickOff" } });
    expect(r.sent.every((m) => m.t === "autoAnswer")).toBe(true);
    expect(playsOf(r.game().events).at(-1)?.before.phase).toBe("try");
    expect(r.summary()).toBe(`${label(f)}|${specSummary(f.step.endedDrive as Drive)}`);
    expect(r.summary()).toMatch(/Touchdown\.$/);
  });

  it('AD11: with Auto-advance at "Also skip my timeout chances" it is on his next call instead', async () => {
    const f = scored();
    const r = await rig(f.save, { defense: "auto", autoAdvance: "all" });
    await untilHis(r);
    expect(r.sent.at(-1)).toEqual({ t: "answer", answer: { seq: expect.any(Number), path: ["continue"] } });
    expect(r.game().request?.kind).toBe("offenseCall");
    expect(r.summary()).toBe(`${label(f)}|${specSummary(f.step.endedDrive as Drive)}`);
  });

  it("AD12: after his defensive touchdown he gets the try, and the summary ends Turnover.", async () => {
    const f = find("a defensive touchdown", (s, i, g) => g.auto[i] === true && playsOf(s.events).some((p) => p.before.phase === "scrimmage" && p.before.possession !== g.human && p.after.score[g.human] - p.before.score[g.human] >= 6) && s.request?.kind === "try", runStart, 150);
    const r = await rig(f.save, { defense: "auto" });
    await untilHis(r);
    expect(r.game().request).toMatchObject({ kind: "try", team: f.g.human });
    expect(r.summary()).toMatch(/ Turnover\.$/);
    expect(r.summary()).toBe(`${label(f)}|${specSummary(f.step.endedDrive as Drive)}`);
  });

  it("AD14: a drive he took over and finished himself shows no summary", async () => {
    const f = theirDrive("punt");
    const r = await rig(f.save, { defense: "auto" });
    vi.advanceTimersByTime(400);
    // Until the run is on hold again: a flag's answer goes at once.
    for (let n = -1; n !== r.sent.length; ) {
      n = r.sent.length;
      await r.reply();
    }
    const byAuto = r.sent.length;
    r.key("a");
    let hisCalls = 0;
    for (let i = 0; i < 60 && r.game().request?.state?.possession !== f.g.human; i++) {
      if (r.top() !== "game") break;
      expect(r.summary()).toBeNull();
      await answerByKeys(r);
      hisCalls++;
      await r.reply();
    }
    expect(hisCalls).toBeGreaterThan(1);
    expect(r.sent.filter((m) => m.t === "autoAnswer")).toHaveLength(byAuto);
    expect(r.top()).toBe("game");
    expect(r.game().request?.state?.possession).toBe(f.g.human);
    expect(r.game().menu).not.toBeNull();
    expect(r.summary()).toBeNull();
  });

  it("singular: 1 play, 1 yard", async () => {
    const f = find("a one-play drive", (s, i, g) => g.auto[i] === true && s.endedDrive?.plays === 1 && s.request !== null && !specOwns(s.request) && !s.events.some((e) => e.t === "endPeriod"), runStart);
    const r = await rig(f.save, { defense: "auto" });
    await untilHis(r);
    expect(r.summary()).toBe(`${label(f)}|${specSummary(f.step.endedDrive as Drive)}`);
    expect(r.summary()).toContain("|1 play, ");
  });
});

describe("AD19: a half that ends in a run", () => {
  const half = (): Found => find("a half ending in a run", (s, i, g) => g.auto[i] === true && s.events.some((e) => e.t === "endPeriod" && e.period === 2) && s.endedDrive != null && s.request !== null, runStart);

  it("opens Halftime with no summary on it, and the next calling screen shows the summary", async () => {
    const f = half();
    const r = await rig(f.save, { defense: "auto" });
    await untilHis(r);
    expect(r.top()).toBe("halftime");
    const n = r.sent.length;
    vi.advanceTimersByTime(10_000);
    await r.reply();
    expect(r.top()).toBe("halftime");
    expect(r.sent).toHaveLength(n);
    r.key("Enter");
    await flush();
    expect(r.top()).toBe("game");
    await untilHis(r);
    expect(r.summary()).toBe(`${label(f)}|${specSummary(f.step.endedDrive as Drive)}`);
  });
});

describe("AD22: a run says one thing", () => {
  const oneTouchdown = (): Found => {
    // One touchdown and a try that didn't score: the only animated play is the touchdown.
    const f = find("a run whose only animated play is a touchdown", (s, i, g) => {
      if (g.auto[i] !== true || s.request?.state?.phase !== "kickoff" || specOwns(s.request)) return false;
      const evs: GameEvent[] = g.steps.slice(runStart(g, i) + 1, i + 1).flatMap((x) => [...x.events]);
      const big = playsOf(evs).filter((p) => shows(p, { g }));
      return big.length === 1 && big[0]?.after.phase === "try" && !evs.some((e) => e.t === "endPeriod");
    }, runStart, 150);
    return f;
  };

  it("one live message at the run's end: the touchdown, then the summary", async () => {
    const f = oneTouchdown();
    const r = await rig(f.save, { defense: "auto" });
    r.said.length = 0;
    await untilHis(r);
    expect(r.said).toHaveLength(1);
    const drive = f.g.steps.slice(f.from + 1, f.at + 1).map((s) => s.endedDrive).find((d) => d != null) as Drive;
    const tail = `${label(f)}: ${specSummary(drive)}`;
    const said = r.said[0] as string;
    expect(said.endsWith(tail)).toBe(true);
    expect(said.slice(0, -tail.length)).toMatch(/touchdown/i);
    // The touchdown's text is the play's usual live text: what a player who called this defense hears.
    const td = playsOf(f.g.steps.slice(f.from + 1, f.at + 1).flatMap((s) => [...s.events])).find((p) => p.after.phase === "try") as PlayEvent;
    const k = f.g.steps.findIndex((s) => s.events.some((e) => JSON.stringify(e) === JSON.stringify(td)));
    const answer = ((f.g.steps[k] as Step).save as SaveData).log.at(-1);
    const hand = await rig((f.g.steps[k - 1] as Step).save as SaveData, { defense: "played" });
    hand.said.length = 0;
    hand.h.call("sendAnswer", hand.game(), answer);
    await hand.reply();
    expect(said.slice(0, -tail.length).trim()).toBe(hand.said[0]);
  });

  it("a run with nothing animated says only the summary; nothing is said while it goes on", async () => {
    const f = theirDrive("punt", (s) => s.request?.kind === "offenseCall");
    const r = await rig(f.save, { defense: "auto" });
    r.said.length = 0;
    for (let i = 0; i < 100 && r.game().menu === null; i++) {
      expect(r.said).toEqual([]);
      vi.advanceTimersByTime(400);
      await r.reply();
    }
    expect(r.said).toEqual([`${label(f)}: ${specSummary(f.step.endedDrive as Drive)}`]);
  });

  it("the walk used here is repeatable", () => {
    expect(walk(1).events).toEqual(game(1).events);
  });
});
