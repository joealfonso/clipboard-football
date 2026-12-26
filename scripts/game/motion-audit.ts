// Motion audit (playtest tool): plays whole games through the worker Session with the scripted
// human, builds every play's Timeline the way the App does (real ratings from the matchup pools),
// and measures each mark's drawn path for odd behaviour: long dead-straight runs, speed spikes and
// jumps, jitter, freezes in the open, marks off the field, stacked marks and sliding after the whistle.
//
// Run: MA_GAMES=20 MA_FROM=1 [MA_JSON=out.json] [MA_ONLY=pass] npx vitest run --config scripts/game/motion-audit.config.ts
// Read only: changes nothing, decides nothing. The thresholds below are playtest flags, not rules.

import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { readFileSync } from "node:fs";
import { readDetail, type PlayEvent } from "../../packages/app/src/engine/types";
import { parseMotion, parseTemplates } from "../../packages/app/src/ui/templates";
import { at, timeline, type Key, type Pt, type Timeline, type TimelineCtx, type TLMark } from "../../packages/app/src/ui/timeline";
import { playRecordedGame as playGame } from "../../packages/app/test/support";

const root = join(import.meta.dirname, "../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json") as Record<string, unknown>);
const motion = parseMotion(read("data/ui/motion.json") as Record<string, unknown>);
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };

// Options from the environment (vitest owns argv): MA_GAMES, MA_FROM, MA_JSON, MA_ONLY.
const arg = (name: string, d: string): string => process.env[`MA_${name.toUpperCase()}`] ?? d;
const GAMES = Number(arg("games", "20"));
const FROM = Number(arg("from", "1"));
const JSON_OUT = arg("json", "");
const ONLY = arg("only", "");
/** MA_DUMP=game:play prints that play's marks every MA_EVERY ms (default 250) instead of auditing quietly. */
const DUMP = arg("dump", "");
const EVERY = Number(arg("every", "250"));
const SVG = arg("svg", "");

// ---------------------------------------------------------------- thresholds (playtest flags)
const STEP = 25; // ms, the key grid
const STRAIGHT_DEG = 1.0; // heading change per 100 ms that still counts as dead straight
const STRAIGHT_MIN_YD = 12; // a dead-straight run at least this long is reported
const JUMP_YD = 0.9; // one 25 ms step longer than this is a jump (36 yd/s)
const SPEED_OVER = 1.35; // drawn speed over his own top speed (screen clock) by this factor
const FREEZE_MS = 1200; // still this long in the open while the ball is live
const FREEZE_YD = 0.15; // "still": moves less than this in FREEZE_MS
const STACK_YD = 0.6; // two marks closer than this ...
const STACK_MS = 400; // ... for this long are stacked
const JITTER_DEG = 120; // heading flips by more than this between 100 ms windows while moving
const SETTLE_SLIDE_YD = 4; // moves more than this after the whistle

interface Flag {
  readonly kind: string;
  readonly game: number;
  readonly play: number;
  readonly playKind: string;
  readonly slot: string;
  readonly side: string;
  readonly position: string;
  readonly roles: string;
  readonly value: number;
  readonly t0: number;
  readonly t1: number;
  readonly note: string;
}

const flags: Flag[] = [];
/** Read-only metric (PF-C7): DL over 1.5 x top on a 25 ms key within 350 ms after a non-OOB completion's catch. */
let catchJumps = 0;
let playsBuilt = 0;
let marksSeen = 0;
const byKind = new Map<string, number>();
const playsByKind = new Map<string, number>();

const sample = (keys: readonly Key[], t0: number, t1: number): { t: number; p: Pt }[] => {
  const out: { t: number; p: Pt }[] = [];
  for (let t = t0; t <= t1 + 1e-6; t += STEP) out.push({ t, p: at(keys, t) });
  return out;
};
const d = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);
const heading = (a: Pt, b: Pt): number => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
const turn = (h0: number, h1: number): number => {
  let x = Math.abs(h1 - h0) % 360;
  if (x > 180) x = 360 - x;
  return x;
};

