// Signed distance shapes as plain data. A shape is a tree of primitives and operators; it is
// never evaluated by walking the tree. Instead it is compiled to straight-line code: JavaScript
// for the CPU line renderer, GLSL for the live preview. Same data, two backends.
import { type Mat, type V3, add, apply, chain, invert, length, scale, scaleOf, sub, translate } from './math.ts';

export type Sdf =
  | { op: 'sphere'; r: number }
  | { op: 'ellipsoid'; r: V3 }
  /** Half extents `b`, corner radius `round`. */
  | { op: 'box'; b: V3; round: number }
  /** Cone with rounded ends from a (radius ra) to b (radius rb). A capsule when ra = rb. */
  | { op: 'cone'; a: V3; b: V3; ra: number; rb: number }
  /** Cylinder along y: half height h, radius r, edge radius round. */
  | { op: 'cyl'; h: number; r: number; round: number }
  /** Torus in the xz plane. */
  | { op: 'torus'; R: number; r: number }
  /** Five-point star in the xy plane (a point up), outer radius r, inner radius r * rf, half depth h along z. */
  | { op: 'star'; r: number; rf: number; h: number }
  /** Half-space: points with dot(n, p) > d are outside. */
  | { op: 'plane'; n: V3; d: number }
  | { op: 'union'; k: number; of: Sdf[] }
  | { op: 'inter'; k: number; of: Sdf[] }
  | { op: 'sub'; k: number; a: Sdf; b: Sdf }
  | { op: 'offset'; d: number; a: Sdf }
  /** `m` maps the child's local space into this space. Rigid + uniform scale only. */
  | { op: 'xf'; m: Mat; a: Sdf };

// ---- builders ----
export const sphere = (r: number): Sdf => ({ op: 'sphere', r });
export const ellipsoid = (rx: number, ry: number, rz: number): Sdf => ({ op: 'ellipsoid', r: [rx, ry, rz] });
export const box = (bx: number, by: number, bz: number, round = 0): Sdf => ({ op: 'box', b: [bx, by, bz], round });
export const cone = (a: V3, b: V3, ra: number, rb = ra): Sdf => ({ op: 'cone', a, b, ra, rb });
export const cyl = (h: number, r: number, round = 0): Sdf => ({ op: 'cyl', h, r, round });
export const torus = (R: number, r: number): Sdf => ({ op: 'torus', R, r });
export const star = (r: number, h: number, rf = 0.45): Sdf => ({ op: 'star', r, rf, h });
export const plane = (n: V3, d: number): Sdf => ({ op: 'plane', n, d });
export const union = (...of: Sdf[]): Sdf => ({ op: 'union', k: 0, of });
export const blend = (k: number, ...of: Sdf[]): Sdf => ({ op: 'union', k, of });
export const inter = (...of: Sdf[]): Sdf => ({ op: 'inter', k: 0, of });
export const carve = (a: Sdf, b: Sdf, k = 0): Sdf => ({ op: 'sub', k, a, b });
export const offset = (d: number, a: Sdf): Sdf => ({ op: 'offset', d, a });
export const xf = (m: Mat, a: Sdf): Sdf => ({ op: 'xf', m, a });
export const at = (p: V3, a: Sdf): Sdf => xf(translate(p), a);
/** Tapered tube through points (hair clumps, fingers): cones joined end to end, smoothly. */
export function tube(pts: V3[], radii: number[] | number, k = 0): Sdf {
  const r = (i: number) => (typeof radii === 'number' ? radii : radii[Math.min(i, radii.length - 1)]);
  const of: Sdf[] = [];
  for (let i = 0; i + 1 < pts.length; i++) of.push(cone(pts[i], pts[i + 1], r(i), r(i + 1)));
  return of.length === 1 ? of[0] : { op: 'union', k, of };
}

