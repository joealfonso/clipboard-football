// The face-off (DESIGN.md Prime Time: Pregame `pregame.faceoff`, Halftime and end of game
// `menu.scoreHero`, Moments `moment.matchupIntro`): the away and home halves in their team fills,
// the tale of the tape, and the line score. DOM builders, rebuilt from state like the rest of the
// panel; the numbers they show are given, never computed here (lineScore is moments.ts).

import { h, swatch } from "./dom";
import { logoAttr } from "./logos";
import { darkTier } from "./tokens";

export type Side = "away" | "home";

/** One team as the face-off shows it: its colors and words (team.<id>.color, outline, name). */
export interface FaceoffTeam {
  readonly fill: string;
  /** The slot's outline color: every word on the half is in it. */
  readonly ring: string;
  readonly place: string;
  readonly nickname: string;
  /** team.<id>.code, given on a phone: both halves show it when either nickname fails at 22 px (R18). */
  readonly code?: string;
}

/**
 * The face-off band: away half left, home half right, meeting at a 12-degree seam, the VS disc on
 * the seam. `scores` (halftime, final) puts each score beside its nickname; `you` tags the human's
 * half. The band is `aria-label`led as one sentence so a screen reader hears the matchup once.
 */
export function faceoffBand(teams: Readonly<Record<Side, FaceoffTeam>>, o: { readonly you: Side | null; readonly scores?: Readonly<Record<Side, number>> }): HTMLElement {
  const sentence = o.scores === undefined ? `${teams.away.place} ${teams.away.nickname} at ${teams.home.place} ${teams.home.nickname}` : `${teams.away.nickname} ${o.scores.away}, ${teams.home.nickname} ${o.scores.home}`;
  const half = (side: Side): HTMLElement => faceoffHalf(side, teams[side], o.you === side, o.scores?.[side]);
  return h("div", { class: o.scores === undefined ? "faceoff" : "faceoff scored", role: "img", "aria-label": sentence }, half("away"), half("home"), h("div", { class: "fo-vs", "aria-hidden": "true" }, "VS"));
}

/** One half of the face-off: "Away" or "Home" (with the You tag), the city, the nickname, and the score when given. */
export function faceoffHalf(side: Side, t: FaceoffTeam, you: boolean, score?: number): HTMLElement {
  const el = h(
    "div",
    { class: `fo-half ${side}${darkTier(t.fill) ? " dark" : ""}`, "aria-hidden": "true", ...logoAttr(t.nickname) },
    h("div", { class: "fo-words" }, h("span", { class: "fo-side" }, side === "away" ? "Away" : "Home", you ? h("span", { class: "you" }, "You") : null), h("span", { class: "fo-city" }, t.place), h("span", { class: "fo-name", ...(t.code === undefined ? {} : { "data-nick": t.nickname, "data-code": t.code }) }, t.nickname)),
    score === undefined ? null : h("span", { class: "fo-score", "data-to": String(score) }, String(score)),
  );
  el.style.setProperty("--team-fill", t.fill);
  el.style.color = t.ring;
  return el;
}

/** One half's fitted styles: the nickname's size and, on a band with a score, the score's, the city's and the words' room. */
interface HalfFit {
  readonly name: string;
  readonly score?: string;
  readonly city?: string;
  readonly room?: string;
}

/**
 * Measured face-off name sizes, by band: the key is the caller's layout key (window size, text
 * size, screen) and the band's words (faceoffKey); the value is each half's font size
 * ("" when the name fits). A band rebuilt with the same key takes its sizes without a layout read.
 */
export type FaceoffFit = Map<string, readonly [away: HalfFit, home: HalfFit]>;

/**
 * The key a band's measured fit is stored under: the caller's layout key and every word that takes
 * room, so the sentence (nicknames and scores), the disc ("VS", "FINAL" or "FINAL OT") and the cities.
 */
export function faceoffKey(band: HTMLElement, layoutKey: string): string {
  const words = [".fo-vs", ".fo-city"].flatMap((sel) => Array.from(band.querySelectorAll<HTMLElement>(sel), (el) => el.textContent));
  return [layoutKey, band.getAttribute("aria-label") ?? "", ...words].join("|");
}

/**
 * type.faceoffName "shrinks to fit its half, never wraps" (DESIGN.md Typography): after layout, each
 * face-off nickname wider than the room on its half (from its own edge to the VS disc, less
 * `--fo-name-gap`; a band with scores is fitted by fitScoredBand) gets a smaller font size, in proportion, never
 * under `--fo-name-min` (styles.css .faceoff, 22 px times `--text-scale`; a name that needs
 * less is warned about, not shrunk). Every band on `root`: Pregame (quick play and a
 * franchise), halftime, final, the hub's and week results' bands. Measures only a band whose key is not in `fit`
 * (its content, the window size or the text size changed); otherwise reapplies the stored sizes.
 */
