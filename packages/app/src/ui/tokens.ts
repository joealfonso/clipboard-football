// DESIGN.md's palette tokens ("Stadium grass"). Every color the app draws comes from here or the
// team color table below (the CSS mirrors them). Offense and defense colors are retired: shape is
// the side cue, team color the team cue.

export const COLOR = {
  /** Field surface, dark mowing stripe (the 5-yard bands starting at each goal line). */
  turf: "#3C6A3C",
  /** Field surface, light mowing stripe. */
  turfStripe: "#4B7849",
  /** The out-of-bounds margin outside each sideline. */
  sideline: "#3C6A3C",
  /** All white field paint, the ball outline, the carrier ring, dark-tier outlines, mark label text. */
  line: "#F5F7F2",
  hash: "#D5E0D2",
  /** Line of scrimmage, light-tier outlines, the stroke around on-field text, marker outlines. */
  outlineDark: "#0A0D0B",
  ball: "#7A4A1E",
  /** Navy: the top bar, menu overlays, on-field label boxes, the canvas outside the field column. */
  panel: "#0F1E3D",
  /** Dividers and bar tracks on panel (1.31:1 on panel: decorative, never the only cue). */
  panelRaise: "#1B3260",
  /** Highlighted menu row fill, the rule under the scoreboard. Never on the field. */
  gold: "#FFCB3D",
  chalk: "#F5F2E8",
  chalkSoft: "#A9B3B8",
  /** Key state: possession dot, clock under 2:00, first-down line, flag and challenge markers. */
  signal: "#FFCB3D",
  paper: "#F5F2E8",
  paperShade: "#E6E0CF",
  ink: "#22272B",
  inkSoft: "#4F565B",
} as const;

export const FONT_UI = '"Atkinson Hyperlegible", system-ui, sans-serif';
export const FONT_MONO = '"IBM Plex Mono", ui-monospace, monospace';
/** font.display: score digits, team names in the top bar, yard numbers, end zone names, on-field score text. */
export const FONT_DISPLAY = '"Barlow Condensed", "Roboto Condensed", "Arial Narrow", "Helvetica Neue Condensed", sans-serif-condensed, sans-serif';

import { contrast, rgbOf } from "./overlay";

/**
 * Team colors by slot (DESIGN.md Team colors): each team gets the slot of its league index mod 8.
 * SWATCHES holds the fills (marks, paths, swatch, card header); TEAM_OUTLINE the stroke under a
 * mark or path and the text color on a fill (line for the dark tier, outlineDark for the light);
 * TEAM_END_ZONE the end zone color, held to one luminance band so both outlines and white names pass.
 */
export const SWATCHES = ["#F29A2E", "#C62F2F", "#3263D2", "#C3CCD3", "#1D1E22", "#7A4EBA", "#B99BE8", "#45A8E6"] as const;
export const TEAM_OUTLINE = [COLOR.outlineDark, COLOR.line, COLOR.line, COLOR.outlineDark, COLOR.line, COLOR.line, COLOR.outlineDark, COLOR.outlineDark] as const;
export const TEAM_END_ZONE = ["#B85A1E", "#CC4A3C", "#3263D2", "#5E6B78", "#62666C", "#7A4EBA", "#7656B0", "#1F6FA8"] as const;
export type SwatchFamily = "orange" | "red" | "blue" | "neutral" | "purple";
/** The hue family of each SWATCHES slot: a matchup never pairs two from one family. No green: it would vanish on grass. */
export const SWATCH_FAMILY: readonly SwatchFamily[] = ["orange", "red", "blue", "neutral", "neutral", "purple", "purple", "blue"];
/** The smallest luminance ratio between a matchup's two fills (designed: holds in grayscale). */
export const SWATCH_MIN_RATIO = 1.4;

/** One team's colors on the field and in the HUD. */
export interface TeamColors {
  readonly fill: string;
  readonly outline: string;
  readonly endZone: string;
}

const slot = (index: number): number => ((index % SWATCHES.length) + SWATCHES.length) % SWATCHES.length;

export function swatchFor(index: number): string {
  return SWATCHES[slot(index)] as string;
}

function colorsOf(s: number): TeamColors {
  return { fill: SWATCHES[s] as string, outline: TEAM_OUTLINE[s] as string, endZone: TEAM_END_ZONE[s] as string };
}

/**
 * The two slots of one matchup: away takes its own slot; home takes the first slot from its own
 * onward that is in a different family from away and at least SWATCH_MIN_RATIO from it.
 */
function matchupSlots(awayIndex: number, homeIndex: number): { readonly away: number; readonly home: number } {
  const a = slot(awayIndex);
  const away = SWATCHES[a] as string;
  for (let k = 0; k < SWATCHES.length; k++) {
    const h = slot(homeIndex + k);
    if (SWATCH_FAMILY[h] !== SWATCH_FAMILY[a] && contrast(rgbOf(SWATCHES[h] as string), rgbOf(away)) >= SWATCH_MIN_RATIO) return { away: a, home: h };
  }
  // Unreachable with the set above (layout.test checks all 64 pairs); keeps the home slot.
  return { away: a, home: slot(homeIndex) };
}

/** The two swatches (fills) of one matchup, by the rule in matchupSlots. */
export function matchupSwatches(awayIndex: number, homeIndex: number): { readonly away: string; readonly home: string } {
  const m = matchupColors(awayIndex, homeIndex);
  return { away: m.away.fill, home: m.home.fill };
}

/** Everything the field needs of one matchup: fill, outline and end zone per team, from the same two slots as the swatches. */
export function matchupColors(awayIndex: number, homeIndex: number): { readonly away: TeamColors; readonly home: TeamColors } {
  const s = matchupSlots(awayIndex, homeIndex);
  return { away: colorsOf(s.away), home: colorsOf(s.home) };
}

/** The two teams of a frame by side: the offense's colors on the O's, the defense's on the X's. */
export interface FieldTeams {
  readonly offense: TeamColors;
  readonly defense: TeamColors;
}

/**
 * The field colors of a frame whose O's belong to `offense` (the team with the ball in the state
 * or event the frame comes from: at a kickoff, the kicking team).
 */
export function fieldTeams(awayIndex: number, homeIndex: number, offense: "home" | "away"): FieldTeams {
  const m = matchupColors(awayIndex, homeIndex);
  return { offense: m[offense], defense: m[offense === "home" ? "away" : "home"] };
}

/** Used when no matchup is loaded (and by drawing tests): slots 0 and 1 as the league's first matchup would resolve them. */
export const DEFAULT_FIELD_TEAMS: FieldTeams = (() => {
  const m = matchupColors(0, 1);
  return { offense: m.away, defense: m.home };
})();
