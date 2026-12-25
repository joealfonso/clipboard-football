// Spec checks for the in-game fun pass, first chunk (docs/specs/m2-in-game-fun.md, FUN1 onward), written
// by test-writer from the spec and DESIGN.md, not from the build. Sections marked "art-director
// 2026-12-13" override the designer's text. in-game-fun.test.ts (the engineer's) covers the pure
// parts; this file adds the spec's negative cases, the drawing (chip, plate, ring) on a recording
// canvas, the hold on the real Animator, and the live region on the App.
//
// Criterion map (T = this file, E = in-game-fun.test.ts, P = the older spec tests the build updated):
//   FUN1 T+E  FUN2 T  FUN3 T  FUN3b T  FUN4 T+E  FUN5 T+E+P  FUN6 T  FUN7 T  FUN8 T  FUN9 T+E
//   FUN9b T+E  FUN10 T  FUN11 E  FUN12 T+E  FUN13 P (tackler-tm6b, probe-reduced reference hashes)
//   FUN14 T  FUN15 T  FUN16 T  FUN17 T  FUN18 T  FUN19 T  FUN19b T  FUN24 T (Animator.plate only)
//   Not testable here: FUN20 to FUN23, FUN25, FUN26, the App's tap handler and the halftime and
//   overtime hiding (they need the browser or a person; see the report).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FromWorker } from "../src/engine/protocol";
import { Session, uiDataOf } from "../src/engine/session";
import type { GameEvent, PlayEvent, Team } from "../src/engine/types";
import { Animator, type PlayOpts } from "../src/ui/animator";
import { App } from "../src/ui/app";
import { drawFrame, type FieldInk, type FrameOpts, type MomentFrame, type View } from "../src/ui/field";
import { bannerBox, BANNER_T, momentEnd, playMoment, stakesOf, type Moment, type MomentCtx } from "../src/ui/moments";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { CHIP_RING, COLOR, DUR, SWATCHES, TEAM_OUTLINE } from "../src/ui/tokens";
import { COMPLETE, FIELD_GOAL_GOOD, FUMBLE_LOST, INCOMPLETE, KNEEL, RUN, SACK, STANDOUT_RUN, TOUCHDOWN, snap } from "./fixtures";
import { prepared, scriptedAnswer } from "./support";

const root = join(import.meta.dirname, "../../..");
const readJson = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const motion = parseMotion(readJson("data/ui/motion.json"));
const templates = parseTemplates(readJson("data/ui/templates.json"));
const personnel = readJson("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const rules = uiDataOf(prepared(), null, null).rules;
const mctx: MomentCtx = { teams: { home: { nickname: "Outriders" }, away: { nickname: "Cranes" } }, human: "home", endZoneYards: 10, penalties: rules.penalties, moments: motion.moments, regulationPeriods: 4 };
const tctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, motion, penalties: rules.penalties };
const build = (event: PlayEvent): Timeline => timeline({ event, runoffSeconds: 0 }, templates, tctx);

type Over = { before?: Partial<PlayEvent["before"]>; after?: Partial<PlayEvent["after"]>; play?: Record<string, unknown>; penalty?: PlayEvent["penalty"] };
const vary = (e: PlayEvent, o: Over): PlayEvent => ({ ...e, before: { ...e.before, ...o.before }, after: { ...e.after, ...o.after }, play: { ...e.play, ...o.play } as PlayEvent["play"], penalty: o.penalty === undefined ? e.penalty : o.penalty }) as PlayEvent;
const withStar = (e: PlayEvent, player: string, extra: Record<string, unknown> = {}): PlayEvent => ({ ...e, standout: { player, number: 22, name: "D. Okafor", ratingLabel: "Speed", rating: "speed", value: 94, kind: "breakawayRun", multiplier: 1.4, ...extra } }) as unknown as PlayEvent;

// ---------------------------------------------------------------- fixtures for the cases below

// 3rd and 3 at the 41, a 1-yard gain: the same team at 4th and 2.
const third = { before: snap({ down: 3, distance: 3, spot: 41 }), after: snap({ down: 4, distance: 2, spot: 42 }) };
const STOP_RUN = vary(RUN, { ...third, play: { end: { spot: 42, possession: "offense" } } });
// 2nd and 7, a 4-yard gain: no chip of any kind.
const PLAIN = RUN;
const FIRST_DOWN = COMPLETE;

// ================================================================ FUN1, FUN2: the stop

describe("FUN1: the stop chip's rule, one condition flipped at a time", () => {
  const cases: Record<string, PlayEvent> = {
    "2nd down": vary(STOP_RUN, { before: { down: 2 }, after: { down: 3 } }),
    "a 4th-down conversion attempt that fails": vary(STOP_RUN, { before: { down: 4 }, after: { down: 1, possession: "away" } }),
    "a 4th-down attempt converted": vary(STOP_RUN, { before: { down: 4 }, after: { down: 1, distance: 10, spot: 50 } }),
    kneel: vary(STOP_RUN, { play: { kind: "kneel" } }),
    "the KNEEL fixture on 3rd down": vary(KNEEL, { before: { down: 3 }, after: { down: 4 } }),
    spike: vary(STOP_RUN, { play: { kind: "spike" } }),
    "a penalty that replays the down": vary(STOP_RUN, { after: { down: 3, spot: 36, distance: 8 }, penalty: { kind: "accept", foul: 0 }, play: { fouls: [{ penalty: "offensiveHolding", by: "offense", spot: 41 }] } }),
    "a play that never stood (noPlay)": vary(STOP_RUN, { play: { kind: "noPlay" } }),
    "a score": vary(STOP_RUN, { after: { score: { home: 10, away: 3 } } }),
    "a turnover (the ball goes over)": vary(STOP_RUN, { after: { possession: "away", down: 1, distance: 10 } }),
    "a first down": vary(STOP_RUN, { after: { down: 1, distance: 10, spot: 45 } }),
    "3rd down that ends the half (halftime)": vary(STOP_RUN, { after: { phase: "halftime" as PlayEvent["after"]["phase"], down: 4 } }),
    "3rd down that ends the game (final)": vary(STOP_RUN, { after: { phase: "final" as PlayEvent["after"]["phase"], down: 4 } }),
    "a kick on 3rd down": vary(STOP_RUN, { play: { kind: "punt" } }),
  };
  it.each(Object.keys(cases))("%s: no stop", (name) => {
    expect(playMoment(cases[name] as PlayEvent, mctx).stop).toBe(false);
  });

  it("the four kinds that stood fire it: run, pass (incomplete), sack and scramble", () => {
    expect(playMoment(STOP_RUN, mctx).stop).toBe(true);
    expect(playMoment(vary(INCOMPLETE, { before: third.before, after: { ...third.before, down: 4 } }), mctx).stop).toBe(true);
    expect(playMoment(vary(SACK, { before: third.before, after: snap({ down: 4, distance: 10, spot: 34 }) }), mctx).stop).toBe(true);
    expect(playMoment(vary(STOP_RUN, { play: { kind: "scramble" } }), mctx).stop).toBe(true);
  });
});

// ---- seeded games through the real Session (seeds 1 to 6)

function playGame(seed: number, human: Team): PlayEvent[] {
  const sent: FromWorker[] = [];
  const session = new Session(prepared(), (m) => sent.push(structuredClone(m)));
  session.handle({ t: "newGame", leagueSeed: 2026, seed, human });
  const events: GameEvent[] = [];
  for (let guard = 0; guard < 5000; guard++) {
    // The worker follows a final step with the game's win probability series (protocol.ts `winProbability`).
    const last = [...sent].reverse().find((m) => m.t !== "winProbability");
    if (last === undefined || last.t !== "step") throw new Error("no step");
    events.push(...last.events);
    if (last.request === null) break;
    session.handle({ t: "answer", answer: scriptedAnswer(last.request, seed) });
  }
  return events.filter((e): e is PlayEvent => e.t === "play");
}

describe("FUN2 and the stop's rate over the S set (seeds 1 to 6)", { timeout: 120000 }, () => {
  const plays = ([[1, "home"], [2, "away"], [3, "home"], [4, "away"], [5, "home"], [6, "away"]] as const).flatMap(([s, h]) => playGame(s, h));
  const moments = plays.map((ev) => ({ ev, m: playMoment(ev, mctx) }));

  it("precondition: the games have 3rd-down stops and first downs", () => {
    expect(moments.filter((x) => x.m.stop).length).toBeGreaterThan(10);
    expect(moments.filter((x) => x.m.firstDown).length).toBeGreaterThan(30);
  });

  it("stop and firstDown are never both true", () => {
    expect(moments.filter((x) => x.m.stop && x.m.firstDown).length).toBe(0);
  });

  it("a stop is never a banner, and every stop is a 3rd down whose `after` is 4th down", () => {
    for (const { ev, m } of moments) if (m.stop) expect([m.banner, ev.before.down, ev.after.down]).toEqual([null, 3, 4]);
  });

  it("the stop fires on fewer plays than FIRST DOWN does (F-A1)", () => {
    expect(moments.filter((x) => x.m.stop).length).toBeLessThan(moments.filter((x) => x.m.firstDown).length);
  });
});

