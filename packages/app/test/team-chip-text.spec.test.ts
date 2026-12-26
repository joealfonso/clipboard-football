// text.teamChip, from DESIGN.md (HUD > Report text). Gaps left by team-chip-text.test.ts: the
// styling bullets (read from styles.css), color from matchupSlots for every pair, ring per tier,
// scope (Last play card only), not a control, and no private-use marker ever reaching a user-visible string.

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it } from "vitest";
import type { GameEvent, PlayEvent, Team } from "../src/engine/types";
import { callsLine, eventLine, eventLineRefs, nextText, penaltyText, playerRef, playResultRefs, playResultText, playText, playTextRefs, plainText, requestEventLine, resultHead, resultHeadRefs, resultLine, textSegs, type RefText } from "../src/ui/text";
import { detailSheet } from "../src/ui/details";
import { CHIP_RING, COLOR, matchupInk, matchupSlots, SWATCHES, TEAM_OUTLINE, TEAM_SLOTS } from "../src/ui/tokens";
import { appHarness, appLabels, FakeEl, installFakeDom } from "./fake-dom";
import { ctxOf, simGames } from "./sim-games";

const PUA = /[-]/;
const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, "../src/styles.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

/** The declarations of every rule whose selector list includes exactly `sel`. */
function decls(sel: string, source = css): string {
  let out = "";
  for (const m of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((m[1] as string).split(",").some((x) => x.trim() === sel)) out += `${m[2]};`;
  }
  return out;
}
/** The stylesheet without its @media blocks. */
const topLevel = css.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
const prop = (d: string, p: string): string | undefined => new RegExp(`(?:^|;)\\s*${p}\\s*:\\s*([^;]+)`).exec(d)?.[1]?.trim();

