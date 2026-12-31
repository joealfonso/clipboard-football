// Home's rows, keys and advice (docs/specs/m3-calling-screen-playbook-and-routes.md, first slice, step
// 2), without the App: FS-1 to FS-6, FS-9, FS-12 and FS-13 on the parts. The App over a real session is
// in home-app.test.ts; the 200 games are in test/recommend/home.heavy.test.ts.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Recommendation } from "@clipboard-football/shared";
import type { DecisionRequest } from "../src/engine/types";
import { HOME_ON, HomeAdvice, hasAdvice, NO_PICKS, PICKS_COMING, readingOrder, readPicks, REPLY_WAIT_MS, type PickWords } from "../src/ui/home";
import { openMenu, rows } from "../src/ui/menu";
import { walkAdvised, type Advised } from "./advice-support";
import { checkHome, HOME_KINDS, homeOf, Keys, menuData, picksOf, wordsFor } from "./home-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const seen: Advised[] = [];
beforeAll(() => {
  for (const [seed, human] of [[31, "home"], [32, "away"], [33, "home"], [34, "away"]] as const) walkAdvised(seed, human, (a) => seen.push(a));
});

const find = (ok: (a: Advised & { recommendation: Recommendation }) => boolean): Advised & { recommendation: Recommendation } => {
  const a = seen.find((x) => x.recommendation !== null && ok(x as Advised & { recommendation: Recommendation }));
  if (a === undefined) throw new Error("no such request in these games");
  return a as Advised & { recommendation: Recommendation };
};
const offense = (): ReturnType<typeof find> => find((a) => a.request.kind === "offenseCall" && a.recommendation.decision === null && a.recommendation.plays.length === 3);

describe("Home switch (step 7)", () => {
  it("is on by default, and when explicitly off no menu has it", () => {
    expect(HOME_ON).toBe(true);
    expect(new HomeAdvice().on).toBe(true);
    expect(new HomeAdvice(false).on).toBe(false);
    for (const { request } of seen) expect("home" in openMenu(request, false)).toBe(false);
  });
});

describe("FS-1 to FS-5 on every request of four games", () => {
  it("with its own picks, and with none, one and two", () => {
    let [checked, answers] = [0, 0];
    for (const a of seen) {
      if (!HOME_KINDS.includes(a.request.kind) || a.recommendation === null) continue;
      const picks = picksOf(a, a.recommendation);
      for (let n = 0; n <= picks.length; n++) answers += checkHome(a.request, picks.slice(0, n), { timeoutsLeft: 2 });
      checked++;
    }
    expect(checked).toBeGreaterThan(300);
    expect(answers).toBeGreaterThan(checked * 10);
  });

  it("the keys and rows of the spec's table", () => {
    const at = (a: ReturnType<typeof find>): string[] => {
      const list = rows(homeOf(a.request) as NonNullable<ReturnType<typeof homeOf>>, menuData(), { homePicks: picksOf(a, a.recommendation) });
      return readingOrder(list).map((i) => `${list[i]?.key ?? ""} ${list[i]?.option ?? list[i]?.label ?? ""}`);
    };
    expect(at(offense())).toEqual(["1 pick1", "2 pick2", "3 pick3", "4 allCalls", "5 sameCall", "T timeout", "Esc Menu"]);
    expect(at(find((a) => a.request.kind === "defenseCall" && a.recommendation.plays.length === 3))).toEqual(["1 pick1", "2 pick2", "3 pick3", "4 allCalls", "5 sameCall", "T timeout", "Esc Menu"]);
    expect(at(find((a) => a.request.kind === "try"))).toEqual(["1 pick1", "2 pick2", "3 pick3", "4 allCalls", "5 sameCall", "Esc Back"]);
  });

  it("the arrows go through the rows as they are read", () => {
    const a = offense();
    const k = new Keys(homeOf(a.request) as NonNullable<ReturnType<typeof homeOf>>, { homePicks: picksOf(a, a.recommendation) });
    const go = (key: string): string | undefined => k.type(key).shown();
    expect([go("ArrowUp"), go("ArrowUp"), go("ArrowUp"), go("ArrowUp"), go("ArrowLeft"), go("ArrowRight")]).toEqual(["3", "2", "1", "1", "Esc", "1"]);
    expect(k.answers).toEqual([]);
  });

  it("a held 4 opens All calls and calls nothing; 4, 4 is Same call", () => {
    const a = find((x) => x.request.kind === "offenseCall" && x.request.sameCall !== null && x.request.screens[0]?.options.some((o) => o.id === "sameCall" && o.legal) === true);
    const start = (): Keys => new Keys(homeOf(a.request) as NonNullable<ReturnType<typeof homeOf>>);
    expect(start().type("4").type("4", true).type("4", true).answers).toEqual([]);
    expect(start().type("4").type("4").answers).toEqual([["sameCall"]]);
    expect(start().type("5").type("Enter").answers).toEqual([["sameCall"]]);
  });
});