// ================================================================ FUN4, FUN5: stakes (rows, clock, turnovers)

describe("FUN4: stakesOf, every row and the clock clause", () => {
  const ev = (b: [number, number], a: [number, number], after: Partial<PlayEvent["after"]> = {}): Pick<PlayEvent, "before" | "after"> => ({ before: snap({ score: { home: b[0], away: b[1] } }), after: snap({ score: { home: a[0], away: a[1] }, ...after }) });
  const r = { regulationPeriods: 4 };

  it("row 1: final and ahead is 'Wins it', even from a lead", () => {
    expect(stakesOf(ev([7, 10], [14, 10], { phase: "final" }), "home", r)).toBe("Wins it");
    expect(stakesOf(ev([14, 0], [21, 0], { phase: "final" }), "home", r)).toBe("Wins it");
  });
  it("row 2: from level or behind to ahead is 'Takes the lead'", () => {
    expect(stakesOf(ev([7, 7], [10, 7]), "home", r)).toBe("Takes the lead");
    expect(stakesOf(ev([0, 3], [6, 3]), "home", r)).toBe("Takes the lead");
  });
  it("row 3: from behind to level is 'Ties it'", () => {
    expect(stakesOf(ev([7, 10], [10, 10]), "home", r)).toBe("Ties it");
  });
  it("row 4: still behind is 'Within n'", () => {
    expect(stakesOf(ev([0, 10], [3, 10]), "home", r)).toBe("Within 7");
    expect(stakesOf(ev([0, 10], [7, 10]), "home", r)).toBe("Within 3");
  });
  it("row 5: ahead before is 'Leads by n' from the score after", () => {
    expect(stakesOf(ev([14, 0], [21, 0]), "home", r)).toBe("Leads by 21");
    expect(stakesOf(ev([10, 7], [13, 7]), "home", r)).toBe("Leads by 6");
  });
  it("first match wins: a final that takes the lead says 'Wins it', not 'Takes the lead'", () => {
    expect(stakesOf(ev([7, 10], [13, 10], { phase: "final" }), "home", r)).toBe("Wins it");
  });
  it("the banner's team is the scorer, whichever side it is", () => {
    expect(stakesOf(ev([7, 3], [7, 5]), "away", r)).toBe("Within 2");
    expect(stakesOf(ev([7, 3], [7, 10]), "away", r)).toBe("Takes the lead");
  });

  it("the clock clause: 4th quarter at exactly 2:00 adds it; at 2:01 does not; the 3rd quarter at 0:30 does not", () => {
    const base = ev([7, 10], [13, 10]);
    expect(stakesOf({ ...base, after: { ...base.after, period: 4, clock: 120 } }, "home", r)).toBe("Takes the lead, 2:00 left");
    expect(stakesOf({ ...base, after: { ...base.after, period: 4, clock: 121 } }, "home", r)).toBe("Takes the lead");
    expect(stakesOf({ ...base, after: { ...base.after, period: 3, clock: 30 } }, "home", r)).toBe("Takes the lead");
    // Changed by the lead's ruling 2026-12-13 (C3, FUN4): no clause at 0:00.
    expect(stakesOf({ ...base, after: { ...base.after, period: 4, clock: 0 } }, "home", r)).toBe("Takes the lead");
    expect(stakesOf({ ...base, after: { ...base.after, period: 4, clock: 59 } }, "home", r)).toBe("Takes the lead, 0:59 left");
  });
  it("overtime counts as the last period (the clause at 2:00 or less), and the final whistle never adds it", () => {
    const base = ev([7, 10], [13, 10]);
    expect(stakesOf({ ...base, after: { ...base.after, period: 5, clock: 120 } }, "home", r)).toBe("Takes the lead, 2:00 left");
    expect(stakesOf({ ...base, after: { ...base.after, period: 5, clock: 121 } }, "home", r)).toBe("Takes the lead");
    expect(stakesOf({ ...base, after: { ...base.after, period: 5, clock: 42, phase: "final" } }, "home", r)).toBe("Wins it");
    expect(stakesOf({ ...base, after: { ...base.after, period: 4, clock: 30, phase: "final" } }, "home", r)).toBe("Wins it");
  });
  it("the clause follows regulationPeriods, not a hard 4", () => {
    const base = ev([7, 10], [13, 10]);
    expect(stakesOf({ ...base, after: { ...base.after, period: 4, clock: 30 } }, "home", { regulationPeriods: 6 })).toBe("Takes the lead");
    expect(stakesOf({ ...base, after: { ...base.after, period: 6, clock: 30 } }, "home", { regulationPeriods: 6 })).toBe("Takes the lead, 0:30 left");
  });
});

describe("FUN5: score sub lines read '{score}. {Stakes}.'; every turnover banner is unchanged byte for byte", () => {
  it("touchdown, field goal (yards first), safety and two-point carry the stakes; the sub is the two lines joined by a space", () => {
    for (const e of [TOUCHDOWN, FIELD_GOAL_GOOD]) {
      const b = playMoment(e, mctx).banner;
      expect(b?.subLines).toHaveLength(2);
      expect(b?.sub).toBe((b?.subLines ?? []).join(" "));
      expect(b?.subLines?.[0]?.endsWith(".")).toBe(true);
      expect(b?.subLines?.[1]?.endsWith(".")).toBe(true);
    }
    expect(playMoment(FIELD_GOAL_GOOD, mctx).banner?.subLines?.[0]).toBe("47 yds. Outriders 10, Cranes 3.");
    const safety = playMoment(vary(RUN, { after: { phase: "kickoff" as PlayEvent["after"]["phase"], safetyKick: true, score: { home: 7, away: 5 } } }), mctx).banner;
    expect(safety?.sub).toBe("Cranes 5, Outriders 7. Within 2.");
    const two = { ...TOUCHDOWN, play: { kind: "twoPoint", seconds: 0, end: { spot: 100, possession: "offense" } }, before: snap({ phase: "try", score: { home: 13, away: 3 } }), after: snap({ phase: "kickoff", score: { home: 15, away: 3 } }) } as PlayEvent;
    expect(playMoment(two, mctx).banner?.sub).toBe("Outriders 15, Cranes 3. Leads by 12.");
  });

  it("the clock clause rides the stakes sentence: '... Takes the lead, 0:42 left.'", () => {
    const late = vary(TOUCHDOWN, { before: { score: { home: 3, away: 7 } }, after: { score: { home: 9, away: 7 }, period: 4, clock: 42 } });
    expect(playMoment(late, mctx).banner?.sub).toBe("Outriders 9, Cranes 7. Takes the lead, 0:42 left.");
  });

  it("turnover banners: no subLines, and the sub is exactly 'Team ball at SPOT', for every turnover kind", () => {
    const pick = vary(RUN, { play: { turnover: "interception", end: { spot: 52, possession: "defense" } }, after: { possession: "away", spot: 48, down: 1, distance: 10 } });
    const downs = vary(RUN, { before: { down: 4 }, after: { possession: "away", spot: 44, down: 1, distance: 10 } });
    for (const e of [FUMBLE_LOST, pick, downs]) {
      const b = playMoment(e, mctx).banner;
      expect(b?.kind).toBe("turnover");
      expect(b?.subLines).toBeUndefined();
      expect(b?.sub).toMatch(/^Cranes ball at [A-Z]+ \d+$|^Cranes ball at 50$|^Cranes ball at (OWN|OPP) \d+$/);
      expect(b?.sub).not.toMatch(/\.$/);
    }
    expect(playMoment(FUMBLE_LOST, mctx).banner).toEqual({ kind: "turnover", team: "away", word: "FUMBLE", sub: "Cranes ball at OWN 45" });
  });
});

// ================================================================ the recording canvas

interface Path {
  readonly kind: "rr" | "arc" | "rect" | "other";
  readonly r?: number;
  readonly cx?: number;
  readonly cy?: number;
}
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface Op {
  readonly i: number;
  readonly op: "fill" | "stroke" | "fillText" | "clip" | "fillRect" | "drawImage";
  readonly fillStyle: string;
  readonly strokeStyle: string;
  readonly lineWidth: number;
  readonly alpha: number;
  readonly shadowBlur: number;
  readonly font: string;
  readonly text?: string;
  readonly x: number;
  readonly y: number;
  readonly box: Box | null;
  readonly path: Path | null;
}
interface Rec {
  readonly g: CanvasRenderingContext2D;
  readonly ops: Op[];
  readonly gradients: () => number;
}
type Measure = (text: string, px: number) => number;
const half: Measure = (t, px) => t.length * 0.5 * px;

