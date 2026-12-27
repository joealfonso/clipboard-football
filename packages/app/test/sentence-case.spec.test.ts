// Sentences are not in caps: independent tests of the rule in DESIGN.md (Typography) and the note above
// section 8 of docs/specs/m2-game-day-ui.md. Short labels and headlines keep display type's caps; text that
// ends in . ? or !, or runs seven words or more, never has them.

import { beforeAll, describe, expect, it } from "vitest";
import { isSentence } from "../src/ui/text";
import { type App, backUp, confirm, DESKTOP, gameDay, nothingHere, type Stage, stageCascade, styles } from "./backup-stage-support";
import type * as Cascade from "./css-cascade";
import type { FakeEl } from "./fake-dom";

describe("isSentence", () => {
  it.each(["Run it.", "Replace it?", "Touchdown!", "No.", "Go for it on fourth and one", "one two three four five six seven", "  Run it.  ", "Run it.\n"])("%j is one", (t) => {
    expect(isSentence(t)).toBe(true);
  });
  it.each(["", "   ", "Back", "Back up to a file", "Replace with the backup", "Save and exit to main menu", "Same call: Under center, Play action pass", "Go for two, Under center, Inside run", "one two three four five six", "  one   two  three \n four five six  ", "St. Louis at home", "Week 3: 2 to go", "What now? Punt", "Score! Now kick", "3rd & 7", "9 yard gain,"])("%j is not", (t) => {
    expect(isSentence(t)).toBe(false);
  });
});

const h1 = (a: App): FakeEl => a.menu.querySelector("h1") as FakeEl;

describe("the class `sentence`, as the App sets it", () => {
  it.each<Stage>([...DESKTOP, "phone"])("%s: on Load confirm's title, with or without a franchise here, not on Back up's", async (stage) => {
    const got = [];
    for (const open of [confirm, nothingHere, backUp]) {
      const t = h1(await open(stage));
      got.push([t.textContent.endsWith("franchise?"), t.has("sentence")]);
    }
    expect(got).toEqual([[true, true], [true, true], [false, false]]);
  });

  it("a list of commands: one sentence puts it on the whole list, none leaves it off", async () => {
    const a = await confirm("wide");
    const list = (...labels: string[]): string[] => a.hh.call<FakeEl>("rowsGroup", "Rows", labels.map((label, i) => ({ key: String(i + 1), label, on: true }))).classes;
    expect(list("Punt", "Save and exit to main menu")).toEqual(["rows"]);
    expect(list("Formation", "Same call: Under center, Play action pass", "Earlier call: Shotgun, Play action deep shot")).toEqual(["rows"]);
    expect(list("Punt", "Go for it on fourth and one", "Kick")).toEqual(["rows", "sentence"]);
    expect(a.menu.querySelector(".rows")?.classes, "Load confirm's commands are short").toEqual(["rows"]);
  });

  it("the penalty choices, always, however short", async () => {
    const a = await confirm("wide");
    const on = (screen: string): boolean => a.hh.call<FakeEl>("rowsGroup", "Rows", [{ key: "1", label: "Decline: 3rd & 9 at OPP 12", on: true }], { screens: [screen] }).has("sentence");
    expect([on("penalty"), on("root")]).toEqual([true, false]);
  });

  it("a call in the matchup rail: on one that reads as a sentence, never on a name built from parts", async () => {
    const a = await confirm("wide");
    const human = a.hh.game["human"] as "home" | "away";
    const other = human === "home" ? "away" : "home";
    const calls = (mine: string, theirs: string): unknown[] => {
      const r = { phase: "snap", possession: human, calls: [{ team: human, mark: "O", text: `You: ${mine}.` }, { team: other, mark: "X", text: `They: ${theirs}.` }] };
      return a.hh.call<FakeEl>("matchupRail", a.hh.game, r, null).querySelectorAll(".matchup-call").map((e) => [e.textContent, e.has("sentence")]);
    };
    // Its own period is dropped, so a short call isn't a sentence for having had one.
    expect(calls("Nickel, two deep, send both the linebackers", "Send both of the linebackers up the middle")).toEqual([["Nickel, two deep, send both the linebackers", false], ["Send both of the linebackers up the middle", true]]);
  });
});

