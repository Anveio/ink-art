// Line extraction: where the G-buffer says an artist would put a line.
//
//   occluding contour  depth jumps between neighbours (one surface passes behind another)
//   crease             the surface folds sharper than the part's crease angle
//   set boundary       two line sets meet (a neckline: dress against skin)
//
// Flagged cracks between samples are chained into polylines, the staircase is smoothed out, and
// the result is page-space vectors that know which part drew them and why.
import type { Pt } from '../core/geom.ts';
import { type Camera, cameraBasis, rayDir } from './camera.ts';
import type { GBuffer } from './gbuffer.ts';
import type { RPart } from './scene.ts';

export type EdgeKind = 'sil' | 'inner' | 'crease' | 'set';
export interface Line {
  pts: Pt[];
  closed: boolean;
  kind: EdgeKind;
  /** Index of the part in front (the one that owns the line). */
  part: number;
  /** Mean ray distance, cm. */
  depth: number;
}

export interface LineOpts {
  /** Depth jump, in sample footprints, that counts as an occluding contour (default 3). */
  jump?: number;
  /** A jump this many cm or more is a silhouette against the distance (default 12). */
  silhouette?: number;
  /** Drop lines shorter than this many mm (default 0.7). */
  minLength?: number;
  /** Smoothing passes over the traced staircase (default 6). */
  smooth?: number;
}

const KIND_RANK: Record<EdgeKind, number> = { sil: 0, inner: 1, set: 2, crease: 3 };

