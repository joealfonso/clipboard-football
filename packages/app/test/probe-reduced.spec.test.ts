// The TM6 extension search's probes build a reduced mark set (c41b407, "speed 3": the tackler, the ball's
// holders, the tackler's line partner with only his hand fight's contact, and the stalk target of an
// offense-side stalker among them), and its stated behavior is "no output change". Probes are internal, so a
// wrong probe shows only as another extension in the final drawing: these tests compare final drawings with
// the ones drawn before the change (probe-reduced.reference.json, from 80542f7, which built all 22 marks).
//
// Written by test-writer from the stated behavior. The existing references (tackler-tm6.reference.json,
// TM-C19) hold only plays the search does not extend, and TM-C21 reads a property of the extended ones, so
// until these tests a wrong probe on an extended play was caught on one play of S (seed 3 play 114) by one
// property check.
//
// Readings (test constants):
// - SYN: a shotgun screenPass to TE1 for a 1 yd loss, completed, with the named tackler of the name's slot.
//   The search extends these, and the TE1 holder is a stalker.
// - Offense-side tacklers are the fixtures INT_RETURN_OL, INT_RETURN_RB, FUMBLE_RETURN, STRIP_SACK_RETURN
//   and the plays of S with an offense-side tackler; they are in the reference when extended.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { PlayEvent } from "../src/engine/types";
import type { Timeline } from "../src/ui/timeline";
import { build, mk, motion, S, tableRatings, type Ratings, type Sample } from "./player-reactions.checks";
import { stableHash } from "./stable-digest";
import { stripped } from "./p8b18-timeline.capture";
import { FIX } from "./tackler-timeline.checks";

const LONG = { timeout: 600_000 };

interface Reference {
  readonly meta: Record<string, unknown>;
  readonly plays: Readonly<Record<string, string>>;
}
const REF = JSON.parse(readFileSync(join(import.meta.dirname, "probe-reduced.reference.json"), "utf8")) as Reference;

const VARIANTS: Readonly<Record<string, Partial<Parameters<typeof build>[3]>>> = { natural: {}, raw: { natural: false } };

