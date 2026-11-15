// A Canvas 2D stand-in for drawing tests: records every paint operation with the full drawing
// state at that moment (style, width, dash, alpha, font, join, transform applied to the points),
// plus every call that DESIGN.md bans on the field (gradients, patterns, shadows). The tests read
// the recorded ops, not the code that made them.

export type Pt = readonly [number, number];

export interface Sub {
  /** Points along the subpath in canvas px (arcs and ellipses sampled). */
  readonly pts: Pt[];
  readonly closed: boolean;
  /** Set when the subpath is a single arc or ellipse: its canvas center and radii. */
  readonly round?: { readonly cx: number; readonly cy: number; readonly rx: number; readonly ry: number; readonly full: boolean } | undefined;
  /** Set when the subpath came from rect(). */
  readonly rect?: { readonly x: number; readonly y: number; readonly w: number; readonly h: number } | undefined;
}

interface State {
  fillStyle: unknown;
  strokeStyle: unknown;
  lineWidth: number;
  globalAlpha: number;
  font: string;
  lineJoin: string;
  lineCap: string;
  textAlign: string;
  textBaseline: string;
  shadowBlur: number;
  shadowColor: string;
  shadowOffsetX: number;
  shadowOffsetY: number;
  filter: string;
  globalCompositeOperation: string;
  dash: number[];
  m: [number, number, number, number, number, number];
}

export interface Op {
  readonly i: number;
  readonly op: "fillRect" | "strokeRect" | "fill" | "stroke" | "fillText" | "strokeText";
  readonly style: string;
  readonly width: number;
  readonly dash: readonly number[];
  readonly alpha: number;
  readonly font: string;
  readonly join: string;
  readonly cap: string;
  readonly align: string;
  readonly baseline: string;
  readonly subs: readonly Sub[];
  readonly text?: string;
  /** Canvas position of text (transform applied). */
  readonly at?: Pt;
  /** Whether the transform at the time had any rotation or skew. */
  readonly rotated: boolean;
  /** Uniform scale of the transform (1 when untransformed). */
  readonly scale: number;
}

export interface Recording {
  readonly g: CanvasRenderingContext2D;
  readonly ops: Op[];
  /** Names of banned calls made (createLinearGradient, createRadialGradient, createConicGradient, createPattern). */
  readonly banned: string[];
  /** Any non-color fill or stroke style assigned (a gradient or pattern object). */
  readonly nonColorStyles: unknown[];
  /** Shadow or filter settings in effect at any paint op. */
  readonly effects: string[];
}

const ARC_STEPS = 48;

/** A subpath while it is being built. */
interface MSub {
  pts: Pt[];
  closed: boolean;
  round?: Sub["round"];
  rect?: Sub["rect"];
}

