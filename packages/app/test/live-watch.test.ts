// The live sim watch list (packages/app/dev/live-watch.ts): the 20 plays are the rule's own, inputs
// only, from in-sample seasons; the marks survive a reload and bad saved data; the copied text has
// every seed and mark. The whistle times are reported by watch-list.capture.ts, never gated here, so
// a re-tune of the sim doesn't break the list.

import { describe, expect, it } from "vitest";
import { changedText, isAnswered, mark, outcomeText, parseAnswers, parseAt, resultsText, situationText, splitAnswer, WATCH_LIST, whistleSeconds, type Answer, type PlayedReply, type WatchRequest } from "../dev/live-watch";
import { liveHost } from "./live-support";
import { watchSample } from "./watch-list.capture";

const replies = WATCH_LIST.map((r) => liveHost().handle(r));
const reply = (i: number): PlayedReply => {
  const r = replies[i];
  if (r?.ok !== true) throw new Error(`play ${i}: ${r?.message}`);
  return r;
};
const full = (i: number): Answer => mark(undefined, { length: "short", toldWhy: true, lookedWrong: false }, reply(i));

describe("the list", () => {
  it("is exactly what the sampling rule draws: 20 consecutive seeds, none swapped, inputs only", () => {
    expect(WATCH_LIST).toEqual(watchSample());
    expect(WATCH_LIST.map((r) => r.seed)).toEqual(Array.from({ length: 20 }, (_, k) => 6_000_000 + k));
    for (const r of WATCH_LIST) expect(Object.keys(r).sort()).toEqual(["distance", "down", "formation", "preset", "seed", "teams", "yardLine100"]);
  });

  it("every play runs, on its own two teams", () => {
    WATCH_LIST.forEach((r, i) => expect(reply(i).teamSeed).toBe(r.teams[0]));
    const { teams, ...pagePair } = WATCH_LIST[0] as WatchRequest;
    expect(teams).toHaveLength(2);
    const other = liveHost().handle(pagePair);
    expect(other.ok && other.record.players.map((p) => p.name)).not.toEqual(reply(0).record.players.map((p) => p.name));
  });

  it("names the side of the field", () => {
    const at = (yardLine100: number, distance = 10): string => situationText({ ...(WATCH_LIST[0] as WatchRequest), yardLine100, distance });
    expect(at(75)).toBe("1st & 10, own 25");
    expect(at(50)).toBe("1st & 10, midfield");
    expect(at(4)).toBe("1st & Goal, opponent 4");
  });
});

describe("the marks", () => {
  const was = { length: "short", toldWhy: true, lookedWrong: false, note: "Old note", saw: { yards: 99, seconds: 9 } } as const;

  it("come back from a reload as they were saved, earlier ones too", () => {
    const answers = { 6000003: { ...full(3), note: "The back stopped.", earlier: [was] } };
    expect(parseAnswers(JSON.stringify({ answers }))).toEqual(answers);
  });

  it("missing or malformed saved data starts fresh, and one bad field drops alone", () => {
    for (const t of [null, "", "{", "null", "[]", '{"answers":[]}', '{"answers":{"1":{"length":"short"}}}']) expect(parseAnswers(t), String(t)).toEqual({});
    expect(parseAnswers('{"answers":{"6000000":{"length":"huge","toldWhy":false,"saw":3,"earlier":[7,{"length":"long"}]}}}')).toEqual({ 6000000: { toldWhy: false, earlier: [{ length: "long" }] } });
    for (const t of [null, "", "x", "20", "-1", "1.5"]) expect(parseAt(t), String(t)).toBe(0);
    expect(parseAt("7")).toBe(7);
  });

  it("a play is answered once all three questions are, note or not", () => {
    expect(isAnswered({})).toBe(false);
    expect(isAnswered({ length: "right", toldWhy: false })).toBe(false);
    expect(isAnswered({ length: "right", toldWhy: false, lookedWrong: false })).toBe(true);
  });

  it.each([[{ note: "x" }], [{ length: "long" as const }]])("after a re-tune the first change, %o, starts a fresh answer and keeps the old one whole", (c) => {
    const next = mark(was, c, reply(0));
    expect(next).toEqual({ ...c, saw: { yards: reply(0).yards, seconds: whistleSeconds(reply(0)) }, earlier: [was] });
    // The next change is to the fresh answer, and a second re-tune keeps both.
    expect(mark(next, { toldWhy: false }, reply(0))).toEqual({ ...next, toldWhy: false });
    const { earlier: _e, ...fresh } = next;
    expect(_e).toHaveLength(1);
    expect(mark(next, { note: "y" }, reply(1)).earlier).toEqual([was, fresh]);
  });

  it("the page says so when the sim now plays it differently, and not otherwise", () => {
    expect(changedText(splitAnswer(full(0), reply(0)).earlier)).toBe("");
    const s = splitAnswer(was, reply(0));
    expect(s.now).toEqual({});
    expect(changedText(s.earlier)).toBe("This play has changed since you marked it. Your earlier answer is kept. It was +99 yd, whistle at 9.00 s. Length: too short. Could tell why: yes. Looked wrong: no. Note: Old note");
  });

  it("the copied text lists an earlier answer with what he saw then, and never counts it as about the play now", () => {
    for (const a of [was, mark(was, { length: "long" }, reply(0))]) {
      const text = resultsText(replies, { 6000000: a });
      expect(text).toContain("Length: too short 0, ");
      expect(text).toContain("Could tell why it gained that: yes 0, no 0\n");
      expect(text).toContain("(not counted above): 1\n");
      expect(text).toContain("  Earlier answer, before the play changed. It was +99 yd, whistle at 9.00 s. Length: too short. Could tell why: yes. Looked wrong: no. Note: Old note\n");
    }
  });
});

describe("Copy results", () => {
  it("gives a tally, then every seed with what it did, the why line and the marks", () => {
    const text = resultsText(replies, { 6000000: { ...full(0), note: "Too\nquick" } });
    expect(text).toContain("Answered in full: 1 of 20\nLength: too short 1, about right 0, too long 0\n");
    WATCH_LIST.forEach((r, i) => {
      expect(text).toContain(`Play ${i + 1}. Seed ${r.seed}, teams ${r.teams[0]} and ${r.teams[1]}. `);
      expect(text).toContain(`  ${outcomeText(reply(i))} Why line: ${reply(i).why}\n`);
      expect(outcomeText(reply(i))).toContain(`Whistle at ${whistleSeconds(reply(i)).toFixed(2)} s.`);
    });
    expect(text).toContain("  Length: too short. Could tell why: yes. Looked wrong: no. Note: Too quick\n");
    expect(text.match(/Length: not answered\. Could tell why: not answered\. Looked wrong: not answered\./g)).toHaveLength(19);
    expect(text).not.toMatch(/[\u2013\u2014]/);
  });
});
