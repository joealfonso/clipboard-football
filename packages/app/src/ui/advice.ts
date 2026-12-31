// The coordinators' reasons as sentences (docs/specs/m3-calling-screen-playbook-and-routes.md, FS6 to
// FS8). The worker sends a template id and typed parts, never a sentence. The UI thread can't load the
// sim, so this is its own renderer: `fullReason` is held equal to the sim's `renderReason` by
// test/advice.test.ts. `homeReason` says the same for Home, where a share is a word and a gap has no
// number (FS6). `reasonProblem` is the check that comes before either. Pure.

import type { NamedPlayer, ReasonPart, ReasonsConfig, ReasonTemplate, ReasonText, Whose } from "@clipboard-football/shared";

const PLACEHOLDER = /\{([^{}]*)\}/g;
const PCT = 100;
const SECONDS_PER_MINUTE = 60;
const GAP_DIGITS = 2;

/** How often coaches do something, in words (designed): the least share for each word, highest first. */
export const SHARE_WORDS: readonly (readonly [number, string])[] = [
  [0.9, "nearly always"],
  [0.65, "usually"],
  [0.35, "often"],
  [0.1, "sometimes"],
  [0, "rarely"],
];

export function shareWord(share: number): string {
  return SHARE_WORDS.find(([least]) => share >= least)?.[1] ?? "rarely";
}

const DO_THIS = "Coaches {share} do this here.";
const EVEN = "Worth about the same as {rival}.";
const STYLE = "{coach} {lean}.";
const CHART = "The late-game chart says so, {margin} with {clock} left in the game.";

/** Home's own words for the templates that quote a share or a gap. Every other template reads as shipped. */
export const HOME_TEMPLATES: Readonly<Partial<Record<ReasonTemplate, string>>> = {
  "decision.common": DO_THIS,
  "decision.only": DO_THIS,
  "decision.value": `Worth {gap}. ${DO_THIS}`,
  "decision.style": `${STYLE} ${DO_THIS}`,
  "decision.chart": `${CHART} ${DO_THIS}`,
  "decision.commonEven": `${DO_THIS} ${EVEN}`,
  "decision.valueEven": `${EVEN} ${DO_THIS}`,
  "decision.styleEven": `${STYLE} ${DO_THIS} ${EVEN}`,
  "decision.chartEven": `${CHART} ${DO_THIS} ${EVEN}`,
  "clock.kneelShare": "Coaches {share} kneel here.",
  "clock.spike": "The clock is running. Coaches {share} spike it here.",
  "clock.timeout": "Coaches {share} take a timeout here.",
};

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

type PartWords = (p: ReasonPart, words: ReasonsConfig["words"]) => string;

const fullPart: PartWords = (p, words) => {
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
};

const homePart: PartWords = (p, words) => (p.type === "share" ? shareWord(p.value) : p.type === "gap" ? `${p.points < 0 ? "less" : "more"} than ${p.label}` : fullPart(p, words));

function render(template: string, reason: ReasonText, words: ReasonsConfig["words"], partWords: PartWords): string {
  const line = template.replace(PLACEHOLDER, (_all, name: string) => {
    const part = reason.parts[name];
    if (part === undefined) throw new RangeError(`${reason.template} has nothing for {${name}}`);
    return partWords(part, words);
  });
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** The shipped sentence with its numbers, for the Why sheet. Throws when a placeholder has no part. */
export function fullReason(reason: ReasonText, reasons: ReasonsConfig): string {
  return render(reasons.templates[reason.template], reason, reasons.words, fullPart);
}

/** The sentence for Home: no percentage, no expected points. Throws when a placeholder has no part. */
export function homeReason(reason: ReasonText, reasons: ReasonsConfig): string {
  return render(HOME_TEMPLATES[reason.template] ?? reasons.templates[reason.template], reason, reasons.words, homePart);
}

/** What a reason's parts are checked against. */
export interface ReasonFacts {
  readonly reasons: ReasonsConfig;
  /** Both rosters, from the side being advised. */
  readonly rosters: Readonly<Record<Whose, readonly Pick<NamedPlayer, "id" | "name" | "number">[]>>;
  /** Who is speaking. */
  readonly coach: { readonly name: string };
}

const isWord = (x: unknown): boolean => typeof x === "string" && x.trim() !== "";
/** Whether a part names a player on one of the two sides. */
const hasPlayer = ({ player }: { readonly player?: { readonly side?: unknown } | null }): boolean => player?.side === "mine" || player?.side === "theirs";

/** Whether a part has everything its words need. The types say so; a reply from the worker can still lack it. */
function readable(p: ReasonPart | null, words: ReasonsConfig["words"]): p is ReasonPart {
  switch (p?.type) {
    case "label":
      return isWord(p.label);
    case "player":
      return hasPlayer(p);
    case "rating":
      return hasPlayer(p) && isWord(p.label) && Number.isFinite(p.value);
    case "positions": {
      const { side, positions } = p as Partial<typeof p>;
      return side !== undefined && positions !== undefined && isWord(words.possessive[side]) && positions.length > 0 && positions.every((x) => isWord(words.positions[x]));
    }
    case "count":
    case "about":
    case "share":
    case "margin":
      return Number.isFinite(p.value);
    case "gap":
      return isWord(p.label) && Number.isFinite(p.points);
    case "clock":
      return Number.isFinite(p.seconds);
    default:
      return false;
  }
}

function partProblem(name: string, p: ReasonPart | null, facts: ReasonFacts): string | null {
  if (!readable(p, facts.reasons.words)) return `{${name}} can't be read`;
  // {coach} is always the coordinator giving the advice.
  if (p.type === "label") return name === "coach" && p.label !== facts.coach.name ? `${p.label} isn't the coordinator speaking` : null;
  if (p.type !== "player" && p.type !== "rating") return null;
  const man = facts.rosters[p.player.side].find((x) => x.id === p.player.id);
  return man === undefined || man.name !== p.player.name || man.number !== p.player.number ? `#${p.player.number} ${p.player.name} isn't on that roster` : null;
}

/** Why a reason must not be shown (an unknown template, a part that is missing or can't be read, a man on neither roster), or null when it may be. */
export function reasonProblem(reason: ReasonText, facts: ReasonFacts): string | null {
  const template = (facts.reasons.templates as Readonly<Record<string, string | undefined>>)[reason.template];
  if (template === undefined) return `no template ${reason.template}`;
  const parts = (reason as Partial<ReasonText>).parts ?? {};
  for (const [, name] of template.matchAll(PLACEHOLDER)) {
    const part = parts[name as string];
    if (part === undefined) return `${reason.template} has nothing for {${name}}`;
    const problem = partProblem(name as string, part, facts);
    if (problem !== null) return problem;
  }
  return null;
}
