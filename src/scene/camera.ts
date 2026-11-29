// A pinhole camera that lands on a panel: scene centimetres in, page millimetres out.
import { type V3, cross, normalize, sub } from './math.ts';

export interface Camera {
  pos: V3;
  target: V3;
  up?: V3;
  /** Vertical field of view, degrees. */
  fov: number;
  /** The panel on the page, mm: [x, y, width, height]. */
  rect: [number, number, number, number];
}

export interface Basis { right: V3; up: V3; fwd: V3; /** Focal length in page mm. */ f: number; cx: number; cy: number }

export function cameraBasis(c: Camera): Basis {
  const fwd = normalize(sub(c.target, c.pos));
  const right = normalize(cross(fwd, c.up ?? [0, 1, 0]));
  const up = cross(right, fwd);
  const f = c.rect[3] / 2 / Math.tan((c.fov * Math.PI) / 360);
  return { right, up, fwd, f, cx: c.rect[0] + c.rect[2] / 2, cy: c.rect[1] + c.rect[3] / 2 };
}

/** World point -> [page x, page y, distance from the eye]. Distance matches G-buffer depth. */
export function project(B: Basis, eye: V3, p: V3): [number, number, number] {
  const d0 = p[0] - eye[0], d1 = p[1] - eye[1], d2 = p[2] - eye[2];
  const z = d0 * B.fwd[0] + d1 * B.fwd[1] + d2 * B.fwd[2];
  const x = d0 * B.right[0] + d1 * B.right[1] + d2 * B.right[2];
  const y = d0 * B.up[0] + d1 * B.up[1] + d2 * B.up[2];
  const k = B.f / Math.max(1e-6, z);
  return [B.cx + x * k, B.cy - y * k, Math.hypot(d0, d1, d2)];
}

/** Unit ray direction through a page point. */
export function rayDir(B: Basis, px: number, py: number): V3 {
  const u = px - B.cx, w = -(py - B.cy);
  return normalize([B.right[0] * u + B.up[0] * w + B.fwd[0] * B.f, B.right[1] * u + B.up[1] * w + B.fwd[1] * B.f, B.right[2] * u + B.up[2] * w + B.fwd[2] * B.f]);
}
