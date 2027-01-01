// User-selectable draft themes (e.g. Strong O-Line, Fast WRs, Great Linebackers, Good Pass Defense).
// Pure data + scoring shared by the sim's user auto-pick/auto-draft and the draft room UI so the
// players highlighted as theme fits are driven by the exact same factors auto-pick uses.

import type { Position } from "./engine";
import type { DraftUse } from "./franchise";

export const DRAFT_THEME_IDS = [
  "strongOL",
  "fastWR",
  "greatLB",
  "passDefense",
  "passRush",
  "powerRun",
  "franchiseQB",
] as const;

export type DraftThemeId = (typeof DRAFT_THEME_IDS)[number];

export interface DraftTheme {
  readonly id: DraftThemeId;
  readonly label: string;
  readonly description: string;
  readonly positions: readonly Position[];
  /** Score bonus per position when filling a starting slot (scaled by depthScale for backups, 0 for extras). */
  readonly positionBoost: Readonly<Partial<Record<Position, number>>>;
  /** Weighted player ratings/skills that define the theme (re-normalized across traits the player has). */
  readonly traits: Readonly<Record<string, number>>;
  /** Extra score points scaled by (traitAvg - 72) / 20 when traitAvg > 72. */
  readonly traitWeight: number;
  /** Optional defining trait and minimum value required to count as a fit (e.g. speed for Fast WRs). */
  readonly primaryTrait?: string;
  readonly primaryMin?: number;
  /** Minimum weighted trait average for a player to be marked as a theme fit on the board. */
  readonly fitThreshold: number;
  /** Weighted trait average (and primaryTrait, when set) for a strong theme fit. */
  readonly strongThreshold: number;
  /** Multiplier on theme bonus for depth slots (0 = starter slots only, e.g. Franchise QB). */
  readonly depthScale: number;
}

export const DRAFT_THEMES: readonly DraftTheme[] = [
  {
    id: "strongOL",
    label: "Strong O-Line",
    description: "Prioritize elite offensive linemen with strength, pass block, and run block.",
    positions: ["OL"],
    positionBoost: { OL: 5 },
    traits: { strength: 0.45, passBlock: 0.3, runBlock: 0.25 },
    traitWeight: 6,
    fitThreshold: 78,
    strongThreshold: 86,
    depthScale: 0.6,
  },
  {
    id: "fastWR",
    label: "Fast WRs",
    description: "Prioritize burner wide receivers with top-end speed and route running.",
    positions: ["WR"],
    positionBoost: { WR: 4.5 },
    traits: { speed: 0.7, routeRunning: 0.2, agility: 0.1 },
    primaryTrait: "speed",
    primaryMin: 80,
    traitWeight: 7.5,
    fitThreshold: 78,
    strongThreshold: 86,
    depthScale: 0.6,
  },
  {
    id: "greatLB",
    label: "Great Linebackers",
    description: "Prioritize impact linebackers with tackling, coverage, and awareness.",
    positions: ["LB"],
    positionBoost: { LB: 5.5 },
    traits: { tackling: 0.4, coverage: 0.3, awareness: 0.2, speed: 0.1 },
    traitWeight: 6,
    fitThreshold: 76,
    strongThreshold: 84,
    depthScale: 0.6,
  },
  {
    id: "passDefense",
    label: "Good Pass Defense",
    description: "Lock down the air with cover corners and ball-hawking safeties.",
    positions: ["CB", "S"],
    positionBoost: { CB: 5, S: 5 },
    traits: { coverage: 0.45, ballSkills: 0.3, speed: 0.25 },
    traitWeight: 6,
    fitThreshold: 79,
    strongThreshold: 86,
    depthScale: 0.6,
  },
  {
    id: "passRush",
    label: "Pass Rush",
    description: "Disrupt the pocket with explosive defensive linemen.",
    positions: ["DL"],
    positionBoost: { DL: 5 },
    traits: { passRush: 0.55, strength: 0.25, speed: 0.2 },
    primaryTrait: "passRush",
    primaryMin: 77,
    traitWeight: 6,
    fitThreshold: 78,
    strongThreshold: 85,
    depthScale: 0.6,
  },
  {
    id: "powerRun",
    label: "Power Run",
    description: "Pound the ball with bruising backs, blocking tight ends, and road-grading linemen.",
    positions: ["RB", "OL", "TE"],
    positionBoost: { RB: 4.5, OL: 4, TE: 4 },
    traits: { runBlock: 0.4, strength: 0.35, elusiveness: 0.25 },
    traitWeight: 5.5,
    fitThreshold: 77,
    strongThreshold: 85,
    depthScale: 0.5,
  },
  {
    id: "franchiseQB",
    label: "Franchise QB",
    description: "Secure an elite starting quarterback early.",
    positions: ["QB"],
    positionBoost: { QB: 8 },
    traits: { accuracy: 0.45, throwPower: 0.35, awareness: 0.2 },
    traitWeight: 6,
    fitThreshold: 77,
    strongThreshold: 85,
    depthScale: 0,
  },
];

const BY_ID: Readonly<Record<DraftThemeId, DraftTheme>> = Object.fromEntries(DRAFT_THEMES.map((t) => [t.id, t])) as Record<DraftThemeId, DraftTheme>;

export function isDraftThemeId(v: unknown): v is DraftThemeId {
  return typeof v === "string" && Object.hasOwn(BY_ID, v);
}

export function draftThemeById(id: DraftThemeId): DraftTheme {
  return BY_ID[id];
}