export function extractLines(g: GBuffer, parts: RPart[], cam: Camera, o: LineOpts = {}): Line[] {
  const jumpK = o.jump ?? 3, silCm = o.silhouette ?? 12, minLen = o.minLength ?? 1.0, passes = o.smooth ?? 6;
  const B = cameraBasis(cam);
  const W = g.w, H = g.h, N = W * H;
  // World positions of every hit.
  const P = new Float32Array(N * 3);
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (g.id[k] < 0) continue;
      const d = rayDir(B, g.x0 + (i + 0.5) * g.cell, g.y0 + (j + 0.5) * g.cell), t = g.t[k];
      P[k * 3] = cam.pos[0] + d[0] * t; P[k * 3 + 1] = cam.pos[1] + d[1] * t; P[k * 3 + 2] = cam.pos[2] + d[2] * t;
    }
  const footPerCm = g.cell / B.f; // sample footprint in cm per cm of distance
  const cosOf = parts.map((p) => Math.cos((p.ink.crease * Math.PI) / 180));

  /** Classify the crack between samples a and b: -1 none, else kind rank*65536 + owner part. */
  const classify = (a: number, b: number): number => {
    const ia = g.id[a], ib = g.id[b];
    if (ia < 0 && ib < 0) return -1;
    if (ia < 0 || ib < 0) {
      const own = ia < 0 ? ib : ia;
      return parts[own].ink.lines ? own : -1;
    }
    const near = g.t[a] <= g.t[b] ? a : b, own = g.id[near];
    const pOwn = parts[own];
    if (!pOwn.ink.lines) return -1;
    const foot = g.t[near] * footPerCm;
    const dx = P[b * 3] - P[a * 3], dy = P[b * 3 + 1] - P[a * 3 + 1], dz = P[b * 3 + 2] - P[a * 3 + 2];
    const da = Math.abs(dx * g.n[a * 3] + dy * g.n[a * 3 + 1] + dz * g.n[a * 3 + 2]);
    const db = Math.abs(dx * g.n[b * 3] + dy * g.n[b * 3 + 1] + dz * g.n[b * 3 + 2]);
    const dt = Math.abs(g.t[a] - g.t[b]);
    const tol = jumpK * foot + 0.05;
    // Within one part, demand a bigger jump: grazing samples next to a silhouette look like jumps.
    const need = ia === ib ? tol * 2.5 : tol;
    if (Math.min(da, db) > need && dt > need) return (dt > silCm ? 0 : 1) * 65536 + own;
    if (ia !== ib && parts[ia].ink.set !== parts[ib].ink.set) return 2 * 65536 + own;
    const c = g.n[a * 3] * g.n[b * 3] + g.n[a * 3 + 1] * g.n[b * 3 + 1] + g.n[a * 3 + 2] * g.n[b * 3 + 2];
    if (c < cosOf[own]) return 3 * 65536 + own;
    return -1;
  };

  // Segments on the sample lattice. Vertex (i, j) sits at the corner between samples.
  const VW = W + 1, V = VW * (H + 1);
  const segA: number[] = [], segB: number[] = [], segC: number[] = [];
  const adj = new Int32Array(V * 4).fill(-1);
  const addSeg = (va: number, vb: number, c: number) => {
    const s = segA.length;
    segA.push(va); segB.push(vb); segC.push(c);
    for (const vv of [va, vb]) for (let q = 0; q < 4; q++) if (adj[vv * 4 + q] < 0) { adj[vv * 4 + q] = s; break; }
  };
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (i + 1 < W) { const c = classify(k, k + 1); if (c >= 0) addSeg(j * VW + i + 1, (j + 1) * VW + i + 1, c); }
      if (j + 1 < H) { const c = classify(k, k + W); if (c >= 0) addSeg((j + 1) * VW + i, (j + 1) * VW + i + 1, c); }
    }
  const deg = (vv: number) => { let n = 0; for (let q = 0; q < 4; q++) if (adj[vv * 4 + q] >= 0) n++; return n; };
  const used = new Uint8Array(segA.length);
  const vx = (vv: number) => vv % VW, vy = (vv: number) => Math.floor(vv / VW);

  const chains: { verts: number[]; codes: number[]; closed: boolean }[] = [];
  const walk = (start: number, s0: number) => {
    const verts = [start], codes: number[] = [];
    let v = start, s = s0;
    for (;;) {
      used[s] = 1;
      codes.push(segC[s]);
      const nv = segA[s] === v ? segB[s] : segA[s];
      verts.push(nv);
      if (nv === start) return { verts, codes, closed: true };
      // Continue: through a degree-2 vertex, or straight across a junction on the same part.
      const d = deg(nv);
      let next = -1;
      const inX = vx(nv) - vx(v), inY = vy(nv) - vy(v);
      for (let q = 0; q < 4; q++) {
        const t = adj[nv * 4 + q];
        if (t < 0 || used[t]) continue;
        const ov = segA[t] === nv ? segB[t] : segA[t];
        const outX = vx(ov) - vx(nv), outY = vy(ov) - vy(nv);
        if (d === 2) { next = t; break; }
        const sameOwner = (segC[t] & 0xffff) === (segC[s] & 0xffff);
        const straight = outX === inX && outY === inY;
        if (sameOwner && (straight || next < 0)) next = t;
      }
      if (next < 0) return { verts, codes, closed: false };
      v = nv; s = next;
    }
  };
  for (let vv = 0; vv < V; vv++) {
    if (deg(vv) === 2 || deg(vv) === 0) continue;
    for (let q = 0; q < 4; q++) { const s = adj[vv * 4 + q]; if (s >= 0 && !used[s]) chains.push(walk(vv, s)); }
  }
  for (let s = 0; s < segA.length; s++) if (!used[s]) chains.push(walk(segA[s], s));

  // Split chains where the owner or kind changes, smooth, simplify, convert to page mm.
  const out: Line[] = [];
  const toPage = (x: number, y: number): Pt => [g.x0 + x * g.cell, g.y0 + y * g.cell];
  for (const ch of chains) {
    let a = 0;
    for (let i = 1; i <= ch.codes.length; i++) {
      if (i < ch.codes.length && ch.codes[i] === ch.codes[a]) continue;
      const code = ch.codes[a];
      const whole = a === 0 && i === ch.codes.length && ch.closed;
      // Segment midpoints already halve the staircase.
      const pts: Pt[] = [];
      for (let q = a; q <= i; q++) pts.push([vx(ch.verts[q]), vy(ch.verts[q])]);
      const mids: Pt[] = whole ? [] : [pts[0]];
      for (let q = 0; q + 1 < pts.length; q++) mids.push([(pts[q][0] + pts[q + 1][0]) / 2, (pts[q][1] + pts[q + 1][1]) / 2]);
      if (!whole) mids.push(pts[pts.length - 1]);
      const sm = smoothPts(mids, passes, whole);
      const simp = rdp(sm, 0.18);
      const page = simp.map(([x, y]) => toPage(x, y));
      let L = 0;
      for (let q = 1; q < page.length; q++) L += Math.hypot(page[q][0] - page[q - 1][0], page[q][1] - page[q - 1][1]);
      const part = code & 0xffff;
      let dep = 0, nn = 0;
      for (let q = a; q < i; q += 4) {
        const v0 = ch.verts[q], si = Math.min(W - 1, vx(v0)), sj = Math.min(H - 1, vy(v0));
        const t = g.t[sj * W + si];
        if (Number.isFinite(t)) { dep += t; nn++; }
      }
      void L;
      out.push({ pts: page, closed: whole, kind: (['sil', 'inner', 'set', 'crease'] as EdgeKind[])[code >> 16], part, depth: nn ? dep / nn : 0 });
      a = i;
    }
  }
  const joined = join(out, g.cell * 4, parts).filter((l) => lengthOf(l.pts) >= minLen);
  joined.sort((p, q) => KIND_RANK[p.kind] - KIND_RANK[q.kind]);
  return joined;
}

