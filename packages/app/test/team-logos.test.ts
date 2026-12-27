// Team logos (docs/specs/m4-team-logos.md): the 32 files against names.json and the file format
// (A1 to A3), the helper (A5), and which blocks are marked for a logo (B4, C3, C6). Sizes and
// positions need a real browser and are not checked here.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { installFakeDom, type FakeEl } from "./fake-dom";
import { faceoffBand, type FaceoffTeam } from "../src/ui/faceoff";
import { logoAttr, markLogo, teamLogo } from "../src/ui/logos";

installFakeDom();

const DIR = join(import.meta.dirname, "../src/assets/logos");
const files = readdirSync(DIR).sort();
const nicknames = (JSON.parse(readFileSync(join(import.meta.dirname, "../../../data/teams/names.json"), "utf8")) as { teams: { nickname: string }[] }).teams.map((t) => t.nickname);
const read = (f: string): string => readFileSync(join(DIR, f), "utf8");

type Pt = readonly [number, number];

/** The path's closed outlines as polygons. Knows M, L, H, V, C and Z, and throws on any other command. */
function outlines(d: string): Pt[][] {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  const out: Pt[][] = [];
  let cur: Pt[] = [];
  let [x, y, i, cmd] = [0, 0, 0, ""];
  const num = (): number => {
    const v = Number(tokens[i++]);
    if (!Number.isFinite(v)) throw new Error(`bad number in path at token ${i - 1}`);
    return v;
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i] as string)) cmd = tokens[i++] as string;
    const rel = cmd === cmd.toLowerCase();
    const [ox, oy] = rel ? [x, y] : [0, 0];
    switch (cmd.toUpperCase()) {
      case "M":
        [x, y] = [ox + num(), oy + num()];
        cur = [[x, y]];
        out.push(cur);
        cmd = rel ? "l" : "L";
        break;
      case "L":
        [x, y] = [ox + num(), oy + num()];
        cur.push([x, y]);
        break;
      case "H":
        x = ox + num();
        cur.push([x, y]);
        break;
      case "V":
        y = oy + num();
        cur.push([x, y]);
        break;
      case "C": {
        const [x0, y0] = [x, y];
        const [x1, y1, x2, y2, x3, y3] = [ox + num(), oy + num(), ox + num(), oy + num(), ox + num(), oy + num()];
        for (let k = 1; k <= 8; k++) {
          const t = k / 8;
          const u = 1 - t;
          cur.push([u * u * u * x0 + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y0 + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3]);
        }
        [x, y] = [x3, y3];
        break;
      }
      case "Z":
        [x, y] = cur[0] as Pt;
        cur = [[x, y]];
        out.push(cur);
        break;
      default:
        throw new Error(`path command ${cmd} is not handled`);
    }
  }
  return out.filter((p) => p.length > 2);
}

/** 256 by 256 samples of the 1024 box, even-odd: true where the mark is. */
function raster(d: string): boolean[][] {
  const polys = outlines(d);
  return Array.from({ length: 256 }, (_, r) => {
    const y = r * 4 + 2.001;
    const xs: number[] = [];
    for (const p of polys)
      p.forEach(([ax, ay], k) => {
        const [bx, by] = p[(k + 1) % p.length] as Pt;
        if (ay > y !== by > y) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
      });
    return Array.from({ length: 256 }, (_, c) => xs.filter((v) => v < c * 4 + 2).length % 2 === 1);
  });
}

