// Every mark wears the colors of the team it belongs to, the same team's swatch as in the top bar
// (DESIGN.md Shapes: color is the team cue). Checked on drawn frames of whole games through the
// worker Session: the kickoff still before every kick (yours and theirs), and every play's frame at
// the set and at the whistle, kickoffs, onside kicks, punts, field goals, extra points and
// turnovers included. The scene's colors come from fieldTeams with the possession of the state or
// event the frame is drawn from, the same call the app's sceneFor makes.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Matchup } from "../src/engine/protocol";
import type { DecisionRequest, PlayEvent, Team } from "../src/engine/types";
import { drawFrame, FILL_PX, viewOf, type FrameOpts } from "../src/ui/field";
import { cameraAt, layoutFor } from "../src/ui/layout";
import { at } from "../src/ui/motion";
import { kickoffFrame } from "../src/ui/presnap";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { timeline, type Timeline } from "../src/ui/timeline";
import { fieldTeams, matchupSwatches } from "../src/ui/tokens";
import { playGame } from "./support";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const L = layoutFor(1280, 720, templates.field);
const opts: FrameOpts = { numbers: {}, ratings: {}, labelContent: "rating", focused: null, markLabels: "none", routeAlpha: 0.4, textScale: 1 };
const other = (t: Team): Team => (t === "home" ? "away" : "home");

/** A canvas stub that records each stroke: its style, width and the points of its path. */
function strokeRecorder(): { g: CanvasRenderingContext2D; strokes: { style: string; width: number; pts: [number, number][] }[] } {
  const strokes: { style: string; width: number; pts: [number, number][] }[] = [];
  let pts: [number, number][] = [];
  const state: Record<string, unknown> = { strokeStyle: "#000000", fillStyle: "#000000", lineWidth: 1, globalAlpha: 1, font: "10px sans-serif" };
  const g = new Proxy(state, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === "measureText") return (s: string) => ({ width: s.length * 7 });
      if (prop === "beginPath") return () => (pts = []);
      if (prop === "moveTo" || prop === "lineTo") return (x: number, y: number) => pts.push([x, y]);
      if (prop === "arc") return (x: number, y: number, r: number) => pts.push([x - r, y - r], [x + r, y + r]);
      if (prop === "stroke") return () => strokes.push({ style: String(target["strokeStyle"]), width: Number(target["lineWidth"]), pts: [...pts] });
      if (prop === "getLineDash") return () => [];
      return () => undefined;
    },
    set(target, prop: string, value: unknown) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, strokes };
}

/**
 * The fill color each mark was drawn in: the FILL_PX stroke whose path is centered on the mark and
 * no bigger than it. Marks with no such stroke are reported, so a mark drawn some other way fails.
 */
function drawnFills(tl: Timeline, t: number, offense: Team, m: Matchup): Map<string, string> {
  const v = viewOf(L, cameraAt(tl.los, L.visibleYards, templates.field.losFromTop));
  const { g, strokes } = strokeRecorder();
  drawFrame(g, v, tl, t, opts, fieldTeams(m.away.index, m.home.index, offense));
  const out = new Map<string, string>();
  for (const mk of tl.marks) {
    const p = at(mk.keys, t);
    const cx = v.ox + (1 + p.x) * v.s;
    const cy = (v.cameraY - p.y) * v.s;
    // Shape too, since marks can stand on each other (a tackle, a block): an O is one arc (its two
    // bounding points), an X two strokes (four points).
    const hit = strokes.find((s) => {
      if (s.width !== FILL_PX || s.pts.length !== (mk.side === "O" ? 2 : 4)) return false;
      const xs = s.pts.map((q) => q[0]);
      const ys = s.pts.map((q) => q[1]);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      return Math.abs((x0 + x1) / 2 - cx) < 0.01 && Math.abs((y0 + y1) / 2 - cy) < 0.01 && x1 - x0 <= v.markPx && y1 - y0 <= v.markPx;
    });
    out.set(mk.playerId, hit === undefined ? "not drawn" : hit.style.toUpperCase());
  }
  return out;
}

/** Each game is replayed once for the whole file and shared by every case (the cases only read it). */
const played = new Map<string, ReturnType<typeof playOnce>>();
function game(seed: number, human: Team): ReturnType<typeof playOnce> {
  const key = `${seed}:${human}`;
  let g = played.get(key);
  if (g === undefined) {
    g = playOnce(seed, human);
    played.set(key, g);
  }
  return g;
}

function playOnce(seed: number, human: Team) {
  const p = playGame(seed, human);
  const step = p.sent.find((x) => x.t === "step");
  if (step === undefined || step.t !== "step") throw new Error("no step");
  const m = step.matchup;
  const swatch = matchupSwatches(m.away.index, m.home.index);
  const own = { home: new Set(m.home.pool.players.map((x) => x.id)), away: new Set(m.away.pool.players.map((x) => x.id)) };
  const ownerOf = (id: string): Team | null => (own.home.has(id) ? "home" : own.away.has(id) ? "away" : null);
  return { p, m, swatch, ownerOf };
}

const GAMES: readonly [number, Team][] = [
  [1, "home"],
  [2, "away"],
  [5, "home"],
];
// Replayed at collection time, outside every case's timeout.
for (const [seed, human] of GAMES) game(seed, human);


