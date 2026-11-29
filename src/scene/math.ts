// Small, allocation-light 3D math for the scene layer. World units are centimetres, y up.
export type V3 = readonly [number, number, number];
/** Affine transform, row-major 3x4: [a b c tx; d e f ty; g h i tz]. Rigid motion + uniform scale. */
export type Mat = readonly number[];

export const v = (x: number, y: number, z: number): V3 => [x, y, z];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: V3): V3 => scale(a, 1 / (length(a) || 1));
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export const IDENTITY: Mat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

export const translate = (t: V3): Mat => [1, 0, 0, t[0], 0, 1, 0, t[1], 0, 0, 1, t[2]];
export const scaling = (k: number): Mat => [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0];
const rad = (deg: number) => (deg * Math.PI) / 180;
export function rotX(deg: number): Mat { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]; }
export function rotY(deg: number): Mat { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]; }
export function rotZ(deg: number): Mat { const c = Math.cos(rad(deg)), s = Math.sin(rad(deg)); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]; }

/** a * b: apply b first, then a. */
export function mul(a: Mat, b: Mat): Mat {
  const o = new Array<number>(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 4; c++) {
      o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0);
    }
  }
  return o;
}
/** Compose left to right: chain(A, B, C) = A * B * C. */
export const chain = (...ms: Mat[]): Mat => ms.reduce(mul, IDENTITY);

export const apply = (m: Mat, p: V3): V3 => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3],
  m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7],
  m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11],
];
export const applyDir = (m: Mat, p: V3): V3 => [
  m[0] * p[0] + m[1] * p[1] + m[2] * p[2],
  m[4] * p[0] + m[5] * p[1] + m[6] * p[2],
  m[8] * p[0] + m[9] * p[1] + m[10] * p[2],
];
/** Uniform scale factor of a transform. */
export const scaleOf = (m: Mat) => Math.cbrt(Math.abs(m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8])));

export function invert(m: Mat): Mat {
  const [a, b, c, tx, d, e, f, ty, g, h, i, tz] = m;
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  const k = 1 / det;
  const r = [
    A * k, -(b * i - c * h) * k, (b * f - c * e) * k,
    B * k, (a * i - c * g) * k, -(a * f - c * d) * k,
    C * k, -(a * h - b * g) * k, (a * e - b * d) * k,
  ];
  return [
    r[0], r[1], r[2], -(r[0] * tx + r[1] * ty + r[2] * tz),
    r[3], r[4], r[5], -(r[3] * tx + r[4] * ty + r[5] * tz),
    r[6], r[7], r[8], -(r[6] * tx + r[7] * ty + r[8] * tz),
  ];
}

/** Rotation taking +y to `dir` (shortest arc), for orienting limbs. */
export function aim(dir: V3): Mat {
  const d = normalize(dir), y: V3 = [0, 1, 0];
  const c = dot(y, d);
  if (c > 0.9999) return IDENTITY;
  if (c < -0.9999) return rotX(180);
  const ax = normalize(cross(y, d)), s = Math.sqrt(1 - c * c), t = 1 - c;
  const [x, yy, z] = ax;
  return [t * x * x + c, t * x * yy - s * z, t * x * z + s * yy, 0, t * x * yy + s * z, t * yy * yy + c, t * yy * z - s * x, 0, t * x * z - s * yy, t * yy * z + s * x, t * z * z + c, 0];
}