describe("FS-9: which requests have advice", () => {
  it("the calls, the try and a dead ball with a legal timeout; and wherever the coordinator answers", () => {
    const kinds = new Set<string>();
    for (const { request, recommendation } of seen) {
      const timeout = request.screens[0]?.options.some((o) => o.id === "timeout" && o.legal) === true;
      const want = HOME_KINDS.includes(request.kind) || (request.kind === "continue" && timeout);
      expect(hasAdvice(request), request.kind).toBe(want);
      expect(recommendation !== null, request.kind).toBe(want);
      kinds.add(request.kind);
    }
    expect([...kinds]).toEqual(expect.arrayContaining(["offenseCall", "defenseCall", "try", "continue", "kickoff", "penalty"]));
  });
});

describe("picks", () => {
  it("are the plays in order, each reason starting with its call", () => {
    const a = offense();
    const picks = picksOf(a, a.recommendation);
    expect(picks.map((p) => p.path)).toEqual(a.recommendation.plays.map((p) => p.path));
    expect(picks.map((p) => p.key)).toEqual(["1", "2", "3"]);
    for (const p of picks) {
      expect(p.reason.startsWith(`${p.title}: `)).toBe(true);
      expect(["Leans", "Likes it", "Strong pick"]).toContain(p.confidence);
      expect(p.sub).not.toBe("");
    }
  });

  it("are the decision's options on fourth down, Go for it with the top play's path; the plays when going is all there is", () => {
    const a = find((x) => x.request.kind === "offenseCall" && (x.recommendation.decision?.options ?? []).some((o) => o.id === "go") && (x.recommendation.decision?.options.length ?? 0) > 1);
    const { recommendation: r } = a;
    const options = r.decision?.options ?? [];
    const picks = picksOf(a, r);
    expect(picks.map((p) => p.path)).toEqual(options.map((o) => o.path));
    const go = picks.find((p) => p.title === "Go for it");
    expect(go?.path).toEqual(r.plays[0]?.path);
    expect(go?.reason).toMatch(/^Go for it: /);
    for (const left of [[], options.filter((o) => o.id === "go")]) expect(picksOf(a, { ...r, decision: { options: left } }).map((p) => p.path)).toEqual(r.plays.map((p) => p.path));
  });
});

