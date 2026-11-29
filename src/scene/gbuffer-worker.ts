// Worker for gbufferParallel: marches bands of rows on request.
import { parentPort, workerData } from 'node:worker_threads';
import { emptyGBuffer, marchRows } from './gbuffer.ts';

const { parts, cam, cell, win } = workerData;
const g = emptyGBuffer(cam, cell, win);
parentPort!.on('message', (rows: [number, number]) => {
  marchRows(parts, cam, g, rows[0], rows[1]);
  const o = rows[0] * g.w, e = rows[1] * g.w;
  parentPort!.postMessage({ rows, t: g.t.slice(o, e), id: g.id.slice(o, e), n: g.n.slice(o * 3, e * 3) });
});