function auditPlay(game: number, idx: number, ev: PlayEvent, tl: Timeline): void {
  const kind = ev.play.kind;
  const t0 = tl.snapAt;
  const t1 = tl.liveEnd;
  const engagedOf = (m: TLMark): readonly [number, number] | null => (m.nat?.engaged === undefined ? null : [m.nat.engaged.from, m.nat.engaged.to]);
  const add = (m: TLMark, k: string, value: number, a: number, b: number, note = ""): void => {
    flags.push({ kind: k, game, play: idx, playKind: kind, slot: m.slot, side: m.side, position: m.position, roles: m.roles.join("+"), value: Math.round(value * 100) / 100, t0: Math.round(a), t1: Math.round(b), note });
    byKind.set(k, (byKind.get(k) ?? 0) + 1);
  };
  const tracks = new Map<string, { t: number; p: Pt }[]>();
  // PF-C7's reading: a completion (no miss, no pick) not out of bounds; the catch is the first ball path's end.
  const pl = ev.play as { incomplete?: boolean; turnover?: string; outOfBounds?: boolean };
  const catchT = kind === "pass" && pl.incomplete !== true && pl.turnover !== "interception" && pl.outOfBounds !== true ? tl.paths.find((x) => x.kind === "ball")?.end : undefined;
  for (const m of tl.marks) {
    if (catchT !== undefined && m.position === "DL" && m.side === "X") {
      const top = m.nat === undefined ? 9 : m.nat.top / m.nat.k;
      let worst = 0;
      let wt = 0;
      for (let t = Math.ceil(catchT / STEP) * STEP; t <= catchT + 350 + 1e-6 && t <= t1; t += STEP) {
        const v = ((d(at(m.keys, t), at(m.keys, t - STEP)) / STEP) * 1000) / top;
        if (v > worst) {
          worst = v;
          wt = t;
        }
      }
      if (worst > 1.5) {
        catchJumps++;
        add(m, "catchJump", worst, wt - STEP, wt, `x own top, ${Math.round(wt - catchT)} ms after the catch`);
      }
    }
  }
  for (const m of tl.marks) {
    marksSeen++;
    const s = sample(m.keys, t0, t1);
    tracks.set(m.slot + m.side, s);
    const k = m.nat?.k ?? 1;
    const top = m.nat === undefined ? 9 : m.nat.top / k; // yd/s on the screen clock
    const topMs = top / 1000;

    // Jumps and speed spikes.
    let worstJump = 0;
    let jumpAt = 0;
    let spikeMax = 0;
    let spikeAt = 0;
    for (let i = 1; i < s.length; i++) {
      const a = s[i - 1] as { t: number; p: Pt };
      const b = s[i] as { t: number; p: Pt };
      const step = d(a.p, b.p);
      if (step > worstJump) {
        worstJump = step;
        jumpAt = a.t;
      }
      // speed over a 100 ms window, to read past single-key noise
      if (i >= 4) {
        const c = s[i - 4] as { t: number; p: Pt };
        const v = d(c.p, b.p) / (b.t - c.t);
        if (v / topMs > spikeMax) {
          spikeMax = v / topMs;
          spikeAt = c.t;
        }
      }
    }
    if (worstJump > JUMP_YD) add(m, "jump", worstJump, jumpAt, jumpAt + STEP, "yd in one 25 ms step");
    if (spikeMax > SPEED_OVER) add(m, "speed", spikeMax, spikeAt, spikeAt + 100, `x own top (${top.toFixed(1)} yd/s screen)`);

    // Dead-straight runs: consecutive 100 ms windows with heading change under STRAIGHT_DEG and moving.
    {
      let runStart = -1;
      let runLen = 0;
      let best = 0;
      let bestA = 0;
      let bestB = 0;
      let prevH: number | null = null;
      for (let i = 4; i < s.length; i += 4) {
        const a = (s[i - 4] as { t: number; p: Pt });
        const b = (s[i] as { t: number; p: Pt });
        const len = d(a.p, b.p);
        if (len < 0.05) {
          prevH = null;
          runStart = -1;
          runLen = 0;
          continue;
        }
        const h = heading(a.p, b.p);
        if (prevH !== null && turn(prevH, h) <= STRAIGHT_DEG && runStart >= 0) {
          runLen += len;
        } else {
          runStart = a.t;
          runLen = len;
        }
        if (runLen > best) {
          best = runLen;
          bestA = runStart;
          bestB = b.t;
        }
        prevH = h;
      }
      if (best >= STRAIGHT_MIN_YD) add(m, "straight", best, bestA, bestB, "yd dead straight");
    }

    // Jitter: a 100 ms window's heading flips against the last while moving at a real pace.
    {
      let flips = 0;
      let firstAt = 0;
      let prevH: number | null = null;
      for (let i = 4; i < s.length; i += 4) {
        const a = s[i - 4] as { t: number; p: Pt };
        const b = s[i] as { t: number; p: Pt };
        const len = d(a.p, b.p);
        if (len < 0.25) {
          prevH = null;
          continue;
        }
        const h = heading(a.p, b.p);
        if (prevH !== null && turn(prevH, h) > JITTER_DEG) {
          if (flips === 0) firstAt = a.t;
          flips++;
        }
        prevH = h;
      }
      if (flips > 0) add(m, "jitter", flips, firstAt, firstAt + 100, "sharp reversals while moving");
    }

    // Freeze in the open: still for FREEZE_MS while the ball is live, not engaged, not the kicker/holder at the spot.
    {
      const eng = engagedOf(m);
      const win = Math.round(FREEZE_MS / STEP);
      let worst = 0;
      let worstA = 0;
      for (let i = 0; i + win < s.length; i += 4) {
        const a = s[i] as { t: number; p: Pt };
        const b = s[i + win] as { t: number; p: Pt };
        if (eng !== null && a.t < eng[1] && b.t > eng[0]) continue;
        let maxd = 0;
        for (let j = i; j <= i + win; j += 4) maxd = Math.max(maxd, d(a.p, (s[j] as { t: number; p: Pt }).p));
        if (maxd < FREEZE_YD) {
          // how long does it last?
          let j = i + win;
          while (j + 1 < s.length && d(a.p, (s[j + 1] as { t: number; p: Pt }).p) < FREEZE_YD) j++;
          const dur = (s[j] as { t: number; p: Pt }).t - a.t;
          if (dur > worst) {
            worst = dur;
            worstA = a.t;
          }
          i = j;
        }
      }
      if (worst > 0) add(m, "freeze", worst, worstA, worstA + worst, "ms still in the open");
    }

    // Off the field (sidelines 0..53.3; y beyond the back of either end zone).
    {
      let worst = 0;
      let wt = 0;
      for (const { t, p } of s) {
        const o = Math.max(-p.x, p.x - 53.3, 0);
        if (o > worst) {
          worst = o;
          wt = t;
        }
      }
      if (worst > 3) add(m, "offField", worst, wt, wt, "yd past the sideline");
    }

    // Slide after the whistle.
    {
      const end = at(m.keys, t1);
      const last = at(m.keys, tl.liveEnd + tl.settleMs + tl.holdMs);
      const slide = d(end, last);
      const isBall = m.playerId === tl.holder || m.playerId === tl.tackler;
      if (slide > SETTLE_SLIDE_YD && !isBall) add(m, "settleSlide", slide, t1, t1 + tl.settleMs, "yd after the whistle");
    }
  }

  // Stacked marks (two players drawn on top of each other), excluding the snap exchange and the tackle.
  {
    const list = tl.marks.map((m) => ({ m, s: tracks.get(m.slot + m.side) as { t: number; p: Pt }[] }));
    const win = Math.round(STACK_MS / STEP);
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        const A = list[a] as { m: TLMark; s: { t: number; p: Pt }[] };
        const B = list[b] as { m: TLMark; s: { t: number; p: Pt }[] };
        const ids = [A.m.playerId, B.m.playerId];
        if (ids.includes(tl.tackler ?? "~") && ids.includes(tl.holder ?? "~")) continue;
        let run = 0;
        let best = 0;
        let bestAt = 0;
        for (let i = 0; i < A.s.length; i++) {
          const pa = (A.s[i] as { t: number; p: Pt }).p;
          const pb = (B.s[i] as { t: number; p: Pt }).p;
          if (d(pa, pb) < STACK_YD) run++;
          else run = 0;
          if (run > best) {
            best = run;
            bestAt = (A.s[i] as { t: number; p: Pt }).t - run * STEP;
          }
        }
        if (best >= win) add(A.m, "stacked", best * STEP, bestAt, bestAt + best * STEP, `with ${B.m.side}${B.m.slot} ${B.m.position} (${B.m.roles.join("+")})`);
      }
    }
  }
}

