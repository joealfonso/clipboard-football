// M6 B, trade answers that vary (docs/specs/m6b-trade-answers-build.md): the engineer's run checks.
// The test-writer's spec tests are separate; B7 is scripts/franchise/office-bot.ts.

import { describe, expect, it } from "vitest";
import { POSITIONS } from "../../../shared/src/engine";
import type { Position } from "../../../shared/src/engine";
import type { CreateFranchiseOptions, FranchiseBuild, FranchiseData, FranchiseState, TeamId, TradeAnswer, TradeOffer, TradeReason } from "../../../shared/src/franchise";
import { parseFranchiseData, parseFranchiseSave } from "../../../shared/src/franchise-schema";
import { createFranchise, draftedBy, draftProfiles, evaluateTrade, fillLeague, fillRoster, freeMen, overalls, playerIndex, proposeTrade, replacementMen, restoreFranchise, rosterLimits, runDraft, sideValue, starterMeans } from "../../src/franchise/index";
import type { RatedPlayer } from "../../src/franchise/index";
import { isContender, opinion, seasonRecord, styleMultipliers, teamEye } from "../../src/franchise/opinion";
import type { Neutral } from "../../src/franchise/opinion";
import { OFFICE_STREAMS, STREAMS } from "../../src/franchise/streams";
import { Rng } from "../../src/rng";
import { withResults } from "./spec-trades-support";
import { franchiseFiles, loadFranchiseData, must } from "./support";

const data = loadFranchiseData();
const limits = rosterLimits(data);
const USER = "T00";
const BUILD: FranchiseBuild = { dataHash: "d", franchiseDataHash: "f", codeHash: "c" };

function drafted(seed: number, office: CreateFranchiseOptions["office"]): FranchiseState {
  const made = must(createFranchise(data, { seed, userTeam: USER, ...(office === undefined ? {} : { office }) }));
  return must(runDraft({ ...made, draft: { ...made.draft, autoDraft: true } }, data)).state;
}

const on = drafted(3, { moves: true, opinions: true });
const late = withResults(on, 5);
const quiet = (s: FranchiseState): FranchiseState => ({ ...s, settings: { ...s.settings, office: { moves: true, opinions: false, money: false } } });
const index = playerIndex(on.players);
const ovr = overalls(on.players, data.overallWeights);
const rated = (id: string): RatedPlayer => ({ id, position: (index.get(id) as { position: Position }).position, overall: ovr.get(id) as number });
const men = replacementMen(on.players, data.office).men;
const teams = on.teams.map((t) => t.id).filter((t) => t !== USER);
const erring = teams.find((t) => (draftProfiles(data.draftAi, on.seed, 32)[on.teams.findIndex((x) => x.id === t)]?.errorSd ?? 0) > 6) as TeamId;

/** The partner's gap by its own eye, or with one factor out of it, from the public pieces. */
function redo(s: FranchiseState, o: TradeOffer, without: Neutral | null = null) {
  const eye = teamEye(s, data, o.partner, without);
  const before = (s.rosters[o.partner] ?? []).map(rated);
  const gets = [...before.filter((p) => !o.get.includes(p.id)), ...[...o.give].sort().map(rated)];
  const after = fillRoster(gets, before.length, men, limits, data.tradeAi, eye).roster;
  return { gap: sideValue(o.partner, before, after, limits, data.tradeAi, null, eye).gap, after, eye };
}

