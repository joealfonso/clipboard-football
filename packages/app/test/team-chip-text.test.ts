// text.teamChip (DESIGN.md Report text): the Last play card's lines in pieces. Each player and
// nickname reference the text builder inserted carries its team; the words, joined, are the
// existing string byte for byte, so the game log and the live region read the same sentence.

import { beforeAll, describe, expect, it } from "vitest";
import type { GameEvent, PlayEvent, Team } from "../src/engine/types";
import { eventLine, eventLineRefs, penaltyText, penaltyTextRefs, plainText, playerRef, playResultRefs, playResultText, playText, playTextRefs, requestEventLine, requestEventLineRefs, resultHead, resultHeadRefs, textSegs, type RefText, type TextCtx, type TextSeg } from "../src/ui/text";
import { matchupInk, slotOf } from "../src/ui/tokens";
import { appHarness, appLabels, FakeEl, installFakeDom } from "./fake-dom";
import { ALL_FIXTURES, COMPLETE, FUMBLE_LOST, HOLDING_ON_RUN, INTERCEPTION, RUN, fixturePlayers, snap } from "./fixtures";
import { ctxOf, simGames } from "./sim-games";

/** Fixture ids are "H-..." for home and "A-..." for away; one extra player has no team. */
function players(): Map<string, { name: string; number: number; team?: Team }> {
  const m = new Map<string, { name: string; number: number; team?: Team }>();
  for (const [id, p] of fixturePlayers()) m.set(id, { ...p, team: id.startsWith("H-") ? "home" : "away" });
  return m;
}

const ctx: TextCtx = {
  human: "home",
  teams: { home: { name: "Riverbend Pilots", nickname: "Pilots" }, away: { name: "Harborview Lanterns", nickname: "Lanterns" } },
  players: players(),
  labels: { offensiveHolding: "holding", defensiveHolding: "defensive holding", falseStart: "a false start" },
  regulationPeriods: 4,
  endZoneYards: 10,
};

const ref = (id: string): string => playerRef(id, ctx) ?? "";
const chips = (t: RefText): TextSeg[] => textSegs(t).filter((s) => s.team !== undefined);
const joined = (t: RefText): string =>
  textSegs(t)
    .map((s) => s.text)
    .join("");

describe("text.teamChip: the joined pieces are the existing string, byte for byte", () => {
  it("on every fixture, through every builder the card uses", () => {
    for (const ev of Object.values(ALL_FIXTURES)) {
      expect(joined(playResultRefs(ev, ctx))).toBe(playResultText(ev, ctx));
      expect(plainText(playResultRefs(ev, ctx))).toBe(playResultText(ev, ctx));
      expect(joined(resultHeadRefs(ev, ctx))).toBe(resultHead(ev, ctx));
      expect(joined(playTextRefs(ev, ctx))).toBe(playText(ev, ctx));
      expect(joined(penaltyTextRefs(ev, ctx))).toBe(penaltyText(ev, ctx));
    }
  });

  it("a plain string is one plain piece; no mark survives in any piece", () => {
    expect(textSegs("Two-minute warning.")).toEqual([{ text: "Two-minute warning." }]);
    expect(textSegs("")).toEqual([]);
    for (const ev of Object.values(ALL_FIXTURES)) for (const s of textSegs(playResultRefs(ev, ctx))) expect(s.text).not.toMatch(/[-]/);
  });
});

