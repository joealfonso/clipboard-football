// Team logos (docs/specs/m4-team-logos.md; DESIGN.md Team colors, `team.<id>.logo`): one
// single-color mark per nickname, drawn in the ink of the flat team block it is on. The SVGs stay
// separate files: this module holds their URLs only, and a file is fetched when a logo is about to
// show. The words win: a logo goes in after its block is laid out, and comes out again when any word
// would move to another line or get narrower for it.

import { h } from "./dom";

/** Never inlined (Vite would inline the files under 4 KB), so the main bundle carries no path data. */
const FILES = import.meta.glob<string>("../assets/logos/*.svg", { eager: true, query: "?url&no-inline", import: "default" });
/** URL by nickname in lower case, as the files are named. */
const URLS: Readonly<Record<string, string>> = Object.fromEntries(Object.entries(FILES).map(([path, url]) => [path.slice(path.lastIndexOf("/") + 1, -".svg".length), url]));

/** The least size a logo is drawn at (Decision 5); Pick your team's shrinks no further than its own floor. */
export const LOGO_MIN = 40;
export const PICK_LOGO_MIN = 96;
/** No logos from this text size up (Decision 7). */
export const LOGO_TEXT_UNDER = 150;
/** Clear space, px: to the block's edges, the VS disc and a score. */
export const LOGO_CLEAR = 8;

function logoUrl(nickname: string): string | null {
  const key = nickname.toLowerCase();
  return Object.hasOwn(URLS, key) ? (URLS[key] as string) : null;
}

/** The team's logo, a decoration in the current ink sized by `--logo` (styles.css), or null when the nickname has none. */
export function teamLogo(nickname: string): HTMLElement | null {
  const url = logoUrl(nickname);
  if (url === null) return null;
  const el = h("span", { class: "team-logo", "aria-hidden": "true" });
  el.style.webkitMaskImage = `url("${url}")`;
  el.style.maskImage = `url("${url}")`;
  return el;
}

/** The attribute that marks a block as its team's, for placeBlockLogos and placeFaceoffLogos; none when the nickname has no logo. */
export function logoAttr(nickname: string): { readonly "data-logo"?: string } {
  return logoUrl(nickname) === null ? {} : { "data-logo": nickname };
}

/** Marks a team block for placeBlockLogos, and returns it. */
export function markLogo(block: HTMLElement, nickname: string): HTMLElement {
  for (const [k, v] of Object.entries(logoAttr(nickname))) block.setAttribute(k, v);
  return block;
}

/** Kept, so the browser holds the files and a rebuilt block draws its logo in the same frame. */
const requested = new Map<string, HTMLImageElement>();

/** Requests logos ahead of the screen that shows them (every logo when no nicknames are given). Nothing waits for them. */
export function preloadLogos(nicknames?: readonly string[]): void {
  if (typeof Image === "undefined") return;
  for (const url of nicknames?.map(logoUrl) ?? Object.values(URLS)) {
    if (url === null || requested.has(url)) continue;
    const img = new Image();
    // CSS masks are fetched in CORS mode: the same mode here, or the file would be fetched twice.
    img.crossOrigin = "anonymous";
    img.src = url;
    requested.set(url, img);
  }
}

/** The words' boxes, to tell whether a logo moved one to another line or left it less room than it needs. */
function wordBoxes(words: readonly HTMLElement[]): { readonly height: number; readonly over: boolean }[] {
  return words.map((w) => ({ height: w.offsetHeight, over: w.scrollWidth > w.clientWidth }));
}
const same = (before: ReturnType<typeof wordBoxes>, after: ReturnType<typeof wordBoxes>): boolean => before.every((b, i) => b.height === after[i]?.height && (b.over || after[i]?.over === false));

/**
 * Puts the logo on every marked team block under `root` (Pick your team, the champion, the roster
 * and recap headers), left of the words or, on Pick your team, above them. `on`: false at 150% text
 * and up. A block whose words would wrap or shrink, or with no room for the logo, stays without.
 */
export function placeBlockLogos(root: ParentNode, on: boolean): void {
  if (!on) return;
  for (const block of root.querySelectorAll<HTMLElement>(".team-block")) {
    const logo = teamLogo(block.dataset["logo"] ?? "");
    if (logo === null || !(block.offsetWidth > 0)) continue;
    const words = [...block.querySelectorAll<HTMLElement>(".fo-city, .fo-name")];
    const before = wordBoxes(words);
    // The roster and recap headers: the average beside the block doesn't move to another line either.
    const head = block.closest<HTMLElement>(".recap-head");
    const headHeight = head?.offsetHeight;
    block.prepend(logo);
    block.classList.add("has-logo");
    const least = block.classList.contains("pick-block") ? PICK_LOGO_MIN : LOGO_MIN;
    if (logo.offsetWidth >= least && same(before, wordBoxes(words)) && head?.offsetHeight === headHeight) continue;
    logo.remove();
    block.classList.remove("has-logo");
  }
}

