// docs/specs/m2-plausible-tackler.md, 1.4 (the engine's alignment is the one the animation draws)
// and the run half of 1.5 (the strong side and the other ball points of Terms), written by
// test-writer from the spec. Both sides are read from the shipped files: templates.json through
// art.ts alignment(), before line spacing, and participants.json raw. 1.5's completions are in
// plausible-tackler.heavy.test.ts, over the simulated games.

import { describe, expect, it } from "vitest";
import { alignment, receiverRoles, RUN_LEAVES, type SlotRef } from "../../packages/app/src/ui/art";
import { MID_X } from "../../packages/app/src/ui/motion";
import { engine } from "./plausible-tackler.engine";
import { personnel, templates } from "./plausible-tackler.measure";

type Xs = Readonly<Record<string, number>>;
const ORDER = ["QB", "RB", "WR", "TE", "OL", "DL", "LB", "CB", "S", "K", "P"];
const refs = (counts: Readonly<Record<string, number>>): SlotRef[] => ORDER.flatMap((p) => Array.from({ length: counts[p] ?? 0 }, (_, i) => ({ slot: `${p}${i + 1}`, position: p }) as SlotRef));

/** Slot -> x from the middle as art.ts draws it. */
function drawn(slots: readonly SlotRef[], tmpl: Parameters<typeof alignment>[1], side: "O" | "X", over?: Parameters<typeof alignment>[4]): Xs {
  const pts = alignment(slots, tmpl, side, 50, over);
  return Object.fromEntries(slots.map((s, i) => [s.slot, (pts[i] as { x: number }).x - MID_X]));
}

function differences(what: string, want: Xs, got: Xs | undefined): string[] {
  if (got === undefined) return [`${what}: not in participants.json`];
  const out: string[] = [];
  for (const [s, x] of Object.entries(want)) {
    const g = got[s];
    if (g === undefined) out.push(`${what} ${s}: not in participants.json`);
    else if (!(Math.abs(g - x) <= 1e-9)) out.push(`${what} ${s}: engine ${g}, drawn ${x}`);
  }
  for (const s of Object.keys(got)) if (!(s in want)) out.push(`${what} ${s}: not on the field`);
  return out;
}

const A = engine.alignment ?? {};

describe("1.4: the engine's x for every slot is art.ts alignment()'s, within 1e-9", () => {
  it.each(Object.keys(templates.offense))("offense formation %s", (f) => {
    expect(personnel.offense[f], `personnel has no ${f}`).toBeDefined();
    expect(differences(f, drawn(refs(personnel.offense[f] ?? {}), templates.offense[f], "O"), A.offense?.[f])).toEqual([]);
  });

  it.each(Object.keys(personnel.packages))("defense package %s, with no preset", (pkg) => {
    expect(differences(pkg, drawn(refs(personnel.packages[pkg] ?? {}), templates.defense[pkg], "X"), A.defense?.[pkg])).toEqual([]);
  });

  it.each(Object.entries(personnel.presetPackage))("preset %s on its package %s", (preset, pkg) => {
    const want = drawn(refs(personnel.packages[pkg] ?? {}), templates.defense[pkg], "X", templates.presetAlignment[preset]);
    const base = A.defense?.[pkg];
    const got = base === undefined ? undefined : { ...base, ...A.presetAlignment?.[preset] };
    expect(differences(preset, want, got)).toEqual([]);
  });

  it("every preset alignment templates.json has is in participants.json and the other way round", () => {
    expect(Object.keys(A.presetAlignment ?? {}).sort()).toEqual(Object.keys(templates.presetAlignment).sort());
  });

  it.each(Object.keys(personnel.kick))("kick unit %s", (u) => {
    expect(differences(u, drawn(refs(personnel.kick[u] ?? {}), templates.kick[u], "O"), A.kick?.[u])).toEqual([]);
  });

  it.each(Object.keys(templates.returnUnits))("the unit facing the %s", (u) => {
    const unit = engine.receivingUnit[u];
    const counts = unit === undefined ? undefined : engine.returnUnits[unit];
    const slots = counts !== undefined ? refs(counts) : (Object.keys(templates.returnUnits[u] ?? {}).map((s) => ({ slot: s, position: s.replace(/\d+$/, "") })) as SlotRef[]);
    expect(slots.length).toBe(11);
    expect(differences(u, drawn(slots, templates.returnUnits[u], "X"), A.returnUnits?.[u])).toEqual([]);
  });
});

describe("1.5: the engine's ball point is the timeline's", () => {
  const B = engine.ballPoint;

  it.each(Object.keys(personnel.offense))("the strong side of %s is receiverRoles(...).strong", (f) => {
    const slots = refs(personnel.offense[f] ?? {});
    expect(B?.strong?.[f]).toBe(receiverRoles(slots, alignment(slots, templates.offense[f], "O", 50)).strong);
  });

  it("runs: the middle for insideRun and qbSneak, 9 yd to the strong side for outsideRun; the middle for a scramble, an interception and a kick (Terms)", () => {
    expect(Object.keys(B?.run ?? {}).sort()).toEqual([...RUN_LEAVES].sort());
    expect(B?.run?.["insideRun"]).toBe(0);
    expect(B?.run?.["qbSneak"]).toBe(0);
    expect(B?.run?.["outsideRun"]).toBe(9);
    for (const k of ["scramble", "interception", "kickoff", "punt"] as const) expect(B?.[k], k).toBe(0);
  });

  it("completions: every formation, pass leaf and eligible target slot has a ball point on the field", () => {
    const bad: string[] = [];
    let n = 0;
    for (const [f, counts] of Object.entries(personnel.offense))
      for (const [leaf, shares] of Object.entries(engine.roles["target"]?.byLeaf ?? {}))
        for (const s of refs(counts)) {
          if (!((shares[s.position] ?? 0) > 0)) continue;
          n++;
          const x = B?.completion?.[f]?.[leaf]?.[s.slot];
          if (x === undefined || !(Math.abs(x) <= MID_X)) bad.push(`${f} ${leaf} ${s.slot}: ${x ?? "missing"}`);
        }
    expect(n).toBeGreaterThan(100);
    expect(bad.slice(0, 20)).toEqual([]);
  });
});
