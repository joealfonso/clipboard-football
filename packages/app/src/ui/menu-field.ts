// The field the desktop menus lie on (docs/specs/m2-game-day-ui.md, section 9): the game's own field,
// seen flat from above, with nothing on it but paint. Static: painted when a menu screen shows, when the
// window or the board on it changes and when the fonts arrive. It decides nothing and has no loop.

import { drawField, type FieldScene, type View } from "./field";
import { COLUMN_YARDS } from "./layout";
import { COLOR } from "./tokens";

/** Yards of field a window shows from top to bottom at least, and the yard line at its middle. */
export const MENU_FIELD = { yards: 50, middle: 50, shadowX: 10, shadowY: 12 } as const;

/** GD48: the view that covers a `w` by `h` window, the field centered both ways on the 50. */
export function menuFieldView(w: number, h: number): View {
  const s = Math.max(w / COLUMN_YARDS, h / MENU_FIELD.yards);
  const columnWidth = COLUMN_YARDS * s;
  return { s, ox: (w - columnWidth) / 2, width: w, height: h, columnWidth, cameraY: MENU_FIELD.middle + h / s / 2, markPx: 0 };
}

/** The clipboard's box on the window, and its corner radius. */
export interface BoardBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly radius: number;
}

/** GD48: paint only: no teams, no line of scrimmage, no line to gain. */
const SCENE: FieldScene = { los: 0, firstDown: null, bottomName: "", topName: "", endZoneYards: 10, lines: false };

/**
 * Paints the field over the whole canvas, and under the clipboard, when there is one, its flat
 * shadow (GD50). False when the canvas has no 2D context: the caller's flat turf shows instead.
 */
export function paintMenuField(canvas: HTMLCanvasElement, w: number, h: number, dpr: number, board: BoardBox | null): boolean {
  const g = canvas.getContext("2d");
  if (g === null) return false;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawField(g, menuFieldView(w, h), SCENE, 1);
  if (board !== null) {
    g.fillStyle = COLOR.clipShadow;
    g.beginPath();
    g.roundRect(board.left + MENU_FIELD.shadowX, board.top + MENU_FIELD.shadowY, board.width, board.height, board.radius);
    g.fill();
  }
  return true;
}