/** Deduplicates and orders theme ids canonically, dropping unknown values. */
export function normalizeDraftThemes(ids: readonly string[] | undefined): DraftThemeId[] {
  if (ids === undefined || ids.length === 0) return [];
  const wanted = new Set<string>(ids);
  return DRAFT_THEME_IDS.filter((id) => wanted.has(id));
}

export interface ThemePlayer {
  readonly position: Position;
  readonly overall: number;
  readonly ratings?: Readonly<Record<string, number>> | undefined;
  readonly skills?: Readonly<Record<string, number>> | undefined;
}

/** Reads a base rating or position skill from a player, or undefined when absent. */
export function themePlayerStat(p: Pick<ThemePlayer, "ratings" | "skills">, key: string): number | undefined {
  const base = p.ratings?.[key];
  if (typeof base === "number") return base;
  const skill = p.skills?.[key];
  return typeof skill === "number" ? skill : undefined;
}

/** Weighted average of whichever of a theme's traits the player possesses (0..99), or null when none are present. */
export function themeTraitAverage(p: Pick<ThemePlayer, "ratings" | "skills">, theme: DraftTheme): number | null {
  let num = 0;
  let den = 0;
  for (const [key, weight] of Object.entries(theme.traits)) {
    const v = themePlayerStat(p, key);
    if (v === undefined) continue;
    num += v * weight;
    den += weight;
  }
  return den === 0 ? null : num / den;
}

/** Rating baseline (approximate league median) above which theme trait alignment adds score. */
const TRAIT_BASELINE = 72;
const TRAIT_SPAN = 20;

export interface ThemeScoreBonus {
  readonly bonus: number;
  readonly matchedTheme: DraftThemeId | null;
}

/**
 * Score bonus added to the user's auto-pick / auto-draft score for `p` given active themes and
 * how the roster would use him. Returns 0 when no themes are active, when the pick is an extra
 * past the target, or when the player fails a theme's primary trait floor (e.g. a slow WR for Fast WRs).
 */
export function draftThemeBonus(p: ThemePlayer, use: DraftUse, themes: readonly DraftThemeId[] | undefined): ThemeScoreBonus {
  if (themes === undefined || themes.length === 0 || use === "extra") return { bonus: 0, matchedTheme: null };
  let top = 0;
  let topId: DraftThemeId | null = null;
  let rest = 0;
  for (const id of themes) {
    const theme = BY_ID[id];
    if (theme === undefined || !theme.positions.includes(p.position)) continue;
    const scale = use === "starter" ? 1 : theme.depthScale;
    if (scale <= 0) continue;
    if (theme.primaryTrait !== undefined && theme.primaryMin !== undefined) {
      const pv = themePlayerStat(p, theme.primaryTrait);
      if (pv !== undefined && pv < theme.primaryMin) continue;
    }
    const traitAvg = themeTraitAverage(p, theme);
    const delta = traitAvg === null ? 0 : Math.max(0, (traitAvg - TRAIT_BASELINE) / TRAIT_SPAN);
    const raw = ((theme.positionBoost[p.position] ?? 0) + theme.traitWeight * delta) * scale;
    if (raw <= 0) continue;
    if (raw > top) {
      rest += top;
      top = raw;
      topId = id;
    } else {
      rest += raw;
    }
  }
  return { bonus: top + rest * 0.25, matchedTheme: topId };
}

export interface ThemeFitMatch {
  readonly themeId: DraftThemeId;
  readonly label: string;
  readonly strong: boolean;
  readonly traitAvg: number;
  /** Up to two defining traits on this player, e.g. [{ key: "speed", value: 95 }]. */
  readonly highlights: readonly { readonly key: string; readonly value: number }[];
}

export interface ThemeFitSummary {
  readonly matches: readonly ThemeFitMatch[];
  readonly strong: boolean;
  /** Sort score: matching players rank ahead of non-matching ones, ordered by strength of fit and overall. */
  readonly score: number;
}

/** Evaluates how well a player fits the currently selected draft themes for board badges, sorting, and detail text. */
export function evaluateThemeFit(p: ThemePlayer, themes: readonly DraftThemeId[] | undefined): ThemeFitSummary | null {
  if (themes === undefined || themes.length === 0) return null;
  const matches: ThemeFitMatch[] = [];
  let bestScore = 0;
  for (const id of themes) {
    const theme = BY_ID[id];
    if (theme === undefined || !theme.positions.includes(p.position)) continue;
    const traitAvg = themeTraitAverage(p, theme);
    if (traitAvg === null) continue;
    const primaryVal = theme.primaryTrait === undefined ? undefined : themePlayerStat(p, theme.primaryTrait);
    if (theme.primaryMin !== undefined && primaryVal !== undefined && primaryVal < theme.primaryMin) continue;
    if (traitAvg < theme.fitThreshold) continue;
    const strong = traitAvg >= theme.strongThreshold && (primaryVal === undefined || primaryVal >= theme.strongThreshold);
    const present = Object.entries(theme.traits)
      .map(([key, weight]) => ({ key, weight, value: themePlayerStat(p, key) }))
      .filter((x): x is { key: string; weight: number; value: number } => x.value !== undefined)
      .sort((a, b) => (a.key === theme.primaryTrait ? -1 : b.key === theme.primaryTrait ? 1 : b.weight - a.weight || b.value - a.value));
    matches.push({
      themeId: id,
      label: theme.label,
      strong,
      traitAvg,
      highlights: present.slice(0, 2).map(({ key, value }) => ({ key, value })),
    });
    const s = (strong ? 200 : 100) + traitAvg * 0.6 + p.overall * 0.4;
    if (s > bestScore) bestScore = s;
  }
  if (matches.length === 0) return null;
  return { matches, strong: matches.some((m) => m.strong), score: bestScore + (matches.length - 1) * 5 };
}
