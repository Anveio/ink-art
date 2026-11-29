// The studio reference for comic 02's punchline: a king-size "SNOCKERS" bar (a parody wrapper,
// no real logo), half unwrapped on the boardroom table under one hard key light and a strong
// rim light, so the lumpy chocolate and the raised veins along it catch the light.
// Units are real millimetres; y is up, the table is y = 0.
import { cachedSdf } from '../../src/studio/sdf-node.ts';
import { type Camera, type SdfRender, type SdfScene, type V3, cross, norm, sdCapsule, sdRoundBox, smax, smin, sub } from '../../src/studio/sdf.ts';
import { rng, vnoise2 } from '../../src/core/random.ts';

export const ID = { table: 0, choc: 1, vein: 2, wrap: 3, label: 4, seal: 5 } as const;

// Bar: 120 long (u), 32 wide (w), 19 tall (v). Turned on the table.
const BL = 52, BW = 15, BH = 17;
const ROT = (152 * Math.PI) / 180, cr = Math.cos(ROT), sr = Math.sin(ROT);
/** Wrapper covers u > U0 (the far end); the near end is bare chocolate. */
const U0 = 4;
/** The side of the bar that faces the camera. */
const VIS = -1;

type Seg = { a: V3; b: V3; r0: number; r1: number };

/**
 * Veins: meandering raised cords of chocolate (caramel underneath pushing through), running
 * along the top and down the near side, with a few forks. Built once, in bar coordinates.
 */
function buildVeins(): Seg[] {
  const R = rng(20261129);
  const segs: Seg[] = [];
  // Each vein: start (u, w on the top), a heading, length, thickness.
  const path = (u0: number, w0: number, du: number, n: number, r: number, side = false) => {
    let u = u0, w = w0, h = R() * 6;
    let prev: V3 | null = null;
    for (let i = 0; i <= n; i++) {
      // Top veins wander in w; side veins wander in v down the near face (w = -BW).
      h += (R() - 0.5) * 1.6;
      const wig = Math.sin(h) * (side ? 1.4 : 2.2);
      let p: V3;
      if (!side) p = [u, BH + 0.2 + 1.1 * (1 - (w / BW) ** 2) - Math.max(0, Math.abs(w) - BW + 4) * 0.8, w];
      else p = [u, Math.max(3, Math.min(BH - 3, w)), VIS * (BW + 0.2)];
      const bulge = (k: number) => r * (1 - k / (n + 3)) * (0.75 + 0.5 * vnoise2(k * 0.7, u0, 5));
      if (prev) segs.push({ a: prev, b: p, r0: bulge(i - 1), r1: bulge(i) });
      prev = p;
      u += du;
      w += wig * 0.9 + (R() - 0.5) * 1.2;
      if (!side) w = Math.max(-BW + 2, Math.min(BW - 2, w));
    }
  };
  path(-50, 2, 2.6, 21, 1.45);
  path(-46, -8, 2.5, 19, 1.1);
  path(-18, 10, -2.4, 12, 0.85);
  path(-38, -1, 2.4, 12, 0.7);
  path(-26, -12, -2.2, 9, 0.6);
  path(-49, 11, 2.6, 20, 0.95, true);
  path(-42, 5, 2.5, 18, 1.15, true);
  path(-14, 13, -2.6, 13, 0.75, true);
  path(-30, 8, 2.4, 10, 0.6, true);
  return segs;
}
const VEINS = buildVeins();
const VB = (() => {
  let lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
  for (const s of VEINS) for (const p of [s.a, s.b]) { lo = lo.map((v, i) => Math.min(v, p[i] - 2)) as V3; hi = hi.map((v, i) => Math.max(v, p[i] + 2)) as V3; }
  return { lo, hi };
})();

