// The checks on Home that hold for any request and any picks (docs/specs/m3-calling-screen-playbook-and-routes.md,
// FS-1 to FS-5), shared by home.test.ts and the 200 games of test/recommend/home.heavy.test.ts. Throws
// plain errors: it runs on every request of many games.

import type { Recommendation } from "@clipboard-football/shared";
import type { DecisionRequest } from "../src/engine/types";
import { homeKey, readPicks, type HomePick, type PickWords } from "../src/ui/home";
import { ALL_CALLS, current, HOME, onHome, openMenu, press, rows, type Effect, type MenuData, type MenuExtra, type MenuKey, type MenuState } from "../src/ui/menu";
import { pathLegal } from "../src/ui/recent";
import { advisedData, type Advised } from "./advice-support";
import { appLabels } from "./fake-dom";

export const HOME_KINDS: readonly DecisionRequest["kind"][] = ["offenseCall", "defenseCall", "try"];
const MOST = 7;
/** Every key a call menu knows, as typed, but Enter. */
export const TYPED = ["1", "2", "3", "4", "5", "6", "7", "t", "T", " ", "Escape", "Backspace", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"] as const;

let data: MenuData | null = null;
export function menuData(): MenuData {
  return (data ??= { catalog: advisedData().data.engine.caller.catalog, labels: appLabels() });
}

export function wordsFor(a: Pick<Advised, "matchup" | "human">): PickWords {
  const p = advisedData();
  if (p.recommend === null) throw new Error("no advice data");
  const other = a.human === "home" ? "away" : "home";
  return { labels: menuData().labels, presetPackage: p.data.engine.personnel.presetPackage, reasons: p.recommend.reasons, rosters: { mine: a.matchup[a.human].pool.players, theirs: a.matchup[other].pool.players } };
}

export const picksOf = (a: Advised, r: Recommendation): HomePick[] => readPicks(r, a.request, wordsFor(a), (t) => console.warn(t));

/** The keyboard on a call menu, as the app reads it: Home's keys first, then the menu's (app.ts onKey). */
export class Keys {
  highlight = 0;
  readonly answers: (readonly string[])[] = [];
  readonly effects: Effect["t"][] = [];
  constructor(
    public menu: MenuState,
    public extra: MenuExtra = {},
  ) {}
  rows(): ReturnType<typeof rows> {
    return rows(this.menu, menuData(), this.extra);
  }
  shown(): string | undefined {
    return this.rows()[this.highlight]?.key;
  }
  type(k: string, repeat = false): this {
    if (repeat && (k === " " || k === "Enter")) return this;
    const list = this.rows();
    const to = homeKey(k, repeat, onHome(this.menu), list, this.highlight);
    if (typeof to === "number") this.highlight = to;
    if (to !== null) return this;
    const key = k === "Enter" ? list[this.highlight]?.key : k === "Escape" || k === "Backspace" ? "Esc" : k === " " ? "Space" : k.toUpperCase();
    if (key === undefined || k.startsWith("Arrow")) return this;
    const { menu, effect } = press(this.menu, key as MenuKey, menuData(), this.extra);
    this.menu = menu;
    this.highlight = 0;
    this.effects.push(effect.t);
    if (effect.t === "submit") this.answers.push(effect.answer.path);
    return this;
  }
}

function need(ok: boolean, what: string, req: DecisionRequest): void {
  if (!ok) throw new Error(`request ${req.seq} (${req.kind}): ${what}`);
}

/** The menu on Home: on a try, after Go for two. Null when Go for two is off. */
export function homeOf(req: DecisionRequest): MenuState | null {
  let m = openMenu(req, true);
  if (req.kind === "try") {
    const go = rows(m, menuData()).find((r) => r.option === "goForTwo");
    if (go?.on !== true) return null;
    m = press(m, go.key, menuData()).menu;
  }
  need(onHome(m) && current(m) === HOME, "not on Home", req);
  return m;
}

/** Every key of today's menus from here, beside the same key through All calls. Returns how many answers it compared. */
function sameMenus(old: MenuState, now: MenuState, extra: MenuExtra, req: DecisionRequest): number {
  const [a, b] = [rows(old, menuData(), extra), rows(now, menuData(), extra)];
  need(b.length <= MOST, `${b.length} choices on ${current(now)}`, req);
  need(JSON.stringify(a.filter((r) => r.key !== "Esc")) === JSON.stringify(b.filter((r) => r.key !== "Esc")), `${current(now)} isn't today's`, req);
  let answers = 0;
  for (const r of a) {
    if (r.key === "Esc") continue;
    const [x, y] = [press(old, r.key, menuData(), extra), press(now, r.key, menuData(), extra)];
    need(JSON.stringify(x.effect) === JSON.stringify(y.effect), `${r.key} on ${current(now)} does something else`, req);
    if (x.effect.t === "submit") answers++;
    if (x.menu !== old) answers += sameMenus(x.menu, y.menu, extra, req);
  }
  return answers;
}

/** FS-1 to FS-5 on one request with these picks. Returns how many answers All calls was seen to reach. */
export function checkHome(req: DecisionRequest, homePicks: readonly HomePick[], extra: MenuExtra = {}): number {
  const home = homeOf(req);
  if (home === null) return 0;
  const withPicks: MenuExtra = { ...extra, homePicks };
  const start = (): Keys => new Keys(home, withPicks);
  const list = start().rows();
  // FS-1, FS-6.
  need(list.length <= MOST, `${list.length} choices on Home`, req);
  need(new Set(list.map((r) => r.key)).size === list.length, "a key twice", req);
  need(start().shown() === "4" && list[0]?.option === ALL_CALLS, "the highlight isn't on All calls", req);
  // FS-2: one key press from rest, held or not, sends nothing but T.
  const timeout = list.find((r) => r.key === "T");
  for (const k of [...TYPED, "Enter"]) {
    const s = start().type(k);
    for (let i = 0; i < 12; i++) s.type(k, true);
    need(s.answers.length === (k.toUpperCase() === "T" && timeout?.on === true ? 1 : 0), `${k} sent an answer`, req);
  }
  for (const first of ["", "1", "2", "3", "5", "ArrowUp"]) {
    const s = start();
    if (first !== "") s.type(first);
    for (let i = 0; i < 6; i++) s.type(" ").type(" ", true);
    need(s.answers.length === 0, "Space sent an answer", req);
  }
  for (const habit of ["1111", "1112", "1231", "3333", "5555", "2222"]) {
    const s = start();
    for (const k of habit) s.type(k);
    need(s.answers.length === 0 && onHome(s.menu), `${habit} sent an answer or left Home`, req);
  }
  // No run of one key ever calls a pick.
  const enter = start();
  while (enter.answers.length === 0 && enter.effects.length < 8) {
    need(!onHome(enter.menu) || enter.shown() === "4", "Enter reached a pick", req);
    enter.type("Enter");
  }
  // FS-3.
  for (const p of homePicks) {
    const s = start().type(p.key).type(p.key);
    need(s.shown() === p.key && s.answers.length === 0, `${p.key} doesn't show its pick`, req);
    s.type("Enter");
    need(JSON.stringify(s.answers) === JSON.stringify([p.path]) && pathLegal(p.path, req), `${p.key}, Enter didn't send its pick`, req);
  }
  const same = start().type("5");
  need(same.shown() === "5" && same.answers.length === 0, "5 doesn't show Same call", req);
  same.type("Enter");
  const samePath = [...home.picks, "sameCall"];
  need(JSON.stringify(same.answers) === JSON.stringify(list.find((r) => r.key === "5")?.on === true ? [samePath] : []), "5, Enter isn't Same call", req);
  need(same.answers.every((p) => pathLegal(p, req)), "Same call isn't legal", req);
  // A key with no pick does nothing.
  for (const k of ["1", "2", "3"]) if (!homePicks.some((p) => p.key === k)) need(start().type(k).shown() === "4", `${k} moved the highlight`, req);
  // FS-5: 4, 5, T and Esc are the rows they are with no picks.
  const bare = new Keys(home, extra).rows();
  need(JSON.stringify(list.slice(0, bare.length)) === JSON.stringify(bare), "the fixed rows changed with the picks", req);
  need(start().type("Escape").effects[0] === (req.kind === "try" ? "none" : "pause"), "Esc on Home", req);
  // Esc on All calls is Home again.
  const back = start().type("4");
  need(!onHome(back.menu) && onHome(back.type("Escape").menu) && back.shown() === "4", "Esc on All calls", req);
  // FS-4.
  let old = openMenu(req);
  if (req.kind === "try") old = press(old, rows(old, menuData()).find((r) => r.option === "goForTwo")?.key as MenuKey, menuData()).menu;
  return sameMenus(old, start().type("4").menu, extra, req);
}
