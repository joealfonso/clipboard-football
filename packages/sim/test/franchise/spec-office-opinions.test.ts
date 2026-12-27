// M6 B trade answers that vary (docs/specs/m6b-trade-answers-build.md, and B1 to B6 of
// docs/specs/m6-front-office-systems.md). Written by the test-writer from the two specs; the source
// was read for names and types. The partner's judgment (opinion, style, record, roles, the fill
// with replacement men, the gap, createsNeed and the reason) is worked out again here (specJudge)
// and compared with what the code answers. Numbers come from data/franchise/office.json, so a
// retuned file changes what is expected too. B7 is the exploit bot's own long run. The worker is in
// packages/app/test/spec-franchise-opinions.test.ts.

import { beforeAll, describe, expect, it } from "vitest";
import type { FranchiseData, FranchiseState, MoveRecord, TeamId, TradeAnswer, TradeOffer, TradeReason } from "../../../shared/src/franchise";
import { officeSchema, parseFranchiseData, parseFranchiseSave } from "../../../shared/src/franchise-schema";
import { createFranchise, createFranchiseSave, evaluateTrade, fillLeague, proposeTrade, restoreFranchise, rosterLimits, rosterValues, runDraft, simFranchiseWeek } from "../../src/franchise";
import { loadFranchise } from "../../../../scripts/franchise/data";
import { draftProfile } from "../../src/franchise/draft-ai";
import { opinion, teamEye } from "../../src/franchise/opinion";
import { idKey, shortStream } from "../../src/franchise/streams";
import { normal } from "../../src/loop/league";
import { fabricated } from "./spec-playoffs-support";
import { BUILD_A } from "./spec-save-support";
import { boardOrder, deepFreeze, flatPlayer, gameData, POSITIONS, prng, rawFiles, roundTrip, shippedData, specCurve, specLimits, specOverall, undrafted, value } from "./spec-support";
import type { Position } from "./spec-support";
import { round6, specBaseline } from "./spec-trades-support";
import type { SpecRated } from "./spec-trades-support";

const data: FranchiseData = shippedData();
const office = data.office;
const limits = specLimits(data);
const MARGIN = data.tradeAi.requiredMargin;
const USER = "T00";
const SIZE = 53;
const STREAM_OPINION = 17;

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const better = (a: SpecRated, b: SpecRated): number => b.overall - a.overall || cmp(a.id, b.id);

// ---------------------------------------------------------------- franchises

function drafted(seed: number): FranchiseState {
  const made = value(createFranchiseSave(data, { seed, userTeam: USER, draftSlot: "random", office: { moves: true, opinions: true } }, BUILD_A));
  return value(runDraft({ ...made, draft: { ...made.draft, autoDraft: true } }, data)).state;
}
const cache = new Map<number, FranchiseState>();
function league(seed: number): FranchiseState {
  let s = cache.get(seed);
  if (s === undefined) cache.set(seed, (s = deepFreeze(drafted(seed))));
  return s;
}
/** The same franchise with step A's rules only. */
const off = (s: FranchiseState): FranchiseState => ({ ...s, settings: { ...s.settings, office: { moves: true, opinions: false, money: false } } });

/** Weeks 1 to `weeks` played, the home team winning each game. */
function played(s: FranchiseState, weeks: number): FranchiseState {
  const results = s.season.schedule.filter((g) => g.week <= weeks).map((g) => fabricated(g, g.home));
  return { ...s, season: { ...s.season, results } };
}

/** A team's results set by hand against its scheduled games: "W", "L" or "T" for each, in week order. */
function withRecord(s: FranchiseState, team: TeamId, record: string): FranchiseState {
  const games = s.season.schedule.filter((g) => g.home === team || g.away === team).sort((a, b) => a.week - b.week);
  const results = [...record].map((r, i) => {
    const g = games[i] as (typeof games)[number];
    const other = g.home === team ? g.away : g.home;
    const made = fabricated(g, r === "L" ? other : team);
    return r === "T" ? { ...made, score: { home: 10, away: 10 } } : made;
  });
  return { ...s, season: { ...s.season, results } };
}

// ---------------------------------------------------------------- the model, written from the spec

const ovrCache = new WeakMap<FranchiseState["players"], Map<string, SpecRated>>();
function rated(state: FranchiseState): Map<string, SpecRated> {
  let m = ovrCache.get(state.players);
  if (m === undefined) {
    m = new Map(state.players.map((p) => [p.id, { id: p.id, position: p.position, overall: specOverall(p, data.overallWeights) }]));
    ovrCache.set(state.players, m);
  }
  return m;
}
const ids = (s: FranchiseState, team: TeamId = USER): readonly string[] => s.rosters[team] ?? [];
const rosterRated = (s: FranchiseState, team: TeamId = USER): SpecRated[] => ids(s, team).map((id) => rated(s).get(id) as SpecRated);
const aiTeams = (s: FranchiseState): TeamId[] => s.teams.map((t) => t.id).filter((t) => t !== USER);
const place = (s: FranchiseState, team: TeamId): number => s.teams.findIndex((t) => t.id === team);
const profile = (s: FranchiseState, team: TeamId, d: FranchiseData = data) => draftProfile(d.draftAi, s.seed, place(s, team));

/** public overall + errorSd x errorScale x coachLevel x scoutQuality x normal draw (stream 17), clamped, not rounded. */
function specOpinion(s: FranchiseState, team: TeamId, p: { id: string; overall: number }, d: FranchiseData = data): number {
  const o = d.office.opinion;
  const sd = profile(s, team, d).errorSd * o.errorScale * o.coachLevel * o.scoutQuality;
  const z = normal(shortStream(s.seed, STREAM_OPINION, s.season.index * s.teams.length + place(s, team), idKey(p.id)));
  return Math.max(0, Math.min(99, p.overall + sd * z));
}

const styleOf = (s: FranchiseState, team: TeamId): Partial<Record<Position, number>> => office.styles[profile(s, team).style] as Partial<Record<Position, number>>;

