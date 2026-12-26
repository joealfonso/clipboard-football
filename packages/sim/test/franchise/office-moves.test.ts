// M6 A, roster moves (docs/specs/m6a-roster-moves-build.md): the engineer's run checks. The
// test-writer's spec tests are separate.

import { describe, expect, it } from "vitest";
import { jerseyNumberAllowed, POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import type { CreateFranchiseOptions, FranchiseBuild, FranchiseState, MoveRequest, TeamId, TradeOffer } from "../../../shared/src/franchise";
import { officeSchema, parseFranchiseSave } from "../../../shared/src/franchise-schema";
import { createFranchise, evaluateMove, fillLeague, fillRoster, franchiseKit, freeAgents, makeMove, openWeek, overalls, playerIndex, proposeTrade, replacementMen, restoreFranchise, rosterLimits, runDraft, simGame, stampBuild, teamPool, teamSummary, tradeWindow } from "../../src/franchise/index";
import type { RatedPlayer } from "../../src/franchise/index";
import { OFFICE_STREAMS, STREAMS } from "../../src/franchise/streams";
import { Rng } from "../../src/rng";
import { evaluateTrade } from "./public-trade";
import { withResults } from "./spec-trades-support";
import { allAiDraft, franchiseFiles, loadFranchiseData, must } from "./support";

const data = loadFranchiseData();
const limits = rosterLimits(data);
const SIZE = data.roster.rosterSize;
const USER = "T00";
const BUILD: FranchiseBuild = { dataHash: "d", franchiseDataHash: "f", codeHash: "c" };

function drafted(seed: number, office?: CreateFranchiseOptions["office"]): FranchiseState {
  const made = must(createFranchise(data, { seed, userTeam: USER, ...(office === undefined ? {} : { office }) }));
  return must(runDraft({ ...made, draft: { ...made.draft, autoDraft: true } }, data)).state;
}

const off = allAiDraft(data, 3);
const on = drafted(3, { moves: true });
const index = playerIndex(on.players);
const ovr = overalls(on.players, data.overallWeights);
const rated = (id: string): RatedPlayer => ({ id, position: (index.get(id) as { position: Position }).position, overall: ovr.get(id) as number });
const roster = (s: FranchiseState, team: TeamId): string[] => [...(s.rosters[team] ?? [])];
/** A team's players at a position, the best first. */
const at = (s: FranchiseState, team: TeamId, position: Position): string[] => must(teamSummary(s, data, team)).positions[position].players.map((p) => p.id);
const free = (s: FranchiseState, position?: Position): string[] => freeAgents(s, data).filter((p) => position === undefined || p.position === position).map((p) => p.id);
const move = (s: FranchiseState, request: MoveRequest): FranchiseState => {
  const r = makeMove(s, data, request);
  expect(r.answer).toEqual({ code: "accepted" });
  return r.state;
};
const load = (s: FranchiseState, build = BUILD) => {
  const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(s)));
  if (!parsed.ok) throw new Error(parsed.message);
  return restoreFranchise(parsed.state, data, build);
};

/** Every way a franchise's rosters can be illegal: AI teams at exactly 53, the user at most, limits and numbers for all. */
function problems(s: FranchiseState): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const t of s.teams) {
    const ids = roster(s, t.id);
    if (t.id === USER ? ids.length > SIZE : ids.length !== SIZE) out.push(`${t.id} has ${ids.length}`);
    for (const p of POSITIONS) {
      const n = ids.filter((id) => rated(id).position === p).length;
      if (n < limits[p].min || n > limits[p].max) out.push(`${t.id} has ${n} ${p}`);
    }
    const worn = ids.map((id) => s.numbers[id]);
    if (new Set(worn).size !== ids.length) out.push(`${t.id} repeats a number`);
    for (const id of ids) {
      if (seen.has(id)) out.push(`${id} twice`);
      seen.add(id);
      if (!jerseyNumberAllowed(data.game.engine.rules, rated(id).position, s.numbers[id] as number)) out.push(`${id} wears ${s.numbers[id]}`);
    }
  }
  if (Object.keys(s.numbers).length !== seen.size) out.push("a free player has a number");
  return out;
}