/** The SYN family's offense and defense id prefixes: the test ids, and two shaped like a generated league's. */
const PREFIXES: readonly (readonly [string, string])[] = [
  ["O-", "X-"],
  ["CinderHillEmbers-", "FoxHollowFoxes-"],
  ["Zed", "Yak"],
];
const SYN_SLOTS: Readonly<Record<string, readonly string[]>> = {
  nickelCover2: ["LB1", "LB2", "CB1", "CB2", "CB3", "S1", "S2"],
  baseCover2: ["LB1", "LB2", "LB3", "CB1", "CB2", "S1"],
};
function synthetic(): Sample[] {
  const out: Sample[] = [];
  for (const [preset, slots] of Object.entries(SYN_SLOTS))
    for (const [po, px] of PREFIXES)
      for (const slot of slots)
        for (const gain of [-1, 3]) {
          const ev0 = mk({ formation: "shotgun", call: "screenPass", preset, result: "complete", gain, parts: { passer: "O-QB1", target: "O-TE1", receiver: "O-TE1", tackler: `X-${slot}` } });
          const ev = JSON.parse(JSON.stringify(ev0).replace(/"O-/g, `"${po}`).replace(/"X-/g, `"${px}`)) as PlayEvent;
          out.push({ name: `SYN ${preset} ${po}${slot} ${gain}`, ev, ratings: tableRatings(ev) });
        }
  return out;
}
/**
 * LINE: tacklers on the line and offense-side tacklers, which have a line partner whose hand fight the probe
 * reads (the run family, with DL, LB, CB and S tacklers; passes with DL tacklers; and a returned interception
 * tackled by each offense slot).
 */
function lineFamily(): Sample[] {
  const out: Sample[] = [];
  const add = (name: string, e: Parameters<typeof mk>[0]): void => {
    const ev = mk(e);
    out.push({ name, ev, ratings: tableRatings(ev) });
  };
  for (const tk of ["DL1", "DL2", "DL3", "DL4", "LB1", "CB1", "S1"])
    for (const gain of [-3, -1, 1, 4])
      for (const call of ["insideRun", "outsideRun", "qbSneak"])
        add(`LINE run ${call} ${tk} ${gain}`, { formation: call === "qbSneak" ? "underCenter" : "shotgun", call, preset: "baseCover3", result: "run", gain, runLocation: call === "outsideRun" ? "left" : "middle", parts: { ballCarrier: call === "qbSneak" ? "O-QB1" : "O-RB1", tackler: `X-${tk}` } });
  for (const tk of ["DL1", "DL3", "LB2", "CB2"])
    for (const gain of [-6, -2, 3])
      for (const call of ["screenPass", "shortPass", "playAction"])
        add(`LINE pass ${call} ${tk} ${gain}`, { formation: "shotgun", call, preset: "nickelCover3", result: "complete", gain, parts: { passer: "O-QB1", target: "O-RB1", receiver: "O-RB1", tackler: `X-${tk}` } });
  for (const tk of ["OL1", "OL3", "OL5", "TE1", "RB1", "WR1", "QB1"])
    for (const gain of [2, 14])
      add(`LINE int ${tk} ${gain}`, { formation: "shotgun", call: "deepPass", preset: "nickelCover3", result: "interception", gain, parts: { passer: "O-QB1", target: "O-WR2", interceptor: "X-CB1", tackler: `O-${tk}` } });
  return out;
}
const SAMPLES = (): Map<string, Sample> => new Map([...synthetic(), ...lineFamily(), ...FIX.map((s) => ({ ...s, name: `FIX ${s.name}` })), ...S().map((s) => ({ ...s, name: `S ${s.name}` }))].map((s) => [s.name, s]));

const split = (key: string): { name: string; variant: string } => {
  const i = key.lastIndexOf("|");
  return { name: key.slice(0, i), variant: key.slice(i + 1) };
};

describe("probe-reduced search: the final drawing is the one drawn with every mark built", () => {
  it("the reference names plays that exist, in both variants, with the stalk family and offense-side tacklers among them", () => {
    const samples = SAMPLES();
    const keys = Object.keys(REF.plays);
    const missing = keys.filter((k) => !samples.has(split(k).name) || VARIANTS[split(k).variant] === undefined);
    expect(missing).toEqual([]);
    expect(keys.length).toBeGreaterThanOrEqual(400);
    expect(keys.filter((k) => k.startsWith("SYN ")).length).toBeGreaterThanOrEqual(60);
    expect(keys.some((k) => k.startsWith("LINE run ") && /DL\d/.test(k)), "a run tackled by a lineman").toBe(true);
    expect(keys.some((k) => k.startsWith("LINE int ")), "an offense-side tackler").toBe(true);
    for (const fx of ["INT_RETURN_OL", "INT_RETURN_RB", "FUMBLE_RETURN", "STRIP_SACK_RETURN"]) expect(samples.has(`FIX ${fx}`), fx).toBe(true);
    for (const v of Object.keys(VARIANTS)) expect(keys.some((k) => split(k).variant === v), v).toBe(true);
  });

  it("every play the search extends, natural motion on and off, hashes as it did with every mark built", LONG, () => {
    const samples = SAMPLES();
    const bad: string[] = [];
    for (const [key, hash] of Object.entries(REF.plays)) {
      const { name, variant } = split(key);
      const s = samples.get(name) as Sample;
      // Rewritten for docs/specs/m2-8bit-players.md P8B18 and P8B30: the display-only fields the pixel
      // players add are stripped, and (docs/specs/m2-in-game-fun.md FUN13) so are the fun pass's (fx.hit's
      // `hits`, the plate's `standout`); everything else is hashed as before.
      const { hits: _hits, standout: _standout, ...drawing } = build(s.ev, s.ratings as Ratings | undefined, motion, VARIANTS[variant]);
      void [_hits, _standout];
      const now = stableHash(stripped(drawing));
      if (now !== hash) bad.push(`${key}: ${now}, reference ${hash}`);
    }
    expect(bad.length === 0 ? [] : [`${bad.length} of ${Object.keys(REF.plays).length} differ`, ...bad.slice(0, 25)]).toEqual([]);
  });

  it("can fail: one key a hundred-thousandth of a yard off is another hash", () => {
    const s = SAMPLES().get("SYN nickelCover2 O-LB1 -1") as Sample;
    const tl = build(s.ev, s.ratings as Ratings | undefined);
    const mark = tl.marks.find((m) => m.playerId === tl.tackler);
    expect(mark).toBeDefined();
    const nudged: Timeline = { ...tl, marks: tl.marks.map((m) => (m === mark ? { ...m, keys: m.keys.map((q, i) => (i === m.keys.length - 1 ? { ...q, x: q.x + 1e-5 } : q)) } : m)) };
    expect(stableHash(nudged)).not.toBe(stableHash(tl));
  });
});
