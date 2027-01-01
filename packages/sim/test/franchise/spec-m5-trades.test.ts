// Spec-derived tests for M5 milestone D, trade values (docs/specs/m5-rosters-systems.md, "D: trade
// values", criteria D1 to D4; D5 is a report). D1 and D2 are hand fixtures: every player 50 overall
// but the ones named. D4 compares with the M4 model rebuilt in spec-trades-support.ts.

import { beforeAll, describe, expect, it, vi } from "vitest";
import type { FranchiseData, FranchiseState, PlayerInjury, PoolPlayer, TeamId, TradeOffer, TradePlayerValue, TradePreview } from "../../../shared/src/franchise";
import { parseFranchiseSave } from "../../../shared/src/franchise-schema";
import { mostGames, needModel, proposeTrade, rosterLimits, rosterNeeds, setDepthOrder, simFranchiseWeek, sideValue, teamDepth } from "../../src/franchise";
import { evaluateTrade } from "./public-trade";
import { ALL_ON, best, draftedWith, injuryBundle, timesRates } from "./spec-m5-injuries-support";
import { specAiAnswer, specGap, specTeamValue, specTrade, specValid, randomOffer, withResults } from "./spec-trades-support";
import { deepFreeze, POSITIONS, prng, roundTrip, shippedData, specCurve, specOverall, value, withOveralls } from "./spec-support";
import type { Position } from "./spec-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const SEED = 7951;
const USER: TeamId = "T00";

type Switches = { depth: boolean; rotation: boolean; injuries: boolean };
const OFF: Switches = { depth: false, rotation: false, injuries: false };
const ROTATION: Switches = { depth: false, rotation: true, injuries: false };
const INJURIES: Switches = { depth: false, rotation: false, injuries: true };
const BOTH: Switches = { depth: true, rotation: true, injuries: true };

let data: FranchiseData;
/** Every switch on, week 1 open. */
let on: FranchiseState;

beforeAll(() => {
  data = injuryBundle();
  on = deepFreeze(draftedWith(data, SEED, ALL_ON, USER));
});

const switched = (s: FranchiseState, roster: Switches): FranchiseState => ({ ...s, settings: { ...s.settings, roster } });
const games = (s: FranchiseState, team: TeamId): number => s.season.schedule.filter((g) => g.home === team || g.away === team).length - s.season.results.filter((r) => r.home === team || r.away === team).length;

/** Injuries from now: stored against the team's last final game, so none of them is served yet. */
function hurt(s: FranchiseState, list: readonly (readonly [string, number])[]): FranchiseState {
  const injuries: PlayerInjury[] = list.map(([playerId, gamesOut]) => {
    const team = Object.keys(s.rosters).find((t) => s.rosters[t]?.includes(playerId)) as TeamId;
    const last = s.season.results.filter((r) => r.home === team || r.away === team).at(-1);
    if (last === undefined) throw new Error(`${team} has no final game`);
    return { playerId, gameId: last.gameId, week: last.week, gamesOut };
  });
  return { ...s, injuries };
}

/** Both sides' values for a player in an offer: the partner's own man is read before the trade, the user's after it. */
function inPartner(p: TradePreview, id: string): TradePlayerValue {
  const change = p.values?.partner.changes.find((c) => c.playerId === id);
  const v = change?.before ?? change?.after;
  if (v === undefined || v === null) throw new Error(`${id} is not in the partner's changes`);
  return v;
}

const allValues = (p: TradePreview): TradePlayerValue[] =>
  [p.values?.user, p.values?.partner].flatMap((s) => (s?.changes ?? []).flatMap((c) => [c.before, c.after].filter((x): x is TradePlayerValue => x !== null)));

/** Every number anywhere in a value is finite. */
function notFinite(x: unknown, path = "$"): string[] {
  if (typeof x === "number") return Number.isFinite(x) ? [] : [path];
  if (typeof x !== "object" || x === null) return [];
  return Object.entries(x).flatMap(([k, v]) => notFinite(v, `${path}.${k}`));
}

/** The shipped data with the trade deadline out of the way, so late weeks can be asked about. */
const noDeadline = (d: FranchiseData): FranchiseData => ({ ...d, tradeAi: { ...d.tradeAi, tradeDeadline: { ...d.tradeAi.tradeDeadline, afterWeek: 99 } } });

// ---------------------------------------------------------------- hand fixtures