function record(s: FranchiseState, team: TeamId): { wins: number; losses: number; ties: number } {
  const out = { wins: 0, losses: 0, ties: 0 };
  for (const r of s.season.results) {
    if (r.home !== team && r.away !== team) continue;
    const mine = r.home === team ? r.score.home : r.score.away;
    const theirs = r.home === team ? r.score.away : r.score.home;
    out[mine > theirs ? "wins" : mine < theirs ? "losses" : "ties"]++;
  }
  return out;
}
function contender(s: FranchiseState, team: TeamId): boolean {
  const { wins, losses, ties } = record(s, team);
  const n = wins + losses + ties;
  return n >= office.contender.minGames && (wins + ties / 2) / n >= office.contender.winPct;
}

/** One factor set to neutral. */
type Neutral = { player: string } | { position: Position } | "contender" | null;

const isReplacement = (id: string): boolean => id.startsWith("~");

/** What a man is worth to the team before his role: weight x style x curve(opinion). */
function baseOf(s: FranchiseState, team: TeamId, p: SpecRated, neutral: Neutral): number {
  const at = neutral !== null && neutral !== "contender" ? neutral : null;
  const read = isReplacement(p.id) || (at !== null && "player" in at && at.player === p.id) ? p.overall : specOpinion(s, team, p);
  const style = at !== null && "position" in at && at.position === p.position ? 1 : (styleOf(s, team)[p.position] ?? 1);
  return data.tradeAi.positionWeight[p.position] * style * specCurve(data.tradeAi.valueCurve, read);
}
/** The role goes by public overall; a contender's starters count starterFactor more. */
function worth(s: FranchiseState, team: TeamId, p: SpecRated, roster: readonly SpecRated[], neutral: Neutral): number {
  const starts = roster.filter((x) => x.position === p.position && better(x, p) < 0).length < limits[p.position].min;
  const boost = neutral !== "contender" && contender(s, team) ? office.contender.starterFactor : 1;
  return baseOf(s, team, p, neutral) * (starts ? data.tradeAi.need.starter * boost : data.tradeAi.need.bench);
}
function teamValue(s: FranchiseState, team: TeamId, roster: readonly SpecRated[], neutral: Neutral): number {
  let sum = 0;
  for (const p of [...roster].sort((a, b) => cmp(a.id, b.id))) sum += worth(s, team, p, roster, neutral);
  return round6(sum);
}

type Free = (p: Position, signed: ReadonlySet<string>) => readonly SpecRated[];
const replacements: Free = (p, signed) => {
  let k = 1;
  while (signed.has(`~${p}${k}`)) k++;
  return [{ id: `~${p}${k}`, position: p, overall: office.replacement[p] }];
};

/** A's fill rule, valued by the team's own eye. */
function specFill(s: FranchiseState, team: TeamId, roster: readonly SpecRated[], size: number, men: Free, neutral: Neutral): { roster: SpecRated[]; cut: string[]; signed: string[] } {
  let now = [...roster];
  const cut: string[] = [];
  const signed: string[] = [];
  const taken = new Set<string>();
  const n = (p: Position): number => now.filter((x) => x.position === p).length;
  const best = (ps: readonly Position[]): SpecRated | null => {
    let out: { m: SpecRated; v: number } | null = null;
    for (const p of ps) {
      for (const m of men(p, taken)) {
        const v = round6(worth(s, team, m, [...now, m], neutral));
        if (out === null || v > out.v || (v === out.v && m.id < out.m.id)) out = { m, v };
      }
    }
    return out?.m ?? null;
  };
  const drop = (): boolean => {
    const c = now.filter((x) => n(x.position) > limits[x.position].min).map((x) => ({ x, v: round6(worth(s, team, x, now, neutral)) }));
    c.sort((a, b) => a.v - b.v || cmp(a.x.id, b.x.id));
    const gone = c[0]?.x;
    if (gone === undefined) return false;
    now = now.filter((x) => x.id !== gone.id);
    cut.push(gone.id);
    return true;
  };
  const sign = (m: SpecRated): void => {
    now.push(m);
    taken.add(m.id);
    signed.push(m.id);
  };
  for (const p of POSITIONS) {
    while (n(p) < limits[p].min) {
      const m = best([p]);
      if (m === null || (now.length >= size && !drop())) break;
      sign(m);
    }
  }
  while (now.length > size) if (!drop()) break;
  while (now.length < size) {
    const m = best(POSITIONS.filter((p) => n(p) < limits[p].target)) ?? best(POSITIONS.filter((p) => n(p) < limits[p].max));
    if (m === null) break;
    sign(m);
  }
  return { roster: now, cut, signed };
}

const tradedAway = (s: FranchiseState, offer: TradeOffer): { before: SpecRated[]; gets: SpecRated[] } => {
  const before = rosterRated(s, offer.partner);
  return { before, gets: [...before.filter((p) => !offer.get.includes(p.id)), ...offer.give.map((id) => rated(s).get(id) as SpecRated)] };
};

/** The roster the partner decides on and its gap, with one factor neutral. */
function decide(s: FranchiseState, offer: TradeOffer, neutral: Neutral = null): { gap: number; after: SpecRated[] } {
  const { before, gets } = tradedAway(s, offer);
  const after = specFill(s, offer.partner, gets, before.length, replacements, neutral).roster;
  return { gap: round6(teamValue(s, offer.partner, after, neutral) - teamValue(s, offer.partner, before, neutral)), after };
}

/** createsNeed on public overalls, public replacement levels. */
function needAt(s: FranchiseState, team: TeamId, before: readonly SpecRated[], after: readonly SpecRated[]): Position | null {
  const baseline = specBaseline(s, data, team);
  const mean = (r: readonly SpecRated[], p: Position): number | null => {
    const top = r.filter((x) => x.position === p).sort(better).slice(0, limits[p].min);
    return top.length === 0 ? null : top.reduce((a, x) => a + x.overall, 0) / top.length;
  };
  let worst: { p: Position; short: number } | null = null;
  for (const p of POSITIONS) {
    const b = mean(before, p);
    const a = mean(after, p);
    if (b === null || a === null || !(a < b)) continue;
    const short = round6((baseline[p] ?? b) - a);
    if (short > data.tradeAi.need.maxStarterDrop && (worst === null || short > worst.short)) worst = { p, short };
  }
  return worst?.p ?? null;
}

