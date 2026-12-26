// Shared by the auto-defense-*.spec.test.ts files (docs/specs/m2-auto-defense.md): whole games walked
// through the worker Session with Auto answering what the spec's table gives it, and the App over a
// real Session with its drawing stubbed. The ownership rule here is the spec's, read on its own
// (specOwns), never the build's.

import { vi } from "vitest";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import { Session, type SaveData } from "../src/engine/session";
import type { DecisionRequest, GameEvent, PlayEvent, Team } from "../src/engine/types";
import type { Settings } from "../src/ui/storage";
import { appHarness, installFakeDom, type AppHarness, type FakeEl } from "./fake-dom";
import { prepared, scriptedAnswer } from "./support";

export type Step = Extract<FromWorker, { t: "step" }>;
export const isStep = (m: FromWorker): m is Step => m.t === "step";
export const other = (t: Team): Team => (t === "home" ? "away" : "home");

/** "A request is Auto's when `state` is not null, `state.possession` is not `team`, and `state.phase` is scrimmage or try." */
export function specOwns(r: DecisionRequest): boolean {
  return r.state !== null && r.state.possession !== r.team && ["scrimmage", "try"].includes(r.state.phase);
}

export interface Walked {
  readonly seed: number;
  readonly human: Team;
  readonly steps: readonly Step[];
  /** auto[i]: the request steps[i] answered was Auto's. */
  readonly auto: readonly boolean[];
  readonly events: readonly GameEvent[];
}

/** One whole game: Auto answers its requests, the scripted human his. */
export function walk(seed: number, human: Team = seed % 2 === 0 ? "home" : "away"): Walked {
  const out: FromWorker[] = [];
  const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
  s.handle({ t: "newGame", leagueSeed: 2026, seed, human });
  const steps: Step[] = [];
  const auto: boolean[] = [];
  let was = false;
  for (let guard = 0; guard < 6000; guard++) {
    const last = out.filter((m) => m.t !== "winProbability").at(-1);
    out.length = 0;
    if (last === undefined || !isStep(last)) throw new Error(`seed ${seed}: ${JSON.stringify(last)?.slice(0, 200)}`);
    steps.push(last);
    auto.push(was);
    if (last.request === null) return { seed, human, steps, auto, events: steps.flatMap((x) => x.events) };
    was = specOwns(last.request);
    s.handle(was ? { t: "autoAnswer", seq: last.request.seq } : { t: "answer", answer: scriptedAnswer(last.request, seed) });
  }
  throw new Error("the game never ended");
}

const walked = new Map<number, Walked>();
export function game(seed: number): Walked {
  let g = walked.get(seed);
  if (g === undefined) walked.set(seed, (g = walk(seed)));
  return g;
}

/**
 * A defense call asked before the run-off, as docs/specs/m2-defensive-timeouts.md words it: the clock
 * runs, he can call a timeout, and it is 1st to 3rd down, the last 5:00 of a half or overtime.
 */
export function askedBeforeRunoff(r: DecisionRequest): boolean {
  if (r.kind !== "defenseCall" || r.onTry || r.state === null) return false;
  const { clockRunning, down, period, clock } = r.state;
  const canStop = r.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true;
  return clockRunning && canStop && !r.events.some((e) => e.t === "runoff") && (down <= 3 || period > 4 || (period % 2 === 0 && clock <= 300));
}

export interface Found {
  readonly g: Walked;
  /** The step that matched, and the step whose request the test starts from. */
  readonly at: number;
  readonly from: number;
  readonly save: SaveData;
  readonly step: Step;
}

