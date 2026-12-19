// Runs the motion audit (motion-audit.ts) through vitest, which compiles the app's TypeScript.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { include: ["scripts/game/motion-audit.run.ts"], testTimeout: 0, reporters: ["default"], silent: false },
});