interface Candidate {
  readonly reason: TradeReason;
  readonly help: number;
}
/** Every factor that is not already neutral, with what the gap gains without it; in the spec's tie order. */
function candidates(s: FranchiseState, offer: TradeOffer): Candidate[] {
  const team = offer.partner;
  const made = decide(s, offer);
  const out: Candidate[] = [];
  const without = (n: Neutral): number => round6(decide(s, offer, n).gap - made.gap);
  for (const [code, side] of [["opinionGive", offer.give], ["opinionGet", offer.get]] as const) {
    for (const id of [...side].sort(cmp)) {
      const p = rated(s).get(id) as SpecRated;
      const read = specOpinion(s, team, p);
      if (read !== p.overall) out.push({ reason: { code, playerId: id, direction: read < p.overall ? "lower" : "higher" }, help: without({ player: id }) });
    }
  }
  // Ruling (m6b, the reason table): only a position someone in the offer plays.
  const offered = new Set([...offer.give, ...offer.get].map((id) => rated(s).get(id)?.position));
  for (const position of POSITIONS) {
    const m = styleOf(s, team)[position] ?? 1;
    if (m !== 1 && offered.has(position)) out.push({ reason: { code: "style", position, direction: m < 1 ? "less" : "more" }, help: without({ position }) });
  }
  if (office.contender.starterFactor !== 1 && contender(s, team)) out.push({ reason: { code: "contender", ...record(s, team) }, help: without("contender") });
  const kept = new Set(made.after.map((p) => p.id));
  for (const id of [...offer.give].sort(cmp)) {
    if (kept.has(id)) continue;
    const p = rated(s).get(id) as SpecRated;
    out.push({ reason: { code: "noRosterSpot", playerId: id }, help: round6(baseOf(s, team, p, null) * data.tradeAi.need.bench) });
  }
  return out;
}

/** A team's free players: on no roster. */
const freeOf = (s: FranchiseState): Free => {
  const held = new Set(Object.values(s.rosters).flat());
  const open = [...rated(s).values()].filter((x) => !held.has(x.id));
  return (p, signed) => open.filter((x) => x.position === p && !signed.has(x.id));
};

/** The partner's real roster after the trade: the fill rule on its own eye, from the players free now. */
const realFill = (s: FranchiseState, offer: TradeOffer): ReturnType<typeof specFill> => specFill(s, offer.partner, tradedAway(s, offer).gets, SIZE, freeOf(s), null);

/** The first position the partner's real roster leaves outside its limits, or null. */
function partnerOut(s: FranchiseState, offer: TradeOffer): TradeAnswer | null {
  const { roster } = realFill(s, offer);
  for (const position of POSITIONS) {
    const count = roster.filter((p) => p.position === position).length;
    const { min, max } = limits[position];
    if (count < min || count > max) return { code: "invalidRoster", teamId: offer.partner, position, count, min, max };
  }
  return null;
}

function specReason(s: FranchiseState, offer: TradeOffer): TradeReason {
  let best: Candidate = { reason: { code: "value" }, help: 0 };
  for (const c of candidates(s, offer)) if (c.help >= office.reasonMin && c.help > best.help) best = c;
  return best.reason;
}

/** The partner's answer to an offer that is legal. */
function specJudge(s: FranchiseState, offer: TradeOffer): TradeAnswer {
  const made = decide(s, offer);
  if (made.gap < MARGIN) return { code: "refused", reason: specReason(s, offer) };
  const need = needAt(s, offer.partner, rosterRated(s, offer.partner), made.after);
  return need === null ? { code: "accepted" } : { code: "createsNeed", teamId: offer.partner, position: need };
}

// ---------------------------------------------------------------- offers

/** A random offer with the cuts it needs, from the given sizes (1 to 3 a side). */
function randomOffer(s: FranchiseState, rand: () => number, give?: number, get?: number): TradeOffer {
  const partners = aiTeams(s);
  const partner = partners[Math.floor(rand() * partners.length)] as TeamId;
  const take = (from: string[], k: number): string[] => Array.from({ length: k }, () => from.splice(Math.floor(rand() * from.length), 1)[0] as string);
  const mine = rosterRated(s).sort(better).map((p) => p.id);
  const theirs = rosterRated(s, partner).sort(better).map((p) => p.id);
  // Half the offers give from the user's best 25 and ask for the partner's lower half, so that many are accepted.
  const rich = rand() < 0.5;
  const nGive = give ?? 1 + Math.floor(rand() * 3);
  const nGet = get ?? 1 + Math.floor(rand() * 3);
  const g = take(rich ? mine.slice(0, 25) : [...mine], nGive);
  const t = take(rich ? theirs.slice(25) : [...theirs], nGet);
  const over = Math.max(0, mine.length - nGive + nGet - SIZE);
  if (over === 0) return { partner, give: g, get: t };
  const count = (p: Position): number => rosterRated(s).filter((x) => x.position === p).length;
  const cuts = take(mine.filter((id) => !g.includes(id) && count((rated(s).get(id) as SpecRated).position) > limits[(rated(s).get(id) as SpecRated).position].min), over);
  return { partner, give: g, get: t, cuts };
}

interface Asked {
  readonly state: FranchiseState;
  readonly offer: TradeOffer;
  readonly answer: TradeAnswer;
  readonly preview: ReturnType<typeof evaluateTrade>;
  readonly record: unknown;
  readonly moves: readonly MoveRecord[] | undefined;
}
const JUDGED = new Set(["accepted", "refused", "createsNeed"]);

function ask(state: FranchiseState, offer: TradeOffer): Asked {
  const out = proposeTrade(state, data, offer);
  return { state, offer, answer: out.answer, preview: evaluateTrade(state, data, offer), record: out.trade, moves: out.moves };
}

const SEED = 8801;
/** Seeded offers: week 1 and after week 6 (so some teams contend), two leagues. */
let sample: Asked[] = [];
let judged: Asked[] = [];
beforeAll(() => {
  const rand = prng(8800);
  for (const seed of [SEED, SEED + 1]) {
    for (const [state, n] of [[league(seed), 350], [played(league(seed), 6), 400]] as const) {
      for (let i = 0; i < n; i++) sample.push(ask(state, i % 2 === 0 ? randomOffer(state, rand, 1, 1) : randomOffer(state, rand)));
      // Two and three for one, where the other side has no room.
      for (let i = 0; i < 150; i++) sample.push(ask(state, randomOffer(state, rand, 2 + (i % 2), 1)));
    }
  }
  sample = sample.filter((a) => a.answer.code !== "badOffer");
  judged = sample.filter((a) => JUDGED.has(a.answer.code));
}, 120_000);

