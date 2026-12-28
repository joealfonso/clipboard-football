// By touch, menu rows look like buttons (Joseph, 2026-12-28): with the key hint and the resting
// highlight hidden they were bare text. An off row, the call tiles and the clipboard are left alone.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ on: (m[1] ?? "").split(/,\n/).map((x) => x.trim()), body: (m[2] ?? "").trim() }));

describe("touch menu rows", () => {
  it.each([".panel", ".menu-frame:not(.splash)", ".draft-overlay"])("%s rows take the raised fill, off rows and tiles don't", (scope) => {
    const rule = rules.find((r) => r.on.includes(`.input-touch ${scope} .rows:not(.tiles):not(.tab-strip) > .row:not(.off)`));
    expect(rule?.body).toBe("background: var(--surface-raised);");
  });
});
