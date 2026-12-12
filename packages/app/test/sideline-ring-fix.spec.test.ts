// Spec tests for docs/specs/m2-sideline-ring-fix.md, written by test-writer from the spec, not the
// code. They cover what sideline-run.spec.test.ts (SR1 to SR13), player-reactions-standing (PR-C10),
// the heavy files and the TM-C12/TM-C19 recapture do not already pin:
//   change 3  the pace floor in chooseCatch (unit cases, purity),
//   change 2  the catch pre-clear on out-of-bounds completions (the ring ramp, and no leak before the throw),
//   change 1  the ring push on out-of-bounds level carries (no lineman dragged ahead, none pinned at the edge),
//   change 4  the iterated fall-back (the drawing kept, as amended 2026-12-06).
// Seeds 71 to 82, both variants (no ratings, and the app's ratings), as sideline-run.spec.test.ts.
//
// The pace floor and the fall-back unit tests use chooseCatch's public options. The fall-back and the
// no-leak tests need a drawing with the catch pinned to the base catch: DrawCtx.catchPick ("base"), the
// one internal hook timeline.ts documents for the fall-back. It is passed through a cast.
//
// Not pinned here on purpose: which catch is chosen when a DL's awareness flips it. Joseph ruled on
// 2026-12-07 that ratings may move the out-of-bounds catch point (option A); PR3 heavy seed 6 play 104
// and motion-fix 9 seed 3 play 99 are tracked in test/known-failures*.json.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { chooseCatch, type CatchOpts } from "../src/ui/sideline";
import { timeline, at, FIELD_WIDTH, type Key, type Pt, type Timeline, type TLMark } from "../src/ui/timeline";
import { buildV, games, inAir, isOob, oobCarries, STEP, VARIANTS, type Game, type Variant } from "./sideline-run.checks";
import { build, ctxOf, templates, dist } from "./player-reactions.checks";
import type { PlayEvent } from "../src/engine/types";

const SLOW = { timeout: 900_000 };
const none = (what: string, bad: readonly string[]): void => {
  expect(bad.slice(0, 12), `${bad.length} ${what}`).toEqual([]);
};
const info = (s: string): void => console.info(`[ring-fix] ${s}`);
const TOP_SHARE = 1.15; // the spec: timeline.ts:443

// ================================================================ change 3: the pace floor

