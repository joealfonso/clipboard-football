// The published game credits its data sources (DATA_LICENSE.md): the page, and the way to it.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const app = join(import.meta.dirname, "..");
const page = readFileSync(join(app, "public/credits.html"), "utf8");
const text = page.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

describe("credits page", () => {
  it.each(["nflverse", "NFL NextGenStats via nflverse", "FTN Data via nflverse", "Combine data courtesy of PFR via nflverse", "CC BY 4.0", "CC BY-SA 4.0", "adapted", "not affiliated"])("says %s", (credit) => {
    expect(text).toContain(credit);
  });

  it("links both licenses, and every local link is a shipped file at any base path", () => {
    expect(page).toContain('href="https://creativecommons.org/licenses/by/4.0/"');
    expect(page).toContain('href="https://creativecommons.org/licenses/by-sa/4.0/"');
    const local = [...page.matchAll(/href="([^"]+)"/g)].map((m) => m[1] as string).filter((u) => !u.startsWith("https://"));
    expect(local.length).toBeGreaterThan(0);
    for (const u of local) {
      expect(u).not.toMatch(/^\//);
      expect(existsSync(join(app, "public", u)), u).toBe(true);
    }
  });

  it("the game links to it by a relative path, in a new tab", () => {
    expect(readFileSync(join(app, "src/ui/app.ts"), "utf8")).toContain('href: "credits.html", target: "_blank", rel: "noopener"');
  });
});
