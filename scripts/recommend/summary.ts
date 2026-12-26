// What the scored run of milestone G leaves behind (docs/specs/m3-recommendations.md): its counts, the
// verdicts that follow from them, and docs/RECOMMEND_REPORT.md. Nothing here plays a game. The verdicts
// come from the counts and data/recommend/check.json every time, so a committed summary can't claim one.

import { CLOCK_RULES, FACTOR_LABELS, type RecommendCheck } from "../../packages/shared/src/recommend";
import { add, type Counter, type Line } from "./arms";
import { BOTS, type Bot } from "./bots";

/** Enough of a sample to give its mean and standard error again. Margins are whole points, so the sums are exact. */
export interface Sample {
  readonly n: number;
  readonly sum: number;
  readonly sumSquares: number;
}

export interface Summary {
  readonly schemaVersion: 1;
  /** Hash of data/recommend/check.json as it was. */
  readonly checkSha256: string;
  /** Hashes of the recommender's and the coordinators' data. */
  readonly dataSha256: Readonly<Record<string, string>>;
  readonly leagueSeed: number;
  readonly medianRating: number;
  /** G2: the recommendation bot's margin minus the average bot's, game by game. */
  readonly difference: Sample;
  /** G4: the recommendation bot's margin at each rating, and the change from each rating to every higher one on the same seeds. */
  readonly arms: readonly { readonly rating: number; readonly margin: Sample }[];
  readonly steps: readonly { readonly from: number; readonly to: number; readonly change: Sample }[];
  /** G3, over every arm. */
  readonly faults: { readonly games: number; readonly answers: number; readonly rejected: number; readonly simError: number; readonly cannotFieldUnit: number; readonly examples: readonly string[] };
  /** G5: each bot's counts over the paired games. */
  readonly counts: Readonly<Record<Bot, Counter>>;
  /** The first paired games' records, to play again. */
  readonly slice: readonly { readonly seed: number; readonly digests: Readonly<Record<Bot, string>> }[];
  readonly seconds: number;
  readonly jobs: number;
  readonly machine: string;
}

/** The first arms of a run are the bots, in the order of BOTS. The ratings' arms follow. */
export const SLICE_PAIRS = 10;
const EXAMPLES = 10;

export function sample(xs: readonly number[]): Sample {
  return { n: xs.length, sum: xs.reduce((a, b) => a + b, 0), sumSquares: xs.reduce((a, b) => a + b * b, 0) };
}

export const mean = (s: Sample): number => s.sum / s.n;

/** The standard error of the mean. */
export function standardError(s: Sample): number {
  return Math.sqrt((s.sumSquares - (s.sum * s.sum) / s.n) / (s.n - 1) / s.n);
}

/** a minus b on every seed both finished. */
function paired(a: readonly Line[], b: readonly Line[]): Sample {
  const other = new Map(b.map((l) => [l.seed, l.margin]));
  return sample(a.flatMap((l) => {
    const m = other.get(l.seed);
    return l.margin === null || m === null || m === undefined ? [] : [l.margin - m];
  }));
}

export type RunFacts = Pick<Summary, "checkSha256" | "dataSha256" | "leagueSeed" | "medianRating" | "seconds" | "jobs" | "machine">;

export function summarize(lines: readonly Line[], ratings: readonly number[], facts: RunFacts): Summary {
  const of = (arm: number): Line[] => lines.filter((l) => l.arm === arm);
  const bots = Object.fromEntries(BOTS.map((b, i) => [b, of(i)])) as Record<Bot, Line[]>;
  const arms = ratings.map((rating, i) => ({ rating, lines: of(BOTS.length + i) }));
  const faults = lines.flatMap((l) => l.faults.map((f) => ({ ...f, seed: l.seed })));
  const count = (fault: string): number => faults.filter((f) => f.fault === fault).length;
  const counts = Object.fromEntries(
    BOTS.map((b) => {
      const total: Counter = {};
      for (const l of bots[b]) for (const [k, n] of Object.entries(l.counts)) add(total, k, n);
      return [b, total];
    }),
  ) as Record<Bot, Counter>;
  return {
    schemaVersion: 1,
    ...facts,
    difference: paired(bots.recommendation, bots.average),
    arms: arms.map((a) => ({ rating: a.rating, margin: sample(a.lines.flatMap((l) => (l.margin === null ? [] : [l.margin]))) })),
    steps: arms.flatMap((low, i) => arms.slice(i + 1).map((high) => ({ from: low.rating, to: high.rating, change: paired(high.lines, low.lines) }))),
    faults: {
      games: lines.length,
      answers: lines.reduce((n, l) => n + (l.counts["answers"] ?? 0), 0),
      rejected: count("rejected"),
      simError: count("simError"),
      cannotFieldUnit: count("cannotFieldUnit"),
      examples: faults.slice(0, EXAMPLES).map((f) => `seed ${f.seed}, ${f.fault}: ${f.message}`),
    },
    counts,
    slice: bots.average.slice(0, SLICE_PAIRS).flatMap((l, i) => {
      const r = bots.recommendation[i]?.digest;
      return l.digest === null || r === null || r === undefined ? [] : [{ seed: l.seed, digests: { average: l.digest, recommendation: r } }];
    }),
  };
}

