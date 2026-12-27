// Live play spike, milestone 2 (docs/specs/spike-live-play-sim.md, Display): criteria 2.3 (the
// production build contains none of the live sim or the dev page) and 2.4 (the viewer decides
// nothing: the adapter and the page import the sim only as types and hold no Rng). The build check
// also builds once with the dev page as an input, to show its markers are found when present.

import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import ts from "typescript";
import { build } from "vite";
import { afterAll, describe, expect, it } from "vitest";
import { LIVE_RECORD_KIND } from "../../sim/src/live/types";

const appRoot = join(import.meta.dirname, "..");
const repo = join(appRoot, "../..");
const devDir = join(appRoot, "dev");
const simDir = join(repo, "packages/sim");
const outs: string[] = [];

/** A path relative to `from`, with forward slashes on every OS. */
const rel = (from: string, to: string): string => relative(from, to).split(sep).join("/");

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

/** Builds the app with its own config (optionally with the dev page as a second input) and returns every output file's text. */
async function buildApp(withDev: boolean): Promise<Map<string, string>> {
  const out = mkdtempSync(join(tmpdir(), "live-build-"));
  outs.push(out);
  await build({
    root: appRoot,
    configFile: join(appRoot, "vite.config.ts"),
    logLevel: "silent",
    build: { outDir: out, emptyOutDir: true, ...(withDev ? { rollupOptions: { input: { index: join(appRoot, "index.html"), live: join(devDir, "live-play.html") } } } : {}) },
  });
  return new Map(files(out).map((f) => [rel(out, f), readFileSync(f, "latin1")]));
}

/** What gives the live sim or the dev page away in a build. */
const MARKERS = [LIVE_RECORD_KIND, "Live play spike (dev)", "Same call, new seed", "inside-run", "live-worker"];
const found = (out: Map<string, string>): string[] => MARKERS.filter((m) => [...out].some(([name, text]) => name.includes(m) || text.includes(m)));

afterAll(() => {
  for (const o of outs) rmSync(o, { recursive: true, force: true });
});

describe("2.3 the production build carries none of the spike", () => {
  it("the default build (index.html, and the credits page) has no live sim code, data or dev page", async () => {
    const out = await buildApp(false);
    expect([...out.keys()].some((n) => n.endsWith(".js"))).toBe(true);
    // The game and its credits page (public/credits.html, 2026-12-27), and no other page.
    expect([...out.keys()].filter((n) => n.endsWith(".html")).sort()).toEqual(["credits.html", "index.html"]);
    expect(found(out)).toEqual([]);
  }, 120000);

  it("a build with the dev page as an input does carry it: the markers are real", async () => {
    const out = await buildApp(true);
    expect(found(out)).toEqual(MARKERS);
  }, 120000);

  it("the production config names no input, so Vite builds index.html alone; nothing in src or index.html links the dev page", () => {
    expect(readFileSync(join(appRoot, "vite.config.ts"), "utf8")).not.toMatch(/rollupOptions|rolldownOptions|\binput\b|dev\//);
    expect(readFileSync(join(appRoot, "index.html"), "utf8")).not.toMatch(/dev\/|live-play/);
    for (const f of files(join(appRoot, "src"))) expect(readFileSync(f, "utf8"), f).not.toMatch(/live-play|\.\.\/dev\/|sim\/src\/live/);
  });
});

/** Value imports (not `import type`, not type-only specifiers) of a source, resolved to files when relative. */
function valueImports(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.ES2022, true);
  const out: string[] = [];
  for (const s of sf.statements) {
    if (!(ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) || s.moduleSpecifier === undefined || !ts.isStringLiteral(s.moduleSpecifier)) continue;
    if (ts.isImportDeclaration(s)) {
      const c = s.importClause;
      if (c?.isTypeOnly) continue;
      const named = c?.namedBindings;
      if (c !== undefined && c.name === undefined && named !== undefined && ts.isNamedImports(named) && named.elements.length > 0 && named.elements.every((e) => e.isTypeOnly)) continue;
    } else if (s.isTypeOnly) continue;
    const spec = s.moduleSpecifier.text;
    out.push(spec.startsWith(".") ? resolve(dirname(file), spec.replace(/\?.*$/, "")) : spec);
  }
  return out;
}

