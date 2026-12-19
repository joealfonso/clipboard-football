// vitest entry for the motion audit: the audit runs on import and prints its report.
import { test } from "vitest";

test("motion audit", async () => {
  await import("./motion-audit");
});