/** Seeded offers of 1 or 2 a side, every other one close in value. */
function offers(s: FranchiseState, n: number, seed: number): TradeOffer[] {
  const rng = Rng.fromSeed(seed);
  const one = <T>(xs: readonly T[]): T => xs[Math.floor(rng.nextFloat() * xs.length)] as T;
  const out: TradeOffer[] = [];
  while (out.length < n) {
    const partner = one(teams);
    const theirs = s.rosters[partner] ?? [];
    const give = [...new Set([one(s.rosters[USER] ?? []), one(s.rosters[USER] ?? [])])].slice(0, 1 + Math.floor(rng.nextFloat() * 2));
    const first = rated(give[0] as string);
    const near = theirs.filter((id) => rated(id).position === first.position && Math.abs(rated(id).overall - first.overall) <= 6);
    const get = out.length % 2 === 0 && near.length > 0 ? [one(near)] : [...new Set(give.map(() => one(theirs)))];
    if (get.length <= give.length) out.push({ partner, give, get });
  }
  return out;
}

const played = (o: TradeOffer): Set<Position> => new Set([...o.give, ...o.get].map((id) => rated(id).position));
const asked = (s: FranchiseState, o: TradeOffer): TradeAnswer => proposeTrade(s, data, o).answer;
const isLegal = (a: TradeAnswer): boolean => ["accepted", "refused", "createsNeed"].includes(a.code);

const neutralOf = (r: TradeReason): Neutral | null => (r.code === "opinionGive" || r.code === "opinionGet" ? { playerId: r.playerId } : r.code === "style" ? { position: r.position } : r.code === "contender" ? "contender" : null);

describe("M6 B: the switch, the data and the save", () => {
  it("needs roster moves, in a new franchise and in a save", () => {
    expect(createFranchise(data, { seed: 1, userTeam: USER, office: { opinions: true } })).toEqual({ ok: false, error: { code: "badOffice", reason: "opinionsNeedMoves" } });
    const load = (s: FranchiseState) => {
      const parsed = parseFranchiseSave(JSON.parse(JSON.stringify(s)));
      if (!parsed.ok) throw new Error(parsed.message);
      return restoreFranchise(parsed.state, data, BUILD);
    };
    expect(load(on)).toMatchObject({ ok: true, value: { state: on } });
    expect(load({ ...on, settings: { ...on.settings, office: { moves: false, opinions: true, money: false } } })).toMatchObject({ ok: false, error: { code: "badSave" } });
  });

  it("office.json has every draft style and no other", () => {
    const files = franchiseFiles();
    const office = files.office as { styles: Record<string, unknown> };
    const { sharp, ...rest } = office.styles;
    expect(sharp).toBeDefined();
    expect(() => parseFranchiseData({ ...files, office: { ...office, styles: rest } }, data.game)).toThrow(/lacks sharp/);
    expect(() => parseFranchiseData({ ...files, office: { ...office, styles: { ...office.styles, odd: {} } } }, data.game)).toThrow(/has odd/);
    expect(OFFICE_STREAMS.opinion).toBe(17);
    expect(Object.values(STREAMS)).not.toContain(17);
  });
});

