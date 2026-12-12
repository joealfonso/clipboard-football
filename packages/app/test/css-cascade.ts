// A small CSS cascade for tests: which declaration wins for an element in a given window, and the
// length it comes to in px. The repo has no jsdom and no browser, so a "computed font size" can only
// be answered from styles.css itself: its rules (media queries included), their specificity and
// source order, custom properties and their inheritance, var(), calc(), min(), max() and clamp().
//
// It answers what the CSS says, not what a browser lays out. It does not know text widths, wrapping,
// flex or grid sizes, so no overflow or fit claim can come from it (those need a real browser).
// Unsupported selector syntax (attribute selectors, :hover, :first-child, pseudo-elements, sibling
// combinators) never matches; `unsupported` lists the selectors skipped, so a test can say so.

import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface Env {
  readonly width: number;
  readonly height: number;
  readonly hover?: boolean;
  readonly reducedMotion?: boolean;
}

export interface El {
  readonly tag: string;
  readonly classes: readonly string[];
  readonly parent: El | null;
  /** Inline custom properties and declarations (what the App sets with style.setProperty). */
  readonly inline?: Readonly<Record<string, string>>;
  /** Attributes an `[attr="value"]` selector reads. */
  readonly attrs?: Readonly<Record<string, string>>;
}

/** An element chain written as nested calls, root first: `chain(["html", "layout-stacked"], ["div", "menu-frame", "splash"])`. */
export function chain(...parts: readonly (readonly [string, ...string[]])[]): El {
  let parent: El | null = null;
  for (const [tag, ...classes] of parts) parent = { tag, classes, parent };
  return parent as El;
}

/** An element with the same tag and classes as `of`, under `parent` (for building a path from fake-DOM nodes). */
export function el(tag: string, classes: readonly string[], parent: El | null, inline?: Record<string, string>, attrs?: Record<string, string>): El {
  return { tag, classes, parent, ...(inline === undefined ? {} : { inline }), ...(attrs === undefined ? {} : { attrs }) };
}

interface Rule {
  readonly selector: string;
  readonly spec: readonly [number, number, number];
  readonly order: number;
  readonly media: readonly string[];
  readonly decls: readonly { readonly prop: string; readonly value: string; readonly important: boolean }[];
}

const CSS_PATH = process.env["PHONE_MENUS_CSS"] ?? join(import.meta.dirname, "../src/styles.css");

export const unsupported = new Set<string>();

function parse(text: string): Rule[] {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, "");
  const rules: Rule[] = [];
  let order = 0;
  const block = (from: number): number => {
    let depth = 0;
    for (let i = from; i < src.length; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}" && --depth === 0) return i;
    }
    return src.length;
  };
  const walk = (start: number, end: number, media: readonly string[]): void => {
    let i = start;
    while (i < end) {
      const open = src.indexOf("{", i);
      const semi = src.indexOf(";", i);
      if (open < 0 || open >= end) return;
      if (semi >= 0 && semi < open && src.slice(i, semi).trim().startsWith("@")) {
        i = semi + 1;
        continue;
      }
      const prelude = src.slice(i, open).trim();
      const close = block(open);
      if (prelude.startsWith("@media")) walk(open + 1, close, [...media, prelude.slice(6).trim()]);
      else if (prelude.startsWith("@supports")) walk(open + 1, close, media);
      else if (!prelude.startsWith("@")) {
        const decls = src
          .slice(open + 1, close)
          .split(";")
          .map((d) => d.trim())
          .filter((d) => d !== "")
          .map((d) => {
            const k = d.indexOf(":");
            const raw = d.slice(k + 1).trim();
            const important = /\s*!important$/.test(raw);
            return { prop: d.slice(0, k).trim(), value: raw.replace(/\s*!important$/, ""), important };
          });
        for (const sel of splitTop(prelude, ",")) rules.push({ selector: sel.trim(), spec: specificity(sel), order: order++, media, decls });
      }
      i = close + 1;
    }
  };
  walk(0, src.length, []);
  return rules;
}

/** Splits on `ch` outside parentheses and brackets. */
function splitTop(s: string, ch: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const c of s) {
    if (c === "(" || c === "[") depth++;
    if (c === ")" || c === "]") depth--;
    if (c === ch && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += c;
  }
  out.push(cur);
  return out;
}

