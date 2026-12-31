// Home's parts on a desktop window (docs/specs/m3-calling-screen-playbook-and-routes.md, "Home on
// desktop, once for both layouts"; game-day.css, "Home"): the heading with the coordinator, the pick
// area, the reason line, and the fixed rows. The app makes the buttons (it owns the pointer, the keys
// and the highlight) and fits the result (app.ts fitHome).
//
// The pick area takes the height the rest leaves, whatever is in it, and the fixed rows sit under it at
// the panel's foot, so picks that arrive move nothing.

import type { RecommendCoach } from "@clipboard-football/shared";
import { h } from "./dom";
import { CONFIDENCE, PICKED, type HomeClock, type HomePick } from "./home";
import type { Row } from "./menu";

const PICK_SLOTS = 3;

/**
 * Home's form for a window and a text size, whatever the snap brings: the heights below are reserves for
 * the longest usual words, not measures of these ones, so one size always gives one form. `row` is a fixed row
 * (its least height, its words, its seam). Cards need their least art, `px` of padding and seams, and `words`
 * at 100% text: titles of two lines, where, how sure, and three lines of reason. The desk's narrow columns
 * take a line more of each. Tight spacing saves `tight`.
 * From `stack` of advice at 100% text, the wide stage lays its cards one under another.
 */
const FORM = { row: { least: 48, padding: 8, words: 39, seam: 2 }, cards: { px: 68, words: { wide: 144, desk: 185 } }, tight: 12, stack: 400 } as const;

export interface HomeSpace {
  /** The card under its heading, less the warning's strip. */
  readonly height: number;
  /** Lines of fixed rows: two, or four in one column. */
  readonly lines: number;
  /** Text size, 1 at 100%, with the wide stage's own scale. */
  readonly text: number;
  readonly leastArt: number;
  readonly stage: "wide" | "desk";
}

/** In the order the spec gives: the art to its floor, tight rows, then text rows. */
export function homeForm({ height, lines, text, leastArt, stage }: HomeSpace): { readonly tight: boolean; readonly cards: boolean; readonly stacked: boolean } {
  const row = Math.max(FORM.row.least, FORM.row.padding + FORM.row.words * text) + FORM.row.seam;
  const advice = height - lines * row - FORM.row.seam;
  const spare = advice - (leastArt + FORM.cards.px + FORM.cards.words[stage] * text);
  return { tight: spare < 0, cards: spare + FORM.tight >= 0, stacked: stage === "wide" && advice >= FORM.stack * text };
}

const JUDGED_BY: Readonly<Record<RecommendCoach["judgedBy"], string>> = { playCalling: "Play calling", scouting: "Scouting", gameManagement: "Game management" };

/** Who gave the advice and the rating that judges it: "Jory Montclair, Play calling 71". */
const judged = (coach: RecommendCoach): string => `, ${JUDGED_BY[coach.judgedBy]} ${coach.ratings[coach.judgedBy]}`;
export const judgedWords = (coach: RecommendCoach): string => coach.name + judged(coach);

/** The coordinator's line: the rating is its own span, the first part to go where the line is too long. */
export const coachLine = (coach: RecommendCoach): HTMLElement => h("p", { class: "home-coach" }, coach.name, h("span", { class: "home-judged" }, judged(coach)));

/** One line of the reason line: what leads it, and the call it is about, which `line` starts with. */
export interface HomeLine {
  readonly line: string;
  readonly close: string;
  readonly call: string;
}

/** What the reason line says now: `none` is why there are no picks, which the pick area already says. */
export interface HomeWords extends HomeLine {
  readonly none: string;
}

/** A fixed row as Home's narrow cells show it: the call that Same call repeats goes under its label. */
export function fixedRow<T extends Pick<Row, "label" | "note" | "option">>(r: T): T {
  const at = r.option === "sameCall" ? r.label.indexOf(": ") : -1;
  return at < 0 ? r : { ...r, label: r.label.slice(0, at), note: r.label.slice(at + 2) };
}

/** Confidence as squares and a word. The squares are one color and only the word is read. */
export function confidence({ confidence: word }: HomePick): HTMLElement {
  const words = Object.values(CONFIDENCE);
  const squares = words.map((_, i) => h("span", { class: i <= words.indexOf(word) ? "home-square on" : "home-square" }));
  return h("span", { class: "home-conf" }, h("span", { class: "home-squares", "aria-hidden": "true" }, ...squares), word);
}

