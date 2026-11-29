// The drawing pass: turn a projected scene into pencil marks on a Page. This is where the
// existing stroke harness takes over; everything above it is geometry.
//
// Order follows the tonedThenLined rule: the (rare) tone goes down first, then lines, so the
// stump never smears linework.
import type { Pt } from '../core/geom.ts';
import { pointInPoly } from '../core/geom.ts';
import type { Page, StrokeOpts } from '../sdk/page.ts';
import { letter } from '../sdk/lettering.ts';
import type { Camera } from './camera.ts';
import { type GBuffer, cover } from './gbuffer.ts';
import type { EdgeKind, Line } from './lines.ts';
import { partAt, type Projected } from './project.ts';
import type { PenName, Resolved } from './scene.ts';
import { length, normalize, sub } from './math.ts';

export interface View {
  cam: Camera; res: Resolved;
  /** The panel's G-buffer. */
  g: GBuffer;
  /** Every G-buffer, finest first, ending with `g`: look points up with `partAt(v.gs, ...)`. */
  gs: GBuffer[];
  lines: Line[]; proj: Projected;
}

export interface InkStyle {
  /** Pens for scene curves (eyes, hair strands, chart marks). */
  pens: Record<PenName, StrokeOpts>;
  /** Pens for extracted lines, by why the line is there. */
  edges: Record<EdgeKind, StrokeOpts>;
  /** Light comes from here (page direction); contours on the far side are drawn heavier. */
  light: Pt;
  /** How much heavier the shadow side of a contour gets (0 = even line). */
  weightShift: number;
  /** Where the light comes from in the scene (world direction), for accents that read the surface. */
  sun: readonly [number, number, number];
  /** At most this many accents (patches of tone) per panel. Shading is rare on purpose. */
  accentBudget: number;
}

const base: StrokeOpts = { wobble: 0.05, tremor: 0.005, flutter: 0.06, passes: 1, overshoot: 0.15 };
export const ANIME: InkStyle = {
  pens: {
    contour: { ...base, pencil: '2B', pressure: 0.85, width: 1.0, taper: [1.2, 1.8] },
    inner: { ...base, pencil: '2B', pressure: 0.72, width: 0.82, taper: [0.9, 1.4] },
    fine: { ...base, pencil: 'HB', pressure: 0.68, width: 0.7, taper: [0.6, 1.0], overshoot: 0.05 },
    hair: { ...base, pencil: '2B', pressure: 0.74, width: 0.72, taper: [0.4, 2.6], flutter: 0.1 },
    heavy: { ...base, pencil: '4B', pressure: 0.92, width: 1.12, taper: [0.5, 1.0], wobble: 0.02, overshoot: 0 },
    soft: { ...base, pencil: 'HB', pressure: 0.42, width: 0.68, taper: [1, 1.5] },
    room: { ...base, pencil: 'HB', pressure: 0.6, width: 0.8, taper: [1.4, 1.8], wobble: 0.08 },
  },
  edges: {
    sil: { ...base, pencil: '2B', pressure: 0.86, width: 1.0, taper: [1.3, 1.9] },
    inner: { ...base, pencil: '2B', pressure: 0.7, width: 0.84, taper: [1.2, 1.6] },
    set: { ...base, pencil: '2B', pressure: 0.72, width: 0.84, taper: [0.9, 1.2] },
    crease: { ...base, pencil: 'HB', pressure: 0.62, width: 0.78, taper: [1.0, 1.4] },
  },
  light: [-0.55, -0.83],
  sun: normalize([-0.45, 0.65, 0.62]),
  weightShift: 0.3,
  accentBudget: 2,
};

/**
 * How strongly to draw something at detail `d` when the panel's focus is at `focus`: things well
 * below the focus fade, like an artist leaving the background light and loose. 1 = full, 0 = skip.
 */
export function fadeFor(focus: number, d: number) {
  const k = 1 - 0.5 * Math.max(0, focus - d - 0.35);
  return k < 0.22 ? 0 : Math.min(1, k);
}

/** Draw a projected scene: accents, then lines, then curves and labels. */
export function inkView(p: Page, v: View, style: InkStyle = ANIME, o: { hide?: (path: string) => boolean } = {}) {
  const hide = o.hide ?? (() => false);
  const accents = v.proj.accents.filter((a) => !hide(a.path));
  if (accents.length > style.accentBudget)
    throw new Error(`${accents.length} accents (${accents.map((a) => a.path).join(', ')}) exceed the panel budget of ${style.accentBudget}. Shading draws the eye; spend it on purpose.`);
  p.group('fills', () => inkFills(p, v, hide));
  p.group('tone', () => accents.forEach((a) => inkAccent(p, v, a, style)));
  p.group('lines', () => inkLines(p, v, style, hide));
  p.group('curves', () => inkCurves(p, v, style, hide));
  p.group('labels', () => v.proj.labels.filter((l) => !hide(l.path)).forEach((l) => {
    const f = fadeFor(v.res.focus, l.detail);
    if (f) letter(p.pen(style.pens.fine), l.text, l.at, { ...style.pens.fine, size: l.size, align: l.align, pressure: 0.7 * f });
  }));
}