/** A partner whose QB room has space for one more and whose line can lose a man. */
function partnerFor(s: FranchiseState): TeamId {
  const count = (t: TeamId, p: Position) => teamDepth(s, data, t)[p].order.length;
  const got = s.teams.find((t) => t.id !== USER && count(t.id, "QB") >= 2 && count(t.id, "QB") <= 3 && count(t.id, "OL") >= 7);
  if (got === undefined) throw new Error("no partner fits");
  return got.id;
}

/** Every player 50 overall but the ones given. */
const flat = (s: FranchiseState, set: ReadonlyMap<string, number>): FranchiseState => withOveralls(s, (p: PoolPlayer) => set.get(p.id) ?? 50);

/**
 * D1: the partner starts a 80 quarterback and six linemen at 60, with 55s behind them; you start a
 * 90 and hold a 67. You offer the 67 for one of the 60s.
 */
function d1(): { state: FranchiseState; offer: TradeOffer } {
  const partner = partnerFor(on);
  const order = (t: TeamId, p: Position) => [...teamDepth(on, data, t)[p].order];
  const [mine1, mine2] = order(USER, "QB") as [string, string];
  const theirQb = order(partner, "QB")[0] as string;
  const line = order(partner, "OL");
  const set = new Map<string, number>([[mine1, 90], [mine2, 67], [theirQb, 80], ...line.map((id, i) => [id, i < 6 ? 60 : 55] as const)]);
  return { state: flat(on, set), offer: { partner, give: [mine2], get: [line[0] as string] } };
}

describe("D1: an AI starting lineman (60) for your backup quarterback (67), who would sit", () => {
  it("is refused on value with rotation on, with and without injuries; M4's model took it", () => {
    const { state, offer } = d1();
    expect(specValid(state, data, offer)).toBe(true);
    // The fixture bites: the flat bench factor makes this a good trade for the AI.
    expect(specAiAnswer(state, data, offer).code).toBe("accepted");
    expect(evaluateTrade(switched(state, OFF), data, offer).answer.code).toBe("accepted");
    for (const roster of [ROTATION, { depth: false, rotation: true, injuries: true }, BOTH]) {
      const s = switched(state, roster);
      const preview = evaluateTrade(s, data, offer);
      expect(preview.answer.code, JSON.stringify(roster)).toBe("valueTooLow");
      expect((preview.answer as { gap: number }).gap).toBeLessThan(data.tradeAi.rotation.requiredMargin);
      const qb = preview.values?.partner.changes.find((c) => c.playerId === offer.give[0])?.after as TradePlayerValue;
      expect(qb.share as number).toBeLessThan(roster.injuries ? 0.25 : 1e-9);
      const before = JSON.stringify(s);
      const out = proposeTrade(s, data, offer);
      expect(out.trade).toBeNull();
      expect(out.state).toBe(s);
      expect(JSON.stringify(s)).toBe(before);
    }
  });
});