export function recorder(): Recording {
  const ops: Op[] = [];
  const banned: string[] = [];
  const nonColorStyles: unknown[] = [];
  const effects: string[] = [];
  let st: State = {
    fillStyle: "#000000",
    strokeStyle: "#000000",
    lineWidth: 1,
    globalAlpha: 1,
    font: "10px sans-serif",
    lineJoin: "miter",
    lineCap: "butt",
    textAlign: "start",
    textBaseline: "alphabetic",
    shadowBlur: 0,
    shadowColor: "rgba(0, 0, 0, 0)",
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: "none",
    globalCompositeOperation: "source-over",
    dash: [],
    m: [1, 0, 0, 1, 0, 0],
  };
  const stack: State[] = [];
  let subs: MSub[] = [];
  let cur: MSub | null = null;

  const tx = (x: number, y: number): Pt => {
    const [a, b, c, d, e, f] = st.m;
    return [a * x + c * y + e, b * x + d * y + f];
  };
  const mul = (n: [number, number, number, number, number, number]): void => {
    const [a, b, c, d, e, f] = st.m;
    const [A, B, C, D, E, F] = n;
    st.m = [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];
  };
  const scaleOf = (): number => Math.sqrt(Math.abs(st.m[0] * st.m[3] - st.m[1] * st.m[2]));
  const rotated = (): boolean => Math.abs(st.m[1]) > 1e-9 || Math.abs(st.m[2]) > 1e-9;
  const newSub = (): MSub => {
    cur = { pts: [], closed: false };
    subs.push(cur);
    return cur;
  };
  const curve = (cx: number, cy: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw: boolean): void => {
    let sweep = a1 - a0;
    if (!ccw && sweep < 0) sweep += 2 * Math.PI;
    if (ccw && sweep > 0) sweep -= 2 * Math.PI;
    if (Math.abs(a1 - a0) >= 2 * Math.PI - 1e-9) sweep = ccw ? -2 * Math.PI : 2 * Math.PI;
    const full = Math.abs(sweep) >= 2 * Math.PI - 1e-6;
    const s = cur !== null && cur.pts.length > 0 ? cur : newSub();
    const fresh = s.pts.length === 0;
    for (let k = 0; k <= ARC_STEPS; k++) {
      const a = a0 + (sweep * k) / ARC_STEPS;
      const ux = rx * Math.cos(a);
      const uy = ry * Math.sin(a);
      const x = cx + ux * Math.cos(rot) - uy * Math.sin(rot);
      const y = cy + ux * Math.sin(rot) + uy * Math.cos(rot);
      s.pts.push(tx(x, y));
    }
    if (fresh) {
      const c = tx(cx, cy);
      const k = scaleOf();
      s.round = { cx: c[0], cy: c[1], rx: rx * k, ry: ry * k, full };
    }
  };
  const styleStr = (v: unknown): string => (typeof v === "string" ? v : "[object]");
  const snapshot = (op: Op["op"], style: unknown, extra: Partial<Op> = {}): void => {
    if (st.shadowBlur > 0 || st.shadowOffsetX !== 0 || st.shadowOffsetY !== 0) effects.push(`shadow blur ${st.shadowBlur} offset ${st.shadowOffsetX},${st.shadowOffsetY} ${st.shadowColor}`);
    if (st.filter !== "none" && st.filter !== "") effects.push(`filter ${st.filter}`);
    ops.push({
      i: ops.length,
      op,
      style: styleStr(style).toUpperCase(),
      width: st.lineWidth * scaleOf(),
      dash: st.dash.map((d) => d * scaleOf()),
      alpha: st.globalAlpha,
      font: st.font,
      join: st.lineJoin,
      cap: st.lineCap,
      align: st.textAlign,
      baseline: st.textBaseline,
      subs: subs.map((s) => ({ ...s, pts: [...s.pts] })),
      rotated: rotated(),
      scale: scaleOf(),
      ...extra,
    });
  };
  const rectSub = (x: number, y: number, w: number, h: number): Sub => {
    const p = [tx(x, y), tx(x + w, y), tx(x + w, y + h), tx(x, y + h)];
    const xs = p.map((q) => q[0]);
    const ys = p.map((q) => q[1]);
    const x0 = Math.min(...xs);
    const y0 = Math.min(...ys);
    return { pts: [...p, p[0] as Pt], closed: true, rect: { x: x0, y: y0, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0 } };
  };

  const methods: Record<string, (...a: never[]) => unknown> = {
    save: () => void stack.push({ ...st, dash: [...st.dash], m: [...st.m] }),
    restore: () => {
      const s = stack.pop();
      if (s !== undefined) st = s;
    },
    beginPath: () => {
      subs = [];
      cur = null;
    },
    closePath: () => {
      if (cur !== null) {
        cur.closed = true;
        const first = cur.pts[0];
        if (first !== undefined) cur.pts.push(first);
      }
    },
    moveTo: (x: number, y: number) => void newSub().pts.push(tx(x, y)),
    lineTo: (x: number, y: number) => {
      const s = cur ?? newSub();
      s.pts.push(tx(x, y));
      s.round = undefined;
    },
    quadraticCurveTo: (_cx: number, _cy: number, x: number, y: number) => void (cur ?? newSub()).pts.push(tx(x, y)),
    bezierCurveTo: (_a: number, _b: number, _c: number, _d: number, x: number, y: number) => void (cur ?? newSub()).pts.push(tx(x, y)),
    arc: (x: number, y: number, r: number, a0: number, a1: number, ccw = false) => {
      cur = null;
      curve(x, y, r, r, 0, a0, a1, ccw);
    },
    ellipse: (x: number, y: number, rx: number, ry: number, rot: number, a0: number, a1: number, ccw = false) => {
      cur = null;
      curve(x, y, rx, ry, rot, a0, a1, ccw);
    },
    rect: (x: number, y: number, w: number, h: number) => {
      const s = rectSub(x, y, w, h);
      subs.push({ ...s, pts: [...s.pts] });
      cur = null;
    },
    roundRect: (x: number, y: number, w: number, h: number) => {
      const s = rectSub(x, y, w, h);
      subs.push({ ...s, pts: [...s.pts] });
      cur = null;
    },
    fill: () => snapshot("fill", st.fillStyle),
    stroke: () => snapshot("stroke", st.strokeStyle),
    fillRect: (x: number, y: number, w: number, h: number) => {
      const saved = subs;
      subs = [rectSub(x, y, w, h)];
      snapshot("fillRect", st.fillStyle);
      subs = saved;
    },
    strokeRect: (x: number, y: number, w: number, h: number) => {
      const saved = subs;
      subs = [rectSub(x, y, w, h)];
      snapshot("strokeRect", st.strokeStyle);
      subs = saved;
    },
    clearRect: () => undefined,
    clip: () => undefined,
    fillText: (s: string, x: number, y: number) => {
      const saved = subs;
      subs = [];
      snapshot("fillText", st.fillStyle, { text: s, at: tx(x, y) });
      subs = saved;
    },
    strokeText: (s: string, x: number, y: number) => {
      const saved = subs;
      subs = [];
      snapshot("strokeText", st.strokeStyle, { text: s, at: tx(x, y) });
      subs = saved;
    },
    measureText: ((s: string) => {
      const px = Number(/(\d+(?:\.\d+)?)px/.exec(st.font)?.[1] ?? 10);
      return { width: s.length * px * 0.6, actualBoundingBoxAscent: px * 0.75, actualBoundingBoxDescent: px * 0.25 };
    }) as never,
    setLineDash: ((d: number[]) => {
      st.dash = [...d];
    }) as never,
    getLineDash: () => [...st.dash],
    translate: (x: number, y: number) => mul([1, 0, 0, 1, x, y]),
    scale: (x: number, y: number) => mul([x, 0, 0, y, 0, 0]),
    rotate: (a: number) => mul([Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]),
    transform: (a: number, b: number, c: number, d: number, e: number, f: number) => mul([a, b, c, d, e, f]),
    setTransform: ((a: number | DOMMatrix2DInit = 1, b = 0, c = 0, d = 1, e = 0, f = 0) => {
      if (typeof a === "object") st.m = [a.a ?? 1, a.b ?? 0, a.c ?? 0, a.d ?? 1, a.e ?? 0, a.f ?? 0];
      else st.m = [a, b, c, d, e, f];
    }) as never,
    resetTransform: () => {
      st.m = [1, 0, 0, 1, 0, 0];
    },
    createLinearGradient: () => {
      banned.push("createLinearGradient");
      return { addColorStop: () => undefined };
    },
    createRadialGradient: () => {
      banned.push("createRadialGradient");
      return { addColorStop: () => undefined };
    },
    createConicGradient: () => {
      banned.push("createConicGradient");
      return { addColorStop: () => undefined };
    },
    createPattern: () => {
      banned.push("createPattern");
      return {};
    },
    drawImage: () => void banned.push("drawImage"),
    putImageData: () => void banned.push("putImageData"),
  };

  const g = new Proxy({} as Record<string, unknown>, {
    get(_t, prop: string) {
      if (prop in methods) return methods[prop];
      if (prop === "canvas") return { width: 4000, height: 4000 };
      if (prop === "lineDashOffset") return 0;
      if (prop in st) return (st as unknown as Record<string, unknown>)[prop];
      return () => undefined;
    },
    set(_t, prop: string, value: unknown) {
      if ((prop === "fillStyle" || prop === "strokeStyle") && typeof value !== "string") nonColorStyles.push(value);
      (st as unknown as Record<string, unknown>)[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { g, ops, banned, nonColorStyles, effects };
}

/** Even-odd point-in-polygon. */
function inside(pts: readonly Pt[], x: number, y: number): boolean {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i] as Pt;
    const [xj, yj] = pts[j] as Pt;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** The color of the last filled area (fillRect or fill) that covers the canvas point, or null. */
export function paintAt(ops: readonly Op[], x: number, y: number, until = Infinity): { style: string; op: Op } | null {
  let hit: { style: string; op: Op } | null = null;
  for (const o of ops) {
    if (o.i >= until) break;
    if (o.op !== "fillRect" && o.op !== "fill") continue;
    if (o.alpha < 1) continue;
    let n = 0;
    for (const s of o.subs) if (inside(s.pts, x, y)) n++;
    if (n % 2 === 1) hit = { style: o.style, op: o };
  }
  return hit;
}

/** Distance from point to segment. */
export function segDist(p: Pt, a: Pt, b: Pt): number {
  const [px, py] = p;
  const [ax, ay] = a;
  const [bx, by] = b;
  const dx = bx - ax;
  const dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Every straight segment of a stroke op, in canvas px. */
export function segments(o: Op): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  for (const s of o.subs) for (let k = 1; k < s.pts.length; k++) out.push([s.pts[k - 1] as Pt, s.pts[k] as Pt]);
  return out;
}

/** The px size in a CSS font string. */
export function fontPx(font: string): number {
  return Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? NaN);
}

/** The numeric weight in a CSS font string (bold = 700, none = 400). */
export function fontWeight(font: string): number {
  const m = /(?:^|\s)(\d{3})(?:\s)/.exec(font);
  if (m !== null) return Number(m[1]);
  if (/\bbold\b/.test(font)) return 700;
  return 400;
}

/**
 * How far a drawn mark reaches from its center, measured from the recorded 5 px outline stroke
 * (the outermost stroke of an O or X): `radial`, its farthest point in any direction (what a ring
 * around it must clear), and `vertical`, its farthest point straight up or down (what a label above
 * or below it must clear). Round caps and circles reach half the width past the path; butt ends
 * only sideways, square ends half the width along and across.
 */
export function strokeReach(o: Op, c: Pt, circle: boolean): { radial: number; vertical: number } {
  const h = o.width / 2;
  const pts = o.subs.flatMap((s) => s.pts);
  const tip = Math.max(...pts.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1])));
  const up = Math.max(...pts.map((q) => Math.abs(q[1] - c[1])));
  if (circle || o.cap === "round") return { radial: tip + h, vertical: up + h };
  if (o.cap === "square") return { radial: Math.hypot(tip + h, h), vertical: up + h * Math.SQRT2 };
  return { radial: Math.hypot(tip, h), vertical: up + h * Math.SQRT1_2 };
}