describe("change 3: chooseCatch pace floor (need >= continuePace x v)", () => {
  const TOP = 0.012; // yd/ms
  const ACCEL = 0.00002;
  /** A receiver who passes (px, py) at t = 1000 running along (vx, vy) yd/ms (a straight line, all keys). */
  const running = (px: number, py: number, vx: number, vy: number): Key[] =>
    Array.from({ length: 160 }, (_, k) => ({ t: 25 * k, x: px + vx * (25 * k - 1000), y: py + vy * (25 * k - 1000) }));
  const opts = (over: Partial<CatchOpts> & { base: Pt; deadY: number; track: Key[] }): CatchOpts => ({
    laneYards: 1.5,
    yLo: over.base.y,
    yHi: over.base.y,
    window: over.track.filter((k) => k.t >= 800 && k.t <= 1200),
    throwAt: () => 1000,
    flight: () => 1500,
    top: TOP,
    accel: ACCEL,
    pace: 0.75,
    maxTurnDeg: 60,
    side: -1,
    ...over,
  });
  const base = { x: 12, y: 50 };

  it("a candidate needing less than 0.75 x his speed is refused: a fast runner toward the sideline whose every cheaper point is closer than that keeps the base", () => {
    // v = 8 yd/s, the floor 6 yd/s x 1.5 s = 9 yd. He is at (4, 50) at the throw; the row y = 50 (the band
    // is one yard deep) has nothing 9 yd from him inside the lane except x >= 13, which costs more than the base.
    const o = opts({ base, deadY: 52, track: running(4, 50, -0.008, 0) });
    const c = chooseCatch(o);
    expect(c).toEqual(base);
  });
  it("control: the same geometry with a slower runner (floor 3 yd/s x 1.5 s = 4.5 yd) is allowed to move the catch to the cheaper point", () => {
    const o = opts({ base, deadY: 52, track: running(4, 50, -0.004, 0) });
    const c = chooseCatch(o);
    expect(c).not.toEqual(base);
    expect(dist({ x: 4, y: 50 }, c) / 1500).toBeGreaterThanOrEqual(0.75 * 0.004 - 1e-12);
  });
  it("a candidate needing at least 0.75 x his speed is allowed: moving the runner back so the cheaper point is 9 yd or more away returns it", () => {
    // v = 8 yd/s again; he is at (14, 50): x = 2.5 (cost 0) is 11.5 yd on, need 7.67 yd/s >= 6 yd/s.
    const o = opts({ base, deadY: 52, track: running(14, 50, -0.008, 0) });
    const c = chooseCatch(o);
    expect(c).not.toEqual(base);
    expect(dist({ x: 14, y: 50 }, c) / 1500).toBeGreaterThanOrEqual(0.75 * 0.008 - 1e-12);
  });
  it("on a spread of running receivers: whenever the point moves, need >= 0.75 x v (the drawn bend's rule), and the result never brakes into the catch", () => {
    let seed = 777;
    const rnd = (): number => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    const bad: string[] = [];
    let moved = 0;
    for (let k = 0; k < 200; k++) {
      const b = { x: 5 + rnd() * 40, y: 45 + rnd() * 30 };
      const sp = 0.002 + rnd() * 0.009;
      const ang = rnd() * 2 * Math.PI;
      const p = { x: b.x + (rnd() - 0.5) * 14, y: b.y - 1 - rnd() * 6 };
      const tr = running(p.x, p.y, sp * Math.cos(ang), sp * Math.sin(ang));
      const o = opts({ base: b, deadY: b.y + rnd() * 12, side: rnd() < 0.5 ? -1 : 1, yLo: b.y - 2, yHi: b.y + 3, track: tr });
      const c = chooseCatch(o);
      if (c.x === b.x && c.y === b.y) continue;
      moved++;
      const need = dist(p, c) / 1500;
      if (need < 0.75 * sp - 1e-9) bad.push(`base ${JSON.stringify(b)} v ${(sp * 1000).toFixed(1)} yd/s: chose ${JSON.stringify(c)} needing ${(need * 1000).toFixed(2)} yd/s`);
    }
    expect(moved, "the spread has moves").toBeGreaterThan(30);
    none("choices under the pace floor", bad);
  });
  it("chooseCatch stays pure with the floor: same arguments, same point, arguments unchanged; the skip option is pure too", () => {
    const o = opts({ base, deadY: 52, track: running(14, 50, -0.008, 0) });
    const snap = JSON.stringify({ ...o, throwAt: o.throwAt(base), flight: o.flight(base) });
    const a = chooseCatch(o);
    expect(chooseCatch(o)).toEqual(a);
    const s1 = chooseCatch({ ...o, skip: 1 });
    expect(chooseCatch({ ...o, skip: 1 })).toEqual(s1);
    expect(JSON.stringify({ ...o, throwAt: o.throwAt(base), flight: o.flight(base) })).toBe(snap);
  });
});

// ================================================================ helpers for the drawn plays

type Pick = "base" | undefined;
/** The drawing as `timeline()` makes it, or with the catch pinned to the base catch (the fall-back's own hook). */
function draw(ev: PlayEvent, g: Game, v: Variant, pick?: Pick | number): Timeline {
  if (pick === undefined) return buildV(ev, g, v);
  const ratings = v === "ratings" ? g.ratings : undefined;
  const ctx = { ...ctxOf(ratings), catchPick: pick } as unknown as Parameters<typeof timeline>[2];
  return timeline({ event: ev, runoffSeconds: 0, human: null, ownStart: "lined" }, templates, ctx);
}
const flight = (tl: Timeline): Timeline["paths"][number] | undefined => tl.paths.find((p) => p.kind === "ball");
const catchAt = (tl: Timeline): Pt | null => {
  const f = flight(tl);
  return f === undefined ? null : at(tl.ball, f.end);
};
const named = (tl: Timeline, m: TLMark): boolean => m.fact || m.playerId === tl.tackler || tl.involved.includes(m.playerId);