describe("FS-12 and FS-13: replies", () => {
  const warn = vi.spyOn(console, "warn");
  let [sent, late] = [[] as number[], 0];
  beforeEach(() => {
    vi.useFakeTimers();
    warn.mockReset().mockImplementation(() => undefined);
    [sent, late] = [[], 0];
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const a = (): ReturnType<typeof find> => offense();
  const ask = (h: HomeAdvice, game: object, request: DecisionRequest, words: PickWords | null = wordsFor(a())): void => h.ask({ game, request, words, send: (seq) => void sent.push(seq), onLate: () => void late++ });
  const line = (h: HomeAdvice, game: object, r: DecisionRequest, at = "4"): string => h.line(game, r, at);
  function open(): { h: HomeAdvice; g: object; r: DecisionRequest; rec: Recommendation } {
    const { request: r, recommendation: rec } = a();
    const [h, g] = [new HomeAdvice(true), {}];
    ask(h, g, r);
    return { h, g, r, rec };
  }

  it("asks once per request, and not at all when it is off", () => {
    const { h, g, r } = open();
    ask(h, g, r);
    expect(sent).toEqual([r.seq]);
    ask(new HomeAdvice(false), g, r);
    expect(sent).toEqual([r.seq]);
  });

  it("waiting, then the picks: pick 1's reason until another is highlighted", () => {
    const { h, g, r, rec } = open();
    expect(line(h, g, r)).toBe(PICKS_COMING);
    expect(h.picks(g, r)).toEqual([]);
    expect(h.reply(r.seq, rec)).toBe(true);
    const picks = h.picks(g, r);
    expect(picks).toHaveLength(3);
    expect([line(h, g, r), line(h, g, r, "T"), line(h, g, r, "2")]).toEqual([picks[0]?.reason, picks[0]?.reason, picks[1]?.reason]);
    vi.advanceTimersByTime(REPLY_WAIT_MS * 2);
    expect([late, line(h, g, r)]).toEqual([0, picks[0]?.reason]);
  });

  it("no reply after 2 s: no picks; a late one fills in only while Home is untouched", () => {
    for (const touched of [false, true]) {
      late = 0;
      const { h, g, r, rec } = open();
      vi.advanceTimersByTime(REPLY_WAIT_MS - 1);
      expect([late, line(h, g, r)]).toEqual([0, PICKS_COMING]);
      vi.advanceTimersByTime(1);
      expect([late, line(h, g, r)]).toEqual([1, NO_PICKS]);
      if (touched) h.touch();
      expect(h.reply(r.seq, rec)).toBe(!touched);
      expect(h.picks(g, r)).toHaveLength(touched ? 0 : 3);
    }
  });

  it("null, unreadable, and no advice files: no picks, with a warning for the unreadable one only", () => {
    const { h, g, r } = open();
    expect(h.reply(r.seq, null)).toBe(true);
    expect(line(h, g, r)).toBe(NO_PICKS);
    expect(warn).not.toHaveBeenCalled();
    const bad = open();
    expect(bad.h.reply(bad.r.seq, { ...bad.rec, plays: [{}] } as unknown as Recommendation)).toBe(true);
    expect([line(bad.h, bad.g, bad.r), bad.h.picks(bad.g, bad.r).length]).toEqual([NO_PICKS, 0]);
    expect(warn).toHaveBeenCalledTimes(1);
    sent = [];
    const none = new HomeAdvice(true);
    ask(none, g, r, null);
    expect([sent, line(none, g, r)]).toEqual([[], NO_PICKS]);
  });

  it("one and two picks stay in the first slots; an illegal one is left out and the others close up", () => {
    const { rec, r } = open();
    const words = wordsFor(a());
    const said: string[] = [];
    const read = (plays: Recommendation["plays"]): string[] => readPicks({ ...rec, plays }, r, words, (t) => void said.push(t)).map((p) => `${p.key} ${p.path.join(" ")}`);
    const [x, y, z] = rec.plays as [Recommendation["plays"][number], Recommendation["plays"][number], Recommendation["plays"][number]];
    expect(read([x])).toEqual([`1 ${x.path.join(" ")}`]);
    expect(read([x, y])).toEqual([`1 ${x.path.join(" ")}`, `2 ${y.path.join(" ")}`]);
    expect(said).toEqual([]);
    expect(read([{ ...x, path: ["kick", "nope"] }, y, z])).toEqual([`1 ${y.path.join(" ")}`, `2 ${z.path.join(" ")}`]);
    expect(said).toHaveLength(1);
    expect(read([])).toEqual([]);
  });

  it("a pick whose path makes another call is left out, whatever its kind; every real one stays", () => {
    const said: string[] = [];
    const warnTo = (t: string): void => void said.push(t);
    let real = 0;
    const kinds = new Set<string>();
    for (const x of seen) {
      const r = x.recommendation;
      if (r === null || !HOME_KINDS.includes(x.request.kind)) continue;
      const words = wordsFor(x);
      const ofPlays = x.request.kind !== "offenseCall" || !(r.decision?.options ?? []).some((o) => o.id !== "go");
      const options: Recommendation["plays"] = ofPlays ? r.plays : (r.decision?.options ?? []);
      expect(readPicks(r, x.request, words, warnTo).length).toBe(options.length);
      real += options.length;
      for (const [i, o] of options.entries()) {
        const other = options.find((p) => p.path.join(" ") !== o.path.join(" "));
        if (other === undefined) continue;
        const wrong = options.map((p, j) => (j === i ? { ...p, path: other.path } : p));
        const bad = ofPlays ? { ...r, plays: wrong } : { ...r, decision: { ...r.decision, options: wrong } };
        const picks = readPicks(bad as Recommendation, x.request, words, () => undefined);
        expect(picks.map((p) => p.path), `${x.request.kind}: ${o.path.join(" ")}`).toEqual(options.filter((_, j) => j !== i).map((p) => p.path));
        kinds.add(ofPlays ? x.request.kind : "fourth down");
      }
    }
    expect(said).toEqual([]);
    expect(real).toBeGreaterThan(900);
    expect([...kinds].sort()).toEqual(["defenseCall", "fourth down", "offenseCall", "try"]);
  });

  it("the same play from another formation, and Go for it on a kick, are left out too", () => {
    const { recommendation: r, request } = offense();
    const [x] = r.plays as [Recommendation["plays"][number]];
    const formations = request.screens.find((s) => s.id === "offense.formation")?.options.map((o) => o.id) ?? [];
    const path = x.path.map((id, i) => (i === 1 ? (formations.find((f) => f !== id) ?? "") : id));
    const said: string[] = [];
    expect(readPicks({ ...r, plays: [{ ...x, path }] }, request, wordsFor(offense()), (t) => void said.push(t))).toEqual([]);
    expect(said).toEqual([expect.stringContaining("makes another call")]);
    const fourth = find((y) => y.request.kind === "offenseCall" && (y.recommendation.decision?.options ?? []).some((o) => o.id === "go") && (y.recommendation.decision?.options.length ?? 0) > 1);
    const options = fourth.recommendation.decision?.options ?? [];
    const kick = options.find((o) => o.id !== "go");
    const mixed = options.map((o) => (o.id === "go" && kick !== undefined ? { ...o, call: kick.call, path: kick.path } : o));
    expect(readPicks({ ...fourth.recommendation, decision: { ...fourth.recommendation.decision, options: mixed } } as Recommendation, fourth.request, wordsFor(fourth), () => undefined).map((p) => p.title)).not.toContain("Go for it");
  });

  it("fourth down with no legal kick: Go for it alone, never filled with plays", () => {
    const a = find((x) => x.request.kind === "offenseCall" && x.recommendation.plays.length === 3 && (x.recommendation.decision?.options ?? []).some((o) => o.id === "go") && (x.recommendation.decision?.options.length ?? 0) > 1);
    const request = { ...a.request, screens: a.request.screens.map((s) => (s.id === "offense.kick" ? { ...s, options: s.options.map((o) => ({ ...o, legal: false })) } : s)) } as DecisionRequest;
    expect(readPicks(a.recommendation, request, wordsFor(a), () => undefined).map((p) => `${p.key} ${p.title}`)).toEqual(["1 Go for it"]);
  });

  it("a reason that fails its check isn't shown, and its pick stays", () => {
    const { rec, r } = open();
    const plays = rec.plays.map((p, i) => (i === 0 ? { ...p, reason: { ...p.reason, template: "situation.other" as const, parts: {} } } : p));
    const picks = readPicks({ ...rec, plays }, r, wordsFor(a()), () => undefined);
    expect(picks).toHaveLength(3);
    expect(picks[0]?.reason).toBe(`${picks[0]?.title ?? ""}: no reason to show.`);
  });

  it("a reply for an old seq, or for the other game with the same seq, is dropped", () => {
    const { h, g, r, rec } = open();
    const next = { ...r, seq: r.seq + 1 };
    ask(h, g, next);
    expect(h.reply(r.seq, rec)).toBe(false);
    expect(line(h, g, next)).toBe(PICKS_COMING);
    // The franchise's game asks with the same seq. The first reply is quick play's.
    const franchise = {};
    ask(h, franchise, next);
    expect(h.reply(next.seq, rec)).toBe(false);
    expect([line(h, franchise, next), h.picks(franchise, next).length]).toEqual([PICKS_COMING, 0]);
    expect(h.reply(next.seq, rec)).toBe(true);
    expect(h.picks(franchise, next)).toHaveLength(3);
    expect(h.picks(g, next)).toEqual([]);
    // One nobody asked for.
    expect(h.reply(999, rec)).toBe(false);
  });
});
