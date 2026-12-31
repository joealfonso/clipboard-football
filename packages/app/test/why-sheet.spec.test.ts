// The Why sheet on desktop, from the text of docs/specs/m3-calling-screen-playbook-and-routes.md
// ("The Why sheet", FS6, FS-17, FS-23), over every call of several games with the coordinators' real
// advice. The sentences come from the sim's renderReason, never from the app's own writer. The main
// reason is said once: by its factor's row, which is then first, or over the rows when none has it.
// The fake DOM lays nothing out: scrolling, focus and clicks were checked in Chromium.

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { FactorEntry, Recommendation, RecommendFactor } from "@clipboard-football/shared";
import { renderReason } from "../../sim/src/recommend/reasons";
import type { FromWorker, ToWorker } from "../src/engine/protocol";
import type { DecisionRequest } from "../src/engine/types";
import { ClickPicker } from "../src/ui/click";
import { HomeAdvice } from "../src/ui/home";
import { current, type MenuState, type Row } from "../src/ui/menu";
import { advisedReasons, GENDERED, saidOnce } from "./advice-support";
import { drawingStubs, flush, installBrowser, isStep, type GameNow, type Step } from "./auto-defense-support";
import { appHarness, appLabels, FakeEl, installFakeDom, type AppHarness } from "./fake-dom";
import { scriptedAnswer } from "./support";
import { startWorker, type TestWorker } from "./worker-harness";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

type Option = Recommendation["plays"][number];
interface Scene {
  readonly step: Step;
  readonly request: DecisionRequest;
  readonly advice: Recommendation;
}

const CALLS: readonly DecisionRequest["kind"][] = ["offenseCall", "defenseCall"];
const FOOTER = "Picks are the coordinator's opinion. Nobody on your side sees the other team's call.";
const TOP = "The call coaches make most here.";
const WORD = { 1: "Leans", 2: "Likes it", 3: "Strong pick" } as const;
const SIZE = { 1: "slight", 2: "clear", 3: "strong" } as const;
const JUDGE = { playCalling: "Play calling", scouting: "Scouting", gameManagement: "Game management" } as const;
const titleOf = (f: RecommendFactor, coach: string): string =>
  ({ situation: "Situation", expectedPoints: "Situation", lateChart: "Situation", matchup: "Their likely call", opponentStyle: "Their likely call", opponentTendency: "Their tendencies today", personnel: "Likely matchups", availability: "Availability", coachStyle: `${coach}'s style` })[f];
const say = (r: Parameters<typeof renderReason>[0]): string => renderReason(r, advisedReasons());
const sized = (f: FactorEntry): string => `${f.contribution > 0 ? "For" : "Against"}, ${SIZE[f.strength]}`;

let w: TestWorker;
let ready: Extract<FromWorker, { t: "ready" }>;
let labels: Record<string, string>;
const steps: Step[] = [];
const scenes: Scene[] = [];
const warn = vi.spyOn(console, "warn");

beforeAll(async () => {
  const started = await startWorker();
  w = started;
  ready = started.early.find((m) => m.t === "ready") as typeof ready;
  labels = appLabels();
  for (let seed = 911; seed < 916; seed++) {
    let step = w.send({ t: "newGame", leagueSeed: 2026, seed, human: seed % 2 === 0 ? "home" : "away" }).find(isStep);
    while (step?.request != null) {
      const { request } = step;
      steps.push(step);
      if (CALLS.includes(request.kind)) scenes.push({ step, request, advice: w.recommend(request.seq) as Recommendation });
      step = w.send({ t: "answer", answer: scriptedAnswer(request, 4) }).find(isStep);
    }
  }
  installBrowser();
});
beforeEach(() => {
  vi.useFakeTimers();
  warn.mockReset().mockImplementation(() => undefined);
});
afterEach(() => void vi.useRealTimers());

