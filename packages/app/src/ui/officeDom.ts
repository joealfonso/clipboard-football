// The front office's parts as DOM (docs/specs/m6a-screens-build.md): the free agents table. The
// builder takes the words office.ts derived from the worker's replies and returns elements; it decides
// nothing and keeps no state. Sizes come from styles.css.

import { h } from "./dom";
import { shortName } from "./draftRoom";
import { freeLineName, type FreeLine } from "./office";

/** Free agents: Name, Pos, OVR, On your team. One tab stop; the highlighted line is its active descendant. */
export function freeTable(lines: readonly FreeLine[], o: { readonly sel: number; readonly label: string; readonly onRow: (i: number) => void }): HTMLElement {
  const head = h("tr", {}, ...[["Name", "name"], ["Pos", ""], ["OVR", "num"], ["On your team", "depth"]].map(([c, cls]) => h("th", { scope: "col", class: cls as string }, c as string)));
  const body = h("tbody", {});
  lines.forEach((l, i) => {
    const sel = i === o.sel;
    const tr = h(
      "tr",
      { id: `fa-${l.p.id}`, class: sel ? "sel" : "", "aria-selected": sel ? "true" : "false", "aria-label": freeLineName(l) },
      h("td", { class: "name" }, shortName(l.p.name)),
      h("td", {}, l.p.position),
      h("td", { class: "num" }, String(l.p.overall)),
      h("td", { class: "depth" }, l.team),
    );
    tr.addEventListener("click", () => o.onRow(i));
    body.append(tr);
  });
  const at = lines[o.sel];
  return h("table", { class: "free-agents franchise-roster dense roster", role: "grid", tabindex: "0", "aria-label": o.label, "aria-activedescendant": at === undefined ? undefined : `fa-${at.p.id}` }, h("thead", {}, head), body);
}