/** The first accepted offer of `give` for `get` players with T06, the user's best first, his worst players cut. */
function accepted(s: FranchiseState, give: number, get: number, partner = "T06"): TradeOffer {
  const byOverall = (team: TeamId): string[] => roster(s, team).sort((a, b) => rated(b).overall - rated(a).overall || (a < b ? -1 : 1));
  const mine = byOverall(USER);
  const theirs = byOverall(partner).reverse();
  for (let i = 0; i + give <= mine.length; i++) {
    for (let j = 0; j + get <= 12; j++) {
      const offer = { partner, give: mine.slice(i, i + give), get: theirs.slice(j, j + get) };
      const over = Math.max(0, mine.length - give + get - SIZE);
      const cuttable = mine.filter((id) => !offer.give.includes(id) && at(s, USER, rated(id).position).length > limits[rated(id).position].min + 1);
      const cuts = over === 0 ? [] : cuttable.slice(-over);
      const full = { ...offer, cuts };
      if (evaluateTrade(s, data, full).answer.code === "accepted") return full;
    }
  }
  throw new Error("no accepted offer");
}

describe("M6 A: the switch", () => {
  it("office.json parses and holds one overall per position", () => {
    const file = franchiseFiles().office as Record<string, unknown>;
    expect(officeSchema.safeParse(file).success).toBe(true);
    expect(officeSchema.safeParse({ ...file, replacement: { QB: 46 } }).success).toBe(false);
    expect(Object.values(STREAMS)).not.toContain(OFFICE_STREAMS.officeNumbers);
  });

  it("no option writes no key; a partial one fills the rest with false; the draft is the same either way", () => {
    expect(off.settings).not.toHaveProperty("office");
    expect(on.settings.office).toEqual({ moves: true, opinions: false, money: false });
    expect(on).not.toHaveProperty("moves");
    const { office, ...settings } = on.settings;
    expect(office).toBeDefined();
    expect({ ...on, settings }).toEqual(off);
  });

  it("off: moves answer movesOff, trades gain no key, cuts are a bad offer, stored moves are damage", () => {
    const cut = roster(off, USER)[0] as string;
    const r = makeMove(off, data, { sign: null, cut });
    expect(r).toEqual({ state: off, answer: { code: "movesOff" }, moves: [] });
    expect(r.state).toBe(off);
    const offer = { partner: "T06", give: roster(off, USER).slice(0, 1), get: roster(off, "T06").slice(0, 1) };
    expect(Object.keys(evaluateTrade(off, data, offer))).toEqual(["answer", "values", "after"]);
    expect(Object.keys(proposeTrade(off, data, offer))).toEqual(["state", "answer", "trade"]);
    expect(evaluateTrade(off, data, { ...offer, cuts: [cut] }).answer).toMatchObject({ code: "badOffer", reason: "cutsNotAllowed" });
    expect(evaluateTrade(off, data, { ...offer, get: roster(off, "T06").slice(0, 2) }).answer).toMatchObject({ code: "badOffer", reason: "unequalCounts" });
    expect(load({ ...off, moves: [] })).toMatchObject({ ok: false, error: { code: "badSave" } });
    expect(load({ ...on, settings: { ...on.settings, office: { moves: false, opinions: true, money: true } }, moves: [] })).toMatchObject({ ok: false });
  });
});

