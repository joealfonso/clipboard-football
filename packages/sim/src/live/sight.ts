// What the built-in AI reads, for one player at one tick: the fields of a PlayerView its decisions
// use, and nothing else (no Rng, no ratings, no future state). It is filled in one of two ways: from
// the world, for the AI's own players (no view is built; Joseph's ruling 2026-12-25), or from a
// PlayerView, when the AI is used as an outside controller. Both feed the same decisions (ai.ts).
//
// The buffers are the sight's own: the tick's positions are copied in once for all 22 players, so
// nothing the AI could do here reaches the world.

import type { LiveHandoffSpot, LiveSide, PlayerId, PlayerView, SeenPlayer } from "./types";
import type { World } from "./world";

interface Numbers {
  readonly length: number;
  readonly [i: number]: number;
}

/** The AI's reading of the field. Players are named by index; -1 is nobody. */
export interface Sight {
  readonly n: number;
  readonly tick: number;
  readonly tickMs: number;
  // Every player on the field, by index.
  readonly ids: readonly PlayerId[];
  readonly side: readonly LiveSide[];
  readonly position: readonly string[];
  readonly x: Numbers;
  readonly y: Numbers;
  readonly vx: Numbers;
  readonly vy: Numbers;
  /** 1 when locked in a block. */
  readonly engaged: Numbers;
  // The ball, the call and the field.
  readonly carrier: number;
  readonly handoffTick: number | null;
  readonly handoff: LiveHandoffSpot;
  readonly toGainY: number;
  readonly sidelineX: number;
  // The player deciding, as in PlayerView.self and PlayerView.assignment.
  readonly me: number;
  readonly mySide: LiveSide;
  readonly myPosition: string;
  readonly myX: number;
  readonly myY: number;
  readonly myHx: number;
  readonly myHy: number;
  readonly hasBall: boolean;
  readonly reactionMs: number;
  /** Ticks until he can cut, or engage, again; 0 or less is now. */
  readonly cutWait: number;
  readonly engageWait: number;
  readonly engagedWith: number;
  readonly target: number;
  readonly then: number;
}

type Buffers = "x" | "y" | "vx" | "vy" | "engaged";
/** The filling side of a Sight. */
type OpenSight = { -readonly [K in Exclude<keyof Sight, Buffers>]: Sight[K] } & { readonly [K in Buffers]: Float64Array };

function openSight(ids: readonly PlayerId[], side: readonly LiveSide[], position: readonly string[], handoff: LiveHandoffSpot): OpenSight {
  const n = ids.length;
  const f64 = (): Float64Array => new Float64Array(n);
  return {
    n, tick: 0, tickMs: 0, ids, side, position, x: f64(), y: f64(), vx: f64(), vy: f64(), engaged: f64(),
    carrier: -1, handoffTick: null, handoff, toGainY: 0, sidelineX: 0,
    me: 0, mySide: "O", myPosition: "", myX: 0, myY: 0, myHx: 0, myHy: 0, hasBall: false, reactionMs: 0, cutWait: 0, engageWait: 0, engagedWith: -1, target: -1, then: -1,
  };
}

/** The AI's sight of one play's world: look() once a tick, before any as(i) of that tick. */
export interface WorldSight {
  look(): void;
  /** The sight as player i has it; good until the next call. */
  as(i: number): Sight;
}

export function sightOfWorld(w: World): WorldSight {
  const s = openSight([...w.ids], [...w.side], [...w.position], w.handoff);
  s.tickMs = w.tickMs;
  s.toGainY = Math.min(w.input.distance, w.goalLineY);
  s.sidelineX = w.sidelineX;
  // The assignments never change during a play, so their players are found once.
  const indexOf = (id: PlayerId | null): number => (id === null ? -1 : (w.index.get(id) ?? -1));
  const target = w.assignment.map((a) => indexOf(a.target));
  const then = w.assignment.map((a) => indexOf(a.then));
  return {
    look() {
      s.tick = w.tick;
      s.carrier = w.carrier;
      s.handoffTick = w.handoffTick;
      for (let i = 0; i < w.n; i++) {
        s.x[i] = w.x[i] as number;
        s.y[i] = w.y[i] as number;
        s.vx[i] = w.vx[i] as number;
        s.vy[i] = w.vy[i] as number;
        s.engaged[i] = (w.engagedTo[i] as number) >= 0 || (w.blockA[i] as number) >= 0 ? 1 : 0;
      }
    },
    as(i) {
      const next = w.tick + 1;
      const offense = w.side[i] === "O";
      const ball = i === w.carrier;
      s.me = i;
      s.mySide = w.side[i] as LiveSide;
      s.myPosition = w.position[i] as string;
      s.myX = w.x[i] as number;
      s.myY = w.y[i] as number;
      s.myHx = w.hx[i] as number;
      s.myHy = w.hy[i] as number;
      s.hasBall = ball;
      s.reactionMs = w.reactionMs[i] as number;
      s.cutWait = ball ? (w.cutUntil[i] as number) - next : 0;
      s.engageWait = offense && !ball ? (w.stunUntil[i] as number) - next : 0;
      s.engagedWith = (offense ? w.engagedTo[i] : w.blockA[i]) as number;
      s.target = target[i] as number;
      s.then = then[i] as number;
      return s;
    },
  };
}

/** The same reading, taken from a PlayerView. */
export function sightOfView(view: PlayerView): Sight {
  const { self, players, ball, assignment } = view;
  const s = openSight(players.map((p) => p.id), players.map((p) => p.side), players.map((p) => p.position), view.handoff);
  players.forEach((p: SeenPlayer, i) => {
    s.x[i] = p.x;
    s.y[i] = p.y;
    s.vx[i] = p.vx;
    s.vy[i] = p.vy;
    s.engaged[i] = p.engaged ? 1 : 0;
  });
  const indexOf = (id: PlayerId | null): number => (id === null ? -1 : s.ids.indexOf(id));
  s.tick = view.tick;
  s.tickMs = view.tickMs;
  s.carrier = indexOf(ball.carrierId);
  s.handoffTick = ball.handoffTick;
  s.toGainY = view.toGainY;
  s.sidelineX = view.sidelineX;
  s.me = self.index;
  s.mySide = self.side;
  s.myPosition = self.position;
  s.myX = self.x;
  s.myY = self.y;
  s.myHx = self.hx;
  s.myHy = self.hy;
  s.hasBall = self.hasBall;
  s.reactionMs = self.reactionMs;
  s.cutWait = self.cooldowns.cut ?? 0;
  s.engageWait = self.cooldowns.engage ?? 0;
  s.engagedWith = indexOf(self.engagedWith);
  s.target = indexOf(assignment.target);
  s.then = indexOf(assignment.then);
  return s;
}
