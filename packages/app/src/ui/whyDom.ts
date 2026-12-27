// The Why sheet's parts on a desktop window (docs/specs/m3-calling-screen-playbook-and-routes.md, "First
// slice", The Why sheet; game-day.css, "The Why sheet"): a dialog in the player card's box and dress. It
// is read only: its buttons are the tabs and Close, and none of them is a row, so none can call a play.

import type { RecommendCoach } from "@clipboard-football/shared";
import { h } from "./dom";
import type { HomePick } from "./home";
import { judgedWords } from "./homeDom";

const FOOTER = "Picks are the coordinator's opinion. Nobody on your side sees the other team's call.";

export interface WhySheet {
  readonly picks: readonly HomePick[];
  /** Which of them it is about. */
  readonly at: number;
  readonly coach: RecommendCoach | null;
  readonly onTab: (at: number) => void;
  readonly onClose: () => void;
}

const button = (props: Readonly<Record<string, string>>, run: () => void, ...content: (HTMLElement | string)[]): HTMLElement => {
  const b = h("button", { type: "button", ...props }, ...content);
  b.addEventListener("click", run);
  return b;
};

export function whySheet({ picks, at, coach, onTab, onClose }: WhySheet): HTMLElement {
  const pick = picks[at] as HomePick;
  const { why } = pick;
  const tabs = picks.length < 2 ? null : h("div", { class: "tabs", role: "tablist", "aria-label": "Picks" }, ...picks.map((p, i) => button({ class: i === at ? "tab sel" : "tab", role: "tab", "aria-selected": String(i === at), tabindex: i === at ? "0" : "-1" }, () => onTab(i), `${p.key} ${p.title}`)));
  const rows = why.rows.map(({ title, notes }) =>
    h("div", { class: "why-row" }, h("h3", {}, title), ...notes.map(({ size, text }) => h("p", {}, ...(size === "" ? [text] : [h("span", { class: "why-size" }, size), text === "" ? "." : `. ${text}`])))),
  );
  return h(
    "section",
    { class: "mark-card why-sheet", role: "dialog", tabindex: "-1", "aria-label": `Why ${pick.title}` },
    h("div", { class: "card-head" }, h("h2", { class: "name" }, "Why"), button({ class: "why-close", "aria-keyshortcuts": "Escape" }, onClose, h("kbd", {}, "Esc"), h("span", { class: "chip-label" }, "Close"))),
    tabs,
    h(
      "div",
      tabs === null ? { class: "why-body" } : { class: "why-body", role: "tabpanel", "aria-label": pick.title },
      h("p", { class: "why-pick" }, h("strong", { class: "why-call" }, pick.title), pick.sub === "" ? null : h("span", {}, pick.sub), h("span", {}, pick.confidence)),
      coach === null ? null : h("p", { class: "soft" }, judgedWords(coach)),
      h("p", {}, why.reason),
      why.clock === "" ? null : h("p", { class: "why-clock" }, why.clock),
      ...rows,
      h("p", { class: "hint" }, FOOTER),
    ),
  );
}