function veinSdf(u: number, v: number, w: number): number {
  if (u < VB.lo[0] || u > VB.hi[0] || v < VB.lo[1] || v > VB.hi[1] || w < VB.lo[2] || w > VB.hi[2]) return 1e9;
  let d = 1e9;
  for (const s of VEINS) {
    const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], dz = s.b[2] - s.a[2];
    const px = u - s.a[0], py = v - s.a[1], pz = w - s.a[2];
    const h = Math.max(0, Math.min(1, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz)));
    const dd = Math.hypot(px - dx * h, py - dy * h, pz - dz * h) - (s.r0 + (s.r1 - s.r0) * h);
    if (dd < d) d = dd;
  }
  return d;
}

/** The enrobed bar: a rounded slab with a domed, lumpy top and the classic ripples. */
function barSdf(u: number, v: number, w: number): number {
  const base = sdRoundBox(u, v - BH / 2, w, BL, BH / 2, BW, 4.6);
  if (base > 4) return base - 2.5;
  // Lumpy hand-enrobed surface, a domed top, and the classic ripples on the top face.
  const lump = (vnoise2(u * 0.09, w * 0.11, 7) - 0.5) * 1.2 + (vnoise2(u * 0.25, w * 0.3, 8) - 0.5) * 0.35;
  const topK = Math.max(0, Math.min(1, (v - (BH - 6)) / 4));
  const dome = 1.4 * (1 - Math.min(1, (w / BW) ** 2)) * topK;
  const ripple = 0.22 * Math.sin(u * 0.55 + Math.sin(w * 0.22) * 1.3) * topK * Math.max(0, 1 - (Math.abs(w) / (BW - 3)) ** 4);
  return base - (lump * 0.6 + dome + ripple) * 0.8;
}

function wrapperSdf(u: number, v: number, w: number, bar: number): { d: number; label: boolean } {
  // The open edge is torn and ragged; near it the wrapper flares away from the chocolate.
  const edge = U0 + (vnoise2(v * 0.35, w * 0.35, 31) - 0.5) * 5 + Math.sin(w * 0.9 + v * 0.4) * 0.8;
  const flare = 0.5 + 1.2 * Math.max(0, 1 - (u - edge) / 8) ** 2;
  const crinkle = (vnoise2(u * 0.4, w * 0.4 + v * 0.3, 41) - 0.5) * 0.7;
  const shell = Math.abs(bar - flare - crinkle) - 0.22;
  // The crimped end seal: a flat fin past the end of the bar.
  const sealU = u - (BL + 4);
  const crimp = 0.35 * Math.sin(w * 3.2);
  const seal = sdRoundBox(sealU, v - BH * 0.5 - crimp, w, 5.5, 0.6, BW + 1.5, 0.4);
  const d = Math.min(smax(shell, edge - u, 0.4), seal);
  const label = v > BH - 1 && Math.abs(w + (u - 38) * 0.02) < 8.6 && u > 14 && u < 56;
  return { d, label };
}