describe("text.teamChip styling (styles.css)", () => {
  const base = decls(".team-chip", topLevel);
  it("is flat: no gradient, shadow, filter, opacity or alpha on the fill, and the fill is inline from the slot (none in CSS)", () => {
    expect(base).not.toBe("");
    expect(base).not.toMatch(/gradient/);
    expect(base).not.toMatch(/text-shadow/);
    expect(base).not.toMatch(/filter|opacity/);
    expect(prop(base, "background")).toBeUndefined();
    expect(prop(base, "background-color")).toBeUndefined();
  });
  it("radius.sm, no vertical padding, 0.25em at the sides", () => {
    expect(prop(base, "border-radius")).toBe("var(--radius-sm)");
    expect(css).toMatch(/--radius-sm:\s*6px/);
    const pad = prop(base, "padding") ?? "";
    expect(pad.split(/\s+/).map((x) => x.trim())).toEqual(["0", "0.25em"]);
    expect(prop(base, "padding-top") ?? "0").toMatch(/^0/);
    expect(prop(base, "padding-bottom") ?? "0").toMatch(/^0/);
  });
  it("keeps the line's own type: no font, size or weight override; same line height (normal or at most the content box)", () => {
    for (const p of ["font", "font-size", "font-weight", "font-family", "text-transform", "letter-spacing", "margin", "margin-top", "margin-bottom", "border", "vertical-align"]) expect(prop(base, p), p).toBeUndefined();
    const lh = prop(base, "line-height");
    expect(lh === "normal" || (lh !== undefined && Number.parseFloat(lh) <= 1.21)).toBe(true);
  });
  it("never breaks across lines, and never overflows its line", () => {
    const ws = prop(base, "white-space");
    const display = prop(base, "display");
    // nowrap, or an inline-block (an unbreakable box) capped at its line's width so it wraps inside only when wider than the whole line.
    expect(ws === "nowrap" || display === "inline-block").toBe(true);
    if (ws !== "nowrap") expect(prop(base, "max-width")).toBe("100%");
  });
  it("the ring is the tier's inset 1 px, from CHIP_RING", () => {
    expect(prop(base, "box-shadow")).toBe(`inset 0 0 0 1px ${CHIP_RING.light}`);
    expect(prop(decls(".team-chip.dark", topLevel), "box-shadow")).toBe(`inset 0 0 0 1px ${CHIP_RING.dark}`);
  });
  it("not a control: no hover, focus, active, cursor, transition or animation", () => {
    expect(css).not.toMatch(/\.team-chip[^{]*:(hover|focus|active|focus-visible|focus-within)/);
    expect(base).not.toMatch(/cursor|transition|animation|transform|pointer-events/);
    expect(decls(".team-chip.dark", topLevel)).not.toMatch(/cursor|transition|animation|transform/);
  });
  it("forced-colors: active drops the fill, the ring and the colors", () => {
    const block = /@media\s*\(forced-colors:\s*active\)\s*\{([\s\S]*?\n\})/.exec(css)?.[1] ?? "";
    expect(block).toMatch(/\.team-chip/);
    const d = decls(".team-chip", block);
    expect(d).toMatch(/background:\s*none\s*!important/);
    expect(d).toMatch(/color:\s*inherit\s*!important/);
    expect(prop(d, "box-shadow")).toBe("none");
    // The dark tier's ring is a more specific selector (.team-chip.dark), so the drop must beat it:
    // either the same selector in the block, or !important.
    const dropsDark = /box-shadow:\s*none\s*!important/.test(d) || prop(decls(".team-chip.dark", block), "box-shadow") === "none";
    expect(dropsDark, "forced-colors drops the dark tier's ring too").toBe(true);
  });
});

describe("text.teamChip: the inside and outside of a chip, over simulated games", () => {
  it("a player chip is the number and name only; a nickname chip is the nickname only; grammar stays outside", { timeout: 300_000 }, () => {
    const labels = appLabels();
    let players = 0;
    let nicks = 0;
    for (const g of simGames(4)) {
      const c = ctxOf(g, labels);
      const nickSet = new Set([c.teams.home.nickname, c.teams.away.nickname]);
      const texts: RefText[] = [];
      for (const e of g.events) {
        const t = e.t === "play" ? playResultRefs(e, c) : eventLineRefs(e, c);
        if (t !== null) texts.push(t);
        if (e.t === "play") texts.push(resultHeadRefs(e, c));
      }
      for (const t of texts) {
        const segs = textSegs(t);
        segs.forEach((s, i) => {
          if (s.team === undefined) return;
          expect(s.text, "no outer space").toBe(s.text.trim());
          expect(s.text).not.toMatch(/^(the|The)\s|[()]|'s$|'$|[.,;:]$/);
          if (nickSet.has(s.text)) {
            nicks++;
            expect(s.text).toBe(c.teams[s.team].nickname);
          } else {
            players++;
            expect(s.text).toMatch(/^#\d+ \S/);
          }
          // a chip never touches another chip with nothing between (each reference is its own span with words between)
          expect(segs[i + 1]?.team === undefined || (segs[i + 1]?.text ?? "") !== "").toBe(true);
        });
      }
    }
    expect(players).toBeGreaterThan(100);
    expect(nicks).toBeGreaterThan(0);
  });

  it("every chip's team is the team of the pool its player is in (never the team with the ball by default)", { timeout: 300_000 }, () => {
    const labels = appLabels();
    let defenseChips = 0;
    for (const g of simGames(4)) {
      const c = ctxOf(g, labels);
      const poolOf = new Map<string, Team>();
      for (const team of ["home", "away"] as const) for (const p of g.matchup[team].pool.players) poolOf.set(playerRef(p.id, c) ?? "", team);
      for (const ev of g.plays) {
        for (const s of textSegs(playResultRefs(ev, c))) {
          if (s.team === undefined || !s.text.startsWith("#")) continue;
          expect(poolOf.get(s.text), s.text).toBe(s.team);
          if (s.team !== ev.before.possession) defenseChips++;
        }
      }
    }
    expect(defenseChips).toBeGreaterThan(50);
  });
});

// C5 (Joseph 2026-12-13): the full card with its chips left the calling screen for D's sheet and the
// phone Last play sheet (fullLastPlayCard, FUN33); these tests now read it there.
describe("text.teamChip on the Last play card: color, scope, not a control", () => {
  beforeAll(() => installFakeDom(1280, 720));
  const labels = appLabels();
  const g = simGames(1)[0];
  if (g === undefined) throw new Error("no game");
  const c = ctxOf(g, labels);
  const withBoth = g.plays.find((p) => new Set(textSegs(playResultRefs(p, c)).filter((s) => s.team).map((s) => s.team)).size === 2);

  it("the fill and text color come from matchupSlots for all 64 slot pairs, including a home team moved off its own slot", () => {
    expect(withBoth).toBeDefined();
    const ev = withBoth as PlayEvent;
    let moved = 0;
    // A team of each slot: the color goes by nickname (docs/specs/m4-fixed-team-colors.md).
    const nicks = Array.from({ length: 8 }, (_, k) => Object.keys(TEAM_SLOTS).find((n) => TEAM_SLOTS[n] === k) ?? "");
    expect(nicks).not.toContain("");
    for (let a = 0; a < 8; a++)
      for (let hm = 0; hm < 8; hm++) {
        const m = { ...g.matchup, away: { ...g.matchup.away, nickname: nicks[a] as string }, home: { ...g.matchup.home, nickname: nicks[hm] as string } };
        const slots = matchupSlots(a, hm);
        if (slots.home !== hm) moved++;
        const h = appHarness({ matchup: m, human: g.human });
        h.call("setPlayText", h.game, ev);
        const card = h.call<FakeEl>("fullLastPlayCard", h.game);
        const want = textSegs(playResultRefs(ev, c)).filter((s) => s.team);
        const got = card.querySelectorAll(".team-chip");
        expect(got.length).toBe(want.length);
        got.forEach((el, i) => {
          const team = want[i]?.team as Team;
          const slot = slots[team];
          expect(el.style["background"]).toBe(SWATCHES[slot]);
          expect(el.style["color"]).toBe(TEAM_OUTLINE[slot]);
          // ring tier: the dark class exactly when the slot's outline is the light line color
          expect(el.has("dark"), `slot ${slot}`).toBe(TEAM_OUTLINE[slot] === COLOR.line);
          expect(el.classes.every((k) => k === "team-chip" || k === "dark")).toBe(true);
        });
      }
    expect(moved).toBeGreaterThan(0);
  });

  it("the fill is the opaque slot hex: no alpha, no gradient, no shadow inline", () => {
    const ev = withBoth as PlayEvent;
    const h = appHarness({ matchup: g.matchup, human: g.human });
    h.call("setPlayText", h.game, ev);
    const card = h.call<FakeEl>("fullLastPlayCard", h.game);
    for (const el of card.querySelectorAll(".team-chip")) {
      expect(el.style["background"]).toMatch(/^#[0-9A-Fa-f]{6}$/);
      expect(el.style["color"]).toMatch(/^#[0-9A-Fa-f]{6}$/);
      for (const k of ["boxShadow", "box-shadow", "textShadow", "opacity", "backgroundImage", "filter"]) expect(el.style[k]).toBeUndefined();
    }
  });

  it("a chip is a plain span with only its name: no tabindex, role, aria, title, listener, or child element", () => {
    const ev = withBoth as PlayEvent;
    const h = appHarness({ matchup: g.matchup, human: g.human });
    h.call("setPlayText", h.game, ev);
    const card = h.call<FakeEl>("fullLastPlayCard", h.game);
    const chipEls = card.querySelectorAll(".team-chip");
    expect(chipEls.length).toBeGreaterThan(0);
    for (const el of chipEls) {
      expect(el.tagName).toBe("span");
      expect([...el.attrs.keys()].sort()).toEqual(["class"]);
      expect(el.elements).toEqual([]);
      expect(el.listeners.size).toBe(0);
      expect(el.textContent).not.toBe("");
    }
  });

  it("chips are inside the card's result, event and before lines; a chip is never the whole sentence", () => {
    const ev = withBoth as PlayEvent;
    const prev = g.plays.filter((p) => p !== ev && textSegs(playResultRefs(p, c)).some((s) => s.team)).slice(0, 2);
    const h = appHarness({ matchup: g.matchup, human: g.human });
    h.call("setPlayText", h.game, ev);
    h.game["before"] = prev;
    const card = h.call<FakeEl>("fullLastPlayCard", h.game);
    const before = card.querySelectorAll(".event.before");
    expect(before.length).toBe(prev.length);
    before.forEach((p, i) => {
      expect(p.textContent).toBe(playResultText(prev[i] as PlayEvent, c));
      expect(p.querySelectorAll(".team-chip").map((e) => e.textContent)).toEqual(textSegs(playResultRefs(prev[i] as PlayEvent, c)).filter((s) => s.team).map((s) => s.text));
    });
    expect(card.textContent).not.toMatch(PUA);
  });

  it("the calls line, game log and details carry no chip and no marker", { timeout: 120_000 }, () => {
    const ev = withBoth as PlayEvent;
    const h = appHarness({ matchup: g.matchup, human: g.human, events: g.events as GameEvent[] });
    h.call("setPlayText", h.game, ev);
    const calls = callsLine(ev, c);
    expect(calls).not.toMatch(PUA);
    const logs = h.call<FakeEl[]>("gameLogBody", h.game);
    for (const l of logs) {
      expect(l.querySelectorAll(".team-chip")).toEqual([]);
      expect(l.textContent).not.toMatch(PUA);
      expect(l.querySelectorAll(".log-play .result").length).toBeGreaterThan(0);
    }
    const details = h.call<FakeEl[]>("detailsBody");
    for (const d of details) {
      expect(d.querySelectorAll(".team-chip")).toEqual([]);
      expect(d.textContent).not.toMatch(PUA);
    }
    // the log reads the same words as before the chips
    const log = logs[0] as FakeEl;
    const results = log.querySelectorAll(".log-play .result").map((e) => e.textContent);
    expect(results).toContain(playResultText(ev, c));
    const rendered = h.call<FakeEl>("fullLastPlayCard", h.game);
    expect(rendered.querySelector(".calls")).toBeNull();
  });
});

describe("text.teamChip: screen readers and copy read the same words, with no markers", () => {
  beforeAll(() => installFakeDom(1280, 720));
  it("the live region equals the old sentence: result, calls, event lines, why", { timeout: 120_000 }, () => {
    const labels = appLabels();
    const g = simGames(1)[0];
    if (g === undefined) throw new Error("no game");
    const c = ctxOf(g, labels);
    const ev = g.plays.find((p) => textSegs(playResultRefs(p, c)).some((s) => s.team)) as PlayEvent;
    const h = appHarness({ matchup: g.matchup, human: g.human });
    h.call("setPlayText", h.game, ev);
    const timeout = { t: "timeout", before: ev.before, team: ev.before.possession, side: "offense", left: 2 } as unknown as GameEvent;
    h.game["eventLines"] = [eventLineRefs(timeout, c)];
    h.call("announce", h.game);
    const live = (h.app["root"] as unknown as { live: FakeEl }).live.textContent;
    expect(live).not.toMatch(PUA);
    // C5 (FUN34): the live region starts with the short result and where things stand, not the sentence.
    const short = h.call<string | null>("shortOf", h.game, ev);
    expect(short).not.toBeNull();
    expect(live.startsWith(`${short} ${nextText(ev.after, c)}`)).toBe(true);
    expect(live).not.toContain(playResultText(ev, c));
    expect(live).toContain(eventLine(timeout, c) as string);
    expect(live).toContain(callsLine(ev, c));
    // and the card's own text, which the chips sit in, reads the same
    const card = h.call<FakeEl>("fullLastPlayCard", h.game);
    expect(card.textContent).not.toMatch(PUA);
    expect(card.textContent).toContain(playResultText(ev, c));
    expect(card.textContent).toContain(eventLine(timeout, c) as string);
  });

  it("every card chip adds no text beyond the sentence: the card's text is the sentence", { timeout: 120_000 }, () => {
    const labels = appLabels();
    const g = simGames(2)[1];
    if (g === undefined) throw new Error("no game");
    const c = ctxOf(g, labels);
    const h = appHarness({ matchup: g.matchup, human: g.human });
    for (const ev of g.plays.slice(0, 40)) {
      h.call("setPlayText", h.game, ev);
      const card = h.call<FakeEl>("fullLastPlayCard", h.game);
      expect(card.querySelector(".result")?.textContent).toBe(playResultText(ev, c));
      // C5 (FUN30): the calling screen's block is the short result alone, with no chip (was the compact card's first sentence).
      const block = h.call<FakeEl>("lastPlayBlock", h.game);
      expect(block.querySelector(".result-short")?.textContent).toBe(h.call<string | null>("shortOf", h.game, ev));
      expect(block.querySelectorAll(".team-chip")).toEqual([]);
    }
  });
});

describe("no private-use character reaches any user-visible string, over simulated games", () => {
  it("every plain builder, the detail sheet, the copy-details payload and each plain form of a marked text", { timeout: 300_000 }, () => {
    const labels = appLabels();
    let strings = 0;
    const ok = (s: string | null | undefined, what: string): void => {
      if (s === null || s === undefined) return;
      strings++;
      expect(PUA.test(s), `${what}: ${JSON.stringify(s)}`).toBe(false);
    };
    for (const g of simGames(5)) {
      const c = ctxOf(g, labels);
      const poolText = [c.teams.home.nickname, c.teams.away.nickname];
      poolText.forEach((s) => ok(s, "nickname"));
      for (const e of g.events) {
        ok(eventLine(e, c), "eventLine");
        if (e.t === "timeout" || e.t === "runoff" || e.t === "twoMinuteWarning" || e.t === "endPeriod") ok(requestEventLine(e, c), "requestEventLine");
        if (e.t !== "play") continue;
        ok(playText(e, c), "playText");
        ok(playResultText(e, c), "playResultText");
        ok(resultHead(e, c), "resultHead");
        ok(penaltyText(e, c), "penaltyText");
        ok(resultLine(e, c), "resultLine");
        ok(callsLine(e, c), "callsLine");
        ok(nextText(e.after, c), "nextText");
        ok(plainText(playTextRefs(e, c)), "plainText");
        const sheet = detailSheet(e, c);
        ok(sheet.headline, "details headline");
        for (const grp of sheet.groups) {
          ok(grp.title, "details title");
          grp.lines.forEach((l) => ok(l, "details line"));
        }
        ok(JSON.stringify({ seed: g.matchup.seed, event: e }), "copy details");
        // pieces: only a chip's own text is outside the plain string, and none has a marker
        for (const s of textSegs(playResultRefs(e, c))) ok(s.text, "segment");
      }
    }
    expect(strings).toBeGreaterThan(1000);
  });

  it("the whole rendered panel (full card, short block, game log, details) and the live region, one game", { timeout: 300_000 }, () => {
    installFakeDom(1280, 720);
    const g = simGames(1)[0];
    if (g === undefined) throw new Error("no game");
    const c = ctxOf(g, appLabels());
    const h = appHarness({ matchup: g.matchup, human: g.human, events: g.events as GameEvent[] });
    for (const ev of g.plays.slice(0, 80)) {
      h.call("setPlayText", h.game, ev);
      h.call("announce", h.game);
      expect((h.app["root"] as unknown as { live: FakeEl }).live.textContent).not.toMatch(PUA);
      expect(h.call<FakeEl>("fullLastPlayCard", h.game).textContent).not.toMatch(PUA);
      expect(h.call<FakeEl>("lastPlayBlock", h.game).textContent).not.toMatch(PUA);
    }
    for (const l of h.call<FakeEl[]>("gameLogBody", h.game)) expect(l.textContent).not.toMatch(PUA);
    for (const d of h.call<FakeEl[]>("detailsBody")) expect(d.textContent).not.toMatch(PUA);
    expect(matchupInk(0, 0).home.fill).toBeDefined();
    expect(c.players.size).toBeGreaterThan(0);
  });
});
