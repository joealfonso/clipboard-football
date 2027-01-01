// The front office's parts as DOM (docs/specs/m6a-screens-build.md): the free agents and who goes
// tables. Each builder takes the words office.ts derived from the worker's replies and returns
// elements; none decides anything or keeps state. Sizes come from styles.css.

import type { PlayerView, FreeAgent } from "@clipboard-football/shared";
import { h } from "./dom";
import { shortName } from "./draftRoom";
import { freeLineName, whoLineName, type FreeLine, type WhoLine } from "./office";

interface TableOptions {
  readonly sel: number;
  readonly label: string;
  readonly onRow: (i: number, e: MouseEvent) => void;
}
interface Line {
  readonly p: PlayerView | FreeAgent;
  readonly name: string;
  readonly last: string;
  readonly tags?: readonly string[];
  readonly off?: boolean;
}

/** Name, Pos, OVR and one more column. One tab stop; the highlighted line is its active descendant. */
function menTable(lines: readonly Line[], last: string, id: string, o: TableOptions): HTMLElement {
  const head = h("tr", {}, ...[["Name", "name"], ["Pos", ""], ["OVR", "num"], [last, "depth"]].map(([c, cls]) => h("th", { scope: "col", class: cls as string }, c as string)));
  const body = h("tbody", {});
  lines.forEach((l, i) => {
    const sel = i === o.sel;
    const tr = h(
      "tr",
      { id: `${id}-${l.p.id}`, class: `${sel ? "sel" : ""}${l.off === true ? " cant" : ""}`.trim(), "aria-selected": sel ? "true" : "false", "aria-disabled": l.off === true ? "true" : undefined, "aria-label": l.name },
      h("td", { class: "name" }, shortName(l.p.name), ...(l.tags ?? []).map((t) => h("span", { class: "guy-tag" }, ` ${t}`))),
      h("td", {}, l.p.position),
      h("td", { class: "num" }, String(l.p.overall)),
      h("td", { class: "depth" }, l.last),
    );
    tr.addEventListener("click", (e) => o.onRow(i, e));
    body.append(tr);
  });
  const at = lines[o.sel];
  return h("table", { class: "free-agents franchise-roster dense roster", role: "grid", tabindex: "0", "aria-label": o.label, "aria-activedescendant": at === undefined ? undefined : `${id}-${at.p.id}` }, h("thead", {}, head), body);
}

export function freeTable(lines: readonly FreeLine[], o: TableOptions): HTMLElement {
  return menTable(lines.map((l) => ({ p: l.p, name: freeLineName(l), last: l.team })), "On your team", "fa", o);
}

/** A man who can't go says so beside his name; the status line says why. `guy`: your guy's id. */
export function whoTable(lines: readonly WhoLine[], guy: string | null, o: TableOptions): HTMLElement {
  return menTable(lines.map((l) => ({ p: l.p, name: whoLineName(l, l.p.id === guy), last: l.depth, off: l.off !== null, tags: [...(l.p.id === guy ? ["Your guy"] : []), ...(l.off === null ? [] : ["Can't go"])] })), "Depth", "who", o);
}
