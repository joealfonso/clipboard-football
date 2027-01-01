// Loads and validates every data file the game reads, in the browser, the same way
// scripts/game/data.ts does in Node: the shared zod schemas, the caller tables' config hash, and
// a sha256 per file for the game log and the save check. Fetches file by file so the loading
// screen can show progress.

import { checkCallerTables, parseCallerConfig, parseCallerTables, parseCatalog, parseClockSense, parseEngineData, parseFranchiseData, parseGameData, parseReasons, parseRecommendConfig, parseRuleSet, parseStaffConfig, parseStyleCentering, parseWpModel, withRulePlayClock } from "@clipboard-football/shared";
import type { CallerData, ClockSense, FranchiseData, GameData, StaffConfig, WpModel } from "@clipboard-football/shared";
import { parseTeamCodes, type TeamCodes } from "@clipboard-football/shared/team-codes";
import { parseTeamColors, type TeamColors } from "@clipboard-football/shared/team-colors";
import { parseTeamPlaces, type TeamPlaces } from "@clipboard-football/shared/team-places";
import type { RecommendFiles } from "./advice";
import { sha256 } from "./sha256";
import catalogUrl from "../../../../data/calls/catalog.json?url";
import callerConfigUrl from "../../../../data/caller/config.json?url";
import offenseTableUrl from "../../../../data/caller/offense.table.json?url";
import defenseTableUrl from "../../../../data/caller/defense.table.json?url";
import rulesUrl from "../../../../data/rules/nfl-2026.json?url";
import engineConfigUrl from "../../../../data/engine/config.json?url";
import scrimmageUrl from "../../../../data/engine/baseline.scrimmage.json?url";
import specialUrl from "../../../../data/engine/baseline.special.json?url";
import penaltiesUrl from "../../../../data/engine/baseline.penalties.json?url";
import kickoffUrl from "../../../../data/engine/kickoff.json?url";
import matchupUrl from "../../../../data/engine/matchup.centered.json?url";
import personnelUrl from "../../../../data/engine/personnel.json?url";
import participantsUrl from "../../../../data/engine/participants.json?url";
import standoutsUrl from "../../../../data/engine/standouts.json?url";
import closeCallsUrl from "../../../../data/game/challenges.json?url";
import challengePolicyUrl from "../../../../data/game/challenge-policy.json?url";
import ratingsUrl from "../../../../data/players/ratings.json?url";
import distributionsUrl from "../../../../data/players/distributions.json?url";
import namesUrl from "../../../../data/players/names.json?url";
import whyUrl from "../../../../data/engine/why.json?url";
import gameConfigUrl from "../../../../data/game/config.json?url";
import tempoUrl from "../../../../data/game/tempo.json?url";
import timeoutsUrl from "../../../../data/game/timeouts.json?url";
import onsideUrl from "../../../../data/game/onside.json?url";
import epUrl from "../../../../data/game/ep.json?url";
import leagueUrl from "../../../../data/game/league.json?url";
import tempoModesUrl from "../../../../data/game/tempo-modes.json?url";
import clockSenseUrl from "../../../../data/game/clock-sense.json?url";
import teamNamesUrl from "../../../../data/teams/names.json?url";
import teamCodesUrl from "../../../../data/teams/codes.json?url";
import teamColorsUrl from "../../../../data/teams/colors.json?url";
import teamPlacesUrl from "../../../../data/teams/places.json?url";
import wpUrl from "../../../../data/game/wp.json?url";
import staffUrl from "../../../../data/coach/staff.json?url";
import centeringUrl from "../../../../data/coach/centering.json?url";
import recommendConfigUrl from "../../../../data/recommend/config.json?url";
import recommendReasonsUrl from "../../../../data/recommend/reasons.json?url";
import uiTemplatesUrl from "../../../../data/ui/templates.json?url";
import uiMotionUrl from "../../../../data/ui/motion.json?url";
import franchiseLeagueUrl from "../../../../data/franchise/league.json?url";
import franchiseRosterUrl from "../../../../data/franchise/roster.json?url";
import franchisePoolUrl from "../../../../data/franchise/pool.json?url";
import franchiseDraftAiUrl from "../../../../data/franchise/draft-ai.json?url";
import franchiseScheduleUrl from "../../../../data/franchise/schedule.json?url";
import franchisePlayoffsUrl from "../../../../data/franchise/playoffs.json?url";
import franchiseTradeAiUrl from "../../../../data/franchise/trade-ai.json?url";
import franchiseOfficeUrl from "../../../../data/franchise/office.json?url";
import franchiseSnapSharesUrl from "../../../../data/franchise/snap-shares.json?url";
import franchiseInjuryRatesUrl from "../../../../data/franchise/injury-rates.json?url";
import franchiseRosterPlayUrl from "../../../../data/franchise/roster-play.json?url";
import franchiseTrainingUrl from "../../../../data/franchise/training.json?url";