// ---- bounds: a sphere that contains the surface (for culling) ----
export interface Bound { c: V3; r: number }
const INF: Bound = { c: [0, 0, 0], r: Infinity };
export function bounds(s: Sdf): Bound {
  switch (s.op) {
    case 'sphere': return { c: [0, 0, 0], r: s.r };
    case 'ellipsoid': return { c: [0, 0, 0], r: Math.max(...s.r) };
    case 'box': return { c: [0, 0, 0], r: length(s.b) };
    case 'cone': {
      const c = scale(add(s.a, s.b), 0.5);
      return { c, r: length(sub(s.b, s.a)) / 2 + Math.max(s.ra, s.rb) };
    }
    case 'cyl': return { c: [0, 0, 0], r: Math.hypot(s.h, s.r) };
    case 'torus': return { c: [0, 0, 0], r: s.R + s.r };
    case 'star': return { c: [0, 0, 0], r: Math.hypot(s.r, s.h) };
    case 'plane': return INF;
    case 'union': {
      const bs = s.of.map(bounds);
      if (bs.some((b) => b.r === Infinity)) return INF;
      // A smooth union bulges at most k / 4 past its children.
      const e = enclose(bs);
      return { c: e.c, r: e.r + s.k * 0.25 };
    }
    case 'inter': return s.of.map(bounds).reduce((a, b) => (b.r < a.r ? b : a));
    case 'sub': return bounds(s.a);
    case 'offset': { const b = bounds(s.a); return { c: b.c, r: b.r + Math.max(0, s.d) }; }
    case 'xf': { const b = bounds(s.a); return { c: apply(s.m, b.c), r: b.r * scaleOf(s.m) }; }
  }
}
function enclose(bs: Bound[]): Bound {
  // Try the centroid and each child's centre; keep the smallest sphere.
  let c: V3 = [0, 0, 0];
  for (const b of bs) c = add(c, b.c);
  const cands = [scale(c, 1 / bs.length), ...bs.map((b) => b.c)];
  let best: Bound = { c: cands[0], r: Infinity };
  for (const cc of cands) {
    let r = 0;
    for (const b of bs) r = Math.max(r, length(sub(b.c, cc)) + b.r);
    if (r < best.r) best = { c: cc, r };
  }
  return best;
}

// ---- code generation ----
// Each backend implements the same small set of primitive functions; the generator emits a
// straight-line body that calls them with literal constants, so there is no tree walk per sample.

interface Dialect {
  num(n: number): string;
  decl(name: string, expr: string): string;
  /** Statement block executed only if a bound test passes. */
  guard(cond: string, body: string[]): string[];
  vec(x: string, y: string, z: string): string;
}

const JS: Dialect = {
  num: (n) => (Number.isFinite(n) ? (Math.abs(n) < 1e-12 ? '0' : String(+n.toPrecision(9))) : '1e30'),
  decl: (name, expr) => `const ${name} = ${expr};`,
  guard: (cond, body) => [`if (${cond}) {`, ...body.map((l) => '  ' + l), '}'],
  vec: (x, y, z) => `${x}, ${y}, ${z}`,
};
const fl = (n: number) => {
  if (!Number.isFinite(n)) return '1e30';
  const s = String(+n.toPrecision(9));
  return /[.e]/.test(s) ? s : s + '.0';
};
const GLSL: Dialect = {
  num: fl,
  decl: (name, expr) => `float ${name} = ${expr};`,
  guard: (cond, body) => [`if (${cond}) {`, ...body.map((l) => '  ' + l), '}'],
  vec: (x, y, z) => `${x}, ${y}, ${z}`,
};

class Gen {
  lines: string[] = [];
  private n = 0;
  constructor(readonly D: Dialect) {}
  tmp(prefix = 't') { return `${prefix}${this.n++}`; }
  emit(name: string, expr: string) { this.lines.push(this.D.decl(name, expr)); return name; }