/** The first step of the seeded games that matches; `from` picks the step whose save the App resumes (default: the one before). */
export function find(what: string, match: (s: Step, i: number, g: Walked) => boolean, from: (g: Walked, i: number) => number = (_g, i) => i - 1, seeds = 60): Found {
  for (let seed = 1; seed <= seeds; seed++) {
    const g = game(seed);
    for (let i = 1; i < g.steps.length; i++) {
      const s = g.steps[i] as Step;
      if (!match(s, i, g)) continue;
      const f = from(g, i);
      if (f < 0) continue;
      return { g, at: i, from: f, save: (g.steps[f] as Step).save as SaveData, step: s };
    }
  }
  throw new Error(`no game has ${what}`);
}

/** The first step of the stretch of Auto answers that step i ends or sits in: where the run starts. */
export function runStart(g: Walked, i: number): number {
  let f = i;
  while (f > 0 && g.auto[f] === true) f--;
  return f;
}

export const playsOf = (es: readonly GameEvent[]): PlayEvent[] => es.filter((e): e is PlayEvent => e.t === "play");
export const scoreMoved = (p: PlayEvent): boolean => p.after.score.home !== p.before.score.home || p.after.score.away !== p.before.score.away;

export const store = new Map<string, string>();
export function installBrowser(width = 1280, height = 720): void {
  installFakeDom(width, height);
  (globalThis as unknown as Record<string, unknown>)["localStorage"] = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
}

export interface GameNow {
  request: DecisionRequest | null;
  menu: unknown;
  events: GameEvent[];
  state: { score: { home: number; away: number }; playCount: number };
  matchup: Step["matchup"];
}

export interface Rig {
  readonly h: AppHarness;
  /** Every message the App sent, box score requests left out. */
  readonly sent: ToWorker[];
  /** The committed play on the field each time the animator was asked to animate one. */
  readonly animated: (PlayEvent | undefined)[];
  readonly said: string[];
  /** Holds the next animation until the returned function is called. */
  holdAnimation(): () => void;
  game(): GameNow;
  top(): string;
  status(): string;
  setting(): string;
  /** The worker takes what was sent and the App its replies; stops at an overlay or a held animation. */
  reply(): Promise<void>;
  key(k: string, repeat?: boolean): void;
  /** The drive summary on the calling screen's panel, "label|text", or null. */
  summary(): string | null;
  panel(): FakeEl[];
}

/** Lets the App's promise queue run as far as it can without waiting for it to end (Halftime holds it). */
export async function flush(): Promise<void> {
  for (let i = 0; i < 60; i++) await Promise.resolve();
}

const quiet = (): undefined => undefined;

/** The stubs that let the App's own logic run with no drawing. */
export function drawingStubs(r: { animated: Rig["animated"]; said: string[]; now: () => GameNow; hold: () => Promise<void> | null }): Record<string, unknown> {
  const drawn = (): Promise<void> => {
    r.animated.push(playsOf(r.now().events).at(-1));
    return r.hold() ?? Promise.resolve();
  };
  const animator = new Proxy({ play: drawn, replayMoment: drawn, marks: () => [], replayRecord: () => null, cycleSpeed: (s: string) => (s === "1x" ? "2x" : s === "2x" ? "skip" : "1x") } as Record<string, unknown>, { get: (t, p) => (p in t ? t[p as string] : p === "then" ? undefined : quiet) });
  return {
    queue: Promise.resolve(),
    storage: false,
    pressed: null,
    menuEnter: null,
    intro: null,
    previewKey: "",
    screenTrail: { open: quiet, close: () => 0 },
    render: quiet,
    renderStatus: quiet,
    renderTopBar: quiet,
    renderRail: quiet,
    applyMode: quiet,
    say: (t: string) => (t === "" ? undefined : void r.said.push(t)),
    flights: { start: quiet, clear: quiet, get: () => null },
    animator,
  };
}