export function fitFaceoffNames(root: ParentNode, fit: FaceoffFit, layoutKey: string): void {
  for (const band of Array.from(root.querySelectorAll<HTMLElement>(".faceoff"))) {
    const names = (["away", "home"] as const).map((side) => band.querySelector<HTMLElement>(`.fo-half.${side} .fo-name`));
    const key = faceoffKey(band, layoutKey);
    const known = fit.get(key);
    if (known !== undefined) {
      known.forEach((k, i) => applyHalfFit(band, i, k));
      continue;
    }
    if (band.querySelector(".fo-score") !== null) {
      const scored = fitScoredBand(band);
      if (scored === null) continue;
      if (fit.size > 32) fit.clear();
      fit.set(key, scored);
      continue;
    }
    const vs = band.querySelector<HTMLElement>(".fo-vs");
    if (vs === null || typeof vs.getBoundingClientRect !== "function") continue;
    const tokens = getComputedStyle(band);
    const gap = parseFloat(tokens.getPropertyValue("--fo-name-gap")) || 0;
    // Custom properties come back unresolved: the floor is a plain px token, scaled here by the text size.
    const min = (parseFloat(tokens.getPropertyValue("--fo-name-min")) || 0) * (parseFloat(tokens.getPropertyValue("--text-scale")) || 1);
    const disc = vs.getBoundingClientRect();
    // Not laid out yet (no width to measure): measure again on the next render, store nothing.
    let laidOut = disc.width > 0;
    const sizes = names.map((name, i): string => {
      if (name === null) return "";
      name.style.fontSize = "";
      const away = i === 0;
      const r = name.getBoundingClientRect();
      const width = Math.max(r.width || 0, name.scrollWidth || 0);
      if (width <= 0) {
        laidOut = false;
        return "";
      }
      // The name starts at its own edge (left for away, right for home) and runs toward the seam.
      const limit = away ? disc.left - gap - r.left : r.right - (disc.right + gap);
      if (width <= limit) return "";
      const px = parseFloat(getComputedStyle(name).fontSize);
      if (!(px > 0)) return "";
      const want = Math.floor((px * Math.max(0, limit)) / width);
      // Never under display type's smallest size: a name that still doesn't fit is reported to art-director, not shrunk further.
      if (want < min) console.warn(`Face-off name "${name.textContent ?? ""}" needs ${want}px to fit its half (${Math.round(limit)}px); kept at the ${min}px floor.`);
      const size = `${Math.max(min, want)}px`;
      name.style.fontSize = size;
      return size;
    });
    if (!laidOut) continue;
    if (fit.size > 32) fit.clear();
    fit.set(key, [{ name: sizes[0] ?? "" }, { name: sizes[1] ?? "" }]);
  }
}

function applyHalfFit(band: HTMLElement, i: number, f: HalfFit): void {
  const half = band.querySelector<HTMLElement>(`.fo-half.${i === 0 ? "away" : "home"}`);
  const set = (sel: string, prop: "fontSize" | "maxWidth", v: string | undefined): void => {
    const el = half?.querySelector<HTMLElement>(sel);
    if (v !== undefined && el != null) el.style[prop] = v;
  };
  set(".fo-name", "fontSize", f.name);
  set(".fo-score", "fontSize", f.score);
  set(".fo-city", "fontSize", f.city);
  set(".fo-words", "maxWidth", f.room);
}

/**
 * A desktop band with scores (halftime, final, week results): from each half's outer edge the words,
 * `--fo-name-gap`, the score, then at least the same gap to the disc. The nickname gives way first,
 * each half its own size, to `--fo-name-min` times the text scale. When the words still don't fit,
 * the cities step down together (PHONE_FACEOFF.citySteps, then a wrap at a space) and both scores
 * shrink to one size. Measured in layout px, which the halves' entrance doesn't move, against the
 * final scores (`data-to`), whatever the count-up shows. Null when the band is not laid out yet.
 */
