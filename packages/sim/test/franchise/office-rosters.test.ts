// Where M6's roster moves and opinions meet M5's depth, rotation and injuries (the section "With M5's
// rosters on" in docs/specs/m6b-trade-answers-build.md): everything on in one franchise, as the app
// creates it.

import { describe, expect, it } from "vitest";
import { POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import type { FranchiseBuild, FranchiseData, FranchiseState, MoveRecord, PlayerInjury, TeamId, TradeOffer } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import { createFranchise, currentPlayers, evaluateMove, evaluateTrade, fillLeague, fillRoster, freeAgents, freeMen, gamesLeft, gameSetup, makeMove, needModel, openWeek, overalls, playerIndex, proposeTrade, publicEye, replacementMen, restoreFranchise, rosterLimits, rosterNeeds, rosterValues, runDraft, setDepthOrder, sideValue, simFranchiseWeek, simPlayoffsTo, stampBuild, stateKit, teamDepth, teamHurt, titleRound, weekPlayers } from "../../src/franchise/index";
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
  const best = bestFree(start, p);
  const free = freeAgents(start, data).filter((x) => x.position === p);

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
    const signs = (out: number): string[] => fillRoster(short, short.length + 1, men(out), limits, data.tradeAi).moves.map((m) => m.player.id);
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
      }
    }
    expect(moves).toBe(data.schedule.weeks);
    expect(trades).toBeGreaterThan(0);
    expect(s.injuries?.length).toBeGreaterThan(100);
    expect(s.phase).toBe("playoffs");
    const end = must(simPlayoffsTo(s, data, stateKit(s, data), titleRound(data) + 1)).state;
    expect(end.phase).toBe("complete");
    load(end);
    expect(hurtCut).toBeGreaterThan(0);
  });
});
