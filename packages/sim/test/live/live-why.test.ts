// Live play spike, milestone 4 trial: the why line's rule (docs/DECISIONS.md, "Milestone 4: three
// trial changes approved for the re-tune"): an offensive event is worth the yards to the next
// offensive event or the whistle, a defensive one the yards short of par, a beaten block only for the
// man who made the stop; endings are always told. And Dime Cover 0 Blitz's front as a light box.

import { describe, expect, it } from "vitest";
import { decisiveEvent, renderWhy, runLiveInsideRun, type LiveEvent, type LiveEventType } from "../../src/live/index";
import { Rng } from "../../src/rng";
import { fixedInput, loadLiveData } from "./support";

const data = loadLiveData();
const why = data.why;
const names = new Map([["rb", "Rex"], ["dl", "Dee"], ["lb", "Lou"], ["ol", "Ox"]]);

/** A play's events from [type, progress, defender], with swings filled in to the whistle as run.ts does. */
function play(end: number, ...list: readonly (readonly [LiveEventType, number, string?])[]): LiveEvent[] {
  return list.map(([type, progress, other], k) => ({
    type, tick: k + 1, carrier: "rb", other: other ?? null, blocker: type === "blockBeaten" ? "ol" : null, lane: type === "holeOpened" ? "aLeft" : type === "bounce" ? "bounce" : null,
    progress, swing: (list[k + 1]?.[1] ?? end) - progress,
  }));
}
const line = (end: number, events: readonly LiveEvent[]): string => renderWhy(why, events, Math.floor(end + 0.5), names);

describe("the decisive event goes to the side that won the play", () => {
  it("par is 4", () => expect(why.par).toBe(4));

  it("a beaten block does not open the line on a long run, and does not end the offense's event before it", () => {
    const e = play(12, ["holeOpened", 0], ["blockBeaten", 1, "dl"], ["cut", 9, "lb"], ["tackle", 12, "dl"]);
    // The hole is worth 9 (to the cut), the cut 3. By swing alone the beaten block had 8 and the hole 1.
    expect(decisiveEvent(why, e)).toBe(e[0]);
    expect(line(12, e)).toBe("Rex hit the hole at the left A gap.");
  });

  it("the offense's last event is worth the yards to the whistle", () => {
    const e = play(12, ["holeOpened", 0], ["missedTackle", 2, "lb"], ["blockBeaten", 3, "dl"], ["tackle", 12, "dl"]);
    expect(decisiveEvent(why, e)).toBe(e[1]);
  });

  it("the defense's event is worth the yards short of par, and beats a smaller offensive one", () => {
    const short = play(1, ["holeOpened", 0], ["tackle", 1, "lb"]);
    expect(decisiveEvent(why, short)).toBe(short[1]);
    expect(line(1, short)).toBe("Lou brought Rex down after 1 yard.");
    // At 3 yards the hole is worth 3 and the stop 1.
    const near = play(3, ["holeOpened", 0], ["tackle", 3, "lb"]);
    expect(decisiveEvent(why, near)).toBe(near[0]);
  });

  it("a beaten block counts only for the man who made the stop", () => {
    const his = play(1, ["blockBeaten", 0, "dl"], ["tackle", 1, "dl"]);
    expect(line(1, his)).toBe("Dee beat Ox's block.");
    const other = play(1, ["blockBeaten", 0, "dl"], ["tackle", 1, "lb"]);
    expect(line(1, other)).toBe("Lou brought Rex down after 1 yard.");
    expect(decisiveEvent(why, play(1, ["blockBeaten", 0, "dl"]))).toBeNull();
  });

  it("equal worth goes by why.json's order", () => {
    const e = play(2, ["holeOpened", 0], ["tackle", 2, "lb"]);
    expect(decisiveEvent(why, e)?.type).toBe("holeOpened");
    expect(decisiveEvent({ ...why, order: ["tackle", "holeOpened"] }, e)?.type).toBe("tackle");
  });

  it("par comes from why.json", () => {
    const e = play(3, ["holeOpened", 0], ["tackle", 3, "lb"]);
    expect(decisiveEvent({ ...why, par: 7 }, e)?.type).toBe("tackle");
  });
});

describe("a play where no event is worth anything", () => {
  it("at par or better with no offensive event: the stop, with its yards, never a cause", () => {
    expect(line(4, play(4, ["blockBeaten", 1, "dl"], ["tackle", 4, "dl"]))).toBe("Dee brought Rex down after 4 yards.");
  });

  it("an offensive event that gained nothing is not credited", () => {
    const e = play(5, ["brokenTackle", 5, "dl"], ["tackle", 5, "lb"]);
    expect(decisiveEvent(why, e)?.type).toBe("tackle");
  });

  it("no event at all: only the gain", () => {
    expect(line(5, play(5, ["handoff", -4]))).toBe("Gain of 5 yards.");
    expect(line(5, [])).toBe("Gain of 5 yards.");
  });
});

