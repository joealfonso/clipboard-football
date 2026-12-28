// The animation speeds (docs/specs/m3-sim-through-and-speed.md): the steps are data
// (data/ui/motion.json playSpeeds.steps), "skip" comes after the last. Pure.

import type { SpeedSetting } from "./screens";

/** Every speed in the order S goes through them: the steps, then skip. */
export function speedOrder(steps: readonly number[]): SpeedSetting[] {
  return [...steps.map((k): SpeedSetting => `${k}x`), "skip"];
}

/** The speed after `current`, back to the first after skip. */
export function nextSpeed(current: SpeedSetting, steps: readonly number[]): SpeedSetting {
  const order = speedOrder(steps);
  return order[(order.indexOf(current) + 1) % order.length] as SpeedSetting;
}

/** A stored speed as the data allows it: one that isn't a step reads as 1x. */
export function knownSpeed(stored: SpeedSetting, steps: readonly number[]): SpeedSetting {
  return speedOrder(steps).includes(stored) ? stored : "1x";
}

/** Timeline ms per wall ms at a speed. Skip has no rate of its own: what still runs on it (a replay) runs at 1x. */
export function speedFactor(speed: SpeedSetting): number {
  return speed === "skip" ? 1 : Number.parseFloat(speed);
}

/** Game pace's line for Animation speed, naming the steps the data has. */
export function speedDescription(steps: readonly number[]): string {
  return `How fast plays run: ${steps.map((k) => `${k}x`).join(", ")}, or skip to the result. S changes it during a play.`;
}