  /** Emit code for `s` evaluated at point (X, Y, Z); returns the variable holding the distance. */
  sdf(s: Sdf, X: string, Y: string, Z: string): string {
    const N = this.D.num;
    switch (s.op) {
      case 'sphere': return this.emit(this.tmp(), `sdSphere(${X}, ${Y}, ${Z}, ${N(s.r)})`);
      case 'ellipsoid': return this.emit(this.tmp(), `sdEllipsoid(${X}, ${Y}, ${Z}, ${N(s.r[0])}, ${N(s.r[1])}, ${N(s.r[2])})`);
      case 'box': return this.emit(this.tmp(), `sdBox(${X}, ${Y}, ${Z}, ${N(s.b[0])}, ${N(s.b[1])}, ${N(s.b[2])}, ${N(s.round)})`);
      case 'cyl': return this.emit(this.tmp(), `sdCyl(${X}, ${Y}, ${Z}, ${N(s.h)}, ${N(s.r)}, ${N(s.round)})`);
      case 'torus': return this.emit(this.tmp(), `sdTorus(${X}, ${Y}, ${Z}, ${N(s.R)}, ${N(s.r)})`);
      case 'star': return this.emit(this.tmp(), `sdStar(${X}, ${Y}, ${Z}, ${N(s.r)}, ${N(s.rf)}, ${N(s.h)})`);
      case 'plane': return this.emit(this.tmp(), `(${N(s.n[0])} * ${X} + ${N(s.n[1])} * ${Y} + ${N(s.n[2])} * ${Z} - ${N(s.d)})`);
      case 'cone': {
        // Precompute the cone's constants (Inigo Quilez's exact round cone).
        const ba = sub(s.b, s.a), l2 = ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2, rr = s.ra - s.rb;
        const a2 = l2 - rr * rr, il2 = 1 / l2;
        if (a2 <= 0) return this.emit(this.tmp(), `sdSphere(${X} - ${N(s.b[0])}, ${Y} - ${N(s.b[1])}, ${Z} - ${N(s.b[2])}, ${N(s.rb)})`);
        return this.emit(this.tmp(), `sdCone(${X} - ${N(s.a[0])}, ${Y} - ${N(s.a[1])}, ${Z} - ${N(s.a[2])}, ${N(ba[0])}, ${N(ba[1])}, ${N(ba[2])}, ${N(l2)}, ${N(rr)}, ${N(a2)}, ${N(il2)}, ${N(s.ra)}, ${N(s.rb)})`);
      }
      case 'union': case 'inter': {
        const fn = s.op === 'union' ? (s.k > 0 ? 'smin' : 'min') : (s.k > 0 ? 'smax' : 'max');
        const parts = s.of.map((c) => this.sdf(c, X, Y, Z));
        let acc = parts[0];
        for (let i = 1; i < parts.length; i++) acc = this.emit(this.tmp(), s.k > 0 ? `${fn}(${acc}, ${parts[i]}, ${N(s.k)})` : `${fn === 'min' ? this.min() : this.max()}(${acc}, ${parts[i]})`);
        return acc;
      }
      case 'sub': {
        const a = this.sdf(s.a, X, Y, Z), b = this.sdf(s.b, X, Y, Z);
        return this.emit(this.tmp(), s.k > 0 ? `smax(${a}, -${b}, ${N(s.k)})` : `${this.max()}(${a}, -${b})`);
      }
      case 'offset': { const a = this.sdf(s.a, X, Y, Z); return this.emit(this.tmp(), `(${a} - ${N(s.d)})`); }
      case 'xf': {
        const m = invert(s.m), k = scaleOf(s.m);
        const x = this.emit(this.tmp('x'), `${N(m[0])} * ${X} + ${N(m[1])} * ${Y} + ${N(m[2])} * ${Z} + ${N(m[3])}`);
        const y = this.emit(this.tmp('y'), `${N(m[4])} * ${X} + ${N(m[5])} * ${Y} + ${N(m[6])} * ${Z} + ${N(m[7])}`);
        const z = this.emit(this.tmp('z'), `${N(m[8])} * ${X} + ${N(m[9])} * ${Y} + ${N(m[10])} * ${Z} + ${N(m[11])}`);
        const d = this.sdf(s.a, x, y, z);
        return Math.abs(k - 1) < 1e-9 ? d : this.emit(this.tmp(), `(${d} * ${N(k)})`);
      }
    }
  }
  min() { return this.D === JS ? 'Math.min' : 'min'; }
  max() { return this.D === JS ? 'Math.max' : 'max'; }
}

/** A compiled scene: distance and nearest part at a point. */
export interface Field {
  /** Distance to the nearest surface. Sets `field.id` to that part's index (-1 for none). */
  (x: number, y: number, z: number): number;
}
export interface CompiledScene { dist: Field; /** Part index of the last `dist` call. */ id: () => number; source: string }

