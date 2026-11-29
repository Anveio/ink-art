// The geometry buffer: for each sample of the panel, which part the eye ray hits, how far away,
// and the surface normal. This is all the line extraction needs; nothing is lit or shaded.
//
// Cost is (panel samples) x (ray steps) x (parts near the ray). It does not depend on the print
// resolution: lines come out as vectors, and the pencil renderer draws them at any DPI.
import type { Sdf } from './sdf.ts';
import { compileJS } from './sdf.ts';
import { type Camera, cameraBasis, rayDir } from './camera.ts';

export interface GBuffer {
  /** Sample grid: page mm of sample (i, j) centre is (x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell). */
  x0: number; y0: number; cell: number; w: number; h: number;
  /** Distance along the ray (cm); Infinity where nothing is hit. */
  t: Float32Array;
  /** Part index, -1 where nothing is hit. */
  id: Int16Array;
  /** Unit normals, xyz interleaved. */
  n: Float32Array;
}

/** A window of the page (mm) to sample; the whole panel by default. */
export type Win = [number, number, number, number];

export function gbufferSize(cam: Camera, cell: number, win: Win = cam.rect) {
  const [x0, y0, w, h] = win;
  return { x0, y0, cell, w: Math.ceil(w / cell), h: Math.ceil(h / cell) };
}

export function emptyGBuffer(cam: Camera, cell: number, win?: Win): GBuffer {
  const s = gbufferSize(cam, cell, win);
  const n = s.w * s.h;
  return { ...s, t: new Float32Array(n).fill(Infinity), id: new Int16Array(n).fill(-1), n: new Float32Array(n * 3) };
}

/** The finest buffer that covers a page point, and the sample index there (-1 outside all). */
export function cover(gs: GBuffer[], x: number, y: number): [GBuffer, number] {
  for (const g of gs) {
    const i = Math.floor((x - g.x0) / g.cell), j = Math.floor((y - g.y0) / g.cell);
    if (i >= 0 && j >= 0 && i < g.w && j < g.h) return [g, j * g.w + i];
  }
  return [gs[gs.length - 1], -1];
}

const compiled = new WeakMap<Sdf[], ReturnType<typeof compileJS>>();

/** March rows [j0, j1) into `g` (so workers can each take bands of rows). */
export function marchRows(parts: Sdf[], cam: Camera, g: GBuffer, j0: number, j1: number, far = 4000) {
  let S = compiled.get(parts);
  if (!S) { S = compileJS(parts); compiled.set(parts, S); }
  const f = S.dist;
  const B = cameraBasis(cam);
  const [ex, ey, ez] = cam.pos;
  for (let j = j0; j < j1; j++) {
    for (let i = 0; i < g.w; i++) {
      const d = rayDir(B, g.x0 + (i + 0.5) * g.cell, g.y0 + (j + 0.5) * g.cell);
      let t = 0.5, hit = false;
      for (let s = 0; s < 300; s++) {
        const r = f(ex + d[0] * t, ey + d[1] * t, ez + d[2] * t);
        if (r < 0.0004 * t + 0.001) { hit = true; break; }
        t += r;
        if (t > far) break;
      }
      const k = j * g.w + i;
      if (!hit) continue;
      const px = ex + d[0] * t, py = ey + d[1] * t, pz = ez + d[2] * t;
      f(px, py, pz);
      g.id[k] = S.id();
      g.t[k] = t;
      // Tetrahedral gradient.
      // Small enough to keep sharp edges sharp (a crease is one crack wide), big enough to be stable.
      const h = Math.max(0.002, 0.3 * t * g.cell / B.f);
      const a = f(px + h, py - h, pz - h), b = f(px - h, py - h, pz + h), c = f(px - h, py + h, pz - h), e = f(px + h, py + h, pz + h);
      let nx = a - b - c + e, ny = -a - b + c + e, nz = -a + b - c + e;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
      g.n[k * 3] = nx; g.n[k * 3 + 1] = ny; g.n[k * 3 + 2] = nz;
    }
  }
}