describe("M6 A: the user's moves", () => {
  const wr = at(on, USER, "WR");
  const lastWr = wr[wr.length - 1] as string;
  const kicker = at(on, USER, "K")[0] as string;
  const freeWr = free(on, "WR")[0] as string;
  const freeK = free(on, "K")[0] as string;
  const inGame = { gameId: "g", log: [], build: BUILD };

  const roomy = move(on, { sign: null, cut: lastWr });
  let maxed = on;
  while (at(maxed, USER, "QB").length < limits.QB.max) maxed = move(maxed, { sign: free(maxed, "QB")[0] as string, cut: at(maxed, USER, "LB").at(-1) as string });
  const spareRoom = move(maxed, { sign: null, cut: at(maxed, USER, "LB").at(-1) as string });

  it.each<[string, FranchiseState, MoveRequest, object]>([
    ["the draft", { ...on, phase: "draft" }, { sign: freeWr, cut: null }, { code: "windowClosed", reason: "draft", openWeek: 1 }],
    ["the playoffs", { ...on, phase: "playoffs" }, { sign: null, cut: null }, { code: "windowClosed", reason: "postseason", openWeek: 1 }],
    ["a game in progress, over a week in progress", { ...withResults(on, 0, 2), userGameInProgress: inGame }, { sign: freeWr, cut: null }, { code: "gameInProgress", gameId: "g" }],
    ["a week in progress, over a bad move", withResults(on, 1, 2), { sign: null, cut: null }, { code: "windowClosed", reason: "weekInProgress", openWeek: 2 }],
    ["nobody named", on, { sign: null, cut: null }, { code: "badMove", reason: "noPlayer" }],
    ["a non-string", on, { sign: 7 as unknown as string, cut: null }, { code: "badMove", reason: "badId" }],
    ["the same player twice", on, { sign: lastWr, cut: lastWr }, { code: "badMove", reason: "samePlayer" }],
    ["an unknown player", on, { sign: "nobody", cut: "no one" }, { code: "unknownPlayer", playerId: "nobody" }],
    ["a player on a roster", on, { sign: roster(on, "T05")[0] as string, cut: lastWr }, { code: "notFree", playerId: roster(on, "T05")[0], teamId: "T05" }],
    ["another team's player", on, { sign: freeWr, cut: roster(on, "T05")[0] as string }, { code: "notYourPlayer", playerId: roster(on, "T05")[0], teamId: USER }],
    ["a player he cut", roomy, { sign: lastWr, cut: null }, { code: "cutThisSeason", playerId: lastWr }],
    ["a full roster", on, { sign: freeWr, cut: null }, { code: "rosterFull", count: SIZE + 1, rosterSize: SIZE }],
    ["a full position", spareRoom, { sign: free(spareRoom, "QB")[0] as string, cut: null }, { code: "positionMax", position: "QB", count: limits.QB.max + 1, max: limits.QB.max }],
    ["the last kicker", on, { sign: null, cut: kicker }, { code: "positionMin", position: "K", count: 0, min: 1 }],
  ])("refuses %s and changes nothing", (_name, state, request, answer) => {
    const before = JSON.stringify(state);
    const r = makeMove(state, data, request);
    expect(r.answer).toEqual(answer);
    expect(r.state).toBe(state);
    expect(r.moves).toEqual([]);
    expect(evaluateMove(state, data, request)).toEqual({ answer, before: null, after: null, moves: [] });
    expect(JSON.stringify(state)).toBe(before);
  });

  it("noJerseyNumber when every legal number is worn", () => {
    // A rule set that gives kickers one number, which a teammate wears.
    const worn = on.numbers[roster(on, USER).find((id) => id !== kicker) as string] as number;
    const rules = { ...data.game.engine.rules, jerseyNumbers: { ...data.game.engine.rules.jerseyNumbers, K: [[worn, worn]] } };
    const tight = { ...data, game: { ...data.game, engine: { ...data.game.engine, rules } } } as unknown as typeof data;
    const r = makeMove(on, tight, { sign: freeK, cut: kicker });
    expect(r.answer).toEqual({ code: "noJerseyNumber", teamId: USER, playerId: freeK, position: "K" });
    expect(r.state).toBe(on);
  });

  it("a lone kicker is swapped in one move, logged cut first, and the number repeats", () => {
    const request = { sign: freeK, cut: kicker };
    const preview = evaluateMove(on, data, request);
    const done = makeMove(on, data, request);
    expect(preview.answer).toEqual({ code: "accepted" });
    expect(done.moves).toEqual(preview.moves);
    expect(done.state.moves).toEqual([
      { season: 0, week: 1, teamId: USER, playerId: kicker, kind: "cut" },
      { season: 0, week: 1, teamId: USER, playerId: freeK, kind: "sign" },
    ]);
    expect(preview.before).toEqual(must(teamSummary(on, data, USER)));
    expect(preview.after).toEqual(must(teamSummary(done.state, data, USER)));
    expect(done.state.numbers).not.toHaveProperty(kicker);
    expect(makeMove(on, data, request).state).toEqual(done.state);
    expect(problems(done.state)).toEqual([]);
    const pool = teamPool(done.state, data, USER).players.map((p) => p.id);
    expect(pool).toContain(freeK);
    expect(pool).not.toContain(kicker);
  });

  it("a position already under its minimum, from a build with other limits, can still be swapped at but not cut", () => {
    const line = at(on, USER, "OL");
    const gone = line.slice(limits.OL.min - 1);
    const numbers = { ...on.numbers };
    for (const id of gone) Reflect.deleteProperty(numbers, id);
    const thin = { ...on, numbers, rosters: { ...on.rosters, [USER]: roster(on, USER).filter((id) => !gone.includes(id)) } };
    const cut = line[0] as string;
    const sign = free(on, "OL")[0] as string;
    expect(at(move(thin, { sign, cut }), USER, "OL")).toHaveLength(limits.OL.min - 1);
    expect(makeMove(thin, data, { sign: null, cut }).answer).toEqual({ code: "positionMin", position: "OL", count: limits.OL.min - 2, min: limits.OL.min });
  });

  it("free players come in board order with a depth place and the cut mark; moves go on after the trade deadline", () => {
    const list = freeAgents(roomy, data);
    expect(list).toHaveLength(on.players.length - on.teams.length * SIZE + 1);
    for (let i = 1; i < list.length; i++) expect((list[i - 1] as { overall: number }).overall).toBeGreaterThanOrEqual((list[i] as { overall: number }).overall);
    expect(list.filter((p) => p.cutThisSeason).map((p) => p.id)).toEqual([lastWr]);
    const signed = move(roomy, { sign: freeWr, cut: null });
    expect(at(signed, USER, "WR").indexOf(freeWr) + 1).toBe(list.find((p) => p.id === freeWr)?.depthRank);
    const late = withResults(on, 12);
    expect(tradeWindow(late, data)).toMatchObject({ reason: "deadlinePassed" });
    expect(makeMove(late, data, { sign: freeWr, cut: lastWr })).toMatchObject({ answer: { code: "accepted" }, moves: [{ week: 13 }, { week: 13 }] });
  });
});

