// The spec's Screens table (docs/specs/m2-close-and-back.md) as a player reaches each screen: where he
// starts, what he presses, and what is under it once it closes. close-back-button.spec.test.ts and
// close-back-leave-*.spec.test.ts walk it.

import { expect } from "vitest";
import type { FromWorker } from "../src/engine/protocol";
import { wrap } from "./backup-support";
import { at, DESKTOP, DRAFT, FINAL, GAME, HALFTIME, HUB, inSeason, MENU, OFFICE_HUB, PHONE, PLAYED, TOSS, type Browser, type Size, type Start } from "./close-back-support";
import { game } from "./auto-defense-support";

export interface Screen {
  /** The overlay's id, as the App names it. */
  readonly id: string;
  /** Which way in, where the table names more than one. */
  readonly from?: string;
  readonly start: Start;
  readonly open: (b: Browser) => Promise<void>;
  /** The screens open once Close, Esc or Back has closed it. */
  readonly to: string;
  /** Default: phone and desktop. */
  readonly only?: "phone" | "desktop";
}
/** A screen with no Close. `esc`: whether Esc does something there, and so whether its Esc row or button stays. */
export interface Bare extends Omit<Screen, "to"> {
  readonly esc: boolean;
}

const keys = (...ks: string[]) => (b: Browser): Promise<void> => b.key(...ks);
const from = (s: Start, ...ks: string[]): Start => ({ ...s, go: async (b) => { await s.go(b); await b.key(...ks); } });
const put = (o: Record<string, unknown>) => (b: Browser): Promise<void> => b.put(o);

/** A quick game's Pregame has no row to it now: the matchup comes as the worker sends it. */
const pregame = async (b: Browser): Promise<void> => {
  b.worker.post({ t: "matchup", matchup: (game(1).steps[0] as { matchup: unknown }).matchup } as FromWorker);
  await b.settle();
  await b.put({ id: "pregame" });
};
const PREGAME: Start = { go: pregame };
const DRAFT_MENU = from(DRAFT, "Escape");
const RECAP: Start = {
  ...DRAFT,
  go: async (b) => {
    await DRAFT.go(b);
    await b.key("Escape", "2", "1");
    await b.until("the recap", () => b.top.id === "draftRecap");
  },
};
const WEEK: Start = {
  ...HUB,
  go: async (b) => {
    await HUB.go(b);
    await b.key("2");
    await b.until("the week's results", () => b.top.id === "weekResults" && b.rows().some((r) => r.key === "Space" && r.el.getAttribute("aria-disabled") !== "true"));
  },
};
const TRADE: Start = from(HUB, "5", "Enter");
const GUY: Start = from(HUB, "6", "1");
const BROKEN: Start = { ...MENU, saves: () => ({ current: { no: "game" }, franchise: { writtenAt: "2026-12-26T14:30:00.000Z", save: { no: "franchise" } } }) };
const FRANCHISE: Start = { ...MENU, saves: inSeason };

