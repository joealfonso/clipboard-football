// The capture of sideline-ring-fix.before.json (not run by vitest: the name has no .test). To recapture,
// which only a person who has checked a change was intended does, never to make a test pass: `git archive`
// the tree to measure into a new directory, link node_modules the way the repo's before-build copy does,
// copy this file into packages/app/test there as sideline-ring-fix.capture.test.ts, set BASE_HEAD (the
// commit) and BASE_OUT (the output path), and run `vitest run packages/app/test/sideline-ring-fix.capture.test.ts`
// (a few seconds). Written 2026-12-06 from commit d92f9ac, the branch before the ring fix build (lead's
// ruling, from review: no out-of-bounds lineman over 3 x top unless the same mark was over 3 x before the fix).
// The peak reading is sideline-ring-fix.spec.test.ts's `peaks` (PR-C10's: keys at least 5 ms apart, snap to
// whistle, over his own top), copied here so the tree before the fix reads it the same way.
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import type { Key, Timeline, TLMark } from "../src/ui/timeline";
import { oobCarries, VARIANTS } from "./sideline-run.checks";
import { dist } from "./player-reactions.checks";

const named = (tl: Timeline, m: TLMark): boolean => m.fact || m.playerId === tl.tackler || tl.involved.includes(m.playerId);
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

it("captures sideline-ring-fix.before.json from this tree", { timeout: 1_200_000 }, () => {
  const over: Record<string, number> = {};
  for (const v of VARIANTS)
    for (const o of oobCarries(v)) {
      const pk = peaks(o.tl);
      for (const m of o.tl.marks) {
        const s = pk.get(m.playerId);
        if (s === undefined || (m.position !== "DL" && m.position !== "OL")) continue;
        if (s > 3) over[`${v} ${o.seed}|${o.i} ${m.side}${m.slot}`] = Math.round(s * 1e4) / 1e4;
      }
    }
  const sha = (f: string): string => createHash("sha256").update(readFileSync(new URL(`../src/ui/${f}`, import.meta.url))).digest("hex");
  const meta = {
    what: "sideline-ring-fix before reference (docs/specs/m2-sideline-ring-fix.md, edge case 'No mark may exceed 3 x top', as ruled by the lead in review 2026-12-06): every unnamed out-of-bounds lineman (DL, OL) of seeds 71 to 82 drawn over 3 x his top on the tree BEFORE the ring fix, no ratings and the app's ratings, keyed 'variant seed|index sideSlot', the value his peak over top (rounded to 1e-4). Captured by sideline-ring-fix.capture.ts in a byte copy of the commit (git archive).",
    capturedOn: "2026-12-06",
    gitHead: process.env["BASE_HEAD"] ?? "",
    treeDirty: false,
    treeNote: "git archive of d92f9ac (the spec commit, before the ring fix build). Recaptured only by a person who has checked a change was intended, never to make a test pass.",
    sha256: { "packages/app/src/ui/timeline.ts": sha("timeline.ts"), "packages/app/src/ui/motion.ts": sha("motion.ts"), "packages/app/src/ui/natural.ts": sha("natural.ts") },
  };
  writeFileSync(process.env["BASE_OUT"] ?? "/tmp/sideline-ring-fix.before.json", JSON.stringify({ meta, over }, null, 1) + "\n");
});
