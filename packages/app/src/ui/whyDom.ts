// The Why sheet's parts (docs/specs/m3-calling-screen-playbook-and-routes.md, "First
// slice", The Why sheet; game-day.css, "The Why sheet"; styles.css on phones): a dialog over the whole command panel, in the player card's dress. It
// is read only: its buttons are the tabs and Close, and none of them is a row, so none can call a play.

import type { RecommendCoach } from "@clipboard-football/shared";
import { h } from "./dom";
import type { HomePick } from "./home";
import { confidence, judgedWords } from "./homeDom";
import type { WhyNote } from "./why";

const FOOTER = "Picks are the coordinator's opinion. Nobody on your side sees the other team's call.";

export interface WhySheet {
  readonly picks: readonly HomePick[];
  /** Which of them it is about. */
  readonly at: number;
  readonly coach: RecommendCoach | null;
  readonly onTab: (at: number) => void;
  readonly onClose: (e: MouseEvent) => void;
  /** On a phone, Close is at the foot, where the thumb is. */
  readonly foot: boolean;
}

const button = (props: Readonly<Record<string, string>>, run: (e: MouseEvent) => void, ...content: (HTMLElement | string)[]): HTMLElement => {
  const b = h("button", { type: "button", ...props }, ...content);
  b.addEventListener("click", run);
  return b;
};

/** "Why short pass": the heading, and the dialog's name. A name with a capital or a number in it keeps its own ("Nickel Cover 3", "QB sneak"). */
export function whyTitle(title: string): string {
  return `Why ${/^.[^A-Z0-9]*$/.test(title) ? title.charAt(0).toLowerCase() + title.slice(1) : title}`;
}

function noteLine({ size, text, lead }: WhyNote): HTMLElement {
  return h("p", lead ? { class: "why-lead" } : {}, ...(size === "" ? [text] : [h("span", { class: "why-size" }, size), text === "" ? "." : `. ${text}`]));
}

export function whySheet({ picks, at, coach, onTab, onClose, foot }: WhySheet): HTMLElement {
  const pick = picks[at] as HomePick;
  const { why } = pick;
  const tabs = picks.length < 2 ? null : h("div", { class: "tabs", role: "tablist", "aria-label": "Picks" }, ...picks.map((p, i) => button({ class: i === at ? "tab sel" : "tab", role: "tab", "aria-selected": String(i === at) }, () => onTab(i), h("span", { class: "why-key" }, p.key), ` ${p.title}`)));
  const rows = why.rows.map(({ title, notes }) => h("div", { class: "why-row" }, h("h3", {}, title), ...notes.map(noteLine)));
  // The clock's sentence comes right after the reason, which is over the rows or leads the first one.
  const lead = why.reason === "" ? rows.shift() : h("p", { class: "why-lead" }, why.reason);
  const close = button({ class: "why-close", "aria-keyshortcuts": "Escape" }, onClose, h("kbd", {}, "Esc"), h("span", { class: "chip-label" }, "Close"));
  return h(
    "section",
    { class: "mark-card why-sheet", role: "dialog", tabindex: "-1", "aria-label": whyTitle(pick.title) },
    h(
      "div",
      { class: "why-top" },
      h("div", { class: "card-head" }, h("h2", { class: "name" }, whyTitle(pick.title)), foot ? null : close),
      tabs,
    ),
    h(
      "div",
      tabs === null ? { class: "why-body" } : { class: "why-body", role: "tabpanel", "aria-label": pick.title },
      h("p", { class: "why-pick" }, pick.sub === "" ? null : h("span", {}, pick.sub), confidence(pick)),
      coach === null ? null : h("p", { class: "why-coach" }, judgedWords(coach)),
      lead ?? null,
      why.clock === "" ? null : h("p", { class: "why-clock" }, why.clock),
      ...rows,
      h("p", { class: "hint" }, FOOTER),
    ),
    foot ? h("div", { class: "why-foot" }, close) : null,
  );
}