const find = (ok: (s: Scene) => boolean): Scene => {
  const s = scenes.find(ok);
  if (s === undefined) throw new Error("no such request in these games");
  return s;
};
const legal = (r: DecisionRequest, id: string): boolean => r.screens[0]?.options.some((o) => o.id === id && o.legal) === true;
const three = (kind: "offenseCall" | "defenseCall"): Scene => find((s) => s.request.kind === kind && s.advice.plays.length === 3 && s.advice.decision === null && legal(s.request, "sameCall") && legal(s.request, "timeout"));
const kicks = (s: Scene): boolean => s.request.kind === "offenseCall" && (s.advice.decision?.options ?? []).some((o) => o.id !== "go");
const fourth = (): Scene => find((s) => kicks(s) && (s.advice.decision?.options.length ?? 0) > 1);

class Rig {
  readonly h: AppHarness;
  readonly sent: ToWorker[] = [];
  constructor(step: Step, on = true) {
    installFakeDom();
    this.h = appHarness({ matchup: step.matchup, human: step.human, settings: { defense: "played", autoAdvance: "off" } });
    Object.assign(this.h.app, drawingStubs({ animated: [], said: [], now: () => this.h.app["game"] as unknown as GameNow, hold: () => null }), {
      ui: ready.ui,
      game: null,
      home: new HomeAdvice(on),
      clicks: new ClickPicker(),
      client: { send: (m: ToWorker) => (m.t === "box" ? undefined : void this.sent.push(m)) },
    });
  }
  async take(m: FromWorker): Promise<this> {
    this.h.call("onWorker", m);
    await flush();
    return this;
  }
  advise(s: Scene, recommendation: Recommendation | null = s.advice): Promise<this> {
    return this.take({ t: "recommendation", seq: s.request.seq, recommendation });
  }
  key(k: string, repeat = false): this {
    this.h.call("onKey", { key: k, repeat, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false, preventDefault: () => undefined });
    return this;
  }
  rows(): Row[] {
    return this.h.call<Row[]>("currentRows");
  }
  shown(): string | undefined {
    return this.rows()[this.h.app["highlight"] as unknown as number]?.key;
  }
  go(k: string): this {
    for (let i = 0; i < 8 && this.shown() !== k; i++) this.key("ArrowRight");
    expect(this.shown()).toBe(k);
    return this;
  }
  /** The sheet as it stands, or null. */
  sheet(): FakeEl | null {
    return (this.h.call<{ el: FakeEl } | null>("whyOpen"))?.el ?? null;
  }
  open(): FakeEl {
    const s = this.sheet();
    if (s === null) throw new Error("the Why sheet isn't open");
    return s;
  }
  tabs(): FakeEl[] {
    return this.open().all().filter((e) => e.getAttribute("role") === "tab");
  }
  tab(): string {
    return this.tabs().filter((t) => t.getAttribute("aria-selected") === "true").map((t) => t.textContent).join("|");
  }
  title(): string | undefined {
    return this.open().querySelector("h2")?.textContent;
  }
  /** All of the App a key could change, but the sheet. */
  under(): unknown {
    const a = this.h.app;
    const m = (a["game"] as unknown as { menu: MenuState | null } | null)?.menu ?? null;
    return JSON.stringify([m === null ? null : current(m), this.shown(), a["stack"], a["settings"], a["status"], a["markCard"], a["previewArmed"], a["replay"] ?? null, this.sent, this.rows().map((r) => [r.key, r.label])]);
  }
  panel(): FakeEl[] {
    return this.h.call<FakeEl[]>("gamePanel").flatMap((e) => [e, ...e.all()]);
  }
}
const home = async (s: Scene, advice: Recommendation | null = s.advice): Promise<Rig> => (await new Rig(s.step).take(s.step)).advise(s, advice);