interface Comp {
  readonly seed: number;
  readonly i: number;
  readonly g: Game;
  readonly ev: PlayEvent;
}
/** Every out-of-bounds completion (a ball flight, a holder) of seeds 71 to 82. */
function completions(v: Variant): Comp[] {
  const out: Comp[] = [];
  for (const o of oobCarries(v)) if (o.carry.cls === "completion") out.push({ seed: o.seed, i: o.i, g: o.game, ev: o.ev });
  return out;
}
/** Each unnamed mark with a natural record: his peak speed from snap to whistle over his top, read as PR-C10 reads it (keys >= 5 ms apart). */
function peaks(tl: Timeline): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of tl.marks) {
    if (named(tl, m) || m.nat === undefined) continue;
    const ks = m.keys.filter((k) => k.t >= tl.snapAt - 1e-9 && k.t <= tl.liveEnd + 1e-9);
    let v = 0;
    let j = 0;
    for (let a = 0; a < ks.length; a++) {
      j = Math.max(j, a);
      while (j < ks.length && (ks[j] as Key).t - (ks[a] as Key).t < 5 - 1e-9) j++;
      if (j >= ks.length) break;
      v = Math.max(v, (dist(ks[a] as Key, ks[j] as Key) / ((ks[j] as Key).t - (ks[a] as Key).t)) * 1000);
    }
    out.set(m.playerId, v / (m.nat.top / m.nat.k));
  }
  return out;
}

// ================================================================ change 2: the catch pre-clear

describe("change 2: the catch pre-clear on out-of-bounds completions", () => {
  for (const v of VARIANTS) {
    it(`${v}: no unnamed defender inside the growing ring around the catch point: 0 at 350 ms before the catch, 2.5 yd from 50 ms before (0.05 yd of slack)`, SLOW, () => {
      const bad: string[] = [];
      let n = 0;
      let worstFull = Infinity;
      for (const o of oobCarries(v).filter((x) => x.carry.cls === "completion")) {
        const tl = o.tl;
        const f = flight(tl);
        if (f === undefined) continue;
        n++;
        const p = at(tl.ball, f.end);
        for (const m of tl.marks) {
          if (m.side !== "X" || named(tl, m)) continue;
          for (let t = f.end - 350; t <= f.end + 1e-9; t += STEP) {
            const r = 2.5 * Math.max(0, Math.min(1, (t - (f.end - 350)) / 300));
            const d = dist(at(m.keys, t), p);
            if (t >= f.end - 50) worstFull = Math.min(worstFull, d);
            if (d < r - 0.05) bad.push(`${o.carry.label} ${m.slot}: ${d.toFixed(2)} yd from the catch at ${f.end - t} ms before (ring ${r.toFixed(2)})`);
          }
        }
      }
      info(`pre-clear ${v}: ${n} completions, closest in the last 50 ms ${worstFull.toFixed(2)} yd, ${bad.length} breaches`);
      expect(n).toBeGreaterThan(40);
      none("unnamed defenders inside the pre-clear ring", bad);
    });
    it(`${v}: nothing before the throw knows where the catch is: the same play drawn with the base catch and with the chosen catch has identical keys up to the earlier throw`, SLOW, () => {
      const bad: string[] = [];
      let compared = 0;
      for (const c of completions(v)) {
        const chosen = draw(c.ev, c.g, v);
        const base = draw(c.ev, c.g, v, "base");
        const a = catchAt(chosen);
        const b = catchAt(base);
        if (a === null || b === null || dist(a, b) < 0.5) continue; // the chooser left it alone
        const cut = Math.min((flight(chosen) as { start: number }).start, (flight(base) as { start: number }).start);
        compared++;
        for (const m of chosen.marks) {
          const other = base.marks.find((x) => x.playerId === m.playerId) as TLMark;
          for (let t = 0; t <= cut + 1e-9; t += STEP) {
            const p = at(m.keys, t);
            const q = at(other.keys, t);
            if (dist(p, q) > 1e-6) {
              bad.push(`seed ${c.seed} play ${c.i} ${m.slot}: differs by ${dist(p, q).toFixed(3)} yd at ${t} ms (throw at ${cut})`);
              break;
            }
          }
        }
        for (let t = 0; t <= cut + 1e-9; t += STEP) if (dist(at(chosen.ball, t), at(base.ball, t)) > 1e-6) bad.push(`seed ${c.seed} play ${c.i} ball differs at ${t} ms`);
      }
      info(`no-leak ${v}: ${compared} moved catches compared, ${bad.length} differences`);
      expect(compared, "the sample has moved catches").toBeGreaterThanOrEqual(5);
      none("frames before the throw that depend on the catch point", bad);
    });
  }
});