function fitScoredBand(band: HTMLElement): readonly [HalfFit, HalfFit] | null {
  const disc = band.querySelector<HTMLElement>(".fo-vs")?.offsetWidth ?? 0;
  if (!(disc > 0)) return null;
  const tokens = getComputedStyle(band);
  const gap = parseFloat(tokens.getPropertyValue("--fo-name-gap")) || 0;
  const min = (parseFloat(tokens.getPropertyValue("--fo-name-min")) || 0) * (parseFloat(tokens.getPropertyValue("--text-scale")) || 1);
  const size = (el: HTMLElement): number => parseFloat(getComputedStyle(el).fontSize);
  /** An element's width with nothing squeezing it, a px over so rounding never cuts. */
  const natural = (el: HTMLElement, width: "max-content" | "min-content"): number => {
    el.style.width = width;
    const w = el.offsetWidth + 1;
    el.style.width = "";
    return w;
  };
  const halves = (["away", "home"] as const).map((side) => {
    const half = band.querySelector<HTMLElement>(`.fo-half.${side}`) as HTMLElement;
    const get = (sel: string): HTMLElement => half.querySelector<HTMLElement>(sel) as HTMLElement;
    const [words, name, city, label, score] = [get(".fo-words"), get(".fo-name"), get(".fo-city"), get(".fo-side"), get(".fo-score")];
    for (const el of [name, city, score]) el.style.fontSize = "";
    words.style.maxWidth = "";
    const shown = score.textContent;
    score.textContent = score.dataset["to"] ?? shown;
    const scoreWidth = natural(score, "max-content");
    score.textContent = shown;
    const css = getComputedStyle(half);
    // From the half's padding to the score's nearest place to the disc.
    const room = (band.clientWidth - disc) / 2 - gap - (parseFloat(side === "away" ? css.paddingLeft : css.paddingRight) || 0);
    return { half, words, name, city, label, score, room, scoreWidth, nameWidth: natural(name, "max-content"), nameSize: size(name), cityLine: natural(city, "max-content"), cityWord: natural(city, "min-content"), citySize: size(city), scoreSize: size(score), labelWidth: natural(label, "max-content") };
  });
  const [base, , last] = PHONE_FACEOFF.citySteps;
  // The least the words need: the nickname at its floor, the side label, the city's longest word at its last step.
  const k = Math.min(1, ...halves.map((x) => (x.room - gap - 1 - Math.max(x.nameWidth * Math.min(1, min / x.nameSize), x.labelWidth, (x.cityWord * last) / base)) / x.scoreWidth));
  const fits = halves.map((x) => {
    const px = k < 1 ? Math.floor(x.scoreSize * k * 2) / 2 : x.scoreSize;
    return { ...x, px, avail: Math.floor(x.room - gap - (x.scoreWidth * px) / x.scoreSize) };
  });
  const step = PHONE_FACEOFF.citySteps.find((s) => fits.every((x) => (x.cityLine * s) / base <= x.avail)) ?? last;
  for (const x of fits) {
    x.score.style.fontSize = x.px < x.scoreSize ? `${x.px}px` : "";
    x.city.style.fontSize = step < base ? `${(x.citySize * step) / base}px` : "";
    x.words.style.maxWidth = `${x.avail}px`;
  }
  const out = fits.map((x): HalfFit => {
    // Down as well as across: at large text the side label, the city and the nickname together can outgrow the band.
    const tall = band.clientHeight - gap - x.label.offsetHeight - x.city.offsetHeight;
    const want = Math.min(x.nameSize, Math.max(min, Math.floor(x.nameSize * Math.min(x.avail / x.nameWidth, tall / x.name.offsetHeight))));
    x.name.style.fontSize = want < x.nameSize ? `${want}px` : "";
    return { name: x.name.style.fontSize, score: x.score.style.fontSize, city: x.city.style.fontSize, room: x.words.style.maxWidth };
  });
  return [out[0] as HalfFit, out[1] as HalfFit];
}

export interface TapeRow {
  readonly label: string;
  readonly away: number;
  readonly home: number;
}

/**
 * The tale of the tape: per unit, the away value far left and the home value far right (display
 * 700, the higher in chalk and the lower in chalkSoft, both chalk on a tie), with bars growing
 * outward from the center in each team's fill, `value / 100` of the space. Values always printed.
 */
export function taleOfTape(rows: readonly TapeRow[], fills: Readonly<Record<Side, string>>): HTMLElement {
  const tape = h("div", { class: "tape" });
  for (const r of rows) {
    const cls = (mine: number, theirs: number): string => (mine >= theirs ? "tape-val lead" : "tape-val");
    const barFor = (side: Side, v: number): HTMLElement => {
      const fill = h("span", { class: `tape-fill${darkTier(fills[side]) ? " dark" : ""}` });
      fill.style.background = fills[side];
      fill.style.width = `${Math.max(0, Math.min(100, v))}%`;
      return h("span", { class: `tape-bar ${side}`, "aria-hidden": "true" }, fill);
    };
    tape.append(
      h(
        "div",
        { class: "tape-row", role: "group", "aria-label": `${r.label}: away ${r.away}, home ${r.home}` },
        h("span", { class: cls(r.away, r.home) }, String(r.away)),
        barFor("away", r.away),
        h("span", { class: "tape-label" }, r.label),
        barFor("home", r.home),
        h("span", { class: `${cls(r.home, r.away)} home` }, String(r.home)),
      ),
    );
  }
  return tape;
}