describe("text.teamChip: a player reference carries the team of the pool he is in", () => {
  it("passer and receiver take the offense's team, the tackler the defense's", () => {
    expect(chips(playResultRefs(COMPLETE, ctx))).toEqual([
      { text: ref("H-QB1"), team: "home" },
      { text: ref("H-WR2"), team: "home" },
      { text: ref("A-CB2"), team: "away" },
    ]);
  });

  it("the interceptor is the defense's, the tackler on the return the offense's", () => {
    expect(chips(playResultRefs(INTERCEPTION, ctx))).toEqual([
      { text: ref("H-QB1"), team: "home" },
      { text: ref("A-S1"), team: "away" },
      { text: ref("H-WR3"), team: "home" },
    ]);
  });

  it("a lost fumble: the forcer and the recoverer are the defense's, and the parentheses stay outside the nickname chip", () => {
    const t = playResultRefs(FUMBLE_LOST, ctx);
    expect(chips(t)).toEqual([
      { text: ref("H-RB1"), team: "home" },
      { text: ref("A-LB2"), team: "away" },
      { text: ref("A-CB1"), team: "away" },
      { text: "Lanterns", team: "away" },
    ]);
    const segs = textSegs(t);
    const i = segs.findIndex((s) => s.text === "Lanterns");
    expect(segs[i - 1]?.text.endsWith(" (")).toBe(true);
    expect(segs[i + 1]?.text.startsWith(")")).toBe(true);
  });

  it("an offensive fouler takes the offense's chip and its nickname in parentheses", () => {
    const flag = chips(penaltyTextRefs(HOLDING_ON_RUN, ctx));
    expect(flag).toEqual([
      { text: ref("H-OL4"), team: "home" },
      { text: "Pilots", team: "home" },
    ]);
  });

  it("a penalty on a defender takes the defense's chip, not the team with the ball", () => {
    const ev: PlayEvent = { ...RUN, play: { ...RUN.play, fouls: [{ penalty: "defensiveHolding", by: "defense" }], detail: { ...RUN.play.detail, participants: { ballCarrier: "H-RB1", tackler: "A-LB1", foulers: ["A-CB3"] } } }, penalty: { kind: "accept", foul: 0 } };
    const t = playResultRefs(ev, ctx);
    expect(joined(t)).toBe(playResultText(ev, ctx));
    expect(playResultText(ev, ctx)).toContain(`defensive holding on ${ref("A-CB3")} (Lanterns), accepted.`);
    expect(chips(penaltyTextRefs(ev, ctx))).toEqual([
      { text: ref("A-CB3"), team: "away" },
      { text: "Lanterns", team: "away" },
    ]);
  });

  it("a foul with no named fouler names the team: \"the\" outside the chip", () => {
    const ev: PlayEvent = { ...RUN, play: { ...RUN.play, fouls: [{ penalty: "defensiveHolding", by: "defense" }] }, penalty: { kind: "accept", foul: 0 } };
    const segs = textSegs(penaltyTextRefs(ev, ctx));
    const i = segs.findIndex((s) => s.team === "away");
    expect(segs[i]).toEqual({ text: "Lanterns", team: "away" });
    expect(segs[i - 1]?.text.endsWith("on the ")).toBe(true);
    expect(segs[i + 1]?.text.startsWith(", accepted.")).toBe(true);
  });

  it("a player with no team is plain text; a player in no pool is left out, never guessed", () => {
    const noTeam: TextCtx = { ...ctx, players: new Map([...players()].map(([id, p]) => [id, id === "A-CB2" ? { name: p.name, number: p.number } : p])) };
    expect(chips(playResultRefs(COMPLETE, noTeam)).map((s) => s.text)).toEqual([ref("H-QB1"), ref("H-WR2")]);
    expect(joined(playResultRefs(COMPLETE, noTeam))).toContain(`, tackled by ${ref("A-CB2")}.`);
    const unknown: PlayEvent = { ...COMPLETE, play: { ...COMPLETE.play, detail: { ...COMPLETE.play.detail, participants: { passer: "H-QB1", receiver: "H-WR2", tackler: "Z-NOBODY" } } } };
    expect(chips(playResultRefs(unknown, ctx)).map((s) => s.text)).toEqual([ref("H-QB1"), ref("H-WR2")]);
  });
});

describe("text.teamChip: nickname references", () => {
  it('"Touchdown, Lanterns.": the comma and period stay outside', () => {
    const ev: PlayEvent = { ...INTERCEPTION, after: snap({ possession: "away", phase: "try", score: { home: 7, away: 9 } }) };
    const segs = textSegs(playResultRefs(ev, ctx));
    const i = segs.findIndex((s) => s.text === "Lanterns");
    expect(segs[i]?.team).toBe("away");
    expect(segs[i - 1]?.text.endsWith(" Touchdown, ")).toBe(true);
    expect(segs[i + 1]?.text).toBe(".");
  });

  it("timeout, toss and review event lines; \"You\" is never a reference", () => {
    const before = snap();
    const timeout = { t: "timeout", before, team: "away", side: "defense", left: 2 } as unknown as GameEvent;
    expect(textSegs(eventLineRefs(timeout, ctx) ?? "")).toEqual([{ text: "Timeout, " }, { text: "Lanterns", team: "away" }, { text: " (2 left)." }]);
    expect(textSegs(requestEventLineRefs({ t: "timeout", team: "home", left: 1 } as never, ctx))).toEqual([{ text: "Timeout, " }, { text: "Pilots", team: "home" }, { text: " (1 left)." }]);
    const toss = { t: "toss", before, period: 1, winner: "away", choice: "defer", receiver: "home" } as unknown as GameEvent;
    expect(textSegs(eventLineRefs(toss, ctx) ?? "")).toEqual([{ text: "Coin toss: the " }, { text: "Lanterns", team: "away" }, { text: " win and choose to defer. The " }, { text: "Pilots", team: "home" }, { text: " receive." }]);
    const theirs = { t: "review", before, kind: "challenge", by: "away", verdict: "stands", timeoutCharged: true } as unknown as GameEvent;
    expect(chips(eventLineRefs(theirs, ctx) ?? "")).toEqual([{ text: "Lanterns", team: "away" }]);
    const yours = { t: "review", before, kind: "challenge", by: "home", verdict: "reversed", timeoutCharged: false } as unknown as GameEvent;
    expect(chips(eventLineRefs(yours, ctx) ?? "")).toEqual([]);
    for (const e of [timeout, toss, theirs, yours]) expect(joined(eventLineRefs(e, ctx) ?? "")).toBe(eventLine(e, ctx));
    expect(joined(requestEventLineRefs({ t: "timeout", team: "home", left: 1 } as never, ctx))).toBe(requestEventLine({ t: "timeout", team: "home", left: 1 } as never, ctx));
  });
});