/** The options behind the picks, each with its title, and what makes it a play among plays (FS4, FS-10). */
function picksOf(s: Scene): { o: Option; title: string; play: boolean }[] {
  if (!kicks(s)) return s.advice.plays.map((o) => ({ o, title: labels[o.call.call] as string, play: true }));
  return (s.advice.decision?.options ?? []).map((o) => ({ o, title: { go: "Go for it", punt: "Punt", fieldGoal: "Field goal" }[o.id as "go"], play: false }));
}
/** The sheet's heading for a pick: "Why short pass"; a name with a capital or a number in it keeps its own. */
const why = (title: string | undefined): string => `Why ${title !== undefined && !/.[A-Z0-9]/.test(title) ? title.toLowerCase() : title}`;
const rowsOf = (sheet: FakeEl): { title: string; text: string; sizes: string[] }[] =>
  sheet.querySelectorAll(".why-row").map((r) => {
    const title = r.querySelectorAll("h3").map((e) => e.textContent).join("|");
    return { title, text: r.textContent.slice(title.length), sizes: r.textContent.slice(title.length).match(/\b(For|Against), (slight|clear|strong)\b/g) ?? [] };
  });
const flat = (e: FakeEl): string => [...e.querySelectorAll("h2"), ...e.all().filter((x) => x.elements.length === 0)].map((x) => x.textContent).join("\n");
const attributes = (e: FakeEl): string[] => [e, ...e.all()].flatMap((x) => [...x.attrs].filter(([k]) => !["class", "role", "type"].includes(k)).map(([k, v]) => `${k}=${v}`));

/** Every pick of every scene with its sheet open on it. */
async function eachSheet(see: (x: { s: Scene; r: Rig; sheet: FakeEl; o: Option; title: string; play: boolean; at: string }) => void): Promise<number> {
  let n = 0;
  for (const s of scenes) {
    const r = (await home(s)).key("w");
    picksOf(s).forEach((p, i) => {
      if (i > 0) r.key(String(i + 1));
      see({ s, r, sheet: r.open(), ...p, at: `${s.step.matchup.seed}/${s.request.seq}/${i + 1}` });
      n++;
    });
  }
  return n;
}