const JS_PRELUDE = `
const sdSphere = (x, y, z, r) => Math.sqrt(x * x + y * y + z * z) - r;
const sdEllipsoid = (x, y, z, a, b, c) => {
  const k0 = Math.sqrt((x / a) ** 2 + (y / b) ** 2 + (z / c) ** 2);
  const k1 = Math.sqrt((x / (a * a)) ** 2 + (y / (b * b)) ** 2 + (z / (c * c)) ** 2);
  return k1 > 0 ? (k0 * (k0 - 1)) / k1 : -Math.min(a, b, c);
};
const sdBox = (x, y, z, bx, by, bz, r) => {
  const qx = Math.abs(x) - bx + r, qy = Math.abs(y) - by + r, qz = Math.abs(z) - bz + r;
  const ox = Math.max(qx, 0), oy = Math.max(qy, 0), oz = Math.max(qz, 0);
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - r;
};
const sdCyl = (x, y, z, h, r, rd) => {
  const dx = Math.sqrt(x * x + z * z) - r + rd, dy = Math.abs(y) - h + rd;
  const ox = Math.max(dx, 0), oy = Math.max(dy, 0);
  return Math.min(Math.max(dx, dy), 0) + Math.sqrt(ox * ox + oy * oy) - rd;
};
const sdTorus = (x, y, z, R, r) => { const q = Math.sqrt(x * x + z * z) - R; return Math.sqrt(q * q + y * y) - r; };
const sdCone = (px, py, pz, bx, by, bz, l2, rr, a2, il2, r1, r2) => {
  const y = px * bx + py * by + pz * bz, z = y - l2;
  const xx = px * l2 - bx * y, xy = py * l2 - by * y, xz = pz * l2 - bz * y;
  const x2 = xx * xx + xy * xy + xz * xz, y2 = y * y * l2, z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
};
const sdStar = (x, y, z, r, rf, hh) => {
  // Inigo Quilez's sdStar5, extruded along z.
  const k1x = 0.809016994375, k1y = -0.587785252292;
  let px = Math.abs(x), py = y, d;
  d = Math.max(k1x * px + k1y * py, 0); px -= 2 * d * k1x; py -= 2 * d * k1y;
  d = Math.max(-k1x * px + k1y * py, 0); px -= 2 * d * -k1x; py -= 2 * d * k1y;
  px = Math.abs(px); py -= r;
  const bax = rf * -k1y, bay = rf * k1x - 1;
  const h = Math.min(Math.max((px * bax + py * bay) / (bax * bax + bay * bay), 0), r);
  const d2 = Math.hypot(px - bax * h, py - bay * h) * Math.sign(py * bax - px * bay);
  const wz = Math.abs(z) - hh;
  return Math.min(Math.max(d2, wz), 0) + Math.hypot(Math.max(d2, 0), Math.max(wz, 0));
};
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const smax = (a, b, k) => -smin(-a, -b, k);
`;

export const GLSL_PRELUDE = `
float sdSphere(float x, float y, float z, float r) { return length(vec3(x, y, z)) - r; }
float sdEllipsoid(float x, float y, float z, float a, float b, float c) {
  vec3 p = vec3(x, y, z), r = vec3(a, b, c);
  float k0 = length(p / r), k1 = length(p / (r * r));
  return k1 > 0.0 ? k0 * (k0 - 1.0) / k1 : -min(a, min(b, c));
}
float sdBox(float x, float y, float z, float bx, float by, float bz, float r) {
  vec3 q = abs(vec3(x, y, z)) - vec3(bx, by, bz) + r;
  return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0) - r;
}
float sdCyl(float x, float y, float z, float h, float r, float rd) {
  vec2 d = vec2(length(vec2(x, z)) - r + rd, abs(y) - h + rd);
  return min(max(d.x, d.y), 0.0) + length(max(d, 0.0)) - rd;
}
float sdTorus(float x, float y, float z, float R, float r) { vec2 q = vec2(length(vec2(x, z)) - R, y); return length(q) - r; }
float sdCone(float px, float py, float pz, float bx, float by, float bz, float l2, float rr, float a2, float il2, float r1, float r2) {
  vec3 pa = vec3(px, py, pz), ba = vec3(bx, by, bz);
  float y = dot(pa, ba), z = y - l2;
  vec3 xv = pa * l2 - ba * y;
  float x2 = dot(xv, xv), y2 = y * y * l2, z2 = z * z * l2;
  float k = sign(rr) * rr * rr * x2;
  if (sign(z) * a2 * z2 > k) return sqrt(x2 + z2) * il2 - r2;
  if (sign(y) * a2 * y2 < k) return sqrt(x2 + y2) * il2 - r1;
  return (sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}
float sdStar(float x, float y, float z, float r, float rf, float hh) {
  vec2 k1 = vec2(0.809016994375, -0.587785252292), k2 = vec2(-k1.x, k1.y);
  vec2 p = vec2(abs(x), y);
  p -= 2.0 * max(dot(k1, p), 0.0) * k1;
  p -= 2.0 * max(dot(k2, p), 0.0) * k2;
  p.x = abs(p.x); p.y -= r;
  vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0);
  float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  float d2 = length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
  vec2 w = vec2(d2, abs(z) - hh);
  return min(max(w.x, w.y), 0.0) + length(max(w, 0.0));
}
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float smax(float a, float b, float k) { return -smin(-a, -b, k); }
`;

