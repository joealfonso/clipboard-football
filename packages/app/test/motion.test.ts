// Live motion (docs/specs/m2-play-calling-and-motion.md, Motion and Pre-snap, and Joseph's
// amendment "all 22 players move as in a real play"), checked on the keys the field draws.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PlayEvent } from "../src/engine/types";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, scaleAt, timeline, type Timeline, type TimelineCtx } from "../src/ui/timeline";
import { COMPLETE, INCOMPLETE, RUN, snap } from "./fixtures";
import { playGame } from "./support";

const read = (p: string): unknown => JSON.parse(readFileSync(join(import.meta.dirname, "../../..", p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const ctx: TimelineCtx = { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: 9.26, markPx: 14, motion };
const build = (event: PlayEvent, human: "offense" | "defense" | null = null): Timeline => timeline({ event, runoffSeconds: 0, human, ownStart: "lined" }, templates, ctx);

const sample: PlayEvent[] = [71, 72, 73].flatMap((seed) => playGame(seed, seed % 2 === 0 ? "home" : "away", seed).events.filter((e): e is PlayEvent => e.t === "play"));
const live = sample.filter((e) => e.play.kind !== "noPlay");

describe("all 22 move from the snap (Joseph's amendment)", () => {
  it("on every play of three simulated games, every mark's position changes between the snap and the whistle", { timeout: 30_000 }, () => {
    const still: string[] = [];
    for (const ev of live) {
      const tl = build(ev);
      for (const m of tl.marks) {
        const a = at(m.keys, tl.snapAt);
        const b = at(m.keys, tl.liveEnd);
        let moved = Math.hypot(a.x - b.x, a.y - b.y) > 0.05;
        // A mark that comes back near his spot still moved: check the path in between too.
        for (let t = tl.snapAt; !moved && t <= tl.liveEnd; t += 25) {
          const p = at(m.keys, t);
          moved = Math.hypot(p.x - a.x, p.y - a.y) > 0.05;
        }
        if (!moved) still.push(`${ev.play.kind} ${ev.offense.call}: ${m.side}${m.slot}`);
      }
    }
    expect(still).toEqual([]);
    expect(live.length).toBeGreaterThan(300);
  });

  it("every mark starts moving within 150 ms of the snap", { timeout: 30_000 }, () => {
    const late: string[] = [];
    for (const ev of live) {
      const tl = build(ev);
      for (const m of tl.marks) {
        const a = at(m.keys, tl.snapAt);
        // The first drawn key after his start must already be off the set spot.
        const t = tl.snapAt + motion.maxStartMs + motion.keyMs;
        const p = at(m.keys, Math.min(t, tl.liveEnd));
        if (Math.hypot(p.x - a.x, p.y - a.y) < 1e-4) late.push(`${ev.play.kind} ${ev.offense.call}: ${m.side}${m.slot}`);
      }
    }
    expect(late).toEqual([]);
  });

  it("with a tighter start cap in the motion data, every mark still starts within it (each cap is load-bearing)", { timeout: 30_000 }, () => {
    // The shipped starts mostly sit under the shipped 150 ms cap, so removing one of the caps in
    // timeline.ts would go unseen there. At 40 ms most positions' starts need the cap.
    const cap = 40;
    const tight: TimelineCtx = { ...ctx, motion: { ...motion, maxStartMs: cap } };
    const late: string[] = [];
    // A kneel's QB goes down once the ball reaches him (snapMs after the snap, by design), not on a start time.
    for (const ev of live.filter((e) => e.play.kind !== "kneel")) {
      const tl = timeline({ event: ev, runoffSeconds: 0, human: null, ownStart: "lined" }, templates, tight);
      for (const m of tl.marks) {
        const a = at(m.keys, tl.snapAt);
        const p = at(m.keys, Math.min(tl.snapAt + cap + motion.keyMs, tl.liveEnd));
        if (Math.hypot(p.x - a.x, p.y - a.y) < 1e-4) late.push(`${ev.play.kind} ${ev.offense.call}: ${m.side}${m.slot}`);
      }
    }
    expect(late).toEqual([]);
  });

  it("starts are staggered by reaction time: at least 4 distinct start times on a scrimmage play (M3)", () => {
    const tl = build(RUN);
    const starts = new Set(
      tl.marks.map((m) => {
        const a = at(m.keys, tl.snapAt);
        for (let t = tl.snapAt; t <= tl.snapAt + 200; t += 5) {
          const p = at(m.keys, t);
          if (Math.hypot(p.x - a.x, p.y - a.y) > 1e-6) return Math.round((t - tl.snapAt) / 5) * 5;
        }
        return -1;
      }),
    );
    expect(starts.size).toBeGreaterThanOrEqual(4);
    expect([...starts].every((s) => s >= 0 && s <= motion.maxStartMs + 25)).toBe(true);
  });
});

describe("easing, settle, ball and paths", () => {
  it("every mark is at rest at the snap and at rest at the end of the settle (M2)", () => {
    for (const ev of live.slice(0, 120)) {
      const tl = build(ev);
      for (const m of tl.marks) {
        const v0 = Math.hypot(at(m.keys, tl.snapAt).x - at(m.keys, tl.snapAt - 25).x, at(m.keys, tl.snapAt).y - at(m.keys, tl.snapAt - 25).y);
        const end = tl.liveEnd + tl.settleMs;
        const v1 = Math.hypot(at(m.keys, end).x - at(m.keys, end - 25).x, at(m.keys, end).y - at(m.keys, end - 25).y);
        expect(v0, `${m.slot} at the snap`).toBeLessThan(1e-9);
        expect(v1, `${m.slot} at the end`).toBeLessThan(0.05);
      }
    }
  });

  it("in the settle the ball, holder and tackler don't move; every other mark moves at most 1.5 yards (M7)", () => {
    for (const ev of live.slice(0, 200)) {
      const tl = build(ev);
      const b0 = at(tl.ball, tl.liveEnd);
      const b1 = at(tl.ball, tl.liveEnd + tl.settleMs);
      expect(Math.hypot(b0.x - b1.x, b0.y - b1.y)).toBeLessThan(1e-9);
      for (const m of tl.marks) {
        const p0 = at(m.keys, tl.liveEnd);
        const p1 = at(m.keys, tl.liveEnd + tl.settleMs);
        const moved = Math.hypot(p0.x - p1.x, p0.y - p1.y);
        if (m.playerId === tl.holder || m.playerId === tl.tackler) expect(moved).toBeLessThan(1e-9);
        else expect(moved).toBeLessThanOrEqual(motion.settleMaxYards + 1e-9);
      }
    }
  });

  it("the ball is size 1 at rest and grows only in flight, at most to the table's apex (M8)", { timeout: 30_000 }, () => {
    const maxApex = Math.max(motion.flight.apexMax, motion.punt.apex, motion.kickoff.apex, motion.fieldGoal.apex);
    for (const ev of live) {
      const tl = build(ev);
      expect(scaleAt(tl.ballScale, tl.snapAt)).toBe(1);
      expect(scaleAt(tl.ballScale, tl.total + 100)).toBe(1);
      for (const k of tl.ballScale) expect(k.s).toBeLessThanOrEqual(maxApex + 1e-9);
    }
    const pass = build(COMPLETE);
    expect(Math.max(...pass.ballScale.map((k) => k.s))).toBeGreaterThan(1);
  });

  it("unnamed defenders' paths stop at the read; named players' paths run to the whistle (M10)", () => {
    for (const ev of live.slice(0, 150)) {
      const tl = build(ev);
      for (const m of tl.marks) {
        if (tl.involved.includes(m.playerId)) expect(m.pathEnd, `${m.slot} named`).toBe(tl.liveEnd);
        else if (m.side === "X") expect(m.pathEnd).toBeLessThanOrEqual(Math.max(tl.read + 300, tl.snapAt + 600) + 1e-6);
      }
    }
  });

  /**
   * M5's half check on one play, over the defenders who can reach the ball (spec "Revision
   * 2026-11-29 (Joseph's ruling)" (a), M5-C1 to M5-C3). Counted as before: side X, not a fact, not
   * a DL. Reachable: d - pursuit.ringYards <= v x t / 1000, with d from his drawn spot at the read to
   * the ball at the whistle (liveEnd - 1 ms), v his own top (nat.top / k) and t = liveEnd - read -
   * his own reaction - his own accelMs / 2, floored at 0 (his own: nat, the values the timeline used).
   * Not reachable (lead's call, 2026-11-29): a defender within pursuit.ringYards + 0.25 yd of the ball at the read.
   * Not reachable (lead's call, 2026-11-30): a pursuer TM6b.4 eased (easedOf).
   * At least ceil(n / 2) of the n reachable must end closer, measured as before.
   */
  /**
   * TM6b.4's eased pursuers (Joseph, 2026-11-28, "Yes, ease them"; lead's call, 2026-11-30): timeline()
   * doesn't expose them, so they are recomputed as timeline.ts eased() decides. Only on an extended
   * drawing, one whose raw whistle is past its twin's with the extension off (whistle: "planned"); the old
   * whistle W0 is snapAt + the twin's raw whistle x k. A pursuer (nat.react.pursueAt before W0, and W0
   * before liveEnd - 25) is eased when max(0, |p - the ball at liveEnd| - the ring) / (nat.top / k) x 1000
   * + nat.accelMs / 2 + decelMs / 2 > liveEnd - W0, p his place at W0 on his raw keys (natural: false, the
   * pursuit before any drawing; the ease only acts after W0) and the ring templates.field.clearOfBallYards.
   */
  const easedOf = (ev: PlayEvent, tl: Timeline): { W0: number | null; ids: Set<string> } => {
    const variant = (extra: Partial<TimelineCtx>): Timeline => timeline({ event: ev, runoffSeconds: 0, human: null, ownStart: "lined" }, templates, { ...ctx, ...extra });
    const k = tl.marks[0]?.nat?.k ?? 1;
    const off = variant({ whistle: "planned" });
    const offK = off.marks[0]?.nat?.k ?? 1;
    const rawOn = (tl.liveEnd - tl.snapAt) / k;
    const rawOff = (off.liveEnd - off.snapAt) / offK;
    if (rawOn - rawOff <= 1e-6) return { W0: null, ids: new Set() };
    const W0 = tl.snapAt + rawOff * k;
    if (W0 >= tl.liveEnd - 25) return { W0, ids: new Set() };
    const raw = variant({ natural: false });
    const fin = at(tl.ball, tl.liveEnd);
    const ids = new Set<string>();
    for (const m of raw.marks) {
      const nat = m.nat;
      const pursueAt = nat?.react?.pursueAt ?? null;
      if (nat === undefined || pursueAt === null || W0 <= pursueAt) continue;
      const p = at(m.keys, W0);
      const need = (Math.max(0, Math.hypot(p.x - fin.x, p.y - fin.y) - templates.field.clearOfBallYards) / (nat.top / nat.k)) * 1000 + nat.accelMs / 2 + motion.decelMs / 2;
      if (need > tl.liveEnd - W0) ids.add(m.playerId);
    }
    return { W0, ids };
  };
  const m5Half = (tl: Timeline, eased: ReadonlySet<string> = new Set()): { counted: number; reachable: number; closer: number; need: number } => {
    const br = at(tl.ball, tl.read);
    // Where the ball was at the whistle (an incompletion's respot to the line comes after it).
    const be = at(tl.ball, tl.liveEnd - 1);
    const ds = tl.marks.filter((m) => m.side === "X" && !m.fact && m.position !== "DL");
    const reach = ds.filter((m) => {
      const nat = m.nat;
      if (nat === undefined) throw new Error(`${m.slot}: no natural-motion record`);
      const r = at(m.keys, tl.read);
      // Lead's call (2026-11-29): already within the ring + 0.25 yd of the ball at the read, the ring holds him there; he can't end closer.
      if (Math.hypot(r.x - br.x, r.y - br.y) <= motion.pursuit.ringYards + 0.25) return false;
      // Lead's call (2026-11-30): a pursuer TM6b eased can't reach the ball by design; the check below holds him instead.
      if (eased.has(m.playerId)) return false;
      const t = Math.max(0, tl.liveEnd - tl.read - nat.reactionMs - nat.accelMs / 2);
      return Math.hypot(r.x - be.x, r.y - be.y) - motion.pursuit.ringYards <= ((nat.top / nat.k) * t) / 1000;
    });
    const closer = reach.filter((m) => {
      const r = at(m.keys, tl.read);
      const e = at(m.keys, tl.liveEnd);
      return Math.hypot(e.x - be.x, e.y - be.y) < Math.hypot(r.x - br.x, r.y - br.y);
    }).length;
    return { counted: ds.length, reachable: reach.length, closer, need: Math.ceil(reach.length / 2) };
  };
  /** The plays M5 checks, with their Timelines: its existing skips, unchanged. */
  const m5PlaysRaw = (): { ev: PlayEvent; tl: Timeline; eased: { W0: number | null; ids: Set<string> }; label: string }[] =>
    live.flatMap((ev, i) => {
      if (ev.play.kind !== "run" && ev.play.kind !== "pass") return [];
      // Not on a change of possession: on a long interception or fumble return the defenders are
      // the escort and the pursuers chase at equal top speed, so (as in real football) they need
      // not end closer. Named in the report as a limit of M5 as written.
      if (ev.play.end.possession !== "offense") return [];
      // Lead decision (2026-11-15, spec "Note on M5"): plays that end out of bounds are skipped; the
      // carrier runs to the sideline away from the defenders after the read.
      if ("outOfBounds" in ev.play && ev.play.outOfBounds === true) return [];
      const tl = build(ev);
      // Lead-approved (2026-11-15, revision 2026-11-14 slower pace): the play must leave a defender
      // time to react and reach speed after the read, from motion.json (reactionMs + accelMs, the
      // slowest of the defenders counted below), in place of the flat 400 ms.
      const counted = tl.marks.filter((m) => m.side === "X" && !m.fact && m.position !== "DL");
      const window = Math.max(...counted.map((m) => (motion.reactionMs[m.position] ?? motion.reactionMs["other"] ?? 0) + (motion.accelMs[m.position] ?? 0)));
      if (tl.read > tl.liveEnd - window) return [];
      // Contained plays: the ball moves at most 15 yards after the read. On a breakaway the runner
      // outruns pursuers at equal speed, so they need not end closer (named in the report).
      const br0 = at(tl.ball, tl.read);
      const be0 = at(tl.ball, tl.liveEnd - 1);
      if (Math.hypot(be0.x - br0.x, be0.y - br0.y) > 15) return [];
      return [{ ev, tl, eased: easedOf(ev, tl), label: `seed 71-73 play ${i + 1} ${ev.play.kind} ${ev.offense.call} vs ${ev.defense ?? ""}` }];
    });
  /** Built once: each play's eased set takes two more builds. */
  let m5Memo: ReturnType<typeof m5PlaysRaw> | null = null;
  const m5PlaysAll = (): ReturnType<typeof m5PlaysRaw> => (m5Memo ??= m5PlaysRaw());

  it("after the read, at least half the unnamed defenders who can reach the ball end the play closer to it (M5, M5-C1, M5-C3)", { timeout: 120_000 }, () => {
    let plays = 0;
    let leftOut = 0;
    let none = 0;
    const bad: string[] = [];
    for (const { tl, eased, label } of m5PlaysAll()) {
      const h = m5Half(tl, eased.ids);
      if (h.reachable < h.counted) leftOut++;
      // n = 0: the half check is skipped and the play doesn't count toward plays.
      if (h.reachable === 0) {
        none++;
        continue;
      }
      if (h.closer < h.need) bad.push(`${label}: ${h.closer} of ${h.reachable} reachable (of ${h.counted} counted) end closer, ${h.need} needed`);
      plays++;
    }
    // M5-C3: how many plays left a counted defender out of the reachable set, and how many had none.
    console.log(`M5: ${plays} plays checked; ${leftOut} left at least one counted defender out of the reachable set; ${none} had none reachable (skipped)`);
    expect(bad).toEqual([]);
    expect(plays).toBeGreaterThan(50);
  });

  it("M5-C2, not weakened: a sampled play whose reachable defenders are held at their read spots from the read on fails the half check", { timeout: 120_000 }, () => {
    const held = (tl: Timeline, eased: ReadonlySet<string>): Timeline => {
      const ids = new Set(
        tl.marks
          .filter((m) => m.side === "X" && !m.fact && m.position !== "DL")
          .filter((m) => {
            const nat = m.nat as NonNullable<typeof m.nat>;
            const r = at(m.keys, tl.read);
            const br = at(tl.ball, tl.read);
            if (Math.hypot(r.x - br.x, r.y - br.y) <= motion.pursuit.ringYards + 0.25) return false;
            if (eased.has(m.playerId)) return false;
            const be = at(tl.ball, tl.liveEnd - 1);
            const t = Math.max(0, tl.liveEnd - tl.read - nat.reactionMs - nat.accelMs / 2);
            return Math.hypot(r.x - be.x, r.y - be.y) - motion.pursuit.ringYards <= ((nat.top / nat.k) * t) / 1000;
          })
          .map((m) => m.playerId),
      );
      return {
        ...tl,
        marks: tl.marks.map((m) => {
          if (!ids.has(m.playerId)) return m;
          const r = at(m.keys, tl.read);
          return { ...m, keys: [...m.keys.filter((q) => q.t < tl.read), { t: tl.read, ...r }, { t: tl.liveEnd + tl.settleMs + 1, ...r }] };
        }),
      };
    };
    // The first sampled play M5 checks that passes as drawn and where the ball ends no nearer any
    // reachable defender's read spot than it was at the read (so a defender who stands still can't end
    // closer by the ball coming to him): held, it fails.
    const checked = m5PlaysAll().filter(({ tl, eased }) => m5Half(tl, eased.ids).reachable > 0);
    const first = checked.find(({ tl, eased }) => {
      const h = m5Half(tl, eased.ids);
      if (h.closer < h.need) return false;
      const br = at(tl.ball, tl.read);
      const be = at(tl.ball, tl.liveEnd - 1);
      const heldTl = held(tl, eased.ids);
      return heldTl.marks.every((m) => {
        const o = tl.marks.find((x) => x.playerId === m.playerId);
        if (o === undefined || o.keys === m.keys) return true;
        const r = at(o.keys, tl.read);
        return Math.hypot(r.x - be.x, r.y - be.y) >= Math.hypot(r.x - br.x, r.y - br.y);
      });
    });
    expect(first).toBeDefined();
    if (first === undefined) return;
    const ids = first.eased.ids;
    const a = m5Half(first.tl, ids);
    expect(a.closer, first.label).toBeGreaterThanOrEqual(a.need);
    const b = m5Half(held(first.tl, ids), ids);
    expect(b.reachable, first.label).toBe(a.reachable);
    expect(b.closer, `${first.label}, held: ${b.closer} of ${b.reachable} end closer`).toBeLessThan(b.need);
    const failing = checked.filter(({ tl, eased }) => {
      const h = m5Half(held(tl, eased.ids), eased.ids);
      return h.closer < h.need;
    }).length;
    console.log(`M5-C2: held at their read spots, ${failing} of ${checked.length} checked plays fail the half check`);
  });

  // Lead's call (2026-11-30), in M5's place for the pursuers TM6b.4 eases (Joseph, 2026-11-28, "Yes, ease
  // them"): he jogs on toward the ball, so he is no farther from it at the whistle than at the old whistle
  // W0; one the ring holds at W0 stays on it. The ball at each time, as M5 reads it (liveEnd - 1 ms at the whistle).
  /**
   * The pile radius of TM-C23 (docs/specs/m2-tackler-merged.md, "Lead ruling, 2026-11-28, on TM-C23":
   * clearOfBallYards + 0.5 yd, read from templates.json, never hard-coded). Named here as
   * tackler-tm6b.spec.test.ts's PILE is, which can't be imported (a spec file).
   */
  const PILE = templates.field.clearOfBallYards + 0.5;
  it("TM6b.4's eased pursuers: each is no farther from the ball at the whistle than at the old whistle, or, held by the ring then, still on it", { timeout: 120_000 }, () => {
    const bad: string[] = [];
    const seen: string[] = [];
    let n = 0;
    for (const { tl, eased, label } of m5PlaysAll()) {
      if (eased.W0 === null) continue;
      const W0 = eased.W0;
      for (const m of tl.marks) {
        if (!eased.ids.has(m.playerId) || m.side !== "X" || m.fact || m.position === "DL") continue;
        n++;
        const b0 = at(tl.ball, W0);
        const b1 = at(tl.ball, tl.liveEnd - 1);
        const p0 = at(m.keys, W0);
        const p1 = at(m.keys, tl.liveEnd);
        const d0 = Math.hypot(p0.x - b0.x, p0.y - b0.y);
        const d1 = Math.hypot(p1.x - b1.x, p1.y - b1.y);
        // Lead's call (2026-11-30): at the pile at W0 (TM-C23's radius) the ring holds him, so "no farther"
        // can't apply; he stays at the pile instead, the same radius at the whistle.
        const ringHeld = d0 <= PILE + 1e-6;
        const line = `${label} X${m.slot}: ${d0.toFixed(2)} yd from the ball at the old whistle (${(W0 - tl.snapAt).toFixed(0)} ms), ${d1.toFixed(2)} at the whistle (${(tl.liveEnd - tl.snapAt).toFixed(0)} ms)${ringHeld ? ", ring-held" : ""}`;
        seen.push(line);
        if (ringHeld ? d1 > PILE + 1e-6 : d1 > d0 + 1e-6) bad.push(line);
      }
    }
    // The case that brought this in, reported whatever it reads.
    console.log(`TM6b eased pursuers in M5's sample: ${n}\n${seen.join("\n")}`);
    expect(n).toBeGreaterThan(0);
    expect(bad).toEqual([]);
  });
});

describe("before the snap", () => {
  it("their huddle doesn't depend on their call (P1)", () => {
    const presets = ["baseCover3", "nickelCover1Blitz", "dimeCover4", "goalLine", "prevent"];
    const looks = presets.map((preset) => {
      const tl = build({ ...COMPLETE, defense: preset }, "offense");
      return JSON.stringify(
        tl.marks
          .filter((m) => m.side === "X")
          .map((m) => at(m.keys, 0))
          .map((p) => [Math.round(p.x * 1000), Math.round(p.y * 1000)])
          .sort(),
      );
    });
    expect(new Set(looks).size).toBe(1);
    // And they are in the huddle, not lined up: no defender sits on the line at t = 0.
    const tl = build(COMPLETE, "offense");
    for (const m of tl.marks.filter((x) => x.side === "X")) expect(m.huddle).toBe(true);
  });

  it("the same calls with different results draw the same frames before the snap (P3)", () => {
    const a = build(COMPLETE, "offense");
    const b = build({ ...INCOMPLETE, offense: COMPLETE.offense, defense: COMPLETE.defense }, "offense");
    for (const t of [0, 100, a.setAt, a.snapAt - 1]) {
      const fa = a.marks.map((m) => [m.playerId, at(m.keys, t)]);
      const fb = b.marks.map((m) => [m.playerId, at(m.keys, t)]);
      expect(fb).toEqual(fa);
      expect(at(b.ball, t)).toEqual(at(a.ball, t));
    }
    expect(b.preview).toEqual(a.preview);
    expect(a.preview).not.toBeNull();
  });

  it("a public line-up (a punt) has no huddle and no line-up phase", () => {
    const punt = sample.find((e) => e.play.kind === "punt");
    if (punt === undefined) throw new Error("no punt in the sample");
    const tl = build(punt, "defense");
    expect(tl.marks.every((m) => !m.huddle)).toBe(true);
    expect(tl.lineUpMs).toBe(0);
  });

  it("the line-up runs with the run-off and the set is 300 ms", () => {
    const tl = timeline({ event: { ...RUN, before: snap({ clock: 500 }) }, runoffSeconds: 20, human: "offense" }, templates, ctx);
    expect(tl.lineUpMs).toBe(Math.max(motion.preSnap.lineUpMs, motion.preSnap.runoffMaxMs));
    expect(tl.snapAt - tl.setAt).toBe(motion.preSnap.setMs);
  });
});