export const YES: readonly Screen[] = [
  { id: "settings", from: "the main menu", start: MENU, open: keys("4"), to: "title" },
  { id: "settings", from: "Pause", start: from(GAME, "Escape"), open: keys("5"), to: "game > pause" },
  { id: "settings", from: "the Franchise menu", start: from(HUB, "Escape"), open: keys("1"), to: "title > hub > franchiseMenu" },
  { id: "settings", from: "the Draft menu", start: DRAFT_MENU, open: keys("4"), to: "title > draft > draftMenu" },
  { id: "controls", from: "the main menu", start: MENU, open: keys("5"), to: "title" },
  { id: "controls", from: "Pause", start: from(GAME, "Escape"), open: keys("6"), to: "game > pause" },
  { id: "controls", from: "the Franchise menu", start: from(HUB, "Escape"), open: keys("2"), to: "title > hub > franchiseMenu" },
  { id: "gamePace", from: "the main menu", start: from(MENU, "4"), open: keys("5"), to: "title > settings" },
  { id: "gamePace", from: "a game", start: from(GAME, "Escape", "5"), open: keys("5"), to: "game > pause > settings" },
  { id: "saveError", start: BROKEN, open: keys("2"), to: "title" },
  { id: "franchiseSaveError", start: BROKEN, open: keys("3"), to: "title" },
  { id: "franchiseRoute", start: MENU, open: put({ id: "franchiseRoute", phase: "season" }), to: "title" },
  { id: "franchise", start: FRANCHISE, open: keys("3"), to: "title" },
  { id: "franchiseNew", from: "the main menu", start: MENU, open: keys("3"), to: "title" },
  { id: "franchiseNew", from: "franchise entry", start: from(FRANCHISE, "3"), open: keys("2", "1"), to: "title > franchise" },
  { id: "franchiseTeam", start: from(MENU, "3"), open: keys("1", "ArrowDown", "ArrowDown"), to: "title > franchiseNew" },
  { id: "backup", from: "franchise entry", start: from(FRANCHISE, "3"), open: keys("3"), to: "title > franchise" },
  { id: "backup", from: "the Franchise menu", start: from(HUB, "Escape"), open: keys("4"), to: "title > hub > franchiseMenu" },
  { id: "draft", from: "the player sheet", start: DRAFT, open: keys("i"), to: "title > draft", only: "phone" },
  { id: "draftMenu", start: DRAFT, open: keys("Escape"), to: "title > draft" },
  { id: "draftLog", start: DRAFT_MENU, open: keys("3"), to: "title > draft > draftMenu" },
  { id: "compare", from: "the draft room", start: DRAFT, open: keys("c"), to: "title > draft" },
  { id: "franchiseMenu", from: "the hub", start: HUB, open: keys("Escape"), to: "title > hub" },
  { id: "franchiseMenu", from: "the recap", start: RECAP, open: keys("Escape"), to: "title > draftRecap" },
  { id: "franchiseMenu", from: "week results", start: WEEK, open: keys("Escape"), to: "title > hub > weekResults" },
  { id: "league", from: "the hub", start: HUB, open: keys("4"), to: "title > hub" },
  { id: "league", from: "the recap", start: RECAP, open: keys("3"), to: "title > draftRecap" },
  { id: "fRoster", from: "the hub", start: HUB, open: keys("3"), to: "title > hub" },
  { id: "fRoster", from: "League", start: from(HUB, "4", "4"), open: keys("Enter"), to: "title > hub > league" },
  { id: "fRoster", from: "Pregame", start: from(HUB, "1"), open: keys("3"), to: "title > hub > pregame" },
  { id: "fRoster", from: "Pick your guy", start: from(HUB, "6"), open: keys("6"), to: "title > hub > pickGuy" },
  { id: "fCard", start: from(HUB, "3"), open: keys("Enter"), to: "title > hub > fRoster" },
  { id: "fBox", from: "week results", start: WEEK, open: keys("Enter"), to: "title > hub > weekResults" },
  { id: "trade", start: HUB, open: keys("5", "Enter"), to: "title > hub" },
  { id: "tradePartner", from: "Trade, a partner chosen", start: TRADE, open: keys("p"), to: "title > hub > trade" },
  { id: "tradePartner", from: "the hub, no partner chosen", start: HUB, open: keys("5"), to: "title > hub" },
  { id: "office", start: OFFICE_HUB, open: keys("5"), to: "title > hub" },
  { id: "freeAgents", start: from(OFFICE_HUB, "5"), open: keys("2"), to: "title > hub > office" },
  { id: "faCard", start: from(OFFICE_HUB, "5", "2"), open: keys("Enter"), to: "title > hub > office > freeAgents" },
  { id: "whoGoes", start: from(OFFICE_HUB, "5", "2", "Enter"), open: keys("s"), to: "title > hub > office > freeAgents > faCard" },
  { id: "pickGuy", start: HUB, open: keys("6"), to: "title > hub" },
  { id: "guy", start: GUY, open: keys("6"), to: "title > hub" },
  { id: "pregame", from: "a quick game", start: MENU, open: pregame, to: "title" },
  { id: "pregame", from: "the hub", start: HUB, open: keys("1"), to: "title > hub" },
  { id: "roster", start: PREGAME, open: keys("4"), to: "title > pregame" },
  { id: "card", start: from(PREGAME, "4"), open: keys("Enter"), to: "title > pregame > roster" },
  { id: "ratingDetail", start: from(PREGAME, "4", "Enter"), open: keys("1"), to: "title > pregame > roster > card" },
  { id: "pause", from: "a call screen", start: GAME, open: keys("Escape"), to: "game" },
  { id: "pause", from: "Halftime", start: HALFTIME, open: keys("Escape"), to: "game > halftime" },
  { id: "simAhead", start: from(GAME, "Escape"), open: keys("4"), to: "game > pause" },
  { id: "box", from: "Pause", start: from(GAME, "Escape"), open: keys("3"), to: "game > pause" },
  { id: "box", from: "Final", start: FINAL, open: keys("1"), to: "game > end" },
  { id: "box", from: "the call screen, on the game log", start: PLAYED, open: keys("l"), to: "game" },
  { id: "details", from: "Pause", start: from(PLAYED, "Escape"), open: keys("2"), to: "game > pause" },
  { id: "details", from: "the call screen", start: PLAYED, open: keys("d"), to: "game" },
  { id: "game", from: "a player's card", start: PLAYED, open: (b) => b.openCard(), to: "game", only: "phone" },
];

