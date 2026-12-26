// Week results on a phone (DESIGN.md Pregame, "On a phone"): nothing cuts a team's name. The fake DOM
// measures nothing, so the CSS the measured fit rests on is read as text and the table's steps run on
// given widths; the real sizes were checked in the browser for all 36 names.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { SeasonResult } from "@clipboard-football/shared";
import { App } from "../src/ui/app";
import { weekResultsTable } from "../src/ui/seasonDom";
import { type FakeEl, installFakeDom } from "./fake-dom";

const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
const GAMES = [
  { id: "g1", away: "T00", home: "T01" },
  { id: "g2", away: "T02", home: "T03" },
  { id: "g3", away: "T04", home: "T05" },
];
const NICKS: Record<string, string> = { T00: "Thunderbirds", T01: "Badgerhounds", T02: "Owls", T03: "Lynx", T04: "Foxes", T05: "Loons" };
const CODES: Record<string, string> = { T00: "THU", T01: "BHD", T02: "OWL", T03: "LYN", T04: "FOX", T05: "LNS" };
const result = (away: number, home: number, overtime: boolean): SeasonResult => ({ score: { away, home }, overtime }) as unknown as SeasonResult;

const table = (codes: boolean): FakeEl =>
  weekResultsTable(GAMES, {
    sel: 0,
    userTeam: "T00",
    nick: (id) => NICKS[id] as string,
    ...(codes ? { code: (id: string) => CODES[id] } : {}),
    results: new Map([["g1", result(20, 17, false)], ["g2", result(23, 20, true)]]),
    status: (g) => (g.id === "g1" ? "Final" : g.id === "g2" ? "Final, OT" : "Couldn't finish"),
    onRow: () => undefined,
  }) as unknown as FakeEl;

const g = globalThis as Record<string, unknown>;
const saved = g["getComputedStyle"];
afterEach(() => {
  g["getComputedStyle"] = saved;
});

/** Runs the phone's table fit on a table that needs `wide` px, `tight` without its status column, `codes` with codes too. */
function fit(room: number, need: { readonly wide: number; readonly tight: number; readonly codes: number; readonly lines?: number }, textSize = 100): string[] {
  const t = table(true);
  const width = (): number => (t.classList.contains("lines") ? (t.classList.contains("codes") ? 0 : (need.lines ?? 0)) : t.classList.contains("codes") ? need.codes : t.classList.contains("tight") ? need.tight : need.wide);
  Object.defineProperty(t, "offsetWidth", { get: width, configurable: true });
  Object.defineProperty(t, "scrollWidth", { get: width, configurable: true });
  Object.defineProperty(t, "clientWidth", { get: width, configurable: true });
  Object.defineProperty(t, "parentElement", { value: { clientWidth: room }, configurable: true });
  g["getComputedStyle"] = () => ({ paddingLeft: "0px", paddingRight: "0px" });
  const root = { querySelectorAll: (q: string) => (q === "table" ? [t] : []) };
  const run = (App.prototype as unknown as { fitPhoneTables: (this: unknown, r: unknown) => void }).fitPhoneTables;
  run.call({ phone: () => true, settings: { textSize } }, root);
  return ["tight", "codes", "lines"].filter((c) => t.classList.contains(c));
}

describe("week results on a phone", () => {
  it("the face-off's words are never squeezed, so the score can't cut the nickname", () => {
    expect(css).toMatch(/html\.layout-stacked \.fo-words \{\s*flex: none;\s*\}/);
  });

  it("the list drops its status column first, and shows codes only when that isn't enough", () => {
    installFakeDom();
    expect(fit(326, { wide: 320, tight: 280, codes: 200 })).toEqual([]);
    expect(fit(326, { wide: 390, tight: 324, codes: 200 })).toEqual(["tight"]);
    expect(fit(256, { wide: 390, tight: 324, codes: 200 })).toEqual(["tight", "codes"]);
  });

  it("still too wide with codes, or at 200% text, each game takes two lines, with codes only where a nickname can't fit even then", () => {
    installFakeDom();
    expect(fit(256, { wide: 590, tight: 520, codes: 300, lines: 250 })).toEqual(["tight", "lines"]);
    expect(fit(256, { wide: 590, tight: 520, codes: 300, lines: 270 })).toEqual(["tight", "codes", "lines"]);
    expect(fit(900, { wide: 700, tight: 600, codes: 400, lines: 500 }, 200)).toEqual(["tight", "lines"]);
  });

  it("without the column, overtime and a failed game still say so; a plain final doesn't", () => {
    installFakeDom();
    const rows = table(true).querySelectorAll("tbody tr");
    expect(rows.map((r) => r.querySelector(".tight-status")?.textContent ?? null)).toEqual([null, "Overtime", "Couldn't finish"]);
    expect(css).toMatch(/\n\.tight-status \{\s*display: none;\s*\}/);
    expect(css).toMatch(/\.week-table\.tight \.tight-status \{\s*display: block;/);
  });

  it("codes ride along only when given: desktop cells carry none", () => {
    installFakeDom();
    expect(table(true).querySelectorAll(".code").map((c) => c.textContent)).toEqual(["THU", "BHD", "OWL", "LYN", "FOX", "LNS"]);
    expect(table(false).querySelectorAll(".code")).toHaveLength(0);
  });
});
