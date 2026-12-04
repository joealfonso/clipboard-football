// M4 milestone G (docs/specs/m4-franchise-core.md, Trades): the engineer's run checks. The
// test-writer's spec tests (G1 to G8) are separate.

import { describe, expect, it } from "vitest";
import { legalNumbers } from "../../src/franchise/numbers";
import { evaluateTrade, playerIndex, proposeTrade, simGame, simTo, simWeek, teamSummary, tradeWindow } from "../../src/franchise/index";
import type { FranchiseState, TradeOffer } from "../../../shared/src/franchise";
import { franchiseKit } from "../../src/franchise/kit";
import { tradeAiSchema } from "../../../shared/src/franchise-schema";
import { allAiDraft, franchiseFiles, loadFranchiseData, must } from "./support";

const data = loadFranchiseData();
const kit = franchiseKit(data);
const drafted = allAiDraft(data, 3);
const user = drafted.settings.userTeam;

function firstAccepted(state: FranchiseState, partner: string): TradeOffer {
  for (const a of state.rosters[user] ?? []) {
    for (const b of state.rosters[partner] ?? []) {
      const offer = { partner, give: [a], get: [b] };
      if (evaluateTrade(state, data, offer).answer.code === "accepted") return offer;
    }
  }
  throw new Error("no accepted offer");
}

describe("G: trades (engineer's checks)", { timeout: 120_000 }, () => {
  it("trade-ai.json parses; a concave curve and a deadline past the season fail", () => {
    const file = franchiseFiles().tradeAi as Record<string, unknown>;
    expect(tradeAiSchema.safeParse(file).success).toBe(true);
    expect(tradeAiSchema.safeParse({ ...file, valueCurve: [[0, 0], [50, 40], [99, 50]] }).success).toBe(false);
    expect(tradeAiSchema.safeParse({ ...file, extra: 1 }).success).toBe(false);
  });

  it("the window follows the stored results", () => {
    expect(tradeWindow({ ...drafted, phase: "draft" }, data)).toMatchObject({ code: "windowClosed", reason: "draft" });
    expect(tradeWindow(drafted, data)).toBeNull();
    const week1 = drafted.season.schedule.filter((g) => g.week === 1);
    const one = must(simGame(drafted, data, kit, (week1[0] as { id: string }).id)).state;
    expect(tradeWindow(one, data)).toMatchObject({ code: "windowClosed", reason: "weekInProgress" });
    const all = must(simWeek(one, data, kit, { includeUser: true })).state;
    expect(tradeWindow(all, data)).toBeNull();
    expect(tradeWindow({ ...all, userGameInProgress: { gameId: "g", log: [], build: { dataHash: "d", franchiseDataHash: "f", codeHash: "c" } } }, data)).toEqual({ code: "gameInProgress", gameId: "g" });
  });

  it("deadline day, then closed for good at the first week 10 final", () => {
    const s9 = must(simTo(drafted, data, kit, 10)).state;
    expect(tradeWindow(s9, data)).toBeNull();
    const offer = firstAccepted(s9, "T06");
    const preview = evaluateTrade(s9, data, offer);
    const before = JSON.stringify(s9);
    const done = proposeTrade(s9, data, offer);
    expect(JSON.stringify(s9)).toBe(before);
    expect(done.answer).toEqual(preview.answer);
    expect(done.trade).toMatchObject({ week: 10, partner: "T06", give: offer.give, get: offer.get });
    expect(preview.after?.user).toEqual(must(teamSummary(done.state, data, user)));
    expect(preview.after?.partner).toEqual(must(teamSummary(done.state, data, "T06")));
    expect(done.state.season.results).toBe(s9.season.results);
    expect(proposeTrade(done.state, data, { partner: "T06", give: offer.get, get: offer.give }).answer.code).toBe("valueTooLow");
    const index = playerIndex(done.state.players);
    for (const team of [user, "T06"]) {
      const ids = done.state.rosters[team] ?? [];
      expect(ids).toHaveLength(data.roster.rosterSize);
      const worn = ids.map((id) => done.state.numbers[id] as number);
      expect(new Set(worn).size).toBe(ids.length);
      for (const id of ids) expect(legalNumbers(data.game.engine.rules, index.get(id)?.position ?? "QB")).toContain(done.state.numbers[id]);
    }
    const week10 = s9.season.schedule.filter((g) => g.week === 10);
    const late = must(simGame(done.state, data, kit, (week10[0] as { id: string }).id)).state;
    expect(tradeWindow(late, data)).toMatchObject({ code: "windowClosed", reason: "deadlinePassed" });
    expect(proposeTrade(late, data, offer).state).toBe(late);
  });

  it("malformed offers get badOffer or notYourPlayer and no values", () => {
    const mine = drafted.rosters[user] ?? [];
    const theirs = drafted.rosters["T06"] ?? [];
    const answer = (o: TradeOffer) => evaluateTrade(drafted, data, o);
    expect(answer({ partner: "T06", give: mine.slice(0, 2), get: theirs.slice(0, 1) }).answer).toMatchObject({ code: "badOffer", reason: "unequalCounts" });
    expect(answer({ partner: "T06", give: mine.slice(0, 4), get: theirs.slice(0, 4) }).answer).toMatchObject({ code: "badOffer", reason: "tooManyPlayers" });
    expect(answer({ partner: user, give: mine.slice(0, 1), get: mine.slice(1, 2) }).answer).toMatchObject({ code: "badOffer", reason: "ownTeam" });
    const stranger = answer({ partner: "T06", give: theirs.slice(0, 1), get: theirs.slice(1, 2) });
    expect(stranger.answer).toMatchObject({ code: "notYourPlayer", playerId: theirs[0], teamId: user });
    expect(stranger.values).toBeNull();
  });
});
