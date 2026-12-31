// Home's parts on a phone (docs/specs/m3-calling-screen-playbook-and-routes.md, "Home on phones";
// styles.css, "Home on phones"): the breadcrumb's line with the coordinator and the Why button, the
// clock's line, and the picks as tiles. The app builds the rows and fits the result (app.ts fitPhone).
//
// Nothing that comes with the advice moves a tile: the picks' places are there from the start, as tall
// as the tallest pick this request can have, and the note line under them as tall as the longest reason.

import type { RecommendCoach } from "@clipboard-football/shared";
import type { DecisionRequest } from "../engine/types";
import { h } from "./dom";
import { CONFIDENCE, type HomePick } from "./home";
import { coachLine, LONGEST } from "./homeDom";
import type { MenuData } from "./menu";

const PICK_SLOTS = 3;
const TILE = { gap: 8, pad: { least: 6, most: 12 }, words: 162 } as const;

/** The longest usual reason, a close call's lead included. */
export const LONGEST_REASON = "Nickel Cover 1 Blitz: Edge to your defensive line and linebackers against their offensive line, running back and quarterback, led by #69 Bartholomew Penhallow (pass blocking 99).";

/** What goes under a pick's title: "Shotgun. Likes it". */
const pickSub = ({ sub, confidence }: Pick<HomePick, "sub" | "confidence">): string => [sub, confidence].filter((x) => x !== "").join(". ");

/** Fills a pick's tile: the play, then where and how sure. */
export function fillPickTile(b: HTMLElement, pick: HomePick): void {
  b.classList.add("two-part", "home-pick");
  b.setAttribute("aria-label", [pick.key, pick.title, pick.sub, pick.confidence].filter((x) => x !== "").join(", "));
  b.setAttribute("aria-description", pick.reason);
  b.replaceChildren(h("span", { class: "key" }, pick.key), h("span", { class: "label" }, pick.title), h("span", { class: "tile-sub" }, pickSub(pick)));
}

/** The empty places after `count` picks. With none, the first one says why. */
export function emptySlots(count: number, none: string): HTMLElement[] {
  const slots = Array.from({ length: Math.max(0, PICK_SLOTS - count) }, () => h("div", { class: "home-slot" }));
  if (count === 0) slots[0]?.append(h("p", { class: "home-none" }, none));
  return slots;
}

export interface PhoneTop {
  /** The breadcrumb, in short mode in the cell it shares with the status. */
  readonly crumbs: HTMLElement;
  readonly coach: RecommendCoach | null;
  readonly clock: { readonly line: string } | null;
  /** Clock advice can come at this point of the half: where the sheet scrolls, its room is kept from the start. */
  readonly clockSoon: boolean;
  /** Home's other heading, when its picks may be that choice. */
  readonly choice: string | null;
  readonly ask: HTMLElement | null;
  /** Reserve the Why button's spot before picks arrive; false on screens that never have Why (Continue). */
  readonly askRoom?: boolean;
}

/** Holds a part's room before it comes; never seen or read. */
const room = (cls: string, text: string): HTMLElement => h("p", { class: `home-room ${cls}`, "aria-hidden": "true" }, text);

/** The breadcrumb's line, with the coordinator under it, the Why button at its right end, and the clock's line. */
export function phoneTop({ crumbs, coach, clock, clockSoon, choice, ask, askRoom = true }: PhoneTop): HTMLElement {
  const by = coach === null ? null : coachLine(coach);
  // Short's cell has one height, so the coordinator is in it.
  const cell = crumbs.classList.contains("crumb-cell");
  if (cell && by !== null) crumbs.append(by);
  const who = h("div", { class: "home-who" }, crumbs, choice === null ? null : room("section-label", choice), cell ? null : by);
  return h(
    "div",
    { class: `home-top${clock === null ? "" : " clocked"}` },
    who,
    ask ?? (askRoom ? room("ask-room", "Why") : null),
    clockSoon ? room("home-clock", LONGEST.clock.line) : null,
    clock === null ? null : h("p", { class: "home-clock" }, clock.line),
  );
}

/** One line for the coordinator, so its arrival moves nothing: it drops the rating, then isn't drawn. A screen reader gets all of it. */
export function fitCoachLine(who: HTMLElement | null): void {
  const coach = who?.querySelector<HTMLElement>(".home-coach");
  if (who === null || coach == null) return;
  coach.classList.remove("short", "bare");
  for (const less of ["short", "bare"]) {
    coach.classList.add("measuring");
    const over = coach.scrollWidth > who.clientWidth + 1;
    coach.classList.remove("measuring");
    if (over) coach.classList.add(less);
  }
}

/** Whether a kick is on this request's menus: its picks may be the choice of going for it or kicking. */
export const canKick = (request: DecisionRequest): boolean => request.kind === "offenseCall" && request.screens.some((s) => s.options.some((o) => (o.id === "punt" || o.id === "fieldGoal") && o.legal));

/** Every title and line under it that a pick can have on this request, the longest word for how sure on each. */
export function pickWords(request: DecisionRequest, { catalog, labels }: MenuData, presetPackage: Readonly<Record<string, string>>): { readonly title: string; readonly sub: string }[] {
  const on = (screens: readonly string[]): string[] => catalog.screens.filter((s) => screens.includes(s.id)).flatMap((s) => s.choices.map((c) => labels[c.id] ?? c.id));
  const sure = CONFIDENCE[3];
  if (request.kind === "defenseCall") return Object.entries(presetPackage).map(([call, p]) => ({ title: labels[call] ?? call, sub: pickSub({ sub: labels[p] ?? "", confidence: sure }) }));
  const kicks = canKick(request);
  return on(["offense.formation"]).flatMap((f) =>
    on(["offense.run", "offense.pass"]).flatMap((play) => [{ title: play, sub: pickSub({ sub: f, confidence: sure }) }, ...(kicks ? [{ title: "Go for it", sub: pickSub({ sub: `${f}, ${play}`, confidence: sure }) }] : [])]),
  );
}

/** Room for a tile's words: its cell's width, and the side padding that leaves the usual ones on one line. */
export function tileCell(inner: number, columns: number, textScale: number): { readonly width: number; readonly pad: number } {
  const width = (inner - TILE.gap * (columns - 1)) / columns;
  return { width, pad: columns === 1 ? TILE.pad.most : Math.max(TILE.pad.least, Math.min(TILE.pad.most, (width - TILE.words * textScale) / 2)) };
}
