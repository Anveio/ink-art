// Project the drawable parts of a resolved scene onto the panel: curves (hidden where a nearer
// surface covers them), labels, accents and anchors. Pure functions of (scene, camera, G-buffer).
import type { Pt } from '../core/geom.ts';
import { type Camera, cameraBasis, project } from './camera.ts';
import { type GBuffer, cover } from './gbuffer.ts';
import type { CurveInk, RAccent, Resolved } from './scene.ts';
import type { V3 } from './math.ts';

export interface Stroke2D { path: string; pts: Pt[]; closed: boolean; ink: CurveInk; detail: number; depth: number }
export interface Label2D { path: string; detail: number; text: string; at: Pt; size: number; align: 'left' | 'center' | 'right'; angle: number }
export interface Accent2D { path: string; style: RAccent['style']; poly: Pt[]; glints: Pt[]; glintSize: number; value: number; mask?: string; size: number }

export interface Projected {
  strokes: Stroke2D[];
  labels: Label2D[];
  accents: Accent2D[];
  anchors: Record<string, Pt>;
  /** Page mm per cm at a world point. */
  scaleAt: (p: V3) => number;
}

/** Ray distance of the nearest surface under a page point (finest buffer first), -Infinity outside. */
export function depthAt(gs: GBuffer | GBuffer[], x: number, y: number): number {
  const [g, k] = cover(Array.isArray(gs) ? gs : [gs], x, y);
  return k < 0 ? -Infinity : g.t[k];
}
export function partAt(gs: GBuffer | GBuffer[], x: number, y: number): number {
  const [g, k] = cover(Array.isArray(gs) ? gs : [gs], x, y);
  return k < 0 ? -1 : g.id[k];
}

export function projectScene(r: Resolved, cam: Camera, gs: GBuffer | GBuffer[]): Projected {
  const B = cameraBasis(cam);
  const P = (p: V3) => project(B, cam.pos, p);
  const all = Array.isArray(gs) ? gs : [gs];
  const visible = (q: [number, number, number]) => {
    const [g, k] = cover(all, q[0], q[1]);
    if (k < 0) return false;
    const t = g.t[k], footPerCm = g.cell / B.f;
    // A point is hidden only if a surface is clearly in front of it.
    return q[2] <= t + Math.max(0.35, 4 * t * footPerCm);
  };
  const strokes: Stroke2D[] = [];
  for (const c of r.curves) {
    const q = c.pts.map(P);
    let run: Pt[] = [], dep = 0, all = true;
    const flush = () => {
      if (run.length >= 2) strokes.push({ path: c.path, pts: run, closed: false, ink: c.ink, detail: c.detail, depth: dep / run.length });
      run = []; dep = 0;
    };
    for (const p of q) {
      if (visible(p)) { run.push([p[0], p[1]]); dep += p[2]; }
      else { all = false; flush(); }
    }
    if (all && c.closed && run.length >= 3) { strokes.push({ path: c.path, pts: run, closed: true, ink: c.ink, detail: c.detail, depth: dep / run.length }); run = []; }
    flush();
  }
  const scaleAt = (p: V3) => {
    const d = (p[0] - cam.pos[0]) * B.fwd[0] + (p[1] - cam.pos[1]) * B.fwd[1] + (p[2] - cam.pos[2]) * B.fwd[2];
    return B.f / Math.max(1, d);
  };
  const labels: Label2D[] = r.labels.map((l) => {
    const a = P(l.at), b = P([l.at[0] + l.right[0], l.at[1] + l.right[1], l.at[2] + l.right[2]]);
    return { path: l.path, detail: l.detail, text: l.text, at: [a[0], a[1]], size: l.size * scaleAt(l.at), align: l.align, angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  });
  const accents: Accent2D[] = r.accents.map((a) => {
    const poly: Pt[] = [];
    for (let k = 0; k < 36; k++) {
      const th = (k / 36) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const p = P([a.at[0] + a.u[0] * c + a.v[0] * s, a.at[1] + a.u[1] * c + a.v[1] * s, a.at[2] + a.u[2] * c + a.v[2] * s]);
      poly.push([p[0], p[1]]);
    }
    const glints = a.glint.map(([fu, fv]) => { const p = P([a.at[0] + a.u[0] * fu + a.v[0] * fv, a.at[1] + a.u[1] * fu + a.v[1] * fv, a.at[2] + a.u[2] * fu + a.v[2] * fv]); return [p[0], p[1]] as Pt; });
    const size = Math.hypot(a.u[0], a.u[1], a.u[2]) * scaleAt(a.at);
    return { path: a.path, style: a.style, poly, glints, glintSize: a.glintSize, value: a.value, mask: a.mask, size };
  });
  const anchors: Record<string, Pt> = {};
  for (const [k, p] of Object.entries(r.anchors)) { const q = P(p); anchors[k] = [q[0], q[1]]; }
  return { strokes, labels, accents, anchors, scaleAt };
}
