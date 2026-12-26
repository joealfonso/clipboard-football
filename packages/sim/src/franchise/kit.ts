// The game kit a franchise plays with (M4 milestone A): the same data and engine as quick play, with
// the franchise's own standout centering (data/franchise/pool.json). The best receiver takes the first
// slot on a drafted team, so an elite player is the target more often than in quick play. The
// centering goes into a copy of the data the kit is made from: no engine file changes, and quick
// play keeps its own.
//
// Milestone H: the kit is built from the franchise's stored settings (standout plays and close
// calls), so every game of a franchise, the user's included, plays under one kit (E6). play.ts
// builds it from the state for every season, playoff and session call; pass `state.settings`
// here to get the same kit. One kit per data bundle and set of switches is kept, so repeated
// calls return the same object (and the title game's neutral copy, playoffs.ts, is made once).
// The M3 switches (playbook, coach styles) are stored but not read: M3 is not built.

import type { FranchiseData, FranchiseSettings } from "../../../shared/src/franchise";
import { prepareGame } from "../loop/play";
import type { GameKit } from "../loop/play";

/** `training`: the franchise trains players (M5), so standouts are centered by training.json in place of pool.json. */
export type KitSettings = Partial<Pick<FranchiseSettings, "standouts" | "closeCalls">> & { readonly training?: boolean };

const kits = new WeakMap<FranchiseData, Map<string, GameKit>>();

export function franchiseKit(data: FranchiseData, settings: KitSettings = {}): GameKit {
  const { engine } = data.game;
  const standouts = settings.standouts ?? engine.standouts.enabled;
  const closeCalls = settings.closeCalls ?? data.game.challengePolicy.enabled;
  let byKey = kits.get(data);
  if (byKey === undefined) {
    byKey = new Map();
    kits.set(data, byKey);
  }
  // MILESTONE E (docs/specs/m5-rosters-systems.md): a third set, roster-play.json's, goes here for a franchise with every M5
  // switch on. Until it is tuned such a franchise plays with training.json's. stateKit (play.ts) passes the switches; the key must name the set.
  const training = settings.training === true;
  const key = `${String(standouts)}/${String(closeCalls)}/${String(training)}`;
  let kit = byKey.get(key);
  if (kit === undefined) {
    kit = prepareGame({ ...data.game, engine: { ...engine, standouts: { ...engine.standouts, centering: (training ? data.training : data.pool).standoutCentering } } }, { standouts, closeCalls });
    byKey.set(key, kit);
  }
  return kit;
}