const refusals = (): { a: Asked; reason: TradeReason }[] => judged.flatMap((a) => (a.answer.code === "refused" ? [{ a, reason: a.answer.reason }] : []));

// ---------------------------------------------------------------- the switch

describe("Switch: settings.office.opinions", () => {
  const opts = { seed: SEED, userTeam: USER, draftSlot: "random" as const };

  it("createFranchise with opinions on and moves off is badOffice", () => {
    for (const o of [{ opinions: true }, { moves: false, opinions: true }, { opinions: true, money: true }]) {
      const r = createFranchise(data, { ...opts, office: o });
      expect(r.ok ? "ok" : r.error.code, JSON.stringify(o)).toBe("badOffice");
    }
    expect(value(createFranchise(data, { ...opts, office: { moves: true, opinions: true } })).settings.office).toStrictEqual({ moves: true, opinions: true, money: false });
  });

  it("a save like that is badSave; with moves on it loads", () => {
    const load = (s: FranchiseState): string => {
      const parsed = parseFranchiseSave(roundTrip(s));
      if (!parsed.ok) return parsed.reason;
      const r = restoreFranchise(parsed.state, data, BUILD_A);
      return r.ok ? "ok" : r.error.code;
    };
    const s = league(SEED);
    expect(load(s)).toBe("ok");
    expect(load({ ...s, settings: { ...s.settings, office: { moves: false, opinions: true, money: false } } })).toBe("badSave");
  });
});

// ---------------------------------------------------------------- the data file

describe("Data: data/franchise/office.json", () => {
  it("holds errorScale, coachLevel 1, scoutQuality 1, the contender numbers and reasonMin", () => {
    expect(office.opinion.errorScale).toBeGreaterThan(0);
    expect(office.opinion.coachLevel).toBe(1);
    expect(office.opinion.scoutQuality).toBe(1);
    expect(office.contender).toStrictEqual({ minGames: 4, winPct: 0.5, starterFactor: 1.1 });
    expect(office.reasonMin).toBeGreaterThan(0);
  });

  it("has every draft-ai style and no other", () => {
    expect(Object.keys(office.styles).sort()).toEqual(Object.keys(data.draftAi.styles).sort());
  });

  it("the loader refuses a missing or extra style, and the schema a bad number", () => {
    const files = rawFiles();
    const raw = files.office as { styles: Record<string, unknown>; opinion: Record<string, number> };
    const [first, ...rest] = Object.keys(raw.styles);
    const load = (styles: Record<string, unknown>): string => {
      try {
        parseFranchiseData({ ...files, office: { ...raw, styles } }, gameData());
        return "loaded";
      } catch (e) {
        return (e as Error).message;
      }
    };
    expect(load(raw.styles)).toBe("loaded");
    expect(load(Object.fromEntries(rest.map((k) => [k, raw.styles[k]])))).toContain(first);
    expect(load({ ...raw.styles, zoneBlitz: {} })).toContain("zoneBlitz");
    expect(officeSchema.safeParse({ ...raw, opinion: { ...raw.opinion, errorScale: -1 } }).success).toBe(false);
  });
});

// ---------------------------------------------------------------- opinion

describe("A team's opinion", () => {
  it("is public overall + errorSd x errorScale x coachLevel x scoutQuality x the stream 17 draw, clamped, not rounded", () => {
    const s = league(SEED);
    let fraction = 0;
    let moved = 0;
    for (const team of aiTeams(s)) {
      for (const p of [...rosterRated(s), ...rosterRated(s, team)]) {
        const got = opinion(s, data, team, p);
        expect(got).toBeCloseTo(specOpinion(s, team, p), 9);
        if (got !== Math.round(got)) fraction++;
        if (got !== p.overall) moved++;
      }
    }
    expect(fraction).toBeGreaterThan(1000);
    expect(moved).toBeGreaterThan(1000);
  });

  it("each of errorScale, coachLevel and scoutQuality scales the misreading, and at 0 there is none", () => {
    const s = league(SEED);
    const team = aiTeams(s).find((t) => profile(s, t).errorSd > 1) as TeamId;
    const men = rosterRated(s, team).filter((p) => p.overall > 30 && p.overall < 75).slice(0, 20);
    const plain = men.map((p) => opinion(s, data, team, p) - p.overall);
    for (const key of ["errorScale", "coachLevel", "scoutQuality"] as const) {
      const times = (k: number): FranchiseData => ({ ...data, office: { ...office, opinion: { ...office.opinion, [key]: office.opinion[key] * k } } });
      men.forEach((p, i) => {
        expect(opinion(s, times(2), team, p) - p.overall).toBeCloseTo(2 * (plain[i] as number), 9);
        expect(opinion(s, times(0), team, p)).toBe(p.overall);
      });
    }
  });

  it("is clamped to 0 to 99", () => {
    const s = league(SEED);
    const wild: FranchiseData = { ...data, office: { ...office, opinion: { ...office.opinion, errorScale: 1000 } } };
    const seen = new Set(aiTeams(s).flatMap((t) => rosterRated(s, t).map((p) => opinion(s, wild, t, p))));
    expect(Math.min(...seen)).toBe(0);
    expect(Math.max(...seen)).toBe(99);
  });

  it("B2: nothing but seed, season, team and player enters it; a new season draws again", () => {
    const s = league(SEED);
    const team = "T03";
    const men = [...rosterRated(s), ...rosterRated(s, team)];
    const view = (x: FranchiseState): number[] => men.map((p) => opinion(x, data, team, p));
    const base = view(s);
    const moved = { ...played(s, 6), rosters: { ...s.rosters, [team]: ids(s), [USER]: ids(s, team) }, trades: [{ seasonIndex: 0, week: 1, partner: team, give: ["a"], get: ["b"], answer: { code: "accepted" as const, valueBefore: 0, valueAfter: 0, gap: 0, margin: 0 } }] };
    expect(view(moved)).toEqual(base);
    expect(view({ ...s, players: [...s.players] })).toEqual(base);
    expect(view({ ...s, season: { ...s.season, index: s.season.index + 1 } })).not.toEqual(base);
    expect(view({ ...s, seed: s.seed + 1 })).not.toEqual(base);
    expect(view(s)).toEqual(base);
  });

  it("replacement-level men have no misreading", () => {
    const s = league(SEED);
    for (const team of aiTeams(s)) {
      const eye = teamEye(s, data, team);
      for (const p of POSITIONS) {
        const man = { id: `~${p}1`, position: p, overall: office.replacement[p] };
        expect(eye.base(man)).toBeCloseTo(data.tradeAi.positionWeight[p] * (styleOf(s, team)[p] ?? 1) * specCurve(data.tradeAi.valueCurve, man.overall), 9);
      }
    }
  });
});

