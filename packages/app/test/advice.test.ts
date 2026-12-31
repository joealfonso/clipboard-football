// The app's own words for the coordinators' reasons (docs/specs/m3-calling-screen-playbook-and-routes.md,
// first slice, step 1): FS-7, FS-8, FS-16, FS-22 and FS-23. The games here are a slice; the 200 are in
// test/recommend/home.heavy.test.ts.

import { describe, expect, it, vi } from "vitest";
import type { ReasonPart, ReasonTemplate, ReasonText } from "@clipboard-football/shared";
import { REASON_TEMPLATES } from "@clipboard-football/shared";
import { renderReason } from "@clipboard-football/sim";
import { uiDataOf } from "../src/engine/session";
import { fullReason, HOME_TEMPLATES, homeReason, reasonProblem, shareWord, type ReasonFacts } from "../src/ui/advice";
import { advisedData, advisedReasons, factsOf, GENDERED, reasonsOf, walkAdvised } from "./advice-support";
import { prepared } from "./support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const reasons = advisedReasons();
const TEMPLATES = Object.keys(REASON_TEMPLATES) as ReasonTemplate[];
const BANNED = /%|expected points|\byards?\b/i;

const man = { side: "mine", id: "p1", name: "Ray Fox", number: 7, position: "QB" } as const;
const foe = { side: "theirs", id: "p2", name: "Al Reed", number: 90, position: "DL" } as const;
/** Every part type, with the values where its text changes. */
const PARTS: readonly ReasonPart[] = [
  { type: "label", id: "punt", label: "a punt" },
  { type: "player", player: man },
  { type: "rating", player: foe, rating: "passRush", label: "pass rush", value: 88 },
  ...([["OL"], ["CB", "S"], ["DL", "LB", "S"]] as const).map((positions) => ({ type: "positions" as const, side: "theirs" as const, positions })),
  { type: "count", value: 9 },
  { type: "about", value: 4.5 },
  ...[0, 0.001, 0.004, 0.0999, 0.1, 0.35, 0.65, 0.875, 0.9, 0.996, 1].map((value) => ({ type: "share" as const, value })),
  ...[-1.234, -0.01, 0.01, 0.5].map((points) => ({ type: "gap" as const, points, than: "punt", label: "a punt" })),
  ...[0, 9, 60, 725].map((seconds) => ({ type: "clock" as const, seconds })),
  ...[-7, 0, 3].map((value) => ({ type: "margin" as const, value })),
];

const text = (template: ReasonTemplate, part: ReasonPart): ReasonText => ({ template, parts: Object.fromEntries(REASON_TEMPLATES[template].map((n) => [n, part])) });

/** A reason with the parts the recommender really binds to each name. */
function real(template: ReasonTemplate, share = 0.2, points = 0.4): ReasonText {
  const label = (label: string): ReasonPart => ({ type: "label", id: label, label });
  const parts: Record<string, ReasonPart> = {
    share: { type: "share", value: share },
    gap: { type: "gap", points, than: "punt", label: "a punt" },
    rival: label("a punt"),
    coach: label("D. Marsh"),
    lean: label("is aggressive on 4th down"),
    margin: { type: "margin", value: -2 },
    clock: { type: "clock", seconds: 70 },
  };
  return { template, parts: Object.fromEntries(REASON_TEMPLATES[template].map((n) => [n, parts[n] ?? label("x")])) };
}
const home = (t: ReasonTemplate, share?: number, points?: number): string => homeReason(real(t, share, points), reasons);

describe("FS-8: the app's full sentence is the sim's", () => {
  it("for every template and every part type", () => {
    let n = 0;
    for (const t of TEMPLATES)
      for (const p of PARTS) {
        expect(fullReason(text(t, p), reasons)).toBe(renderReason(text(t, p), reasons));
        n++;
      }
    expect(new Set(PARTS.map((p) => p.type)).size).toBe(10);
    expect(n).toBe(TEMPLATES.length * PARTS.length);
  });

  it("a missing part throws, as the sim's does", () => {
    const bad: ReasonText = { template: "situation.other", parts: {} };
    expect(() => renderReason(bad, reasons)).toThrow(RangeError);
    expect(() => fullReason(bad, reasons)).toThrow(RangeError);
    expect(() => homeReason(bad, reasons)).toThrow(RangeError);
  });
});