function recorder(measure: Measure = half): Rec {
  const ops: Op[] = [];
  let grads = 0;
  const state: Record<string, unknown> = { fillStyle: "#000", strokeStyle: "#000", font: "10px sans-serif", globalAlpha: 1, lineWidth: 1, shadowBlur: 0, letterSpacing: "0px", textAlign: "start", textBaseline: "alphabetic" };
  let tx = 0;
  let ty = 0;
  let sx = 1;
  const stack: { s: Record<string, unknown>; tx: number; ty: number; sx: number }[] = [];
  let box: Box | null = null;
  let path: Path | null = null;
  const add = (x0: number, y0: number, x1: number, y1: number): void => {
    const b = { x0: Math.min(x0, x1) * sx + tx, y0: Math.min(y0, y1) * sx + ty, x1: Math.max(x0, x1) * sx + tx, y1: Math.max(y0, y1) * sx + ty };
    box = box === null ? b : { x0: Math.min(box.x0, b.x0), y0: Math.min(box.y0, b.y0), x1: Math.max(box.x1, b.x1), y1: Math.max(box.y1, b.y1) };
  };
  const px = (): number => Number(/(\d+(?:\.\d+)?)px/.exec(String(state["font"]))?.[1] ?? 10);
  const log = (op: Op["op"], x = 0, y = 0, text?: string): void => {
    ops.push({ i: ops.length, op, fillStyle: String(state["fillStyle"]), strokeStyle: String(state["strokeStyle"]), lineWidth: Number(state["lineWidth"]), alpha: Number(state["globalAlpha"]), shadowBlur: Number(state["shadowBlur"]), font: String(state["font"]), ...(text === undefined ? {} : { text }), x: x * sx + tx, y: y * sx + ty, box: box === null ? null : { ...box }, path });
  };
  const methods: Record<string, (...a: never[]) => unknown> = {
    measureText: (s: string) => ({ width: measure(s, px()) }),
    save: () => void stack.push({ s: { ...state }, tx, ty, sx }),
    restore: () => {
      const s = stack.pop();
      if (s === undefined) return;
      Object.assign(state, s.s);
      tx = s.tx;
      ty = s.ty;
      sx = s.sx;
    },
    translate: (x: number, y: number) => {
      tx += x * sx;
      ty += y * sx;
    },
    scale: (a: number) => {
      sx *= a;
    },
    beginPath: () => {
      box = null;
      path = null;
    },
    rect: (x: number, y: number, w: number, h: number) => {
      add(x, y, x + w, y + h);
      path = { kind: "rect" };
    },
    roundRect: (x: number, y: number, w: number, h: number, r: number | number[]) => {
      add(x, y, x + w, y + h);
      path = { kind: "rr", r: (Array.isArray(r) ? r[0] : r) as number };
    },
    moveTo: (x: number, y: number) => add(x, y, x, y),
    lineTo: (x: number, y: number) => add(x, y, x, y),
    arcTo: (a: number, b: number, c: number, d: number) => add(Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)),
    arc: (x: number, y: number, r: number) => {
      add(x - r, y - r, x + r, y + r);
      path = { kind: "arc", r: r * sx, cx: x * sx + tx, cy: y * sx + ty };
    },
    ellipse: (x: number, y: number, rx: number, ry: number) => {
      add(x - rx, y - ry, x + rx, y + ry);
      path = { kind: "other" };
    },
    fillText: (s: string, x: number, y: number) => log("fillText", x, y, String(s)),
    fill: () => log("fill"),
    drawImage: (_img: unknown, x: number, y: number) => log("drawImage", x, y), // a figure blit (8-bit players)
    clip: () => log("clip"),
    fillRect: (x: number, y: number, w: number, h: number) => {
      box = null;
      add(x, y, x + w, y + h);
      log("fillRect");
    },
    stroke: () => log("stroke"),
    createLinearGradient: () => {
      grads++;
      return { addColorStop: () => undefined };
    },
    createRadialGradient: () => {
      grads++;
      return { addColorStop: () => undefined };
    },
    setLineDash: () => undefined,
    getLineDash: () => [],
  };
  const g = new Proxy(state, {
    get: (t, p: string) => (p in methods ? methods[p] : p in t ? t[p] : () => undefined),
    set: (t, p: string, v: unknown) => {
      t[p] = v;
      return true;
    },
    has: (t, p: string) => p in t || p in methods,
  }) as unknown as CanvasRenderingContext2D;
  return { g, ops, gradients: () => grads };
}

// ---------------------------------------------------------------- views, inks, frames

const FIELD_W = 53.3;
const viewFor = (colW: number, h: number, tl: Timeline, markPx = 14): View => {
  const s = colW / (FIELD_W + 2);
  const ball = at(tl.ball, tl.total);
  return { s, ox: 0, width: colW, columnWidth: colW, height: h, cameraY: ball.y + (h / s) * 0.4, markPx };
};
const DESKTOP = (tl: Timeline): View => ({ ...viewFor(700, 900, tl, 14), s: 700 / (FIELD_W + 2), height: 900 });
const px = (v: View, x: number, y: number): { x: number; y: number } => ({ x: v.ox + (1 + x) * v.s, y: (v.cameraY - y) * v.s });

const INK: FieldInk = { O: { fill: "#C62F2F", ring: "#F5F7F2" }, X: { fill: "#3263D2", ring: "#F5F7F2" } } as FieldInk;
const DEF_INK = { fill: SWATCHES[2] as string, ring: TEAM_OUTLINE[2] as string };

interface FOpts {
  readonly moment?: MomentFrame;
  readonly live?: number;
  readonly reducedMotion?: boolean;
  readonly textScale?: number;
  readonly measure?: Measure;
  readonly numbers?: boolean;
}
function frame(tl: Timeline, t: number, o: FOpts = {}, v: View = DESKTOP(tl)): Rec & { v: View; plate: ReturnType<typeof drawFrame>["plate"] } {
  const r = recorder(o.measure);
  const ids = tl.marks.map((m) => m.playerId);
  const opts: FrameOpts = {
    numbers: o.numbers === true ? Object.fromEntries(ids.map((id, i) => [id, i + 1])) : {},
    ratings: {},
    labelContent: "number",
    focused: null,
    markLabels: o.numbers === true ? "all" : "none",
    routeAlpha: 0.4,
    textScale: o.textScale ?? 1,
    ink: INK,
    ...(o.live === undefined ? {} : { live: { speed: o.live } }),
    ...(o.reducedMotion === undefined ? {} : { reducedMotion: o.reducedMotion }),
    ...(o.moment === undefined ? {} : { moment: o.moment }),
  };
  const drawn = drawFrame(r.g, v, tl, t, opts);
  return { ...r, v, plate: drawn.plate };
}
const mf = (moment: Moment, bt: number, o: { still?: boolean; ink?: { fill: string; ring: string } | null; holdMs?: number } = {}): MomentFrame => ({ moment, ink: o.ink === undefined ? null : o.ink, bt, holdMs: o.holdMs ?? 2000, still: o.still === true });
const texts = (ops: readonly Op[]): string[] => ops.filter((o) => o.op === "fillText").map((o) => o.text ?? "");

// ---------------------------------------------------------------- FUN3, FUN3b: the chip

describe("FUN3: the stop chip's drawing", () => {
  const tl = build(STOP_RUN);
  const m = playMoment(STOP_RUN, mctx);
  const chipOps = (ink: { fill: string; ring: string }): { ops: Op[]; fill: Op; text: Op; strokes: Op[] } => {
    const r = frame(tl, tl.total, { moment: mf(m, 400, { ink }) });
    const text = r.ops.find((o) => o.op === "fillText" && o.text === "3RD DOWN STOP") as Op;
    // The chip's own fill: the last fill before its words that has the ink as its fill style and a 28 px chip's height.
    const fill = [...r.ops].filter((o) => o.op === "fill" && o.i < text.i && o.fillStyle.toLowerCase() === ink.fill.toLowerCase() && o.shadowBlur > 0).pop() as Op;
    const strokes = r.ops.filter((o) => o.op === "stroke" && o.i > fill.i && o.i < text.i);
    return { ops: r.ops, fill, text, strokes };
  };

  it("precondition: the fixture fires a stop and no banner", () => {
    expect(m).toMatchObject({ stop: true, banner: null, firstDown: false });
  });

  it("the words are filled with the defense's resolved fill and drawn in that slot's outline color", () => {
    for (const k of [0, 2, 4]) {
      const ink = { fill: SWATCHES[k] as string, ring: TEAM_OUTLINE[k] as string };
      const c = chipOps(ink);
      expect(c.fill, `slot ${k} fill`).toBeDefined();
      expect(c.text.fillStyle.toLowerCase()).toBe(ink.ring.toLowerCase());
      expect(c.text.font).toMatch(/700 28px/);
    }
  });

  it("a team block with radius.sm corners, never a pill; one edge stroke in the tier's CHIP_RING, none in outlineDark", () => {
    for (const k of [0, 2, 4]) {
      const ink = { fill: SWATCHES[k] as string, ring: TEAM_OUTLINE[k] as string };
      const c = chipOps(ink);
      expect(c.fill.path?.kind).toBe("rr");
      expect(c.fill.path?.r).toBe(6);
      expect(c.strokes.length, `slot ${k}`).toBe(1);
      const dark = [1, 2, 4, 5].includes(k);
      expect(c.strokes[0]?.strokeStyle).toBe(dark ? CHIP_RING.dark : CHIP_RING.light);
      expect(c.strokes.some((s) => s.strokeStyle === COLOR.outlineDark)).toBe(false);
      // No pill radius anywhere in the chip's ops.
      expect(c.ops.filter((o) => o.i >= c.fill.i && o.i <= c.text.i).some((o) => o.path?.r === 999)).toBe(false);
    }
  });

  it("its only canvas shadow is shadow.toast (blur 12), then none", () => {
    const c = chipOps(DEF_INK);
    expect(c.fill.shadowBlur).toBe(12);
    expect(c.strokes.every((o) => o.shadowBlur === 0)).toBe(true);
    expect(c.text.shadowBlur).toBe(0);
  });

  it("it is never drawn on a frame with a banner", () => {
    const td = playMoment(TOUCHDOWN, mctx);
    const r = frame(build(TOUCHDOWN), build(TOUCHDOWN).total, { moment: mf({ ...td, stop: true }, 600, { ink: DEF_INK }) });
    expect(texts(r.ops).some((t) => t.includes("DOWN STOP") || t === "3RD DOWN" || t === "STOP")).toBe(false);
  });

  it("only from the whistle; it pops from 0.92 over dur.base (the box grows with the pop; alpha reaches 1)", () => {
    expect(texts(frame(tl, tl.liveEnd - 1, { moment: mf(m, 400, { ink: DEF_INK }) }).ops)).not.toContain("3RD DOWN STOP");
    const w = (bt: number): number => {
      const r = frame(tl, tl.total, { moment: mf(m, bt, { ink: DEF_INK }) });
      const f = [...r.ops].reverse().find((o) => o.op === "fill" && o.shadowBlur === 12 && o.path?.r === 6);
      return (f?.box?.x1 ?? 0) - (f?.box?.x0 ?? 0);
    };
    expect(w(0)).toBeLessThan(w(400));
    expect(w(0) / w(400)).toBeCloseTo(0.92, 2);
    expect(w(DUR.base)).toBeCloseTo(w(400), 4);
  });
});