/** The App over a real Session resumed at `save`. */
export async function rig(save: SaveData, settings: Partial<Settings> & { defense: Settings["defense"] }, over?: (m: ToWorker) => FromWorker | null): Promise<Rig> {
  const out: FromWorker[] = [];
  const s = new Session(prepared(), (m) => out.push(structuredClone(m)));
  s.handle({ t: "resume", save });
  const first = out.filter(isStep).at(-1) as Step;
  const h = appHarness({ matchup: first.matchup, human: first.human, settings });
  const sent: ToWorker[] = [];
  let held: ToWorker[] = [];
  const animated: Rig["animated"] = [];
  const said: string[] = [];
  let hold: Promise<void> | null = null;
  const now = (): GameNow => h.app["game"] as unknown as GameNow;
  Object.assign(h.app, drawingStubs({ animated, said, now, hold: () => hold }), {
    client: { send: (m: ToWorker) => (m.t === "box" ? undefined : void (sent.push(m), held.push(m))) },
  });
  h.call("onWorker", first);
  await flush();
  const r: Rig = {
    h, sent, animated, said,
    holdAnimation() {
      let go: () => void = quiet;
      hold = new Promise((res) => (go = res));
      return () => {
        hold = null;
        go();
      };
    },
    game: now,
    top: () => ((h.app["stack"] as unknown as { id: string }[]).at(-1) as { id: string }).id,
    status: () => h.app["status"] as unknown as string,
    setting: () => (h.app["settings"] as unknown as Settings).defense,
    async reply() {
      const ms = held;
      held = [];
      for (const m of ms) {
        const n = out.length;
        const sub = over?.(m) ?? null;
        if (sub !== null) out.push(sub);
        else s.handle(structuredClone(m));
        for (const x of out.slice(n)) if (x.t !== "winProbability") h.call("onWorker", x);
      }
      await flush();
    },
    key: (k, repeat = false) => h.call("onKey", { key: k, repeat, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: quiet }),
    panel: () => h.call<FakeEl[]>("gamePanel"),
    summary: () => summaryOf(h),
  };
  return r;
}

/** The drive summary as the calling screen's panel draws it. */
export function summaryOf(h: AppHarness): string | null {
  for (const e of h.call<FakeEl[]>("gamePanel")) {
    const block = [e, ...e.all()].find((x) => / drive$/.test(x.attrs.get("aria-label") ?? "") && x.elements.length === 2);
    if (block !== undefined) return block.elements.map((x) => x.textContent).join("|");
  }
  return null;
}

/** On a fake clock: runs the App until a request is his (the calling screen shows it), Halftime, Final or Auto's failure. */
export async function untilHis(r: Rig): Promise<void> {
  for (let i = 0; i < 150; i++) {
    if (r.top() !== "game" || r.game().menu !== null) return;
    vi.advanceTimersByTime(400);
    await r.reply();
  }
  throw new Error("the run never ended");
}

/** Answers the request on the calling screen by its own keys, the first row that calls something each time. */
export async function answerByKeys(r: Rig): Promise<void> {
  for (let i = 0; i < 6 && r.game().menu !== null; i++) {
    const rows = r.h.call<{ key: string; on?: boolean; option?: string }[]>("currentRows");
    const row = rows.find((x) => x.on !== false && x.option !== undefined && x.option !== "timeout");
    if (row === undefined) throw new Error("no row to press");
    r.key(row.key === "Space" ? " " : row.key);
  }
  if (r.game().menu !== null) throw new Error("the request was not answered");
}

/** "7 plays, 48 yards, 3:12. Punt." as the spec words it, from a box score drive. */
export function specSummary(d: { plays: number; yards: number; seconds: number; result: string }): string {
  const words: Record<string, string> = { touchdown: "Touchdown", fieldGoal: "Field goal", missedFieldGoal: "Missed field goal", punt: "Punt", turnover: "Turnover", downs: "Turnover on downs", endOfHalf: "End of half", safety: "Safety" };
  return `${d.plays} ${d.plays === 1 ? "play" : "plays"}, ${d.yards} ${d.yards === 1 ? "yard" : "yards"}, ${Math.floor(d.seconds / 60)}:${String(d.seconds % 60).padStart(2, "0")}. ${words[d.result]}.`;
}