/** An element's place in its half, from layout offsets: the entrance animations' transforms don't count. */
function placeIn(el: HTMLElement, half: HTMLElement): { readonly left: number; readonly top: number } {
  let left = 0;
  let top = 0;
  for (let e: Element | null = el; e instanceof HTMLElement && e !== half; e = e.offsetParent) {
    left += e.offsetLeft;
    top += e.offsetTop;
  }
  return { left, top };
}

/**
 * Puts both teams' logos on a face-off band whose words are already fitted, or neither (Decision 8);
 * returns whether they are on. Desktop: at each half's outer edge, the side label and city beside it,
 * the nickname under both. Phone (`maxHeight`): above the side label, the band growing to at most
 * `maxHeight` px. `known`: the answer measured before for the same band and window, taken without a
 * layout read.
 */
export function placeFaceoffLogos(band: HTMLElement, o: { readonly on: boolean; readonly maxHeight?: number; readonly known?: boolean | undefined }): boolean {
  const words = [...band.querySelectorAll<HTMLElement>(".fo-words")];
  const clear = (): false => {
    for (const w of words) {
      w.classList.remove("has-logo");
      w.querySelector(".team-logo")?.remove();
    }
    return false;
  };
  clear();
  if (!o.on || o.known === false) return false;
  const halves = [...band.querySelectorAll<HTMLElement>(".fo-half")];
  const logos = halves.map((x) => teamLogo(x.dataset["logo"] ?? ""));
  if (halves.length !== 2 || words.length !== 2 || logos.some((x) => x === null)) return false;
  if (o.known === undefined && !(band.offsetWidth > 0)) return false;
  const text = [...band.querySelectorAll<HTMLElement>(".fo-side, .fo-city, .fo-name")];
  const before = o.known === true ? [] : wordBoxes(text);
  words.forEach((w, i) => {
    w.prepend(logos[i] as HTMLElement);
    if (o.maxHeight === undefined) w.classList.add("has-logo");
  });
  if (o.known === true) return true;
  if (logos.some((l) => (l as HTMLElement).offsetWidth < LOGO_MIN) || !same(before, wordBoxes(text))) return clear();
  if (o.maxHeight !== undefined) {
    // From the logo's top to the nickname's bottom, not the words' box: the hub's clips and shrinks (styles.css .hub-frame .fo-words).
    const need = Math.max(
      ...halves.map((half, i) => {
        const name = half.querySelector<HTMLElement>(".fo-name") as HTMLElement;
        return 2 * parseFloat(getComputedStyle(half).paddingTop) + placeIn(name, half).top + name.offsetHeight - placeIn(logos[i] as HTMLElement, half).top;
      }),
    );
    if (need > o.maxHeight) return clear();
    if (need > band.offsetHeight) band.style.setProperty("--fo-h", `${Math.ceil(need)}px`);
    return true;
  }
  // From each half's outer edge toward the seam: the VS disc's near side, less the clear space.
  const limit = band.clientWidth / 2 - (band.querySelector<HTMLElement>(".fo-vs")?.offsetWidth ?? 0) / 2 - LOGO_CLEAR;
  const fits = halves.every((half, i) => {
    const away = half.classList.contains("away");
    const span = (el: HTMLElement): { readonly from: number; readonly to: number } => {
      const { left } = placeIn(el, half);
      return away ? { from: left, to: left + el.offsetWidth } : { from: half.offsetWidth - left - el.offsetWidth, to: half.offsetWidth - left };
    };
    const logo = logos[i] as HTMLElement;
    const name = half.querySelector<HTMLElement>(".fo-name") as HTMLElement;
    const row = Math.max(...[logo, ...half.querySelectorAll<HTMLElement>(".fo-side, .fo-city")].map((el) => span(el).to));
    const score = half.querySelector<HTMLElement>(".fo-score");
    // The words' box holds the row and the half's gap follows it: a px of slack for the offsets' rounding.
    if (score !== null && (span(score).from < row + LOGO_CLEAR - 1 || span(score).to > limit)) return false;
    return row <= limit && placeIn(logo, half).top >= LOGO_CLEAR && placeIn(name, half).top + name.offsetHeight <= half.offsetHeight - LOGO_CLEAR;
  });
  return fits ? true : clear();
}