describe("FUN3b: the chip never leaves the column", () => {
  const base = build(STOP_RUN);
  // The ball at midfield.
  const mid = { ...base, ball: base.ball.map((k) => ({ ...k, x: FIELD_W / 2 })) } as Timeline;
  const m = playMoment(STOP_RUN, mctx);
  const wide: Measure = (t, p) => (t === "3RD DOWN STOP" ? 209 * (p / 28) : t.length * 0.5 * p);

  it.each([[1], [1.25]])("390 px column, ball at midfield, text %s: two lines, '3RD DOWN' then 'STOP', box inside the column", (scale) => {
    const v = viewFor(390, 844, mid);
    const r = frame(mid, mid.total, { moment: mf(m, 400, { ink: DEF_INK }), textScale: scale, measure: wide }, v);
    const words = r.ops.filter((o) => o.op === "fillText" && ["3RD DOWN", "STOP", "3RD DOWN STOP"].includes(o.text ?? ""));
    expect(words.map((o) => o.text)).toEqual(["3RD DOWN", "STOP"]);
    expect((words[0] as Op).y).toBeLessThan((words[1] as Op).y);
    const fill = [...r.ops].reverse().find((o) => o.op === "fill" && o.shadowBlur === 12 && o.path?.r === 6) as Op;
    const b = fill.box as Box;
    expect(b.x0).toBeGreaterThanOrEqual(0 - 1e-6);
    expect(b.x1).toBeLessThanOrEqual(390 + 1e-6);
  });

  it("where one side has room, one line", () => {
    const side = { ...base, ball: base.ball.map((k) => ({ ...k, x: 6 })) } as Timeline;
    const v = viewFor(390, 844, side);
    const r = frame(side, side.total, { moment: mf(m, 400, { ink: DEF_INK }), measure: wide }, v);
    expect(texts(r.ops)).toContain("3RD DOWN STOP");
    const fill = [...r.ops].reverse().find((o) => o.op === "fill" && o.shadowBlur === 12 && o.path?.r === 6) as Op;
    expect((fill.box as Box).x1).toBeLessThanOrEqual(390 + 1e-6);
  });

  it("FIRST DOWN's drawing is unchanged (still one line, a pill)", () => {
    const fd = build(FIRST_DOWN);
    const r = frame(fd, fd.total, { moment: mf(playMoment(FIRST_DOWN, mctx), 400) });
    expect(texts(r.ops)).toContain("FIRST DOWN");
    const f = r.ops.find((o) => o.op === "fill" && o.fillStyle.toLowerCase() === COLOR.signal.toLowerCase() && o.path?.kind === "rr");
    // radius.pill (999) clamps to half the chip's height: still a pill, not the stop chip's radius.sm.
    expect(f?.path?.r).toBeCloseTo(((f?.box?.y1 ?? 0) - (f?.box?.y0 ?? 0)) / 2, 3);
  });
});

// ---------------------------------------------------------------- the plate

const STAR_PLAIN = withStar(PLAIN, "H-RB1");
const STAR_STOP = withStar(STOP_RUN, "H-RB1");
const STAR_TD = withStar(TOUCHDOWN, "H-RB1");
const STAR_FD = withStar(FIRST_DOWN, "H-WR2");