function dump(ev: PlayEvent, tl: Timeline): void {
  const det = readDetail(ev.play);
  console.log(`\n=== dump ${DUMP}: ${ev.play.kind} yards ${String((ev.play as unknown as Record<string, unknown>)["yards"] ?? "")} los ${tl.los} snap ${tl.snapAt} read ${tl.read} liveEnd ${tl.liveEnd} holder ${tl.holder} tackler ${tl.tackler}`);
  console.log("why:", (ev.play.detail as Record<string, unknown> | undefined)?.["why"], "participants:", JSON.stringify(det.participants));
  const head = ["t".padStart(6), "ball".padStart(12), ...tl.marks.map((m) => `${m.side}${m.slot}`.padStart(12))].join("");
  console.log(head);
  console.log("".padStart(18) + tl.marks.map((m) => `${m.position}${m.roles.length ? "*" : ""} p${m.nat?.react?.pursueAt === undefined || m.nat.react.pursueAt === null ? "-" : Math.round(m.nat.react.pursueAt)}`.padStart(12)).join(""));
  for (let t = tl.snapAt; t <= tl.liveEnd + EVERY; t += EVERY) {
    const b = at(tl.ball, t);
    console.log([String(t).padStart(6), `${b.x.toFixed(1)},${b.y.toFixed(1)}`.padStart(12), ...tl.marks.map((m) => { const p = at(m.keys, t); return `${p.x.toFixed(1)},${p.y.toFixed(1)}`.padStart(12); })].join(""));
  }
  if (SVG !== "") {
    // A square picture around the play (qlmanage makes square PNGs): every path from the snap to the whistle,
    // a dot every 500 ms, the ball dashed, the line of scrimmage blue. Offense yellow, defense red.
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const m of [...tl.marks.map((mm) => mm.keys), tl.ball]) for (let t = tl.snapAt; t <= tl.liveEnd; t += 100) { const p = at(m, t); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    const span = Math.max(56, y1 - y0 + 6);
    const yc = (y0 + y1) / 2;
    const S = 1000 / span;
    const xs = (x: number): number => (x - 26.65 + span / 2) * S;
    const ys = (y: number): number => (yc + span / 2 - y) * S;
    const parts: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000"><rect width="1000" height="1000" fill="#333"/><rect x="${xs(0)}" y="0" width="${53.3 * S}" height="1000" fill="#1f5130"/>`];
    for (let y = 0; y <= 120; y += 5) parts.push(`<line x1="${xs(0)}" x2="${xs(53.3)}" y1="${ys(y)}" y2="${ys(y)}" stroke="#ffffff${y % 10 === 0 ? "55" : "22"}"/>`);
    parts.push(`<line x1="${xs(0)}" x2="${xs(53.3)}" y1="${ys(tl.los)}" y2="${ys(tl.los)}" stroke="#4af" stroke-width="2"/>`);
    for (const m of tl.marks) {
      const pts: string[] = [];
      for (let t = tl.snapAt; t <= tl.liveEnd; t += 25) { const p = at(m.keys, t); pts.push(`${xs(p.x).toFixed(1)},${ys(p.y).toFixed(1)}`); }
      const col = m.side === "O" ? "#ffd84a" : "#ff6a5a";
      parts.push(`<polyline points="${pts.join(" ")}" fill="none" stroke="${col}" stroke-width="2" opacity="0.8"/>`);
      const e = at(m.keys, tl.liveEnd);
      const b = at(m.keys, tl.snapAt);
      parts.push(`<text x="${xs(e.x) + 4}" y="${ys(e.y) - 4}" fill="${col}" font-size="16" font-family="monospace">${m.side}${m.slot}</text>`);
      parts.push(`<rect x="${xs(b.x) - 4}" y="${ys(b.y) - 4}" width="8" height="8" fill="${col}"/>`);
      for (let t = tl.snapAt + 500; t <= tl.liveEnd; t += 500) { const p = at(m.keys, t); parts.push(`<circle cx="${xs(p.x)}" cy="${ys(p.y)}" r="3" fill="${col}"/>`); }
    }
    const bp: string[] = [];
    for (let t = tl.snapAt; t <= tl.liveEnd; t += 25) { const p = at(tl.ball, t); bp.push(`${xs(p.x).toFixed(1)},${ys(p.y).toFixed(1)}`); }
    parts.push(`<polyline points="${bp.join(" ")}" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray="4 4"/>`);
    parts.push(`<text x="10" y="24" fill="#fff" font-size="18" font-family="monospace">${DUMP} ${ev.play.kind}  snap ${Math.round(tl.snapAt)} read ${Math.round(tl.read)} whistle ${Math.round(tl.liveEnd)} (dots every 500 ms, squares at the snap)</text>`);
    parts.push("</svg>");
    writeFileSync(SVG, parts.join(""));
  }
}