// ---------------------------------------------------------------- value: style, roles, contender

describe("Value to a team", () => {
  it("is position weight x style multiplier x curve(opinion) x role factor, 1 where the style lists none", () => {
    const s = league(SEED);
    const styles = new Set<string>();
    for (const team of aiTeams(s)) {
      styles.add(profile(s, team).style);
      const eye = teamEye(s, data, team);
      expect(eye.factor("starter")).toBeCloseTo(data.tradeAi.need.starter, 12);
      expect(eye.factor("bench")).toBeCloseTo(data.tradeAi.need.bench, 12);
      for (const p of rosterRated(s, team)) expect(eye.base(p)).toBeCloseTo(baseOf(s, team, p, null), 9);
    }
    expect(styles.size).toBeGreaterThan(4);
  });

  it("O4: a contender values the same starter starterFactor more than with a losing record, and his backup the same", () => {
    const s = league(SEED);
    for (const team of ["T01", "T02", "T09"]) {
      const win = teamEye(withRecord(s, team, "WWWW"), data, team);
      const lose = teamEye(withRecord(s, team, "LLLL"), data, team);
      for (const p of rosterRated(s, team)) {
        const v = (e: typeof win, role: "starter" | "bench"): number => e.base(p) * e.factor(role);
        expect(v(win, "starter")).toBeCloseTo(v(lose, "starter") * office.contender.starterFactor, 9);
        expect(v(win, "bench")).toBeCloseTo(v(lose, "bench"), 12);
      }
    }
  });

  it("contends from minGames finished at winPct or better, a tie counting half", () => {
    const s = league(SEED);
    const boost = (record: string): number => {
      const e = teamEye(withRecord(s, "T01", record), data, "T01");
      return e.factor("starter") / data.tradeAi.need.starter;
    };
    const yes = office.contender.starterFactor;
    expect(boost("")).toBeCloseTo(1, 12);
    expect(boost("WWW")).toBeCloseTo(1, 12);
    expect(boost("WWLL")).toBeCloseTo(yes, 12);
    expect(boost("WLTT")).toBeCloseTo(yes, 12);
    expect(boost("WLLT")).toBeCloseTo(1, 12);
    expect(boost("WTTT")).toBeCloseTo(yes, 12);
    expect(boost("LLLWW")).toBeCloseTo(1, 12);
  });

  it("the cuts an AI team makes when a week closes follow its own eye", () => {
    let differs = 0;
    const s = league(SEED);
    for (const team of aiTeams(s)) {
      const extra = boardOrder(undrafted(s), data.overallWeights).find((p) => (rated(s).get(p.id) as SpecRated).position === "WR") as { id: string };
      const over = { ...s, rosters: { ...s.rosters, [team]: [...ids(s, team), extra.id] }, numbers: { ...s.numbers, [extra.id]: 99 } };
      const roster = rosterRated(over, team);
      const want = specFill(over, team, roster, SIZE, () => [], null).cut;
      const got = (fillLeague(over, data, 1).moves ?? []).filter((m) => m.teamId === team && m.kind === "cut").map((m) => m.playerId);
      expect(got, team).toEqual(want);
      const plain = (fillLeague(off(over), data, 1).moves ?? []).filter((m) => m.teamId === team && m.kind === "cut").map((m) => m.playerId);
      if (plain.join() !== got.join()) differs++;
    }
    expect(differs).toBeGreaterThan(3);
  });

  it("free players an AI team might sign get its opinion too", () => {
    let differs = 0;
    const s = league(SEED);
    for (const team of aiTeams(s)) {
      const gone = rosterRated(s, team).filter((p) => p.position === "WR").sort(better).at(-1) as SpecRated;
      const short = { ...s, rosters: { ...s.rosters, [team]: ids(s, team).filter((id) => id !== gone.id) } };
      const held = new Set(Object.values(short.rosters).flat());
      const free: Free = (p, signed) => [...rated(short).values()].filter((x) => x.position === p && !held.has(x.id) && !signed.has(x.id));
      const want = specFill(short, team, rosterRated(short, team), SIZE, free, null).signed;
      const got = (fillLeague(short, data, 1).moves ?? []).filter((m) => m.teamId === team && m.kind === "sign").map((m) => m.playerId);
      expect(got, team).toEqual(want);
      const plain = (fillLeague(off(short), data, 1).moves ?? []).filter((m) => m.teamId === team && m.kind === "sign").map((m) => m.playerId);
      if (plain.join() !== got.join()) differs++;
    }
    expect(differs).toBeGreaterThan(3);
  }, 60_000);
});

// ---------------------------------------------------------------- what comes back

