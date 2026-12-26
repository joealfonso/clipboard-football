// The why line from sim events only (spec, The why line; docs/DECISIONS.md, "Milestone 4: three trial
// changes approved for the re-tune"): each event is credited to the side that won it, and the
// decisive event is the one worth the most yards, ties broken by why.json's order. Its template's
// slots bind only to that event's fields. A play with no decisive event gets the plain gain line. A
// slot with no value throws, never falls back.

import type { LiveEvent, LiveEventType, LiveWhy, PlayerId } from "./types";
import { LiveError } from "./world";

/** Whole yards: halves round up. */
export function wholeYards(progress: number): number {
  return Math.floor(progress + 0.5);
}

/**
 * Whole yards of forward progress on a play from `yardLine100`, as the play reports them: halves
 * up, except that a ball short of a goal line never rounds onto it. At or past the goal line it is
 * the touchdown's yardLine100; behind the own goal line, at least a yard into the end zone; any
 * other ball stays in the field, from the own 1 (yardLine100 - 99) to the 1 (yardLine100 - 1).
 */
export function fieldYards(progress: number, yardLine100: number): number {
  if (progress >= yardLine100) return yardLine100;
  const whole = wholeYards(progress);
  if (progress < yardLine100 - 100) return Math.min(whole, yardLine100 - 101);
  return Math.max(yardLine100 - 99, Math.min(yardLine100 - 1, whole));
}

function yardsText(why: LiveWhy, yards: number): string {
  const a = Math.abs(yards);
  return `${a} ${a === 1 ? why.units.one : why.units.many}`;
}

function fill(template: string, slots: Readonly<Record<string, string | null | undefined>>): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) => {
    const v = slots[name];
    if (v === undefined || v === null) throw new LiveError("badWhy", `why template "${template}" has no value for {${name}}`);
    return v;
  });
}

function bucket<T>(by: { readonly gain: T; readonly none: T; readonly loss: T }, yards: number): T {
  return yards > 0 ? by.gain : yards < 0 ? by.loss : by.none;
}

/** The side that won each event. Null: nobody did, so it is never credited (out of bounds is told as an ending). */
const WON_BY: Readonly<Record<LiveEventType, "offense" | "defense" | null>> = {
  handoff: null,
  holeOpened: "offense",
  bounce: "offense",
  cut: "offense",
  brokenTackle: "offense",
  missedTackle: "offense",
  touchdown: "offense",
  blockBeaten: "defense",
  bigHit: "defense",
  stuffed: "defense",
  tackle: "defense",
  fumble: "defense",
  safety: "defense",
  outOfBounds: null,
  tickCap: null,
};

/** The events that stop the carrier, so name who made the stop. */
const STOPS: readonly LiveEventType[] = ["bigHit", "tackle", "stuffed", "fumble"];

function lastOf(events: readonly LiveEvent[], types: readonly LiveEventType[]): LiveEvent | null {
  for (let k = events.length - 1; k >= 0; k--) {
    const e = events[k] as LiveEvent;
    if (types.includes(e.type)) return e;
  }
  return null;
}

/**
 * The decisive event: the one worth the most yards, if any is worth more than 0.
 * - The offense's is worth the forward progress from it to the offense's next event, or the whistle.
 *   A defender's event in between does not end it.
 * - The defense's is worth the whole yards the play fell short of why.json's par, nothing at par or on
 *   a touchdown. blockBeaten counts only for the man who made the stop. The goal line does not lower
 *   par: a stop short of it is the defense's.
 * With none (a run of par or more with no hole, cut or miss in it; an untouched touchdown), it is how
 * the play ended: its ending in why.json's `tell`, else the stop. Null when there is neither.
 */
export function decisiveEvent(why: LiveWhy, events: readonly LiveEvent[]): LiveEvent | null {
  const last = events[events.length - 1];
  if (last === undefined) return null;
  const told = events.filter((e) => why.order.includes(e.type) && why.templates[e.type] !== undefined);
  // The last event's swing runs to the whistle.
  const end = last.progress + last.swing;
  const short = events.some((e) => e.type === "touchdown") ? 0 : why.par - wholeYards(end);
  const stop = lastOf(events, STOPS);
  let best: LiveEvent | null = null;
  let bestWorth = 0;
  let next = end;
  // Backward, so `next` is the progress at the offense's next event; `>=` lets the earlier of two equals of a type win.
  for (let k = told.length - 1; k >= 0; k--) {
    const e = told[k] as LiveEvent;
    const side = WON_BY[e.type];
    if (side === null) continue;
    let worth = short;
    if (side === "offense") {
      worth = next - e.progress;
      next = e.progress;
    } else if (e.type === "blockBeaten" && e.other !== stop?.other) continue;
    if (worth <= 0 || worth < bestWorth) continue;
    if (best !== null && worth === bestWorth && why.order.indexOf(e.type) > why.order.indexOf(best.type)) continue;
    best = e;
    bestWorth = worth;
  }
  return best ?? lastOf(told, why.tell) ?? lastOf(told, STOPS);
}

/**
 * The event's sentence: its template by the sign of its whole-yard progress, slots from its fields
 * only. A big hit starts the stop and the runner is still falling forward, so its
 * yards are the play's, `end`, not those at first contact.
 */
function sentence(why: LiveWhy, e: LiveEvent, names: ReadonlyMap<PlayerId, string>, yardLine100: number | undefined, end: number): string {
  const progress = e.type === "bigHit" ? end : e.progress;
  const at = yardLine100 === undefined ? wholeYards(progress) : fieldYards(progress, yardLine100);
  const t = why.templates[e.type] as { readonly gain: string; readonly none: string; readonly loss: string };
  return fill(bucket(t, at), {
    carrier: names.get(e.carrier),
    other: e.other === null ? null : names.get(e.other),
    blocker: e.blocker === null || e.blocker === undefined ? null : names.get(e.blocker),
    lane: e.lane === null || e.lane === undefined ? null : why.lanes[e.lane],
    gain: yardsText(why, at),
  });
}

/** The play's ending told after the decisive event: the last event of a type in why.json's `tell`, with a template, if it is not the decisive one. */
export function toldEnding(why: LiveWhy, events: readonly LiveEvent[], decisive: LiveEvent | null): LiveEvent | null {
  for (let k = events.length - 1; k >= 0; k--) {
    const e = events[k] as LiveEvent;
    if (why.tell.includes(e.type) && why.templates[e.type] !== undefined) return e === decisive ? null : e;
  }
  return null;
}

/**
 * The why line for a play: `yards` is the play's whole-yard gain, `names` id to display name. The
 * decisive event's sentence, then the play's ending (a touchdown, safety, fumble or out of bounds)
 * when that is not the decisive event, so a score is always told. No decisive event: the plain gain.
 * With `yardLine100`, an event's yards are counted as the play counts its own (fieldYards), so the
 * line never says a gain the result does not have.
 */
export function renderWhy(why: LiveWhy, events: readonly LiveEvent[], yards: number, names: ReadonlyMap<PlayerId, string>, yardLine100?: number): string {
  const e = decisiveEvent(why, events);
  if (e === null) return fill(bucket(why.plain, yards), { gain: yardsText(why, yards) });
  const last = events[events.length - 1] as LiveEvent;
  const over = last.progress + last.swing;
  const ending = toldEnding(why, events, e);
  const said = sentence(why, e, names, yardLine100, over);
  return ending === null ? said : `${said} ${sentence(why, ending, names, yardLine100, over)}`;
}