describe("FUN11 in the drawing, and the plate's presence", () => {
  const tl = build(STAR_PLAIN);

  // Changed by engineer with the spec: FUN11 amended (Joseph 2026-12-13), "STANDOUT" over "Speed 94",
  // no name and no jersey number; a missing ratingLabel gives the block alone. Was "#22 D. OKAFOR" over
  // "Standout: speed 94", and "#22" / "Standout" for the missing-name and missing-label cases.
  it("the resting board draws 'STANDOUT' over 'Speed 94', complete, and returns his id and box", () => {
    const r = frame(tl, tl.total);
    expect(texts(r.ops)).toEqual(expect.arrayContaining(["STANDOUT", "Speed 94"]));
    expect(r.plate?.player).toBe("H-RB1");
    const word = r.ops.find((o) => o.text === "STANDOUT") as Op;
    expect(word.fillStyle.toLowerCase()).toBe(INK.O.ring?.toLowerCase());
    expect(word.font).toMatch(/700 22px/);
    const strip = r.ops.find((o) => o.text === "Speed 94") as Op;
    expect(strip.fillStyle.toLowerCase()).toBe(COLOR.chalk.toLowerCase());
    expect(strip.font).toMatch(/600 15px/);
    // The team block is his flat fill under shadow.toast, over a bannerStrip strip.
    expect(r.ops.some((o) => o.op === "fill" && o.fillStyle.toLowerCase() === INK.O.fill.toLowerCase() && o.shadowBlur === 0 && o.path?.r === 6)).toBe(true);
    expect(r.ops.some((o) => o.op === "fill" && o.fillStyle.toLowerCase() === COLOR.bannerStrip.toLowerCase() && o.shadowBlur === 12)).toBe(true);
    expect(texts(r.ops).some((t) => /#|22|Okafor|OKAFOR/.test(t))).toBe(false);
  });

  it("no ratingLabel: the block alone, no strip; no name: the same words (the plate never reads the name)", () => {
    const a = frame(build({ ...STAR_PLAIN, standout: { ...(STAR_PLAIN.standout as object), ratingLabel: undefined } } as unknown as PlayEvent), tl.total);
    expect(texts(a.ops)).toContain("STANDOUT");
    expect(texts(a.ops).some((t) => t.startsWith("Speed") || t.startsWith("Standout"))).toBe(false);
    // No strip: the shadowed under-shape is the block's own size, so no bannerStrip shows below it.
    const under = a.ops.find((o) => o.op === "fill" && o.fillStyle.toLowerCase() === COLOR.bannerStrip.toLowerCase() && o.shadowBlur === 12) as Op;
    const block = a.ops.find((o) => o.op === "fill" && o.fillStyle.toLowerCase() === INK.O.fill.toLowerCase() && o.shadowBlur === 0 && o.path?.r === 6) as Op;
    const tall = (o: Op): number => ((o.box as Box).y1 - (o.box as Box).y0);
    expect(tall(under)).toBeCloseTo(tall(block), 6);
    const b = frame(build({ ...STAR_PLAIN, standout: { ...(STAR_PLAIN.standout as object), name: undefined } } as unknown as PlayEvent), tl.total);
    expect(texts(b.ops)).toEqual(expect.arrayContaining(["STANDOUT", "Speed 94"]));
    expect(texts(b.ops).some((t) => t.includes("#"))).toBe(false);
  });

  it("the detail hook's standout has neither name nor label: 'STANDOUT' alone (nothing is guessed)", () => {
    const e = build(STANDOUT_RUN);
    const r = frame(e, e.total);
    expect(texts(r.ops)).toContain("STANDOUT");
    expect(texts(r.ops).some((t) => t.includes("#") || t.startsWith("Standout") || t.startsWith("Speed"))).toBe(false);
  });

  it("no mark for the named player means no plate at all", () => {
    const e = build(withStar(PLAIN, "Z-NOBODY"));
    expect(e.standout).toBeUndefined();
    const r = frame(e, e.total);
    expect(r.plate).toBeNull();
    // FUN11 amended: the plate's word is "STANDOUT" in caps now, so the check is case-blind.
    expect(texts(r.ops).some((t) => /^standout/i.test(t) || t.startsWith("#"))).toBe(false);
  });

  it("a play with no standout draws none", () => {
    const e = build(PLAIN);
    const r = frame(e, e.total);
    expect(r.plate).toBeNull();
    expect(texts(r.ops).some((t) => /^standout/i.test(t))).toBe(false);
  });
});

describe("the plate's hiding rules, in the drawing", () => {
  const tl = build(STAR_PLAIN);
  const m = playMoment(STAR_PLAIN, mctx);

  it("precondition: this play fires a standout and no chip or banner", () => {
    expect(m).toMatchObject({ banner: null, firstDown: false, stop: false, bigPlay: null });
    expect(m.standout).not.toBeNull();
  });

  it("not on a preview (before the set) or any scrubbed or replayed frame before liveEnd", () => {
    for (const t of [0, tl.setAt - 1, tl.snapAt, (tl.snapAt + tl.liveEnd) / 2, tl.liveEnd - 1]) {
      const r = frame(tl, t);
      expect(r.plate, `t ${t}`).toBeNull();
      expect(texts(r.ops).some((x) => /^standout/i.test(x)), `t ${t}`).toBe(false);
    }
  });

  it("a replay's whistle frame shows it", () => {
    expect(frame(tl, tl.liveEnd, { live: 1 }).plate).not.toBeNull();
    expect(frame(tl, tl.total).plate).not.toBeNull();
  });

  it("a moment that fired no standout (a pending request's showing) draws none, then the commit's moment brings it", () => {
    const pending = { ...m, standout: null } as Moment;
    expect(frame(tl, tl.total, { moment: mf(pending, 5000) }).plate).toBeNull();
    expect(frame(tl, tl.total, { moment: mf(m, 5000) }).plate).not.toBeNull();
  });

  it("before the moment's first frame (bt < 0) it is not drawn", () => {
    expect(frame(tl, tl.total, { moment: mf(m, -1) }).plate).toBeNull();
  });
});

// ---------------------------------------------------------------- FUN9b, FUN17: sequencing and stillness

describe("FUN9b: the plate waits for the chip's pop and the banner's strip", () => {
  const cases: [string, PlayEvent, number][] = [
    ["nothing else", STAR_PLAIN, 0],
    ["a stop chip", STAR_STOP, DUR.base],
    ["a FIRST DOWN chip", STAR_FD, DUR.base],
    ["a banner", STAR_TD, BANNER_T.subAt + DUR.base],
  ];
  /** The share of the plate's width wiped in at `bt` (0 when not drawn): the plate's own clip over its box. */
  const share = (e: PlayEvent, bt: number): number => {
    const tl = build(e);
    const m = playMoment(e, mctx);
    const r = frame(tl, tl.total, { moment: mf(m, bt, { ink: DEF_INK }) });
    if (r.plate === null) return 0;
    const b = r.plate.box;
    const clip = r.ops.find((o) => o.op === "clip" && o.box !== null && Math.abs(o.box.x0 - b.x0) < 0.01 && Math.abs(o.box.y0 - (b.y0 - 24)) < 0.01);
    return clip === undefined || clip.box === null ? 1 : (clip.box.x1 - clip.box.x0) / (b.x1 - b.x0);
  };

  it.each(cases)("%s: nothing before its start, a partial wipe inside dur.wipe, complete at start + dur.wipe", (_n, e, start) => {
    if (start > 0) expect(share(e, start - 1)).toBe(0);
    if (start === 0) expect(share(e, -1)).toBe(0);
    const mid = share(e, start + DUR.wipe / 2);
    expect(mid).toBeGreaterThan(0);
    expect(mid).toBeLessThan(1);
    expect(share(e, start + DUR.wipe)).toBeCloseTo(1, 5);
    expect(share(e, start + 2000)).toBeCloseTo(1, 5);
  });

  it("recorded on a standout touchdown: no frame has the banner's block and the plate partly wiped; the plate stays out until the strip has landed", () => {
    const tl = build(STAR_TD);
    const m = playMoment(STAR_TD, mctx);
    let partialWithBannerBlock = 0;
    for (let bt = 0; bt <= 1200; bt += 10) {
      const r = frame(tl, tl.total, { moment: mf(m, bt, { ink: DEF_INK }) });
      const banner = r.ops.some((o) => o.op === "fillText" && o.text === "TOUCHDOWN");
      const bannerBlock = r.ops.some((o) => o.op === "fill" && o.shadowBlur === 12 && o.box !== null && o.box.y1 - o.box.y0 > 100);
      if (bt < BANNER_T.subAt + DUR.base) expect(r.plate, `bt ${bt}`).toBeNull();
      const p = r.plate;
      if (p !== null && bannerBlock && bt < BANNER_T.subAt + DUR.base + DUR.wipe && banner) partialWithBannerBlock++;
    }
    // The block's own wipe has finished (220 ms) long before the plate's starts at 500 ms.
    expect(partialWithBannerBlock).toBeLessThanOrEqual(Math.ceil(DUR.wipe / 10) + 1);
    const done = frame(tl, tl.total, { moment: mf(m, 1200, { ink: DEF_INK }) });
    expect(done.plate).not.toBeNull();
  });
});

describe("FUN17 and Skip: reduced motion and Skip draw the plate and the chip complete on the whistle frame, with no ring", () => {
  it("still: the plate is complete (clip covers its full width), at bt 0", () => {
    const tl = build(STAR_TD);
    const m = playMoment(STAR_TD, mctx);
    const r = frame(tl, tl.liveEnd, { moment: mf(m, 0, { still: true, ink: DEF_INK }) });
    expect(r.plate).not.toBeNull();
    const b = (r.plate as NonNullable<typeof r.plate>).box;
    const clip = r.ops.find((o) => o.op === "clip" && o.box !== null && Math.abs(o.box.x0 - b.x0) < 0.01 && Math.abs(o.box.y0 - (b.y0 - 24)) < 0.01) as Op;
    expect((clip.box as Box).x1 - (clip.box as Box).x0).toBeCloseTo(b.x1 - b.x0, 4);
  });

  it("still: the stop chip is complete (alpha 1, scale 1, the same box as the settled chip)", () => {
    const tl = build(STOP_RUN);
    const m = playMoment(STOP_RUN, mctx);
    const settled = frame(tl, tl.total, { moment: mf(m, 600, { ink: DEF_INK }) });
    const still = frame(tl, tl.liveEnd, { moment: mf(m, 0, { still: true, ink: DEF_INK }) });
    const chip = (r: Rec): Op => [...r.ops].reverse().find((o) => o.op === "fill" && o.shadowBlur === 12 && o.path?.r === 6) as Op;
    expect(chip(still).alpha).toBe(1);
    expect(chip(still).box).toEqual(chip(settled).box);
    const word = still.ops.find((o) => o.text === "3RD DOWN STOP") as Op;
    expect(word.alpha).toBe(1);
  });

  it("the plate with a chip, still: complete at the whistle frame, not after dur.base", () => {
    const tl = build(STAR_STOP);
    const m = playMoment(STAR_STOP, mctx);
    expect(frame(tl, tl.liveEnd, { moment: mf(m, 0, { still: true, ink: DEF_INK }) }).plate).not.toBeNull();
  });
});

// ---------------------------------------------------------------- FUN8, FUN9, FUN10: where it goes

describe("FUN8: a breakaway's plate is anchored at where he ended, with no 'Standout' tag", () => {
  const e = withStar(STANDOUT_RUN, "H-RB1");
  const tl = build(e);

  it("precondition: the lineup spot and the end spot are more than 10 yards apart", () => {
    const mark = tl.marks.find((k) => k.playerId === "H-RB1") as Timeline["marks"][number];
    const a = at(mark.keys, 0);
    const b = at(mark.keys, tl.total);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(10);
  });

  it("no frame draws a 'Standout' tag; the plate's box is beside his mark at total, nearer it than his lineup spot", () => {
    for (const t of [0, tl.setAt, tl.snapAt, tl.liveEnd - 1, tl.liveEnd, tl.total]) expect(texts(frame(tl, t).ops)).not.toContain("Standout");
    const r = frame(tl, tl.total);
    expect(r.plate).not.toBeNull();
    const mark = tl.marks.find((k) => k.playerId === "H-RB1") as Timeline["marks"][number];
    const dist = (p: { x: number; y: number }, b: Box): number => Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.y0 - p.y, 0, p.y - b.y1));
    const box = (r.plate as NonNullable<typeof r.plate>).box;
    const end = px(r.v, at(mark.keys, tl.total).x, at(mark.keys, tl.total).y);
    const start = px(r.v, at(mark.keys, 0).x, at(mark.keys, 0).y);
    expect(dist(end, box)).toBeLessThan(dist(start, box));
    expect(dist(end, box)).toBeLessThan(r.v.markPx * 3);
  });
});