// ================================================================ change 1: the ring push

/** True when the ball is carried laterally at `t`: over 2 yd/s and |dx| > |dy|, read from the ball now and 25 ms earlier. */
function lateral(tl: Timeline, t: number): boolean {
  const a = at(tl.ball, t - 25);
  const b = at(tl.ball, t);
  return (dist(a, b) / 25) * 1000 > 2 && Math.abs(b.x - a.x) > Math.abs(b.y - a.y);
}

describe("change 1: the ring push on out-of-bounds level carries", () => {
  for (const v of VARIANTS) {
    it(`${v}: after the read, with the ball carried laterally, no unnamed lineman is held at the field edge inside 2.45 yd of the ball, and nobody is drawn off the field`, SLOW, () => {
      const bad: string[] = [];
      let frames = 0;
      for (const o of oobCarries(v)) {
        const tl = o.tl;
        for (const m of tl.marks) {
          if (named(tl, m)) continue;
          for (let t = tl.snapAt; t <= tl.liveEnd + 1e-9; t += STEP) {
            const p = at(m.keys, t);
            if (p.x < -1e-6 || p.x > FIELD_WIDTH + 1e-6) bad.push(`${o.carry.label} ${m.slot} off the field at ${p.x.toFixed(2)} at ${t} ms`);
            if (m.position !== "DL" && m.position !== "OL") continue;
            if (t < tl.read || inAir(tl, t) || !lateral(tl, t)) continue;
            frames++;
            const edge = Math.min(p.x, FIELD_WIDTH - p.x);
            const d = dist(p, at(tl.ball, t));
            if (edge < 1.0 && d < 2.45 && m.side === "X") bad.push(`${o.carry.label} ${m.slot}: held ${edge.toFixed(2)} yd from the edge, ${d.toFixed(2)} yd from the ball at ${t} ms`);
          }
        }
      }
      info(`ring push ${v}: ${frames} lineman frames on lateral carries, ${bad.length} breaches`);
      expect(frames).toBeGreaterThan(100);
      none("linemen pinned at the edge or off the field", bad);
    });
    // The spec's edge case "No mark may exceed 3 x top", as the lead ruled in review (2026-12-06): no
    // new mark over 3 x against the tree before the fix. A lineman over 3 x is allowed only when the same
    // mark (variant, seed, play, side and slot) was over 3 x on d92f9ac, read from sideline-ring-fix.before.json
    // (captured by sideline-ring-fix.capture.ts).
    it(`${v}: no unnamed lineman on an out-of-bounds play is drawn over 3 x his top unless the same mark was over 3 x before the fix`, SLOW, () => {
      const before = (JSON.parse(readFileSync(join(import.meta.dirname, "sideline-ring-fix.before.json"), "utf8")) as { over: Record<string, number> }).over;
      const bad: string[] = [];
      let linemen = 0;
      let kept = 0;
      for (const o of oobCarries(v)) {
        const pk = peaks(o.tl);
        for (const m of o.tl.marks) {
          const s = pk.get(m.playerId);
          if (s === undefined || (m.position !== "DL" && m.position !== "OL")) continue;
          linemen++;
          if (s <= 3) continue;
          const was = before[`${v} ${o.seed}|${o.i} ${m.side}${m.slot}`];
          if (was !== undefined) {
            kept++;
            continue;
          }
          bad.push(`${o.carry.label} ${m.slot}: ${s.toFixed(2)} x top, not over 3 x before the fix`);
        }
      }
      info(`linemen over 3 x ${v}: ${kept} already over 3 x before the fix, ${bad.length} new`);
      expect(linemen).toBeGreaterThan(500);
      none("linemen newly over 3 x top", bad);
    });
  }
});