describe("the CSS", () => {
  let c: typeof Cascade;
  const env = { width: 1440, height: 900 };
  beforeAll(async () => {
    c = await stageCascade();
  });
  type Part = readonly [string, ...string[]];
  /** What `text-transform` comes to on the last of `parts` (it inherits). */
  const caps = (stage: Stage, ...parts: Part[]): string => {
    const html = c.el("html", stage === "phone" ? ["layout-stacked"] : [], null, {}, stage === "phone" ? {} : { "data-stage": stage, "data-staged": "yes" });
    let e: Cascade.El | null = parts.reduce<Cascade.El>((p, [tag, ...classes]) => c.el(tag, classes, p), html);
    for (; e !== null; e = e.parent) {
      const v = c.declaredValue(e, "text-transform", env);
      if (v !== null && v !== "inherit") return v;
    }
    return "none";
  };
  const STAGES = [...DESKTOP, "phone"] as const;
  const split: Part[] = [["section", "main-menu"], ["div", "menu-frame", "stage-frame", "split"]];

  it.each<[string, readonly Stage[], (cls: string[]) => Part[]]>([
    ["a stage title", DESKTOP, (s) => [...split, ["header", "sf-head"], ["div", "sf-block"], ["h1", "sf-title", ...s]]],
    ["a menu title", ["phone"], (s) => [["section", "main-menu"], ["div", "menu-frame", "narrow"], ["h1", "menu-title", ...s]]],
    ["a panel title", ["phone"], (s) => [["aside", "panel"], ["h1", ...s]]],
    ["a command", DESKTOP, (s) => [...split, ["div", "sf-dock"], ["div", "rows", ...s], ["button", "row"], ["span", "label"]]],
    ["a call in the rail", ["wide"], (s) => [["div", "rail"], ["section", "slab", "matchup-side", "offense"], ["p", "matchup-call", ...s]]],
  ])("%s: caps when short, none with the class", (_what, stages, parts) => {
    for (const stage of stages) expect([stage, caps(stage, ...parts([])), caps(stage, ...parts(["sentence"]))]).toEqual([stage, "uppercase", "none"]);
  });

  it("why a play card is off is never in caps, under a label that is", () => {
    const label: Part[] = [["div", "cards"], ["button", "play-card", "off"], ["span", "play-card-label"]];
    for (const stage of DESKTOP) expect([caps(stage, ...label), caps(stage, ...label, ["span", "play-card-why"])]).toEqual(["uppercase", "none"]);
  });

  it("a sentence title has line height 0.95 on the stage", () => {
    for (const stage of DESKTOP) {
      const html = c.el("html", [], null, {}, { "data-stage": stage, "data-staged": "yes" });
      expect(c.declaredValue(c.el("h1", ["sf-title", "sentence"], html), "line-height", env)).toBe("0.95");
    }
  });

  it.each<[string, Part[]]>([
    ["the short result in the rail", [["div", "rail"], ["section", "rail-play"], ["p", "result-short"]]],
    ["in the report", [["aside", "panel"], ["div", "report"], ["p", "result-short"]]],
    ["in the call screen's left column", [["aside", "panel"], ["div", "call-left"], ["p", "result-short"]]],
    ["on a phone's last play line", [["button", "phone-last"], ["p", "result-short"]]],
    ["in a drive summary", [["section", "drive-summary"], ["p", "result-short"]]],
    ["the hub's place line", [["div", "stage-frame", "hero"], ["div", "sf-body"], ["p", "hub-place"]]],
    ["the countdown on Your guy", [["div", "menu-frame", "narrow"], ["p", "guy-countdown"]]],
  ])("never in caps: %s", (_what, parts) => {
    for (const stage of STAGES) expect([stage, caps(stage, ...parts)]).toEqual([stage, "none"]);
  });

  it("no rule anywhere sets those three in caps", () => {
    const rules = [...`${styles}\n${gameDay}`.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)];
    const mine = rules.filter((r) => /\.(result-short|hub-place|guy-countdown)\b/.test(r[1] as string));
    expect(mine.length).toBeGreaterThan(5);
    expect(mine.filter((r) => /text-transform:\s*(uppercase|capitalize)/.test(r[2] as string)).map((r) => r[1])).toEqual([]);
  });
});