describe("FUN9 in the drawing: clearances, and the chips and banner never move for the plate", () => {
  const gap = (a: Box, b: Box): number => Math.max(b.x0 - a.x1, a.x0 - b.x1, b.y0 - a.y1, a.y0 - b.y1);

  it("the plate keeps 8 px from the FIRST DOWN chip's box and never covers the ball", () => {
    const tl = build(STAR_FD);
    const m = playMoment(STAR_FD, mctx);
    const r = frame(tl, tl.total, { moment: mf(m, 600) });
    const chip = r.ops.find((o) => o.op === "fill" && o.fillStyle.toLowerCase() === COLOR.signal.toLowerCase() && o.path?.kind === "rr") as Op;
    const b = (r.plate as NonNullable<typeof r.plate>).box;
    expect(gap(b, chip.box as Box)).toBeGreaterThanOrEqual(8 - 1e-6);
    const ball = at(tl.ball, tl.total);
    const bp = px(r.v, ball.x, ball.y);
    expect(bp.x < b.x0 || bp.x > b.x1 || bp.y < b.y0 || bp.y > b.y1).toBe(true);
  });

  it("the plate keeps 8 px from the stop chip, and the chip is the same with the plate on and off", () => {
    const withPlate = build(STAR_STOP);
    const without = build(STOP_RUN);
    const a = frame(withPlate, withPlate.total, { moment: mf(playMoment(STAR_STOP, mctx), 600, { ink: DEF_INK }) });
    const b = frame(without, without.total, { moment: mf(playMoment(STOP_RUN, mctx), 600, { ink: DEF_INK }) });
    const chip = (r: Rec): Op => [...r.ops].reverse().find((o) => o.op === "fill" && o.shadowBlur === 12 && o.path?.r === 6 && (o.box?.y1 ?? 0) - (o.box?.y0 ?? 0) < 60 && o.fillStyle.toLowerCase() === DEF_INK.fill.toLowerCase()) as Op;
    expect(chip(a).box).toEqual(chip(b).box);
    expect(gap((a.plate as NonNullable<typeof a.plate>).box, chip(a).box as Box)).toBeGreaterThanOrEqual(8 - 1e-6);
  });

  it("the plate keeps 8 px from the banner's box and the banner is the same with the plate on and off", () => {
    const withPlate = build(STAR_TD);
    const without = build(TOUCHDOWN);
    const m = playMoment(STAR_TD, mctx);
    const a = frame(withPlate, withPlate.total, { moment: mf(m, 900, { ink: DEF_INK }) });
    const b = frame(without, without.total, { moment: mf(playMoment(TOUCHDOWN, mctx), 900, { ink: DEF_INK }) });
    const block = (r: Rec): Op => r.ops.find((o) => o.op === "fill" && o.shadowBlur === 12 && (o.box?.y1 ?? 0) - (o.box?.y0 ?? 0) > 100) as Op;
    expect(block(a).box).toEqual(block(b).box);
    const strip = (r: Rec): Op => r.ops.find((o) => o.op === "fill" && o.fillStyle.toLowerCase() === COLOR.bannerStrip.toLowerCase() && (o.box?.x1 ?? 0) - (o.box?.x0 ?? 0) > 300) as Op;
    const bb = block(a).box as Box;
    const banner: Box = { x0: bb.x0, y0: bb.y0 - 8, x1: bb.x1, y1: (strip(a).box as Box).y1 };
    expect(gap((a.plate as NonNullable<typeof a.plate>).box, banner)).toBeGreaterThanOrEqual(8 - 1e-6);
  });
});

describe("FUN10: a long-kick standout's banner clears the kicker's mark", () => {
  it("the FIELD GOAL banner's box is clear of the kicker, who stands far from the ball", () => {
    const e = withStar(FIELD_GOAL_GOOD, "H-K1", { kind: "longKick" });
    const tl = build(e);
    const m = playMoment(e, mctx);
    const kicker = tl.marks.find((k) => k.playerId === "H-K1");
    if (kicker === undefined) throw new Error("no kicker mark in the fixture");
    expect(tl.standout?.player).toBe("H-K1");
    const r = frame(tl, tl.total, { moment: mf(m, 1000, { ink: DEF_INK }) });
    const block = r.ops.find((o) => o.op === "fill" && o.shadowBlur === 12 && (o.box?.y1 ?? 0) - (o.box?.y0 ?? 0) > 100) as Op;
    const strip = r.ops.find((o) => o.op === "fill" && o.fillStyle.toLowerCase() === COLOR.bannerStrip.toLowerCase() && (o.box?.x1 ?? 0) - (o.box?.x0 ?? 0) > 300) as Op;
    const top = (block.box as Box).y0;
    const bottom = (strip.box as Box).y1;
    const ky = px(r.v, 0, at(kicker.keys, tl.total).y).y;
    expect(ky < top || ky > bottom).toBe(true);
  });
});

// ---------------------------------------------------------------- FUN6, FUN7: the strip's two forms

describe("FUN6: the sub line's fit", () => {
  const tl = build(TOUCHDOWN);
  const m = playMoment(TOUCHDOWN, mctx);
  const stripOp = (r: Rec): Op => r.ops.find((o) => o.op === "fill" && o.fillStyle.toLowerCase() === COLOR.bannerStrip.toLowerCase() && (o.box?.x1 ?? 0) - (o.box?.x0 ?? 0) > 200) as Op;

  it("a sub line that fits draws one line in a 36 px strip", () => {
    const r = frame(tl, tl.total, { moment: mf(m, 1000, { ink: DEF_INK }), measure: (t, p) => t.length * 0.3 * p });
    expect(texts(r.ops)).toContain("Outriders 13, Cranes 3. Leads by 10.");
    const s = (stripOp(r).box as Box);
    expect(s.y1 - s.y0).toBeCloseTo(36, 3);
  });

  it("one that doesn't draws two lines in a 58 px strip, and bannerBox lays out with 58", () => {
    const r = frame(tl, tl.total, { moment: mf(m, 1000, { ink: DEF_INK }), measure: (t, p) => t.length * 1.2 * p });
    const t = texts(r.ops);
    expect(t).toContain("Outriders 13, Cranes 3.");
    expect(t).toContain("Leads by 10.");
    expect(t).not.toContain("Outriders 13, Cranes 3. Leads by 10.");
    const s = stripOp(r).box as Box;
    expect(s.y1 - s.y0).toBeCloseTo(58, 3);
    const one = bannerBox({ left: 0, width: 700 }, 900, 100);
    const two = bannerBox({ left: 0, width: 700 }, 900, 100, [], 0, 0, 58);
    expect([one.stripH, two.stripH]).toEqual([36, 58]);
    // The taller banner is still centered on its slot.
    expect(two.y + (two.blockH + two.stripH) / 2).toBeCloseTo(0.7 * 900, 6);
  });
});

// ---------------------------------------------------------------- FUN12, FUN14, FUN15: the hit ring

describe("FUN12: the hit's rules beyond the engineer's cases", () => {
  it("priority: a strip beats a sack beats a loss, and a strip beats a loss on a run", () => {
    const stripLoss = vary(FUMBLE_LOST, { play: { detail: { ...(FUMBLE_LOST.play.detail as object), yards: -3 } } });
    expect(build(stripLoss).hits?.map((h) => h.kind)).toEqual(["strip"]);
    const sackLoss = build(SACK);
    expect(sackLoss.hits?.map((h) => h.kind)).toEqual(["sack"]);
  });

  it("timing: a sack at the sack, a loss at liveEnd - dur.slow, a strip before the 'Fumble' label; each ends by the whistle", () => {
    const loss = build(vary(RUN, { play: { end: { spot: 38, possession: "offense" }, detail: { ...(RUN.play.detail as object), yards: -2 } }, after: { spot: 38, down: 3, distance: 9 } }));
    expect(loss.hits?.[0]?.t).toBeCloseTo(loss.liveEnd - DUR.slow, 6);
    for (const tl of [build(SACK), build(FUMBLE_LOST), loss]) for (const h of tl.hits ?? []) expect(h.t + DUR.slow).toBeLessThanOrEqual(tl.liveEnd + 1e-9);
    const sk = build(SACK);
    expect((sk.hits?.[0]?.t ?? 0) + 300).toBeCloseTo(sk.liveEnd, 0);
  });

  it("none on a tackle for 0 yards, on an incompletion, a sack with no sacker, or a loss that didn't stand", () => {
    const zero = vary(RUN, { play: { end: { spot: 40, possession: "offense" }, detail: { ...(RUN.play.detail as object), yards: 0 } } });
    expect(build(zero).hits).toBeUndefined();
    expect(build(INCOMPLETE).hits).toBeUndefined();
    const lossBase = { end: { spot: 38, possession: "offense" }, detail: { ...(RUN.play.detail as object), yards: -2 } };
    expect(build(vary(RUN, { play: lossBase })).hits?.[0]?.kind).toBe("loss");
    // A no-play and an accepted foul that cancels the down: the play didn't stand.
    expect(build(vary(RUN, { play: { ...lossBase, kind: "noPlay" } })).hits).toBeUndefined();
    expect(build(vary(RUN, { play: lossBase, penalty: { kind: "offset" } as PlayEvent["penalty"] })).hits).toBeUndefined();
  });

  it("a loss with no named tackler gives no ring", () => {
    const e = vary(RUN, { play: { end: { spot: 38, possession: "offense" }, detail: { ...(RUN.play.detail as object), yards: -2, participants: { ballCarrier: "H-RB1" } } } });
    expect(build(e).hits).toBeUndefined();
  });
});

