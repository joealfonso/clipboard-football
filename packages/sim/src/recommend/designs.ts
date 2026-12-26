// Which play design stands for a recommended call (M3 recommendations D11). The recommender values the
// engine call and then names one design that makes it (docs/specs/m3-m4-reconciliation.md PR2). Tags and
// what they mean are the playbook's own (PR1). No Rng.

import { tagApplies } from "../../../shared/src/playbook";
import type { DefenseDesign, OffenseDesign, PlaybookConfig } from "../../../shared/src/playbook";
import type { RecommendedCall } from "../../../shared/src/recommend";
import type { Situation } from "../../../shared/src/types";

/** The designs the user can call. */
export interface DesignChoices {
  /** In catalog order. */
  readonly offense: readonly Pick<OffenseDesign, "id" | "formation" | "concept" | "tags">[];
  readonly defense: readonly Pick<DefenseDesign, "id" | "coverage" | "tags">[];
  readonly config: Pick<PlaybookConfig, "situations">;
  /** How often the user has called each design this game. A missing one is 0. */
  readonly called: Readonly<Record<string, number>>;
}

/** The design with the most tags that hold now, then the one called least this game, then catalog order. */
export function designFor(call: RecommendedCall, situation: Situation, designs: DesignChoices): string | null {
  const makes =
    call.side === "defense"
      ? designs.defense.filter((d) => d.coverage === call.call)
      : designs.offense.filter((d) => d.formation === call.formation && d.concept === (call.twoPointPlay ?? call.call));
  let best: { id: string; fits: number; called: number } | null = null;
  for (const d of makes) {
    const fits = d.tags.situations.filter((t) => tagApplies(t, situation, designs.config)).length;
    const called = designs.called[d.id] ?? 0;
    if (best === null || fits > best.fits || (fits === best.fits && called < best.called)) best = { id: d.id, fits, called };
  }
  return best?.id ?? null;
}