/** Every file a source reaches through value imports (relative ones followed), itself included. */
function reach(entry: string): string[] {
  const seen = new Set<string>();
  const stack = [entry];
  while (stack.length > 0) {
    const f = stack.pop() as string;
    if (seen.has(f)) continue;
    seen.add(f);
    if (!f.endsWith(".ts")) continue;
    for (const t of valueImports(f, readFileSync(f, "utf8"))) {
      if (!isAbsolute(t)) {
        seen.add(t);
        continue;
      }
      stack.push(t.endsWith(".ts") || t.endsWith(".css") || t.endsWith(".json") ? t : `${t}.ts`);
    }
  }
  return [...seen];
}

/** Code without comments, so a comment saying "no Rng" never counts. */
function codeOnly(text: string): string {
  const scanner = ts.createScanner(ts.ScriptTarget.ES2022, true, ts.LanguageVariant.Standard, text);
  let out = "";
  for (let k = scanner.scan(); k !== ts.SyntaxKind.EndOfFileToken; k = scanner.scan()) out += `${scanner.getTokenText()} `;
  return out;
}

/** What the viewer may not do: reach the sim's code, hold an Rng, roll a random number. */
function decides(entry: string): string[] {
  const bad: string[] = [];
  for (const f of reach(entry)) {
    if (f.startsWith(simDir) || f.startsWith("@clipboard-football/sim")) bad.push(`reaches ${rel(repo, f)}`);
    if (f.endsWith("live-host.ts") || f.endsWith("live-worker.ts")) bad.push(`reaches ${rel(repo, f)}`);
  }
  for (const f of [entry]) {
    const text = codeOnly(readFileSync(f, "utf8"));
    if (/\bRng\b/.test(text)) bad.push(`${rel(repo, f)} names Rng`);
    if (/Math\s*\.\s*random/.test(text)) bad.push(`${rel(repo, f)} calls Math.random`);
  }
  return bad;
}

describe("2.4 the viewer decides nothing", () => {
  const pageFiles = ["live-adapter.ts", "live-play.ts", "live-viewer.ts", "live-protocol.ts"].map((n) => join(devDir, n));

  it.each(pageFiles.map((f) => [rel(repo, f), f]))("%s reaches no sim code (types only), no worker host, no Rng and no Math.random", (_, f) => {
    expect(decides(f)).toEqual([]);
  });

  it("the page runs the sim only in its worker: the worker host is the one dev file that value-imports the sim", () => {
    const importers = files(devDir)
      .filter((f) => f.endsWith(".ts"))
      .filter((f) => valueImports(f, readFileSync(f, "utf8")).some((t) => t.startsWith(simDir)));
    expect(importers.map((f) => rel(devDir, f))).toEqual(["live-host.ts"]);
    expect(readFileSync(join(devDir, "live-play.ts"), "utf8")).toMatch(/new Worker\(new URL\("\.\/live-worker\.ts", import\.meta\.url\)/);
  });

  it("the check catches a value import of the sim, an Rng and Math.random", () => {
    const fake = join(devDir, "fake.ts");
    expect(valueImports(fake, 'import { runLiveInsideRun } from "../../sim/src/live/index";').some((t) => t.startsWith(simDir))).toBe(true);
    expect(valueImports(fake, 'import type { LiveRecord } from "../../sim/src/live/types";')).toEqual([]);
    expect(valueImports(fake, 'import { type LiveRecord } from "../../sim/src/live/types";')).toEqual([]);
    expect(valueImports(fake, 'import { LIVE_RECORD_KIND, type LiveRecord } from "../../sim/src/live/types";').some((t) => t.startsWith(simDir))).toBe(true);
    expect(/\bRng\b/.test(codeOnly("const r = Rng.fromSeed(1);"))).toBe(true);
    expect(/\bRng\b/.test(codeOnly("// no Rng here\nconst r = 1;"))).toBe(false);
  });
});
