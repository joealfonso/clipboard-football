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

/** The one-line why for a play: `yards` is the play's whole-yard gain, `names` id to display name. */
export function renderWhy(why: LiveWhy, events: readonly LiveEvent[], yards: number, names: ReadonlyMap<PlayerId, string>): string {
  const e = decisiveEvent(why, events);
  if (e === null) return fill(bucket(why.plain, yards), { gain: yardsText(why, yards) });
  const at = wholeYards(e.progress);
  const t = why.templates[e.type] as { readonly gain: string; readonly none: string; readonly loss: string };
  return fill(bucket(t, at), {
    carrier: names.get(e.carrier),
    other: e.other === null ? null : names.get(e.other),
    gain: yardsText(why, at),
  });
}
