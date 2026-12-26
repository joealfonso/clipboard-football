// Turns a template id and its typed parts into the line a player reads (M3 recommendations; the words
// are designed, data/recommend/reasons.json). The recommender itself only hands over the id and the
// parts (docs/specs/m3-m4-reconciliation.md CR4). The app renders with this after it has checked them.

import type { ReasonPart, ReasonsConfig, ReasonText } from "../../../shared/src/recommend";

const PLACEHOLDER = /\{([^{}]*)\}/g;
const PCT = 100;
const SECONDS_PER_MINUTE = 60;
const GAP_DIGITS = 2;

function listed(xs: readonly string[]): string {
  return xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

function sharePct(x: number): string {
  const pct = Math.round(x * PCT);
  if (pct === 0 && x > 0) return "under 1%";
  return pct === PCT && x < 1 ? "over 99%" : `${pct}%`;
}

function marginWords(x: number): string {
  return x === 0 ? "tied" : x > 0 ? `up ${x}` : `down ${-x}`;
}

function partText(p: ReasonPart, words: ReasonsConfig["words"]): string {
  switch (p.type) {
    case "label":
      return p.label;
    case "player":
      return `#${p.player.number} ${p.player.name}`;
    case "rating":
      return `#${p.player.number} ${p.player.name} (${p.label} ${p.value})`;
    case "positions":
      return `${words.possessive[p.side]} ${listed(p.positions.map((x) => words.positions[x]))}`;
    case "count":
      return String(p.value);
    case "about":
      return String(Math.round(p.value));
    case "share":
      return sharePct(p.value);
    case "gap":
      return `${Math.abs(p.points).toFixed(GAP_DIGITS)} expected points ${p.points < 0 ? "less" : "more"} than ${p.label}`;
    case "clock":
      return `${Math.floor(p.seconds / SECONDS_PER_MINUTE)}:${String(p.seconds % SECONDS_PER_MINUTE).padStart(2, "0")}`;
    case "margin":
      return marginWords(p.value);
  }
}

/** Whether a gap in expected points would read as 0.00. It gets a template of its own then. */
export function readsAsEven(points: number): boolean {
  return Number(Math.abs(points).toFixed(GAP_DIGITS)) === 0;
}

/** The finished line. Throws when the template has a placeholder with no part. */
export function renderReason(reason: ReasonText, reasons: ReasonsConfig): string {
  const line = reasons.templates[reason.template].replace(PLACEHOLDER, (_all, name: string) => {
    const part = reason.parts[name];
    if (part === undefined) throw new RangeError(`${reason.template} has nothing for {${name}}`);
    return partText(part, reasons.words);
  });
  return line.charAt(0).toUpperCase() + line.slice(1);
}