/** Fills a pick's button: a card with the play's art, or with no `art` a text row. */
export function fillPick(b: HTMLElement, pick: HomePick, art: string | null): HTMLElement {
  b.setAttribute("aria-label", [pick.key, pick.title, pick.sub, pick.confidence].filter((x) => x !== "").join(", "));
  b.setAttribute("aria-description", pick.reason);
  const key = h("span", { class: "key" }, pick.key);
  const sub = pick.sub === "" ? null : h("span", { class: "home-sub" }, pick.sub);
  if (art === null) {
    b.classList.add("home-row");
    b.replaceChildren(key, h("span", { class: "label" }, pick.title), ...[sub, confidence(pick)].filter((x) => x !== null));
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
  /** The clock advice's line over the picks. */
  readonly clock: HomeClock | null;
  /** The picks' buttons, in their slots. */
  readonly picks: readonly HTMLElement[];
  readonly cards: boolean;
  /** They are fourth down's options (FS4), not plays. */
  readonly choice: boolean;
  readonly words: HomeWords;
  /** Every line the reason line can show on this screen: it is as tall as the tallest from the start. */
  readonly lines: readonly HomeLine[];
  /** "W Why", at the reason line's right end, out of its flow; null with no picks to explain. */
  readonly ask: HTMLElement | null;
  readonly fixed: readonly HTMLElement[];
  /** The storage warning's strip under the fixed rows. */
  readonly strip: boolean;
}

/** A line's text, the call's name set apart. */
function lineText({ line, call }: Pick<HomeLine, "line" | "call">): (Node | string)[] {
  return call !== "" && line.startsWith(call) ? [h("span", { class: "home-call" }, call), h("span", { class: "home-rest" }, line.slice(call.length))] : [line];
}

/** The note of a row the coordinator can take (menu.ts Row.pick): "3 left, coordinator's pick". The longest it can say holds its place, so the row never changes when the advice comes. */
export function pickNote({ note, pick: picked, place }: Pick<Row, "note" | "pick" | "place">): HTMLElement {
  const own = place ?? note;
  const paren = (x: string): HTMLElement => h("span", { class: "paren" }, x);
  const full = (): (Node | string)[] => [paren("("), ...(own === undefined ? [] : [h("span", { class: "own" }, own), h("span", { class: "sep" }, ", ")]), h("span", { class: "pick" }, PICKED), paren(")")];
  const now = picked === true ? full() : note === undefined ? [] : [paren("("), note, paren(")")];
  return h("span", { class: `note pick-note${place === undefined ? "" : " place"}` }, h("span", { class: "pick-room", "aria-hidden": "true" }, ...full()), h("span", { class: "pick-now" }, ...now));
}

/** The longest usual words of the try's reason and of the clock's line on Continue. The line keeps their height from the start, so its arrival moves nothing. */
export const LONGEST: Readonly<Record<"try" | "clock", Pick<HomeLine, "line" | "call">>> = {
  try: { call: "Kick extra point", line: "Kick extra point: The late-game chart says so, down 11 with 12:52 left in the game. Coaches nearly always do this here. Worth more than going for two." },
  clock: { call: "Clock: timeout", line: "Clock: timeout. Coaches nearly always take a timeout here." },
};

/** The advice under the rows of today's screens (FS3): the try's reason with "W Why", and Continue's clock line. Blank until there is some. */
export function adviceUnder(kind: keyof typeof LONGEST, words: Pick<HomeLine, "line" | "call"> | null, ask: HTMLElement | null): HTMLElement {
  return h("div", { class: `home-why advice-under${kind === "try" ? " asks" : ""}` }, h("p", { class: "home-say" }, ...(words === null ? [] : lineText(words))), ask, h("p", { class: "home-cand", "aria-hidden": "true" }, ...lineText(LONGEST[kind])));
}

export function homeParts({ title, coach, clock, picks, cards, choice, words, lines, ask, fixed, strip }: HomeParts): HTMLElement[] {
  const who = coach === null ? null : coachLine(coach);
  const empty = cards && picks.length > 0 ? Array.from({ length: PICK_SLOTS - picks.length }, () => h("div", { class: "home-slot" })) : [];
  const area = h("div", { class: `home-picks${picks.length === 0 ? " none" : cards ? " cards-row" : choice ? " choice" : ""}`, role: "group", "aria-label": title }, ...(picks.length === 0 ? [h("p", { class: "home-none" }, words.none)] : [...picks, ...empty]));
  area.style.setProperty("--picks", String(picks.length));
  const sizers = lines.map((t) => h("p", { class: "home-cand", "aria-hidden": "true" }, t.close, ...lineText(t)));
  const say = h("div", { class: ask === null ? "home-why" : "home-why asks" }, h("p", { class: "home-say" }, h("span", { class: "home-close" }), h("span", { class: "home-line" })), ask, ...sizers, h("p", { class: "status", role: "status" }));
  sayHome(say, words);
  return [
    h("div", { class: "home-head" }, h("h2", { class: "section-label crumbs" }, title), who),
    h("div", { class: "home-advice" }, clock === null ? null : h("p", { class: "home-clock" }, ...lineText(clock)), area, say),
    h("div", { class: "home-fixed", role: "group", "aria-label": "Other calls" }, ...fixed),
    ...(strip ? [h("p", { class: "home-strip", role: "status" })] : []),
  ];
}

/** Writes the reason line. With no picks its resting words are the pick area's, so they aren't drawn or read twice. */
export function sayHome(root: HTMLElement, words: HomeWords): void {
  const { line, close, none } = words;
  root.querySelector<HTMLElement>(".home-line")?.replaceChildren(...lineText(words).map((t) => (typeof t === "string" ? document.createTextNode(t) : t)));
  const lead = root.querySelector<HTMLElement>(".home-close");
  if (lead !== null) lead.textContent = close;
  const p = root.querySelector<HTMLElement>(".home-say");
  if (p === null) return;
  p.classList.toggle("quiet", line === none);
  p.setAttribute("aria-hidden", String(line === none));
}

/** Writes a message over the reason, which it hides until it is gone, and the warning in its strip. Neither changes a height. */
export function sayHomeStatus(root: HTMLElement, message: string, warning: string): void {
  const el = root.querySelector<HTMLElement>(".home-why .status");
  if (el !== null) el.textContent = message;
  root.querySelector<HTMLElement>(".home-why")?.classList.toggle("told", message !== "");
  const strip = root.querySelector<HTMLElement>(".home-strip");
  if (strip !== null) strip.textContent = warning;
}