describe("FS-7: Home's words", () => {
  it("the share words change at exactly 0.90, 0.65, 0.35 and 0.10", () => {
    const below = (x: number): number => x - 1e-12;
    expect([1, 0.9, below(0.9), 0.65, below(0.65), 0.35, below(0.35), 0.1, below(0.1), 0].map(shareWord)).toEqual([
      "nearly always", "nearly always", "usually", "usually", "often", "often", "sometimes", "sometimes", "rarely", "rarely",
    ]);
  });

  it("no template shows a percentage, expected points or yards", () => {
    for (const t of TEMPLATES) for (const p of PARTS) expect(homeReason(text(t, p), reasons)).not.toMatch(BANNED);
  });

  it("reads as the spec's table", () => {
    expect(home("decision.common", 0.7)).toBe("Coaches usually do this here.");
    expect(home("decision.only", 0.7)).toBe("Coaches usually do this here.");
    expect(home("decision.value")).toBe("Worth more than a punt. Coaches sometimes do this here.");
    expect(home("decision.value", 0.2, -0.4)).toBe("Worth less than a punt. Coaches sometimes do this here.");
    expect(home("decision.style")).toBe("D. Marsh is aggressive on 4th down. Coaches sometimes do this here.");
    expect(home("decision.chart", 0.7)).toBe("The late-game chart says so, down 2 with 1:10 left in the game. Coaches usually do this here.");
    expect(home("decision.commonEven")).toBe("Coaches sometimes do this here. Worth about the same as a punt.");
    expect(home("decision.valueEven")).toBe("Worth about the same as a punt. Coaches sometimes do this here.");
    expect(home("decision.styleEven")).toBe("D. Marsh is aggressive on 4th down. Coaches sometimes do this here. Worth about the same as a punt.");
    expect(home("decision.chartEven", 0.7)).toBe("The late-game chart says so, down 2 with 1:10 left in the game. Coaches usually do this here. Worth about the same as a punt.");
    expect(home("clock.kneelShare", 0.95)).toBe("Coaches nearly always kneel here.");
    expect(home("clock.spike", 0.7)).toBe("The clock is running. Coaches usually spike it here.");
    expect(home("clock.timeout", 0.7)).toBe("Coaches usually take a timeout here.");
  });

  it("every other template is the shipped sentence, and every one that quotes a share or a gap has Home words", () => {
    for (const t of TEMPLATES) {
      const quotes = REASON_TEMPLATES[t].some((n) => ["share", "gap"].includes(n));
      expect(t in HOME_TEMPLATES, t).toBe(quotes);
      if (!quotes) expect(home(t)).toBe(fullReason(real(t), reasons));
    }
  });
});