/**
 * Compile parts (world-space shapes) into one distance function. Parts are hard-unioned; each
 * part is skipped when its bounding sphere is farther than the best distance so far, so cost
 * grows with what is near a sample, not with the size of the scene.
 */
export function compileJS(parts: Sdf[]): CompiledScene {
  // One small function per part: V8 only optimizes functions up to a modest size, and a whole
  // character in one body would run in the interpreter.
  const g = new Gen(JS);
  const fns: string[] = [];
  const body: string[] = ['let best = 1e30, id = -1, d = 0;'];
  parts.forEach((s, i) => {
    const b = bounds(s);
    g.lines = [];
    const d = g.sdf(s, 'x', 'y', 'z');
    fns.push(`const part${i} = (x, y, z) => {`, ...g.lines.map((l) => '  ' + l), `  return ${d};`, '};');
    const inner = [`d = part${i}(x, y, z);`, `if (d < best) { best = d; id = ${i}; }`];
    if (b.r === Infinity) body.push(...inner);
    else {
      const N = JS.num;
      body.push(...JS.guard(`Math.sqrt((x - ${N(b.c[0])}) ** 2 + (y - ${N(b.c[1])}) ** 2 + (z - ${N(b.c[2])}) ** 2) - ${N(b.r)} < best`, inner));
    }
  });
  body.push('last = id;', 'return best;');
  const source = `${JS_PRELUDE}\n${fns.join('\n')}\nlet last = -1;\nconst dist = (x, y, z) => {\n${body.map((l) => '  ' + l).join('\n')}\n};\nreturn { dist, id: () => last };`;
  const made = new Function(source)() as { dist: Field; id: () => number };
  return { ...made, source };
}

/** GLSL body: `float sceneDist(vec3 p, out float id)`. */
export function compileGLSL(parts: Sdf[]): string {
  const g = new Gen(GLSL);
  const N = GLSL.num;
  const body: string[] = ['float best = 1e30; id = -1.0;', 'float x = p.x, y = p.y, z = p.z;'];
  parts.forEach((s, i) => {
    const b = bounds(s);
    g.lines = [];
    const d = g.sdf(s, 'x', 'y', 'z');
    const inner = [...g.lines, `if (${d} < best) { best = ${d}; id = ${fl(i)}; }`];
    if (b.r === Infinity) body.push('{', ...inner, '}');
    else body.push(...GLSL.guard(`length(p - vec3(${N(b.c[0])}, ${N(b.c[1])}, ${N(b.c[2])})) - ${N(b.r)} < best`, inner));
  });
  body.push('return best;');
  return `${GLSL_PRELUDE}\nfloat sceneDist(vec3 p, out float id) {\n${body.map((l) => '  ' + l).join('\n')}\n}\n`;
}

/**
 * Tree-walking evaluator: slow, but needs no code generation, so it runs anywhere (pages that
 * forbid eval). Used for one-off queries such as casting decals onto a host.
 */
