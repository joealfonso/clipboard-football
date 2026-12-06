// timeline() keeps two memos for the length of one call (c41b407, "speed 3"): runRoute's answers
// (withRouteMemo) and the id-hash spreads by salt (spreadOf). Stated behavior: neither is kept between calls,
// so a call is the same whatever was drawn before it. Written by test-writer from that statement.
//
// Reading (test constant): "the same as a fresh call" is the Timeline a call returns in a module instance
// no earlier call has touched (vi.resetModules, then import), so no state of the module under test can have
// leaked into it. Equality is toEqual (-0 and 0 differ, NaN equals NaN).
//
// A leak that matters is across rosters and settings: the spread memo is keyed by salt alone, and every
// player's spread comes from his id, so a spread kept from another play's ids would move marks.

import { describe, expect, it, vi } from "vitest";
import type { PlayEvent } from "../src/engine/types";
import type { Timeline, TimelineCtx, TimelineInput } from "../src/ui/timeline";
import { timeline } from "../src/ui/timeline";
import { ALL_FIXTURES } from "./fixtures";
import { ctxOf, longMotion, mk, motion, tableRatings, templates, zeroedScrimmage, type Ratings } from "./player-reactions.checks";
import { BUILT } from "./tackler-timeline.checks";

interface Config {
  readonly name: string;
  readonly input: TimelineInput;
  readonly ctx: TimelineCtx;
}

/** A shotgun screenPass to TE1 for a 1 yd loss (the search extends it), with its ids prefixed. */
function screen(po: string, px: string, preset = "nickelCover2", tackler = "LB1"): PlayEvent {
  const ev0 = mk({ formation: "shotgun", call: "screenPass", preset, result: "complete", gain: -1, parts: { passer: "O-QB1", target: "O-TE1", receiver: "O-TE1", tackler: `X-${tackler}` } });
  return JSON.parse(JSON.stringify(ev0).replace(/"O-/g, `"${po}`).replace(/"X-/g, `"${px}`)) as PlayEvent;
}
const inputOf = (event: PlayEvent, extra: Partial<TimelineInput> = {}): TimelineInput => ({ event, runoffSeconds: 0, human: null, ownStart: "lined", ...extra });
const cfg = (name: string, event: PlayEvent, ctxExtra: Partial<TimelineCtx> = {}, m = motion, extra: Partial<TimelineInput> = {}, ratings: Ratings | null = tableRatings(event)): Config => ({ name, input: inputOf(event, extra), ctx: ctxOf(ratings ?? undefined, m, ctxExtra) });

const A = screen("O-", "X-");
const B = screen("CinderHillEmbers-", "FoxHollowFoxes-");
const CONFIGS: readonly Config[] = [
  cfg("the screen, natural motion on", A),
  cfg("the same screen, natural motion off", A, { natural: false }),
  cfg("the same screen, another motion (a long flight, no live cap)", A, {}, longMotion()),
  cfg("the same screen, scrimmage motion zeroed", A, {}, zeroedScrimmage()),
  cfg("the same screen, no ratings", A, {}, motion, {}, null),
  cfg("the same screen, the human coaching the offense from the huddle", A, {}, motion, { human: "offense", ownStart: "huddle" }),
  cfg("the same plays with other ids (a league's)", B),
  cfg("a loss run to the far side with a linebacker on it", BUILT["SHORT_RUN_S"] as PlayEvent),
  cfg("an interception returned, an offense-side tackler", BUILT["INT_RETURN_OL"] as PlayEvent),
  cfg("a strip sack returned, an offense-side tackler", BUILT["STRIP_SACK_RETURN"] as PlayEvent),
  cfg("a kickoff return", ALL_FIXTURES["KICKOFF_RETURN"] as PlayEvent, {}, motion, {}, null),
  cfg("a punt", ALL_FIXTURES["PUNT_RETURNED"] as PlayEvent, {}, motion, {}, null),
  cfg("a loss run, the ring's push in one key", BUILT["SHORT_RUN_S"] as PlayEvent, { ringEase: false }),
  cfg("an incompletion", ALL_FIXTURES["INCOMPLETE"] as PlayEvent),
];

async function fresh(c: Config): Promise<Timeline> {
  vi.resetModules();
  const m = await import("../src/ui/timeline");
  return m.timeline(c.input, templates, c.ctx);
}
const here = (c: Config): Timeline => timeline(c.input, templates, c.ctx);

describe("timeline(): nothing a call memoizes outlives it", () => {
  it("every config drawn in a row, then in the reverse order, then each twice at once, is its fresh call", { timeout: 300_000 }, async () => {
    const want = new Map<string, Timeline>();
    for (const c of CONFIGS) want.set(c.name, await fresh(c));
    // The configs differ: a case that equals another's proves nothing about leaking between them.
    const seen = new Map<string, string>();
    const same = CONFIGS.flatMap((c) => { const j = JSON.stringify(want.get(c.name)); const o = seen.get(j); seen.set(j, o ?? c.name); return o === undefined ? [] : [`${c.name} = ${o}`]; });
    expect(same).toEqual([]);
    const order = [...CONFIGS, ...[...CONFIGS].reverse(), ...CONFIGS.flatMap((c) => [c, c])];
    const bad: string[] = [];
    order.forEach((c, i) => {
      try {
        expect(here(c)).toEqual(want.get(c.name));
      } catch {
        bad.push(`call ${i + 1}: ${c.name}`);
      }
    });
    expect(bad).toEqual([]);
  });

  it("the same play with other ids, called between two calls of the first, leaves the first as it was", async () => {
    const a = CONFIGS[0] as Config;
    const b = CONFIGS[7] as Config;
    const alone = await fresh(a);
    const aloneB = await fresh(b);
    expect(aloneB).not.toEqual(alone);
    expect(here(a)).toEqual(alone);
    expect(here(b)).toEqual(aloneB);
    expect(here(a)).toEqual(alone);
  });

  it("a call that throws part way leaves nothing for the next", { timeout: 120_000 }, async () => {
    const a = CONFIGS[0] as Config;
    const b = CONFIGS[7] as Config;
    // A ratings object that throws on its n-th read: n is a share of the reads a whole call makes, so the
    // call has drawn (and memoized) before it throws.
    const counter = { reads: 0, limit: Infinity };
    const ratings = a.ctx.ratings as NonNullable<TimelineCtx["ratings"]>;
    const spy = new Proxy(ratings, {
      get(target, key, receiver): unknown {
        if (++counter.reads > counter.limit) throw new Error("boom");
        return Reflect.get(target, key, receiver) as unknown;
      },
    });
    timeline(a.input, templates, { ...a.ctx, ratings: spy });
    const total = counter.reads;
    expect(total, "the call reads ratings").toBeGreaterThan(50);
    counter.reads = 0;
    counter.limit = Math.floor(total * 0.6);
    expect(() => timeline(a.input, templates, { ...a.ctx, ratings: spy })).toThrow("boom");
    // Other ids, so a spread or route kept by the failed call would show.
    expect(here(b)).toEqual(await fresh(b));
    expect(here(a)).toEqual(await fresh(a));
  });

  it("an input that throws before any drawing leaves nothing for the next", async () => {
    const b = CONFIGS[7] as Config;
    expect(() => timeline(inputOf(null as unknown as PlayEvent), templates, b.ctx)).toThrow();
    expect(here(b)).toEqual(await fresh(b));
  });
});
