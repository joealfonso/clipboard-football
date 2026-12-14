// test-writer's spec test for the set's facing (docs/specs/m2-8bit-players.md D6 item 1 and the States
// table: "Set: set crouch, facing up (offense) or down (defense)"). The offense passes. The defense is
// a FLAG: see the assertion's message. Written from the spec, not the poses module.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { poseAt, poseTrack } from "../src/ui/poses";
import { parseMotion, parseTemplates } from "../src/ui/templates";
import { at, timeline } from "../src/ui/timeline";
import { ALL_FIXTURES } from "./fixtures";

const root = join(import.meta.dirname, "../../..");
const read = (p: string): unknown => JSON.parse(readFileSync(join(root, p), "utf8"));
const templates = parseTemplates(read("data/ui/templates.json"));
const motion = parseMotion(read("data/ui/motion.json"));
const personnel = read("data/engine/personnel.json") as { presetPackage: Record<string, string> };
const FIX = Object.entries(ALL_FIXTURES).map(([name, ev]) => ({ name, tl: timeline({ event: ev, runoffSeconds: 0, human: "offense", ownStart: "lined" }, templates, { presetPackage: personnel.presetPackage, endZoneYards: 10, numbers: {}, pxPerYard: 9.26, markPx: 14, motion }) }));

/** Every (fixture, mark) in the set pose at the last ms before the snap, with the facing the spec says. */
function setMarks(): { name: string; id: string; side: "O" | "X"; facing: string; want: string }[] {
  const out: { name: string; id: string; side: "O" | "X"; facing: string; want: string }[] = [];
  for (const { name, tl } of FIX) {
    if (!(tl.snapAt > tl.setAt)) continue;
    const tr = poseTrack(tl, motion.players);
    const t = tl.snapAt - 1;
    for (const m of tl.marks) {
      const p = poseAt(tr, m.playerId, t);
      if (p.pose !== "set") continue;
      const y = at(m.keys, t).y;
      out.push({ name, id: m.playerId, side: m.side, facing: p.facing, want: y < tl.los ? "N" : y > tl.los ? "S" : m.side === "O" ? "N" : "S" });
    }
  }
  return out;
}

describe("D6 item 1 and the States table: at the set the offense faces up (backs) and the defense faces down (faces)", () => {
  it("every offensive player in the set pose faces N, on every fixture", () => {
    const o = setMarks().filter((s) => s.side === "O");
    expect(o.length).toBeGreaterThan(100);
    expect(o.filter((s) => s.facing !== "N").map((s) => `${s.name} ${s.id}:${s.facing}`)).toEqual([]);
  });
  it("every defensive player in the set pose faces S, on every fixture", () => {
    const x = setMarks().filter((s) => s.side === "X");
    expect(x.length).toBeGreaterThan(100);
    expect(x.filter((s) => s.facing !== "S").map((s) => `${s.name} ${s.id}:${s.facing}`)).toEqual([]);
  });
});
