// The Close button (docs/specs/m2-close-and-back.md; DESIGN.md hud.close): one button that leaves the
// screen, on every screen Esc closes. It does what Esc does there (app.ts systemEscape). Where it shows,
// the screen's Esc row isn't drawn; the row stays in the screen's model, so Esc still has its action.

import { h } from "./dom";

/**
 * Screens Esc doesn't close: the first screens, the ones where Esc opens a menu or leaves the game, and
 * the questions, where Back is one of the answers. Any other screen has a Close.
 */
const NO_CLOSE: ReadonlySet<string> = new Set([
  "title",
  "franchiseReplace",
  "loadConfirm",
  "moveSheet",
  "draft",
  "draftAutoConfirm",
  "draftRecap",
  "hub",
  "weekResults",
  "champion",
  "game",
  "notice",
  "halftime",
  "end",
  "simError",
]);

export function hasClose(id: string): boolean {
  return !NO_CLOSE.has(id);
}

/** The rows a screen draws, and the arrows and Enter move over: all but Esc's where Close shows. */
export function drawnRows<R extends { readonly key: string }>(id: string, rows: readonly R[]): readonly R[] {
  return hasClose(id) ? rows.filter((r) => r.key !== "Esc") : rows;
}

/** `title`: the screen it closes, for its accessible name. The app adds its handlers. */
export function closeButton(title: string): HTMLElement {
  return h("button", { class: "close-btn", type: "button", "data-act": "close", "aria-label": `Close ${title}`, "aria-keyshortcuts": "Escape" }, h("kbd", {}, "Esc"), h("span", { class: "chip-label" }, "Close"));
}

/** The header line: the title and Close, pinned at the top of what scrolls. */
export function headLine(title: HTMLElement, close: HTMLElement | null): HTMLElement {
  return h("div", { class: "head-line" }, title, close);
}

/** The Close button `el` is or sits in, or null. */
export function closeButtonOf(el: unknown): HTMLElement | null {
  let b: HTMLElement | null = el instanceof HTMLElement ? el : null;
  while (b !== null && !b.classList.contains("close-btn")) b = b.parentElement;
  return b;
}

/** A header line taller than this share of the window lets its title scroll away; Close stays. */
const HEAD_MAX = 1 / 4;

/** After layout: header lines that are too tall, or too narrow for their title, give up their title to the content. True when one did. */
export function fitHeadLines(root: HTMLElement, windowHeight: () => number): boolean {
  let moved = false;
  for (const line of root.querySelectorAll<HTMLElement>(".head-line")) {
    const tall = line.offsetHeight;
    const title = line.children[0];
    if (!(tall > 0) || title === undefined || closeButtonOf(title) !== null) continue;
    // A word that can't fit beside Close even at the smallest title size (320 px, 200% text, a keyboard) goes too.
    if (tall <= windowHeight() * HEAD_MAX && !(title.scrollWidth > title.clientWidth + 1)) continue;
    line.after(title);
    line.classList.add("alone");
    moved = true;
  }
  return moved;
}
