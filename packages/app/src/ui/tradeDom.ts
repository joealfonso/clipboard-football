// The trade screen's parts as DOM (docs/specs/m4-franchise-screens.md F10): the offer, the value
// meter (trade.valueMeter, A7), a roster table and the partner line. Each builder takes the words and
// numbers trade.ts derived from the worker's replies and returns elements; none decides anything or
// keeps state. Colors come from tokens (fillOf), sizes from styles.css.

import type { PlayerView, TeamId } from "@clipboard-football/shared";
import { h, swatch } from "./dom";
import { fillOf } from "./draftDom";
import { shortName } from "./draftRoom";
import { gapText, meterFill, partnerWord, spokenGap, tradeLineName, type TradeLine } from "./trade";

/** One side of the offer: its heading and a line per player, full names (F10 Long names), or a dash. */
export function offerSide(heading: string, players: readonly PlayerView[], cls: string): HTMLElement {
  return h(
    "div",
    { class: `trade-offer-side ${cls}` },
    h("p", { class: "section-label" }, heading),
    players.length === 0 ? h("p", { class: "soft trade-offer-none" }, "No one yet") : h("ul", { class: "trade-offer-list" }, ...players.map((p) => h("li", {}, h("span", { class: "trade-pos" }, p.position), ` ${p.name} `, h("span", { class: "num" }, String(p.overall))))),
  );
}

/**
 * The value meter (A7, amended 2026-12-12): "Change in roster value". Your side: your signed change in
 * display 28 with "You" and one bar from the center toward your end on color.track, filled chalkSoft,
 * scaled by `max` (motion.json trade.meterMax). Their side: no track, no bar, no number: the partner's
 * nickname and one word ("They gain", "They lose", "No change") in type.result, chalk. The partner's gap
 * is read for its sign only and appears in no text or attribute (FR27). No difference sentence, no sum,
 * no margin (N1, FR20).
 */
export function valueMeter(m: { readonly user: number; readonly partner: number }, partnerNick: string, max: number): HTMLElement {
  const fill = meterFill(m, max).user;
  const el = h("span", { class: "meter-fill" });
  el.style.width = `${Math.round(fill * 100)}%`;
  const word = partnerWord(m.partner);
  const label = `Change in roster value. You: ${spokenGap(m.user)}. ${partnerNick}: ${word.toLowerCase()}.`;
  return h(
    "div",
    { class: "trade-meter", role: "group", "aria-label": label },
    h("p", { class: "section-label meter-head", "aria-hidden": "true" }, "Change in roster value"),
    h(
      "div",
      { class: "meter-row", "aria-hidden": "true" },
      h("span", { class: "meter-team" }, "You"),
      h("span", { class: "meter-val" }, gapText(m.user)),
      h("span", { class: "meter-bar user" }, el),
      // One group, so a phone wraps their word and name together (styles.css); no box of its own on desktop.
      h("span", { class: "meter-their" }, h("span", { class: "meter-word" }, word), h("span", { class: "meter-team" }, partnerNick)),
    ),
  );
}

/** "With: [swatch] Red Mesa Comets, 2-2" as a pointer button for P (Partner), first in the focus order (F10 Accessibility). */
export function partnerLine(o: { readonly id: TeamId | null; readonly nickname: string; readonly name: string; readonly record: string }): HTMLElement {
  const words = o.id === null ? "No team chosen" : `${o.name}${o.record === "" ? "" : `, ${o.record}`}`;
  return h(
    "button",
    { class: "legend-key trade-partner", type: "button", "data-key": "P", "aria-label": `Partner: ${words}. Change partner`, "aria-keyshortcuts": "P" },
    h("span", { class: "trade-with" }, "With:"),
    o.id === null ? null : swatch(fillOf(o.id, o.nickname)),
    h("span", { class: "trade-partner-name" }, words),
    h("kbd", {}, "P"),
    h("span", { class: "chip-label" }, "Partner"),
  );
}

/**
 * One roster (A2 dense table): Pos, Depth, Name, OVR and "In the offer" in words (weight 600 on the
 * line). `sel` is the highlighted line on the focused side only (one gold cursor, A1), -1 otherwise.
 */
export function tradeTable(lines: readonly TradeLine[], o: { readonly side: "user" | "partner"; readonly sel: number; readonly label: string; readonly onRow: (i: number, e: MouseEvent) => void }): HTMLElement {
  const head = h("tr", {}, ...[["Pos", ""], ["Depth", ""], ["Name", ""], ["OVR", "num"], ["", "offer"]].map(([c, cls]) => h("th", { scope: "col", class: cls as string }, c as string)));
  const body = h("tbody", {});
  lines.forEach((l, i) => {
    const sel = i === o.sel;
    const tr = h(
      "tr",
      { id: `tr-${o.side}-${l.p.id}`, class: `${sel ? "sel" : ""}${l.inOffer ? " offered" : ""}`.trim(), "aria-selected": sel ? "true" : "false", "aria-label": tradeLineName(l) },
      h("td", {}, l.p.position),
      h("td", {}, l.depth),
      h("td", { class: "name" }, shortName(l.p.name)),
      h("td", { class: "num" }, String(l.p.overall)),
      h("td", { class: "offer" }, l.inOffer ? "In the offer" : ""),
    );
    tr.addEventListener("click", (e) => o.onRow(i, e));
    body.append(tr);
  });
  // `data-drop`: the column a phone drops first when the table is too wide (denseTable.ts): Depth.
  return h("table", { class: "trade-table dense roster", "aria-label": o.label, "data-drop": "1" }, h("thead", {}, head), body);
}