const ctxBase = (ratings: NonNullable<TimelineCtx["ratings"]>): TimelineCtx => ({ presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, ratings, pxPerYard: 9.26, markPx: 14, motion });

const tStart = Date.now();
for (let g = FROM; g < FROM + GAMES; g++) {
  const human = g % 2 === 0 ? "home" : "away";
  const p = playGame(g, human);
  const first = p.sent.find((m) => m.t === "step");
  if (first === undefined || first.t !== "step") throw new Error("no step");
  const mu = first.matchup;
  const ratings = Object.fromEntries([...mu.home.pool.players, ...mu.away.pool.players].map((pl) => [pl.id, { ...pl.ratings, ...pl.skills }])) as NonNullable<TimelineCtx["ratings"]>;
  const plays = p.events.filter((e): e is PlayEvent => e.t === "play");
  plays.forEach((ev, i) => {
    if (ONLY !== "" && ev.play.kind !== ONLY) return;
    const tl = timeline({ event: ev, runoffSeconds: 0, human: ev.before.possession === human ? "offense" : "defense", ownStart: "lined" }, templates, ctxBase(ratings));
    playsBuilt++;
    if (DUMP === `${g}:${i}`) dump(ev, tl);
    playsByKind.set(ev.play.kind, (playsByKind.get(ev.play.kind) ?? 0) + 1);
    auditPlay(g, i, ev, tl);
  });
  void readDetail;
}