export interface Verdict {
  readonly id: "G2" | "G3" | "G4";
  readonly pass: boolean;
  readonly text: string;
}

const signed = (x: number): string => `${x < 0 ? "-" : "+"}${Math.abs(x).toFixed(2)}`;
const withError = (s: Sample): string => `${signed(mean(s))} (standard error ${standardError(s).toFixed(2)})`;

/** The gates, from the counts alone. A run that is short of games fails: it isn't the one that was registered. */
export function verdicts(s: Summary, check: RecommendCheck): Verdict[] {
  const { band: [low, high], games } = check.pairedGames;
  const { slack, games: perArm, ratings } = check.ratingArms;
  const d = mean(s.difference);
  const f = s.faults;
  const expected = BOTS.length * games + ratings.length * perArm;
  const armsWhole = s.arms.map((a) => a.rating).join() === ratings.join() && [...s.arms.map((a) => a.margin), ...s.steps.map((x) => x.change)].every((x) => x.n === perArm);
  // Every lower rating against every higher one, so small falls can't add up unseen.
  const rises = s.arms.flatMap((low, i) => s.arms.slice(i + 1).map((high) => ({ from: low.rating, to: high.rating, change: mean(high.margin) - mean(low.margin) })));
  const error = (from: number, to: number): string => {
    const step = s.steps.find((x) => x.from === from && x.to === to);
    return step === undefined ? "" : ` (standard error ${standardError(step.change).toFixed(2)})`;
  };
  return [
    {
      id: "G2",
      pass: s.difference.n === games && d >= low && d <= high,
      text: `The recommendation bot's margin minus the average bot's is ${withError(s.difference)} points a game over ${s.difference.n} paired games. The band is ${signed(low)} to ${signed(high)}, over ${games} games.`,
    },
    {
      id: "G3",
      pass: f.rejected + f.simError + f.cannotFieldUnit === 0 && f.games === expected,
      text: `${f.rejected} rejected answers, ${f.simError} sim errors and ${f.cannotFieldUnit} cannotFieldUnit in ${f.games} of ${expected} games and ${f.answers} answers.`,
    },
    {
      id: "G4",
      pass: armsWhole && rises.every((x) => x.change >= -slack),
      text: `${rises.map((x) => `From rating ${x.from} to ${x.to} the margin changes by ${signed(x.change)}${error(x.from, x.to)}.`).join(" ")} From any rating to any higher one it may fall by at most ${slack.toFixed(2)}, over ${perArm} games a rating.`,
    },
  ];
}

const LABELS: Readonly<Record<string, string>> = { ...FACTOR_LABELS, ...CLOCK_RULES };
const DOWNS = [1, 2, 3, 4] as const;
const rate = (a: number, b: number): string => (b === 0 ? "none" : `${((100 * a) / b).toFixed(1)}%`);
const LISTS = [["offense", "Offense plays"], ["defense", "Defense calls"], ["kickOrGo", "Go, punt or kick"], ["try", "Tries"], ["clock", "Clock"]] as const;

/** The two bots' tables: what their teams did, and the reasons behind the headlines. */
export function behavior(counts: Summary["counts"]): { readonly rows: readonly (readonly string[])[]; readonly reasons: readonly (readonly string[])[] } {
  const at = (b: Bot, k: string): number => counts[b][k] ?? 0;
  const row = (label: string, cell: (b: Bot) => string): string[] => [label, ...BOTS.map(cell)];
  const perGame = (label: string, k: string): string[] => row(label, (b) => (at(b, k) / at(b, "games")).toFixed(2));
  const rows = [
    ...DOWNS.map((d) => row(`Pass rate, down ${d}`, (b) => rate(at(b, `passes.${d}`), at(b, `calls.${d}`)))),
    row("4th down go rate", (b) => rate(at(b, "fourthDownGo"), at(b, "fourthDowns"))),
    perGame("Punts a game", "punts"),
    perGame("Field goal tries a game", "fieldGoalTries"),
    perGame("Two-point tries a game", "twoPointTries"),
    perGame("Turnovers a game", "turnovers"),
    perGame("Sacks taken a game", "sacksTaken"),
    perGame("Timeouts a game", "timeouts"),
    perGame("Points a game", "points"),
  ];
  const reasons = LISTS.flatMap(([id, label]) => {
    const prefix = `reason.${id}.`;
    const of = Object.entries(counts.recommendation).filter(([k]) => k.startsWith(prefix));
    const total = of.reduce((n, [, c]) => n + c, 0);
    return of.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([k, n]) => {
      const reason = k.slice(prefix.length);
      return [label, reason, LABELS[reason] ?? "", String(n), rate(n, total)];
    });
  });
  return { rows, reasons };
}