describe("each mark wears its own team's colors (its top-bar swatch)", () => {
  it.each(GAMES)("seed %d, human %s: the kickoff still before every kick, yours and theirs", (seed, human) => {
    const { p, m, swatch } = game(seed, human);
    const kicks = p.requests.filter((r: DecisionRequest) => r.kind === "kickoff" || (r.kind === "continue" && r.about.what === "theyKickOff"));
    expect(kicks.length).toBeGreaterThan(0);
    const wrong: string[] = [];
    for (const r of kicks) {
      // The app's kickoff still (app.ts showPreview): the request's state, the kicker is its possession.
      const s = r.state;
      if (s === null) throw new Error(`kickoff request ${r.seq} has no state`);
      const frame = kickoffFrame({ los: s.spot, humanKicks: s.possession === human, templates, pxPerYard: L.s });
      const fills = drawnFills(frame, 1e9, s.possession, m);
      for (const mk of frame.marks) {
        // `own:` marks are the human's unit, `huddle:` marks the other team's.
        const owner = mk.playerId.startsWith("own:") ? human : other(human);
        const want = swatch[owner].toUpperCase();
        if (fills.get(mk.playerId) !== want) wrong.push(`seq ${r.seq} ${mk.side} ${mk.playerId}: drawn ${fills.get(mk.playerId)}, ${owner}'s swatch ${want}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  // Independent of the possession logic the app (and the case above) use to pick the kicker: the
  // engine's own kickoff play names its kicker, and the kicker's team (from the rosters) must be the
  // O's at the bottom of the still, in that team's swatch, with the receiving team's X's above them.
  it.each(GAMES)("seed %d, human %s: the kickoff still's O's are the team the engine says kicked", (seed, human) => {
    const { p, m, swatch, ownerOf } = game(seed, human);
    const wrong: string[] = [];
    let checked = 0;
    p.sent.forEach((st, i) => {
      if (st.t !== "step" || st.request === null) return;
      const r = st.request;
      if (!(r.kind === "kickoff" || (r.kind === "continue" && r.about.what === "theyKickOff"))) return;
      let kick: PlayEvent | undefined;
      for (const later of p.sent.slice(i + 1)) {
        if (later.t !== "step") continue;
        kick = later.events.find((e): e is PlayEvent => e.t === "play" && (e.play.kind === "kickoff" || e.play.kind === "onsideKick"));
        if (kick !== undefined) break;
      }
      const kickerId = (kick?.play.detail as { participants?: { kicker?: string } } | undefined)?.participants?.kicker;
      const kicker = kickerId === undefined ? null : ownerOf(kickerId);
      if (kicker === null) {
        wrong.push(`seq ${r.seq}: no kicker named by the engine's kickoff (${kickerId})`);
        return;
      }
      const s = r.state;
      if (s === null) throw new Error(`kickoff request ${r.seq} has no state`);
      const frame = kickoffFrame({ los: s.spot, humanKicks: s.possession === human, templates, pxPerYard: L.s });
      const fills = drawnFills(frame, 1e9, s.possession, m);
      const ys = { O: [] as number[], X: [] as number[] };
      for (const mk of frame.marks) {
        ys[mk.side].push(at(mk.keys, 1e9).y);
        const want = (mk.side === "O" ? swatch[kicker] : swatch[other(kicker)]).toUpperCase();
        if (fills.get(mk.playerId) !== want) wrong.push(`seq ${r.seq} ${mk.side} ${mk.playerId}: drawn ${fills.get(mk.playerId)}, kicker ${kicker}, want ${want}`);
      }
      const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / a.length;
      if (!(ys.O.length > 0 && ys.X.length > 0 && mean(ys.O) < mean(ys.X))) wrong.push(`seq ${r.seq}: the O's are not below the X's`);
      checked++;
    });
    expect(checked).toBeGreaterThanOrEqual(2);
    expect(wrong).toEqual([]);
  });

  it.each(GAMES)("seed %d, human %s: every play at the set and at the whistle, every kind of play", (seed, human) => {
    const { p, m, swatch, ownerOf } = game(seed, human);
    const plays = p.events.filter((e): e is PlayEvent => e.t === "play");
    const kinds = new Set(plays.map((e) => e.play.kind));
    for (const k of ["kickoff", "punt", "extraPoint", "fieldGoal", "run", "pass"]) expect(kinds, k).toContain(k);
    const wrong: string[] = [];
    let checked = 0;
    for (const ev of plays) {
      const tl = timeline({ event: ev, runoffSeconds: 0, human: ev.before.possession === human ? "offense" : "defense", ownStart: "lined" }, templates, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: L.s, markPx: L.markPx, motion });
      for (const t of [tl.snapAt, tl.total]) {
        const fills = drawnFills(tl, t, ev.before.possession, m);
        for (const mk of tl.marks) {
          const owner = ownerOf(mk.playerId);
          if (owner === null) continue;
          checked++;
          const want = swatch[owner].toUpperCase();
          if (fills.get(mk.playerId) !== want) wrong.push(`${ev.play.kind} t=${t} ${mk.side} ${mk.playerId}: drawn ${fills.get(mk.playerId)}, ${owner}'s swatch ${want}`);
        }
      }
    }
    // Every play fields at least 20 rostered players (both teams' real ids), checked at two times.
    expect(checked).toBeGreaterThanOrEqual(plays.length * 2 * 20);
    expect(wrong.slice(0, 10)).toEqual([]);
  });
});