describe("What comes back", () => {
  it("evaluateTrade: legality as step A; where only the judgment is left, notAsked with values.partner null and the user's side public", () => {
    let asked = 0;
    let illegal = 0;
    for (const { state, offer, preview } of sample) {
      const a = evaluateTrade(off(state), data, offer);
      expect(preview.values?.partner ?? null).toBeNull();
      expect(preview.values?.user).toStrictEqual(a.values?.user);
      if (["accepted", "valueTooLow", "createsNeed"].includes(a.answer.code)) {
        // Legality is A's rule on the cuts this team would make, which go by its own eye.
        const out = partnerOut(state, offer);
        expect(preview.answer).toStrictEqual(out ?? { code: "notAsked" });
        if (out === null) asked++;
      } else if (a.answer.code !== "invalidRoster" || a.answer.teamId === USER) {
        expect(preview.answer).toStrictEqual(a.answer);
        illegal++;
      }
    }
    expect(asked).toBeGreaterThan(1000);
    // At least the other legality answers, each the same as step A's.
    const s = league(SEED);
    const theirs = ids(s, "T01")[0] as string;
    for (const [state, offer] of [
      [s, { partner: "T01", give: [theirs], get: [theirs] }],
      [s, { partner: USER, give: [ids(s)[0] as string], get: [ids(s)[1] as string] }],
      [s, { partner: "T01", give: [theirs], get: [ids(s, "T01")[1] as string] }],
      [s, { partner: "T01", give: [ids(s)[0] as string], get: [theirs, ids(s, "T01")[1] as string] }],
      [{ ...s, phase: "playoffs" }, { partner: "T01", give: [ids(s)[0] as string], get: [theirs] }],
      [played(s, data.tradeAi.tradeDeadline.afterWeek + 1), { partner: "T01", give: [ids(s)[0] as string], get: [theirs] }],
    ] as [FranchiseState, TradeOffer][]) {
      const want = evaluateTrade(off(state), data, offer).answer;
      expect(evaluateTrade(state, data, offer).answer).toStrictEqual(want);
      expect(proposeTrade(state, data, offer).answer).toStrictEqual(want);
      illegal++;
    }
    expect(illegal).toBeGreaterThanOrEqual(6);
  });

  it("an even offer's preview is the same however wrong or styled the team is", () => {
    const wild: FranchiseData = { ...data, office: { ...office, opinion: { ...office.opinion, errorScale: 20 }, styles: Object.fromEntries(Object.keys(office.styles).map((k) => [k, { QB: 3, WR: 0.2 }])) } };
    let n = 0;
    for (const { state, offer, preview } of sample) {
      if (offer.give.length !== 1 || offer.get.length !== 1 || preview.answer.code !== "notAsked" || (preview.moves ?? []).length !== 0) continue;
      expect(JSON.stringify(evaluateTrade(state, wild, offer))).toBe(JSON.stringify(preview));
      if (++n === 200) break;
    }
    expect(n).toBe(200);
  });

  it("proposeTrade answers only accepted, createsNeed or refused with a reason, and no number of the partner's", () => {
    const shapes: Record<string, string[]> = { opinionGive: ["code", "direction", "playerId"], opinionGet: ["code", "direction", "playerId"], style: ["code", "direction", "position"], contender: ["code", "losses", "ties", "wins"], noRosterSpot: ["code", "playerId"], value: ["code"] };
    for (const { answer } of judged) {
      if (answer.code === "accepted") expect(Object.keys(answer)).toEqual(["code"]);
      else if (answer.code === "createsNeed") expect(Object.keys(answer).sort()).toEqual(["code", "position", "teamId"]);
      else {
        expect(Object.keys(answer).sort()).toEqual(["code", "reason"]);
        const reason = (answer as { reason: TradeReason }).reason;
        expect(Object.keys(reason).sort()).toEqual(shapes[reason.code]);
      }
    }
    expect(new Set(judged.map((a) => a.answer.code))).toEqual(new Set(["accepted", "createsNeed", "refused"]));
  });

  it("an accepted record holds the partner's numbers at public overalls, which can be under the margin or negative", () => {
    const accepted = judged.filter((a) => a.answer.code === "accepted");
    let negative = 0;
    for (const { state, offer, record } of accepted) {
      const pub = evaluateTrade(off(state), data, offer).values?.partner;
      const got = (record as { answer: unknown }).answer;
      expect(got).toStrictEqual({ code: "accepted", valueBefore: pub?.valueBefore, valueAfter: pub?.valueAfter, gap: pub?.gap, margin: MARGIN });
      if ((pub?.gap ?? 0) < 0) negative++;
    }
    expect(accepted.length).toBeGreaterThan(50);
    expect(negative).toBeGreaterThan(0);
  });

  it("an accepted trade loads again from a save, negative gap and all", () => {
    const one = judged.find((a) => a.answer.code === "accepted" && (a.record as { answer: { gap: number } }).answer.gap < 0) as Asked;
    const after = proposeTrade(one.state.season.results.length === 0 ? one.state : league(one.state.seed), data, one.offer);
    const parsed = parseFranchiseSave(roundTrip(after.state));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(restoreFranchise(parsed.state, data, BUILD_A).ok).toBe(true);
  });
});

// ---------------------------------------------------------------- the answer and the reason