describe("the logo files", () => {
  it("A1: are exactly the nicknames of names.json, in lower case", () => {
    expect(nicknames).toHaveLength(32);
    expect(files).toEqual(nicknames.map((n) => `${n.toLowerCase()}.svg`).sort());
  });

  it("A2: hold one svg with one path and nothing else, 16 KB at most each and 200 KB in all", () => {
    let total = 0;
    for (const f of files) {
      const svg = read(f);
      expect(svg.trimEnd(), f).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 1024 1024"><path fill="currentColor" fill-rule="evenodd" d="[MmLlHhVvCcZz0-9 ,.-]+"\/><\/svg>$/);
      const size = Buffer.byteLength(svg);
      expect(size, f).toBeLessThanOrEqual(16 * 1024);
      total += size;
    }
    expect(total).toBeLessThanOrEqual(200 * 1024);
  });

  it("A2: the art fills the box on its longer side and is centered on the other", () => {
    for (const f of files) {
      const pts = outlines((/ d="([^"]+)"/.exec(read(f)) as RegExpExecArray)[1] as string).flat();
      const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])];
      const span = (v: number[]): readonly [number, number] => [v.reduce((a, b) => Math.min(a, b)), v.reduce((a, b) => Math.max(a, b))];
      const [[l, r], [t, b]] = [span(xs), span(ys)];
      expect(Math.max(r - l, b - t), `${f} longer side`).toBeGreaterThanOrEqual(1016);
      expect(Math.min(l, t, 1024 - r, 1024 - b), `${f} inside the box`).toBeGreaterThanOrEqual(-4);
      expect(Math.abs(l - (1024 - r)), `${f} centered across`).toBeLessThanOrEqual(8);
      expect(Math.abs(t - (1024 - b)), `${f} centered down`).toBeLessThanOrEqual(8);
    }
  });

  it("A3: are the mark, not its background", () => {
    for (const f of files) {
      const px = raster((/ d="([^"]+)"/.exec(read(f)) as RegExpExecArray)[1] as string);
      const filled = px.flat().filter(Boolean).length / (256 * 256);
      expect(filled, `${f} filled`).toBeLessThan(0.8);
      expect(filled, `${f} drawn at all`).toBeGreaterThan(0.1);
      const empty = [
        [0, 0],
        [0, 248],
        [248, 0],
        [248, 248],
      ].filter(([r, c]) => px.slice(r, (r as number) + 8).every((row) => row.slice(c, (c as number) + 8).every((v) => !v)));
      expect(empty.length, `${f} empty corners`).toBeGreaterThanOrEqual(2);
    }
  });
});

describe("the helper", () => {
  it("A5: gives a decoration for each of the 32, with its own file", () => {
    const urls = new Set<string>();
    for (const n of nicknames) {
      const el = teamLogo(n);
      expect(el, n).not.toBeNull();
      expect(el?.getAttribute("aria-hidden")).toBe("true");
      expect(el?.textContent ?? "").toBe("");
      for (const a of ["aria-label", "title", "role"]) expect(el?.getAttribute(a) ?? null).toBeNull();
      expect(el?.style.maskImage).toContain(`${n.toLowerCase()}.svg`);
      urls.add(el?.style.maskImage ?? "");
    }
    expect(urls.size).toBe(32);
  });

  it("A5: gives nothing for a nickname with no logo", () => {
    for (const n of ["Nobodies", "", "constructor", "__proto__", "Thunderbirds"]) {
      expect(teamLogo(n), n).toBeNull();
      expect(logoAttr(n), n).toEqual({});
    }
  });
});

describe("which blocks are marked", () => {
  const team = (nickname: string): FaceoffTeam => ({ place: "Harborview", nickname, code: "HAR", fill: "#F39B2D", ring: "#0A0D0B" });
  const halves = (a: string, b: string): (string | null)[] => {
    const band = faceoffBand({ away: team(a), home: team(b) }, { you: null }) as unknown as FakeEl;
    return band.querySelectorAll(".fo-half").map((e) => e.getAttribute("data-logo"));
  };

  it("B4: a face-off half carries its nickname only when it has a logo", () => {
    expect(halves("Lanterns", "Herons")).toEqual(["Lanterns", "Herons"]);
    expect(halves("Thunderbirds", "Herons")).toEqual([null, "Herons"]);
  });

  it("C3: a removed team's block is not marked", () => {
    const block = document.createElement("div");
    markLogo(block, "Thunderbirds");
    expect(block.getAttribute("data-logo") ?? null).toBeNull();
    markLogo(block, "Lanterns");
    expect(block.getAttribute("data-logo")).toBe("Lanterns");
  });

  it("C6: a team plate draws no logo", () => {
    expect(readFileSync(join(import.meta.dirname, "../src/ui/draftDom.ts"), "utf8")).not.toMatch(/team-logo|teamLogo|markLogo/);
  });
});