/**
 * Spot blacks: each solid with `ink.fill`, filled flat where the G-buffer sees it. The mask is the
 * part's own samples (finest buffer first), so the fill stops exactly at its outline.
 */
function inkFills(p: Page, v: View, hide: (path: string) => boolean) {
  const want = v.res.parts.filter((q) => q.ink.fill && !hide(q.path));
  if (!want.length) return;
  const ids = new Set(want.map((q) => q.index));
  // One pass over the buffers for every filled part's screen box.
  const box = new Map<number, [number, number, number, number]>();
  // Moments of each shape, so the lead can run along it (a brow is filled lengthwise, not across).
  const mom = new Map<number, [number, number, number, number, number, number, number]>();
  for (const g of v.gs)
    for (let j = 0; j < g.h; j++)
      for (let i = 0; i < g.w; i++) {
        const id = g.id[j * g.w + i];
        if (!ids.has(id)) continue;
        const x = g.x0 + (i + 0.5) * g.cell, y = g.y0 + (j + 0.5) * g.cell;
        if (partAt(v.gs, x, y) !== id) continue;
        const b = box.get(id) ?? [Infinity, Infinity, -Infinity, -Infinity];
        box.set(id, [Math.min(b[0], x), Math.min(b[1], y), Math.max(b[2], x), Math.max(b[3], y)]);
        const m = mom.get(id) ?? [0, 0, 0, 0, 0, 0, 0];
        m[0]++; m[6] += g.cell * g.cell; m[1] += x; m[2] += y; m[3] += x * x; m[4] += y * y; m[5] += x * y;
        mom.set(id, m);
      }
  for (const q of want) {
    const b = box.get(q.index);
    if (!b) continue;
    const fade = fadeFor(v.res.focus, q.detail);
    if (!fade) continue;
    const pad = 0.3, size = Math.min(b[2] - b[0], b[3] - b[1]);
    const poly: Pt[] = [[b[0] - pad, b[1] - pad], [b[2] + pad, b[1] - pad], [b[2] + pad, b[3] + pad], [b[0] - pad, b[3] + pad]];
    const [n, sx, sy, sxx, syy, sxy, area] = mom.get(q.index)!;
    const cxx = sxx / n - (sx / n) ** 2, cyy = syy / n - (sy / n) ** 2, cxy = sxy / n - (sx / n) * (sy / n);
    // Page y runs down; hatch angles rise to the right.
    const angle = (-0.5 * Math.atan2(2 * cxy, cxx - cyy) * 180) / Math.PI;
    // Thickness of the shape across its long axis: area over length (length from the larger moment).
    const lmax = (cxx + cyy) / 2 + Math.sqrt(((cxx - cyy) / 2) ** 2 + cxy * cxy);
    const thick = Math.min(size, area / Math.max(1e-6, Math.sqrt(12 * lmax)));
    const broad = Math.max(0.05, Math.min(0.8, thick * 0.45)), e = broad * 0.3;
    // The lead is `broad` wide, so test a little in from the edge: the mark stays inside the shape.
    const is = (x: number, y: number) => partAt(v.gs, x, y) === q.index;
    p.pen({ pencil: '6B', wobble: 0.01, tremor: 0.003 }).shade(poly, {
      value: q.ink.fill! * fade, angle, broad, soft: 0.01, blend: 0, spacing: broad * 0.16, bow: 0, wobble: 0.03, jitter: 0.05,
      field: (x, y) => (is(x, y) && is(x + e, y) && is(x - e, y) && is(x, y + e) && is(x, y - e) ? 1 : 0),
    });
  }
}

/** True where the G-buffer shows a part of line set `set`. */
export function setMask(v: View, set: string) {
  return (x: number, y: number) => {
    const id = partAt(v.gs, x, y);
    return id >= 0 && v.res.parts[id].ink.set.split(':')[0] === set ? 1 : 0;
  };
}

function focusDepth(v: View) { return length(sub(v.cam.target, v.cam.pos)); }