// ================================================================ change 4: the fall-back

describe("change 4: the iterated fall-back after the chooser moves a catch", () => {
  for (const v of VARIANTS) {
    it(`${v}: the drawing kept has no unnamed mark over 1.15 x max(1, his base-catch peak), unless no tried candidate passes, then it has the lowest worst peak of those tried`, SLOW, () => {
      const bad: string[] = [];
      let moved = 0;
      let fell = 0;
      let allFail = 0;
      for (const c of completions(v)) {
        const kept = draw(c.ev, c.g, v);
        const base = draw(c.ev, c.g, v, "base");
        const a = catchAt(kept);
        const b = catchAt(base);
        if (a === null || b === null) continue;
        const baseKept = dist(a, b) < 1e-6;
        const before = peaks(base);
        const fits = (pk: Map<string, number>): boolean => [...pk].every(([id, s]) => s <= TOP_SHARE * Math.max(1, before.get(id) ?? 0) + 1e-9);
        const worst = (pk: Map<string, number>): number => Math.max(0, ...pk.values());
        // The tried candidates: the chooser's first three legal points (skip 0, 1, 2), stopping where it gives the base.
        const tried: { tl: Timeline; at: Pt }[] = [];
        for (let k = 0; k < 3; k++) {
          const tl = draw(c.ev, c.g, v, k);
          const p = catchAt(tl) as Pt;
          if (dist(p, b) < 1e-6) break;
          tried.push({ tl, at: p });
        }
        if (tried.length === 0) {
          if (!baseKept) bad.push(`seed ${c.seed} play ${c.i}: the chooser has no point to move to but the kept catch moved`);
          continue;
        }
        moved++;
        const tag = `seed ${c.seed} play ${c.i} (${v})`;
        const firstFit = tried.find((x) => fits(peaks(x.tl)));
        if (firstFit !== undefined) {
          if (dist(a, firstFit.at) > 1e-6) bad.push(`${tag}: a candidate passes at ${JSON.stringify(firstFit.at)} but the kept catch is ${JSON.stringify(a)}`);
          if (!fits(peaks(kept))) bad.push(`${tag}: the kept drawing has a mark over ${TOP_SHARE} x max(1, base peak)`);
        } else {
          allFail++;
          const best = Math.min(worst(before), ...tried.map((x) => worst(peaks(x.tl))));
          const w = worst(peaks(kept));
          if (w > best + 1e-6) bad.push(`${tag}: no candidate passes; kept worst ${w.toFixed(3)} but the lowest tried is ${best.toFixed(3)}`);
        }
        if (!baseKept) fell++;
      }
      info(`fall-back ${v}: ${moved} plays where the chooser moves the catch, ${fell} kept a moved catch, ${allFail} had no passing candidate`);
      expect(moved, "the sample has moved catches").toBeGreaterThanOrEqual(5);
      none("fall-back outcomes against the spec", bad);
    });
  }
  it("a catch the chooser leaves alone takes no change: the drawing equals the base-catch drawing", SLOW, () => {
    const bad: string[] = [];
    let same = 0;
    for (const c of completions("noRatings")) {
      const kept = draw(c.ev, c.g, "noRatings");
      const base = draw(c.ev, c.g, "noRatings", "base");
      const a = catchAt(kept) as Pt;
      const b = catchAt(base) as Pt;
      if (dist(a, b) > 1e-6) continue;
      same++;
      for (const m of kept.marks) {
        const o = base.marks.find((x) => x.playerId === m.playerId) as TLMark;
        if (m.keys.length !== o.keys.length || m.keys.some((k, j) => dist(k, o.keys[j] as Key) > 1e-9 || Math.abs(k.t - (o.keys[j] as Key).t) > 1e-9)) {
          bad.push(`seed ${c.seed} play ${c.i} ${m.slot}`);
          break;
        }
      }
    }
    expect(same).toBeGreaterThan(10);
    none("unmoved catches drawn differently from the base catch", bad);
  });
});