function specificity(sel: string): [number, number, number] {
  const s = sel.replace(/\[[^\]]*\]/g, ".a").replace(/::?not\(([^)]*)\)/g, " $1 ");
  const a = (s.match(/#[\w-]+/g) ?? []).length;
  const b = (s.match(/\.[\w-]+|:[\w-]+/g) ?? []).length - (s.match(/::[\w-]+/g) ?? []).length;
  const c = (s.replace(/\.[\w-]+|#[\w-]+|:+[\w-]+(\([^)]*\))?/g, " ").match(/(^|[\s>+~])[a-z][\w-]*/g) ?? []).length;
  return [a, Math.max(0, b), c + (s.match(/::[\w-]+/g) ?? []).length];
}

const ALL = parse(readFileSync(CSS_PATH, "utf8"));

function mediaOk(q: string, env: Env): boolean {
  return splitTop(q, ",").some((one) =>
    one
      .split(/\s+and\s+/)
      .map((t) => t.trim())
      .every((t) => {
        const m = /^\(\s*([\w-]+)\s*(?::\s*([^)]+?))?\s*\)$/.exec(t);
        if (m === null) return false;
        const [, f, v = ""] = m;
        const n = parseFloat(v);
        switch (f) {
          case "max-width":
            return env.width <= n;
          case "min-width":
            return env.width >= n;
          case "max-height":
            return env.height <= n;
          case "min-height":
            return env.height >= n;
          case "hover":
            return v === "hover" ? env.hover === true : env.hover !== true;
          case "prefers-reduced-motion":
            return v === "reduce" ? env.reducedMotion === true : env.reducedMotion !== true;
          case "forced-colors":
            return false;
          default:
            return false;
        }
      }),
  );
}

function matchCompound(e: El, comp: string): boolean {
  let rest = comp;
  const tag = /^[a-z][\w-]*/.exec(rest);
  if (tag !== null) {
    if (e.tag !== tag[0]) return false;
    rest = rest.slice(tag[0].length);
  }
  if (rest.startsWith("*")) rest = rest.slice(1);
  while (rest !== "") {
    let m: RegExpExecArray | null;
    if ((m = /^\.([\w-]+)/.exec(rest)) !== null) {
      if (!e.classes.includes(m[1] as string)) return false;
    } else if ((m = /^:root/.exec(rest)) !== null) {
      if (e.tag !== "html") return false;
    } else if ((m = /^\[([\w-]+)="([^"]*)"\]/.exec(rest)) !== null) {
      if (e.attrs?.[m[1] as string] !== m[2]) return false;
    } else if ((m = /^:not\(([^)]*)\)/.exec(rest)) !== null) {
      if (matchCompound(e, m[1] as string)) return false;
    } else return false;
    rest = rest.slice(m[0].length);
  }
  return true;
}

/** Whether a complex selector (descendant and child combinators, class and tag compounds) matches `e`. */
function matches(e: El, selector: string): boolean {
  if (/\[[\w-]+[~|^$*]|\[[\w-]+\]|[+~]|::|:(hover|active|focus|first|last|nth|disabled|checked|empty|focus-visible|focus-within|is|where|has)/.test(selector)) {
    unsupported.add(selector);
    return false;
  }
  const parts = selector.replace(/\s*>\s*/g, " > ").trim().split(/\s+/);
  const test = (node: El | null, i: number): boolean => {
    if (i < 0) return true;
    if (node === null) return false;
    const comp = parts[i] as string;
    if (comp === ">") return false;
    if (!matchCompound(node, comp)) return false;
    const before = parts[i - 1];
    if (before === ">") return test(node.parent, i - 2);
    for (let p = node.parent; ; p = p.parent) {
      if (i - 1 < 0) return true;
      if (test(p, i - 1)) return true;
      if (p === null) return false;
    }
  };
  return test(e, parts.length - 1);
}

function declared(e: El, prop: string, env: Env): string | null {
  const own = e.inline?.[prop];
  const hits = ALL.filter((r) => r.media.every((q) => mediaOk(q, env)) && matches(e, r.selector)).flatMap((r) => r.decls.filter((d) => d.prop === prop).map((d) => ({ d, r })));
  hits.sort((x, y) => Number(x.d.important) - Number(y.d.important) || x.r.spec[0] - y.r.spec[0] || x.r.spec[1] - y.r.spec[1] || x.r.spec[2] - y.r.spec[2] || x.r.order - y.r.order);
  const last = hits[hits.length - 1];
  if (own !== undefined && (last === undefined || !last.d.important)) return own;
  return last === undefined ? null : last.d.value;
}

/** A custom property's value on `e`, inherited down the chain; `var()` inside it left as is. */
function customRaw(e: El | null, name: string, env: Env): string | null {
  for (let n = e; n !== null; n = n.parent) {
    const v = declared(n, name, env);
    if (v !== null) return v;
  }
  return null;
}

/** `value` with every `var(--x, fallback)` replaced by its value on `e`. */
export function substitute(e: El, value: string, env: Env, depth = 0): string {
  if (depth > 12) throw new Error(`var() loop in ${value}`);
  let out = value;
  for (;;) {
    const at = out.indexOf("var(");
    if (at < 0) return out;
    let d = 0;
    let end = at;
    for (let i = at + 3; i < out.length; i++) {
      if (out[i] === "(") d++;
      else if (out[i] === ")" && --d === 0) {
        end = i;
        break;
      }
    }
    const [name, ...fb] = splitTop(out.slice(at + 4, end), ",");
    const v = customRaw(e, (name as string).trim(), env);
    const got = v ?? (fb.length > 0 ? fb.join(",").trim() : null);
    if (got === null) throw new Error(`${(name as string).trim()} is not set on the chain`);
    out = `${out.slice(0, at)}(${substitute(e, got, env, depth + 1)})${out.slice(end + 1)}`;
  }
}

interface Q {
  readonly n: number;
  readonly px: boolean;
}

/** Evaluates a calc()/min()/max()/clamp() expression to px (or a bare number). */
export function evalLength(expr: string, emPx = 16): number {
  const s = expr.trim();
  let i = 0;
  const ws = (): void => {
    while (s[i] === " ") i++;
  };
  const num = (): Q => {
    const m = /^(-?\d*\.?\d+)(px|em|rem)?/.exec(s.slice(i));
    if (m === null) throw new Error(`cannot read a length at "${s.slice(i)}" in "${expr}"`);
    i += m[0].length;
    const n = Number(m[1]);
    return m[2] === undefined ? { n, px: false } : { n: m[2] === "px" ? n : n * emPx, px: true };
  };
  const fn = (name: string): Q => {
    const args: Q[] = [];
    for (;;) {
      args.push(sum());
      ws();
      if (s[i] === ",") {
        i++;
        continue;
      }
      break;
    }
    if (s[i] !== ")") throw new Error(`expected ) in "${expr}"`);
    i++;
    const px = args.some((a) => a.px);
    const ns = args.map((a) => a.n);
    if (name === "min") return { n: Math.min(...ns), px };
    if (name === "max") return { n: Math.max(...ns), px };
    if (name === "clamp") return { n: Math.max(ns[0] as number, Math.min(ns[1] as number, ns[2] as number)), px };
    return args[0] as Q;
  };
  const atom = (): Q => {
    ws();
    const f = /^(calc|min|max|clamp)?\(/.exec(s.slice(i));
    if (f !== null) {
      i += f[0].length;
      return fn(f[1] ?? "calc");
    }
    return num();
  };
  const prod = (): Q => {
    let a = atom();
    for (;;) {
      ws();
      const op = s[i];
      if (op !== "*" && op !== "/") return a;
      i++;
      const b = atom();
      a = op === "*" ? { n: a.n * b.n, px: a.px || b.px } : { n: a.n / b.n, px: a.px && !b.px };
    }
  };
  const sum = (): Q => {
    let a = prod();
    for (;;) {
      ws();
      const op = s[i];
      if ((op !== "+" && op !== "-") || s[i + 1] !== " ") return a;
      i++;
      const b = prod();
      a = { n: op === "+" ? a.n + b.n : a.n - b.n, px: a.px || b.px };
    }
  };
  const r = sum();
  ws();
  if (i !== s.length) throw new Error(`trailing "${s.slice(i)}" in "${expr}"`);
  return r.n;
}

/** The winning declaration of `prop` on `e` (inherited down the chain only for custom properties), or null. */
export function declaredValue(e: El, prop: string, env: Env): string | null {
  return declared(e, prop, env);
}

/** The computed `font-size` of `e` in px: the winning declaration (inherited from the nearest ancestor that sets one), var()s and calc() evaluated. */
export function fontSizePx(e: El, env: Env): number {
  for (let n: El | null = e; n !== null; n = n.parent) {
    const v = declared(n, "font-size", env);
    if (v === null || v === "inherit") continue;
    return evalLength(substitute(n, v, env), n.parent === null ? 16 : fontSizePx(n.parent, env));
  }
  return 16;
}

/** The computed length of a non-inherited property such as `height` or `width` on `e`, in px, or null when not declared or not a length. */
export function lengthPx(e: El, prop: string, env: Env): number | null {
  const v = declared(e, prop, env);
  if (v === null) return null;
  try {
    return evalLength(substitute(e, v, env), fontSizePx(e, env));
  } catch {
    return null;
  }
}

/** The text-scale a phone's text size setting sets on <html> (settings.textSize / 100). */
export const textScale = (percent: number): Record<string, string> => ({ "--text-scale": String(percent / 100) });

/** The class-bearing root: html with the phone mode classes and the text scale inline. */
export function htmlFor(mode: "stacked" | "short", percent: number, extra: readonly string[] = []): El {
  return { tag: "html", classes: ["layout-stacked", ...(mode === "short" ? ["layout-short"] : []), ...extra], parent: null, inline: { ...textScale(percent), "--safe-top": "0px", "--safe-right": "0px", "--safe-bottom": "0px", "--safe-left": "0px" } };
}