function inkLines(p: Page, v: View, style: InkStyle, hide: (path: string) => boolean) {
  const focus = focusDepth(v);
  const [lx, ly] = style.light;
  for (const ln of v.lines) {
    const part = v.res.parts[ln.part];
    if (hide(part.path)) continue;
    const pen = style.edges[ln.kind];
    const recede = fadeFor(v.res.focus, part.detail);
    // Far below the focus, only outlines survive.
    if (!recede || (recede < 0.6 && (ln.kind === 'crease' || ln.kind === 'set'))) continue;
    const fade = Math.min(1.1, Math.max(0.6, Math.sqrt(focus / Math.max(1, ln.depth)))) * recede;
    // Heavier on the side away from the light: sample which side of the line the part is on.
    const w = ln.pts.map((q, i) => {
      const a = ln.pts[Math.max(0, i - 1)], b = ln.pts[Math.min(ln.pts.length - 1, i + 1)];
      const tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1;
      const nx = -ty / l, ny = tx / l;
      const s = 0.35;
      const inside = partAt(v.gs, q[0] + nx * s, q[1] + ny * s) === ln.part ? 1 : partAt(v.gs, q[0] - nx * s, q[1] - ny * s) === ln.part ? -1 : 0;
      const ox = -nx * inside, oy = -ny * inside; // outward normal
      return 1 + style.weightShift * -(ox * lx + oy * ly) * (ln.kind === 'sil' || ln.kind === 'inner' ? 1 : 0.4);
    });
    const pressure = scalarAlong(ln.pts, w, (pen.pressure as number ?? 0.8) * fade * Math.sqrt(part.ink.weight), ln.closed);
    p.pen(pen).stroke(ln.closed ? [...ln.pts, ln.pts[0], ln.pts[1]] : ln.pts, {
      pressure,
      taper: shortTaper(pen.taper, ln.pts),
      width: (pen.width ?? 1) * part.ink.weight * (0.85 + 0.15 * fade),
      ...(part.ink.pencil ? { pencil: part.ink.pencil } : {}),
      ...(ln.closed ? { taper: [0.3, 0.3] } : {}),
    });
  }
}

function inkCurves(p: Page, v: View, style: InkStyle, hide: (path: string) => boolean) {
  for (const s of v.proj.strokes) {
    if (hide(s.path)) continue;
    const pen = { ...style.pens[s.ink.pen ?? 'inner'], ...s.ink.with };
    const recede = fadeFor(v.res.focus, s.detail);
    if (!recede) continue;
    const k = (s.ink.weight ?? 1) * recede;
    if (s.ink.fill) fillPoly(p, s.pts, pen);
    p.pen(pen).stroke(s.closed ? [...s.pts, s.pts[0], s.pts[1]] : s.pts, { taper: shortTaper(pen.taper, s.pts), width: (pen.width ?? 1) * k, pressure: Math.min(1, (pen.pressure as number ?? 0.7) * Math.sqrt(s.ink.weight ?? 1) * recede), ...(s.closed ? { taper: [0.2, 0.2] } : {}) });
  }
}

/** Tapers no longer than a quarter of the line each, so short lines stay lines, not dots. */
function shortTaper(t: StrokeOpts['taper'], pts: Pt[]): [number, number] {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const [a, b] = typeof t === 'number' ? [t, t] : t ?? [1, 1];
  return [Math.min(a, L * 0.25), Math.min(b, L * 0.25)];
}

/** A solid dark fill: soft lead worked in rings so the edge stays crisp. */
export function fillPoly(p: Page, poly: Pt[], pen: StrokeOpts) {
  let cx = 0, cy = 0;
  for (const [x, y] of poly) { cx += x; cy += y; }
  cx /= poly.length; cy /= poly.length;
  let size = 0;
  for (const [x, y] of poly) size = Math.max(size, Math.hypot(x - cx, y - cy));
  const f = p.pen({ ...pen, pencil: '6B', pressure: 0.95, width: 0.7, taper: [0.1, 0.1], wobble: 0.01, tremor: 0.003, flutter: 0.02, passes: 1, overshoot: 0 });
  for (let k = 0; k < 0.92; k += 0.12 / Math.max(0.3, size)) {
    const ring = poly.map(([x, y]): Pt => [cx + (x - cx) * (1 - k), cy + (y - cy) * (1 - k)]);
    f.stroke([...ring, ring[0], ring[1]]);
  }
}

/** Surface sample under a page point: normal, distance, and how sunken it is (screen-space occlusion). */
function surface(v: View, x: number, y: number, ring = 0.9) {
  const [g, k] = cover(v.gs, x, y);
  if (k < 0 || g.id[k] < 0) return null;
  const t = g.t[k];
  let sum = 0, n = 0;
  for (let q = 0; q < 8; q++) {
    const a = (q / 8) * Math.PI * 2;
    const ii = Math.floor((x + Math.cos(a) * ring - g.x0) / g.cell), jj = Math.floor((y + Math.sin(a) * ring - g.y0) / g.cell);
    if (ii < 0 || jj < 0 || ii >= g.w || jj >= g.h) continue;
    const tt = g.t[jj * g.w + ii];
    if (Number.isFinite(tt) && Math.abs(tt - t) < 8) { sum += tt; n++; }
  }
  return { n: [g.n[k * 3], g.n[k * 3 + 1], g.n[k * 3 + 2]] as const, t, sunk: n ? t - sum / n : 0 };
}