describe("the part checks", () => {
  const facts: ReasonFacts = { reasons, rosters: { mine: [man], theirs: [foe] }, coach: { name: "D. Marsh" } };
  const star = (player: typeof man | typeof foe | object): ReasonText => ({ template: "personnel.standout", parts: { star: { type: "rating", player: { ...man, ...player }, rating: "speed", label: "speed", value: 90 } } });

  it("a man on his own roster passes; a stranger, the wrong side, name or number doesn't", () => {
    expect(reasonProblem(star(man), facts)).toBeNull();
    expect(reasonProblem(star(foe), facts)).toBeNull();
    for (const p of [{ id: "p9" }, { side: "theirs" }, { name: "Ray Box" }, { number: 8 }]) expect(reasonProblem(star(p), facts)).toMatch(/isn't on that roster/);
    expect(reasonProblem({ template: "availability.replaced", parts: { out: { type: "player", player: man }, in: { type: "player", player: { ...man, id: "p9" } } } }, facts)).toMatch(/isn't on that roster/);
  });

  it("a part that is there but can't be said doesn't pass, whatever its kind", () => {
    const cases: readonly (readonly [string, object | null])[] = [
      ["null", null],
      ["no type", {}],
      ["unknown type", { type: "mystery", value: 3 }],
      ["empty label", { type: "label", id: "x", label: "" }],
      ["blank label", { type: "label", id: "x", label: "  " }],
      ["no position", { type: "positions", side: "mine", positions: [] }],
      ["unknown position", { type: "positions", side: "mine", positions: ["QB", "XX"] }],
      ["unknown side", { type: "positions", side: "ours", positions: ["QB"] }],
      ["rating with no label", { type: "rating", player: man, rating: "speed", label: "", value: 90 }],
      ["rating with no value", { type: "rating", player: man, rating: "speed", label: "speed" }],
      ["gap with no label", { type: "gap", points: 0.2, than: "punt", label: "" }],
      ["gap with no points", { type: "gap", than: "punt", label: "a punt" }],
      ["clock with no seconds", { type: "clock" }],
      ...(["count", "about", "share", "margin"] as const).flatMap((type): [string, object][] => [[`${type} with no value`, { type }], [`${type} NaN`, { type, value: Number.NaN }]]),
    ];
    for (const [what, top] of cases) expect(reasonProblem({ template: "situation.other", parts: { top: top as ReasonPart } }, facts), what).toBe("{top} can't be read");
  });

  it.each([
    ["a player part with no player", "availability.replaced", { out: { type: "player" }, in: { type: "player", player: man } }, "{out} can't be read"],
    ["a player with an unknown side", "availability.replaced", { out: { type: "player", player: { ...man, side: "ours" } }, in: { type: "player", player: man } }, "{out} can't be read"],
    ["a rating part with no player", "personnel.standout", { star: { type: "rating", rating: "speed", label: "speed", value: 90 } }, "{star} can't be read"],
    ["a rating for a player with an unknown side", "personnel.standout", { star: { type: "rating", player: { ...man, side: "ours" }, rating: "speed", label: "speed", value: 90 } }, "{star} can't be read"],
    ["no parts at all", "personnel.standout", undefined, "personnel.standout has nothing for {star}"],
  ] as const)("%s is a problem, not an error", (_what, template, parts, problem) => {
    expect(reasonProblem({ template, ...(parts === undefined ? {} : { parts }) } as unknown as ReasonText, facts)).toBe(problem);
  });

  it("a missing part, an unknown template and another coordinator's name don't pass", () => {
    expect(reasonProblem({ template: "situation.other", parts: {} }, facts)).toMatch(/nothing for \{top\}/);
    expect(reasonProblem({ template: "no.such" as ReasonTemplate, parts: {} }, facts)).toMatch(/no template/);
    expect(reasonProblem(real("coachStyle.lean"), facts)).toBeNull();
    expect(reasonProblem(real("coachStyle.lean"), { ...facts, coach: { name: "A. Other" } })).toMatch(/isn't the coordinator/);
  });
});

describe("FS-23: no gendered pronoun", () => {
  it("in any template, any word or any of Home's own sentences", () => {
    const words = JSON.stringify([reasons.templates, reasons.words, HOME_TEMPLATES]);
    expect(words).not.toMatch(GENDERED);
    for (const t of TEMPLATES) for (const s of [home(t), fullReason(real(t), reasons)]) expect(s).not.toMatch(GENDERED);
  });
});

describe("over real games", () => {
  it.each([[true], [false]])("styles %s: every reason passes its check, equals the sim's sentence and shows no number on Home", (styles) => {
    let [seen, theirs] = [0, 0];
    for (const [seed, human] of [[21, "home"], [22, "away"], [23, "home"]] as const)
      walkAdvised(seed, human, (a) => {
        const r = a.recommendation;
        if (r === null) return;
        for (const reason of reasonsOf(r)) {
          expect(reasonProblem(reason, factsOf(a, r))).toBeNull();
          const [full, short] = [fullReason(reason, reasons), homeReason(reason, reasons)];
          expect(full).toBe(renderReason(reason, reasons));
          expect(short).not.toMatch(BANNED);
          if (/their coordinator/i.test(`${full} ${short}`)) theirs++;
          seen++;
        }
      }, styles);
    expect(seen).toBeGreaterThan(1000);
    // FS-16: with styles off nothing mentions the other team's coordinator. With them on, something does.
    if (styles) expect(theirs).toBeGreaterThan(0);
    else expect(theirs).toBe(0);
  });
});

describe("UiData.reasons", () => {
  it("is on `ready` when the advice files loaded, and absent when they didn't", () => {
    expect(uiDataOf(advisedData(), null).reasons).toEqual(reasons);
    expect("reasons" in uiDataOf(prepared(), null)).toBe(false);
  });
});