/** Repo path -> served URL, in the order scripts/game/data.ts reads them, plus the UI's own data. */
export const FILES: readonly (readonly [string, string])[] = [
  ["data/rules/nfl-2026.json", rulesUrl],
  ["data/calls/catalog.json", catalogUrl],
  ["data/caller/config.json", callerConfigUrl],
  ["data/caller/offense.table.json", offenseTableUrl],
  ["data/caller/defense.table.json", defenseTableUrl],
  ["data/engine/config.json", engineConfigUrl],
  ["data/engine/baseline.scrimmage.json", scrimmageUrl],
  ["data/engine/baseline.special.json", specialUrl],
  ["data/engine/baseline.penalties.json", penaltiesUrl],
  ["data/engine/kickoff.json", kickoffUrl],
  ["data/engine/matchup.centered.json", matchupUrl],
  ["data/engine/personnel.json", personnelUrl],
  ["data/engine/participants.json", participantsUrl],
  ["data/engine/standouts.json", standoutsUrl],
  ["data/game/challenges.json", closeCallsUrl],
  ["data/game/challenge-policy.json", challengePolicyUrl],
  ["data/players/ratings.json", ratingsUrl],
  ["data/players/distributions.json", distributionsUrl],
  ["data/players/names.json", namesUrl],
  ["data/engine/why.json", whyUrl],
  ["data/game/config.json", gameConfigUrl],
  ["data/game/tempo.json", tempoUrl],
  ["data/game/timeouts.json", timeoutsUrl],
  ["data/game/onside.json", onsideUrl],
  ["data/game/ep.json", epUrl],
  ["data/game/league.json", leagueUrl],
  ["data/teams/names.json", teamNamesUrl],
  ["data/game/tempo-modes.json", tempoModesUrl],
  ["data/game/clock-sense.json", clockSenseUrl],
  ["data/ui/templates.json", uiTemplatesUrl],
  ["data/ui/motion.json", uiMotionUrl],
];

/**
 * Franchise mode's files (M4), in the order scripts/franchise/data.ts reads them, keyed as
 * parseFranchiseData takes them. They are not in `dataHash`: a change under data/franchise must not
 * make a single-game save read as older (spec H4). They have their own hash, `franchiseDataHash`.
 */
export const FRANCHISE_FILES: readonly (readonly ["league" | "roster" | "pool" | "draftAi" | "schedule" | "playoffs" | "tradeAi" | "office" | "snapShares" | "injuryRates" | "rosterPlay" | "training", string, string])[] = [
  ["league", "data/franchise/league.json", franchiseLeagueUrl],
  ["roster", "data/franchise/roster.json", franchiseRosterUrl],
  ["pool", "data/franchise/pool.json", franchisePoolUrl],
  ["draftAi", "data/franchise/draft-ai.json", franchiseDraftAiUrl],
  ["schedule", "data/franchise/schedule.json", franchiseScheduleUrl],
  ["playoffs", "data/franchise/playoffs.json", franchisePlayoffsUrl],
  ["tradeAi", "data/franchise/trade-ai.json", franchiseTradeAiUrl],
  ["office", "data/franchise/office.json", franchiseOfficeUrl],
  ["snapShares", "data/franchise/snap-shares.json", franchiseSnapSharesUrl],
  ["injuryRates", "data/franchise/injury-rates.json", franchiseInjuryRatesUrl],
  ["rosterPlay", "data/franchise/roster-play.json", franchiseRosterPlayUrl],
  ["training", "data/franchise/training.json", franchiseTrainingUrl],
];
/**
 * The phone score bug's team codes (phone layout spec, Decision 14). Display only, and in no hash:
 * not in `dataHash`, the game records' `dataHashes` or the franchise hash, so editing a code never
 * makes a save read as older or moves a game record.
 */
export const TEAM_CODES_FILE: readonly [string, string] = ["data/teams/codes.json", teamCodesUrl];
/** The team colors (docs/specs/m2-team-colors.md): display only and in no hash, as the codes are. */
export const TEAM_COLORS_FILE: readonly [string, string] = ["data/teams/colors.json", teamColorsUrl];
/** The team display locations (real US cities): display only and in no hash, as the codes and colors are. */
export const TEAM_PLACES_FILE: readonly [string, string] = ["data/teams/places.json", teamPlacesUrl];

