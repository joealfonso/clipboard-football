// The why line from sim events only (spec, The why line): the decisive event is the one with the
// largest swing in forward progress, ties broken by why.json's order; its template's slots bind
// only to that event's fields. A play with no decisive event gets the plain gain line. A slot with
// no value throws, never falls back.

import type { LiveEvent, LiveWhy, PlayerId } from "./types";
import { LiveError } from "./world";

/** Whole yards: halves round up. */
export function wholeYards(progress: number): number {
  return Math.floor(progress + 0.5);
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

/** The decisive event, or null when no event has a template. */
export function decisiveEvent(why: LiveWhy, events: readonly LiveEvent[]): LiveEvent | null {
  let best: LiveEvent | null = null;
  let bestRank = 0;
  for (const e of events) {
    const rank = why.order.indexOf(e.type);
    if (rank < 0 || why.templates[e.type] === undefined) continue;
    if (best === null || e.swing > best.swing || (e.swing === best.swing && rank < bestRank)) {
      best = e;
      bestRank = rank;
    }
  }
  return best;
}

/** The event's sentence: its template by the sign of its whole-yard progress, slots from its fields only. */
function sentence(why: LiveWhy, e: LiveEvent, names: ReadonlyMap<PlayerId, string>): string {
  const at = wholeYards(e.progress);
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
 */
export function renderWhy(why: LiveWhy, events: readonly LiveEvent[], yards: number, names: ReadonlyMap<PlayerId, string>): string {
  const e = decisiveEvent(why, events);
  if (e === null) return fill(bucket(why.plain, yards), { gain: yardsText(why, yards) });
  const end = toldEnding(why, events, e);
  return end === null ? sentence(why, e, names) : `${sentence(why, e, names)} ${sentence(why, end, names)}`;
}
