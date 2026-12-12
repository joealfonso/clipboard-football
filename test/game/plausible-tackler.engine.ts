// Where the engine thinks everyone lines up and the ball goes: the keys docs/specs/
// m2-plausible-tackler.md adds to data/engine/participants.json, read raw (never through the engine)
// so plausible-tackler.alignment.test.ts and the 1.5 gate compare the shipped file with
// templates.json. A key that is missing reads as undefined, never as a default.

import { readFileSync } from "node:fs";
import { join } from "node:path";

type Xs = Readonly<Record<string, number>>;
type Units = Readonly<Record<string, Xs>>;
export interface EngineTables {
  readonly returnUnits: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly receivingUnit: Readonly<Record<string, string>>;
  readonly roles: Readonly<Record<string, { readonly byLeaf?: Readonly<Record<string, Readonly<Record<string, number>>>> }>>;
  readonly alignment?: { readonly offense?: Units; readonly kick?: Units; readonly defense?: Units; readonly presetAlignment?: Units; readonly returnUnits?: Units };
  readonly ballPoint?: {
    readonly strong?: Readonly<Record<string, number>>;
    readonly run?: Xs;
    readonly qbRun?: number;
    readonly scramble?: number;
    readonly interception?: number;
    readonly kickoff?: number;
    readonly punt?: number;
    readonly completion?: Readonly<Record<string, Units>>;
  };
}

export const engine = JSON.parse(readFileSync(join(import.meta.dirname, "../../data/engine/participants.json"), "utf8")) as EngineTables;

/** The engine's ball x on a completion, by formation, pass leaf and target slot. */
export const engineBallX = (formation: string, leaf: string, slot: string): number | undefined => engine.ballPoint?.completion?.[formation]?.[leaf]?.[slot];