describe("The answer", () => {
  it("B4, B6: every judged answer is the one the spec's model gives, over more than 1,000 offers", () => {
    expect(judged.length).toBeGreaterThan(1000);
    const wrong = judged.filter((a) => JSON.stringify(specJudge(a.state, a.offer)) !== JSON.stringify(sorted(a.answer, specJudge(a.state, a.offer))));
    expect(wrong.slice(0, 3).map((a) => ({ offer: a.offer, got: a.answer, want: specJudge(a.state, a.offer) }))).toEqual([]);
    expect(wrong.length).toBe(0);
    // B4: nothing accepted lowers the team's own value.
    for (const a of judged) if (a.answer.code === "accepted") expect(decide(a.state, a.offer).gap).toBeGreaterThanOrEqual(MARGIN);
  }, 60_000);

  it("O2: the reason named is a factor whose removal raises the gap by reasonMin or more; 'value' only when none does", () => {
    const list = refusals();
    for (const { a, reason } of list) {
      const all = candidates(a.state, a.offer);
      const most = Math.max(0, ...all.map((c) => c.help));
      if (reason.code === "value") expect(most).toBeLessThan(office.reasonMin);
      else {
        const named = all.find((c) => JSON.stringify(c.reason) === JSON.stringify(sorted(reason, c.reason)));
        expect(named, JSON.stringify({ offer: a.offer, reason, all })).toBeDefined();
        expect(named?.help).toBeGreaterThanOrEqual(office.reasonMin);
        expect(named?.help).toBe(most);
      }
    }
    expect(list.length).toBeGreaterThan(300);
  }, 60_000);

  it("B6: a factor that is already neutral is never named", () => {
    for (const { a, reason } of refusals()) {
      if (reason.code === "style") expect(styleOf(a.state, a.offer.partner)[reason.position] ?? 1).not.toBe(1);
      if (reason.code === "contender") expect(contender(a.state, a.offer.partner)).toBe(true);
    }
    // With no misreading, style or starter factor, only noRosterSpot and value are left.
    const flat: FranchiseData = { ...data, office: { ...office, opinion: { ...office.opinion, errorScale: 0 }, styles: Object.fromEntries(Object.keys(office.styles).map((k) => [k, {}])), contender: { ...office.contender, starterFactor: 1 } } };
    const codes = new Set<string>();
    for (const { a } of refusals().slice(0, 300)) {
      const r = proposeTrade(a.state, flat, a.offer).answer;
      if (r.code === "refused") codes.add(r.reason.code);
    }
    expect([...codes].filter((c) => c !== "noRosterSpot" && c !== "value")).toEqual([]);
  });

  it("a factor is named only when it helps by at least reasonMin", () => {
    const high: FranchiseData = { ...data, office: { ...office, reasonMin: 1e9 } };
    for (const { a } of refusals().slice(0, 100)) expect(proposeTrade(a.state, high, a.offer).answer).toStrictEqual({ code: "refused", reason: { code: "value" } });
  });

  it("two factors that help equally: the lower player id is named", () => {
    const s = league(SEED);
    // A misreading so large that every opinion is 0 or 99, so two equal receivers read at 0 weigh the same.
    const wild: FranchiseData = { ...data, office: { ...office, opinion: { ...office.opinion, errorScale: 1e6 } } };
    const receivers = (team: TeamId): string[] => rosterRated(s, team).filter((p) => p.position === "WR").map((p) => p.id).sort(cmp);
    let n = 0;
    for (const a of receivers(USER)) {
      for (const b of receivers(USER).filter((x) => x > a)) {
        const made = { ...s, players: s.players.map((p) => (p.id === a || p.id === b ? flatPlayer(p.id, "WR", 95, p.name) : p)) };
        for (const team of aiTeams(s)) {
          const read = (id: string): number => specOpinion(made, team, rated(made).get(id) as SpecRated, wild);
          const get = receivers(team).filter((id) => read(id) === 0).slice(0, 2);
          if (get.length < 2 || read(a) !== 0 || read(b) !== 0) continue;
          const got = proposeTrade(made, wild, { partner: team, give: [b, a], get }).answer;
          if (got.code !== "refused") continue;
          expect(got.reason, `${team} ${a} ${b}`).toStrictEqual({ code: "opinionGive", playerId: a, direction: "lower" });
          n++;
        }
      }
    }
    expect(n).toBeGreaterThan(0);
  });

  it("O3: over seeded offers every reason code comes up, and none is more than 70% of refusals", () => {
    const list = refusals();
    const counts: Record<string, number> = { opinionGive: 0, opinionGet: 0, style: 0, contender: 0, noRosterSpot: 0, value: 0 };
    for (const { reason } of list) counts[reason.code] = (counts[reason.code] ?? 0) + 1;
    console.log("O3 refusals", list.length, counts);
    for (const [code, n] of Object.entries(counts)) {
      expect(n, code).toBeGreaterThan(0);
      expect(n / list.length, code).toBeLessThanOrEqual(0.7);
    }
  });

  it("B1: asked 100 times, with other offers between and after a reload, one answer", () => {
    const picks = [refusals().find((r) => r.reason.code !== "value")?.a, judged.find((a) => a.answer.code === "accepted"), judged.find((a) => a.answer.code === "createsNeed")] as Asked[];
    const others = judged.slice(0, 40);
    for (const { state, offer, answer } of picks) {
      for (let i = 0; i < 100; i++) {
        const o = others[i % others.length] as Asked;
        evaluateTrade(o.state, data, o.offer);
        if (i % 5 === 0) proposeTrade(o.state, data, o.offer);
        expect(proposeTrade(state, data, offer).answer).toStrictEqual(answer);
      }
      const parsed = parseFranchiseSave(roundTrip(state));
      if (!parsed.ok) throw new Error(parsed.message);
      const restored = value(restoreFranchise(parsed.state, data, BUILD_A)).state;
      expect(proposeTrade(restored, data, offer).answer).toStrictEqual(answer);
    }
  }, 60_000);

  it("the real cuts after an accepted uneven trade are the ones the team's eye makes", () => {
    let n = 0;
    let differs = 0;
    for (const a of judged) {
      if (a.answer.code !== "accepted" || a.offer.give.length <= a.offer.get.length) continue;
      const { before } = tradedAway(a.state, a.offer);
      const cut = realFill(a.state, a.offer).cut;
      const got = (a.moves ?? []).filter((m) => m.teamId === a.offer.partner && m.kind === "cut").map((m) => m.playerId);
      expect(before.length).toBe(SIZE);
      expect(got).toEqual(cut);
      expect((a.preview.moves ?? []).filter((m) => m.teamId === a.offer.partner && m.kind === "cut").map((m) => m.playerId)).toEqual(cut);
      const plain = (proposeTrade(off(a.state), data, a.offer).moves ?? []).filter((m) => m.teamId === a.offer.partner && m.kind === "cut").map((m) => m.playerId);
      if (plain.length > 0 && plain.join() !== got.join()) differs++;
      n++;
    }
    expect(n).toBeGreaterThan(10);
    expect(differs).toBeGreaterThan(0);
  });

  it("createsNeed goes by public overalls: a man the team underrates still leaves no hole", () => {
    const list = judged.filter((a) => a.answer.code === "createsNeed");
    expect(list.length).toBeGreaterThan(5);
    for (const a of list) {
      const made = decide(a.state, a.offer);
      expect((a.answer as { position: Position }).position).toBe(needAt(a.state, a.offer.partner, rosterRated(a.state, a.offer.partner), made.after));
    }
  });

  it("who starts is public: roles go by public overall even where the team rates the backup higher", () => {
    const s = league(SEED);
    let inverted = 0;
    for (const team of aiTeams(s)) {
      const roster = rosterRated(s, team);
      const roles = new Map(rosterValues(roster, rosterLimits(data), data.tradeAi, null, teamEye(s, data, team)).map((v) => [v.playerId, v.role]));
      for (const position of POSITIONS) {
        const at = roster.filter((p) => p.position === position).sort(better);
        at.forEach((p, i) => expect(roles.get(p.id), `${team} ${p.id}`).toBe(i < limits[position].min ? "starter" : "bench"));
        const starters = at.slice(0, limits[position].min);
        if (at.slice(limits[position].min).some((b) => starters.some((x) => specOpinion(s, team, b) > specOpinion(s, team, x)))) inverted++;
      }
    }
    // Not a spec number: without such men the check above would prove nothing.
    expect(inverted).toBeGreaterThan(0);
  });
});

