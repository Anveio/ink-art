// Node entry point: scene + camera -> a View ready to ink. The G-buffer is cached on disk by a
// hash of the resolved scene, so re-inking (style, pens, balloons) never re-marches rays.
import type { Camera } from './camera.ts';
import { cachedGBuffer } from './gbuffer-node.ts';
import type { View } from './ink.ts';
import { type LineOpts, extractLines } from './lines.ts';
import { projectScene } from './project.ts';
import { type Node, type ResolveOpts, resolve } from './scene.ts';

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
  const g = await cachedGBuffer(res.parts.map((p) => p.sdf), cam, o.cell ?? 0.125, 'out/cache', o.log);
  const t2 = performance.now();
  const lines = extractLines(g, res.parts, cam, o.lines);
  const proj = projectScene(res, cam, g);
  const t3 = performance.now();
  o.log?.(`resolve ${Math.round(t1 - t0)}ms (${res.parts.length} parts, ${res.curves.length} curves), gbuffer ${Math.round(t2 - t1)}ms, lines+project ${Math.round(t3 - t2)}ms (${lines.length} lines, ${proj.strokes.length} strokes)`);
  return { cam, res, g, lines, proj };
}
