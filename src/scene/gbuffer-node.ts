// Node only: march the G-buffer on every core, and cache it on disk by a hash of the scene data.
// The scene is plain data, so a worker gets it as JSON and compiles its own copy.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { cpus } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { Camera } from './camera.ts';
import { type GBuffer, type Win, emptyGBuffer, marchRows } from './gbuffer.ts';
import type { Sdf } from './sdf.ts';

const WORKER = new URL('./gbuffer-worker.ts', import.meta.url);
const VERSION = 'gb1';

export async function gbufferParallel(parts: Sdf[], cam: Camera, cell: number, log?: (s: string) => void, win?: Win): Promise<GBuffer> {
  const g = emptyGBuffer(cam, cell, win);
  const n = Math.max(1, Math.min(cpus().length, 8));
  if (n === 1 || g.h < 32) { marchRows(parts, cam, g, 0, g.h); return g; }
  const band = 6;
  const bands: [number, number][] = [];
  for (let j = 0; j < g.h; j += band) bands.push([j, Math.min(g.h, j + band)]);
  let next = 0;
  const t0 = Date.now();
  await Promise.all(Array.from({ length: n }, () => new Promise<void>((res, rej) => {
    const w = new Worker(WORKER, { execArgv: ['--import', 'tsx'], workerData: { parts, cam, cell, win } });
    const feed = () => { if (next >= bands.length) { w.terminate(); res(); } else w.postMessage(bands[next++]); };
    w.on('message', (m: { rows: [number, number]; t: Float32Array; id: Int16Array; n: Float32Array }) => {
      const o = m.rows[0] * g.w, e = m.rows[1] * g.w;
      g.t.set(m.t, o); g.id.set(m.id, o); g.n.set(m.n, o * 3);
      void e;
      feed();
    });
    w.on('error', rej);
    w.on('online', feed);
  })));
  log?.(`gbuffer ${g.w}x${g.h} on ${n} cores ${Date.now() - t0}ms`);
  return g;
}

export async function cachedGBuffer(parts: Sdf[], cam: Camera, cell: number, dir = 'out/cache', log?: (s: string) => void, win?: Win): Promise<GBuffer> {
  const key = createHash('sha1').update(VERSION).update(JSON.stringify({ parts, cam, cell, win })).digest('hex').slice(0, 20);
  const file = `${dir}/gbuf-${key}.bin`;
  const g = emptyGBuffer(cam, cell, win);
  const N = g.w * g.h;
  if (existsSync(file)) {
    const b = readFileSync(file);
    const ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    g.t.set(new Float32Array(ab, 0, N)); g.n.set(new Float32Array(ab, N * 4, N * 3)); g.id.set(new Int16Array(ab, N * 16, N));
    log?.(`gbuffer ${g.w}x${g.h} from cache`);
    return g;
  }
  const r = await gbufferParallel(parts, cam, cell, log, win);
  mkdirSync(dir, { recursive: true });
  const buf = Buffer.alloc(N * 18);
  Buffer.from(r.t.buffer).copy(buf, 0); Buffer.from(r.n.buffer).copy(buf, N * 4); Buffer.from(r.id.buffer).copy(buf, N * 16);
  writeFileSync(file, buf);
  return r;
}
