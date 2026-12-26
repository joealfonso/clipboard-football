// The deep pass's why line, from the play's events only: how the throw came about (a beaten block, a
// checkdown), what happened to the ball, then how a catch ended. A name is only ever one an event
// carries, and a template slot with no value throws.

import type { PlayerId } from "../types";
import { wholeYards } from "../why";
import { LiveError } from "../world";
import type { LivePassRun, PassEvent, PassWhy } from "./types";

export type PassFacts = Pick<LivePassRun, "outcome" | "endState" | "yards" | "airYards" | "hurried">;

export function passWhy(why: PassWhy, events: readonly PassEvent[], play: PassFacts, names: ReadonlyMap<PlayerId, string>): string {
  const name = (id: PlayerId | null | undefined): string | undefined => (id === null || id === undefined ? undefined : names.get(id));
  const count = (v: number): string => `${Math.abs(v)} ${Math.abs(v) === 1 ? why.units.one : why.units.many}`;
  const fill = (template: string, slots: Readonly<Record<string, string | undefined>>): string =>
    template.replace(/\{(\w+)\}/g, (_, slot: string) => {
      const v = slots[slot];
      if (v === undefined) throw new LiveError("badWhy", `deep pass why template "${template}" has no value for {${slot}}`);
      return v;
    });
  const first = (type: PassEvent["type"]): PassEvent | undefined => events.find((e) => e.type === type);
  const last = (type: PassEvent["type"]): PassEvent | undefined => [...events].reverse().find((e) => e.type === type);

  const pressure = first("pressure");
  const thrown = first("throw");
  const sack = first("sack");
  if (sack !== undefined) {
    const slots = { rusher: name(sack.other), blocker: name(sack.blocker), passer: name(sack.carrier), yards: count(play.yards) };
    const line = fill(sack.blocker === null ? why.sack : why.sackBeat, slots);
    return first("fumble") === undefined ? line : `${line} ${why.sackFumble}`;
  }
  const away = first("throwaway");
  if (away !== undefined) return play.hurried && pressure !== undefined ? fill(why.awayPressure, { rusher: name(pressure.other), passer: name(away.carrier) }) : fill(why.away, { passer: name(away.carrier) });
  if (thrown === undefined) return fill(why.plain, { gain: count(play.yards) });

  const passer = name(thrown.carrier);
  const parts: string[] = [];
  const hurry = play.hurried && pressure !== undefined ? fill(pressure.blocker === null ? why.hurriedFree : why.hurried, { rusher: name(pressure.other), blocker: name(pressure.blocker) }) : null;
  const caught = first("catch");
  if (hurry !== null) parts.push(hurry);
  if (thrown.kind === "outlet") parts.push(fill(hurry === null ? why.outlet : why.outletHurried, { passer, receiver: name(thrown.other) }));
  else if (caught !== undefined) {
    const gap = caught.yards ?? 0;
    const slots = { receiver: name(caught.carrier), defender: name(caught.other), gap: count(wholeYards(gap)), air: count(play.airYards ?? 0) };
    parts.push(fill(caught.other === null || gap >= 8 ? why.catchAlone : gap >= why.clearYards && events.some((e) => e.type === "shook" && e.carrier === caught.carrier && e.other === caught.other) ? why.catchShook : gap >= why.clearYards ? why.catchClear : why.catchTight, slots));
  }
  const drop = first("drop");
  const broken = first("breakup");
  const picked = first("interception");
  const missed = first("missed");
  if (drop !== undefined) parts.push(fill(why.drop, { receiver: name(drop.carrier) }));
  if (broken !== undefined) parts.push(fill(why.breakup, { defender: name(broken.other), receiver: name(broken.carrier) }));
  if (picked !== undefined) {
    parts.push(fill(why.interception, { defender: name(picked.other), receiver: name(picked.carrier) }));
    if (play.endState === "touchdown") parts.push(why.returnTouchdown);
  }
  if (missed !== undefined) parts.push(fill(missed.kind === "long" ? why.long : missed.kind === "short" ? why.short : why.wide, { passer, receiver: name(missed.carrier), miss: count(Math.max(1, wholeYards(missed.yards ?? 0))) }));
  if (caught !== undefined) {
    const gain = play.yards < 0 ? `a loss of ${count(play.yards)}` : play.yards === 0 ? "no gain" : `a gain of ${count(play.yards)}`;
    const receiver = name(caught.carrier);
    const slip = [...events].reverse().find((e) => (e.type === "missedTackle" || e.type === "brokenTackle") && e.tick > caught.tick);
    if (slip !== undefined && play.yards - (play.airYards ?? 0) >= why.runYards) parts.push(fill(why.slipped, { tackler: name(slip.other) }));
    if (play.endState === "touchdown") parts.push(fill(why.gainTouchdown, { gain: count(play.yards) }));
    else if (play.endState === "outOfBounds") parts.push(fill(why.gainOut, { receiver, gain }));
    else if (first("fumble") !== undefined) parts.push(fill(why.gainFumble, { tackler: name(last("fumble")?.other), gain }));
    else if (last("tackle") !== undefined) parts.push(fill(why.gainTackle, { tackler: name(last("tackle")?.other), gain }));
    else parts.push(fill(why.plain, { gain: count(play.yards) }));
  }
  return parts.join(" ");
}
