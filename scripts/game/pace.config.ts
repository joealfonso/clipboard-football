// Runs the pace report (pace.ts) through vitest, which compiles the app's TypeScript.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["scripts/game/pace.run.ts"], testTimeout: 0, reporters: ["default"], silent: false },
});