export function snockers(): SdfScene {
  const S: SdfScene = {
    id: 0,
    ambient: 0.14,
    lights: [
      // Key: a hard spot from up front-left.
      { pos: [-160, 230, 150], intensity: 1.25, shadow: 18, aim: [0, 8, 0], cone: 20 },
      // Rim: from behind right, low, to rake across the veins and lumps.
      { pos: [170, 70, -190], intensity: 0.95, shadow: 12 },
      // Fill from the camera side, and a little bounce off the table.
      { pos: [40, 60, 220], intensity: 0.22 },
      { pos: [0, -40, 0], intensity: 0.06 },
    ],
    map(x, y, z) {
      let d = y;
      let id: number = ID.table;
      const u = x * cr - z * sr, w = x * sr + z * cr, v = y;
      const bar = barSdf(u, v, w);
      if (bar < 8) {
        const vein = veinSdf(u, v, w);
        const body = smin(bar, vein, 1.2);
        // Veins only show on the bare end (the wrapper hides the rest).
        if (body < d) { d = body; id = vein < bar - 0.15 ? ID.vein : ID.choc; }
        const wr = wrapperSdf(u, v, w, bar);
        if (wr.d < d) { d = wr.d; id = wr.label ? ID.label : u > BL + 0.5 ? ID.seal : ID.wrap; }
      } else d = Math.min(d, bar - 3.5); // far away: a safe bound that still sees the wrapper flare
      S.id = id;
      return d;
    },
    material(id, p) {
      switch (id) {
        case ID.table: {
          // Dark lacquered boardroom table with a faint grain and a reflection.
          const grain = (vnoise2(p[0] * 0.03 + p[2] * 0.01, p[2] * 0.15, 3) - 0.5) * 0.12;
          return { albedo: 0.5 + grain * 0.5, spec: 0.25, gloss: 30, mirror: 0.06 };
        }
        case ID.choc: return { albedo: 0.22, spec: 0.55, gloss: 28, wrap: 0.2 };
        case ID.vein: return { albedo: 0.26, spec: 1.0, gloss: 40, wrap: 0.25 };
        case ID.wrap: return { albedo: 0.28, spec: 1.2, gloss: 90, mirror: 0.3 };
        case ID.seal: return { albedo: 0.22, spec: 1.0, gloss: 70, mirror: 0.25 };
        case ID.label: return { albedo: 0.86, spec: 0.9, gloss: 80, mirror: 0.15 };
      }
      return { albedo: 0.5, spec: 0, gloss: 1 };
    },
    bump(id, p) {
      if (id === ID.choc || id === ID.vein) return (vnoise2(p[0] * 1.4 + p[1], p[2] * 1.4 - p[1], 11) - 0.5) * 0.12 + (vnoise2(p[0] * 0.35, p[2] * 0.35 + p[1] * 0.3, 13) - 0.5) * 0.4;
      if (id === ID.wrap || id === ID.label) return (vnoise2(p[0] * 1.1 + p[1] * 0.7, p[2] * 1.1, 12) - 0.5) * 0.3;
      return 0;
    },
    env(d) {
      const soft = Math.max(0, d[1] * 0.6 - d[0] * 0.5 + d[2] * 0.2);
      return 0.08 + 0.2 * Math.max(0, d[1]) + 2.0 * Math.pow(soft, 5) + 0.8 * Math.pow(Math.max(0, d[0] * 0.7 - d[2] * 0.6), 6);
    },
    background: () => 0.02,
  };
  return S;
}

export const CAMERA: Camera = { pos: [-20, 70, 120], target: [3, 5, -3], fov: 40 };

/** Page position of a 3D point (bar-local u, v, w) for a camera stretched over `rect` (mm). */
export function project(rect: [number, number, number, number], u: number, v: number, w: number): [number, number] {
  const x = u * cr + w * sr, z = -u * sr + w * cr, y = v;
  const fwd = norm(sub(CAMERA.target, CAMERA.pos));
  const right = norm(cross(fwd, [0, 1, 0]));
  const up = cross(right, fwd);
  const q = sub([x, y, z], CAMERA.pos);
  const zf = q[0] * fwd[0] + q[1] * fwd[1] + q[2] * fwd[2];
  const th = Math.tan((CAMERA.fov * Math.PI) / 360);
  const aspect = rect[2] / rect[3];
  const px = (q[0] * right[0] + q[1] * right[1] + q[2] * right[2]) / zf / (2 * th * aspect) + 0.5;
  const py = -(q[0] * up[0] + q[1] * up[1] + q[2] * up[2]) / zf / (2 * th) + 0.5;
  return [rect[0] + px * rect[2], rect[1] + py * rect[3]];
}

export function barReference(rect: [number, number, number, number], cell: number, log?: (s: string) => void): Promise<SdfRender> {
  return cachedSdf({ module: new URL(import.meta.url).pathname, factory: 'snockers', camera: CAMERA, rect, cell }, new URL('../../out/cache', import.meta.url).pathname, log);
}
void sdCapsule;