describe("D2: a man out for the season, offered for a healthy equal", () => {
  /** Week 1 final; at `position` your man `mine` and the partner's `theirs` are both `overall`. */
  function pair(position: Position, overall: number, mine: number, theirs: number) {
    const week2 = withResults(on, 1);
    const partner = partnerFor(on);
    const x = best(week2, data, USER, position).at(mine) as string;
    const y = best(week2, data, partner, position).at(theirs) as string;
    return { week2, partner, x, y };
  }

  it("is refused at every position, a starter or the last man, rotation on or off", () => {
    let checked = 0;
    for (const position of POSITIONS) {
      for (const [overall, at] of [[80, 0], [50, -1]] as const) {
        const { week2, partner, x, y } = pair(position, overall, at, at);
        const state = flat(week2, new Map([[x, overall], [y, overall]]));
        const offer = { partner, give: [x], get: [y] };
        if (!specValid(state, data, offer)) continue;
        for (const roster of [BOTH, INJURIES]) {
          for (const gamesOut of [mostGames(data), games(state, partner)]) {
            const s = hurt(switched(state, roster), [[x, gamesOut]]);
            const preview = evaluateTrade(s, data, offer);
            expect(preview.answer.code, `${position} ${overall}`).toBe("valueTooLow");
            const after = preview.values?.partner.changes.find((c) => c.playerId === x)?.after as TradePlayerValue;
            expect([after.available, after.value], `${position} ${overall}`).toEqual([0, 0]);
            if (overall === 80) expect((preview.answer as { gap: number }).gap).toBeLessThan(0);
            checked++;
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(60);
  });

  it("does not ride along on a good swap: two for two that is taken when he is fit is refused when he is out", () => {
    const week2 = withResults(on, 1);
    const partner = partnerFor(on);
    // An equal pair of receivers, and a lineman you hand them who is far better than the one back.
    const [x, y] = [best(week2, data, USER, "WR")[0] as string, best(week2, data, partner, "WR")[0] as string];
    const [z, w] = [best(week2, data, USER, "OL")[0] as string, best(week2, data, partner, "OL")[0] as string];
    const state = flat(week2, new Map([[x, 80], [y, 80], [z, 68], [w, 60], ...best(week2, data, partner, "OL").slice(1).map((id) => [id, 60] as const)]));
    const offer = { partner, give: [x, z], get: [y, w] };
    for (const roster of [BOTH, INJURIES]) {
      const s = switched(state, roster);
      expect(evaluateTrade(s, data, offer).answer.code).toBe("accepted");
      expect(evaluateTrade(hurt(s, [[x, mostGames(data)]]), data, offer).answer.code).toBe("valueTooLow");
    }
  });
});

// ---------------------------------------------------------------- a hurt man's value

describe("a hurt man's value", () => {
  const OUT = [0, 1, 4, 8, 12, 16] as const;

  function theirsAt(roster: Switches, position: Position, gamesOut: number): TradePlayerValue {
    const week2 = withResults(on, 1);
    const partner = partnerFor(on);
    const x = best(week2, data, USER, position)[0] as string;
    const y = best(week2, data, partner, position)[0] as string;
    const state = switched(flat(week2, new Map([[x, 75], [y, 80]])), roster);
    const s = gamesOut === 0 ? state : hurt(state, [[y, gamesOut]]);
    return inPartner(evaluateTrade(s, data, { partner, give: [x], get: [y] }), y);
  }

  it("falls with every game he is out and is 0 when out for the season, by the fraction of games left", () => {
    for (const position of ["QB", "WR", "OL", "DL", "S"] as const) {
      for (const roster of [BOTH, INJURIES]) {
        const n = games(withResults(on, 1), partnerFor(on));
        const values = OUT.filter((g) => g < n).map((g) => {
          const v = theirsAt(roster, position, g);
          expect(v.available, `${position} out ${g} of ${n}`).toBeCloseTo((n - g) / n, 12);
          expect(v.factor).toBeCloseTo((v.share as number) * (v.available as number), 12);
          expect(v.value).toBeCloseTo(v.base * v.factor, 12);
          return v.value;
        });
        for (let i = 1; i < values.length; i++) expect(values[i], `${position} ${JSON.stringify(roster)} step ${i}`).toBeLessThan(values[i - 1] as number);
        const gone = theirsAt(roster, position, mostGames(data));
        expect([gone.available, gone.value]).toEqual([0, 0]);
        // With rotation off the starter factor stays, so the fraction is the whole discount.
        if (roster === INJURIES) expect(values.at(-1)).toBeCloseTo(((values[0] as number) * (n - (OUT.filter((g) => g < n).at(-1) as number))) / n, 12);
      }
    }
  });

  it("the man behind him is worth more while he is out, and more the longer it is", () => {
    const week2 = withResults(on, 1);
    const partner = partnerFor(on);
    const n = games(week2, partner);
    for (const position of ["QB", "RB", "WR", "CB"] as const) {
      const [starter, ...rest] = best(week2, data, partner, position) as [string, ...string[]];
      // The first man behind the starters: the engine fields more than one at most positions.
      const depth = teamDepth(week2, data, partner)[position].order;
      const min = rosterLimits(data)[position].min;
      const backup = depth[min] ?? (rest[0] as string);
      const set = new Map(depth.map((id, i) => [id, 80 - 3 * i] as const));
      const mine = best(week2, data, USER, position).at(-1) as string;
      const state = flat(week2, new Map([...set, [mine, 50]]));
      const offer = { partner, give: [mine], get: [backup] };
      for (const roster of [BOTH, INJURIES]) {
        const read = (g: number) => inPartner(evaluateTrade(g === 0 ? switched(state, roster) : hurt(switched(state, roster), [[starter, g]]), data, offer), backup).value;
        const [none, some, most] = [read(0), read(4), read(mostGames(data))];
        expect(some, `${position} ${JSON.stringify(roster)}`).toBeGreaterThan(none);
        expect(most).toBeGreaterThan(some);
        // Rotation off: he is a starter in exactly the games the starter misses.
        if (roster === INJURIES) {
          const { starter: s, bench: b } = data.tradeAi.need;
          expect(some / most).toBeCloseTo((b + ((s - b) * 4) / n) / s, 12);
        }
      }
    }
  });

  it("counts his team's games, not weeks: a bye is not a game", () => {
    const state = flat(withResults(on, 1), new Map());
    let byesAhead = 0;
    let byesBehind = 0;
    for (let week = 1; week <= 17; week++) {
      const s = switched(flat(withResults(on, week), new Map()), BOTH);
      for (const t of state.teams.filter((_, i) => i % 5 === 1)) {
        if (t.id === USER) continue;
        const ahead = s.season.schedule.filter((g) => g.week > week && (g.home === t.id || g.away === t.id)).length;
        if (ahead < 18 - week) byesAhead++;
        else byesBehind++;
        const y = best(s, data, t.id, "WR")[0] as string;
        const x = best(s, data, USER, "WR")[0] as string;
        const out = Math.min(1, ahead - 1);
        const hurtState = out === 0 ? s : hurt(s, [[y, out]]);
        const v = inPartner(evaluateTrade(hurtState, noDeadline(data), { partner: t.id, give: [x], get: [y] }), y);
        expect(v.available, `${t.id} after week ${week}`).toBeCloseTo((ahead - out) / ahead, 12);
      }
    }
    expect(byesAhead).toBeGreaterThan(10);
    expect(byesBehind).toBeGreaterThan(10);
  });

  it("the last week and no games left give finite numbers", () => {
    const late = noDeadline(data);
    for (const week of [17, 18]) {
      const s = switched(flat(withResults(on, week), new Map()), BOTH);
      const partner = partnerFor(on);
      expect(games(s, partner)).toBe(week === 17 ? 1 : 0);
      for (const position of POSITIONS) {
        const x = best(s, data, USER, position)[0] as string;
        const y = best(s, data, partner, position)[0] as string;
        for (const state of [s, hurt(s, [[y, 1]]), hurt(s, [[y, mostGames(data)]])]) {
          const p = evaluateTrade(state, late, { partner, give: [x], get: [y] });
          expect(p.values).not.toBeNull();
          expect(notFinite(p)).toEqual([]);
          for (const v of allValues(p)) {
            expect(v.share as number).toBeGreaterThanOrEqual(0);
            expect(v.share as number).toBeLessThanOrEqual(1);
            expect(v.available as number).toBeGreaterThanOrEqual(0);
            expect(v.available as number).toBeLessThanOrEqual(1);
          }
        }
      }
      // The model itself, on rooms of every size up to the maximum, nobody to everybody out.
      for (const t of [partner, USER]) {
        const model = needModel(s, late, t);
        expect(model).not.toBeNull();
        if (model === null) continue;
        for (const position of POSITIONS) {
          for (let men = 0; men <= late.roster.positions[position].max; men++) {
            for (const out of [Array.from({ length: men }, () => 0), Array.from({ length: men }, () => 99), Array.from({ length: men }, (_, i) => i % 2)]) {
              expect(notFinite(model.at(position, out))).toEqual([]);
            }
          }
        }
        expect(notFinite([...rosterNeeds([], model)])).toEqual([]);
        expect(notFinite(sideValue(t, [], [], rosterLimits(late), late.tradeAi, model))).toEqual([]);
      }
    }
  });
});

// ---------------------------------------------------------------- what the answer carries

describe("the answer and the saved trade", () => {
  /** An accepted one-for-one with everything on. */
  function accepted(s: FranchiseState): { offer: TradeOffer; preview: TradePreview } {
    for (const t of s.teams) {
      if (t.id === USER) continue;
      for (const p of POSITIONS) {
        const offer = { partner: t.id, give: [best(s, data, USER, p)[0] as string], get: [best(s, data, t.id, p).at(-1) as string] };
        const preview = evaluateTrade(s, data, offer);
        if (preview.answer.code === "accepted") return { offer, preview };
      }
    }
    throw new Error("nothing accepted");
  }

  it("carries share and available on every value, and every man on the table is in the partner's changes", () => {
    const week2 = switched(withResults(on, 1), BOTH);
    const { offer, preview } = accepted(week2);
    const values = allValues(preview);
    expect(values.length).toBeGreaterThan(2);
    for (const v of values) {
      expect(typeof v.share).toBe("number");
      expect(typeof v.available).toBe("number");
      expect(v.factor).toBeCloseTo((v.share as number) * (v.available as number), 12);
      expect(v.value).toBeCloseTo(v.base * v.factor, 12);
      expect(v.base).toBeCloseTo(data.tradeAi.positionWeight[v.position] * specCurve(data.tradeAi.valueCurve, v.overall), 9);
    }
    const ids = preview.values?.partner.changes.map((c) => c.playerId) ?? [];
    for (const id of [...offer.give, ...offer.get]) expect(ids).toContain(id);
  });

  it("the margin is rotation.requiredMargin with rotation on and requiredMargin otherwise", () => {
    const marked: FranchiseData = { ...data, tradeAi: { ...data.tradeAi, requiredMargin: 2.25, rotation: { ...data.tradeAi.rotation, requiredMargin: 3.75 } } };
    const week2 = withResults(on, 1);
    const partner = partnerFor(on);
    const offer = { partner, give: [best(week2, data, USER, "WR").at(-1) as string], get: [best(week2, data, partner, "WR")[0] as string] };
    for (const [roster, margin] of [[OFF, 2.25], [INJURIES, 2.25], [ROTATION, 3.75], [BOTH, 3.75]] as const) {
      expect((evaluateTrade(switched(week2, roster), marked, offer).answer as { margin: number }).margin, JSON.stringify(roster)).toBe(margin);
    }
  });

  it("the saved trade is as before: the same fields, no share or available, and it loads", () => {
    const week2 = switched(withResults(on, 1), BOTH);
    const { offer, preview } = accepted(week2);
    const out = proposeTrade(week2, data, offer);
    expect(out.answer).toEqual(preview.answer);
    expect(Object.keys(out.trade ?? {}).sort()).toEqual(["answer", "get", "give", "partner", "seasonIndex", "week"]);
    expect(Object.keys(out.trade?.answer ?? {}).sort()).toEqual(["code", "gap", "margin", "valueAfter", "valueBefore"]);
    expect(JSON.stringify(out.state.trades)).not.toMatch(/"share"|"available"|"factor"/);
    expect(parseFranchiseSave(roundTrip(out.state)).ok).toBe(true);
  });

  it("the same input gives the same answer, whatever was asked before", () => {
    const week2 = switched(withResults(on, 1), BOTH);
    const s = hurt(week2, [[best(week2, data, USER, "QB")[0] as string, 3], [best(week2, data, "T01", "WR")[0] as string, 6]]);
    const rand = prng(11);
    const offers = Array.from({ length: 80 }, () => randomOffer(s, data, rand));
    const ask = (d: FranchiseData, state: FranchiseState, list: readonly TradeOffer[]) => list.map((o) => JSON.stringify(evaluateTrade(state, d, o)));
    const first = ask(data, s, offers);
    expect(ask(data, s, offers)).toEqual(first);
    // A fresh bundle, so nothing worked out for the first pass can be reused, asked backwards.
    expect(ask({ ...data }, roundTrip(s), [...offers].reverse()).reverse()).toEqual(first);
    const turned = offers.map((o) => ({ partner: o.partner, give: [...o.give].reverse(), get: [...o.get].reverse() }));
    expect(offers.map((o, i) => evaluateTrade(s, data, turned[i] ?? o).answer)).toEqual(offers.map((o) => evaluateTrade(s, data, o).answer));
  });
});

// ---------------------------------------------------------------- D3

describe("D3: no accepted offer lowers the AI's value", () => {
  it("1,000 random offers with everything on, hurt men included, accepted ones applied", () => {
    const loud = timesRates(data, 3);
    let state: FranchiseState = on;
    for (let week = 1; week <= 3; week++) state = value(simFranchiseWeek(state, loud, { includeUser: true })).state;
    expect((state.injuries ?? []).length).toBeGreaterThan(20);
    const hurtIds = new Set((state.injuries ?? []).map((i) => i.playerId));
    const rand = prng(7951);
    const problems: string[] = [];
    let accepted = 0;
    let withHurt = 0;
    let offers = 0;
    while (offers < 1000) {
      // Every other offer is one-for-one at a position, the kind most often taken.
      let offer = randomOffer(state, data, rand);
      if (offers % 2 === 1) offer = { partner: offer.partner, give: offer.give.slice(0, 1), get: offer.get.slice(0, 1) };
      offers++;
      const preview = evaluateTrade(state, data, offer);
      if (preview.answer.code !== "accepted") continue;
      const a = preview.answer;
      if (!("gap" in a)) throw new Error("the answer has no numbers with opinions off");
      const side = preview.values?.partner as NonNullable<TradePreview["values"]>["partner"];
      accepted++;
      if ([...offer.give, ...offer.get].some((id) => hurtIds.has(id))) withHurt++;
      if (!(a.gap >= data.tradeAi.rotation.requiredMargin && a.valueAfter > a.valueBefore)) problems.push(`${JSON.stringify(offer)}: gap ${a.gap}`);
      const moved = side.changes.reduce((sum, c) => sum + (c.after?.value ?? 0) - (c.before?.value ?? 0), 0);
      if (Math.abs(moved - a.gap) > 1e-4) problems.push(`${JSON.stringify(offer)}: changes sum to ${moved}, gap ${a.gap}`);
      state = proposeTrade(state, data, offer).state;
      // The value it was promised is what it now holds: handing the men back reads it in reverse.
      const back = evaluateTrade(state, data, { partner: offer.partner, give: offer.get, get: offer.give });
      const b = back.values?.partner;
      if (b === undefined || Math.abs(b.valueBefore - a.valueAfter) > 1e-6 || Math.abs(b.valueAfter - a.valueBefore) > 1e-6) problems.push(`${JSON.stringify(offer)}: after the trade it holds ${b?.valueBefore}, promised ${a.valueAfter}`);
      if (back.answer.code === "accepted") problems.push(`${JSON.stringify(offer)}: the reverse is taken too`);
    }
    expect(problems.slice(0, 5)).toEqual([]);
    // Only a guard that the checks above ran on something.
    expect(accepted).toBeGreaterThan(20);
    expect(withHurt).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- D4

describe("D4: with rotation and injuries off every answer is M4's", () => {
  it("600 offers against the M4 model rebuilt here; switches false, absent or depth alone, with or without the roster files", () => {
    const week2 = withResults(on, 1);
    const off = switched(week2, OFF);
    const absent: FranchiseState = { ...off, settings: Object.fromEntries(Object.entries(off.settings).filter(([k]) => k !== "roster")) as unknown as FranchiseState["settings"] };
    let depth = switched(week2, { depth: true, rotation: false, injuries: false });
    for (const p of POSITIONS) {
      const order = teamDepth(depth, data, USER)[p].order;
      if (order.length > 1) depth = value(setDepthOrder(depth, data, p, [...order].reverse()));
    }
    // A changed rotation margin must not reach a franchise without rotation.
    const odd: FranchiseData = { ...data, tradeAi: { ...data.tradeAi, rotation: { ...data.tradeAi.rotation, requiredMargin: 500 } } };
    const rand = prng(74);
    const seen = new Map<string, number>();
    for (let i = 0; i < 600; i++) {
      const offer = randomOffer(absent, data, rand);
      if (!specValid(absent, data, offer)) continue;
      const want = specAiAnswer(absent, data, offer);
      const got = evaluateTrade(absent, data, offer);
      expect(got.answer.code, JSON.stringify(offer)).toBe(want.code);
      seen.set(want.code, (seen.get(want.code) ?? 0) + 1);
      if (got.answer.code === "accepted" || got.answer.code === "valueTooLow") {
        const g = specGap(absent, data, offer);
        if (!("gap" in got.answer)) throw new Error("the answer has no numbers with opinions off");
        expect([got.answer.valueBefore, got.answer.valueAfter, got.answer.gap, got.answer.margin]).toEqual([g.before, g.after, g.gap, data.tradeAi.requiredMargin].map((x) => expect.closeTo(x, 9)));
      }
      const t = specTrade(absent, data, offer);
      expect(got.values?.user.valueBefore).toBeCloseTo(specTeamValue(t.userBefore, data), 9);
      expect(got.values?.user.valueAfter).toBeCloseTo(specTeamValue(t.userAfter, data), 9);
      for (const v of allValues(got)) {
        expect(v.factor).toBe(v.role === "starter" ? data.tradeAi.need.starter : data.tradeAi.need.bench);
        expect("share" in v || "available" in v).toBe(false);
        expect(v.overall).toBe(specOverall(absent.players.find((p) => p.id === v.playerId) as PoolPlayer, data.overallWeights));
      }
      expect(evaluateTrade(off, odd, offer)).toEqual(got);
      expect(evaluateTrade(absent, shippedData(), offer)).toEqual(got);
      const ordered = evaluateTrade(depth, data, offer);
      expect([ordered.answer, ordered.values]).toEqual([got.answer, got.values]);
    }
    expect(seen.get("accepted") ?? 0).toBeGreaterThan(10);
    expect(seen.get("valueTooLow") ?? 0).toBeGreaterThan(100);
  });
});