describe("text.teamChip over simulated games", () => {
  it("every chip is a player in that team's pool or that team's nickname, and the words never change", { timeout: 300_000 }, () => {
    const labels = appLabels();
    let checked = 0;
    for (const g of simGames(3)) {
      const c = ctxOf(g, labels);
      const refsOf = (team: Team): Set<string> => new Set([c.teams[team].nickname, ...g.matchup[team].pool.players.map((p) => playerRef(p.id, c) ?? "")]);
      const allowed = { home: refsOf("home"), away: refsOf("away") };
      for (const e of g.events) {
        const t = e.t === "play" ? playResultRefs(e, c) : eventLineRefs(e, c);
        if (t === null) continue;
        expect(joined(t)).toBe(e.t === "play" ? playResultText(e, c) : eventLine(e, c));
        for (const s of chips(t)) {
          expect(allowed[s.team as Team].has(s.text), `${s.text} (${s.team})`).toBe(true);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(300);
  });
});

describe("text.teamChip on the Last play card", () => {
  beforeAll(() => installFakeDom(1280, 720));

  it("each reference is a .team-chip in its slot's fill and outline color; the card's words are unchanged", { timeout: 300_000 }, () => {
    const g = simGames(1)[0];
    if (g === undefined) throw new Error("no game");
    const c = ctxOf(g, appLabels());
    const inks = matchupInk(slotOf(g.matchup.away), slotOf(g.matchup.home));
    const h = appHarness({ matchup: g.matchup, human: g.human });
    let seen = 0;
    for (const ev of g.plays.slice(0, 60)) {
      h.call("setPlayText", h.game, ev);
      const timeout = { t: "timeout", before: ev.before, team: "away", side: "defense", left: 2 } as unknown as GameEvent;
      h.game["eventLines"] = [eventLineRefs(timeout, c)];
      // C5 (FUN33): the full card with its chips lives in the sheets now.
      const card = h.call<FakeEl>("fullLastPlayCard", h.game);
      const [, result, , event] = card.elements;
      expect(result?.textContent).toBe(playResultText(ev, c));
      expect(event?.textContent).toBe(eventLine(timeout, c));
      const want = [...chips(playResultRefs(ev, c)), ...chips(eventLineRefs(timeout, c) ?? "")];
      const got = card.querySelectorAll(".team-chip");
      expect(got.map((e) => e.textContent)).toEqual(want.map((s) => s.text));
      got.forEach((el, i) => {
        const ink = inks[want[i]?.team as Team];
        expect(el.style["background"]).toBe(ink.fill);
        expect(el.style["color"]).toBe(ink.ring);
        expect(el.attrs.has("role") || el.attrs.has("aria-label") || el.attrs.has("tabindex")).toBe(false);
        seen++;
      });
      // C5 (FUN30): the calling screen's block (was the compact card's chipped first sentence) is the short result, no chip.
      const block = h.call<FakeEl>("lastPlayBlock", h.game);
      expect(block.querySelector(".result-short")?.textContent).toBe(h.call<string | null>("shortOf", h.game, ev));
      expect(block.querySelectorAll(".team-chip")).toEqual([]);
    }
    expect(seen).toBeGreaterThan(60);
  });
});