describe("every pick's sheet, five games of real advice", () => {
  it("FS-17: a row for each title that came and no other, the reason's first and the rest in the order received, each factor with its own direction and size", async () => {
    const seen = { offenseCall: 0, defenseCall: 0, decision: 0, shared: 0, split: 0, top: 0, led: 0, over: 0, For: 0, Against: 0 };
    const titles = new Set<string>();
    await eachSheet(({ s, sheet, o, title, play, at }) => {
      const name = s.advice.coach.name;
      const rows = rowsOf(sheet);
      expect(sheet.querySelector("h2")?.textContent, at).toBe(why(title));
      const top = play && !o.factors.some((f) => f.id === "situation");
      // The row that has the reason, from the reason's own factor, leads, and the reason leads that row.
      const main = say(o.reason);
      const from = titleOf(o.reason.factor, name);
      const is = (f: FactorEntry): boolean => titleOf(f.id, name) === from && say(f) === main;
      const factors = [...o.factors.filter(is), ...o.factors.filter((f) => !is(f))];
      const leads = factors.some(is) || (top && main === TOP && from === "Situation");
      const want = new Map<string, string[]>();
      const inRow = (t: string): FactorEntry[] => saidOnce(factors.filter((f) => titleOf(f.id, name) === t));
      for (const f of factors) {
        expect(f.contribution, at).not.toBe(0);
        want.set(titleOf(f.id, name), inRow(titleOf(f.id, name)).map(sized));
      }
      // The most common call has no situation factor: its Situation row has no direction and no size.
      if (top) {
        seen.top++;
        if (!want.has("Situation")) want.set("Situation", []);
        expect(rows.find((x) => x.title === "Situation")?.text, at).toContain(TOP);
      } else expect(sheet.textContent, at).not.toContain(TOP);
      expect(new Map(rows.map((x) => [x.title, x.sizes])), at).toEqual(want);
      expect(rows.length, at).toBe(want.size);
      // It is said once.
      if (leads) expect([rows[0]?.title, rows[0]?.text.includes(main)], at).toEqual([from, true]);
      else expect(rows.some((x) => x.text.includes(main)), at).toBe(false);
      expect(sheet.textContent.split(main).length, at).toBe(2);
      seen[leads ? "led" : "over"]++;
      const order = [...new Set(factors.map((f) => titleOf(f.id, name)))];
      expect(rows.map((x) => x.title).filter((t) => order.includes(t) && !(top && t === "Situation")), at).toEqual(order.filter((t) => !(top && t === "Situation")));
      // Two factors under one title: each size stands right before its own sentence.
      for (const row of rows) {
        const mine = inRow(row.title);
        if (mine.length < 2) continue;
        seen.shared++;
        if (new Set(mine.map((f) => f.contribution > 0)).size === 2) seen.split++;
        let from = 0;
        for (const f of mine) {
          const i = row.text.indexOf(sized(f), from);
          expect(i, `${at} ${row.title}`).toBeGreaterThanOrEqual(from);
          const k = row.text.indexOf(say(f), i);
          if (say(f) !== say(o.reason)) expect(k, `${at} ${f.id}`).toBeGreaterThan(i);
          from = i + sized(f).length;
        }
      }
      for (const f of o.factors) seen[f.contribution > 0 ? "For" : "Against"]++;
      for (const x of rows) titles.add(x.title === `${name}'s style` ? "style" : x.title);
      seen[play ? (s.request.kind as "offenseCall") : "decision"]++;
    });
    expect(seen.offenseCall).toBeGreaterThan(100);
    expect(seen.defenseCall).toBeGreaterThan(100);
    expect(seen.decision).toBeGreaterThan(20);
    expect(Math.min(seen.led, seen.over)).toBeGreaterThan(0);
    expect([seen.shared > 0, seen.split > 0, seen.top > 50, seen.For > 100, seen.Against > 100]).toEqual([true, true, true, true, true]);
    expect([...titles].sort()).toEqual(expect.arrayContaining(["Likely matchups", "Situation", "Their likely call", "Their tendencies today", "style"]));
  });

  it("says the shipped sentences word for word, the call, its confidence, the coordinator and the footer, and nothing else", async () => {
    let clocks = 0;
    await eachSheet(({ s, sheet, o, title, play, at }) => {
      const { coach, clock } = s.advice;
      // Of two notes in a row with the same facts and direction, only the first is there.
      const [main, from] = [say(o.reason), titleOf(o.reason.factor, coach.name)];
      const leads = (f: FactorEntry): boolean => titleOf(f.id, coach.name) === from && say(f) === main;
      const inOrder = [...o.factors.filter(leads), ...o.factors.filter((f) => !leads(f))];
      const shown = [...new Set(inOrder.map((f) => titleOf(f.id, coach.name)))].flatMap((t) => saidOnce(inOrder.filter((f) => titleOf(f.id, coach.name) === t)));
      const sentences = [main, ...shown.map(say), ...(clock === null ? [] : [say(clock)])];
      if (clock !== null) clocks++;
      const text = flat(sheet);
      const words = `${coach.name}, ${JUDGE[coach.judgedBy]} ${coach.ratings[coach.judgedBy]}`;
      for (const t of [...sentences, why(title), WORD[o.confidence], words, FOOTER]) expect(sheet.textContent, at).toContain(t);
      // Take out all that belongs there: what is left would be something the spec doesn't have.
      const call = o.call.side === "offense" ? [labels[o.call.formation ?? ""] ?? "", `${labels[o.call.formation ?? ""]}, ${labels[o.call.call]}`] : [labels[ready.ui.presetPackage[o.call.call] as string] as string];
      const known = [...sentences, words, FOOTER, `${coach.name}'s style`, "Their likely call", "Their tendencies today", "Likely matchups", "Availability", "Situation", ...(play ? [TOP] : []), ...picksOf(s).map((p) => p.title), why(title), ...call, ...(s.request.kind === "offenseCall" ? [`${s.request.fieldGoalYards} yards`] : []), WORD[o.confidence], ...o.factors.map(sized), "Why", "Esc", "Close"];
      let left = text;
      for (const t of known.filter((x) => x !== "").sort((a, b) => b.length - a.length)) left = left.split(t).join("");
      // What stays is each tab's key.
      expect(left.replace(/[\s.,]/g, ""), at).toBe(picksOf(s).length > 1 ? picksOf(s).map((_p, i) => i + 1).join("") : "");
    });
    expect(clocks).toBeGreaterThan(0);
  });

  it("FS6: the share and the points are on fourth down's sheet as shipped, and never on Home", async () => {
    const seen = { share: 0, points: 0 };
    for (const s of scenes.filter((x) => kicks(x) || x.advice.clock !== null)) {
      const r = await home(s);
      const bare = (): void => {
        for (const e of r.panel()) for (const t of [e.textContent, ...e.attrs.values()]) expect(t).not.toMatch(/%|expected points/i);
      };
      bare();
      r.key("w");
      picksOf(s).forEach((_p, i) => {
        r.key(String(i + 1));
        const t = r.open().textContent;
        if (/\d%/.test(t)) seen.share++;
        if (/expected points/.test(t)) seen.points++;
        bare();
      });
      r.key("w");
      bare();
    }
    expect(seen.share).toBeGreaterThan(20);
    expect(seen.points).toBeGreaterThan(10);
  });

  it("holds no contribution, score, option share or believed share, in its words or its attributes", async () => {
    const n = await eachSheet(({ sheet, at }) => {
      for (const e of [sheet, ...sheet.all()]) expect([...e.attrs.keys()].filter((k) => k.startsWith("data-")), at).toEqual([]);
      for (const a of attributes(sheet)) expect(a, at).not.toMatch(/[\d%]\.?\d|%|score|contribution|share|believed/i);
      expect(sheet.textContent, at).not.toMatch(/\d\.\d{3,}|\bscore\b|contribution|believed|undefined|null|NaN|\{/i);
    });
    expect(n).toBeGreaterThan(300);
    // The same sheet whatever those numbers are, as long as the sign and the step stay.
    for (const s of [three("offenseCall"), three("defenseCall"), fourth()]) {
      const odd = <T extends Option>(o: T): T => ({ ...o, score: 88.125, share: 0.4321, factors: o.factors.map((f) => ({ ...f, contribution: Math.sign(f.contribution) * 7.777 })) });
      const other = { ...s.advice, plays: s.advice.plays.map(odd), decision: s.advice.decision && { ...s.advice.decision, options: s.advice.decision.options.map(odd) } };
      const [a, b] = [(await home(s)).key("w").open(), (await home(s, other)).key("w").open()];
      expect(b.textContent).toBe(a.textContent);
      expect(attributes(b)).toEqual(attributes(a));
    }
  });

  it("FS-23: no gendered pronoun, and no sub, hurt or out without an availability factor", async () => {
    await eachSheet(({ sheet, o, at }) => {
      for (const t of [sheet.textContent, ...attributes(sheet)]) expect(t, at).not.toMatch(GENDERED);
      if (!o.factors.some((f) => f.id === "availability")) expect(rowsOf(sheet).map((x) => x.text).join(" "), at).not.toMatch(/\b(Sub|Hurt|Out|is out)\b/);
    });
    expect(warn.mock.calls.filter(([t]) => /Why sheet/.test(String(t)))).toEqual([]);
  });
});

describe("a factor whose sentence can't be shown", () => {
  it("keeps its row with the direction and size, and shows none of the sentence", async () => {
    const s = find((x) => x.advice.decision === null && x.advice.plays[0]?.factors.some((f) => f.template === "personnel.edge") === true);
    const [first, ...rest] = s.advice.plays as [Option, ...Option[]];
    const bad = { ...first, factors: first.factors.map((f) => (f.template === "personnel.edge" ? { ...f, parts: { ...f.parts, leader: { type: "player", id: "no-such-player", name: "Zed Nobody", number: 99 } } } : f)) } as Option;
    const r = (await home(s, { ...s.advice, plays: [bad, ...rest] })).key("w");
    const row = rowsOf(r.open()).find((x) => x.title === "Likely matchups");
    expect(row?.text.replace(/[\s.]/g, "")).toBe(sized(first.factors.find((f) => f.template === "personnel.edge") as FactorEntry).replace(/\s/g, ""));
    expect(r.open().textContent).not.toMatch(/Zed|#99|undefined/);
    expect(rowsOf(r.open())).toHaveLength(rowsOf((await home(s)).key("w").open()).length);
  });
});

describe("opening and turning", () => {
  it.each(["offenseCall", "defenseCall", "fourth down"] as const)("%s: opens on the highlighted pick, else pick 1, and a tab changes the sheet alone", async (kind) => {
    const s = kind === "fourth down" ? fourth() : three(kind);
    const want = picksOf(s).map((p, i) => `${i + 1} ${p.title}`);
    for (const k of ["4", "5", "T", "Esc", ...want.map((_t, i) => String(i + 1))]) {
      const r = (await home(s)).go(k);
      const under = r.under();
      r.key(k === "5" ? "W" : "w");
      const at = /^[123]$/.test(k) ? Number(k) - 1 : 0;
      expect([r.tab(), r.tabs().map((t) => t.textContent)], k).toEqual([want[at], want]);
      const n = want.length;
      for (const [key, to] of [["ArrowRight", (at + 1) % n], ["ArrowLeft", at], [String(n), n - 1], ["1", 0]] as const) {
        r.key(key);
        expect([r.tab(), r.title()], `${k} ${key}`).toEqual([want[to], why(picksOf(s)[to]?.title)]);
        expect(r.under()).toBe(under);
      }
      r.tabs()[n - 1]?.click();
      expect(r.tab()).toBe(want[n - 1]);
      expect(r.under()).toBe(under);
      // Closing leaves Home's highlight where it was, whichever tab showed.
      r.key("Escape");
      expect([r.sheet(), r.shown(), r.under()]).toEqual([null, k, under]);
    }
  });

  it("is a named dialog with named tabs, and one pick has none; 2 and 3 then do nothing", async () => {
    const s = three("offenseCall");
    const r = (await home(s)).key("w");
    expect([r.open().getAttribute("role"), r.open().getAttribute("aria-label")]).toEqual(["dialog", expect.stringMatching(/\w/)]);
    expect(r.open().all().filter((e) => ["tablist", "tabpanel"].includes(e.getAttribute("role") ?? "")).map((e) => e.getAttribute("role"))).toEqual(["tablist", "tabpanel"]);
    const one = (await home(s, { ...s.advice, plays: s.advice.plays.slice(0, 1) })).key("w");
    const [title, text] = [one.title(), one.open().textContent];
    expect(one.tabs()).toEqual([]);
    for (const k of ["2", "3", "ArrowLeft", "ArrowRight", "1"]) expect(one.key(k).open().textContent, k).toBe(text);
    expect(title).toBe(why(picksOf(s)[0]?.title));
    const two = (await home(s, { ...s.advice, plays: s.advice.plays.slice(0, 2) })).key("w");
    expect(two.key("3").tab()).toMatch(/^1 /);
    expect(two.key("ArrowLeft").tab()).toMatch(/^2 /);
  });

  it("W does nothing with no picks, on another screen, held down, or with Home off", async () => {
    for (const kind of ["offenseCall", "defenseCall"] as const) {
      const s = three(kind);
      const rigs: [string, Rig][] = [
        ["waiting", await new Rig(s.step).take(s.step)],
        ["null", await home(s, null)],
        ["no plays", await home(s, { ...s.advice, plays: [], decision: null })],
        ["All calls", (await home(s)).key("4")],
        ["paused", (await home(s)).key("Escape")],
        ["off", await (await new Rig(s.step, false).take(s.step)).advise(s)],
      ];
      for (const [name, r] of rigs) {
        const under = r.under();
        for (const k of ["w", "W"]) expect([r.key(k).sheet(), r.under()], name).toEqual([null, under]);
        // The pause menu covers Home: its Why control is under it.
        if (name !== "paused") expect(r.panel().filter((e) => e.getAttribute("aria-keyshortcuts") === "W"), name).toEqual([]);
      }
      const held = await home(s);
      expect(held.key("w", true).sheet()).toBeNull();
      // Held W opens it once and doesn't flicker it shut.
      expect(held.key("w").key("w", true).key("w", true).sheet()).not.toBeNull();
    }
    const kickoff = steps.find((x) => x.request?.kind === "kickoff") as Step;
    expect((await new Rig(kickoff).take(kickoff)).key("w").sheet()).toBeNull();
  });
});

describe("while it is open", () => {
  it("no game key and no way to answer reaches the game; only 1 to 3, the arrows, W and Esc do anything", async () => {
    const keys = [..."4567tTaAdDlLmMrRpPsSqQvVcCxz,.<>[]-=/? ", "Enter", "Backspace", "Tab", "Delete", "F1", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End"];
    for (const s of [three("offenseCall"), three("defenseCall"), fourth()]) {
      const r = (await home(s)).go("1");
      const under = r.under();
      const sheet = r.key("w").open();
      const text = sheet.textContent;
      for (const k of keys)
        for (const repeat of [false, true]) {
          r.key(k, repeat);
          expect([r.sheet() === sheet, r.under()], `${k} ${repeat}`).toEqual([true, under]);
        }
      for (const row of r.rows()) r.h.call("pick", row.key);
      expect([r.open().textContent, r.under()]).toEqual([text, under]);
      // None of its own buttons answers either.
      for (const b of r.tabs()) b.click();
      expect(r.under()).toBe(under);
      expect(r.sent.filter((m) => m.t === "answer" || m.t === "autoAnswer")).toEqual([]);
      // Closed, the same keys work again.
      r.key("w").key("Enter");
      expect(r.sent.filter((m) => m.t === "answer").map((m) => (m as { answer: { path: readonly string[] } }).answer.path)).toEqual([picksOf(s)[0]?.o.path]);
    }
  });

  it("W, Esc and Close each close it and stop there: no pause menu, nothing sent", async () => {
    for (const close of [(r: Rig) => r.key("w"), (r: Rig) => r.key("W"), (r: Rig) => r.key("Escape"), (r: Rig) => r.open().all().find((e) => e.tagName === "button" && /Close/.test(e.textContent))?.click(), (r: Rig) => r.h.call("systemEscape")]) {
      const r = (await home(three("defenseCall"))).go("2");
      const under = r.under();
      r.key("w");
      close(r);
      expect([r.sheet(), r.under()]).toEqual([null, under]);
      expect(r.key("w").tab()).toMatch(/^2 /);
    }
  });

  it("closes on a new snap, on fresh picks for the same snap, and on leaving the game; stays through a redraw", async () => {
    const s = three("offenseCall");
    const next = steps[steps.indexOf(s.step) + 1] as Step;
    const r = (await home(s)).key("w").key("2");
    const sheet = r.open();
    r.h.call("adviceChanged");
    expect([r.sheet() === sheet, r.tab()[0]]).toEqual([true, "2"]);

    await r.take(next);
    expect(r.sheet()).toBeNull();

    const again = (await home(s)).key("w");
    again.h.call("askAdvice", again.h.app["game"], true);
    await again.advise(s, { ...s.advice, plays: [...s.advice.plays].reverse() });
    expect(again.sheet()).toBeNull();
    // It opens on the new ones.
    expect(again.key("w").title()).toBe(why(picksOf(s)[2]?.title));

    again.h.app["game"] = null as never;
    expect(again.sheet()).toBeNull();
  });
});
