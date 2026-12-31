// The coordinators' picks and sentences on Home, from the text of
// docs/specs/m3-calling-screen-playbook-and-routes.md ("First slice", FS1 to FS8): FS-1, FS-3, FS-4,
// FS-7, FS-12, FS-14, FS-16 and FS-23 on real advice over seeds the build's own tests don't use, and on
// broken advice. The expected sentences are written here from the spec's two tables, never read from
// ui/advice.ts. The App and its keys are in home-keys.spec.test.ts.

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { OptionReason, ReasonPart, ReasonText, Recommendation } from "@clipboard-football/shared";
import { renderReason } from "@clipboard-football/sim";
import type { DecisionRequest } from "../src/engine/types";
import { fullReason, homeReason } from "../src/ui/advice";
import { readPicks, type HomePick } from "../src/ui/home";
import { onHome, openMenu, press, rows, type MenuKey, type MenuState } from "../src/ui/menu";
import { advisedReasons, GENDERED, walkAdvised, type Advised } from "./advice-support";
import { menuData, wordsFor } from "./home-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

type Has = Advised & { recommendation: Recommendation };
type Play = Recommendation["plays"][number];

const reasons = advisedReasons();
const warn = vi.spyOn(console, "warn");
const styled: Has[] = [];
const plain: Has[] = [];
beforeAll(() => {
  const keep = (to: Has[]) => (a: Advised): void => void (a.recommendation !== null && to.push(a as Has));
  for (const [seed, human] of [[501, "away"], [502, "home"], [503, "away"], [504, "home"]] as const) walkAdvised(seed, human, keep(styled));
  for (const [seed, human] of [[505, "away"], [506, "home"]] as const) walkAdvised(seed, human, keep(plain), false);
});
beforeEach(() => warn.mockClear());

/** FS3: the requests whose screen is Home; a try's comes after Go for two. */
const CALLS: readonly DecisionRequest["kind"][] = ["offenseCall", "defenseCall", "try"];
const calls = (from: readonly Has[]): Has[] => from.filter((a) => CALLS.includes(a.request.kind));
const picksOf = (a: Has, r: Recommendation = a.recommendation): HomePick[] => readPicks(r, a.request, wordsFor(a), (t) => console.warn(t));
const find = (ok: (a: Has) => boolean): Has => {
  const a = styled.find(ok);
  if (a === undefined) throw new Error("no such request in these games");
  return a;
};
const threePlays = (): Has => find((a) => a.request.kind === "offenseCall" && a.recommendation.decision === null && a.recommendation.plays.length === 3);

// ---------------------------------------------------------------- the spec's words

/** FS6, first table. */
function coachesDo(share: number): string {
  if (share >= 0.9) return "nearly always";
  if (share >= 0.65) return "usually";
  if (share >= 0.35) return "often";
  return share >= 0.1 ? "sometimes" : "rarely";
}

/** FS6, second table. "Every other template: the shipped sentence", which is the sim's own. */
function specSentence(r: ReasonText): string {
  const part = <T extends ReasonPart["type"]>(name: string, type: T): Extract<ReasonPart, { type: T }> => {
    const p = r.parts[name];
    if (p?.type !== type) throw new Error(`${r.template}: {${name}} is ${p?.type ?? "missing"}`);
    return p as Extract<ReasonPart, { type: T }>;
  };
  const often = (): string => coachesDo(part("share", "share").value);
  const usual = (): string => `Coaches ${often()} do this here.`;
  const same = (): string => `Worth about the same as ${part("rival", "label").label}.`;
  const style = (): string => `${part("coach", "label").label} ${part("lean", "label").label}.`;
  const chart = (): string => {
    const m = part("margin", "margin").value;
    const s = part("clock", "clock").seconds;
    return `The late-game chart says so, ${m === 0 ? "tied" : m > 0 ? `up ${m}` : `down ${-m}`} with ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} left in the game.`;
  };
  switch (r.template) {
    case "decision.common":
    case "decision.only":
      return usual();
    case "decision.value": {
      const g = part("gap", "gap");
      return `Worth ${g.points < 0 ? "less" : "more"} than ${g.label}. ${usual()}`;
    }
    case "decision.style":
      return `${style()} ${usual()}`;
    case "decision.chart":
      return `${chart()} ${usual()}`;
    case "decision.commonEven":
      return `${usual()} ${same()}`;
    case "decision.valueEven":
      return `${same()} ${usual()}`;
    case "decision.styleEven":
      return `${style()} ${usual()} ${same()}`;
    case "decision.chartEven":
      return `${chart()} ${usual()} ${same()}`;
    case "clock.kneelShare":
      return `Coaches ${often()} kneel here.`;
    case "clock.spike":
      return `The clock is running. Coaches ${often()} spike it here.`;
    case "clock.timeout":
      return `Coaches ${often()} take a timeout here.`;
    default:
      return renderReason(r, reasons);
  }
}