const secs = ((Date.now() - tStart) / 1000).toFixed(1);
console.log(`motion audit: ${GAMES} games from seed ${FROM}, ${playsBuilt} plays, ${marksSeen} marks, ${secs}s`);
console.log("plays by kind:", Object.fromEntries([...playsByKind].sort((a, b) => b[1] - a[1])));
console.log("\nflags by kind (marks):");
for (const [k, n] of [...byKind].sort((a, b) => b[1] - a[1])) console.log(`  ${k.padEnd(12)} ${String(n).padStart(6)}  (${((100 * n) / marksSeen).toFixed(2)}% of marks)`);

// Breakdowns: by flag kind, by play kind x position x roles.
for (const k of [...byKind.keys()]) {
  const fs = flags.filter((f) => f.kind === k);
  const groups = new Map<string, Flag[]>();
  for (const f of fs) {
    const key = `${f.playKind} ${f.side} ${f.position} [${f.roles || "-"}]`;
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  console.log(`\n== ${k}: top groups`);
  for (const [key, list] of [...groups].sort((a, b) => b[1].length - a[1].length).slice(0, 12)) {
    const vals = list.map((f) => f.value).sort((a, b) => a - b);
    const worst = list.reduce((a, b) => (b.value > a.value ? b : a));
    console.log(`  ${String(list.length).padStart(5)}  ${key.padEnd(48)} median ${vals[Math.floor(vals.length / 2)]}  worst ${worst.value} (g${worst.game} p${worst.play} ${worst.side}${worst.slot} t${worst.t0}-${worst.t1} ${worst.note})`);
  }
}
// The headline numbers the playtest fixes are judged on (docs/specs/m2-motion-playtest-fixes.md).
{
  const stackPlays = new Map<string, number>();
  for (const f of flags) if (f.kind === "stacked" && f.value >= 1000) stackPlays.set(`${f.game}:${f.play}`, (stackPlays.get(`${f.game}:${f.play}`) ?? 0) + 1);
  const carrier = (f: Flag): boolean => /ballCarrier|receiver|returner|interceptor|fumbleRecoverer/.test(f.roles);
  const n = (k: string, min: number, pred: (f: Flag) => boolean = () => true): number => flags.filter((f) => f.kind === k && f.value >= min && pred(f)).length;
  console.log("\nheadline:");
  console.log(`  pile-up plays (3+ pairs stacked >= 1 s)  ${[...stackPlays.values()].filter((c) => c >= 3).length}`);
  console.log(`  stacked pairs >= 1 s / >= 2 s / >= 4 s    ${n("stacked", 1000)} / ${n("stacked", 2000)} / ${n("stacked", 4000)}`);
  console.log(`  carriers dead straight >= 20 / >= 25 yd   ${n("straight", 20, carrier)} / ${n("straight", 25, carrier)}`);
  console.log(`  others dead straight >= 25 yd            ${n("straight", 25, (f) => !carrier(f))}`);
  console.log(`  jumps (> ${JUMP_YD} yd in 25 ms)              ${n("jump", 0)}`);
  console.log(`  speed > ${SPEED_OVER} x top: all / > 2 x          ${n("speed", 0)} / ${n("speed", 2)}`);
  console.log(`  kneel+spike OL speed flags               ${flags.filter((f) => f.kind === "speed" && (f.playKind === "kneel" || f.playKind === "spike") && f.position === "OL").length}`);
  console.log(`  interceptor speed > 2 x / freeze >= 1.2 s ${n("speed", 2, (f) => f.roles.includes("interceptor"))} / ${n("freeze", 0, (f) => f.roles.includes("interceptor"))}`);
  console.log(`  freeze >= 1.2 s (all)                    ${n("freeze", 0)}`);
  console.log(`  interceptor speed > 1.35 x top           ${n("speed", 0, (f) => f.roles.includes("interceptor"))}`);
  console.log(`  catch jumps (DL > 1.5 x, 350 ms, non-OOB) ${catchJumps}`);
}
if (JSON_OUT !== "") writeFileSync(JSON_OUT, JSON.stringify(flags, null, 1));