// ================================================================ non-OOB plays, with ratings

describe("non-OOB plays draw the same with and without the fall-back hook (ratings variant, seeds 71 to 73)", () => {
  it("a play that is not out of bounds is identical when drawn with catchPick 'base' (no fall-back path can reach it)", SLOW, () => {
    const bad: string[] = [];
    let n = 0;
    for (const g of games().filter((x) => x.seed <= 73))
      g.events.forEach((ev, i) => {
        if (isOob(ev) || ev.play.kind !== "pass") return;
        n++;
        const a = draw(ev, g, "ratings");
        const b = draw(ev, g, "ratings", "base");
        const same = a.marks.every((m, j) => m.keys.length === (b.marks[j] as TLMark).keys.length && m.keys.every((k, q) => k.t === ((b.marks[j] as TLMark).keys[q] as Key).t && k.x === ((b.marks[j] as TLMark).keys[q] as Key).x && k.y === ((b.marks[j] as TLMark).keys[q] as Key).y));
        if (!same || a.liveEnd !== b.liveEnd) bad.push(`seed ${g.seed} play ${i}`);
      });
    expect(n).toBeGreaterThan(100);
    none("non-OOB passes whose drawing depends on the catch pick", bad);
  });
});

// ================================================================ the before-fix fixture is from d92f9ac

describe("sideline-ring-fix.before.json is the tree before the fix", () => {
  const f = JSON.parse(readFileSync(join(import.meta.dirname, "sideline-ring-fix.before.json"), "utf8")) as { meta: { gitHead: string; sha256: Record<string, string> }; over: Record<string, number> };
  const sha = (b: Buffer | string): string => createHash("sha256").update(b).digest("hex");
  const root = join(import.meta.dirname, "..", "..", "..");
  // CI checks out one commit, and a squash merge can leave d92f9ac unreachable, so the
  // comparison with git runs only where that commit is present; the rest runs everywhere.
  let hasBase = true;
  try {
    execFileSync("git", ["cat-file", "-e", "d92f9ac^{commit}"], { cwd: root, stdio: "ignore" });
  } catch {
    hasBase = false;
  }

  it("records d92f9ac, its source hashes differ from the working tree's, and every entry is over 3", () => {
    expect(f.meta.gitHead.startsWith("d92f9ac")).toBe(true);
    expect(Object.keys(f.meta.sha256).length).toBeGreaterThan(0);
    for (const [file, h] of Object.entries(f.meta.sha256)) {
      expect(h, `${file} must differ from the fixed tree`).not.toBe(sha(readFileSync(join(root, file))));
    }
    expect(Object.keys(f.over).length).toBeGreaterThan(20);
    for (const v of Object.values(f.over)) expect(v).toBeGreaterThan(3);
  });

  it.skipIf(!hasBase)("its source hashes equal the files at d92f9ac (where git has that commit)", () => {
    for (const [file, h] of Object.entries(f.meta.sha256)) {
      expect(h, `${file} at d92f9ac`).toBe(sha(execFileSync("git", ["show", `d92f9ac:${file}`], { cwd: root, maxBuffer: 1 << 28 })));
    }
  });
});

void build;
