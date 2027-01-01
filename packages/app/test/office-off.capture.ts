// The capture of office-off.before.json (not run by vitest: the name has no .test). To recapture, which
// only a person who has checked a change was intended does, never to make a test pass: in a tree without
// the change, copy this file to office-off.capture.test.ts, set BASE_OUT to the output path and run it.
// Written 2026-12-26 from commit 775cb21, before any roster move screen. Recaptured 2026-12-27 from
// 31a556a (the engine branch, no roster move screens) after the desktop stage and season stats changed
// the hub; the merge fe6c4ee gave the same recording, step for step. Recaptured 2026-12-31 from
// 5d00fd7f (the engine branch merged with m2/playable at 9b054fac, no roster move screens) after
// player cards, Close & Back, pro-league draft, and team places changed the switched-off screens.
import { writeFileSync } from "node:fs";
import { beforeAll, it } from "vitest";
import { installFakeDom } from "./fake-dom";
import { drafted, prepare } from "./m5-roster-spec-support";
import { recordOff } from "./office-off.record";

beforeAll(() => installFakeDom(1280, 720));

it("captures office-off.before.json from this tree", { timeout: 600_000 }, async () => {
  const prep = prepare();
  const pages: Record<string, string> = {};
  const steps = await recordOff(prep, drafted(prep, 31), (step, page) => void (pages[step] = page));
  writeFileSync(process.env["BASE_OUT"] ?? "/tmp/office-off.before.json", `${JSON.stringify({ gitHead: process.env["BASE_HEAD"] ?? "", steps }, null, 1)}\n`);
  if (process.env["BASE_PAGES"] !== undefined) writeFileSync(process.env["BASE_PAGES"], JSON.stringify(pages, null, 1));
});
