// The game kit a franchise plays with (M4 milestone A): the same data and engine as quick play, with
// the franchise's own standout centering (data/franchise/pool.json). The best receiver takes the first
// slot on a drafted team, so an elite player is the target more often than in quick play. The
// centering goes into a copy of the data the kit is made from: no engine file changes, and quick
// play keeps its own.
//
// In a franchise with everything on, roster-play.json's `credit` also replaces the rating tilts that
// name the sacker and the interceptor. The star's credit weight sits on top of the tilt, and over a
// season the two gave the best men too many of their team's sacks and picks. They name players only:
// no outcome changes.
//
// Milestone H: the kit is built from the franchise's stored settings (standout plays and close
// calls), so every game of a franchise, the user's included, plays under one kit (E6). play.ts
// builds it from the state for every season, playoff and session call; pass `state.settings`
// here to get the same kit. One kit per data bundle and set of switches is kept, so repeated
// calls return the same object (and the title game's neutral copy, playoffs.ts, is made once).
// The coach styles switch is no part of the kit: it decides the coaches, which games.ts gameSetup reads.
// The playbook switch is stored but not read: play designs are not built.

import type { Distributions } from "../../../shared/src/engine";
import type { FranchiseData, FranchiseSettings } from "../../../shared/src/franchise";
import { prepareGame } from "../loop/play";
import type { GameKit } from "../loop/play";

/** `training`: the franchise trains players (M5), so standouts are centered by training.json in place of pool.json, or by roster-play.json when every `roster` switch is on too. */
export type KitSettings = Partial<Pick<FranchiseSettings, "standouts" | "closeCalls" | "roster">> & { readonly training?: boolean };

/** Which file's standout centering a franchise plays with (milestone E's table). Part of the kit's cache key. */
function centeringSet(settings: KitSettings, data: FranchiseData): "pool" | "training" | "rosterPlay" {
  if (settings.training !== true) return "pool";
  const { roster } = settings;
  return roster?.depth === true && roster.rotation && roster.injuries && data.rosterPlay !== undefined ? "rosterPlay" : "training";
}

/** Shifts every position/rating league mean to `center` in a fresh copy of `distributions`. */
function centeredDistributions(distributions: Distributions, center: number): Distributions {
  const ratings: Record<string, Record<string, { readonly source: "measured" | "designed"; readonly mean: number; readonly p10: number; readonly p50: number; readonly p90: number }>> = {};
  for (const [pos, rs] of Object.entries(distributions.ratings)) {
    ratings[pos] = Object.fromEntries(Object.entries(rs).map(([r, v]) => [r, { ...v, mean: center }]));
  }
  return { ...distributions, ratings };
}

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
  const set = centeringSet(settings, data);
  const key = `${String(standouts)}/${String(closeCalls)}/${set}`;
  let kit = byKey.get(key);
  if (kit === undefined) {
    const credit = set === "rosterPlay" ? data.rosterPlay?.credit : undefined;
    const coefs: Readonly<Record<string, number>> = credit === undefined ? {} : { sacker: credit.sackerTilt, interceptor: credit.interceptorTilt };
    const proCenter = data.pool.proLeague?.leagueCenter;
    const participants = {
      ...engine.participants,
      ...(proCenter === undefined ? {} : { center: proCenter }),
      ...(credit === undefined ? {} : { tilts: engine.participants.tilts.map((t) => ({ ...t, coef: coefs[t.role] ?? t.coef })) }),
    };
    const distributions = proCenter === undefined ? engine.distributions : centeredDistributions(engine.distributions, proCenter);
    kit = prepareGame({ ...data.game, engine: { ...engine, distributions, participants, standouts: { ...engine.standouts, centering: (data[set] ?? data.pool).standoutCentering } } }, { standouts, closeCalls });
    byKey.set(key, kit);
  }
  return kit;
}