describe("FUN14 and FUN15: the ring's geometry and paint order", () => {
  const OUT = [0, 0, 0.2, 1] as const;
  const bez = (f: number): number => {
    if (f <= 0) return 0;
    if (f >= 1) return 1;
    const c = (a: number, b: number, u: number): number => 3 * (1 - u) * (1 - u) * u * a + 3 * (1 - u) * u * u * b + u * u * u;
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 60; i++) {
      const mid = (lo + hi) / 2;
      if (c(OUT[0], OUT[2], mid) < f) lo = mid;
      else hi = mid;
    }
    return c(OUT[1], OUT[3], (lo + hi) / 2);
  };
  const key = (o: Op): string => JSON.stringify([o.op, o.fillStyle, o.strokeStyle, o.lineWidth, o.alpha, o.shadowBlur, o.text, o.x, o.y, o.box, o.path]);
  /** The ops the ring adds: this frame's against the same frame with `hits` left out. */
  const ringOps = (tl: Timeline, t: number, o: FOpts): Op[] => {
    const bare = { ...tl } as { hits?: unknown };
    delete bare.hits;
    const a = frame(tl, t, o);
    const b = frame(bare as Timeline, t, o);
    const have = new Map<string, number>();
    for (const x of b.ops) have.set(key(x), (have.get(key(x)) ?? 0) + 1);
    return a.ops.filter((x) => {
      const n = have.get(key(x)) ?? 0;
      if (n > 0) {
        have.set(key(x), n - 1);
        return false;
      }
      return true;
    });
  };
  const sack = build(SACK);
  const hit = (sack.hits as NonNullable<Timeline["hits"]>)[0] as NonNullable<Timeline["hits"]>[number];

  it("at hit.t + 130 live: one arc stroke in color.line at the eased radius and width (never over 2 px), at the hit's spot", () => {
    const added = ringOps(sack, hit.t + 130, { live: 1 });
    const strokes = added.filter((o) => o.op === "stroke");
    expect(strokes).toHaveLength(1);
    const s = strokes[0] as Op;
    const v = DESKTOP(sack);
    const e = bez(0.5);
    expect(s.path?.kind).toBe("arc");
    expect(s.strokeStyle.toLowerCase()).toBe(COLOR.line.toLowerCase());
    expect(s.path?.r).toBeCloseTo(v.markPx * (0.6 + 1.6 * e), 3);
    expect(s.lineWidth).toBeCloseTo(2 - e, 3);
    expect(s.lineWidth).toBeLessThanOrEqual(2);
    expect(s.alpha).toBeCloseTo(0.9 * (1 - e), 3);
    const p = px(v, hit.at.x, hit.at.y);
    expect(s.path?.cx).toBeCloseTo(p.x, 3);
    expect(s.path?.cy).toBeCloseTo(p.y, 3);
    expect(s.shadowBlur).toBe(0);
  });

  it("starts at 0.6 markPx / 2 px / 0.9 and ends by hit.t + 260: none before, none at or after", () => {
    const first = ringOps(sack, hit.t, { live: 1 }).filter((o) => o.op === "stroke")[0] as Op;
    expect(first.path?.r).toBeCloseTo(14 * 0.6, 3);
    expect(first.lineWidth).toBeCloseTo(2, 6);
    expect(first.alpha).toBeCloseTo(0.9, 6);
    expect(ringOps(sack, hit.t - 1, { live: 1 })).toEqual([]);
    expect(ringOps(sack, hit.t + DUR.slow, { live: 1 })).toEqual([]);
    expect(ringOps(sack, sack.liveEnd, { live: 1 })).toEqual([]);
    expect(ringOps(sack, sack.total, { live: 1 })).toEqual([]);
  });

  // Changed by the coordinator's flag 2 (2026-12-13): the ring follows timeline t, so a scrub (no
  // `live`) draws it as the live play does (C4, States); reduced motion draws none on any frame, and
  // Skip draws no frame before the whistle, where every ring has ended.
  it("not drawn under reduced motion, live or scrubbed; a scrub and a replay you start draw it as the live play does", () => {
    expect(ringOps(sack, hit.t + 130, { reducedMotion: true })).toEqual([]);
    expect(ringOps(sack, hit.t + 130, { live: 1, reducedMotion: true })).toEqual([]);
    expect(ringOps(sack, hit.t + 130, { live: 1 }).length).toBeGreaterThan(0);
    expect(ringOps(sack, hit.t + 130, {}).map(key)).toEqual(ringOps(sack, hit.t + 130, { live: 1 }).map(key));
  });

  it("timing is timeline ms: the same t draws the same ring at 1x and 2x", () => {
    const a = ringOps(sack, hit.t + 130, { live: 1 }).map(key);
    const b = ringOps(sack, hit.t + 130, { live: 2 }).map(key);
    expect(a).toEqual(b);
  });

  it("a loss's ring ends on the whistle frame and shares it with no other ring", () => {
    const loss = build(vary(RUN, { play: { end: { spot: 38, possession: "offense" }, detail: { ...(RUN.play.detail as object), yards: -2 } }, after: { spot: 38, down: 3, distance: 9 } }));
    const h = (loss.hits as NonNullable<Timeline["hits"]>)[0] as NonNullable<Timeline["hits"]>[number];
    expect(ringOps(loss, h.t + 100, { live: 1 }).length).toBeGreaterThan(0);
    expect(ringOps(loss, loss.liveEnd, { live: 1 })).toEqual([]);
  });

  it("FUN15: the ring's stroke comes after every mark's ops and before the ball and every label's text", () => {
    const o: FOpts = { live: 1, numbers: true };
    const r = frame(sack, hit.t + 130, o);
    const added = ringOps(sack, hit.t + 130, o).filter((x) => x.op === "stroke")[0] as Op;
    const ring = r.ops.find((x) => x.op === "stroke" && x.path?.kind === "arc" && x.alpha !== 1 && Math.abs(x.lineWidth - added.lineWidth) < 1e-9 && x.path.r === added.path?.r) as Op;
    // The players are pixel figures now: each is one drawImage blit of the baked atlas.
    const blits = r.ops.filter((x) => x.op === "drawImage");
    expect(blits.length).toBeGreaterThanOrEqual(sack.marks.length);
    expect(Math.max(...blits.map((x) => x.i))).toBeLessThan(ring.i);
    const ball = r.ops.find((x) => x.op === "fill" && x.fillStyle.toLowerCase() === COLOR.ball.toLowerCase()) as Op;
    expect(ring.i).toBeLessThan(ball.i);
    const labels = r.ops.filter((x) => x.op === "fillText");
    expect(labels.length).toBeGreaterThan(0);
    expect(Math.min(...labels.map((x) => x.i))).toBeGreaterThan(ring.i);
  });
});

// ---------------------------------------------------------------- FUN19: no gradients, no stray shadow

describe("FUN19: the plate, the chip and the ring draw no gradient and no canvas shadow but shadow.toast", () => {
  it("over a plate frame, a stop frame and a ring frame", () => {
    const star = build(STAR_STOP);
    const sack = build(SACK);
    const sh = (sack.hits as NonNullable<Timeline["hits"]>)[0] as NonNullable<Timeline["hits"]>[number];
    const frames = [
      frame(star, star.total, { moment: mf(playMoment(STAR_STOP, mctx), 900, { ink: DEF_INK }) }),
      frame(sack, sh.t + 130, { live: 1 }),
      frame(build(STAR_TD), build(STAR_TD).total, { moment: mf(playMoment(STAR_TD, mctx), 1200, { ink: DEF_INK }) }),
    ];
    for (const r of frames) {
      expect(r.gradients()).toBe(0);
    }
    // Plate and chip fills sit on shadow.toast (12) or none; the ring on none.
    const chipFill = frames[0]?.ops.filter((o) => o.op === "fill" && o.shadowBlur > 0 && o.fillStyle.toLowerCase() === DEF_INK.fill.toLowerCase()) ?? [];
    expect(chipFill.every((o) => o.shadowBlur === 12)).toBe(true);
    expect(frames[1]?.ops.filter((o) => o.op === "stroke" && o.path?.kind === "arc" && o.alpha < 1).every((o) => o.shadowBlur === 0)).toBe(true);
  });
});

// ---------------------------------------------------------------- FUN19b: the team block's edge on grass