describe("M6 B: a team's opinion", () => {
  it("is fixed for a season: no week, trade or save moves it; a new season draws again; teams differ", () => {
    const p = rated((on.rosters[USER] ?? [])[0] as string);
    const read = opinion(on, data, erring, p);
    expect(read).not.toBe(p.overall);
    expect(opinion(late, data, erring, p)).toBe(read);
    expect(opinion(JSON.parse(JSON.stringify({ ...on, trades: [{}] })) as FranchiseState, data, erring, p)).toBe(read);
    expect(opinion({ ...on, season: { ...on.season, index: 1 } }, data, erring, p)).not.toBe(read);
    expect(new Set(teams.map((t) => opinion(on, data, t, p))).size).toBeGreaterThan(25);
  });

  it("stays within 0 to 99, scales with errorScale, coachLevel and scoutQuality, and is the overall at 0", () => {
    const set = (o: Partial<FranchiseData["office"]["opinion"]>): FranchiseData => ({ ...data, office: { ...data.office, opinion: { ...data.office.opinion, ...o } } });
    const p = { id: (on.rosters[USER] ?? [])[0] as string, overall: 50 };
    const wild = on.players.slice(0, 300).map((x) => opinion(on, set({ errorScale: 50 }), erring, { id: x.id, overall: 50 }));
    expect(Math.min(...wild)).toBe(0);
    expect(Math.max(...wild)).toBe(99);
    const by = (o: Partial<FranchiseData["office"]["opinion"]>): number => opinion(on, set(o), erring, p) - 50;
    const base = by({});
    expect(by({ coachLevel: 2 })).toBeCloseTo(2 * base, 9);
    expect(by({ scoutQuality: 0.5 })).toBeCloseTo(base / 2, 9);
    expect(by({ errorScale: 0 })).toBe(0);
  });

  it("O4: the same starter is worth more to a contender; a replacement man is read as he is", () => {
    const team = teams.find((t) => isContender(late, data, t)) as TeamId;
    const lost: FranchiseState = { ...late, season: { ...late.season, results: late.season.results.map((r) => (r.home === team ? { ...r, score: { home: 0, away: 7 } } : r.away === team ? { ...r, score: { home: 7, away: 0 } } : r)) } };
    expect(isContender(lost, data, team)).toBe(false);
    expect(isContender(withResults(on, 3), data, team)).toBe(false);
    expect(seasonRecord(lost, team)).toMatchObject({ wins: 0, ties: 0, pct: 0 });
    const f = data.office.contender.starterFactor;
    expect(teamEye(late, data, team).factor("starter")).toBeCloseTo(f * teamEye(lost, data, team).factor("starter"), 12);
    expect(teamEye(late, data, team).factor("bench")).toBe(teamEye(lost, data, team).factor("bench"));
    const spare = men("K", new Set())[0] as RatedPlayer;
    const plain: FranchiseData = { ...data, office: { ...data.office, opinion: { ...data.office.opinion, errorScale: 0 } } };
    expect(teamEye(on, data, erring).base(spare)).toBe(teamEye(on, plain, erring).base(spare));
  });
});