/**
 * hud.lineScore under the score hero: team swatch and nickname, one column per period (OT when
 * played), then the total. Display 700 22 px tabular; quarters chalkSoft, totals chalk.
 */
export function lineScoreTable(o: { readonly heads: readonly string[]; readonly rows: Readonly<Record<Side, { readonly fill: string; readonly nickname: string; readonly code?: string; readonly byPeriod: readonly number[]; readonly total: number }>> }): HTMLElement {
  const row = (side: Side): HTMLElement => {
    const r = o.rows[side];
    // On a phone (`code` given) the name carries both words; fitCodes shows the code when the nickname doesn't fit.
    const name = r.code === undefined ? [` ${r.nickname}`] : [" ", ...nameCode(r.nickname, r.code)];
    return h("tr", {}, h("th", { scope: "row" }, swatch(r.fill), ...name), ...r.byPeriod.map((n) => h("td", { class: "ls-q" }, String(n))), h("td", { class: "ls-total" }, String(r.total)));
  };
  return h("table", { class: "line-score hero", "aria-label": "Score by quarter" }, h("tr", {}, h("th", {}, ""), ...o.heads.map((x) => h("th", { scope: "col" }, x)), h("th", { scope: "col" }, "T")), row("away"), row("home"));
}

/** The halftime and final scores count up from 0 over 600 ms, ease.out (DESIGN.md Halftime and end of game). */
export const COUNT_UP_MS = 600;

/**
 * A team's name in a phone table: the nickname, and `team.<id>.code` for when it doesn't fit
 * (fitCodes). A screen reader hears the nickname only.
 */
export function nameCode(nickname: string, code: string): HTMLElement[] {
  return [h("span", { class: "nick" }, nickname), h("span", { class: "code", "aria-hidden": "true" }, code)];
}

/**
 * The face-off on a phone (phone layout spec, Every screen; DESIGN.md Pregame, "On a phone"): band
 * heights, the halves' padding, the nickname's largest size (type.faceoffName's narrow 56) and its
 * floor (display 22), and the score's size under the nickname (display 700 56 px). `logoMax`: the
 * height pregame may grow to for its logos, in windows `logoWindow` px tall or more.
 */
export const PHONE_FACEOFF = { pregame: 140, hero: 160, intro: 200, logoMax: 164, logoWindow: 700, pad: 16, nameMax: 56, nameFloor: 22, score: 56, discRadius: 32, discClear: 6, citySteps: [17, 15, 13] } as const;

/**
 * The nickname's size on a phone: the largest that fits `avail` px across and `room` px down, from
 * its width and height measured at `at` px; never over `at`, never under the floor (the name then
 * overflows, and the band reports it: never wrapped or cut).
 */
export function fitNameSize(o: { readonly width: number; readonly height: number; readonly at: number; readonly avail: number; readonly room: number; readonly floor?: number }): number {
  const floor = o.floor ?? PHONE_FACEOFF.nameFloor;
  let k = 1;
  if (o.width > o.avail && o.width > 0) k = Math.min(k, o.avail / o.width);
  if (o.height > o.room && o.height > 0) k = Math.min(k, Math.max(0, o.room) / o.height);
  return Math.max(floor, Math.min(o.at, Math.floor(o.at * k * 2) / 2));
}

/** Pick your team's block on an upright phone: a nickname wider than the block shrinks to it, never wrapped or cut. */
export function fitBlockName(name: HTMLElement): void {
  name.style.fontSize = "";
  const at = parseFloat(getComputedStyle(name).fontSize);
  const avail = name.clientWidth;
  if (!(at > 0) || !(avail > 0) || name.scrollWidth <= avail) return;
  name.style.fontSize = `${fitNameSize({ width: name.scrollWidth, height: 0, at, avail: avail - 1, room: 0 })}px`;
}