/**
 * M3 post-game win probability (docs/specs/m3-win-probability.md): the fitted model. Like the team
 * codes, in no hash (not `dataHash`, no record's `dataHashes`, not the franchise hash), so adding or
 * refitting it moves no digest and makes no save read as older. A missing or invalid file means no
 * series (`wp: null`), never a failed load.
 */
export const WP_FILE: readonly [string, string] = ["data/game/wp.json", wpUrl];

/** The model, or null with a console warning naming the cause. Never throws. */
export async function loadWpModel(url: string = WP_FILE[1]): Promise<WpModel | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseWpModel(await res.json());
  } catch (e) {
    console.warn(`${WP_FILE[0]} did not load; games will have no win probability (${(e as Error).message}).`);
    return null;
  }
}

/**
 * The coordinators (docs/specs/m3-recommendations.md, milestone H). AI teams call through their styles, so
 * these two decide what happens in a game: they are in `dataHash`, and the app doesn't start without
 * them. They are not in the game records' `dataHashes`, which the calibrated baseline shares.
 */
export const STAFF_FILES = { staff: ["data/coach/staff.json", staffUrl], centering: ["data/coach/centering.json", centeringUrl] } as const satisfies Record<string, readonly [string, string]>;

/**
 * M3 recommendations: what the recommender reads. config and reasons are, like the win probability model,
 * in no hash: advice never changes a game, so editing them makes no save read as older. If one is missing
 * or invalid there is no advice, never a failed load. staff comes with STAFF_FILES.
 */
export const RECOMMEND_FILES: Readonly<Record<keyof RecommendFiles, readonly [string, string]>> = {
  staff: STAFF_FILES.staff,
  config: ["data/recommend/config.json", recommendConfigUrl],
  reasons: ["data/recommend/reasons.json", recommendReasonsUrl],
};

/** The recommender's two files checked against the game's data, or null with a console warning naming the file. Never throws. */
export async function loadRecommendFiles(game: GameData, staff: StaffConfig): Promise<RecommendFiles | null> {
  const read = async <T>(key: "config" | "reasons", parse: (v: unknown) => T): Promise<T> => {
    const [file, url] = RECOMMEND_FILES[key];
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return parse(await res.json());
    } catch (e) {
      throw new DataError(file, `${file} did not load (${(e as Error).message})`);
    }
  };
  try {
    const [config, reasons] = await Promise.all([read("config", (v) => parseRecommendConfig(v, game.engine)), read("reasons", (v) => parseReasons(v, game.engine))]);
    return { staff, config, reasons };
  } catch (e) {
    console.warn(`${(e as Error).message}; the coordinators will have no advice.`);
    return null;
  }
}

/** The overall weights' one home (spec A7), read from the UI templates already loaded. */
const OVERALL_WEIGHTS_FILE = "data/ui/templates.json";

/**
 * AI coach clock sense (docs/specs/m2-ai-coach-clock.md), needed by every game: a load without it
 * fails. It is in `dataHash`, so a save from other rules reads as older, but not in the game records'
 * `dataHashes`, which list the calibrated data (scripts/game/data.ts) and must match the CLI's.
 */
const CLOCK_SENSE_FILE = "data/game/clock-sense.json";

/** A file that failed to load or failed its check: the loading screen names it. */
export class DataError extends Error {
  readonly file: string;
  constructor(file: string, message: string) {
    super(message);
    this.name = "DataError";
    this.file = file;
  }
}

/** Franchise mode's data, or the file that failed: a bad franchise file stops Franchise mode, never quick play. */
export type LoadedFranchise = { readonly ok: true; readonly data: FranchiseData; readonly franchiseDataHash: string } | { readonly ok: false; readonly file: string; readonly message: string };