describe("M6 A: the fill rule", () => {
  const base = roster(on, "T06").map(rated);
  const none = () => [];
  const without = (position: Position): RatedPlayer[] => base.filter((p) => p.position !== position);

  it("below a minimum at the roster size: cuts first, then signs the best man there, ties to the lower id", () => {
    const extra: RatedPlayer = { id: "zz", position: "WR", overall: 1 };
    const short = [...without("K"), extra];
    const men = [{ id: "k3", position: "K", overall: 60 }, { id: "k2", position: "K", overall: 70 }, { id: "k1", position: "K", overall: 70 }] as const;
    const r = fillRoster(short, SIZE, (p) => men.filter((m) => m.position === p), limits, data.tradeAi);
    expect(r.moves.map((m) => [m.kind, m.player.id])).toEqual([["cut", "zz"], ["sign", "k1"]]);
    expect(r.roster).toHaveLength(SIZE);
  });

  it("over the size it cuts, under it signs below target first, and a position with nobody free is skipped", () => {
    const low: RatedPlayer[] = [1, 2].map((n) => ({ id: `low${n}`, position: "RB", overall: 1 }));
    expect(fillRoster([...base, ...low], SIZE, none, limits, data.tradeAi).moves.map((m) => m.player.id)).toEqual(["low1", "low2"]);
    // Everyone at his position's target but one tight end: he is replaced before a far better extra quarterback.
    const full = POSITIONS.flatMap((p) => Array.from({ length: limits[p].target }, (_, i): RatedPlayer => ({ id: `${p}${i}`, position: p, overall: 50 })));
    expect(full).toHaveLength(SIZE);
    const men = (p: Position, signed: ReadonlySet<string>): RatedPlayer[] => [{ id: `free${p}`, position: p, overall: p === "QB" ? 99 : 40 }].filter((m) => !signed.has(m.id));
    const short = full.filter((p) => p.id !== "TE0");
    expect(fillRoster(short, SIZE, men, limits, data.tradeAi).moves.map((m) => m.player.id)).toEqual(["freeTE"]);
    // Nobody free at tight end: the best man at a position under its maximum.
    expect(fillRoster(short, SIZE, (p, signed) => (p === "TE" ? [] : men(p, signed)), limits, data.tradeAi).moves.map((m) => m.player.id)).toEqual(["freeQB"]);
    expect(fillRoster(without("K"), SIZE, none, limits, data.tradeAi).moves).toEqual([]);
    expect(fillRoster(base, SIZE, men, limits, data.tradeAi)).toEqual({ roster: base, moves: [] });
  });

  it("replacement ids can't be a player's, whatever the players are called", () => {
    const players = [{ ...(on.players[0] as (typeof on.players)[number]), id: "~QB1" }, { ...(on.players[1] as (typeof on.players)[number]), id: "~~x" }];
    const r = replacementMen(players, data.office);
    const first = r.men("QB", new Set())[0] as RatedPlayer;
    const second = r.men("QB", new Set([first.id]))[0] as RatedPlayer;
    expect(first.overall).toBe(data.office.replacement.QB);
    expect(second.id).not.toBe(first.id);
    for (const p of players) expect(r.isReplacement(p.id)).toBe(false);
    expect(r.isReplacement(second.id)).toBe(true);
  });

  it("a week's close fills short AI teams worst record first, never the user; a full league is the same state", () => {
    expect(fillLeague(on, data, 2)).toBe(on);
    const drop = (s: FranchiseState, team: TeamId, id: string): FranchiseState => {
      const numbers = { ...s.numbers };
      Reflect.deleteProperty(numbers, id);
      return { ...s, numbers, rosters: { ...s.rosters, [team]: roster(s, team).filter((x) => x !== id) } };
    };
    const week1 = on.season.schedule.filter((g) => g.week === 1);
    const loser = (week1[0] as { away: string }).away;
    const winner = (week1[0] as { home: string }).home;
    // withResults has the first game's home team win.
    let hurt = withResults(on, 0, week1.length - 1);
    for (const team of [winner, loser, USER]) hurt = drop(hurt, team, at(hurt, team, "K")[0] as string);
    const best = free(hurt, "K");
    const last = week1[week1.length - 1] as (typeof week1)[number];
    const usersGame = last.home === USER || last.away === USER || [last.home, last.away].some((t) => t === winner || t === loser);
    expect(usersGame).toBe(false);
    const closed = must(simGame(hurt, data, franchiseKit(data), last.id)).state;
    expect(openWeek(closed)).toBe(2);
    const order = [winner, loser].filter((t) => t !== USER).sort((a, b) => (a === loser ? -1 : b === loser ? 1 : 0));
    expect(closed.moves).toEqual(order.map((teamId, i) => ({ season: 0, week: 2, teamId, playerId: best[i], kind: "sign" })));
    expect(roster(closed, USER)).toHaveLength(SIZE - 1);
    for (const t of order) expect(at(closed, t, "K")).toHaveLength(1);
    // With nobody to do anything for, a close adds no key.
    expect(must(simGame(withResults(on, 0, week1.length - 1), data, franchiseKit(data), last.id)).state).not.toHaveProperty("moves");
  });
});