function smoothPts(pts: Pt[], passes: number, closed: boolean): Pt[] {
  let cur = pts;
  const n = pts.length;
  if (n < 3) return pts;
  for (let it = 0; it < passes; it++) {
    const nxt: Pt[] = new Array(n);
    for (let i = 0; i < n; i++) {
      if (!closed && (i === 0 || i === n - 1)) { nxt[i] = cur[i]; continue; }
      const p = cur[(i - 1 + n) % n], c = cur[i], q = cur[(i + 1) % n];
      nxt[i] = [c[0] * 0.5 + (p[0] + q[0]) * 0.25, c[1] * 0.5 + (p[1] + q[1]) * 0.25];
    }
    cur = nxt;
  }
  return cur;
}

/** Ramer-Douglas-Peucker in sample units. */
export function rdp(pts: Pt[], eps: number): Pt[] {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1e-9;
    let best = -1, bd = eps;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * dy - (pts[i][1] - ay) * dx) / l;
      if (d > bd) { bd = d; best = i; }
    }
    if (best >= 0) { keep[best] = 1; stack.push([a, best], [best, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const lengthOf = (pts: Pt[]) => { let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); return L; };

/**
 * Join pieces that a junction split: same line set, ends within `gap` mm and heading the
 * same way. Long unbroken lines are what make a contour look drawn rather than traced.
 */
function join(lines: Line[], gap: number, parts: RPart[]): Line[] {
  // Sets 'skin:f1' and 'skin' are one family: a line may run on across them.
  const setOf = (l: Line) => parts[l.part].ink.set.split(':')[0];
  const len = (l: Line) => lengthOf(l.pts);
  const live = lines.map((l) => ({ ...l, pts: [...l.pts] }));
  const dead = new Uint8Array(live.length);
  const dir = (pts: Pt[], end: boolean): Pt => {
    const n = pts.length, k = Math.min(n - 1, 4);
    const a = end ? pts[n - 1 - k] : pts[k], b = end ? pts[n - 1] : pts[0];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; // pointing out of the line
  };
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < live.length; i++) {
      if (dead[i] || live[i].closed) continue;
      const A = live[i];
      let best = -1, bestEnd = false, bestStart = false, bd = gap;
      for (let j = 0; j < live.length; j++) {
        if (j === i || dead[j] || live[j].closed) continue;
        const Bl = live[j];
        // One pencil line can run across parts of a set and change its reason for existing.
        if (setOf(Bl) !== setOf(A)) continue;
        for (const aEnd of [true, false]) for (const bStart of [true, false]) {
          const pa = aEnd ? A.pts[A.pts.length - 1] : A.pts[0], pb = bStart ? Bl.pts[0] : Bl.pts[Bl.pts.length - 1];
          const d = Math.hypot(pa[0] - pb[0], pa[1] - pb[1]);
          if (d >= bd) continue;
          const da = dir(A.pts, aEnd), db = dir(Bl.pts, !bStart);
          if (da[0] * -db[0] + da[1] * -db[1] < 0.55) continue;
          best = j; bd = d; bestEnd = aEnd; bestStart = bStart;
        }
      }
      if (best < 0) {
        const a = A.pts[0], b = A.pts[A.pts.length - 1];
        if (A.pts.length > 6 && Math.hypot(a[0] - b[0], a[1] - b[1]) < gap) { A.closed = true; merged = true; }
        continue;
      }
      const Bl = live[best];
      const a = bestEnd ? A.pts : [...A.pts].reverse();
      const b = bestStart ? Bl.pts : [...Bl.pts].reverse();
      if (len(Bl) > len(A)) { A.kind = Bl.kind; A.part = Bl.part; }
      A.pts = [...a, ...b];
      A.depth = (A.depth + Bl.depth) / 2;
      dead[best] = 1;
      merged = true;
    }
  }
  return live.filter((_, i) => !dead[i]);
}