export interface Loaded {
  readonly data: GameData;
  readonly clockSense: ClockSense;
  /** sha256 over every file's hash: two builds with the same data share it. */
  readonly dataHash: string;
  readonly franchise: LoadedFranchise;
  /** data/ui/templates.json and motion.json, parsed but checked by the UI (ui/templates.ts). */
  readonly uiTemplates: unknown;
  readonly uiMotion: unknown;
  /** data/teams/codes.json, checked against the teams in data/teams/names.json. */
  readonly teamCodes: TeamCodes;
  /** data/teams/colors.json, checked against the same teams. */
  readonly teamColors: TeamColors;
  /** data/teams/places.json, checked against the same teams. */
  readonly teamPlaces: TeamPlaces;
  /** data/game/wp.json (M3), or null when it is missing or invalid: no win probability, nothing else changes. */
  readonly wp: WpModel | null;
  /** data/coach, with its centering (M3): the coordinators, whose styles AI teams call through. */
  readonly staff: StaffConfig;
  /** `staff` and data/recommend (M3), or null when a file of data/recommend is missing or invalid: no staffs shown and no advice, nothing else changes. */
  readonly recommend: RecommendFiles | null;
}

async function fetchBytes(file: string, url: string): Promise<Uint8Array> {
  let res: Response;
  try {
    res = await fetch(url);
  } catch (e) {
    throw new DataError(file, `could not be fetched (${(e as Error).message})`);
  }
  if (!res.ok) throw new DataError(file, `could not be fetched (HTTP ${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

/** The franchise files over the game data already checked, with the overall weights from data/ui/templates.json. */
async function loadFranchise(game: GameData, clockSense: ClockSense, staff: StaffConfig, templates: { readonly bytes: Uint8Array; readonly hash: string }, progress: (file: string) => void): Promise<LoadedFranchise> {
  try {
    const text = new TextDecoder();
    const files: Record<string, unknown> = {};
    const lines: string[] = [];
    for (const [key, file, url] of FRANCHISE_FILES) {
      progress(file);
      const b = await fetchBytes(file, url);
      lines.push(`${file}:${await sha256(b)}\n`);
      try {
        files[key] = JSON.parse(text.decode(b));
      } catch (e) {
        throw new DataError(file, `is not valid JSON (${(e as Error).message})`);
      }
    }
    lines.push(`${OVERALL_WEIGHTS_FILE}:${templates.hash}\n`);
    const weights = (JSON.parse(text.decode(templates.bytes)) as { overallWeights?: unknown }).overallWeights;
    let data: FranchiseData;
    try {
      const parsed = parseFranchiseData({ ...(files as Record<(typeof FRANCHISE_FILES)[number][0], unknown>), clockSense, overallWeights: weights }, game);
      data = { ...parsed, staff };
    } catch (e) {
      throw new DataError("data/franchise", (e as Error).message);
    }
    return { ok: true, data, franchiseDataHash: await sha256(new TextEncoder().encode(lines.join(""))) };
  } catch (e) {
    return { ok: false, file: e instanceof DataError ? e.file : "data/franchise", message: (e as Error).message };
  }
}

export async function loadData(progress: (file: string, done: number, total: number) => void): Promise<Loaded> {
  const bytes: Record<string, Uint8Array> = {};
  const hashes: Record<string, string> = {};
  let done = 0;
  const total = FILES.length + Object.keys(STAFF_FILES).length + 3 + FRANCHISE_FILES.length;
  for (const [file, url] of FILES) {
    progress(file, done, total);
    const b = await fetchBytes(file, url);
    bytes[file] = b;
    hashes[file] = await sha256(b);
    done++;
  }
  const text = new TextDecoder();
  const json = (f: string): unknown => {
    try {
      return JSON.parse(text.decode(bytes[f]));
    } catch (e) {
      throw new DataError(f, `is not valid JSON (${(e as Error).message})`);
    }
  };
  // Every check names the file it was checking, so the failure screen can name it too.
  const check = <T>(file: string, f: () => T): T => {
    try {
      return f();
    } catch (e) {
      if (e instanceof DataError) throw e;
      throw new DataError(file, (e as Error).message);
    }
  };
  const rulesFile = "data/rules/nfl-2026.json";
  const rules = check(rulesFile, () => parseRuleSet(json(rulesFile)));
  const caller: CallerData = check("data/caller/config.json", () => ({
    catalog: parseCatalog(json("data/calls/catalog.json")),
    config: withRulePlayClock(parseCallerConfig(json("data/caller/config.json")), json(rulesFile)),
    offense: parseCallerTables(json("data/caller/offense.table.json")),
    defense: parseCallerTables(json("data/caller/defense.table.json")),
  }));
  const catalogBytes = bytes["data/calls/catalog.json"] as Uint8Array;
  const configBytes = bytes["data/caller/config.json"] as Uint8Array;
  const joined = new Uint8Array(catalogBytes.length + configBytes.length + 2);
  joined.set(catalogBytes, 0);
  joined.set(configBytes, catalogBytes.length + 1);
  const callerHash = await sha256(joined);
  check("data/caller/offense.table.json", () => checkCallerTables(caller.config, callerHash, [caller.offense, caller.defense]));
  const engineFiles = {
    config: json("data/engine/config.json"),
    scrimmage: json("data/engine/baseline.scrimmage.json"),
    special: json("data/engine/baseline.special.json"),
    penalties: json("data/engine/baseline.penalties.json"),
    kickoff: json("data/engine/kickoff.json"),
    matchup: json("data/engine/matchup.centered.json"),
    personnel: json("data/engine/personnel.json"),
    participants: json("data/engine/participants.json"),
    standouts: json("data/engine/standouts.json"),
    closeCalls: json("data/game/challenges.json"),
    ratings: json("data/players/ratings.json"),
    distributions: json("data/players/distributions.json"),
    names: json("data/players/names.json"),
    why: json("data/engine/why.json"),
  } as unknown as Parameters<typeof parseEngineData>[0];
  const engine = check("data/engine", () => parseEngineData(engineFiles, rules, caller));
  const gameFiles = {
    config: json("data/game/config.json"),
    tempo: json("data/game/tempo.json"),
    timeouts: json("data/game/timeouts.json"),
    onside: json("data/game/onside.json"),
    ep: json("data/game/ep.json"),
    league: json("data/game/league.json"),
    teamNames: json("data/teams/names.json"),
    tempoModes: json("data/game/tempo-modes.json"),
    challengePolicy: json("data/game/challenge-policy.json"),
  } as unknown as Parameters<typeof parseGameData>[0];
  const simHashes = Object.fromEntries(Object.entries(hashes).filter(([f]) => !f.startsWith("data/ui/") && f !== CLOCK_SENSE_FILE));
  const data = check("data/game", () => parseGameData(gameFiles, engine, hashes[rulesFile] as string, simHashes));
  const clockSense = check(CLOCK_SENSE_FILE, () => parseClockSense(json(CLOCK_SENSE_FILE)));
  const staffLines: string[] = [];
  const staffJson = async (key: keyof typeof STAFF_FILES): Promise<unknown> => {
    const [file, url] = STAFF_FILES[key];
    progress(file, done++, total);
    const b = await fetchBytes(file, url);
    staffLines.push(`${file}:${await sha256(b)}\n`);
    return check(file, () => JSON.parse(text.decode(b)) as unknown);
  };
  const staffFile = await staffJson("staff");
  const staffConfig = check(STAFF_FILES.staff[0], () => parseStaffConfig(staffFile));
  const centeringFile = await staffJson("centering");
  const staff: StaffConfig = { ...staffConfig, centering: check(STAFF_FILES.centering[0], () => parseStyleCentering(centeringFile, staffConfig)).centering };
  const all = [...Object.entries(hashes).map(([f, h]) => `${f}:${h}\n`), ...staffLines].join("");
  const dataHash = await sha256(new TextEncoder().encode(all));
  // The files keyed by nickname, in no hash.
  const byNickname = async <T>([file, url]: readonly [string, string], parse: (v: unknown, nicknames: readonly string[]) => T): Promise<T> => {
    progress(file, done, total);
    const b = await fetchBytes(file, url);
    done++;
    return check(file, () => {
      let v: unknown;
      try {
        v = JSON.parse(text.decode(b));
      } catch (e) {
        throw new DataError(file, `is not valid JSON (${(e as Error).message})`);
      }
      return parse(v, data.teamNames.teams.map((t) => t.nickname));
    });
  };
  const teamCodes = await byNickname(TEAM_CODES_FILE, parseTeamCodes);
  const teamColors = await byNickname(TEAM_COLORS_FILE, parseTeamColors);
  const teamPlaces = await byNickname(TEAM_PLACES_FILE, parseTeamPlaces);
  const franchise = await loadFranchise(data, clockSense, staff, { bytes: bytes[OVERALL_WEIGHTS_FILE] as Uint8Array, hash: hashes[OVERALL_WEIGHTS_FILE] as string }, (file) => progress(file, done++, total));
  const [wp, recommend] = await Promise.all([loadWpModel(), loadRecommendFiles(data, staff)]);
  progress("", done, total);
  return { data, clockSense, dataHash, franchise, uiTemplates: json("data/ui/templates.json"), uiMotion: json("data/ui/motion.json"), teamCodes, teamColors, teamPlaces, wp, staff, recommend };
}
