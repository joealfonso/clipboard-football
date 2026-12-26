// The drive line under the phone's drive tracker ("Drive: 3 plays, 22 yds"): the row is as tall as
// what it holds, and when both don't fit over a 19-yard board the drive line goes before the track.
// The fake DOM measures nothing, so the boxes are set here; real ones are checked in the browser.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PHONE, stackedGeometry } from "../src/ui/phone";
import { appHarness, FakeEl, installFakeDom } from "./fake-dom";
import { simGame } from "./sim-games";

const css = readFileSync(join(import.meta.dirname, "../src/styles.css"), "utf8");
const rule = (sel: string): string => {
  const at = css.indexOf(`\n${sel} {`);
  return css.slice(at, css.indexOf("}", at));
};
const LINE = 21;
const LAST = 58;

/** Fits a tracker row (28 px, plus the drive line's 21 when it shows) with `room` px from the strip to the sheet. */
function fit(o: { room: number; line: boolean; from?: FakeEl }): { row: FakeEl; fit: { step: number; tracker: boolean; board: { top: number; bottom: number } | null }; geo: ReturnType<typeof stackedGeometry> } {
  installFakeDom(390, 844);
  const g = simGame(1, "away");
  const hh = appHarness({ matchup: g.matchup, human: g.human });
  const geo = stackedGeometry(390, 844, { top: 0, right: 0, bottom: 0, left: 0 });
  const row = o.from ?? new FakeEl("div");
  if (o.from === undefined) {
    row.className = "phone-tracker";
    if (o.line) {
      const p = new FakeEl("p");
      p.className = "drive-line";
      row.append(p);
    }
  }
  row.getBoundingClientRect = () => {
    const height = row.hidden ? 0 : 28 + (row.querySelector(".drive-line") !== null && !row.has("no-line") ? LINE : 0);
    return { left: 0, top: 0, width: 390, height, right: 390, bottom: height };
  };
  hh.call("fitStacked", hh.game, geo, hh.panel, null, row, 1, () => geo.stripBottom + o.room, (form: string) => (form === "hidden" ? 0 : LAST));
  return { row, fit: hh.app["phoneFit"] as never, geo };
}

describe("the drive line under the phone's drive tracker", () => {
  const minH = PHONE.boardMinYards * stackedGeometry(390, 844, { top: 0, right: 0, bottom: 0, left: 0 }).s;
  const both = minH + LAST + 28 + LINE;

  it("no fixed height cuts it off: 28 px is the row's least height, and the line hides only when the fit says so", () => {
    expect(rule(".phone-tracker")).toMatch(/\n\s*min-height: 28px;/);
    expect(rule(".phone-tracker")).not.toMatch(/\n\s*(max-)?height:/);
    expect(css).toMatch(/\.phone-tracker\.no-line \.drive-line \{\s*display: none;/);
  });

  it("with room for both, the row keeps the line and the board starts under it", () => {
    const f = fit({ room: Math.ceil(both), line: true });
    expect(f.fit).toMatchObject({ step: 0, tracker: true });
    expect(f.row.has("no-line")).toBe(false);
    expect(f.fit.board?.top).toBe(f.geo.stripBottom + 28 + LINE + LAST);
  });

  it("without it, the drive line goes and the track stays, over a board of at least 19 yards", () => {
    for (const room of [Math.floor(both - 1), Math.ceil(both - LINE)]) {
      const f = fit({ room, line: true });
      expect(f.fit, `room ${room}`).toMatchObject({ step: 0, tracker: true });
      expect(f.row.hidden).toBe(false);
      expect(f.row.has("no-line")).toBe(true);
      expect((f.fit.board?.bottom ?? 0) - (f.fit.board?.top ?? 0)).toBeGreaterThanOrEqual(minH);
    }
  });

  it("with no room for the track either, the row hides (step 1), as it does with no drive line", () => {
    const room = Math.floor(both - LINE - 1);
    for (const line of [true, false]) {
      const f = fit({ room, line });
      expect(f.fit).toMatchObject({ step: 1, tracker: false });
      expect(f.row.hidden).toBe(true);
    }
  });

  it("a taller window later brings the hidden row and its line back", () => {
    const small = fit({ room: Math.floor(both - LINE - 1), line: true });
    const big = fit({ room: Math.ceil(both), line: true, from: small.row });
    expect(big.fit).toMatchObject({ step: 0, tracker: true });
    expect(big.row.hidden).toBe(false);
    expect(big.row.has("no-line")).toBe(false);
  });
});