const NEW_FRANCHISE: Start = from(MENU, "3");
export const NO: readonly Bare[] = [
  { id: "title", start: MENU, open: keys(), esc: false },
  { id: "franchiseReplace", start: from(FRANCHISE, "3"), open: keys("2"), esc: true },
  {
    id: "loadConfirm",
    start: NEW_FRANCHISE,
    open: async (b) => {
      await b.key("5");
      b.choose(wrap(JSON.stringify((inSeason()["franchise"] as { save: unknown }).save)));
      await b.until("the question", () => b.top.id === "loadConfirm");
      // The Esc that closed the browser's own picker is not his: Esc counts again after a moment.
      b.wait();
    },
    esc: true,
  },
  { id: "draftAutoConfirm", start: DRAFT_MENU, open: keys("2"), esc: true },
  { id: "moveSheet", start: from(OFFICE_HUB, "5", "2", "Enter", "s"), open: keys("Enter"), esc: true },
  { id: "draft", start: DRAFT, open: keys(), esc: true },
  {
    id: "draft",
    from: "auto-drafting",
    start: from(DRAFT_MENU, "2"),
    open: async (b) => {
      b.worker.hold = (m) => m.t === "franchise" && m.req.op === "runDraft";
      await b.key("1");
      expect(b.text()).toMatch(/Auto-drafting your/);
    },
    esc: false,
  },
  { id: "draftRecap", start: RECAP, open: keys(), esc: true },
  { id: "hub", start: HUB, open: keys(), esc: true },
  { id: "weekResults", start: WEEK, open: keys(), esc: true },
  { id: "champion", start: HUB, open: put({ id: "champion" }), esc: false },
  { id: "game", from: "the coin toss", start: TOSS, open: keys(), esc: true },
  { id: "game", from: "the first call screen", start: GAME, open: keys(), esc: true },
  { id: "game", from: "a later call screen", start: GAME, open: async (b) => { await b.key("4"); expect(b.call).toBe(2); }, esc: true },
  { id: "game", from: "replay mode", start: PLAYED, open: async (b) => { await b.key("r"); expect(b.app["replay"], "replay mode is on").not.toBeNull(); }, esc: true, only: "phone" },
  { id: "game", from: "a player's card", start: PLAYED, open: async (b) => { await b.openCard(); expect(b.app["markCard"]).not.toBeNull(); }, esc: true, only: "desktop" },
  { id: "notice", start: GAME, open: put({ id: "notice", title: "Notice", lines: ["A line."], done: () => undefined }), esc: false },
  { id: "halftime", start: HALFTIME, open: keys(), esc: true },
  { id: "end", start: FINAL, open: keys(), esc: true },
  { id: "simError", start: GAME, open: async (b) => { b.worker.post({ t: "simError", error: { name: "Error", message: "x", seed: 1, playCount: 1 } } as FromWorker); await b.until("the error", () => b.top.id === "simError"); }, esc: true },
];

export const SIZES: readonly (readonly [string, Size])[] = [
  ["desktop", DESKTOP],
  ["phone", PHONE],
];
const nameOf = (s: { id: string; from?: string }): string => (s.from === undefined ? s.id : `${s.id}, ${s.from}`);
/** The screens of a list at each size they are drawn at, named for it.each. */
export const each = <S extends { id: string; from?: string; only?: "phone" | "desktop" }>(list: readonly S[], sizes = SIZES): [string, S, Size][] =>
  sizes.flatMap(([word, size]) => list.filter((s) => s.only === undefined || (s.only === "desktop") === (size === DESKTOP)).map((s): [string, S, Size] => [`${nameOf(s)} (${word})`, s, size]));

/** Starts, then opens the screen: a failure after this is the feature's. */
export async function open(s: Pick<Screen, "id" | "start" | "open">, size: Size): Promise<Browser> {
  const b = await at(s.start, { size });
  await s.open(b);
  expect(b.top.id).toBe(s.id);
  return b;
}
