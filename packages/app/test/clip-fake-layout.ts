// A measured layout for the main menu's clipboard in the fake DOM (docs/specs/m2-clipboard-menu.md
// revisions 2 and 2.1, The ladder: "DOM tests with measured rects"). The App measures the board, the
// art column and the key's line after each build; the fake DOM has no layout, so clipRects gives those
// boxes the sizes a browser would, from the board's size the App set (boardBox, from the frame's form)
// and a model of the sheet's content: the brand's height, the rows column's height, and what each fit
// step takes off. Revision 2.1 (R21-0): the key's line is held whenever the play shows and the rows'
// note rooms are held, so the model's heights never depend on the save or the input mode; the steps
// are the rows at 44 px (1), the tagline hidden (2), and the footer keys' line removed (3, desktop,
// .fit-footer) or the fitted one-line wordmark (3, an upright phone, .fit-wordmark).

import { boardBox, CLIPBOARD, sheetColumns, type ClipDevice } from "../src/ui/clipboard";
import type { FakeEl } from "./fake-dom";

export interface ClipModel {
  /** The brand's text column: wordmark, accent bar, tagline, storage line (px). */
  readonly brand: number;
  /** What fit step 2 (the tagline hidden) takes off the brand. */
  readonly tagline: number;
  /** The rows column: the rows, the status line, the footer keys. */
  readonly rows: number;
  /** What fit step 1 (the rows at 44 px) takes off the rows column. */
  readonly rows44: number;
  /** What fit step 3 on desktop (.fit-footer, the footer keys' line removed) takes off the rows column. */
  readonly footer?: number;
  /** What fit step 3 on an upright phone (.fit-wordmark, one fitted line) takes off the brand. */
  readonly wordmark?: number;
  /** The diagram key's held line. */
  readonly key?: number;
  /** The text size (the rows column is 400 px times its scale on desktop). */
  readonly textSize?: number;
  /** A sideways phone's side column (--menu-side). */
  readonly side?: number;
}

/** The spec's revision 2.1 estimates at 100% text (Estimates): brand 95, tagline 35, rows 363, 24 at 44 px rows, footer 40. */
export const DESKTOP_100: ClipModel = { brand: 95, tagline: 35, rows: 363, rows44: 24, footer: 40, key: 17 };

function deviceNow(): ClipDevice {
  const html = (document as unknown as { documentElement?: FakeEl }).documentElement;
  if (html?.has?.("layout-short") === true) return "sideways";
  if (html?.has?.("layout-stacked") === true) return "upright";
  return "desktop";
}

function rectAt(left: number, top: number, width: number, height: number): FakeEl["rect"] {
  return { left, top, width, height, right: left + width, bottom: top + height };
}

/** The boxes the browser would give the board, the art column and the key for `m` in `frame`. */
export function clipRects(frame: FakeEl, m: ClipModel): { board: FakeEl["rect"]; art: FakeEl["rect"]; key: FakeEl["rect"] } {
  const win = window as unknown as { innerWidth: number; innerHeight: number };
  const device = deviceNow();
  const turned = frame.has("turned");
  const b = boardBox({ windowWidth: win.innerWidth, windowHeight: win.innerHeight, insets: { top: 0, right: 0, bottom: 0, left: 0 }, device, form: turned ? "turned" : "upright" });
  const art = !frame.has("no-art");
  const brand = m.brand - (frame.has("fit-tagline") ? m.tagline : 0) - (frame.has("fit-wordmark") ? (m.wordmark ?? 0) : 0);
  const rows = m.rows - (frame.has("fit-rows44") ? m.rows44 : 0) - (frame.has("fit-footer") ? (m.footer ?? 0) : 0);
  const t = (m.textSize ?? 100) / 100;
  const rowsWidth = device === "sideways" ? (m.side ?? 320) : CLIPBOARD.rowsCol * t;
  const gap = device === "sideways" ? CLIPBOARD.shortGap : CLIPBOARD.gap;
  const two = turned && sheetColumns({ innerW: b.inner.w, rowsWidth, gap }).band === "two";
  const artTop = brand + CLIPBOARD.playGap;
  // One column: the rows column 16 px under the play's room; with no play on a desktop upright sheet, 24 px under the brand.
  const rowsGap = !art && device === "desktop" && !turned ? CLIPBOARD.noPlayGap : CLIPBOARD.playGap;
  const content = two ? Math.max(art ? artTop : brand, rows) : (art ? artTop : brand) + rowsGap + rows;
  const colW = two ? sheetColumns({ innerW: b.inner.w, rowsWidth, gap }).colW : turned ? Math.min(CLIPBOARD.oneColumnInner, b.inner.w) : b.inner.w;
  const artH = !art ? 0 : Math.max(0, b.inner.h - artTop - (two ? 0 : CLIPBOARD.playGap + rows));
  const boardH = Math.max(b.board.h, b.board.h - b.inner.h + content);
  return { board: rectAt(0, 0, b.board.w, boardH), art: rectAt(0, artTop, art ? colW : 0, artH), key: rectAt(0, 0, 165, m.key ?? 17) };
}