describe("M6 A: uneven trades", () => {
  it("needsCuts: too few, too many and any at all when none are due; a cut must be his and not in the offer", () => {
    const give = roster(on, USER).slice(0, 1);
    const get = roster(on, "T06").slice(0, 2);
    const others = roster(on, USER).slice(1, 3);
    const answer = (o: Partial<TradeOffer>) => evaluateTrade(on, data, { partner: "T06", give, get, ...o }).answer;
    expect(answer({})).toEqual({ code: "needsCuts", count: 1, named: 0 });
    expect(answer({ cuts: others })).toEqual({ code: "needsCuts", count: 1, named: 2 });
    expect(answer({ get: get.slice(0, 1), cuts: others.slice(0, 1) })).toEqual({ code: "needsCuts", count: 0, named: 1 });
    expect(answer({ cuts: give })).toEqual({ code: "notYourPlayer", playerId: give[0], teamId: USER });
    expect(answer({ cuts: get.slice(0, 1) })).toEqual({ code: "notYourPlayer", playerId: get[0], teamId: USER });
    expect(answer({ get: roster(on, "T06").slice(0, 4) })).toMatchObject({ code: "badOffer", reason: "tooManyPlayers" });
  });

  it.each([[1, 2], [1, 3], [2, 1], [3, 1], [1, 1]])("%i for %i: applied with its moves, legal, and the values add up", (g, n) => {
    const offer = accepted(on, g, n);
    const preview = evaluateTrade(on, data, offer);
    const done = proposeTrade(on, data, offer);
    expect(problems(done.state)).toEqual([]);
    expect(done.state.trades).toHaveLength(1);
    expect(done.moves).toEqual(preview.moves);
    expect(done.state.moves ?? []).toEqual(done.moves);
    expect(preview.after?.user).toEqual(must(teamSummary(done.state, data, USER)));
    expect(preview.after?.partner).toEqual(must(teamSummary(done.state, data, "T06")));
    const side = preview.values?.partner as NonNullable<typeof preview.values>["partner"];
    expect(side.gap).toBeGreaterThanOrEqual(data.tradeAi.requiredMargin);
    const sum = side.changes.reduce((s, c) => s + (c.after?.value ?? 0) - (c.before?.value ?? 0), 0) + (side.replacements ?? []).reduce((s, r) => s + r.value, 0);
    expect(sum).toBeCloseTo(side.gap, 5);
    if (n > g) expect(side.replacements).toHaveLength(n - g);
    else expect(side).not.toHaveProperty("replacements");
    for (const c of side.changes) expect(index.has(c.playerId)).toBe(true);
    expect(JSON.stringify([preview, done])).not.toContain('"~');
    expect(must(load(done.state)).state).toEqual(done.state);
  });

  it("an extra body who is the partner's next cut adds nothing (A7)", () => {
    const one = { partner: "T06", give: at(on, USER, "WR").slice(0, 1), get: at(on, "T06", "WR").slice(-1) };
    const byValue = roster(on, USER).map(rated).filter((p) => p.position === "LB").sort((a, b) => a.overall - b.overall);
    const body = byValue[0] as RatedPlayer;
    // Made worse than anyone the partner has, so he is the next cut.
    const worst = { ...on, players: on.players.map((p) => (p.id === body.id ? { ...p, ratings: Object.fromEntries(Object.keys(p.ratings).map((k) => [k, 1])) as typeof p.ratings, skills: Object.fromEntries(Object.keys(p.skills).map((k) => [k, 1])) } : p)) };
    const alone = evaluateTrade(worst, data, one);
    const both = evaluateTrade(worst, data, { ...one, give: [...one.give, body.id] });
    expect(both.answer).toEqual(alone.answer);
    expect(both.values?.partner).toEqual(alone.values?.partner);
    expect(both.moves).toEqual([{ season: 0, week: 1, teamId: "T06", playerId: body.id, kind: "cut" }]);
  });

  it("the partner's answer doesn't depend on who is free (R1), but he must be able to sign a kicker", () => {
    const offer = accepted(on, 1, 2);
    const poorest = { ...on, players: on.players.filter((p) => roster(on, "T00").includes(p.id) || Object.values(on.rosters).some((r) => r.includes(p.id)) || p.position === "RB") };
    const a = evaluateTrade(on, data, offer);
    const b = evaluateTrade(poorest, data, offer);
    expect(b.answer).toEqual(a.answer);
    expect(b.values).toEqual(a.values);

    const kicker = at(on, "T06", "K");
    const take = { partner: "T06", give: at(on, USER, "WR").slice(0, 1), get: kicker };
    const asked = evaluateTrade(on, data, take);
    expect(asked.answer.code).not.toBe("invalidRoster");
    expect(asked.values?.partner.replacements?.[0]).toMatchObject({ position: "K", overall: data.office.replacement.K });
    const noKickers = { ...on, players: on.players.filter((p) => p.position !== "K" || Object.values(on.rosters).some((r) => r.includes(p.id))) };
    expect(evaluateTrade(noKickers, data, take).answer).toMatchObject({ code: "invalidRoster", teamId: "T06", position: "K", count: 0 });
  });
});