export function evalSdf(s: Sdf, x: number, y: number, z: number): number {
  switch (s.op) {
    case 'sphere': return Math.hypot(x, y, z) - s.r;
    case 'ellipsoid': {
      const [a, b, c] = s.r;
      const k0 = Math.hypot(x / a, y / b, z / c), k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c));
      return k1 > 0 ? (k0 * (k0 - 1)) / k1 : -Math.min(a, b, c);
    }
    case 'box': {
      const qx = Math.abs(x) - s.b[0] + s.round, qy = Math.abs(y) - s.b[1] + s.round, qz = Math.abs(z) - s.b[2] + s.round;
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - s.round;
    }
    case 'cyl': {
      const dx = Math.hypot(x, z) - s.r + s.round, dy = Math.abs(y) - s.h + s.round;
      return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - s.round;
    }
    case 'torus': return Math.hypot(Math.hypot(x, z) - s.R, y) - s.r;
    case 'star': return starDist(x, y, z, s.r, s.rf, s.h);
    case 'plane': return s.n[0] * x + s.n[1] * y + s.n[2] * z - s.d;
    case 'cone': {
      const ba = sub(s.b, s.a), l2 = ba[0] ** 2 + ba[1] ** 2 + ba[2] ** 2, rr = s.ra - s.rb, a2 = l2 - rr * rr, il2 = 1 / l2;
      if (a2 <= 0) return Math.hypot(x - s.b[0], y - s.b[1], z - s.b[2]) - s.rb;
      const px = x - s.a[0], py = y - s.a[1], pz = z - s.a[2];
      const yy = px * ba[0] + py * ba[1] + pz * ba[2], zz = yy - l2;
      const xx = px * l2 - ba[0] * yy, xy = py * l2 - ba[1] * yy, xz = pz * l2 - ba[2] * yy;
      const x2 = xx * xx + xy * xy + xz * xz, y2 = yy * yy * l2, z2 = zz * zz * l2, k = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(zz) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - s.rb;
      if (Math.sign(yy) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - s.ra;
      return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - s.ra;
    }
    case 'union': case 'inter': {
      const sgn = s.op === 'union' ? 1 : -1;
      let d = sgn * evalSdf(s.of[0], x, y, z);
      for (let i = 1; i < s.of.length; i++) {
        const e = sgn * evalSdf(s.of[i], x, y, z);
        if (s.k > 0) { const h = Math.max(s.k - Math.abs(d - e), 0) / s.k; d = Math.min(d, e) - h * h * s.k * 0.25; } else d = Math.min(d, e);
      }
      return sgn * d;
    }
    case 'sub': {
      const a = evalSdf(s.a, x, y, z), b = -evalSdf(s.b, x, y, z);
      if (s.k > 0) { const h = Math.max(s.k - Math.abs(a - b), 0) / s.k; return Math.max(a, b) + h * h * s.k * 0.25; }
      return Math.max(a, b);
    }
    case 'offset': return evalSdf(s.a, x, y, z) - s.d;
    case 'xf': {
      const m = inverseCache.get(s) ?? (() => { const v = { inv: invert(s.m), k: scaleOf(s.m) }; inverseCache.set(s, v); return v; })();
      const i = m.inv;
      return evalSdf(s.a, i[0] * x + i[1] * y + i[2] * z + i[3], i[4] * x + i[5] * y + i[6] * z + i[7], i[8] * x + i[9] * y + i[10] * z + i[11]) * m.k;
    }
  }
}
function starDist(x: number, y: number, z: number, r: number, rf: number, hh: number) {
  const k1x = 0.809016994375, k1y = -0.587785252292;
  let px = Math.abs(x), py = y, d;
  d = Math.max(k1x * px + k1y * py, 0); px -= 2 * d * k1x; py -= 2 * d * k1y;
  d = Math.max(-k1x * px + k1y * py, 0); px -= 2 * d * -k1x; py -= 2 * d * k1y;
  px = Math.abs(px); py -= r;
  const bax = rf * -k1y, bay = rf * k1x - 1;
  const h = Math.min(Math.max((px * bax + py * bay) / (bax * bax + bay * bay), 0), r);
  const d2 = Math.hypot(px - bax * h, py - bay * h) * Math.sign(py * bax - px * bay);
  const wz = Math.abs(z) - hh;
  return Math.min(Math.max(d2, wz), 0) + Math.hypot(Math.max(d2, 0), Math.max(wz, 0));
}
const inverseCache = new WeakMap<Sdf, { inv: readonly number[]; k: number }>();

/** Bake a transform into a shape (for placing parts in world space). */
export const placed = (m: Mat, s: Sdf): Sdf => (m.every((v, i) => v === [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0][i]) ? s : xf(m, s));
export { chain };
