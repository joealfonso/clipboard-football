// The capture of sideline-run.base.json (not run by vitest: the name has no .test). To recapture, which
// only a person who has checked a change was intended does, never to make a test pass: `git archive` the
// tree to measure into a new directory, link node_modules the way the repo's before-build copy does,
// copy sideline-run.checks.ts and this file into packages/app/test there as sideline-run.checks.ts and
// sideline-run.capture.test.ts, set BASE_HEAD (the commit) and BASE_OUT (the output path), and run
// `vitest run packages/app/test/sideline-run.capture.test.ts` (about 2 minutes). Written 2026-12-05
// from commit 24bb671, the branch before the sideline run build.
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { it } from "vitest";
import { capture } from "./sideline-run.checks";

it("captures sideline-run.base.json from this tree", { timeout: 1_200_000 }, () => {
  const sha = (f: string): string => createHash("sha256").update(readFileSync(new URL(`../src/ui/${f}`, import.meta.url))).digest("hex");
  const meta = {
    what: "sideline-run base reference (docs/specs/m2-sideline-run.md, SR7 to SR11 and S3's amendment): per-play values of the tree BEFORE the sideline run build, drawn over seeds 71 to 82 (playGame(seed, seed % 2 ? away : home, seed)), with no ratings and with the app's ratings. Captured by sideline-run.checks.ts capture(), run through sideline-run.capture.test.ts in a byte copy of HEAD (git archive).",
    capturedOn: "2026-12-05",
    gitHead: process.env["BASE_HEAD"] ?? "",
    treeDirty: false,
    treeNote: "git archive HEAD of m2/sideline-run: the branch before the uncommitted sideline run build (timeline.ts without sideline.ts). Recaptured only by a person who has checked a change was intended, never to make a test pass.",
    sha256: { "packages/app/src/ui/timeline.ts": sha("timeline.ts"), "packages/app/src/ui/motion.ts": sha("motion.ts") },
  };
  writeFileSync(process.env["BASE_OUT"] ?? "/tmp/sideline-run.base.json", JSON.stringify({ meta, ...capture() }));
});
