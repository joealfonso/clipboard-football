// Where M6's roster moves and opinions meet M5's depth, rotation and injuries (the section "With M5's
// rosters on" in docs/specs/m6b-trade-answers-build.md): everything on in one franchise, as the app
// creates it.

import { describe, expect, it } from "vitest";
import { jerseyNumberAllowed, POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import type { FranchiseBuild, FranchiseData, FranchiseState, MoveRecord, PlayerInjury, TeamId, TradeOffer } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import { createFranchise, currentPlayers, evaluateMove, evaluateTrade, fillLeague, fillRoster, freeAgents, freeMen, gamesLeft, gameSetup, leagueLeaders, makeMove, needModel, openWeek, overalls, playerIndex, proposeTrade, publicEye, replacementMen, restoreFranchise, rosterLimits, rosterNeeds, rosterValues, runDraft, setDepthOrder, sideValue, simFranchiseWeek, simPlayoffsTo, stampBuild, standings, stateKit, teamDepth, teamHurt, teamSeasonStats, titleRound, weekPlayers } from "../../src/franchise/index";
import type { RatedPlayer } from "../../src/franchise/index";
import { isContender, teamEye } from "../../src/franchise/opinion";
import { withResults } from "./spec-trades-support";
import { loadFranchiseData, must } from "./support";

const data = loadFranchiseData();
const limits = rosterLimits(data);
const USER = "T00";
const BUILD: FranchiseBuild = { dataHash: "d", franchiseDataHash: "f", codeHash: "c" };
const made = must(createFranchise(data, { seed: 3, userTeam: USER, training: true, roster: { depth: true, rotation: true, injuries: true }, office: { moves: true, opinions: true } }));
const start = must(runDraft({ ...made, draft: { ...made.draft, autoDraft: true } }, data)).state;
const index = playerIndex(start.players);
const position = (id: string): Position => (index.get(id) as { position: Position }).position;

const parsed = (s: FranchiseState): FranchiseState => {
  const p = parseFranchiseSave(JSON.parse(JSON.stringify(stampBuild(s, data, BUILD))));
  if (!p.ok) throw new Error(p.message);
  return p.state;
};
const restored = (s: FranchiseState) => restoreFranchise(parsed(s), data, BUILD);
const load = (s: FranchiseState): FranchiseState => must(restored(s)).state;

const rated = (s: FranchiseState, team: TeamId): RatedPlayer[] => {
  const ovr = overalls(currentPlayers(s), data.overallWeights);
  return (s.rosters[team] ?? []).map((id) => ({ id, position: position(id), overall: ovr.get(id) as number, out: gamesLeft(s, id) }));
};
const at = (s: FranchiseState, team: TeamId, p: Position): string[] => teamDepth(s, data, team)[p].order as string[];

/** Weeks 1 to `week` final with made-up scores, and these men hurt in their team's game of a week. */
function hurt(s: FranchiseState, week: number, men: readonly { readonly id: string; readonly week: number; readonly gamesOut: number; readonly team: TeamId }[]): FranchiseState {
  const now = withResults(s, week);
  const injuries = men.map(({ id, week: w, gamesOut, team }): PlayerInjury => {
    const game = now.season.results.find((r) => r.week === w && (r.home === team || r.away === team));
    if (game === undefined) throw new Error(`${team} has no game in week ${w}`);
    return { playerId: id, gameId: game.gameId, week: w, gamesOut };
  });
  return { ...now, injuries: [...(now.injuries ?? []), ...injuries] };
}
const plays = (s: FranchiseState, team: TeamId, week: number): boolean => s.season.schedule.some((g) => g.week === week && (g.home === team || g.away === team));
const cutOf = (state: FranchiseState, team: TeamId, id: string, week: number): MoveRecord => ({ season: state.season.index, week, teamId: team, playerId: id, kind: "cut" });
/** The state with a man off a team's roster, as a cut of that week. */
function dropped(s: FranchiseState, team: TeamId, id: string, week = openWeek(s) as number): FranchiseState {
  const numbers = { ...s.numbers };
  Reflect.deleteProperty(numbers, id);
  return { ...s, numbers, rosters: { ...s.rosters, [team]: (s.rosters[team] ?? []).filter((x) => x !== id) }, moves: [...(s.moves ?? []), cutOf(s, team, id, week)] };
}
/** The best man at a position on no roster whom the user hasn't cut. */
const bestFree = (s: FranchiseState, p: Position) => freeAgents(s, data).find((x) => x.position === p && !x.cutThisSeason) as ReturnType<typeof freeAgents>[number];

describe("values with a need model and an eye", () => {
  const week5 = withResults(start, 5);
  const contender = week5.teams.map((t) => t.id).find((t) => t !== USER && isContender(week5, data, t)) as TeamId;
  const star = at(week5, contender, "WR")[0] as string;
  const s = hurt(start, 5, [{ id: star, week: [5, 4].find((w) => plays(start, contender, w)) as number, gamesOut: 4, team: contender }]);

  it("a man is worth base by the eye x share x available, and a contender's starters starterFactor more", () => {
    const roster = rated(s, contender);
    const model = needModel(s, data, contender);
    if (model === null) throw new Error("no need model");
    const eye = teamEye(s, data, contender);
    const plain = publicEye(data.tradeAi);
    const { starterFactor } = data.office.contender;
    expect(eye.starterFactor).toBe(starterFactor);
    const needs = rosterNeeds(roster, model);
    const values = rosterValues(roster, limits, data.tradeAi, model, eye);
    for (const v of values) {
      const man = roster.find((p) => p.id === v.playerId) as RatedPlayer;
      const need = needs.get(v.playerId) as { share: number; available: number };
      expect(v.base).toBe(eye.base(man));
      expect([v.share, v.available]).toEqual([need.share, need.available]);
      expect(v.value).toBeCloseTo(eye.base(man) * need.share * need.available * (v.role === "starter" ? starterFactor : 1), 9);
    }
    const his = values.find((v) => v.playerId === star);
    expect(his?.available).toBeLessThan(1);
    expect(his?.role).toBe("starter");
    // Without the model: the role factors, starterFactor in them, and nothing else on the value.
    for (const v of rosterValues(roster, limits, data.tradeAi, null, eye)) {
      expect(v.share).toBeUndefined();
      expect(v.factor).toBe(v.role === "starter" ? data.tradeAi.need.starter * starterFactor : data.tradeAi.need.bench);
    }
    // Without the eye: M5's values.
    expect(rosterValues(roster, limits, data.tradeAi, model, plain)).toEqual(rosterValues(roster, limits, data.tradeAi, model));
    expect(rosterValues(roster, limits, data.tradeAi, null, plain)).toEqual(rosterValues(roster, limits, data.tradeAi));
  });

  const offer: TradeOffer = { partner: contender, give: [at(s, USER, "WR")[0] as string], get: [at(s, contender, "WR").at(-1) as string] };

  it("the margin is the model's, in the answer and in the logged numbers, which are the public model's", () => {
    const yes = proposeTrade(s, data, offer);
    expect(yes.answer).toEqual({ code: "accepted" });
    const margins = (rotation: number): FranchiseData => ({ ...data, tradeAi: { ...data.tradeAi, rotation: { ...data.tradeAi.rotation, requiredMargin: rotation } } });
    expect(proposeTrade(s, margins(1.5), offer).trade?.answer.margin).toBe(1.5);
    expect(proposeTrade(s, margins(500), offer).answer.code).toBe("refused");
    // M4's margin is not read here.
    expect(proposeTrade(s, { ...data, tradeAi: { ...data.tradeAi, requiredMargin: 500 } }, offer).answer).toEqual({ code: "accepted" });

    const quiet: FranchiseState = { ...s, settings: { ...s.settings, office: { moves: true, opinions: false, money: false } } };
    const pub = evaluateTrade(quiet, data, offer).values?.partner;
    const { valueBefore, valueAfter, gap } = yes.trade?.answer ?? {};
    expect({ valueBefore, valueAfter, gap }).toEqual({ valueBefore: pub?.valueBefore, valueAfter: pub?.valueAfter, gap: pub?.gap });
    load(yes.state);
  });

  it("with opinions on the preview has no partner's values, off it has them", () => {
    expect(evaluateTrade(s, data, offer)).toMatchObject({ answer: { code: "notAsked" }, values: { partner: null } });
    const quiet: FranchiseState = { ...s, settings: { ...s.settings, office: { moves: true, opinions: false, money: false } } };
    expect(evaluateTrade(quiet, data, offer).values?.partner?.gap).toBeTypeOf("number");
  });

  it("the partner's own decision is worked out with its model, by its eye, on the filled roster", () => {
    // 2 for 1, so it cuts a man; the gap is redone from the public pieces and the answer must follow it.
    const model = needModel(s, data, contender);
    const eye = teamEye(s, data, contender);
    const men = replacementMen(s.players, data.office).men;
    const before = rated(s, contender);
    let yes = 0;
    let no = 0;
    for (const a of (s.rosters[USER] ?? []).slice(0, 20)) {
      for (const get of (s.rosters[contender] ?? []).slice(0, 6)) {
        const give = [a, at(s, USER, "OL")[0] as string].sort();
        if (give[0] === give[1]) continue;
        const o: TradeOffer = { partner: contender, give, get: [get] };
        const answer = proposeTrade(s, data, o).answer;
        if (answer.code !== "accepted" && answer.code !== "refused") continue;
        const moved = { ...s, rosters: { ...s.rosters, [contender]: [...(s.rosters[contender] ?? []).filter((x) => x !== get), ...give], [USER]: (s.rosters[USER] ?? []).filter((x) => !give.includes(x)) } };
        const after = fillRoster(rated(moved, contender), before.length, men, limits, data.tradeAi, eye).roster;
        const { gap } = sideValue(contender, before, after, limits, data.tradeAi, model, eye);
        expect(answer.code, `${JSON.stringify(o)} gap ${gap}`).toBe(gap >= data.tradeAi.rotation.requiredMargin ? "accepted" : "refused");
        if (answer.code === "accepted") yes++;
        else no++;
      }
    }
    expect(yes).toBeGreaterThan(0);
    expect(no).toBeGreaterThan(0);
  });
});

describe("hurt free players and the fill", () => {
  const p: Position = "LB";
  const eye = teamEye(start, data, "T05");
  const free = [...freeAgents(start, data).filter((x) => x.position === p)].sort((a, b) => eye.base(b) - eye.base(a) || (a.id < b.id ? -1 : 1));
  const best = free[0] as (typeof free)[number];

  /** T05 at its minimum of linebackers less one and full, the best free one hurt in week 1 with another team. */
  const from = start.teams.map((t) => t.id).find((t) => t !== USER && t !== "T05" && plays(start, t, 1)) as TeamId;
  const signedThenCut = (gamesOut: number): FranchiseState => {
    const s = hurt(start, 1, [{ id: best.id, week: 1, gamesOut, team: from }]);
    // Signed before week 1 and cut after it.
    return { ...s, moves: [{ season: 0, week: 1, teamId: from, playerId: best.id, kind: "sign" }, cutOf(s, from, best.id, 2)] };
  };

  it("step 1 passes over a hurt man, and a hurt starter is still nobody's cut", () => {
    const men = (out: number) => (q: Position, by: ReadonlySet<string>) => free.filter((x) => q === p && !by.has(x.id)).map((x) => ({ id: x.id, position: p, overall: x.overall, ...(x.id === best.id ? { out } : {}) }));
    const roster = rated(start, "T05");
    const lbs = roster.filter((x) => x.position === p);
    const short = roster.filter((x) => x.position !== p || lbs.indexOf(x) < limits[p].min - 1);
    const signs = (out: number): string[] => fillRoster(short, short.length + 1, men(out), limits, data.tradeAi, eye).moves.map((m) => m.player.id);
    expect(signs(0)[0]).toBe(best.id);
    expect(signs(3)[0]).toBe(free[1]?.id);
    // Over size: the same man goes whoever is hurt.
    const cut = (r: readonly RatedPlayer[]): string[] => fillRoster(r, r.length - 1, () => [], limits, data.tradeAi).moves.map((m) => m.player.id);
    expect(cut(roster.map((x) => ({ ...x, out: 17 })))).toEqual(cut(roster));
  });

  it("the league's fill reads the injury a free man keeps", () => {
    const fill = (s: FranchiseState): string | undefined => {
      // T05 down to one under its minimum, by cuts of this week.
      let short = s;
      for (const id of at(s, "T05", p).slice(limits[p].min - 1)) short = dropped(short, "T05", id);
      return fillLeague(short, data, openWeek(short)).moves?.find((m) => m.teamId === "T05" && m.kind === "sign" && position(m.playerId) === p)?.playerId;
    };
    expect(fill(hurt(start, 1, []))).toBe(best.id);
    expect(fill(signedThenCut(3))).toBe(free[1]?.id);
    expect(freeMen(signedThenCut(3), data, "T05")(p, new Set()).find((x) => x.id === best.id)?.out).toBe(3);
  });

  it("the list says how long a hurt man is out, nothing for a healthy one, and he is out as long once signed", () => {
    for (const [games, season] of [[3, false], [60, true]] as const) {
      const s = signedThenCut(games);
      const listed = freeAgents(s, data);
      expect(listed.find((x) => x.id === best.id)).toMatchObject({ gamesLeft: games, outForSeason: season });
      for (const x of listed) if (x.id !== best.id) expect(Object.keys(x)).not.toEqual(expect.arrayContaining(["gamesLeft"]));
      for (const x of listed) if (x.id !== best.id) expect("outForSeason" in x).toBe(false);
      const request = { sign: best.id, cut: at(s, USER, p).at(-1) as string };
      expect(evaluateMove(s, data, request).answer).toEqual({ code: "accepted" });
      const signed = makeMove(s, data, request).state;
      expect(must(teamHurt(signed, data, USER)).find((x) => x.playerId === best.id)).toMatchObject({ gamesLeft: games, outForSeason: season });
      expect(weekPlayers(signed, data, USER)[p].healthy).not.toContain(best.id);
      load(signed);
    }
  });

  it("a free man's absence runs by the league's weeks; the list counts the user's games, so a bye doesn't change it when he signs", () => {
    const bye = Array.from({ length: 18 }, (_, i) => i + 1).find((w) => !plays(start, USER, w)) as number;
    // Hurt in week 1 for longer than it takes to reach the bye.
    const s = { ...signedThenCut(bye + 2), season: withResults(start, bye).season };
    expect(gamesLeft(s, best.id)).toBe(bye + 2 - (bye - 1));
    const listed = freeAgents(s, data).find((x) => x.id === best.id)?.gamesLeft;
    expect(listed).toBe(bye + 2 - (bye - 2));
    const signed = makeMove(s, data, { sign: best.id, cut: at(s, USER, p).at(-1) as string }).state;
    expect(gamesLeft(signed, best.id)).toBe(listed);
    // And he heals.
    expect(gamesLeft({ ...signedThenCut(2), season: withResults(start, 3).season }, best.id)).toBe(0);
  });
});

describe("AI teams sign injury replacements", () => {
  const TEAM = start.teams.map((t) => t.id).find((t) => t !== USER && plays(start, t, 1) && plays(start, t, 2)) as TeamId;
  const SIZE = data.roster.rosterSize;
  const healthyAt = (roster: readonly RatedPlayer[], p: Position): number => roster.filter((x) => x.position === p && (x.out ?? 0) === 0).length;
  const count = (roster: readonly RatedPlayer[], p: Position): number => roster.filter((x) => x.position === p).length;
  /** TEAM with all but `left` of its men at each of these positions hurt in week 1. */
  const without = (left: Partial<Record<Position, number>>, gamesOut = 3, team = TEAM): FranchiseState =>
    hurt(start, 1, Object.entries(left).flatMap(([p, n]) => at(start, team, p as Position).slice(0, -n || undefined).map((id) => ({ id, week: 1, gamesOut, team }))));
  const movesOf = (s: FranchiseState, team = TEAM) => (s.moves ?? []).filter((m) => m.teamId === team).map((m) => ({ kind: m.kind, id: m.playerId, position: position(m.playerId) }));

  /** A made-up roster: `n` men at each position with their overalls falling, some out. */
  const roster = (n: Partial<Record<Position, number>>, out: Partial<Record<Position, number>> = {}): RatedPlayer[] =>
    POSITIONS.flatMap((p) => Array.from({ length: n[p] ?? limits[p].target }, (_, i) => ({ id: `${p}${i}`, position: p, overall: 80 - i, out: i < (out[p] ?? 0) ? 4 : 0 })));
  const someone = (q: Position, by: ReadonlySet<string>): RatedPlayer[] => ["a", "b", "c", "d", "e"].map((x, i) => ({ id: `free${q}${x}`, position: q, overall: 50 - i })).filter((x) => !by.has(x.id));
  const fill = (r: readonly RatedPlayer[], men = someone, size = SIZE) => fillRoster(r, size, men, limits, data.tradeAi, publicEye(data.tradeAi), true);

  it("a team short of healthy men signs until it has its minimum, one cut before each signing at 53, and says so in the log", () => {
    const s = without({ S: 1 });
    const filled = fillLeague(s, data, 2);
    const moves = movesOf(filled);
    const need = limits.S.min - 1;
    expect(moves.map((m) => m.kind)).toEqual(Array.from({ length: need }, () => ["cut", "sign"]).flat());
    expect(moves.filter((m) => m.kind === "sign").every((m) => m.position === "S")).toBe(true);
    const now = rated(filled, TEAM);
    expect(now).toHaveLength(SIZE);
    expect(healthyAt(now, "S")).toBe(limits.S.min);
    for (const p of POSITIONS) {
      expect(healthyAt(now, p)).toBeGreaterThanOrEqual(limits[p].min);
      expect(count(now, p)).toBeLessThanOrEqual(limits[p].max);
    }
    expect((filled.moves ?? []).every((m) => m.week === 2 && m.teamId === TEAM)).toBe(true);
    expect(weekPlayers(filled, data, TEAM).S.hurt).toEqual([]);
    expect(weekPlayers(s, data, TEAM).S.hurt).toHaveLength(need);
    load(filled);
    // The best healthy free men by the team's own eye.
    const eye = teamEye(s, data, TEAM);
    const free = freeMen(s, data, TEAM)("S", new Set()).map((x) => ({ id: x.id, v: eye.base(x) })).sort((a, b) => b.v - a.v || (a.id < b.id ? -1 : 1));
    expect(moves.filter((m) => m.kind === "sign").map((m) => m.id)).toEqual(free.slice(0, need).map((x) => x.id));
  });

  it("the user's team, a franchise without injuries and one without roster moves are left as they were", () => {
    const user = without({ S: 1 }, 3, USER);
    expect(fillLeague(user, data, 2)).toBe(user);
    const s = without({ S: 1 });
    const calm: FranchiseState = { ...s, settings: { ...s.settings, roster: { depth: true, rotation: true, injuries: false } } };
    expect(fillLeague(calm, data, 2)).toBe(calm);
  });

  it("when the last week closes only teams still in the playoffs sign replacements, a week before every team does", () => {
    const last = Math.max(...start.season.schedule.map((g) => g.week));
    const ai = start.teams.map((t) => t.id).filter((t) => t !== USER);
    // Linebackers, of whom enough are free for every playoff team to sign one.
    const allHurt = (week: number): FranchiseState =>
      hurt(start, week, ai.filter((t) => plays(start, t, week)).flatMap((team) => at(start, team, "LB").slice(0, at(start, team, "LB").length - limits.LB.min + 1).map((id) => ({ id, week, gamesOut: 3, team }))));
    const signers = (s: FranchiseState, week: number | null): Set<string> => new Set((fillLeague(s, data, week).moves ?? []).filter((m) => m.kind === "sign").map((m) => m.teamId));
    const done = allHurt(last);
    const seeded = new Set(must(standings(done, data)).conferences.flatMap((c) => c.seeds.map((x) => x.teamId)).filter((t) => t !== USER));
    expect(seeded.size).toBeGreaterThan(0);
    expect(freeAgents(done, data).filter((x) => x.position === "LB").length).toBeGreaterThanOrEqual(seeded.size);
    expect(signers(done, null)).toEqual(seeded);
    // With a game to come every team signs, for as long as men are free: the worst records first, so teams that end up out too.
    const before = signers(allHurt(last - 1), last);
    expect([...before].some((t) => !seeded.has(t))).toBe(true);
  });

  it("the cut is the least valued man any position can spare, healthy men counted, and never one just signed", () => {
    // The kicker behind the kicker, then a linebacker, are worth least; linebackers have no healthy man to spare.
    const lb = limits.LB.target - limits.LB.min;
    const r = roster({ S: 4 }, { S: 2, LB: lb }).map((x) => (x.position === "LB" && x.id === `LB${limits.LB.target - 1}` ? { ...x, overall: 1 } : x));
    expect(r).toHaveLength(SIZE);
    const { moves, roster: now } = fill(r);
    expect(moves.map((m) => m.kind)).toEqual(["cut", "sign"]);
    expect(moves[0]?.player.id).not.toBe(`LB${limits.LB.target - 1}`);
    expect(healthyAt(now, "LB")).toBe(limits.LB.min);
    // With nobody hurt at linebacker he is the one.
    expect(fill(r.map((x) => (x.position === "LB" ? { ...x, out: 0 } : x))).moves[0]?.player.id).toBe(`LB${limits.LB.target - 1}`);
    // Short at two positions: neither signing is undone by the other's cut.
    const two = fill(roster({}, { S: 3, TE: 3 }));
    const signed = two.moves.filter((m) => m.kind === "sign").map((m) => m.player.id);
    expect(signed).toHaveLength(4);
    for (const m of two.moves) if (m.kind === "cut") expect(signed).not.toContain(m.player.id);
    for (const p of POSITIONS) expect(healthyAt(two.roster, p)).toBeGreaterThanOrEqual(limits[p].min);
  });

  it("at a position's maximum a hurt man there goes, whoever is worth less elsewhere", () => {
    const over = limits.S.max - limits.S.target;
    const r = roster({ S: limits.S.max, DL: limits.DL.target - over }, { S: limits.S.max - 1 });
    expect(r).toHaveLength(SIZE);
    const { moves, roster: now } = fill(r);
    expect(moves.map((m) => [m.kind, m.player.position])).toEqual(Array.from({ length: limits.S.min - 1 }, () => [["cut", "S"], ["sign", "S"]]).flat());
    for (const m of moves) if (m.kind === "cut") expect(m.player.out).toBeGreaterThan(0);
    expect(count(now, "S")).toBe(limits.S.max);
    expect(healthyAt(now, "S")).toBe(limits.S.min);
  });

  it("with nobody healthy free, or nobody to cut, nothing happens and the hurt man plays", () => {
    const r = roster({}, { S: 3 });
    expect(fill(r, () => []).moves).toEqual([]);
    expect(fill(r, (q, by) => someone(q, by).map((x) => ({ ...x, out: 1 }))).moves).toEqual([]);
    // Every position at its minimum of all men: no cut is legal, so no signing either.
    const bare = roster(Object.fromEntries(POSITIONS.map((p) => [p, limits[p].min])), { S: 1 });
    expect(fill(bare, someone, bare.length).moves).toEqual([]);
    // In the league: everyone free at safety was cut by the team this season.
    const s = without({ S: 1 });
    const barred: FranchiseState = { ...s, moves: freeAgents(s, data).filter((x) => x.position === "S").map((x) => cutOf(s, TEAM, x.id, 1)) };
    expect(fillLeague(barred, data, 2)).toBe(barred);
    expect(weekPlayers(barred, data, TEAM).S.hurt).toHaveLength(limits.S.min - 1);
  });

  it("a position whose numbers are all worn signs nobody and costs nobody, and the others still sign", () => {
    const s = without({ S: 1, TE: 2 });
    // Every number a safety may wear is worn twice over by men the fill keeps, so no cut frees one.
    const legal = Array.from({ length: 100 }, (_, n) => n).filter((n) => jerseyNumberAllowed(data.game.engine.rules, "S", n));
    const cuts = new Set(movesOf(fillLeague(s, data, 2)).filter((m) => m.kind === "cut").map((m) => m.id));
    const kept = (s.rosters[TEAM] ?? []).filter((id) => !cuts.has(id));
    expect(kept.length).toBeGreaterThanOrEqual(legal.length);
    const full: FranchiseState = { ...s, numbers: { ...s.numbers, ...Object.fromEntries([...kept, ...cuts].map((id, i) => [id, legal[i % legal.length] as number])) } };
    const after = fillLeague(full, data, 2);
    const signed = movesOf(after).filter((m) => m.kind === "sign");
    expect(signed.map((m) => m.position)).toEqual(Array.from({ length: limits.TE.min - 2 }, () => "TE"));
    expect(movesOf(after)).toHaveLength(2 * signed.length);
    expect(weekPlayers(after, data, TEAM).S.hurt).toHaveLength(limits.S.min - 1);
    // A trade is answered all the same, and the safeties wait.
    const offer: TradeOffer = { partner: TEAM, give: [at(s, USER, "WR")[0] as string], get: [at(s, TEAM, "WR").at(-1) as string] };
    const deal = proposeTrade(full, data, offer);
    expect(deal.answer).toEqual({ code: "accepted" });
    expect((deal.moves ?? []).every((m) => m.kind === "cut" || position(m.playerId) !== "S")).toBe(true);
  });

  it("nothing new happens, nothing is signed; the hurt man heals and both stay", () => {
    const s = fillLeague(without({ S: 1 }, 2), data, 2);
    expect(fillLeague(s, data, 2)).toBe(s);
    const later = [2, 3, 4].map((week): FranchiseState => ({ ...s, season: withResults(start, week).season }));
    for (const [i, x] of later.entries()) expect(fillLeague(x, data, i + 3)).toBe(x);
    const healed = later[2] as FranchiseState;
    const men = (s.moves ?? []).filter((m) => m.kind === "sign").map((m) => m.playerId);
    expect(rated(healed, TEAM).every((x) => x.out === 0)).toBe(true);
    for (const id of [...men, ...at(start, TEAM, "S")].filter((id) => !(s.moves ?? []).some((m) => m.kind === "cut" && m.playerId === id))) expect(healed.rosters[TEAM]).toContain(id);
  });

  it("a trade that puts the partner over a position's maximum is illegal, whoever its replacements would cut", () => {
    // Full at receiver, all but two of them hurt: with replacements signed first a receiver would go.
    let s = start;
    const free = freeAgents(s, data).filter((x) => x.position === "WR").map((x) => x.id);
    const extra = free.slice(0, limits.WR.max - at(s, TEAM, "WR").length);
    const out = at(s, TEAM, "OL").slice(-extra.length);
    for (const id of out) s = dropped(s, TEAM, id, 1);
    s = { ...s, rosters: { ...s.rosters, [TEAM]: [...(s.rosters[TEAM] ?? []), ...extra] }, numbers: { ...s.numbers, ...Object.fromEntries(extra.map((id, i) => [id, i])) } };
    s = hurt(s, 1, at(s, TEAM, "WR").slice(2).map((id) => ({ id, week: 1, gamesOut: 3, team: TEAM })));
    expect(rated(s, TEAM)).toHaveLength(SIZE);
    const calm: FranchiseState = { ...s, injuries: [] };
    const offer: TradeOffer = { partner: TEAM, give: [at(s, USER, "WR")[0] as string], get: [at(s, TEAM, "S").at(-1) as string] };
    expect(proposeTrade(calm, data, offer).answer).toMatchObject({ code: "invalidRoster", position: "WR" });
    expect(proposeTrade(s, data, offer).answer).toEqual(proposeTrade(calm, data, offer).answer);
  });

  it("a partner signs them on its real roster after a trade, and its answer is the one it gives when it can't", () => {
    const s = without({ S: 1, TE: 1 });
    const barred: FranchiseState = { ...s, moves: freeAgents(s, data).map((x) => cutOf(s, TEAM, x.id, 1)) };
    const quiet: FranchiseState = { ...s, settings: { ...s.settings, office: { moves: true, opinions: false, money: false } } };
    const seen = new Map<string, number>();
    let signed = 0;
    for (const p of ["WR", "CB", "RB", "OL"] as const) {
      for (const [i, mine] of at(s, USER, p).entries()) {
        for (const get of at(s, TEAM, p).slice(0, 4)) {
          for (const give of [[mine], [mine, at(s, USER, "QB").at(-1) as string]]) {
            const offer: TradeOffer = { partner: TEAM, give, get: [get] };
            // The roster it decides on has no replacement for a hurt man: a 1 for 1 leaves nobody to sign.
            if (give.length === 1) expect(evaluateTrade(quiet, data, offer).values?.partner?.replacements).toBeUndefined();
            const free = proposeTrade(s, data, offer);
            const bare = proposeTrade(barred, data, offer);
            expect(free.answer, JSON.stringify([i, offer])).toEqual(bare.answer);
            seen.set(free.answer.code, (seen.get(free.answer.code) ?? 0) + 1);
            if (free.answer.code !== "accepted") continue;
            expect(free.trade?.answer).toEqual(bare.trade?.answer);
            const now = rated(free.state, TEAM);
            expect(now).toHaveLength(SIZE);
            for (const q of POSITIONS) expect(healthyAt(now, q)).toBeGreaterThanOrEqual(limits[q].min);
            expect((bare.moves ?? []).some((m) => m.kind === "sign")).toBe(false);
            signed += (free.moves ?? []).filter((m) => m.kind === "sign").length;
          }
        }
      }
    }
    expect(seen.get("accepted")).toBeGreaterThan(5);
    expect(seen.get("refused")).toBeGreaterThan(5);
    expect(signed).toBeGreaterThan(0);
  });
});

describe("a save's injuries follow trades and moves", () => {
  // A partner and a new team that play in weeks 1 to 4.
  const others = start.teams.map((t) => t.id).filter((t) => t !== USER && [1, 2, 3, 4].every((w) => plays(start, t, w)));
  const partner = others[0] as TeamId;
  const next = others.find((t) => t !== partner && ![1, 2, 3, 4].some((w) => start.season.schedule.some((g) => g.week === w && [g.home, g.away].includes(t) && ([g.home, g.away].includes(partner) || [g.home, g.away].includes(USER))))) as TeamId;

  it("hurt, traded, hurt, cut, signed elsewhere the same week and hurt again: it loads; a game of a team he had left does not", () => {
    expect([1, 2, 3].every((w) => plays(start, USER, w))).toBe(true);
    expect(next).toBeDefined();
    const man = at(start, partner, "WR").at(-1) as string;
    // Week 1 with the partner, traded to the user for week 2, cut and signed by another team for week 3.
    const s1 = hurt(start, 1, [{ id: man, week: 1, gamesOut: 1, team: partner }]);
    const trade = proposeTrade(s1, data, { partner, give: [at(s1, USER, "WR")[0] as string], get: [man] });
    expect(trade.answer.code).toBe("accepted");
    const s2 = hurt(trade.state, 2, [{ id: man, week: 2, gamesOut: 1, team: USER }]);
    load(s2);
    const s3 = dropped(s2, USER, man);
    const out = at(s3, next, "WR").at(-1) as string;
    const without = dropped(s3, next, out);
    const signed: FranchiseState = {
      ...without,
      rosters: { ...without.rosters, [next]: [...(without.rosters[next] ?? []), man] },
      numbers: { ...without.numbers, [man]: Array.from({ length: 100 }, (_, n) => n).find((n) => n >= 10 && n <= 49 && !(without.rosters[next] ?? []).some((id) => without.numbers[id] === n)) as number },
      moves: [...(without.moves ?? []), { season: 0, week: 3, teamId: next, playerId: man, kind: "sign" }],
    };
    const again = hurt(signed, 3, [{ id: man, week: 3, gamesOut: 2, team: next }]);
    expect(load(again).injuries).toEqual(again.injuries);
    expect(gamesLeft(again, man)).toBe(2);
    for (const [team, week] of [[USER, 1], [partner, 2], [next, 2], [USER, 3], [partner, 3]] as const) {
      const wrong = hurt(signed, 3, [{ id: man, week, gamesOut: 2, team }]);
      // Drop the true injuries, so only this one can be wrong.
      const r = restored({ ...wrong, injuries: (wrong.injuries ?? []).slice(-1) });
      const together = wrong.season.results.some((g) => g.week === week && [g.home, g.away].includes(USER) && [g.home, g.away].includes(partner));
      if (!together) expect(r, `${team} week ${week}`).toMatchObject({ ok: false, error: { code: "badSave" } });
    }
  });

  it("a move with no week open was made after the regular season: it holds for the playoffs' injuries only", () => {
    const man = bestFree(start, "WR").id;
    const s = hurt(start, 1, [{ id: man, week: 1, gamesOut: 1, team: next }]);
    const out = at(s, next, "WR").at(-1) as string;
    const without = dropped(s, next, out);
    const signed = (week: number | null): FranchiseState => ({
      ...without,
      rosters: { ...without.rosters, [next]: [...(without.rosters[next] ?? []), man] },
      numbers: { ...without.numbers, [man]: without.numbers[out] ?? (s.numbers[out] as number) },
      moves: [...(without.moves ?? []), { season: 0, week, teamId: next, playerId: man, kind: "sign" }],
    });
    load(signed(1));
    for (const week of [2, null]) expect(restored(signed(week))).toMatchObject({ ok: false, error: { code: "badSave" } });
  });
});

describe("the user's depth order after moves", () => {
  it("a cut man drops out of the order, a signed one takes his place by overall, a swap keeps the rest, and the game fields that order", () => {
    const p: Position = "WR";
    const order = [...at(start, USER, p)].reverse();
    const mine = must(setDepthOrder(start, data, p, order));
    const second = order[1] as string;
    const fieldedOrder = (s: FranchiseState): string[] => {
      const game = s.season.schedule.find((g) => g.week === openWeek(s) && (g.home === USER || g.away === USER)) as FranchiseState["season"]["schedule"][number];
      const setup = gameSetup(s, data, game);
      return setup[game.home === USER ? "home" : "away"].pool.players.filter((x) => x.position === p).map((x) => x.id);
    };
    const cut = makeMove(mine, data, { sign: null, cut: second }).state;
    expect(cut.depth?.WR).toContain(second);
    expect(teamDepth(cut, data, USER)[p]).toEqual({ position: p, order: order.filter((x) => x !== second), byUser: true });
    expect(fieldedOrder(cut)).toEqual(order.filter((x) => x !== second));
    // A new order while a listed man is gone is his 5, and loads.
    const reordered = must(setDepthOrder(cut, data, p, [...order.filter((x) => x !== second)].reverse()));
    expect(teamDepth(load(reordered), data, USER)[p].order).toEqual(order.filter((x) => x !== second).reverse());

    const man = bestFree(cut, p).id;
    const signed = makeMove(cut, data, { sign: man, cut: null }).state;
    expect(signed.rosters[USER]).toContain(man);
    const now = teamDepth(signed, data, USER)[p].order;
    expect(now.filter((x) => x !== man)).toEqual(order.filter((x) => x !== second));
    const ovr = overalls(currentPlayers(signed), data.overallWeights);
    const below = now.findIndex((x) => x !== man && (ovr.get(x) as number) < (ovr.get(man) as number));
    expect(now.indexOf(man)).toBe(below === -1 ? now.length - 1 : below - 1);
    expect(fieldedOrder(signed)).toEqual(now);
    const swapped = makeMove(mine, data, { sign: man, cut: second }).state;
    expect(teamDepth(swapped, data, USER)[p].order).toEqual(now);
    expect(stateKit(swapped, data).data).toEqual(stateKit(mine, data).data);
    load(swapped);
  });
});

describe("season stats and roster moves", () => {
  it("a cut man's stats stay as they were while he is free and off the lists; a man signed counts from his first game", { timeout: 120_000 }, () => {
    let s = must(simFranchiseWeek(start, data, { includeUser: true })).state;
    s = must(simFranchiseWeek(s, data, { includeUser: true })).state;
    // QB never sits under M5 rotation, so putting the signed man first guarantees he starts every game he plays.
    const cut = at(s, USER, "QB")[0] as string;
    const man = bestFree(s, "QB").id;
    const line = s.lines?.[cut];
    expect(line?.starts).toBeGreaterThan(0);
    expect(s.lines?.[man]).toBeUndefined();
    const swap = makeMove(s, data, { sign: man, cut });
    expect(swap.answer.code).toBe("accepted");
    s = load(swap.state);
    // First in the order, so he starts.
    s = must(setDepthOrder(s, data, "QB", [man, ...at(s, USER, "QB").filter((id) => id !== man)]));
    s = load(must(simFranchiseWeek(s, data, { includeUser: true })).state);
    s = load(must(simFranchiseWeek(s, data, { includeUser: true })).state);
    expect(s.lines?.[cut]).toEqual(line);
    expect(must(teamSeasonStats(s, USER)).players).not.toHaveProperty(cut);
    expect(leagueLeaders(s).lists.flatMap((l) => l.rows.map((r) => r.playerId))).not.toContain(cut);
    const games = s.season.results.filter((r) => r.week > 2 && (r.home === USER || r.away === USER)).length;
    expect(games).toBeGreaterThan(0);
    expect(must(teamSeasonStats(s, USER)).players[man]?.starts).toBe(games);
  });
});

describe("a season with everything on", () => {
  it("moves and trades each week; every week's save loads as it was, every roster is legal and the title is played", { timeout: 300_000 }, () => {
    let s = start;
    let trades = 0;
    let moves = 0;
    let hurtCut = 0;
    for (let week = 1; week <= data.schedule.weeks; week++) {
      const p = POSITIONS[week % 9] as Position;
      // He cuts a hurt man there if he has one.
      const cut = at(s, USER, p).find((id) => gamesLeft(s, id) > 0) ?? (at(s, USER, p).at(-1) as string);
      if (gamesLeft(s, cut) > 0) hurtCut++;
      const swap = makeMove(s, data, { sign: bestFree(s, p).id, cut });
      expect(swap.answer.code).toBe("accepted");
      moves++;
      s = swap.state;
      const partner = `T${String(1 + (week % 31)).padStart(2, "0")}`;
      const deal = [0, 1].map((i) => proposeTrade(s, data, { partner, give: [at(s, USER, "WR")[i] as string], get: at(s, partner, "WR").slice(-2, -1), cuts: [] })).find((r) => r.answer.code === "accepted");
      if (deal !== undefined) {
        trades++;
        s = deal.state;
      }
      const run = must(simFranchiseWeek(s, data, { includeUser: true }));
      expect(run.failed).toBeNull();
      s = run.state;
      expect(load(s)).toEqual(stampBuild(s, data, BUILD));
      for (const t of s.teams) {
        const ids = s.rosters[t.id] ?? [];
        expect(ids).toHaveLength(data.roster.rosterSize);
        for (const q of POSITIONS) expect(ids.filter((id) => position(id) === q).length).toBeGreaterThanOrEqual(limits[q].min);
        // An AI team plays nobody hurt while a healthy man there is free to it.
        if (t.id === USER) continue;
        const who = weekPlayers(s, data, t.id);
        const free = freeMen(s, data, t.id);
        for (const q of POSITIONS) if (who[q].hurt.length > 0) expect(free(q, new Set()).filter((x) => (x.out ?? 0) === 0), `${t.id} ${q} week ${week}`).toEqual([]);
      }
    }
    expect(moves).toBe(data.schedule.weeks);
    expect((s.moves ?? []).filter((m) => m.teamId !== USER && m.kind === "sign").length).toBeGreaterThan(0);
    expect(trades).toBeGreaterThan(0);
    expect(s.injuries?.length).toBeGreaterThan(100);
    expect(s.phase).toBe("playoffs");
    const end = must(simPlayoffsTo(s, data, stateKit(s, data), titleRound(data) + 1)).state;
    expect(end.phase).toBe("complete");
    load(end);
    expect(hurtCut).toBeGreaterThan(0);
  });
});
