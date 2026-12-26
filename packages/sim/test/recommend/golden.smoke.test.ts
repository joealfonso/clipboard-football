// D3: the pinned recommendations still come out the same, in this process and on this machine.

import { expect, it, vi } from "vitest";
import { digest, pinnedNow, readPinned } from "../../../../scripts/recommend/golden";

// Whole games are played here. These check the advice, not its speed, so a busy machine gets time.
vi.setConfig({ testTimeout: 60_000 });

it("at least 100 recommendations match test/fixtures/recommend-digests.json", () => {
  const pinned = readPinned();
  expect(pinned.length).toBeGreaterThanOrEqual(100);
  expect(pinnedNow()).toEqual(pinned);
});

it("a digest ignores a number's last digits and nothing else", () => {
  expect(digest({ a: [0.1 + 0.2, -0] })).toBe(digest({ a: [0.3, 0] }));
  expect(digest({ a: 0.3 })).not.toBe(digest({ a: 0.30001 }));
  expect(digest({ a: ["x", "y"] })).not.toBe(digest({ a: ["y", "x"] }));
});
