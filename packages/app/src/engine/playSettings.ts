// The playable game's two kit switches, shared by the worker (session.ts) and the UI thread (a new
// franchise is created with the same settings quick play runs with: docs/specs/m4-franchise-screens.md F3).
// No imports: the UI thread may load this file.

/**
 * M2 F (lead's call): the playable game runs with standout plays, a centered designed layer that
 * F1 checked against the calibrated baseline (which has them off; data/engine/standouts.json).
 */
export const PLAY_STANDOUTS = true;

/**
 * M2 G (Joseph, 2026-11-14): the playable game plays close calls, challenges and reviews; the
 * calibrated baseline does not (data/game/challenge-policy.json enabled false). The save records it.
 */
export const PLAY_CLOSE_CALLS = true;
