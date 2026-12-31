// Two measured fits on a phone's screens (docs/specs/m2-phone-layout.md, the merge rulings M6 and M7;
// DESIGN.md type.screenTitle and Tab strip): a title shrinks until its longest word fits, and a tab
// strip breaks into even lines. The choices are plain functions of widths; the rest reads and writes
// the live DOM after layout.

/** A phone title is never drawn under this size. */
const TITLE_MIN = 44;

/** The size a title takes when its longest word is `word` px wide at `size` px in a column of `column` px. */
export function titleSize(size: number, word: number, column: number): number {
  return word <= column ? size : Math.max(Math.min(TITLE_MIN, size), Math.floor((size * column) / word));
}

/** The width inside an element's padding. */
function contentWidth(el: HTMLElement): number {
  const cs = getComputedStyle(el);
  return el.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
}

/** What Close takes of a header line (close.ts headLine), its gap included. */
function besideTitle(line: HTMLElement): number {
  const close = line.classList.contains("head-line") ? line.querySelector<HTMLElement>(".close-btn") : null;
  return close === null ? 0 : close.offsetWidth + (parseFloat(getComputedStyle(line).columnGap) || 0);
}

/** Every screen title on `root`, and the nickname on the recap's and a roster's team block, at the size its longest word fits. */
export function fitPhoneTitles(root: HTMLElement): void {
  const titles = root.querySelectorAll<HTMLElement>("h1, .menu-title, .recap-block > .fo-name, .roster-block > .fo-name");
  for (const t of titles) {
    const box = t.parentElement;
    if (box === null || t.classList.contains("wordmark")) continue;
    t.style.fontSize = "";
    // The narrowest a title can be is its longest word.
    t.style.width = "min-content";
    t.style.flex = "none";
    const word = t.getBoundingClientRect().width;
    t.style.width = "";
    t.style.flex = "";
    const size = parseFloat(getComputedStyle(t).fontSize) || 0;
    const to = titleSize(size, word, contentWidth(box) - besideTitle(box));
    if (to < size) t.style.fontSize = `${to}px`;
  }
}

/** Every way to cut `n` tabs into `lines` lines of at least one, the most even first, longer lines before shorter ones. */
function cuts(n: number, lines: number): number[][] {
  if (lines === 1) return [[n]];
  const out: number[][] = [];
  for (let first = n - lines + 1; first >= 1; first--) for (const rest of cuts(n - first, lines - 1)) out.push([first, ...rest]);
  const uneven = (c: readonly number[]): number => c.reduce((s, x) => s + x * x, 0);
  return out.sort((a, b) => uneven(a) - uneven(b));
}

/**
 * How many tabs each line of a strip holds: the fewest lines their labels fit, then as even as they can
 * be, longer lines first (five tabs are 3 and 2, never 4 and 1). `widths`: each tab's own width.
 */
export function tabLines(widths: readonly number[], room: number, gap: number): number[] {
  for (let lines = 1; lines < widths.length; lines++) {
    for (const cut of cuts(widths.length, lines)) {
      let at = 0;
      const fits = cut.every((c) => {
        const line = widths.slice(at, (at += c));
        return line.reduce((s, w) => s + w, 0) + gap * (c - 1) <= room;
      });
      if (fits) return cut;
    }
  }
  return widths.map(() => 1);
}

/** Lays a phone's tab strip out in tabLines' lines, each filling the width. Every tab is measured as if selected, so choosing one moves none. */
export function fitTabs(strip: HTMLElement): void {
  const tabs = [...strip.querySelectorAll<HTMLElement>(".tab")];
  for (const t of tabs) t.style.flexBasis = "";
  strip.classList.add("measuring");
  const widths = tabs.map((t) => Math.ceil(t.getBoundingClientRect().width));
  strip.classList.remove("measuring");
  const room = contentWidth(strip);
  if (room <= 0) return;
  const gap = parseFloat(getComputedStyle(strip).columnGap) || 0;
  let at = 0;
  for (const n of tabLines(widths, room, gap)) {
    const line = widths.slice(at, at + n);
    const spare = Math.max(0, room - gap * (n - 1) - line.reduce((s, w) => s + w, 0)) / n;
    line.forEach((w, i) => {
      const tab = tabs[at + i];
      if (tab !== undefined) tab.style.flexBasis = `${Math.floor(w + spare)}px`;
    });
    at += n;
  }
}