/** The options Home should show (FS4): a decision with something to choose, else the plays. */
function shownOptions(a: Has): readonly Play[] {
  const options = a.request.kind === "offenseCall" ? (a.recommendation.decision?.options ?? []) : [];
  return options.some((o) => o.id !== "go") ? options : a.recommendation.plays;
}

/** Every answer the engine's own screens allow, read from the request and nothing else. */
function legalPaths(req: DecisionRequest): string[][] {
  const from = (id: string | undefined): string[][] =>
    (req.screens.find((s) => s.id === id)?.options ?? []).filter((o) => o.legal).flatMap((o) => (o.opens === undefined ? [[o.id]] : from(o.opens).map((rest) => [o.id, ...rest])));
  return from(req.screens[0]?.id);
}

// ---------------------------------------------------------------- real advice

describe("every pick of real games", () => {
  it("is the advised option in its order, says its own call first, then the sentence of the factor it came with", () => {
    const templates = new Set<string>();
    let [seen, matched] = [0, 0];
    for (const a of [...calls(styled), ...calls(plain)]) {
      const options = shownOptions(a);
      const picks = picksOf(a);
      expect(picks.map((p) => p.path)).toEqual(options.map((o) => o.path));
      expect(picks.map((p) => p.key)).toEqual(["1", "2", "3"].slice(0, options.length));
      for (const [i, o] of options.entries()) {
        const p = picks[i] as HomePick;
        const from = o.factors.find((f) => f.id === o.reason.factor);
        // The commonest call has no situation factor ("The Why sheet"); any factor that came is the reason's own.
        if (from !== undefined) {
          expect({ template: from.template, parts: from.parts }).toEqual({ template: o.reason.template, parts: o.reason.parts });
          matched++;
        }
        // FS7: "Short pass: Coaches go to ..."
        expect(p.reason).toBe(`${p.title}: ${specSentence(o.reason)}`);
        expect(p.confidence).toBe({ 1: "Leans", 2: "Likes it", 3: "Strong pick" }[o.confidence]);
        templates.add(o.reason.template);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(900);
    expect(matched).toBeGreaterThan(seen / 2);
    // The games must have more than one kind of sentence for this to mean anything.
    expect(templates.size).toBeGreaterThan(6);
    expect([...templates].some((t) => t.startsWith("decision."))).toBe(true);
    expect(warn).not.toHaveBeenCalled();
  });

  it("is titled by its call: the catalog's play over its formation or package, or the choice on fourth down", () => {
    const { labels } = menuData();
    const kinds = new Set<string>();
    for (const a of calls(styled)) {
      const decision = shownOptions(a) !== a.recommendation.plays;
      for (const [i, o] of shownOptions(a).entries()) {
        const p = picksOf(a)[i] as HomePick;
        const { call } = o;
        const kick = call.call === "punt" ? "Punt" : call.call === "fieldGoal" ? "Field goal" : null;
        if (decision && kick !== null) {
          expect(p.title).toBe(kick);
          expect(p.sub).toBe(kick === "Punt" ? "" : `${(a.request as { fieldGoalYards: number }).fieldGoalYards} yards`);
          kinds.add(kick);
        } else if (call.side === "offense") {
          const play = labels[call.twoPointPlay ?? call.call];
          const formation = labels[call.formation as string];
          expect([p.title, p.sub]).toEqual(decision ? ["Go for it", `${formation}, ${play}`] : [play, formation]);
          kinds.add(decision ? "go" : a.request.kind);
        } else {
          expect(p.title).toBe(labels[call.call]);
          expect(p.sub).not.toBe("");
          kinds.add("defense");
        }
      }
    }
    expect([...kinds].sort()).toEqual(["Field goal", "Punt", "defense", "go", "offenseCall", "try"]);
  });

  it("FS-3: its path is one the engine's own screens allow now", () => {
    for (const a of [...calls(styled), ...calls(plain)]) {
      const legal = new Set(legalPaths(a.request).map((p) => p.join("/")));
      for (const p of picksOf(a)) expect(legal.has(p.path.join("/")), `${a.request.seq} ${p.path.join("/")}`).toBe(true);
    }
  });

  it("FS-7 and FS-23: no percentage, expected points, expected yards or pronoun on Home, the clock's sentence and every factor included", () => {
    let clock = 0;
    for (const a of [...styled, ...plain]) {
      const r = a.recommendation;
      const texts = CALLS.includes(a.request.kind) ? picksOf(a).flatMap((p) => [p.title, p.reason, p.confidence, p.sub.replace(/^\d+ yards$/, "")]) : [];
      const all: ReasonText[] = [...r.plays, ...(r.decision?.options ?? [])].flatMap((o) => [o.reason, ...o.factors]);
      if (r.clock !== null) {
        clock++;
        all.push(r.clock);
      }
      for (const x of all) {
        const home = homeReason(x, reasons);
        expect(home).toBe(specSentence(x));
        expect(fullReason(x, reasons)).toBe(renderReason(x, reasons));
        texts.push(home);
      }
      for (const t of texts) {
        expect(t).not.toMatch(/%|percent|expected points|\byards?\b|undefined|null|NaN|[{}]/i);
        expect(t).not.toMatch(GENDERED);
      }
    }
    expect(clock).toBeGreaterThan(0);
  });

  it("FS-16: with styles off, no pick or factor mentions the other team's coordinators, by role or by name", () => {
    let seen = 0;
    for (const a of plain) {
      const staff = a.matchup[a.human === "home" ? "away" : "home"].staff;
      const names = staff === undefined ? [] : [staff.offense.name, staff.defense.name];
      const r = a.recommendation;
      const said = [...(CALLS.includes(a.request.kind) ? picksOf(a).map((p) => p.reason) : []), ...[...r.plays, ...(r.decision?.options ?? [])].flatMap((o) => o.factors.flatMap((f) => [homeReason(f, reasons), fullReason(f, reasons)]))];
      for (const s of said) {
        expect(s).not.toMatch(/their coordinator|opposing coordinator|their coach/i);
        for (const n of names) expect(s).not.toContain(n);
        seen++;
      }
    }
    expect(seen).toBeGreaterThan(1000);
  });
});

describe("FS-1 and FS-4: Home in front of today's screens", () => {
  const key = (m: MenuState, option: string, extra = {}): MenuKey => {
    const row = rows(m, menuData(), extra).find((r) => r.option === option);
    if (row === undefined) throw new Error(`no ${option} on this screen`);
    return row.key;
  };

  it("every answer the engine allows is reached through 4, by the keys that reached it without Home", () => {
    let answers = 0;
    // Every seventh request: the build's own tests walk them all, by comparing menus with menus.
    for (const a of calls(styled).filter((_, i) => i % 7 === 0)) {
      const req = a.request;
      const homePicks = picksOf(a);
      for (const path of legalPaths(req)) {
        // Kick extra point is on the try's own two rows, in front of Home.
        if (req.kind === "try" && path[0] !== "goForTwo") continue;
        let [now, old] = [openMenu(req, true), openMenu(req)];
        for (const [i, id] of path.entries()) {
          if (onHome(now)) {
            expect(rows(now, menuData(), { homePicks }).length).toBeLessThanOrEqual(req.kind === "try" ? 6 : 7);
            now = press(now, "4", menuData(), { homePicks }).menu;
            expect(onHome(now)).toBe(false);
          }
          const k = key(old, id);
          expect(rows(now, menuData()).length).toBeLessThanOrEqual(7);
          expect(key(now, id)).toBe(k);
          const [x, y] = [press(now, k, menuData()), press(old, k, menuData())];
          if (i === path.length - 1) expect(x.effect).toEqual({ t: "submit", answer: { seq: req.seq, path } });
          [now, old] = [x.menu, y.menu];
        }
        answers++;
      }
    }
    expect(answers).toBeGreaterThan(1500);
  });

  it("All calls is today's first screen with today's numbers, as FS1 lists them", () => {
    const first = (kind: DecisionRequest["kind"]): string[] => {
      const { request } = find((a) => a.request.kind === kind && a.request.screens[0]?.options.some((o) => o.id === "timeout") === true && !(a.request.kind === "defenseCall" && a.request.onTry));
      return rows(press(openMenu(request, true), "4", menuData()).menu, menuData()).map((r) => `${r.key} ${r.label.replace(/[:(].*/, "").trim()}`);
    };
    expect(first("offenseCall")).toEqual(["1 Formation", "2 Kick", "3 Clock", "4 Same call", "5 Earlier call", "T Timeout", "Esc Back"]);
    expect(first("defenseCall")).toEqual(["1 Base", "2 Nickel", "3 Dime", "4 Specials", "5 Same call", "T Timeout", "Esc Back"]);
  });
});

// ---------------------------------------------------------------- broken advice

describe("FS-12: a pick whose path isn't legal now", () => {
  const swap = (a: Has, i: number, path: readonly string[]): Recommendation => ({ ...a.recommendation, plays: a.recommendation.plays.map((p, j) => (j === i ? { ...p, path } : p)) });

  it("is left out with a warning, whichever it is, and the others keep their order and close up", () => {
    const a = threePlays();
    const all = a.recommendation.plays.map((p) => p.path);
    warn.mockImplementation(() => undefined);
    const good = all[0] as readonly string[];
    const bad: readonly (readonly string[])[] = [[], good.slice(0, 1), good.slice(0, -1), [...good, "insideRun"], [...good.slice(0, -1), "noSuchPlay"], ["pick1"], ["allCalls"]];
    for (const path of bad)
      for (const i of [0, 1, 2]) {
        warn.mockClear();
        const picks = picksOf(a, swap(a, i, path));
        expect(picks.map((p) => p.path), `[${path.join(" ")}] at ${i}`).toEqual(all.filter((_, j) => j !== i));
        expect(picks.map((p) => p.key)).toEqual(["1", "2"]);
        expect(warn).toHaveBeenCalledTimes(1);
      }
    warn.mockReset();
  });

  it("a real path that this request has turned off is left out too", () => {
    // Same call with nothing to repeat: the row is there, and off.
    const a = find((x) => x.request.kind === "offenseCall" && x.recommendation.plays.length === 3 && x.request.screens[0]?.options.some((o) => o.id === "sameCall" && !o.legal) === true);
    const said: string[] = [];
    const r = swap(a, 0, ["sameCall"]);
    expect(readPicks({ ...r, decision: null }, a.request, wordsFor(a), (t) => void said.push(t)).map((p) => p.path)).toEqual(a.recommendation.plays.slice(1).map((p) => p.path));
    expect(said).toHaveLength(1);
  });

  it("on fourth down the options left are still the choice: the empty slot is never filled with a play", () => {
    const a = find((x) => x.request.kind === "offenseCall" && x.recommendation.plays.length === 3 && x.recommendation.decision?.options.length === 2 && x.recommendation.decision.options.some((o) => o.id === "go"));
    const options = a.recommendation.decision?.options ?? [];
    const kick = options.find((o) => o.id !== "go") as Play;
    const noGo = options.map((o) => (o.id === "go" ? { ...o, path: ["formation", "noSuchFormation"] } : o));
    expect(readPicks({ ...a.recommendation, decision: { options: noGo } }, a.request, wordsFor(a), () => undefined).map((p) => [p.key, p.path])).toEqual([["1", kick.path]]);
    expect(picksOf(a).map((p) => p.path)).toEqual(options.map((o) => o.path));
  });
});

describe("FS-12: a sentence that can't be trusted isn't shown, and its pick stays", () => {
  const withReason = (a: Has, reason: ReasonText): Recommendation => ({ ...a.recommendation, plays: a.recommendation.plays.map((p, i) => (i === 1 ? { ...p, reason: { factor: "personnel", ...reason } as OptionReason } : p)) });
  /** Pick 2's line with this reason, the other two checked to be as they were. */
  function line(reason: ReasonText): string {
    const a = threePlays();
    const before = picksOf(a);
    const said: string[] = [];
    const picks = readPicks(withReason(a, reason), a.request, wordsFor(a), (t) => void said.push(t));
    expect(picks.map((p) => p.path)).toEqual(before.map((p) => p.path));
    expect([picks[0], picks[2]]).toEqual([before[0], before[2]]);
    const [p] = picks.slice(1);
    return (p as HomePick).reason.replace(`${(p as HomePick).title}: `, "");
  }
  const star = (o: object): ReasonText => {
    const a = threePlays();
    const man = wordsFor(a).rosters.mine[0] as { id: string; name: string; number: number };
    return { template: "personnel.standout", parts: { star: { type: "player", player: { side: "mine", id: man.id, name: man.name, number: man.number, position: "QB", ...o } } } };
  };

  it("a player on the roster is named; one on neither, or on the other side, isn't", () => {
    expect(line(star({}))).toMatch(/^#\d+ .* stands out on this call\.$/);
    for (const o of [{ id: "nobody" }, { side: "theirs" }, { name: "Nobody Atall" }]) expect(line(star(o))).toBe("no reason to show.");
  });

  it("both men of a two-man sentence are checked", () => {
    const ok = star({}).parts["star"] as ReasonPart;
    const stranger = star({ id: "nobody" }).parts["star"] as ReasonPart;
    expect(line({ template: "availability.replaced", parts: { out: ok, in: ok } })).toMatch(/ is out\. .* steps in\.$/);
    for (const parts of [{ out: stranger, in: ok }, { out: ok, in: stranger }]) expect(line({ template: "availability.replaced", parts })).toBe("no reason to show.");
  });

  it("each part of a sentence, taken away, takes the sentence away: also a part only the Why sheet's version uses", () => {
    const full: ReasonText = {
      template: "decision.chart",
      parts: { margin: { type: "margin", value: -2 }, clock: { type: "clock", seconds: 70 }, share: { type: "share", value: 0.7 }, gap: { type: "gap", points: 0.4, than: "punt", label: "a punt" } },
    };
    expect(line(full)).toBe("The late-game chart says so, down 2 with 1:10 left in the game. Coaches usually do this here.");
    for (const gone of Object.keys(full.parts)) {
      const parts = Object.fromEntries(Object.entries(full.parts).filter(([k]) => k !== gone));
      expect(line({ ...full, parts }), gone).toBe("no reason to show.");
    }
  });

  it.each([
    ["a kind the app doesn't know", { type: "mystery", value: 3 }],
    ["a position it has no word for", { type: "positions", side: "mine", positions: ["XX"] }],
    ["a label with no text", { type: "label", id: "x" }],
    ["null", null],
  ])("a part that can't be read (%s) shows one of the two lines the States table has, never a broken sentence", (_what, top) => {
    // Either the sentence isn't shown and the pick stays, or the whole reply fails its check: readPicks
    // then throws, and the App shows "No picks for this snap." (home-keys.spec.test.ts).
    const a = threePlays();
    let shown: string;
    try {
      shown = readPicks(withReason(a, { template: "situation.other", parts: { top: top as unknown as ReasonPart } }), a.request, wordsFor(a), () => undefined)[1]?.reason.replace(/^[^:]*: /, "") ?? "";
    } catch {
      return;
    }
    expect(shown).toBe("no reason to show.");
  });
});