describe("M6 B: answers", () => {
  const sample = [...offers(on, 350, 1).map((o) => [on, o] as const), ...offers(late, 350, 2).map((o) => [late, o] as const)];
  const answers = sample.map(([s, o]) => ({ s, o, a: asked(s, o) }));
  const legal = answers.filter((x) => isLegal(x.a));

  it("previews say notAsked and give no partner value; answers hold no number but the logged trade's (O1)", () => {
    for (const { s, o, a } of answers) {
      const p = evaluateTrade(s, data, o);
      expect(p.answer).toEqual(isLegal(a) ? { code: "notAsked" } : a);
      expect(p.values?.partner ?? null).toBeNull();
      if (a.code === "accepted") expect(a).toEqual({ code: "accepted" });
      if (a.code === "createsNeed") expect(Object.keys(a)).toEqual(["code", "teamId", "position"]);
      if (a.code === "refused") expect(JSON.stringify({ ...a.reason, playerId: "", wins: 0, losses: 0, ties: 0 })).not.toMatch(/[1-9]/);
      expect(JSON.stringify([p, a])).not.toMatch(/margin|valueBefore":\d+[^}]*"partner":\{/);
    }
  });

  it("B1, B2: asking again, after a round trip, gives the same answer", () => {
    const saved = JSON.parse(JSON.stringify(on)) as FranchiseState;
    for (const { s, o, a } of answers.filter((x) => x.s === on).slice(0, 80)) {
      expect(asked(s, o)).toEqual(a);
      expect(asked(saved, { ...o, give: [...o.give].reverse() })).toEqual(a);
    }
  });

  it("B4: an accepted trade raises the team's own value by the margin, a refusal for value doesn't, and a trade is logged at the public model's numbers", () => {
    let accepted = 0;
    for (const { s, o, a } of legal) {
      const { gap } = redo(s, o);
      if (a.code === "refused") expect(gap).toBeLessThan(data.tradeAi.requiredMargin);
      else expect(gap).toBeGreaterThanOrEqual(data.tradeAi.requiredMargin);
      if (a.code !== "accepted") continue;
      accepted++;
      const { trade, state } = proposeTrade(s, data, o);
      const side = evaluateTrade(quiet(s), data, o).values?.partner;
      expect(trade?.answer).toEqual({ code: "accepted", valueBefore: side?.valueBefore, valueAfter: side?.valueAfter, gap: side?.gap, margin: data.tradeAi.requiredMargin });
      expect(state.trades.at(-1)).toBe(trade);
    }
    expect(accepted).toBeGreaterThan(50);
  });

  it("O2, B6: the reason named is the factor whose removal helps the most, by reasonMin or more, and never a neutral one", () => {
    let named = 0;
    for (const { s, o, a } of legal) {
      if (a.code !== "refused") continue;
      const made = redo(s, o);
      const kept = new Set(made.after.map((p) => p.id));
      const helps = [
        ...[...o.give, ...o.get].map((playerId) => redo(s, o, { playerId }).gap - made.gap),
        ...POSITIONS.filter((p) => played(o).has(p)).map((position) => redo(s, o, { position }).gap - made.gap),
        redo(s, o, "contender").gap - made.gap,
        ...o.give.filter((id) => !kept.has(id)).map((id) => made.eye.base(rated(id)) * made.eye.factor("bench")),
      ];
      const most = Math.max(...helps);
      const r = a.reason;
      if (r.code === "value") {
        expect(most).toBeLessThan(data.office.reasonMin + 1e-5);
        continue;
      }
      named++;
      const neutral = neutralOf(r);
      const help = neutral !== null ? redo(s, o, neutral).gap - made.gap : made.eye.base(rated((r as { playerId: string }).playerId)) * made.eye.factor("bench");
      expect(help).toBeGreaterThanOrEqual(data.office.reasonMin - 1e-5);
      expect(help).toBeCloseTo(most, 5);
      if (r.code === "opinionGive" || r.code === "opinionGet") {
        const p = rated(r.playerId);
        expect((r.code === "opinionGive" ? o.give : o.get).includes(r.playerId)).toBe(true);
        expect(Math.sign(opinion(s, data, o.partner, p) - p.overall)).toBe(r.direction === "lower" ? -1 : 1);
      } else if (r.code === "style") {
        expect(played(o).has(r.position)).toBe(true);
        expect(Math.sign((styleMultipliers(s, data, o.partner)[r.position] ?? 1) - 1)).toBe(r.direction === "less" ? -1 : 1);
      } else if (r.code === "contender") {
        expect(isContender(s, data, o.partner)).toBe(true);
        expect(seasonRecord(s, o.partner)).toMatchObject({ wins: r.wins, losses: r.losses, ties: r.ties });
      } else expect(kept.has(r.playerId)).toBe(false);
    }
    expect(named).toBeGreaterThan(100);
  });

  it("O3: every reason comes up, and none is over 70% of refusals", () => {
    const count = new Map<string, number>();
    let refusals = 0;
    for (const a of [...answers.map((x) => x.a), ...offers(late, 1500, 9).map((o) => asked(late, o))]) {
      if (a.code !== "refused") continue;
      refusals++;
      count.set(a.reason.code, (count.get(a.reason.code) ?? 0) + 1);
    }
    expect([...count.keys()].sort()).toEqual(["contender", "noRosterSpot", "opinionGet", "opinionGive", "style", "value"]);
    expect(Math.max(...count.values()) / refusals).toBeLessThanOrEqual(0.7);
  });

  // Strict: only accepted or not counts, never the reason. Three leagues, every pair of the 31 AI
  // teams (465 each, whatever their styles), one seeded offer a pair. Close: legal, and the partner's
  // gap by the public model is within one required margin of the margin.
  it("B3: two teams with the same roster and the same draft reach a different outcome on at least 1 in 10 close offers", () => {
    const margin = data.tradeAi.requiredMargin;
    let differ = 0;
    let n = 0;
    for (const seed of [1, 2, 3]) {
      const s = drafted(seed, { moves: true, opinions: true });
      const rng = Rng.fromSeed(1000003 * seed);
      const some = (xs: readonly string[], k: number): string[] => {
        const out = new Set<string>();
        while (out.size < k) out.add(xs[Math.floor(rng.nextFloat() * xs.length)] as string);
        return [...out];
      };
      teams.forEach((p, i) => {
        for (const q of teams.slice(i + 1)) {
          const swap = (t: TeamId): TeamId => (t === p ? q : t === q ? p : t);
          const swapped: FranchiseState = { ...s, rosters: { ...s.rosters, [p]: s.rosters[q] ?? [], [q]: s.rosters[p] ?? [] }, draft: { ...s.draft, slots: s.draft.slots.map(swap) } };
          for (;;) {
            const gives = 1 + Math.floor(rng.nextFloat() * 2);
            const give = some(s.rosters[USER] ?? [], gives);
            const get = some(s.rosters[p] ?? [], 1 + Math.floor(rng.nextFloat() * gives));
            const open = evaluateTrade(quiet(s), data, { partner: p, give, get }).answer;
            if ((open.code !== "accepted" && open.code !== "valueTooLow") || !("gap" in open) || Math.abs(open.gap - margin) > margin) continue;
            n++;
            if ((asked(s, { partner: p, give, get }).code === "accepted") !== (asked(swapped, { partner: q, give, get }).code === "accepted")) differ++;
            break;
          }
        }
      });
    }
    expect(n).toBe(3 * 465);
    expect(differ / n).toBeGreaterThanOrEqual(0.1);
  }, 60_000);

  it("createsNeed goes by public overalls", () => {
    const found = offers(on, 2500, 4).find((o) => asked(on, o).code === "createsNeed") as TradeOffer;
    const a = asked(on, found) as Extract<TradeAnswer, { code: "createsNeed" }>;
    const base = starterMeans(draftedBy(on, found.partner).map(rated), limits)[a.position] as number;
    expect(base - (starterMeans(redo(on, found).after, limits)[a.position] as number)).toBeGreaterThan(data.tradeAi.need.maxStarterDrop);
  });
});

describe("M6 B: the fill rule goes by the team's own values", () => {
  it("in the partner's real roster after a trade, and when a week closes", () => {
    let differs = 0;
    for (const team of teams) {
      const free = freeMen(on, data, team)("WR", new Set()).slice(0, 2);
      const ids = [...(on.rosters[team] ?? []), ...free.map((p) => p.id)];
      const over = { ...on, rosters: { ...on.rosters, [team]: ids }, numbers: { ...on.numbers, [free[0]?.id as string]: 0, [free[1]?.id as string]: 0 } };
      const cuts = (s: FranchiseState): string[] => (fillLeague(s, data, 2).moves ?? []).map((m) => m.playerId);
      const want = fillRoster(ids.map(rated), 53, freeMen(over, data, team), limits, data.tradeAi, teamEye(over, data, team)).moves.map((m) => m.player.id);
      expect(cuts(over)).toEqual(want);
      if (JSON.stringify(cuts(quiet(over))) !== JSON.stringify(want)) differs++;
    }
    expect(differs).toBeGreaterThan(5);
    const two = offers(on, 200, 6).filter((o) => o.give.length === 2 && o.get.length === 1 && isLegal(asked(on, o)));
    for (const o of two.slice(0, 30)) {
      const cut = (evaluateTrade(on, data, o).moves ?? []).filter((m) => m.kind === "cut").map((m) => m.playerId);
      const kept = new Set(redo(on, o).after.map((p) => p.id));
      expect(cut).toHaveLength(1);
      expect(kept.has(cut[0] as string)).toBe(false);
    }
  });
});
