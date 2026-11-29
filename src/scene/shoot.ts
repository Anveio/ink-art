// Node entry point: scene + camera -> a View ready to ink. The G-buffer is cached on disk by a
// hash of the resolved scene, so re-inking (style, pens, balloons) never re-marches rays.
//
// Subtrees that ask for finer resolution (`resolveTo`, e.g. a face) get a second, finer G-buffer
// over just their screen area: the samples go where the small features are, and nowhere else.
import { type Camera, cameraBasis, project } from './camera.ts';
import type { GBuffer, Win } from './gbuffer.ts';
import { cachedGBuffer } from './gbuffer-node.ts';
import type { View } from './ink.ts';
import { type Line, type LineOpts, extractLines } from './lines.ts';
import { projectScene } from './project.ts';
import { type Node, type ResolveOpts, resolve } from './scene.ts';
import { bounds } from './sdf.ts';

export interface ShootOpts extends ResolveOpts {
  /** G-buffer sample size in page mm (default 1/8 mm). Lines are vectors; this only sets how finely they are found. */
  cell?: number;
  lines?: LineOpts;
  log?: (s: string) => void;
}

export async function shoot(scene: Node, cam: Camera, o: ShootOpts = {}): Promise<View> {
  const t0 = performance.now();
  const res = resolve(scene, cam, o);
  const t1 = performance.now();
  const base = o.cell ?? 0.125;
  const sdfs = res.parts.map((p) => p.sdf);
  const g = await cachedGBuffer(sdfs, cam, base, 'out/cache', o.log);
  // Fine windows: one per distinct `res`, over the screen bounds of the parts that asked.
  const B = cameraBasis(cam);
  const [rx, ry, rw, rh] = cam.rect;
  const fine: { g: GBuffer; parts: Set<number> }[] = [];
  for (const want of [...new Set(res.parts.map((p) => p.res).filter((r): r is number => r !== undefined))]) {
    const mine = res.parts.filter((p) => p.res === want);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, scale = 0;
    for (const p of mine) {
      const b = bounds(p.sdf);
      const [px, py, d] = project(B, cam.pos, b.c);
      const k = B.f / Math.max(1, d - b.r);
      scale = Math.max(scale, B.f / Math.max(1, d));
      x0 = Math.min(x0, px - b.r * k); x1 = Math.max(x1, px + b.r * k);
      y0 = Math.min(y0, py - b.r * k); y1 = Math.max(y1, py + b.r * k);
    }
    // Two samples across the smallest feature, never coarser than the panel's own cell.
    const cell = Math.max(base / 6, (want * scale) / 2);
    if (cell >= base * 0.8) continue;
    x0 = Math.max(rx, x0); y0 = Math.max(ry, y0); x1 = Math.min(rx + rw, x1); y1 = Math.min(ry + rh, y1);
    if (x1 <= x0 || y1 <= y0) continue;
    const win: Win = [x0, y0, x1 - x0, y1 - y0];
    fine.push({ g: await cachedGBuffer(sdfs, cam, cell, 'out/cache', o.log, win), parts: new Set(mine.map((p) => p.index)) });
  }
  const t2 = performance.now();
  const owned = new Set(fine.flatMap((f) => [...f.parts]));
  let lines: Line[] = extractLines(g, res.parts, cam, o.lines).filter((l) => !owned.has(l.part));
  for (const f of fine) {
    const k = Math.max(0.3, f.g.cell / base);
    lines = lines.concat(extractLines(f.g, res.parts, cam, { ...o.lines, minLength: (o.lines?.minLength ?? 1.0) * k }).filter((l) => f.parts.has(l.part)));
  }
  const gs = [...fine.map((f) => f.g), g];
  const proj = projectScene(res, cam, gs);
  const t3 = performance.now();
  o.log?.(`resolve ${Math.round(t1 - t0)}ms (${res.parts.length} parts, ${res.curves.length} curves), gbuffer ${Math.round(t2 - t1)}ms${fine.length ? ` (+${fine.length} fine: ${fine.map((f) => `${f.g.w}x${f.g.h}@${f.g.cell.toFixed(3)}`).join(', ')})` : ''}, lines+project ${Math.round(t3 - t2)}ms (${lines.length} lines, ${proj.strokes.length} strokes)`);
  return { cam, res, g, gs, lines, proj };
}