const table = (head: readonly string[], rows: readonly (readonly string[])[]): string[] => [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`);

const seeds = (first: number, n: number): string => `${first} to ${first + n - 1}`;

/** The gates and tables of a scored run, under headings of this level. */
function resultsText(s: Summary, check: RecommendCheck, level: string): string[] {
  const { rows, reasons } = behavior(s.counts);
  return [
    `${level} Gates`,
    "",
    ...table(["criterion", "result", "numbers"], verdicts(s, check).map((v) => [v.id, v.pass ? "pass" : "FAIL", v.text])),
    ...(s.faults.examples.length === 0 ? [] : ["", "What went wrong, the first few:", "", ...s.faults.examples.map((e) => `- ${e}`)]),
    "",
    `${level} Margin by coordinator rating`,
    "",
    ...table(["rating", "games", "mean margin", "standard error"], s.arms.map((a) => [String(a.rating), String(a.margin.n), signed(mean(a.margin)), standardError(a.margin).toFixed(2)])),
    "",
    `${level} What the bots' teams did`,
    "",
    "Shown, not gated. The paired games.",
    "",
    ...table(["", "average bot", "recommendation bot"], rows),
    "",
    `${level} Why the headline was the headline`,
    "",
    "How often each factor or clock rule was the reason of the advice the recommendation bot followed. Shown, not gated.",
    "",
    ...table(["advice", "reason", "label", "times", "share"], reasons),
    "",
  ];
}

/** Milestone H7's part of the report: the same games against teams that call through their coordinators. */
export function styledRunText(s: Summary, check: RecommendCheck): string[] {
  const { pairedGames, ratingArms } = check;
  return [
    "### Milestone G's check again, against styled teams",
    "",
    "The bots and their coordinators are as above, with neutral styles. The other team calls through the styles its own coordinators have in this league, at the bots' coordinator ratings. The band, the ratings and the slack are data/recommend/check.json's.",
    "",
    `- Checks: data/recommend/style-check.json, sha256 \`${s.checkSha256}\`. It was committed before the first run.`,
    `- League ${s.leagueSeed}. Paired games: seeds ${seeds(pairedGames.firstSeed, pairedGames.games)}, half at home, every coordinator rating ${s.medianRating}. Ratings: seeds ${seeds(ratingArms.firstSeed, ratingArms.games)}.`,
    `- ${s.seconds.toFixed(0)} seconds on ${s.jobs} threads, ${s.machine}.`,
    "",
    ...resultsText(s, check, "####"),
  ];
}

/** Milestone G's part of docs/RECOMMEND_REPORT.md. */
export function reportText(s: Summary, check: RecommendCheck): string {
  const { pairedGames, ratingArms } = check;
  return [
    "# Recommender check",
    "",
    "Generated by `scripts/recommend/check.ts --scored` (milestone G of docs/specs/m3-recommendations.md). Don't edit it by hand.",
    "",
    "Two bots play the same seeds, teams and side against the average coach. The average bot calls plays the way real coaches do. The recommendation bot does what its coordinator says. Standout plays and close calls are on, as in the playable game.",
    "",
    `- Checks: data/recommend/check.json, sha256 \`${s.checkSha256}\`. It was committed before the first run.`,
    `- League ${s.leagueSeed}. Paired games: seeds ${seeds(pairedGames.firstSeed, pairedGames.games)}, half at home, every coordinator rating ${s.medianRating} (the curve's median), neutral styles.`,
    `- Ratings: seeds ${seeds(ratingArms.firstSeed, ratingArms.games)}, neutral styles.`,
    `- ${s.seconds.toFixed(0)} seconds on ${s.jobs} threads, ${s.machine}.`,
    "",
    ...resultsText(s, check, "##"),
  ].join("\n");
}
