// Live play spike, milestone 1: criterion 1.3 (no banned Math function or Math.random in
// packages/sim/src/live; it imports no DOM, app or zod code) and part of 1.9 (nothing outside the
// live folder imports it, so resolvePlay and the game cannot reach it). Each checker is also run on a
// bad sample to show it fails.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const simSrc = resolve(dirname(fileURLToPath(import.meta.url)), "../../src");
const liveDir = join(simSrc, "live");
const repoRoot = resolve(simSrc, "../../..");
const sharedSrc = join(repoRoot, "packages/shared/src");
/** `to` relative to `from`, with forward slashes on every platform. */
const rel = (from: string, to: string): string => relative(from, to).split(sep).join("/");
/** The type-only shared files the sim may import (packages/sim/test/imports.test.ts). */
const SHARED_TYPES = new Set(["types.ts", "situation.ts", "catalog.ts", "caller.ts", "rules.ts", "play.ts", "engine.ts", "game.ts", "franchise.ts", "playbook.ts"]);
/** The only Math members the sim step may use (spec, Locked decision 4). */
const ALLOWED_MATH = new Set(["abs", "min", "max", "floor", "imul"]);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : [];
  });
}

/** Code with comments and string contents blanked, so a word in a comment never counts. */
function codeOnly(text: string): string {
  const sf = ts.createSourceFile("x.ts", text, ts.ScriptTarget.ES2022, true);
  let out = "";
  const scanner = ts.createScanner(ts.ScriptTarget.ES2022, true, ts.LanguageVariant.Standard, sf.text);
  for (let k = scanner.scan(); k !== ts.SyntaxKind.EndOfFileToken; k = scanner.scan()) {
    const t = scanner.getTokenText();
    out += k === ts.SyntaxKind.StringLiteral || k === ts.SyntaxKind.NoSubstitutionTemplateLiteral ? '""' : t;
    out += " ";
  }
  return out;
}

/** Every banned use in a source text: a Math member not on the list, Math used as a value, `**`, a clock, a DOM global. */
export function bannedUses(text: string): string[] {
  const code = codeOnly(text);
  const bad: string[] = [];
  for (const m of code.matchAll(/\bMath\b\s*(\.\s*(\w+)|\[)?/g)) {
    const member = m[2];
    if (member === undefined || !ALLOWED_MATH.has(member)) bad.push(m[0].replace(/\s+/g, ""));
  }
  if (/\*\s*\*/.test(code)) bad.push("**");
  for (const w of ["Date", "performance", "window", "document", "navigator", "requestAnimationFrame", "setTimeout", "setInterval", "crypto", "globalThis"]) if (new RegExp(`\\b${w}\\b`).test(code)) bad.push(w);
  return bad;
}

/** Every import of a source file that leaves sim/src and the type-only shared files, or names a package. */
export function badImports(file: string, text: string): string[] {
  const bad: string[] = [];
  for (const { fileName: spec } of ts.preProcessFile(text, true, true).importedFiles) {
    if (!spec.startsWith(".")) {
      bad.push(spec);
      continue;
    }
    const target = resolve(dirname(file), spec).replace(/(\.ts)?$/, ".ts");
    const inSim = target.startsWith(simSrc + sep);
    const inShared = dirname(target) === sharedSrc && SHARED_TYPES.has(target.slice(sharedSrc.length + 1));
    if (!inSim && !inShared) bad.push(rel(repoRoot, target));
  }
  return bad;
}

describe("1.3 the live folder is pure", () => {
  const files = walk(liveDir);

  it("has the sim's files", () => {
    expect(files.map((f) => rel(liveDir, f)).sort()).toEqual(expect.arrayContaining(["step.ts", "math.ts", "run.ts", "types.ts", "world.ts", "ai.ts", "why.ts"]));
  });

  it.each(files.map((f) => [rel(repoRoot, f), f]))("%s uses only + - * /, comparisons, abs, min, max, floor, imul: no other Math, no Math.random, no clock, no DOM", (_, f) => {
    expect(bannedUses(readFileSync(f, "utf8"))).toEqual([]);
  });

  it.each(files.map((f) => [rel(repoRoot, f), f]))("%s imports only sim sources and type-only shared files (no zod, app or DOM)", (_, f) => {
    const text = readFileSync(f, "utf8");
    expect(badImports(f, text)).toEqual([]);
    expect(text).not.toMatch(/\bzod\b/);
  });

  it("the checkers catch each banned form", () => {
    for (const code of ["Math.sqrt(2)", "Math.sin(a)", "Math.cos(a)", "Math.exp(a)", "Math.log(a)", "Math.pow(a, 2)", "Math.atan2(a, b)", "Math.hypot(a, b)", "Math.tanh(a)", "Math.random()", "Math.round(a)", 'Math["sqrt"](2)', "const { sqrt } = Math;", "a ** 2", "Date.now()", "performance.now()", "document.body"]) {
      expect(bannedUses(`export const f = (a: number, b: number) => ${code};`), code).not.toEqual([]);
    }
    expect(bannedUses("// Math.sqrt in a comment\nexport const s = \"Math.sin\"; export const m = Math.max(1, Math.floor(2.5));")).toEqual([]);
    const fake = join(liveDir, "fake.ts");
    expect(badImports(fake, 'import { z } from "zod";')).toEqual(["zod"]);
    expect(badImports(fake, 'import { h } from "../../../app/src/ui/dom";')).toEqual(["packages/app/src/ui/dom.ts"]);
    expect(badImports(fake, 'import { parseLiveData } from "../../../shared/src/live-schema";')).toEqual(["packages/shared/src/live-schema.ts"]);
    expect(badImports(fake, 'import type { Player } from "../../../shared/src/engine";\nimport { step } from "./step";')).toEqual([]);
  });
});

describe("1.9 the spike sits beside the engine", () => {
  it("no sim source outside packages/sim/src/live imports it, and the sim's index does not export it", () => {
    const outside = walk(simSrc).filter((f) => !f.startsWith(liveDir + sep));
    const reach = outside.filter((f) => ts.preProcessFile(readFileSync(f, "utf8"), true, true).importedFiles.some(({ fileName }) => fileName.startsWith(".") && resolve(dirname(f), fileName).startsWith(liveDir)));
    expect(reach.map((f) => rel(repoRoot, f))).toEqual([]);
  });

  it("no app source and no shared index imports the live sim or its schema", () => {
    const app = walk(join(repoRoot, "packages/app/src"));
    const mentions = [...app, join(sharedSrc, "index.ts")].filter((f) => /sim\/src\/live|live-schema|\/dev\//.test(readFileSync(f, "utf8")));
    expect(mentions.map((f) => rel(repoRoot, f))).toEqual([]);
  });
});