/**
 * Fits a face-off band on a phone, measuring the live DOM: the band at `height` px; each half's words
 * held to the room beside the VS disc (the band's own clientWidth / 2, less the 16 px padding, the
 * disc's 32 px radius and 6 px); both cities stepped down together, Inter 17, 15, 13 px times the
 * capped text scale, then 13 at 100%, to the first size where every word of both fits (R21 2; a city
 * wraps at its spaces); both nicknames checked at the 22 px floor first, and when either overflows its half both halves show their team
 * codes instead (R18; the band's aria-label keeps the nicknames, the halves are aria-hidden); each
 * name on one line, at most 56 px times the capped text scale, shrunk to fit its half beside the VS
 * disc and the band's height, never under 22 px; then, if a half's words still need more than the
 * band (a wrapped city, the score under the name), the band grows to hold them. Returns each name's
 * size, the band's height, whether the codes show, and whether a name still overflows at the floor
 * (to report, never to cut), and the cities' size and whether a city word still doesn't fit (the same).
 */
export function fitFaceoffBand(band: HTMLElement, height: number, textScale: number): { readonly names: readonly number[]; readonly height: number; readonly codes: boolean; readonly over: boolean; readonly city: number; readonly cityOver: boolean } {
  const P = PHONE_FACEOFF;
  band.style.setProperty("--fo-h", `${height}px`);
  const avail = Math.max(0, band.clientWidth / 2 - P.pad - P.discRadius - P.discClear);
  for (const words of band.querySelectorAll<HTMLElement>(".fo-words")) words.style.maxWidth = `${avail}px`;
  const { city, cityOver } = fitCities(band, avail, textScale);
  const codes = useCodes(band, avail);
  const names: number[] = [];
  let need = height;
  let over = false;
  for (const half of band.querySelectorAll<HTMLElement>(".fo-half")) {
    const words = half.querySelector<HTMLElement>(".fo-words");
    const name = half.querySelector<HTMLElement>(".fo-name");
    if (words === null || name === null) continue;
    const at = P.nameMax * textScale;
    name.style.fontSize = `${at}px`;
    const score = half.querySelector<HTMLElement>(".fo-score");
    const gap = parseFloat(getComputedStyle(half).rowGap) || 0;
    const others = words.offsetHeight - name.offsetHeight + (score === null ? 0 : score.offsetHeight + gap);
    const size = fitNameSize({ width: name.scrollWidth, height: name.offsetHeight, at, avail, room: height - 2 * P.pad - others });
    name.style.fontSize = `${size}px`;
    names.push(size);
    if (name.scrollWidth > avail + 0.5) over = true;
    need = Math.max(need, Math.ceil(2 * P.pad + words.offsetHeight + (score === null ? 0 : score.offsetHeight + gap)));
  }
  if (need > height) band.style.setProperty("--fo-h", `${need}px`);
  return { names, height: need, codes, over, city, cityOver };
}

/**
 * R21 2: both cities at one size, the largest of 17, 15, 13 px times the (capped) text scale, then 13
 * at 100%, at which every word of both is no wider than `avail` (a word's width is the city's
 * min-content width). Returns the size, and whether a word still doesn't fit at the last step.
 */
function fitCities(band: HTMLElement, avail: number, textScale: number): { readonly city: number; readonly cityOver: boolean } {
  const cities = [...band.querySelectorAll<HTMLElement>(".fo-city")];
  const steps = [...PHONE_FACEOFF.citySteps.map((s) => s * textScale), PHONE_FACEOFF.citySteps[PHONE_FACEOFF.citySteps.length - 1] as number];
  const widest = (size: number): number => {
    let w = 0;
    for (const c of cities) {
      c.style.fontSize = `${size}px`;
      c.style.width = "min-content";
      w = Math.max(w, c.offsetWidth);
      c.style.width = "";
    }
    return w;
  };
  let size = steps[steps.length - 1] as number;
  let fits = false;
  for (const s of steps) {
    if (widest(s) <= avail + 0.5) {
      size = s;
      fits = true;
      break;
    }
  }
  for (const c of cities) c.style.fontSize = `${size}px`;
  return { city: size, cityOver: cities.length > 0 && !fits };
}

/**
 * R18: puts both nicknames back, measures each at the 22 px floor, and when either is wider than
 * `avail` (and both halves have a code) shows both codes. Returns whether the codes show.
 */
function useCodes(band: HTMLElement, avail: number): boolean {
  const names = [...band.querySelectorAll<HTMLElement>(".fo-name")];
  for (const n of names) if (n.dataset["nick"] !== undefined) n.textContent = n.dataset["nick"];
  if (names.some((n) => n.dataset["code"] === undefined)) return false;
  const over = names.some((n) => {
    n.style.fontSize = `${PHONE_FACEOFF.nameFloor}px`;
    return n.scrollWidth > avail + 0.5;
  });
  if (over) for (const n of names) n.textContent = n.dataset["code"] ?? n.textContent;
  return over;
}
