// The capture of p8b18-timeline.before.json (not run by vitest: the name has no .test). It hashes
// every fixture's Timeline with the display-only fields of docs/specs/m2-8bit-players.md
// (TLMark.engaged, TLMark.poseKeys, Timeline.throw, Timeline.down, Timeline.held) stripped, for P8B18. Written 2026-12-13 from
// commit 5ceb7dc, before those fields existed. Re-recorded 2026-12-14 from m2/playable at 9d84311 (after PR 28's
// motion fixes and PR 35's fun pass moved the drawing on purpose), which has none of those fields; the merged
// tree's stripped timelines hashed identical to it on all 60 entries before the re-record. To recapture, which only a person who has checked a
// change was intended does, never to make a test pass:
// node --import ./scripts/engine/register.mjs packages/app/test/p8b18-timeline.capture.ts > packages/app/test/p8b18-timeline.before.json

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { timeline, type Timeline } from "../src/ui/timeline";
import { ALL_FIXTURES } from "./fixtures";
import { stableHash } from "./stable-digest";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };

/** A Timeline without the pixel players' display fields, as P8B18 compares it. */
export function stripped(tl: Timeline): unknown {
  // Timeline.held (the held ball, lead 2026-12-14) is display only too: stripped like throw and down (P8B18, P8B34).
  const { throw: _t, down: _d, held: _h, ...rest } = tl as Timeline & { throw?: unknown; down?: unknown; held?: unknown };
  void _t;
  void _d;
  void _h;
  return { ...rest, marks: rest.marks.map((m) => {
    // TLMark.poseKeys (the sway-free path, lead 2026-12-13) is display only too: stripped like engaged (P8B18).
    const { engaged: _e, poseKeys: _p, ...mk } = m as typeof m & { engaged?: unknown; poseKeys?: unknown };
    void _e;
    void _p;
    return mk;
  }) };
}

export function digests(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, ev] of Object.entries(ALL_FIXTURES))
    for (const human of ["offense", "defense", null] as const) {
      const tl = timeline({ event: ev, runoffSeconds: 0, human, ownStart: "lined" }, templates, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: 9.26, markPx: 14, motion });
      out[`${name} ${human ?? "none"}`] = stableHash(stripped(tl));
    }
  return out;
}

if (process.argv[1]?.endsWith("p8b18-timeline.capture.ts") === true) process.stdout.write(`${JSON.stringify(digests(), null, 2)}\n`);