/** `a` with its keys in `like`'s order, so a JSON comparison is about values. */
function sorted<T>(a: T, like: unknown): T {
  if (a === null || typeof a !== "object" || like === null || typeof like !== "object") return a;
  const keys = [...Object.keys(like), ...Object.keys(a).filter((k) => !Object.hasOwn(like, k))].filter((k) => Object.hasOwn(a, k));
  return Object.fromEntries(keys.map((k) => [k, sorted((a as Record<string, unknown>)[k], (like as Record<string, unknown>)[k])])) as T;
}

// ---------------------------------------------------------------- B3, read strictly

/** The league with two teams' rosters and drafts swapped, so `b` holds exactly what `a` held. */
function swapped(s: FranchiseState, a: TeamId, b: TeamId): FranchiseState {
  return { ...s, rosters: { ...s.rosters, [a]: ids(s, b), [b]: ids(s, a) }, draft: { ...s.draft, slots: s.draft.slots.map((t) => (t === a ? b : t === b ? a : t)) } };
}

describe("B3, read strictly (ruling: a different outcome on at least 10% of close offers)", () => {
  /** Close offers to pairs of teams given each other's rosters and drafts, and how many end differently (Joseph, 2026-12-27: close in trade value). */
  function measure(leagues: readonly FranchiseState[], files: FranchiseData = data): { close: number; differ: number } {
    const rand = prng(8803);
    let close = 0;
    let differ = 0;
    for (const s of leagues) {
      const teams = aiTeams(s);
      for (let k = 0; k + 1 < teams.length; k += 2) {
        const a = teams[k] as TeamId;
        const b = teams[k + 1] as TeamId;
        const sb = swapped(s, a, b);
        let found = 0;
        for (let tries = 0; tries < 600 && found < 12; tries++) {
          const give = ids(s)[Math.floor(rand() * SIZE)] as string;
          const get = ids(s, a)[Math.floor(rand() * SIZE)] as string;
          const offer: TradeOffer = { partner: a, give: [give], get: [get] };
          const pub = evaluateTrade(off(s), files, offer);
          // Close: the public gap is within one margin of the margin, and the offer is legal.
          const gap = pub.values?.partner?.gap;
          if (gap === undefined || !["accepted", "valueTooLow"].includes(pub.answer.code) || Math.abs(gap - MARGIN) > MARGIN) continue;
          const mine = proposeTrade(s, files, offer).answer.code;
          const theirs = proposeTrade(sb, files, { ...offer, partner: b }).answer.code;
          if (!JUDGED.has(mine) || !JUDGED.has(theirs)) continue;
          found++;
          close++;
          if ((mine === "accepted") !== (theirs === "accepted")) differ++;
        }
      }
    }
    return { close, differ };
  }

  it("two teams with identical rosters and drafts differ on accepted-or-not for 1 in 10 close offers", () => {
    const { close, differ } = measure([league(SEED), league(SEED + 1)]);
    console.log("B3 close offers", close, "different outcome", differ, (differ / close).toFixed(4));
    expect(close).toBeGreaterThan(200);
    expect(differ / close).toBeGreaterThanOrEqual(0.1);
  }, 60_000);

  it("so do they with injuries, rotation and training on, six weeks in, with no team's record known", () => {
    const full = loadFranchise();
    const leagues = [SEED, SEED + 1].map((seed) => {
      const made = value(createFranchiseSave(full, { seed, userTeam: USER, draftSlot: "random", office: { moves: true, opinions: true }, roster: { depth: true, rotation: true, injuries: true }, training: true }, BUILD_A));
      let s = value(runDraft({ ...made, draft: { ...made.draft, autoDraft: true } }, full)).state;
      for (let week = 1; week <= 6; week++) s = value(simFranchiseWeek(s, full, { includeUser: true })).state;
      expect(s.injuries?.length ?? 0).toBeGreaterThan(0);
      // Both teams get the same record, so only the opinions can part them.
      return { ...s, season: { ...s.season, results: s.season.results.map((r) => ({ ...r, score: { home: 10, away: 10 } })) } };
    });
    const { close, differ } = measure(leagues, full);
    console.log("B3 with M5 close offers", close, "different outcome", differ, (differ / close).toFixed(4));
    expect(close).toBeGreaterThan(200);
    expect(differ / close).toBeGreaterThanOrEqual(0.1);
  }, 120_000);
});

// ---------------------------------------------------------------- B5

describe("B5: opinions off", () => {
  it("answers, previews and records never read the opinion, styles, contender or reasonMin", () => {
    const wild: FranchiseData = { ...data, office: { ...office, opinion: { errorScale: 50, coachLevel: 3, scoutQuality: 3 }, styles: Object.fromEntries(Object.keys(office.styles).map((k) => [k, { QB: 9, K: 9 }])), contender: { minGames: 1, winPct: 0, starterFactor: 9 }, reasonMin: 100 } };
    for (const { state, offer } of sample.filter((_, i) => i % 7 === 0)) {
      const s = off(state);
      const a = proposeTrade(s, data, offer);
      expect(proposeTrade(s, wild, offer)).toStrictEqual(a);
      expect(evaluateTrade(s, wild, offer)).toStrictEqual(evaluateTrade(s, data, offer));
      expect(["notAsked", "refused"]).not.toContain(a.answer.code);
      expect(a.answer.code === "createsNeed" ? "baseline" in a.answer : true).toBe(true);
      if (a.answer.code === "accepted") expect("gap" in a.answer && a.answer.gap >= MARGIN).toBe(true);
    }
  });
});
