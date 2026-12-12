// Dense tables on a phone (docs/specs/m2-phone-layout.md, Every screen, "Dense tables on a phone"):
// no table scrolls sideways. When a table is wider than its box, its columns drop right to left in
// the table's own priority order (`data-drop`, never the name or the sorted column); when the rest
// still overflow, or at 200% text, each row becomes two lines: the name, then "label value" pairs.
// Measured on the live DOM after layout: the table (offsetWidth, scrollWidth) against its box's content width.

/** A table's droppable columns, in the order they go (`data-drop="5,1"`): never column 0, the name. */
export function dropOrder(attr: string | undefined): number[] {
  if (attr === undefined || attr.trim() === "") return [];
  return attr
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
}

/** True when `table` is wider than its parent's content box: it would scroll or spill sideways. */
export function tableOver(table: HTMLElement): boolean {
  const box = table.parentElement;
  if (box === null) return false;
  const cs = getComputedStyle(box);
  const avail = box.clientWidth - (parseFloat(cs.paddingLeft) || 0) - (parseFloat(cs.paddingRight) || 0);
  return table.offsetWidth > avail + 0.5 || table.scrollWidth > table.clientWidth + 0.5;
}

/** The words a header cell names its column by (the nickname, where the cell carries a code too). */
function headWord(cell: Element): string {
  return (cell.querySelector(".nick")?.textContent ?? cell.textContent ?? "").trim();
}

/**
 * Fits one dense table: back to its full form, then columns dropped in its order while it overflows,
 * then the two-line form (`lines`) when it still does or when `lines` is asked for (200% text). The
 * two-line form shows every column again: there is room for each pair, and no fact is hidden.
 * Returns the form it settled on.
 */
export function fitDenseTable(table: HTMLElement, lines: boolean): "full" | "dropped" | "lines" {
  table.classList.remove("lines");
  const rows = [...table.querySelectorAll<HTMLElement>("tr")];
  for (const c of table.querySelectorAll<HTMLElement>(".drop")) c.classList.remove("drop");
  const head = rows[0];
  if (head === undefined) return "full";
  if (!lines) {
    if (!tableOver(table)) return "full";
    for (const i of dropOrder(table.dataset["drop"])) {
      for (const r of rows) r.children[i]?.classList.add("drop");
      if (!tableOver(table)) return "dropped";
    }
    for (const c of table.querySelectorAll<HTMLElement>(".drop")) c.classList.remove("drop");
  }
  const labels = [...head.children].map(headWord);
  head.classList.add("head");
  for (const r of rows.slice(1)) [...r.children].forEach((c, i) => i > 0 && c.setAttribute("data-label", labels[i] ?? ""));
  table.classList.add("lines");
  return "lines";
}