describe("M6 A: saves", { timeout: 60_000 }, () => {
  /** A season start with moves of every kind. */
  const busy = (each: (s: FranchiseState) => FranchiseState): FranchiseState => {
    let s = each(on);
    s = each(move(s, { sign: free(s, "K")[0] as string, cut: at(s, USER, "K")[0] as string }));
    s = each(proposeTrade(s, data, accepted(s, 1, 2)).state);
    s = each(proposeTrade(s, data, accepted(s, 2, 1, "T09")).state);
    s = each(move(s, { sign: free(s, "WR").find((id) => !freeAgents(s, data).find((p) => p.id === id)?.cutThisSeason) as string, cut: null }));
    return s;
  };
  const whole = busy((s) => s);

  it("saved and loaded at every step gives the state an unbroken run gives (R3)", () => {
    expect(whole.trades).toHaveLength(2);
    expect(problems(whole)).toEqual([]);
    expect(busy((s) => must(load(s)).state)).toEqual(whole);
  });

  it("a roster the draft, trades and moves don't explain is badSave (R2)", () => {
    const bad = (s: FranchiseState): void => expect(load(s)).toMatchObject({ ok: false, error: { code: "badSave" } });
    const moves = whole.moves ?? [];
    for (let i = 0; i < moves.length; i++) bad({ ...whole, moves: moves.filter((_, j) => j !== i) });
    const [a, b] = [roster(whole, "T01"), roster(whole, "T02")];
    bad({ ...whole, rosters: { ...whole.rosters, T01: a.slice(1), T02: [...b, a[0] as string] } });
    bad({ ...whole, rosters: { ...whole.rosters, T02: [...b, a[0] as string] } });
    const first = moves[0] as (typeof moves)[number];
    for (const edit of [{ teamId: "T99" }, { playerId: "nobody" }, { season: 1 }]) bad({ ...whole, moves: [{ ...first, ...edit }, ...moves.slice(1)] });
    // The order of the log doesn't matter.
    expect(load({ ...whole, moves: [...moves].reverse() }).ok).toBe(true);
  });

  it("an AI team off the roster size refuses under the build that wrote it and warns under another", () => {
    const id = roster(on, "T05").find((x) => rated(x).position === "OL") as string;
    const numbers = { ...on.numbers };
    Reflect.deleteProperty(numbers, id);
    const short: FranchiseState = { ...on, numbers, rosters: { ...on.rosters, T05: roster(on, "T05").filter((x) => x !== id) }, moves: [{ season: 0, week: 1, teamId: "T05", playerId: id, kind: "cut" }], lastBuild: BUILD };
    expect(load(short)).toMatchObject({ ok: false, error: { code: "badSave" } });
    expect(must(load(short, { ...BUILD, codeHash: "x" })).warnings.map((w) => w.check)).toEqual(["rosterSize"]);
    expect(stampBuild(whole, data, BUILD).lastBuild).toEqual(BUILD);
  });
});