/**
 * One accent. Where it goes is a decision (the scene names it); what it looks like comes from the
 * geometry under it: tone where the surface turns from the light or sinks into a fold, then the
 * shine lifted back out with a kneaded eraser where the surface would catch a highlight.
 */
function inkAccent(p: Page, v: View, a: Projected['accents'][number], style: InkStyle) {
  const mask = a.mask ? setMask(v, a.mask) : () => 1;
  let cx = 0, cy = 0;
  for (const [x, y] of a.poly) { cx += x; cy += y; }
  cx /= a.poly.length; cy /= a.poly.length;
  const edgeAt = (ang: number) => {
    let best = 0, bd = Infinity;
    for (const q of a.poly) { const d = Math.abs(Math.atan2(q[1] - cy, q[0] - cx) - ang); if (d < bd) { bd = d; best = Math.hypot(q[0] - cx, q[1] - cy); } }
    return best;
  };
  const falloff = (x: number, y: number) => {
    if (!pointInPoly([x, y], a.poly)) return 0;
    const d = Math.hypot(x - cx, y - cy) / (edgeAt(Math.atan2(y - cy, x - cx)) || 1);
    return Math.max(0, 1 - d * d) ** 1.2;
  };
  const L = style.sun;
  const V = normalize(sub(v.cam.pos, v.cam.target));
  const H = normalize([L[0] + V[0], L[1] + V[1], L[2] + V[2]]);
  const ring = Math.max(0.4, a.size * 0.5);
  const tone = (x: number, y: number) => {
    const f = falloff(x, y) * mask(x, y);
    if (!f) return 0;
    const s = surface(v, x, y, ring);
    if (!s) return 0;
    const diffuse = Math.max(0, s.n[0] * L[0] + s.n[1] * L[1] + s.n[2] * L[2]);
    const sunk = Math.max(0, Math.min(1, s.sunk / 0.5));
    return f * Math.min(1, 0.25 + 0.8 * (1 - diffuse) ** 1.5 + 0.6 * sunk);
  };
  const shine = (x: number, y: number) => {
    const f = falloff(x, y) * mask(x, y);
    if (!f) return 0;
    const s = surface(v, x, y, ring);
    if (!s) return 0;
    const sp = Math.max(0, s.n[0] * H[0] + s.n[1] * H[1] + s.n[2] * H[2]) ** 40;
    return Math.min(1, f * sp * 1.6);
  };
  const pen = p.pen({ pencil: '2B', pressure: 0.5, wobble: 0.02, tremor: 0.004 });
  const broad = Math.max(0.5, Math.min(2.0, a.size * 0.35));
  const solid = a.style === 'smudge';
  pen.shade(a.poly, { value: a.value, angle: a.style === 'glisten' ? 75 : 40, broad, soft: broad * 0.3, field: solid ? (x, y) => falloff(x, y) * mask(x, y) : tone, blend: 0 });
  pen.blend(a.poly, { radius: Math.max(0.5, broad * 0.6), amount: 0.7, field: (x, y) => mask(x, y) * Math.min(1, falloff(x, y) * 3) });
  if (!solid) pen.eraseArea(a.poly, { radius: Math.max(0.18, a.size * 0.06), amount: 0.85, field: shine });
  for (const g of a.glints) {
    const gr = a.size * a.glintSize;
    pen.dab(g, { radius: Math.max(0.12, gr), amount: 0.9 });
  }
}

/** Pressure as a function of t along a polyline, from per-vertex multipliers. */
function scalarAlong(pts: Pt[], w: number[], k: number, closed: boolean): (t: number) => number {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = cum[cum.length - 1] || 1;
  // Smooth the weights a little so the line swells, never steps.
  const ws = w.map((_, i) => { let s = 0, n = 0; for (let j = Math.max(0, i - 3); j <= Math.min(w.length - 1, i + 3); j++) { s += w[j]; n++; } return s / n; });
  return (t: number) => {
    if (closed) t = Math.min(1, t * (L + 1) / L);
    const d = t * L;
    let i = 1;
    while (i < cum.length - 1 && cum[i] < d) i++;
    const f = (d - cum[i - 1]) / Math.max(1e-6, cum[i] - cum[i - 1]);
    return Math.min(1, k * (ws[i - 1] + (ws[i] - ws[i - 1]) * Math.min(1, Math.max(0, f))));
  };
}
