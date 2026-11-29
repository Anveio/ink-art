// A quick look at a View without the pencil: flat-lit parts tinted by line set, with the
// extracted lines and curves drawn over in red and blue. For checking geometry and LOD.
import type { RenderedImage } from '../render/render.ts';
import { cover } from './gbuffer.ts';
import type { View } from './ink.ts';

/** `k` pixels per main-buffer sample; `rect` (page mm) crops, e.g. to a face. */
export function previewImage(v: View, k = 1, rect: [number, number, number, number] = [v.g.x0, v.g.y0, v.g.w * v.g.cell, v.g.h * v.g.cell]): RenderedImage {
  const ppm = k / v.g.cell, W = Math.round(rect[2] * ppm), H = Math.round(rect[3] * ppm);
  const g = { x0: rect[0], y0: rect[1], cell: 1 / ppm };
  const data = new Uint8ClampedArray(W * H * 4);
  const sets = [...new Set(v.res.parts.map((p) => p.ink.set))];
  const hue = (i: number) => { const a = (i * 137.5) % 360; return [0.6 + 0.4 * Math.cos((a * Math.PI) / 180), 0.6 + 0.4 * Math.cos(((a - 120) * Math.PI) / 180), 0.6 + 0.4 * Math.cos(((a + 120) * Math.PI) / 180)]; };
  const L = [0.4, 0.7, 0.6];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const o = (y * W + x) * 4;
      const [b, s] = cover(v.gs, rect[0] + (x + 0.5) / ppm, rect[1] + (y + 0.5) / ppm);
      const id = s < 0 ? -1 : b.id[s];
      let c = [0.95, 0.95, 0.97];
      if (id >= 0) {
        const nl = Math.max(0, b.n[s * 3] * L[0] + b.n[s * 3 + 1] * L[1] + b.n[s * 3 + 2] * L[2]);
        const h = hue(sets.indexOf(v.res.parts[id].ink.set));
        c = h.map((ch) => ch * (0.45 + 0.55 * nl));
      }
      data[o] = c[0] * 255; data[o + 1] = c[1] * 255; data[o + 2] = c[2] * 255; data[o + 3] = 255;
    }
  const px = (pt: [number, number]) => [(pt[0] - g.x0) * ppm, (pt[1] - g.y0) * ppm];
  const seg = (a: [number, number], b: [number, number], col: number[]) => {
    const [x0, y0] = px(a), [x1, y1] = px(b);
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 1;
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const o = (y * W + x) * 4;
      data[o] = col[0]; data[o + 1] = col[1]; data[o + 2] = col[2];
    }
  };
  for (const l of v.lines) for (let i = 1; i < l.pts.length; i++) seg(l.pts[i - 1], l.pts[i], l.kind === 'crease' ? [200, 60, 200] : [200, 20, 20]);
  for (const s of v.proj.strokes) for (let i = 1; i < s.pts.length; i++) seg(s.pts[i - 1], s.pts[i], [20, 40, 220]);
  return { width: W, height: H, data, pxPerMm: ppm, origin: [g.x0, g.y0], stats: { ops: 0, ms: 0 } };
}
