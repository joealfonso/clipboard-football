// Spec-derived tests of "With M5's rosters on" (rulings 1 to 8, docs/specs/m6b-trade-answers-build.md),
// with m6a-roster-moves-build.md and m5-rosters-systems.md behind them. Expected values are worked out
// here from the data files and the spec's formulas: position weight x style x curve(opinion), then
// snap share x games he can play, or the starter and bench factors.

import { describe, expect, it } from "vitest";
import { POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import type { FranchiseBuild, FranchiseData, FranchiseState, MoveRecord, PlayerInjury, RosterSettings, TeamId, TradeOffer, TradeReason } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import { createFranchise, evaluateMove, evaluateTrade, fillLeague, fillRoster, freeAgents, gamesLeft, makeMove, needModel, openWeek, proposeTrade, publicEye, restoreFranchise, rosterNeeds, rosterValues, runDraft, simFranchiseGame, simFranchiseWeek, stampBuild, teamHurt, weekPlayers } from "../../src/franchise/index";
import type { RatedPlayer } from "../../src/franchise/index";
import { draftProfiles } from "../../src/franchise/draft-ai";
import { teamEye } from "../../src/franchise/opinion";
import { idKey, shortStream } from "../../src/franchise/streams";
import { normal } from "../../src/loop/league";
import { missing, withRates } from "./spec-m5-injuries-support";
import { fabricated } from "./spec-playoffs-support";
import { specCurve, specLimits, specOverall } from "./spec-support";
import { withResults } from "./spec-trades-support";
import { loadFranchiseData, must } from "./support";

const data = loadFranchiseData();
const limits = specLimits(data);
const USER = "T00";
const BUILD: FranchiseBuild = { dataHash: "d", franchiseDataHash: "f", codeHash: "c" };
const ON: RosterSettings = { depth: true, rotation: true, injuries: true };
const OFFICE = { moves: true, opinions: true, money: false };

const made = must(createFranchise(data, { seed: 41, userTeam: USER, training: false, roster: ON, office: { moves: true, opinions: true } }));
const start = must(runDraft({ ...made, draft: { ...made.draft, autoDraft: true } }, data)).state;
const byId = new Map(start.players.map((p) => [p.id, p]));
const position = (id: string): Position => (byId.get(id) as { position: Position }).position;
const ovr = (id: string): number => specOverall(byId.get(id) as FranchiseState["players"][number], data.overallWeights);
const better = (a: string, b: string): number => ovr(b) - ovr(a) || (a < b ? -1 : 1);
const at = (s: FranchiseState, team: TeamId, p: Position): string[] => (s.rosters[team] as readonly string[]).filter((id) => position(id) === p).sort(better);
const switched = (s: FranchiseState, roster: Partial<RosterSettings>): FranchiseState => ({ ...s, settings: { ...s.settings, roster: { depth: false, rotation: false, injuries: false, ...roster } } });
const plays = (s: FranchiseState, team: TeamId, week: number): boolean => s.season.schedule.some((g) => g.week === week && (g.home === team || g.away === team));
const teamNo = (s: FranchiseState, team: TeamId): number => s.teams.findIndex((t) => t.id === team);

/** Games left, by hand: gamesOut less the team's final games in later weeks. */
const leftFor = (s: FranchiseState, team: TeamId, id: string): number =>
  Math.max(0, ...(s.injuries ?? []).filter((i) => i.playerId === id).map((i) => i.gamesOut - s.season.results.filter((r) => r.week > i.week && (r.home === team || r.away === team)).length));
const rated = (s: FranchiseState, team: TeamId, ids: readonly string[] = s.rosters[team] as readonly string[]): RatedPlayer[] => ids.map((id) => ({ id, position: position(id), overall: ovr(id), out: leftFor(s, team, id) }));

/** Weeks 1 to `week` final with made-up scores, and these men hurt in their team's last game. */
function hurt(s: FranchiseState, week: number, men: readonly (readonly [string, TeamId, number])[]): FranchiseState {
  const now = withResults(s, week);
  const injuries = men.map(([playerId, team, gamesOut]): PlayerInjury => {
    const game = [...now.season.results].reverse().find((r) => r.home === team || r.away === team);
    if (game === undefined) throw new Error(`${team} has no game`);
    return { playerId, gameId: game.gameId, week: game.week, gamesOut };
  });
  return { ...now, injuries };
}

// ---------------------------------------------------------------- the spec's eye

const styleOf = (s: FranchiseState, team: TeamId, d: FranchiseData): Partial<Record<Position, number>> =>
  d.office.styles[draftProfiles(d.draftAi, s.seed, s.teams.length)[teamNo(s, team)]?.style ?? ""] ?? {};

/** public overall + SD x errorScale x coachLevel x scoutQuality x a normal draw of stream 17, clamped, not rounded. */
function opinionOf(s: FranchiseState, team: TeamId, id: string, d: FranchiseData): number {
  const { errorScale, coachLevel, scoutQuality } = d.office.opinion;
  const sd = (draftProfiles(d.draftAi, s.seed, s.teams.length)[teamNo(s, team)]?.errorSd ?? 0) * errorScale * coachLevel * scoutQuality;
  const x = normal(shortStream(s.seed, 17, s.season.index * s.teams.length + teamNo(s, team), idKey(id)));
  return Math.max(0, Math.min(99, ovr(id) + sd * x));
}

function record(s: FranchiseState, team: TeamId): { wins: number; losses: number; ties: number } {
  const mine = s.season.results.filter((r) => r.home === team || r.away === team).map((r) => (r.home === team ? r.score.home - r.score.away : r.score.away - r.score.home));
  return { wins: mine.filter((m) => m > 0).length, losses: mine.filter((m) => m < 0).length, ties: mine.filter((m) => m === 0).length };
}
const contends = (s: FranchiseState, team: TeamId, d: FranchiseData): boolean => {
  const { wins, losses, ties } = record(s, team);
  const n = wins + losses + ties;
  return n >= d.office.contender.minGames && (wins + ties / 2) / n >= d.office.contender.winPct;
};

/** The one factor taken out, if any. */
type Without = { readonly id?: string; readonly style?: Position; readonly contender?: true; readonly healed?: string };

const startersOf = (roster: readonly RatedPlayer[]): Set<string> => new Set(POSITIONS.flatMap((p) => roster.filter((x) => x.position === p).map((x) => x.id).sort(better).slice(0, limits[p].min)));

function worth(s: FranchiseState, team: TeamId, man: RatedPlayer, d: FranchiseData, without: Without = {}): number {
  const read = without.id === man.id ? man.overall : opinionOf(s, team, man.id, d);
  const style = without.style === man.position ? 1 : (styleOf(s, team, d)[man.position] ?? 1);
  return (d.tradeAi.positionWeight[man.position] as number) * style * specCurve(d.tradeAi.valueCurve, read);
}
const sfOf = (s: FranchiseState, team: TeamId, d: FranchiseData, without: Without = {}): number => (without.contender !== true && contends(s, team, d) ? d.office.contender.starterFactor : 1);

/** A roster's value by the team's eye. `model` is M5's need model (its shares are M5's, tested there). */
function total(s: FranchiseState, team: TeamId, roster: readonly RatedPlayer[], d: FranchiseData, without: Without = {}, withModel = true): number {
  const model = withModel ? needModel(s, d, team) : null;
  const needs = model === null ? null : rosterNeeds(roster, model);
  const starters = startersOf(roster);
  const sf = sfOf(s, team, d, without);
  return roster.reduce((sum, man) => {
    const need = needs?.get(man.id);
    const starter = starters.has(man.id);
    const factor = need === undefined ? (starter ? d.tradeAi.need.starter * sf : d.tradeAi.need.bench) : need.share * need.available * (starter ? sf : 1);
    return sum + worth(s, team, man, d, without) * factor;
  }, 0);
}

/** The partner's gain from a 1 for 1 at one position: its counts don't change, so nobody is cut or signed. */
function gapOf(s: FranchiseState, offer: TradeOffer, d: FranchiseData, without: Without = {}, withModel = true): number {
  const before = s.rosters[offer.partner] as readonly string[];
  const after = [...before.filter((id) => !offer.get.includes(id)), ...offer.give];
  const moved = { ...s, rosters: { ...s.rosters, [offer.partner]: after } };
  return total(s, offer.partner, rated(moved, offer.partner, after).map((x) => (x.id === without.healed ? { ...x, out: 0 } : x)), d, without, withModel) - total(s, offer.partner, rated(s, offer.partner), d, without, withModel);
}

function refusal(s: FranchiseState, offer: TradeOffer, d: FranchiseData, withModel = true): TradeReason {
  const made = gapOf(s, offer, d, {}, withModel);
  const [give, get] = [offer.give[0] as string, offer.get[0] as string];
  const candidates: [TradeReason, Without][] = [];
  // Ruling 8: a hurt man he gives, before everything else when the offer would be a yes with him healthy.
  if (withModel && leftFor(s, USER, give) > 0) {
    if (gapOf(s, offer, d, { healed: give }) >= (needModel(s, d, offer.partner) as { requiredMargin: number }).requiredMargin) return { code: "injury", playerId: give };
    candidates.push([{ code: "injury", playerId: give }, { healed: give }]);
  }
  for (const [code, id] of [["opinionGive", give], ["opinionGet", get]] as const) {
    const read = opinionOf(s, offer.partner, id, d);
    if (read !== ovr(id)) candidates.push([{ code, playerId: id, direction: read < ovr(id) ? "lower" : "higher" }, { id }]);
  }
  const multiplier = styleOf(s, offer.partner, d)[position(give)] ?? 1;
  if (multiplier !== 1) candidates.push([{ code: "style", position: position(give), direction: multiplier < 1 ? "less" : "more" }, { style: position(give) }]);
  if (contends(s, offer.partner, d)) candidates.push([{ code: "contender", ...record(s, offer.partner) }, { contender: true }]);
  let best: { reason: TradeReason; help: number } = { reason: { code: "value" }, help: 0 };
  for (const [reason, without] of candidates) {
    const help = gapOf(s, offer, d, without, withModel) - made;
    if (help >= d.office.reasonMin - 1e-9 && help > best.help + 1e-9) best = { reason, help };
  }
  return best.reason;
}

/** 1 for 1 offers at one position: the user's men at depth 0 to 2 for the partner's at 0 to 3. */
function offers(s: FranchiseState, partners: readonly TeamId[], positions: readonly Position[]): TradeOffer[] {
  return partners.flatMap((partner) =>
    positions.flatMap((p) => at(s, USER, p).slice(0, 3).flatMap((give) => at(s, partner, p).slice(0, 4).map((get) => ({ partner, give: [give], get: [get] })))),
  );
}

/** A state after week 5 with hurt starters on a winning team and on the user's. */
const week5 = withResults(start, 5);
const winners = start.teams.map((t) => t.id).filter((t) => t !== USER && contends(week5, t, data));
const losers = start.teams.map((t) => t.id).filter((t) => t !== USER && !contends(week5, t, data));
const [WIN, LOSE] = [winners[0] as TeamId, losers[0] as TeamId];
const injured = hurt(start, 5, [
  [at(start, WIN, "WR")[0] as string, WIN, 6],
  [at(start, WIN, "LB")[1] as string, WIN, 60],
  [at(start, LOSE, "CB")[0] as string, LOSE, 3],
  [at(start, USER, "WR")[1] as string, USER, 4],
]);

// ---------------------------------------------------------------- ruling 1

describe("ruling 1: one model", () => {
  it("with rotation, injuries and opinions on, a man is worth the eye's base x share x available, a contender's starters starterFactor more", () => {
    for (const team of [WIN, LOSE]) {
      const roster = rated(injured, team);
      const model = needModel(injured, data, team);
      if (model === null) throw new Error("no need model");
      const needs = rosterNeeds(roster, model);
      const starters = startersOf(roster);
      const values = rosterValues(roster, limits, data.tradeAi, model, teamEye(injured, data, team));
      expect(values).toHaveLength(roster.length);
      for (const v of values) {
        const man = roster.find((p) => p.id === v.playerId) as RatedPlayer;
        const need = needs.get(v.playerId) as { share: number; available: number };
        const role = starters.has(man.id) ? "starter" : "bench";
        expect(v.role).toBe(role);
        expect([v.share, v.available]).toEqual([need.share, need.available]);
        expect(v.base).toBeCloseTo(worth(injured, team, man, data), 9);
        expect(v.value).toBeCloseTo(worth(injured, team, man, data) * need.share * need.available * (role === "starter" && team === WIN ? data.office.contender.starterFactor : 1), 9);
      }
    }
    expect(data.office.contender.starterFactor).toBeGreaterThan(1);
    // The season-out man is worth nothing to anyone.
    const out = at(start, WIN, "LB")[1] as string;
    expect(rosterValues(rated(injured, WIN), limits, data.tradeAi, needModel(injured, data, WIN), teamEye(injured, data, WIN)).find((v) => v.playerId === out)?.value).toBe(0);
  });

  it("with injuries alone, share is the mean starter or bench factor over the games he can play and available their fraction", () => {
    const s = switched(injured, { injuries: true });
    const games = data.schedule.gamesPerTeam - s.season.results.filter((r) => r.home === WIN || r.away === WIN).length;
    const roster = rated(s, WIN);
    const values = rosterValues(roster, limits, data.tradeAi, needModel(s, data, WIN), publicEye(data.tradeAi));
    let partly = 0;
    for (const v of values) {
      const man = roster.find((p) => p.id === v.playerId) as RatedPlayer;
      const uses: number[] = [];
      for (let t = 0; t < games; t++) {
        if ((man.out as number) > t) continue;
        const above = roster.filter((x) => x.position === man.position && (x.out as number) <= t && better(x.id, man.id) < 0).length;
        uses.push(above < limits[man.position].min ? data.tradeAi.need.starter : data.tradeAi.need.bench);
      }
      const share = uses.length === 0 ? 0 : uses.reduce((a, b) => a + b, 0) / uses.length;
      if (share > data.tradeAi.need.bench && share < 1) partly++;
      expect(v.available).toBeCloseTo(uses.length / games, 12);
      expect(v.share).toBeCloseTo(share, 12);
      expect(v.value).toBeCloseTo((data.tradeAi.positionWeight[man.position] as number) * specCurve(data.tradeAi.valueCurve, man.overall) * share * (uses.length / games), 9);
    }
    // A backup who starts only while the man above is out.
    expect(partly).toBeGreaterThan(0);
  });

  it("without a model and without an eye every value is M4's; a plain eye changes nothing, model or not", () => {
    const s = switched(injured, {});
    expect(needModel(s, data, WIN)).toBeNull();
    const roster = rated(s, WIN);
    const starters = startersOf(roster);
    const values = rosterValues(roster, limits, data.tradeAi);
    for (const v of values) {
      const man = roster.find((p) => p.id === v.playerId) as RatedPlayer;
      const factor = starters.has(man.id) ? data.tradeAi.need.starter : data.tradeAi.need.bench;
      expect(v.factor).toBe(factor);
      expect(v.value).toBeCloseTo((data.tradeAi.positionWeight[man.position] as number) * specCurve(data.tradeAi.valueCurve, man.overall) * factor, 12);
      expect(v.value).toBe(v.base * factor);
      expect(Object.keys(v).sort()).toEqual(["base", "factor", "overall", "playerId", "position", "role", "value"]);
    }
    expect(rosterValues(roster, limits, data.tradeAi, null, publicEye(data.tradeAi))).toEqual(values);
    const model = needModel(injured, data, WIN);
    const withModel = rosterValues(rated(injured, WIN), limits, data.tradeAi, model);
    for (const v of withModel) expect(v.value).toBe(v.base * ((v.share as number) * (v.available as number)));
    expect(rosterValues(rated(injured, WIN), limits, data.tradeAi, model, publicEye(data.tradeAi))).toEqual(withModel);
  });

  it("with all M5 switches off, answers are the M4 formula plus the opinion eye", () => {
    // A larger error than shipped, so the eye and the public model part often.
    const loud: FranchiseData = { ...data, office: { ...data.office, opinion: { ...data.office.opinion, errorScale: 1 } } };
    const s = switched(week5, {});
    let yes = 0;
    let no = 0;
    let parted = 0;
    for (const offer of offers(s, [WIN, LOSE, winners[1] as TeamId], ["QB", "WR", "DL"])) {
      const answer = proposeTrade(s, loud, offer).answer;
      const gap = gapOf(s, offer, loud);
      if (answer.code === "createsNeed") {
        expect(gap).toBeGreaterThanOrEqual(data.tradeAi.requiredMargin - 1e-6);
        continue;
      }
      expect(answer.code, `${JSON.stringify(offer)} gap ${gap}`).toBe(gap >= data.tradeAi.requiredMargin - 1e-9 ? "accepted" : "refused");
      if (answer.code === "accepted") yes++;
      else no++;
      const flat: FranchiseData = { ...loud, office: { ...loud.office, opinion: { ...loud.office.opinion, errorScale: 0 } } };
      if (gapOf(s, offer, flat) >= data.tradeAi.requiredMargin !== gap >= data.tradeAi.requiredMargin) parted++;
    }
    expect(yes).toBeGreaterThan(0);
    expect(no).toBeGreaterThan(0);
    // So the test would fail if the opinions were ignored.
    expect(parted).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- rulings 2 and 8

describe("ruling 2: the margin and the reasons are the model's", () => {
  const set = offers(injured, [WIN, LOSE, winners[1] as TeamId, losers[1] as TeamId], ["QB", "RB", "WR", "TE", "OL", "LB", "CB"]);

  it("a refusal names the factor that helps most when redone with the need model; answers follow the eye's gap", { timeout: 120_000 }, () => {
    const codes = new Set<string>();
    let refused = 0;
    let modelMatters = 0;
    for (const offer of set) {
      const answer = proposeTrade(injured, data, offer).answer;
      const gap = gapOf(injured, offer, data);
      if (answer.code === "createsNeed") continue;
      expect(answer.code, `${JSON.stringify(offer)} gap ${gap}`).toBe(gap >= data.tradeAi.rotation.requiredMargin - 1e-9 ? "accepted" : "refused");
      if (answer.code !== "refused") continue;
      refused++;
      const want = refusal(injured, offer, data);
      expect(answer.reason, JSON.stringify(offer)).toEqual(want);
      codes.add(want.code);
      if (JSON.stringify(refusal(injured, offer, data, false)) !== JSON.stringify(want)) modelMatters++;
    }
    expect(refused).toBeGreaterThan(50);
    expect(codes.size).toBeGreaterThanOrEqual(3);
    // Reasons worked out without the model would differ, so this can fail.
    expect(modelMatters).toBeGreaterThan(0);
  });

  it.each([
    ["rotation and injuries", ON, "rotation"],
    ["rotation alone", { rotation: true }, "rotation"],
    ["injuries alone", { injuries: true }, "plain"],
  ] as const)("with %s the margin in the answer and in the log is the model's", (_name, roster, which) => {
    const s = switched(injured, roster);
    const margins = (model: number, other: number): FranchiseData => ({
      ...data,
      tradeAi: { ...data.tradeAi, requiredMargin: which === "plain" ? model : other, rotation: { ...data.tradeAi.rotation, requiredMargin: which === "rotation" ? model : other } },
    });
    const offer = set.find((o) => gapOf(s, o, data) > 1 && proposeTrade(s, data, o).answer.code === "accepted") as TradeOffer;
    const gap = gapOf(s, offer, data);
    const yes = proposeTrade(s, margins(gap - 0.01, 500), offer);
    expect(yes.answer).toEqual({ code: "accepted" });
    expect(yes.trade?.answer.margin).toBe(gap - 0.01);
    expect(proposeTrade(s, margins(gap + 0.01, -500), offer).answer.code).toBe("refused");
    // The logged numbers are the public model's: no opinion, style or record.
    const quiet = evaluateTrade({ ...s, settings: { ...s.settings, office: { ...OFFICE, opinions: false } } }, data, offer).values?.partner;
    expect([yes.trade?.answer.valueBefore, yes.trade?.answer.valueAfter, yes.trade?.answer.gap]).toEqual([quiet?.valueBefore, quiet?.valueAfter, quiet?.gap]);
  });

  it("ruling 8: with nothing else standing out, a refusal over a season-out man says injury, and value for the same man healthy when he is still too little", () => {
    const flat: FranchiseData = {
      ...data,
      office: { ...data.office, opinion: { ...data.office.opinion, errorScale: 0 }, contender: { ...data.office.contender, starterFactor: 1 }, styles: Object.fromEntries(Object.keys(data.office.styles).map((k) => [k, {}])) },
    };
    const man = at(start, USER, "WR")[0] as string;
    const s = hurt(start, 5, [[man, USER, 60]]);
    let asked = 0;
    for (const team of [WIN, LOSE]) {
      for (const get of at(s, team, "WR").slice(0, 3)) {
        const offer = { partner: team, give: [man], get: [get] };
        expect(proposeTrade(s, flat, offer).answer).toEqual({ code: "refused", reason: { code: "injury", playerId: man } });
        const well = proposeTrade({ ...s, injuries: [] }, flat, offer).answer;
        if (well.code === "refused") expect(well.reason).toEqual({ code: "value" });
        asked++;
      }
    }
    expect(asked).toBe(6);
  });
});

// ---------------------------------------------------------------- ruling 3

describe("ruling 3: the fill keeps the starter and bench factors, model or not", () => {
  /** The man a team over its size cuts: the least by eye and role factor at a position above its minimum, ties to the lower id. */
  function cutOf(s: FranchiseState, team: TeamId, ids: readonly string[]): string {
    const roster = rated(s, team, ids);
    const starters = startersOf(roster);
    const sf = sfOf(s, team, data);
    const value = (m: RatedPlayer): number => worth(s, team, m, data) * (starters.has(m.id) ? data.tradeAi.need.starter * sf : data.tradeAi.need.bench);
    return roster
      .filter((m) => ids.filter((id) => position(id) === m.position).length > limits[m.position].min)
      .sort((a, b) => value(a) - value(b) || (a.id < b.id ? -1 : 1))[0]?.id as string;
  }

  it("a partner taking two for one cuts by role factors and eye, hurt or not, though snap shares would call many men worth nothing", () => {
    let checked = 0;
    let zeroShare = 0;
    for (const team of [WIN, LOSE, winners[1] as TeamId, losers[1] as TeamId]) {
      for (const [p, q] of [["QB", "OL"], ["DL", "CB"], ["RB", "WR"]] as const) {
        const offer = { partner: team, give: [at(injured, USER, p).at(-1) as string, at(injured, USER, q)[0] as string], get: [at(injured, team, q).at(-1) as string] };
        const ids = [...(injured.rosters[team] as readonly string[]).filter((id) => !offer.get.includes(id)), ...offer.give];
        const want = cutOf(injured, team, ids);
        const moves = evaluateTrade(injured, data, offer).moves ?? [];
        expect(moves.map((m) => [m.teamId, m.kind, m.playerId]), JSON.stringify(offer)).toEqual([[team, "cut", want]]);
        checked++;
        const needs = rosterNeeds(rated(injured, team, ids), needModel(injured, data, team) as NonNullable<ReturnType<typeof needModel>>);
        const nothing = [...needs].filter(([, n]) => n.share * n.available === 0).map(([id]) => id).sort();
        if (nothing.length > 0 && nothing[0] !== want) zeroShare++;
      }
    }
    expect(checked).toBe(12);
    // Cutting by the need model would have taken somebody else.
    expect(zeroShare).toBeGreaterThan(0);
  });

  it("of two kickers it is the worse one, whatever the ids, and a season-out star stays", () => {
    // Every position at its minimum, so only the second kicker can go.
    const rest = rated(start, WIN).filter((x, _i, all) => x.position !== "K" && all.filter((y) => y.position === x.position).indexOf(x) < limits[x.position].min);
    const k = (id: string, overall: number): RatedPlayer => ({ id, position: "K", overall });
    for (const [a, b] of [[80, 60], [60, 80]] as const) {
      const roster = [...rest, k("a", a), k("b", b)];
      expect(fillRoster(roster, roster.length - 1, () => [], limits, data.tradeAi).moves.map((m) => m.player.id)).toEqual([a < b ? "a" : "b"]);
    }
    // Healthy or out: the same men go.
    const roster = rated(start, WIN);
    const gone = (r: readonly RatedPlayer[]): string[] => fillRoster(r, r.length - 2, () => [], limits, data.tradeAi).moves.map((m) => m.player.id);
    const starters = startersOf(roster);
    expect(gone(roster.map((x) => (starters.has(x.id) ? { ...x, out: 17 } : x)))).toEqual(gone(roster));
  });
});

// ---------------------------------------------------------------- rulings 4 and 5

const cutRecord = (s: FranchiseState, team: TeamId, playerId: string, week: number): MoveRecord => ({ season: s.season.index, week, teamId: team, playerId, kind: "cut" });
function dropped(s: FranchiseState, team: TeamId, id: string, week = openWeek(s) as number): FranchiseState {
  const numbers = Object.fromEntries(Object.entries(s.numbers).filter(([x]) => x !== id));
  return { ...s, numbers, rosters: { ...s.rosters, [team]: (s.rosters[team] as readonly string[]).filter((x) => x !== id) }, moves: [...(s.moves ?? []), cutRecord(s, team, id, week)] };
}

describe("ruling 4: hurt free players", () => {
  const P: Position = "LB";
  const free = freeAgents(start, data).filter((x) => x.position === P);
  const best = free[0] as (typeof free)[number];
  const from = start.teams.map((t) => t.id).find((t) => t !== USER && t !== WIN && plays(start, t, 1)) as TeamId;
  /** The best free man was signed by `from`, hurt in week 1, then cut. `weeks` are final. */
  const freeAndHurt = (gamesOut: number, weeks = 1): FranchiseState => {
    const s = withResults(start, weeks);
    const game = s.season.results.find((r) => r.week === 1 && (r.home === from || r.away === from)) as FranchiseState["season"]["results"][number];
    return { ...s, injuries: [{ playerId: best.id, gameId: game.gameId, week: 1, gamesOut }], moves: [{ season: 0, week: 1, teamId: from, playerId: best.id, kind: "sign" }, cutRecord(s, from, best.id, 2)] };
  };
  const userGames = (s: FranchiseState): number => s.season.results.filter((r) => r.week > 1 && (r.home === USER || r.away === USER)).length;

  it("the list says how many of the user's games he misses; a healthy man has neither field", () => {
    for (const weeks of [1, 3]) {
      const s = freeAndHurt(6, weeks);
      const list = freeAgents(s, data);
      expect(list.find((x) => x.id === best.id)?.gamesLeft).toBe(6 - userGames(s));
      expect(list.find((x) => x.id === best.id)?.outForSeason).toBe(false);
      for (const x of list) if (x.id !== best.id) expect(["gamesLeft" in x, "outForSeason" in x]).toEqual([false, false]);
    }
    for (const s of [start, freeAndHurt(1, 4), switched(freeAndHurt(6), {})]) for (const x of freeAgents(s, data)) expect(["gamesLeft" in x, "outForSeason" in x]).toEqual([false, false]);
  });

  it("out for the season means as many games as the user's team could still play", () => {
    const rounds = data.playoffs.rounds.length + 1;
    const scheduled = start.season.schedule.filter((g) => g.week > 1 && (g.home === USER || g.away === USER)).length;
    const most = scheduled + rounds;
    const of = (n: number) => freeAgents(freeAndHurt(n), data).find((x) => x.id === best.id);
    expect(of(most)).toMatchObject({ gamesLeft: most, outForSeason: true });
    expect(of(most - 1)).toMatchObject({ gamesLeft: most - 1, outForSeason: false });
  });

  it("step 1 signs the best healthy man, while the hurt one is passed over", () => {
    const fillOf = (s: FranchiseState): string[] => {
      let short = s;
      for (const id of at(s, WIN, P).slice(limits[P].min - 1)) short = dropped(short, WIN, id);
      const before = short.moves?.length ?? 0;
      return (fillLeague(short, data, openWeek(short)).moves ?? []).slice(before).filter((m) => m.teamId === WIN && m.kind === "sign" && position(m.playerId) === P).map((m) => m.playerId);
    };
    // The fill goes by the team's own opinion, so rank the free men as it sees them.
    const healthy = withResults(start, 1);
    const seen = free.map((x) => x.id).sort((a, b) => worth(healthy, WIN, { id: b, position: P, overall: ovr(b) }, data) - worth(healthy, WIN, { id: a, position: P, overall: ovr(a) }, data) || (a < b ? -1 : 1));
    const [first, second] = seen as [string, string];
    expect(fillOf(healthy)[0]).toBe(first);
    // The man it likes best, now hurt.
    const game = healthy.season.results.find((r) => r.home === from || r.away === from) as FranchiseState["season"]["results"][number];
    const out: FranchiseState = { ...healthy, injuries: [{ playerId: first, gameId: game.gameId, week: 1, gamesOut: 5 }], moves: [{ season: 0, week: 1, teamId: from, playerId: first, kind: "sign" }, cutRecord(healthy, from, first, 2)] };
    expect(fillOf(out)[0]).toBe(second);
  });

  it("the user may sign him, and he is out as long as listed", () => {
    const s = freeAndHurt(5);
    const listed = freeAgents(s, data).find((x) => x.id === best.id)?.gamesLeft as number;
    const request = { sign: best.id, cut: at(s, USER, P).at(-1) as string };
    expect(evaluateMove(s, data, request).answer).toEqual({ code: "accepted" });
    const signed = makeMove(s, data, request).state;
    expect(signed.rosters[USER]).toContain(best.id);
    expect(gamesLeft(signed, best.id)).toBe(listed);
    expect(must(teamHurt(signed, data, USER)).find((x) => x.playerId === best.id)).toMatchObject({ gamesLeft: listed, outForSeason: false, playsHurt: false });
    expect(weekPlayers(signed, data, USER)[P].healthy).not.toContain(best.id);
  });
});

describe("ruling 5: AI teams sign injury replacements", () => {
  it("a team at its minimum of safeties with two of them hurt signs two healthy ones and cuts two men it can spare", () => {
    // Safeties down to the minimum, a free receiver in each place, so the roster stays full.
    const extra = at(start, WIN, "S").slice(limits.S.min);
    const spare = freeAgents(start, data).filter((x) => x.position === "WR").slice(0, extra.length).map((x) => x.id);
    let s = start;
    for (const id of extra) s = dropped(s, WIN, id, 1);
    s = {
      ...s,
      rosters: { ...s.rosters, [WIN]: [...(s.rosters[WIN] as readonly string[]), ...spare] },
      numbers: { ...s.numbers, ...Object.fromEntries(spare.map((id, i) => [id, i])) },
    };
    expect(at(s, WIN, "S")).toHaveLength(limits.S.min);
    expect(s.rosters[WIN]).toHaveLength(data.roster.rosterSize);
    const two = hurt(s, 1, at(s, WIN, "S").slice(0, 2).map((id) => [id, WIN, 9] as const));
    expect(two.injuries).toHaveLength(2);
    const filled = fillLeague(two, data, 2);
    const moves = (filled.moves ?? []).slice(two.moves?.length ?? 0);
    expect(moves.map((m) => [m.teamId, m.week, m.kind])).toEqual([[WIN, 2, "cut"], [WIN, 2, "sign"], [WIN, 2, "cut"], [WIN, 2, "sign"]]);
    const signed = moves.filter((m) => m.kind === "sign").map((m) => m.playerId);
    expect(signed.map(position)).toEqual(["S", "S"]);
    // Healthy men who were free, and no safety is cut: every one of them was needed.
    for (const id of signed) expect([leftFor(filled, WIN, id), Object.values(two.rosters).flat().includes(id)]).toEqual([0, false]);
    expect(filled.rosters[WIN]).toHaveLength(data.roster.rosterSize);
    for (const p of POSITIONS) expect(at(filled, WIN, p).filter((id) => leftFor(filled, WIN, id) === 0).length).toBeGreaterThanOrEqual(limits[p].min);
    expect(at(filled, WIN, "S")).toHaveLength(limits.S.min + 2);
    // Done again with nothing new, it does nothing.
    expect(fillLeague(filled, data, 2)).toBe(filled);
  });
});

// ---------------------------------------------------------------- rulings 6 and 7

const load = (s: FranchiseState, d: FranchiseData = data) => {
  const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(stampBuild(s, d, BUILD))));
  if (!parsed.ok) throw new Error(parsed.message);
  return restoreFranchise(parsed.state, d, BUILD);
};

describe("ruling 6: the injury check follows signings and cuts", () => {
  const two = [1, 2, 3, 4];
  const man = freeAgents(start, data).find((x) => x.position === "WR")?.id as string;
  const gameOf = (s: FranchiseState, week: number): FranchiseState["season"]["results"][number] => s.season.results.find((r) => r.week === week && (r.home === USER || r.away === USER)) as FranchiseState["season"]["results"][number];
  const inGame = (s: FranchiseState, week: number): FranchiseState => ({ ...s, injuries: [{ playerId: man, gameId: gameOf(s, week).gameId, week, gamesOut: 1 }] });

  it("a signed man may be hurt in the user's games from that week, a cut man until it, and in no other", () => {
    expect(two.every((w) => plays(start, USER, w))).toBe(true);
    // Signed with week 3 open, cut with week 4 open.
    const open3 = withResults(start, 2);
    const signed = makeMove(open3, data, { sign: man, cut: null }).state;
    const full = signed.rosters[USER]?.includes(man) === true ? signed : makeMove(open3, data, { sign: man, cut: at(start, USER, "WR").at(-1) as string }).state;
    expect(full.rosters[USER]).toContain(man);
    const later = { ...full, season: withResults(start, 4).season };
    expect(load(inGame(later, 3)).ok).toBe(true);
    expect(load(inGame(later, 2))).toMatchObject({ ok: false, error: { code: "badSave" } });
    const cut = makeMove({ ...full, season: withResults(start, 3).season }, data, { sign: null, cut: man });
    expect(cut.answer).toEqual({ code: "accepted" });
    const after = { ...cut.state, season: withResults(start, 4).season };
    expect(load(inGame(after, 3)).ok).toBe(true);
    expect(load(inGame(after, 4))).toMatchObject({ ok: false, error: { code: "badSave" } });
    expect(load(inGame(after, 1))).toMatchObject({ ok: false, error: { code: "badSave" } });
  });
});

describe("ruling 8: an injury reason", () => {
  // The user's best four men at five positions hurt, for a few games and for the season.
  const POSITIONS_HURT: readonly Position[] = ["QB", "WR", "DL", "CB", "LB"];
  const mine = POSITIONS_HURT.flatMap((p) => at(start, USER, p).slice(0, 4));
  const s = hurt(start, 5, mine.map((id, i): [string, TeamId, number] => [id, USER, i % 2 === 0 ? 5 : 60]));
  /** The same state with these men healthy. */
  const healed = (ids: readonly string[]): FranchiseState => ({ ...s, injuries: (s.injuries ?? []).filter((x) => !ids.includes(x.playerId)) });
  const partners = [WIN, LOSE, winners[1] as TeamId, losers[1] as TeamId];

  it("a refusal that would be a yes with him healthy names him, whatever else weighs; other reasons stay, and no answer changes", () => {
    let only = 0;
    let partly = 0;
    const others = new Set<string>();
    for (const partner of partners) {
      for (const give of mine) {
        for (const get of at(s, partner, position(give)).slice(0, 6)) {
          const offer: TradeOffer = { partner, give: [give], get: [get] };
          const answer = proposeTrade(s, data, offer).answer;
          if (answer.code !== "refused") continue;
          const well = proposeTrade(healed([give]), data, offer).answer;
          if (well.code === "accepted") {
            expect(answer.reason).toEqual({ code: "injury", playerId: give });
            only++;
          } else if (answer.reason.code === "injury") partly++;
          else others.add(answer.reason.code);
          if (well.code === "refused") expect(well.reason.code).not.toBe("injury");
        }
      }
    }
    expect(only).toBeGreaterThan(10);
    expect(partly).toBeGreaterThan(0);
    expect(others.size).toBeGreaterThan(0);
  });

  it("two hurt men who stand in the way only together: the one whose healing helps more is named, and never a man the user asks for", () => {
    let together = 0;
    for (const partner of partners) {
      for (const [i, a] of mine.entries()) {
        for (const b of mine.slice(i + 1)) {
          for (const get of at(s, partner, position(a)).slice(0, 2)) {
            const offer: TradeOffer = { partner, give: [a, b], get: [get] };
            const answer = proposeTrade(s, data, offer).answer;
            if (answer.code !== "refused") continue;
            const yes = (ids: readonly string[]): boolean => proposeTrade(healed(ids), data, offer).answer.code === "accepted";
            if (!yes([a, b])) continue;
            expect(answer.reason.code).toBe("injury");
            const named = (answer.reason as { playerId: string }).playerId;
            expect([a, b]).toContain(named);
            const [one, two] = [yes([a]), yes([b])];
            if (one !== two) expect(named).toBe(one ? a : b);
            if (!one && !two) together++;
          }
        }
      }
    }
    expect(together).toBeGreaterThan(0);
    // The partners' own men hurt instead: no refusal is about an injury.
    const theirs = hurt(start, 5, partners.flatMap((t) => at(start, t, "WR").slice(0, 3).map((id): [string, TeamId, number] => [id, t, 5])));
    for (const offer of offers(theirs, partners, ["WR"])) {
      const answer = proposeTrade(theirs, data, offer).answer;
      if (answer.code === "refused") expect(answer.reason.code).not.toBe("injury");
    }
  });

  it("with injuries off nobody's injury is named", () => {
    const calm = switched(s, { depth: true, rotation: true });
    for (const offer of offers(calm, partners, POSITIONS_HURT)) {
      const answer = proposeTrade(calm, data, offer).answer;
      if (answer.code === "refused") expect(answer.reason.code).not.toBe("injury");
    }
  });
});

describe("ruling 7: a week closes with injuries before the fill", () => {
  it("a man hurt in the week's last game and cut by the fill is not signed to fill a minimum", { timeout: 60_000 }, () => {
    // Everyone on the field on every snap is hurt for three games.
    const all = withRates(data, () => missing(1000, 0, 3));
    const week1 = start.season.schedule.filter((g) => g.week === 1);
    const tried: Position[] = ["WR", "DL", "OL", "CB", "LB"];
    let proved = 0;
    outer: for (const last of week1.filter((g) => g.home !== USER && g.away !== USER)) {
      // A comes before B in league order and plays the last game; B's made-up game is a win, so A fills first.
      const A = [last.home, last.away].sort((a, b) => teamNo(start, a) - teamNo(start, b))[0] as TeamId;
      const others = week1.filter((g) => g.id !== last.id);
      const B = others.flatMap((g) => [g.home, g.away]).find((t) => t !== USER && teamNo(start, t) > teamNo(start, A));
      if (B === undefined) continue;
      const results = others.map((g) => fabricated(g, g.home === B || g.away === B ? B : g.home));
      const base: FranchiseState = { ...start, settings: { ...start.settings, office: { moves: true, opinions: false, money: false } }, season: { ...start.season, results } };
      for (const p of tried) {
        const free = freeAgents(base, data).filter((f) => f.position === p).map((f) => f.id);
        const x = free[0] as string;
        // A takes the best free man, one over its size; B is one short of the position's minimum.
        let s: FranchiseState = { ...base, rosters: { ...base.rosters, [A]: [...(base.rosters[A] as readonly string[]), x] }, numbers: { ...base.numbers, [x]: 0 }, moves: [{ season: 0, week: 1, teamId: A, playerId: x, kind: "sign" }] };
        const used = new Set((s.rosters[A] as readonly string[]).filter((id) => id !== x).map((id) => s.numbers[id]));
        s = { ...s, numbers: { ...s.numbers, [x]: Array.from({ length: 100 }, (_, n) => n).find((n) => n >= (p === "OL" ? 60 : p === "DL" ? 90 : p === "LB" ? 40 : p === "CB" ? 20 : 10) && !used.has(n)) as number } };
        for (const id of at(s, B, p).slice(limits[p].min - 1)) s = dropped(s, B, id, 1);
        const after = must(simFranchiseGame(s, all, last.id)).state;
        expect(after.season.results).toHaveLength(week1.length);
        const moves = (after.moves ?? []).slice((s.moves ?? []).length);
        const cutX = moves.findIndex((m) => m.teamId === A && m.kind === "cut" && m.playerId === x);
        const hurtX = (after.injuries ?? []).some((i) => i.playerId === x);
        if (cutX === -1 || !hurtX) continue;
        // Filled without this week's injuries, B takes x, the best free man: only there does the order matter.
        const early = fillLeague({ ...after, rosters: s.rosters, numbers: s.numbers, moves: s.moves as readonly MoveRecord[], injuries: [] }, all, 2);
        if ((early.moves ?? []).slice((s.moves ?? []).length).find((m) => m.teamId === B && m.kind === "sign" && position(m.playerId) === p)?.playerId !== x) continue;
        const signs = moves.filter((m) => m.teamId === B && m.kind === "sign" && position(m.playerId) === p).map((m) => m.playerId);
        expect(signs.length).toBeGreaterThan(0);
        expect(signs).not.toContain(x);
        // Everyone on the field is hurt, so teams that fill before B sign replacements too: B gets the best man they left.
        const taken = new Set(moves.slice(0, moves.findIndex((m) => m.teamId === B && m.playerId === signs[0])).filter((m) => m.kind === "sign").map((m) => m.playerId));
        expect(signs[0]).toBe(free.find((id) => id !== x && !taken.has(id)));
        // Logged with the week open once week 1 has closed.
        expect(moves.every((m) => m.week === 2)).toBe(true);
        proved++;
        break outer;
      }
    }
    expect(proved).toBe(1);
  });
});

// ---------------------------------------------------------------- everything on, saved every week

describe("a season with everything on", () => {
  it("each week's state saves and restores as it was, and the restored state plays on", { timeout: 240_000 }, () => {
    let s = start;
    let hurtFree = 0;
    let trades = 0;
    const cutOnes = new Set<string>();
    for (let week = 1; week <= data.schedule.weeks; week++) {
      // He cuts a man out for a while where he has one, so hurt men reach the free list.
      const hurtMan = (s.rosters[USER] as readonly string[]).find((id) => gamesLeft(s, id) > 1 && position(id) !== "K" && !cutOnes.has(id));
      const p = hurtMan === undefined ? (POSITIONS[week % 9] as Position) : position(hurtMan);
      const sign = freeAgents(s, data).find((x) => x.position === p && !x.cutThisSeason)?.id as string;
      const cut = hurtMan ?? (at(s, USER, p).at(-1) as string);
      cutOnes.add(cut);
      const move = makeMove(s, data, { sign, cut });
      expect(move.answer).toEqual({ code: "accepted" });
      s = move.state;
      const partner = `T${String(1 + (week % 31)).padStart(2, "0")}`;
      const deal = proposeTrade(s, data, { partner, give: [at(s, USER, "WR")[0] as string], get: [at(s, partner, "WR").at(-1) as string] });
      if (deal.trade !== null) trades++;
      s = must(simFranchiseWeek(deal.state, data, { includeUser: true })).state;
      for (const x of freeAgents(s, data)) {
        expect("gamesLeft" in x).toBe("outForSeason" in x);
        if (x.gamesLeft !== undefined) {
          expect(x.gamesLeft).toBeGreaterThan(0);
          hurtFree++;
        }
      }
      const loaded = must(load(s));
      expect(loaded.warnings).toEqual([]);
      expect(loaded.state).toEqual(stampBuild(s, data, BUILD));
      s = loaded.state;
    }
    expect(s.phase).toBe("playoffs");
    while (s.phase === "playoffs") {
      s = must(simFranchiseWeek(s, data, { includeUser: true })).state;
      const loaded = must(load(s));
      expect(loaded.state).toEqual(stampBuild(s, data, BUILD));
      s = loaded.state;
    }
    expect(s.phase).toBe("complete");
    expect(s.injuries?.length).toBeGreaterThan(100);
    expect(trades).toBeGreaterThan(0);
    // Hurt men did reach the free list.
    expect(hurtFree).toBeGreaterThan(0);
  });
});