describe("M6 A: random moves and offers", { timeout: 60_000 }, () => {
  it("1,500 of them never leave an illegal roster, and a refusal changes nothing (A3, A6, R4)", () => {
    const rng = Rng.fromSeed(61);
    const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rng.nextFloat() * xs.length)] as T;
    const some = (xs: readonly string[], n: number): string[] => [...new Set(Array.from({ length: n }, () => pick(xs)))];
    let s = on;
    let trades = 0;
    let uneven = 0;
    let moves = 0;
    for (let i = 0; i < 1500; i++) {
      const mine = roster(s, USER);
      let next: FranchiseState;
      if (i % 3 === 0) {
        next = makeMove(s, data, { sign: rng.nextFloat() < 0.8 ? pick(free(s)) : null, cut: rng.nextFloat() < 0.8 ? pick(mine) : null }).state;
        if (next !== s) moves++;
      } else {
        const partner = pick(s.teams.filter((t) => t.id !== USER)).id;
        // Half the offers are generous (his better half for their worse half), so enough are accepted.
        const generous = rng.nextFloat() < 0.5;
        const half = (ids: readonly string[], better: boolean): string[] => [...ids].sort((x, y) => (better ? 1 : -1) * (rated(y).overall - rated(x).overall)).slice(0, Math.ceil(ids.length / 2));
        const theirs = roster(s, partner);
        const give = some(generous ? half(mine, true) : mine, 1 + Math.floor(rng.nextFloat() * 3));
        const get = some(generous ? half(theirs, false) : theirs, 1 + Math.floor(rng.nextFloat() * 3));
        const over = Math.max(0, mine.length - give.length + get.length - SIZE);
        const cuts = some(mine.filter((id) => !give.includes(id)), over);
        const before = s;
        const r = proposeTrade(s, data, { partner, give, get, cuts });
        next = r.state;
        if (r.answer.code === "accepted") {
          trades++;
          if (give.length !== get.length) uneven++;
          if (!("gap" in r.answer)) throw new Error("the answer has no numbers with opinions off");
          expect(r.answer.valueAfter).toBeGreaterThan(r.answer.valueBefore);
          expect(next.trades).toHaveLength(before.trades.length + 1);
        } else expect(next).toBe(before);
      }
      if (next !== s) expect(problems(next)).toEqual([]);
      s = next;
    }
    expect(moves).toBeGreaterThan(50);
    expect(trades).toBeGreaterThan(20);
    expect(uneven).toBeGreaterThan(5);
    expect(load(s).ok).toBe(true);
  });
});