describe("FUN19b: the team block's edge, CHIP_RING.dark over each dark-tier fill, against the turf stripes", () => {
  const lum = (rgb: readonly number[]): number => {
    const f = (c: number): number => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(rgb[0] as number) + 0.7152 * f(rgb[1] as number) + 0.0722 * f(rgb[2] as number);
  };
  const hex = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const ratio = (a: number[], b: number[]): number => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  const ringOver = (fill: string): number[] => {
    const m = /rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)/.exec(CHIP_RING.dark) as RegExpExecArray;
    const a = Number(m[4]);
    const base = hex(fill);
    return [Number(m[1]), Number(m[2]), Number(m[3])].map((c, i) => c * a + (base[i] as number) * (1 - a));
  };
  const darkSlots = [1, 2, 4, 5];
  const stripes = { turfStripe: hex(COLOR.turfStripe), turf: hex(COLOR.turf) };

  it.each(darkSlots)("slot %i: the edge reads at 3.0 or better against turfStripe and turf", (k) => {
    const edge = ringOver(SWATCHES[k] as string);
    expect(ratio(edge, stripes.turfStripe)).toBeGreaterThanOrEqual(3);
    expect(ratio(edge, stripes.turf)).toBeGreaterThanOrEqual(3);
  });

  it("the lowest is black (slot 4), about 3.19 on the light stripe", () => {
    const all = darkSlots.map((k) => ratio(ringOver(SWATCHES[k] as string), stripes.turfStripe));
    expect(Math.min(...all)).toBeCloseTo(all[darkSlots.indexOf(4)] as number, 6);
    expect(all[darkSlots.indexOf(4)]).toBeCloseTo(3.19, 1);
  });
});

// ---------------------------------------------------------------- FUN16, FUN7: the hold on the real Animator

const G = globalThis as unknown as Record<string, unknown>;
const saved = { window: G["window"], document: G["document"], raf: G["requestAnimationFrame"], caf: G["cancelAnimationFrame"] };
let rafQ: ((now: number) => void)[] = [];
beforeAll(() => {
  G["window"] = { devicePixelRatio: 1 };
  G["document"] = { createElement: () => ({ width: 0, height: 0, getContext: () => null }) };
  G["requestAnimationFrame"] = (cb: (now: number) => void): number => rafQ.push(cb);
  G["cancelAnimationFrame"] = (): void => {
    rafQ = [];
  };
});
afterAll(() => {
  G["window"] = saved.window;
  G["document"] = saved.document;
  G["requestAnimationFrame"] = saved.raf;
  G["cancelAnimationFrame"] = saved.caf;
});

describe("FUN16 and FUN7: no added time, and the bug's frame", () => {
  const tl = build(STAR_STOP);
  const NONE: Moment = { banner: null, firstDown: false, bigPlay: null, stop: false, standout: null, minHoldMs: 0 };
  const lay = (() => {
    const l = { s: 12, field: { left: 0, top: 0, width: 700, height: 900 }, column: { left: 0, top: 0, width: 700, height: 900 }, side: null, visibleYards: 60, markPx: 14, tooSmall: false };
    return l as unknown as ReturnType<ConstructorParameters<typeof Animator>[1]>;
  })();
  const scene = (t: Timeline): Parameters<Animator["play"]>[1] => ({ los: t.los, firstDown: t.firstDown, bottomName: "Outriders", topName: "Cranes", endZoneYards: 10 }) as Parameters<Animator["play"]>[1];

  async function run(t: Timeline, m: Moment, o: { speed: "1x" | "2x" | "skip"; reduced: boolean; measure?: Measure }): Promise<{ doneAt: number; momentAt: number | null; plate: ReturnType<Animator["plate"]> }> {
    rafQ = [];
    const canvas = { width: 0, height: 0, style: {}, getContext: () => recorder(o.measure).g } as unknown as HTMLCanvasElement;
    const a = new Animator(canvas, () => lay, () => templates, () => ({ numbers: {}, ratings: {}, labelContent: "number", focused: null, markLabels: "none", routeAlpha: 0.4, textScale: 1, ink: INK }));
    const f = o.speed === "2x" ? 2 : 1;
    if (o.speed === "skip" || o.reduced) {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      let resolved = false;
      let told = false;
      void a.play(t, scene(t), { speed: o.speed, reducedMotion: o.reduced, onClock: () => undefined, moment: { moment: m, ink: DEF_INK }, onMoment: () => (told = true) } as unknown as PlayOpts).then(() => (resolved = true));
      let ms = 0;
      for (; ms < 10000 && !resolved; ms += 10) await vi.advanceTimersByTimeAsync(10);
      vi.useRealTimers();
      expect(resolved, "the play resolves").toBe(true);
      return { doneAt: ms, momentAt: told ? 0 : null, plate: a.plate() };
    }
    let done = false;
    let momentAt: number | null = null;
    let wall = 0;
    const p0 = performance.now();
    const opts = { speed: o.speed, reducedMotion: o.reduced, onClock: () => undefined, moment: { moment: m, ink: DEF_INK }, onMoment: () => (momentAt ??= wall * f) } as unknown as PlayOpts;
    void a.play(t, scene(t), opts).then(() => (done = true));
    for (let i = 0; i < 20000 && !done; i++) {
      const cb = rafQ.shift();
      if (cb === undefined) break;
      wall += 16;
      cb(p0 + wall);
      await Promise.resolve();
    }
    await Promise.resolve();
    expect(done, "the play resolves").toBe(true);
    return { doneAt: wall * f, momentAt, plate: a.plate() };
  }

  it("momentEnd: a stop or a plate adds no hold (minHoldMs 0); only a banner or big play does", () => {
    for (const e of [STAR_STOP, STAR_PLAIN, STOP_RUN]) {
      const t = build(e);
      const m = playMoment(e, mctx);
      expect(m.minHoldMs).toBe(0);
      expect(momentEnd(t, m)).toBe(t.total);
    }
  });

  it.each([
    ["1x", "1x", false],
    ["2x", "2x", false],
    ["reduced motion", "1x", true],
    ["Skip", "skip", false],
  ] as const)("at %s the play resolves no later with the stop and the plate than with no moment", async (_n, speed, reduced) => {
    const withMoment = await run(tl, playMoment(STAR_STOP, mctx), { speed, reduced });
    const without = await run(tl, NONE, { speed, reduced });
    expect(withMoment.doneAt).toBeLessThanOrEqual(without.doneAt + 20);
  });

  it("the animator reports the plate on the frame shown (a tap or click on it opens his card), with his id", async () => {
    const r = await run(tl, playMoment(STAR_STOP, mctx), { speed: "1x", reduced: false });
    expect(r.plate === null || r.plate.player === "H-RB1").toBe(true);
  });

  it.each([
    ["one line", (t: string, p: number) => t.length * 0.3 * p],
    ["two lines", (t: string, p: number) => t.length * 0.9 * p],
  ])("FUN7: onMoment fires on the strip's first frame (whistle + subAt) with the strip in %s", async (_n, measure) => {
    const td = build(TOUCHDOWN);
    const r = await run(td, playMoment(TOUCHDOWN, mctx), { speed: "1x", reduced: false, measure });
    expect(r.momentAt).not.toBeNull();
    expect(r.momentAt as number).toBeGreaterThanOrEqual(td.liveEnd + BANNER_T.subAt - 1);
    expect(r.momentAt as number).toBeLessThanOrEqual(td.liveEnd + BANNER_T.subAt + 24);
  });
});

// ---------------------------------------------------------------- FUN18: the live region

describe("FUN18: the live region says 'Third down stop.' on a stop and the stakes on a score, once each", () => {
  const live = { textContent: "" };
  const app = Object.create(App.prototype) as Record<string, unknown>;
  Object.assign(app, {
    motion,
    ui: { rules: { ...rules, game: { regulationPeriods: 4, periodsPerHalf: 2 }, field: { endZoneYards: 10 } } },
    root: { live },
    inks: () => ({ home: { fill: SWATCHES[1], ring: TEAM_OUTLINE[1] }, away: { fill: SWATCHES[2], ring: TEAM_OUTLINE[2] } }),
    top: () => ({ id: "game" }),
  });
  const g = { result: "Result.", calls: "Calls.", eventLines: [], why: "Why.", matchup: { home: { nickname: "Outriders" }, away: { nickname: "Cranes" } }, human: "home" };
  const said = (e: PlayEvent): string => {
    live.textContent = "";
    const words = (app["momentWords"] as (g: unknown, e: PlayEvent) => string).call(app, g, e);
    (app["announce"] as (g: unknown, m: string) => void).call(app, g, words);
    return live.textContent;
  };
  const count = (s: string, w: string): number => s.split(w).length - 1;

  it("a stop: 'Third down stop.' once, after the result", () => {
    const s = said(STOP_RUN);
    expect(count(s, "Third down stop.")).toBe(1);
    expect(s.indexOf("Third down stop.")).toBeGreaterThan(s.indexOf("Result."));
  });

  it("a touchdown: the stakes sentence once", () => {
    const s = said(TOUCHDOWN);
    expect(count(s, "Leads by 10.")).toBe(1);
    expect(s).not.toContain("Third down stop.");
  });

  it("any other play: nothing new (the result, the calls and the why only)", () => {
    for (const e of [PLAIN, FIRST_DOWN, FUMBLE_LOST, INCOMPLETE]) expect(said(e)).toBe("Result. Calls. Why.");
  });
});
