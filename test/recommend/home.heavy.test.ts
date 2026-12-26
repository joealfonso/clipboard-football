// The first slice of the calling screen over 200 seeded games (docs/specs/m3-calling-screen-playbook-and-routes.md):
// FS-7, FS-8 and FS-16 on every reason the coordinators give. The short version is
// packages/app/test/advice.test.ts.

import { describe, expect, it, vi } from "vitest";
import { renderReason } from "@clipboard-football/sim";
import { fullReason, homeReason, reasonProblem } from "../../packages/app/src/ui/advice";
import { advisedReasons, factsOf, GENDERED, reasonsOf, walkAdvised } from "../../packages/app/test/advice-support";

const SEEDS = 200;
const PER_TEST = 25;
const BANNED = /%|expected points|\byards?\b/i;
/** Advice that fails its schema is dropped with a warning, so a warning is a failure here. */
const warned = vi.spyOn(console, "warn");
const reasons = advisedReasons();
const from = Array.from({ length: SEEDS / PER_TEST }, (_, i) => i * PER_TEST + 1);

describe("the reasons of 200 games", () => {
  it.each(from)(`${PER_TEST} seeds from %i`, (first) => {
    let seen = 0;
    for (let seed = first; seed < first + PER_TEST; seed++) {
      // Every fifth game is one from before AI teams had styles.
      const styles = seed % 5 !== 0;
      walkAdvised(seed, seed % 2 === 0 ? "away" : "home", (a) => {
        const r = a.recommendation;
        if (r === null) return;
        for (const reason of reasonsOf(r)) {
          const [full, home] = [fullReason(reason, reasons), homeReason(reason, reasons)];
          const problem = reasonProblem(reason, factsOf(a, r));
          if (problem !== null || full !== renderReason(reason, reasons) || BANNED.test(home) || (!styles && /their coordinator/i.test(full))) throw new Error(`seed ${seed}, request ${a.request.seq}: ${problem ?? ""} ${home} / ${full}`);
          if (GENDERED.test(home)) throw new Error(`seed ${seed}: ${home}`);
          seen++;
        }
      }, styles);
    }
    expect(seen).toBeGreaterThan(PER_TEST * 300);
    expect(warned.mock.calls).toEqual([]);
  });
});