describe("endings are always told", () => {
  it("a short touchdown is not short of par, so no defender gets it", () => {
    expect(line(2, play(2, ["blockBeaten", 0, "dl"], ["touchdown", 2]))).toBe("Rex ran 2 yards for the touchdown.");
    expect(line(2, play(2, ["holeOpened", 0], ["blockBeaten", 1, "dl"], ["touchdown", 2]))).toBe("Rex hit the hole at the left A gap. Rex ran 2 yards for the touchdown.");
  });

  it("a fumble is the defense's on a short run, and told after a long one", () => {
    expect(line(1, play(1, ["holeOpened", 0], ["fumble", 1, "lb"]))).toBe("Rex fumbled on Lou's hit after 1 yard.");
    expect(line(9, play(9, ["holeOpened", 0], ["fumble", 9, "lb"]))).toBe("Rex hit the hole at the left A gap. Rex fumbled on Lou's hit after 9 yards.");
    expect(line(9, play(9, ["fumble", 9, "lb"]))).toBe("Rex fumbled on Lou's hit after 9 yards.");
  });

  it("a safety beats the tackle that made it", () => {
    expect(line(-3, play(-3, ["tackle", -3, "lb"], ["safety", -3, "lb"]))).toBe("The play ended with Rex in his own end zone: safety.");
  });

  it("out of bounds is nobody's win: told after the offense's event, or alone", () => {
    expect(line(3, play(3, ["bounce", 0], ["outOfBounds", 3]))).toBe("Rex bounced it outside. Rex gained 3 yards and went out of bounds.");
    expect(line(3, play(3, ["outOfBounds", 3]))).toBe("Rex gained 3 yards and went out of bounds.");
  });

  it("over 6,000 plays, half from the 4: every ending is told, and a defender leads only short of par or when nothing was worth more", () => {
    const say: readonly (readonly [LiveEventType, RegExp])[] = [["touchdown", /touchdown/], ["safety", /safety/], ["fumble", /fumbled/], ["outOfBounds", /out of bounds/]];
    const offense: readonly LiveEventType[] = ["holeOpened", "bounce", "cut", "brokenTackle", "missedTackle"];
    let endings = 0;
    for (let k = 0; k < 6000; k++) {
      const input = { ...fixedInput(k, 120000), ...(k % 2 === 0 ? { yardLine100: 4, distance: 4 } : {}) };
      const r = runLiveInsideRun(input, Rng.fromSeed(input.seed), data, undefined, { record: false });
      for (const [type, re] of say) {
        if (!r.events.some((e) => e.type === type)) continue;
        endings++;
        expect(r.why, `play ${k}`).toMatch(re);
      }
      const lead = decisiveEvent(why, r.events);
      if (lead?.type === "blockBeaten") {
        expect(r.yards, `play ${k}: ${r.why}`).toBeLessThan(why.par);
        expect(r.events.some((e) => (e.type === "tackle" || e.type === "fumble") && e.other === lead.other), `play ${k}: ${r.why}`).toBe(true);
      }
      if (lead?.type === "tackle" && r.yards >= why.par) expect(r.events.every((e) => !offense.includes(e.type) || r.progress - e.progress <= 1e-9), `play ${k}: ${r.why}`).toBe(true);
    }
    expect(endings).toBeGreaterThan(100);
  }, 120000);
});

describe("Dime Cover 0 Blitz is a light box that still shows blitz", () => {
  const front = data.fronts.presets["dimeCover0Blitz"] as (typeof data.fronts.presets)[string];

  it("6 in the box, one fewer than Base Cover 3, and nobody deep", () => {
    expect(front.box).toBe(6);
    expect(front.box).toBeLessThan(data.fronts.presets["baseCover3"]?.box as number);
    const boxDepth = data.insideRun.box.depthYards;
    for (const [slot, p] of Object.entries(front.spots)) expect(p.y, slot).toBeLessThanOrEqual(boxDepth);
    expect(front.spots["LB1"]?.y).toBeLessThan(data.fronts.presets["dimeCover4"]?.spots["LB1"]?.y as number);
  });

  // K8 itself (stuffs too) needs scripts/live/ratings.ts's 50,482 situations.
  it("over the same 3,000 plays it gives up more runs of 4 to 19 than Base Cover 3", () => {
    const share = (preset: string): number => {
      let n = 0;
      for (let k = 0; k < 3000; k++) {
        const input = { ...fixedInput(k, 130000), yardLine100: 60, preset };
        const y = runLiveInsideRun(input, Rng.fromSeed(input.seed), data, undefined, { record: false }).yards;
        if (y >= 4 && y <= 19) n++;
      }
      return n / 3000;
    };
    expect(share("dimeCover0Blitz") - share("baseCover3")).toBeGreaterThan(0.03);
  }, 60000);
});
