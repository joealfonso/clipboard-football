// Home's parts on a desktop window (docs/specs/m3-calling-screen-playbook-and-routes.md, "Home on
// desktop, once for both layouts"; game-day.css, "Home"): the heading with the coordinator, the pick
// area, the reason line, and the fixed rows. The app makes the buttons (it owns the pointer, the keys
// and the highlight) and fits the result (app.ts fitHome).
//
// The pick area takes the height the rest leaves, whatever is in it, and the fixed rows sit under it at
// the panel's foot, so picks that arrive move nothing.

import type { RecommendCoach } from "@clipboard-football/shared";
import { h } from "./dom";
import { CONFIDENCE, type HomePick } from "./home";
import type { Row } from "./menu";

const PICK_SLOTS = 3;

const JUDGED_BY: Readonly<Record<RecommendCoach["judgedBy"], string>> = { playCalling: "Play calling", scouting: "Scouting", gameManagement: "Game management" };

/** What the reason line says now: `none` is why there are no picks, which the pick area already says. */
export interface HomeWords {
  readonly line: string;
  readonly close: string;
  readonly none: string;
}

/** A fixed row as Home's narrow cells show it: the call that Same call repeats goes under its label. */
export function fixedRow<T extends Pick<Row, "label" | "note" | "option">>(r: T): T {
  const at = r.option === "sameCall" ? r.label.indexOf(": ") : -1;
  return at < 0 ? r : { ...r, label: r.label.slice(0, at), note: r.label.slice(at + 2) };
}

/** Confidence as bars and a word. The bars are one color and only the word is read. */
function confidence({ confidence: word }: HomePick): HTMLElement {
  const words = Object.values(CONFIDENCE);
  const bars = words.map((_, i) => h("span", { class: i <= words.indexOf(word) ? "pip on" : "pip" }));
  return h("span", { class: "home-conf" }, h("span", { class: "pips", "aria-hidden": "true" }, ...bars), word);
}

/** Fills a pick's button: a card with the play's art, or with no `art` a text row. */
export function fillPick(b: HTMLElement, pick: HomePick, art: string | null): HTMLElement {
  b.setAttribute("aria-label", [pick.key, pick.title, pick.sub, pick.confidence].filter((x) => x !== "").join(", "));
  b.setAttribute("aria-description", pick.reason);
  const key = h("span", { class: "key" }, pick.key);
  const sub = pick.sub === "" ? null : h("span", { class: "home-sub" }, pick.sub);
  if (art === null) {
    b.classList.add("home-row");
    b.replaceChildren(key, h("span", { class: "label" }, pick.title), h("span", { class: "home-meta" }, sub, confidence(pick)));
    return b;
  }
  b.classList.remove("row");
  b.classList.add("play-card");
  const box = h("span", { class: "play-card-art", "aria-hidden": "true" });
  box.innerHTML = art;
  b.replaceChildren(key, box, h("span", { class: "play-card-label" }, pick.title), ...[sub, confidence(pick)].filter((x) => x !== null));
  return b;
}

export interface HomeParts {
  readonly title: string;
  readonly coach: RecommendCoach | null;
  /** The picks' buttons, in their slots. */
  readonly picks: readonly HTMLElement[];
  readonly cards: boolean;
  readonly words: HomeWords;
  /** Every line the reason line can show on this screen: it is as tall as the tallest from the start. */
  readonly lines: readonly string[];
  readonly fixed: readonly HTMLElement[];
}

export function homeParts({ title, coach, picks, cards, words, lines, fixed }: HomeParts): HTMLElement[] {
  const who = coach === null ? null : h("p", { class: "home-coach" }, `${coach.name}, `, h("span", { class: "home-judged" }, `${JUDGED_BY[coach.judgedBy]} `), String(coach.ratings[coach.judgedBy]));
  const empty = cards && picks.length > 0 ? Array.from({ length: PICK_SLOTS - picks.length }, () => h("div", { class: "home-slot" })) : [];
  const area = h("div", { class: `home-picks${picks.length === 0 ? " none" : cards ? " cards-row" : ""}`, role: "group", "aria-label": title }, ...(picks.length === 0 ? [h("p", { class: "home-none" }, words.none)] : [...picks, ...empty]));
  const sizers = lines.map((t) => h("p", { class: "home-cand", "aria-hidden": "true" }, t));
  const say = h("div", { class: "home-why" }, h("p", { class: "home-say" }, h("span", { class: "home-close" }), h("span", { class: "home-line" })), ...sizers);
  sayHome(say, words);
  return [
    h("div", { class: "home-head" }, h("h2", { class: "section-label crumbs" }, title), who),
    h("div", { class: "home-advice" }, area, say),
    h("div", { class: "home-fixed", role: "group", "aria-label": "Other calls" }, ...fixed),
  ];
}

/** Writes the reason line. With no picks its resting words are the pick area's, so they aren't drawn or read twice. */
export function sayHome(root: HTMLElement, { line, close, none }: HomeWords): void {
  const text = root.querySelector<HTMLElement>(".home-line");
  if (text !== null) text.textContent = line;
  const lead = root.querySelector<HTMLElement>(".home-close");
  if (lead !== null) lead.textContent = close;
  const p = root.querySelector<HTMLElement>(".home-say");
  if (p === null) return;
  p.classList.toggle("quiet", line === none);
  p.setAttribute("aria-hidden", String(line === none));
}
