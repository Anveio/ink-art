// The scene: a tree of plain, immutable data. Characters, props and effects are functions that
// return or rewrite trees; nothing here has methods or hidden state, so a scene can be hashed
// for caching, shipped to workers, compiled to GLSL for the preview, and diffed in git.
//
// Level of detail is part of the data. Every node may carry `lod` (the least detail at which it
// is drawn), and `pick` chooses between alternatives by detail. The detail level at a node is
//
//   L = panel detail + node bias + log2(page scale at the node / refScale)   (refScale 0.7 mm/cm)
//
// where page scale is page millimetres per scene centimetre at the node's depth. So the same
// scene drawn wide shows less, drawn close shows more, and two things the same size on the page
// get the same treatment. That rule is the whole of "consistent detail".
import type { PencilName } from '../sdk/pencils.ts';
import type { StrokeOpts } from '../sdk/page.ts';
import { type Mat, type V3, IDENTITY, apply, applyDir, chain, length, normalize, rotX, rotY, rotZ, scaleOf, scaling, sub, translate } from './math.ts';
import { type Sdf, evalSdf, placed } from './sdf.ts';
import { type Camera, cameraBasis } from './camera.ts';

/** How a solid's outlines are drawn. Lines appear where depth jumps, at creases, and between sets. */
export interface SolidInk {
  /**
   * Line set. Surfaces of one set meeting smoothly draw no line between them; different sets do.
   * 'family:name' sets (skin:finger-1) draw lines between each other but join into one stroke.
   */
  set?: string;
  /** Line weight multiplier. */
  weight?: number;
  pencil?: PencilName;
  /** Crease angle in degrees above which a fold draws a line (default 50). */
  crease?: number;
  /** false: the solid hides things but draws no lines of its own. */
  lines?: boolean;
  /**
   * A spot black: fill what is seen of this solid flat with soft lead at this darkness (0..1).
   * For shapes the design calls dark (pupils, lash wings, the inside of a mouth), not for light
   * and shadow; it costs no accent budget.
   */
  fill?: number;
}

export type PenName = 'contour' | 'inner' | 'fine' | 'hair' | 'heavy' | 'soft' | 'room';
export interface CurveInk {
  pen?: PenName;
  weight?: number;
  /** Fill the closed curve solid (pupils, a mouth). */
  fill?: boolean;
  /** Extra stroke options passed to the pencil. */
  with?: StrokeOpts;
}

interface Base {
  name: string; lod?: number; bias?: number;
  /**
   * Smallest feature (cm) this subtree needs resolved. Where the main G-buffer cell would be
   * coarser than that, its parts get a finer G-buffer of their own, just over their screen area.
   */
  res?: number;
}
export interface Group extends Base { kind: 'group'; m: Mat; children: Node[] }
export interface Solid extends Base { kind: 'solid'; sdf: Sdf; ink: SolidInk }
export interface Curve extends Base {
  kind: 'curve'; pts: V3[]; closed: boolean; smooth: boolean; ink: CurveInk;
  /** Wrap onto a solid (by name) by casting each point along `dir` (local), like a decal. */
  wrap?: { host: string; dir: V3; lift: number };
}
export interface Pick extends Base { kind: 'pick'; options: { min: number; node: Node }[] }
/** A named point: balloon tails, sound effects. Projected but never drawn. */
export interface Anchor extends Base { kind: 'anchor'; at: V3 }
/** Hand lettering placed in 3D (chart labels). Size is cap height in cm. */
export interface Label extends Base { kind: 'label'; text: string; at: V3; size: number; align: 'left' | 'center' | 'right' }
/**
 * A deliberate patch of tone. Shading is rare and costs attention, so each one is named and
 * counted (see `Resolved.accents` and the panel's budget). `u` and `v` are the half axes of an
 * ellipse in local space; `mask` keeps the tone on one line set.
 */
export interface Accent extends Base {
  kind: 'accent'; style: 'glisten' | 'smudge'; at: V3; u: V3; v: V3; value: number; mask?: string;
  /** Where a glint is lifted out with the eraser, as fractions of (u, v). */
  glint?: [number, number][];
  /** Glint radius as a fraction of the accent's size (default 0.12). */
  glintSize?: number;
}
export type Node = Group | Solid | Curve | Pick | Anchor | Label | Accent;

// ---------- builders ----------

export const group = (name: string, ...children: Node[]): Group => ({ kind: 'group', name, m: IDENTITY, children });
export const solid = (name: string, sdf: Sdf, ink: SolidInk = {}): Solid => ({ kind: 'solid', name, sdf, ink });
export const curve = (name: string, pts: V3[], ink: CurveInk = {}, o: { closed?: boolean; smooth?: boolean } = {}): Curve =>
  ({ kind: 'curve', name, pts, closed: o.closed ?? false, smooth: o.smooth ?? true, ink });
export const anchor = (name: string, at: V3): Anchor => ({ kind: 'anchor', name, at });
export const label = (name: string, text: string, at: V3, size: number, align: Label['align'] = 'center'): Label => ({ kind: 'label', name, text, at, size, align });
export const accent = (name: string, a: Omit<Accent, 'kind' | 'name'>): Accent => ({ kind: 'accent', name, ...a });
/** Choose by detail: the option with the highest `min` that the detail level reaches. */
export const pick = (name: string, ...options: [number, Node][]): Pick => ({ kind: 'pick', name, options: options.map(([min, node]) => ({ min, node })) });

/**
 * Curves drawn on a surface, given in 2D (x right, y up) on the local z = 0 plane and cast along
 * -z onto `host` (a solid's name). Eyes, mouths and blush live on the face this way and turn with it.
 */
export function decal(name: string, host: string, pts: [number, number][], ink: CurveInk = {}, o: { closed?: boolean; smooth?: boolean; lift?: number; depth?: number } = {}): Curve {
  const z = o.depth ?? 40;
  return { ...curve(name, pts.map(([x, y]): V3 => [x, y, z]), ink, o), wrap: { host, dir: [0, 0, -1], lift: o.lift ?? 0.04 } };
}

// ---------- transforms (return new nodes) ----------

const withM = (n: Node, m: Mat): Group => (n.kind === 'group' ? { ...n, m: chain(m, n.m) } : { kind: 'group', name: n.name + '@', m, children: [n] });
export const move = (t: V3, n: Node): Group => withM(n, translate(t));
export const turn = (deg: { x?: number; y?: number; z?: number }, n: Node): Group => withM(n, chain(rotY(deg.y ?? 0), rotX(deg.x ?? 0), rotZ(deg.z ?? 0)));
export const resize = (k: number, n: Node): Group => withM(n, scaling(k));
export const place = (m: Mat, n: Node): Group => withM(n, m);
/** Only draw at detail >= min. */
export const atDetail = <N extends Node>(min: number, n: N): N => ({ ...n, lod: min });
/** Ask for features down to `cm` to be resolved (a finer G-buffer over this subtree only). */
export const resolveTo = <N extends Node>(cm: number, n: N): N => ({ ...n, res: cm });
/** Shift a subtree's detail (positive: more detail than its size alone would earn). */
export const bias = <N extends Node>(b: number, n: N): N => ({ ...n, bias: (n.bias ?? 0) + b });

// ---------- editing: effects are functions from tree to tree ----------

export type Effect = (n: Node) => Node;
export const compose = (...fx: Effect[]): Effect => (n) => fx.reduce((acc, f) => f(acc), n);

/** Rewrite every node called `name` (anywhere below `n`) with `fn`. */
export function edit(name: string, fn: (n: Node) => Node): Effect {
  const go = (n: Node): Node => {
    if (n.name === name) return fn(n);
    if (n.kind === 'group') return { ...n, children: n.children.map(go) };
    if (n.kind === 'pick') return { ...n, options: n.options.map((o) => ({ ...o, node: go(o.node) })) };
    return n;
  };
  return go;
}
/** Replace the node called `name`, keeping its transform if it had one. */
export const replace = (name: string, by: Node): Effect => edit(name, (old) => (old.kind === 'group' && by.kind === 'group' ? { ...by, m: chain(old.m, by.m), name } : { ...by, name }));
/** Add children to the group called `name`. */
export const attach = (name: string, ...kids: Node[]): Effect => edit(name, (g) => (g.kind === 'group' ? { ...g, children: [...g.children, ...kids] } : group(name, g, ...kids)));
/** Remove nodes called `name`. */
export function drop(name: string): Effect {
  const go = (n: Node): Node => (n.kind === 'group' ? { ...n, children: n.children.filter((c) => c.name !== name).map(go) } : n);
  return go;
}
export function find(n: Node, name: string): Node | undefined {
  if (n.name === name) return n;
  if (n.kind === 'group') for (const c of n.children) { const f = find(c, name); if (f) return f; }
  if (n.kind === 'pick') for (const o of n.options) { const f = find(o.node, name); if (f) return f; }
  return undefined;
}

// ---------- resolve: tree + camera + detail -> flat lists in world space ----------

export interface ResolveOpts {
  /** Panel detail level (0 doodle .. 3 studio). */
  detail?: number;
  /** Page mm per scene cm at which detail is nominal (default 0.7: a standing figure about fills a panel). */
  refScale?: number;
}
export interface RPart { index: number; path: string; sdf: Sdf; ink: Required<Pick2<SolidInk, 'set' | 'weight' | 'crease' | 'lines'>> & { pencil?: PencilName; fill?: number }; detail: number; res?: number }
type Pick2<T, K extends keyof T> = { [P in K]-?: NonNullable<T[P]> };
export interface RCurve { path: string; pts: V3[]; closed: boolean; ink: CurveInk; detail: number; /** Points are on a surface. */ wrapped: boolean }
export interface RLabel { path: string; text: string; at: V3; size: number; align: Label['align']; right: V3; detail: number }
export interface RAccent { path: string; style: Accent['style']; at: V3; u: V3; v: V3; value: number; mask?: string; glint: [number, number][]; glintSize: number; detail: number }
export interface Resolved {
  parts: RPart[];
  curves: RCurve[];
  labels: RLabel[];
  accents: RAccent[];
  anchors: Record<string, V3>;
  /** Detail level at the camera's target: the panel's focus. Things far below it fade. */
  focus: number;
  /** Detail level of every group and solid that was visited, by path (for inspection). */
  detailAt: Record<string, number>;
}

export function resolve(root: Node, cam: Camera, o: ResolveOpts = {}): Resolved {
  const detail = o.detail ?? 1, ref = o.refScale ?? 0.7;
  const B = cameraBasis(cam);
  const scaleAt = (p: V3) => {
    const d = (p[0] - cam.pos[0]) * B.fwd[0] + (p[1] - cam.pos[1]) * B.fwd[1] + (p[2] - cam.pos[2]) * B.fwd[2];
    return B.f / Math.max(1, d);
  };
  const out: Resolved = { parts: [], curves: [], labels: [], accents: [], anchors: {}, focus: detail + Math.log2(scaleAt(cam.target) / ref), detailAt: {} };
  const pendingWraps: { c: Curve; m: Mat; path: string; detail: number }[] = [];
  const hosts = new Map<string, { sdf: Sdf }>();

  const walk = (n: Node, m: Mat, path: string, inBias: number, inRes?: number) => {
    const b = inBias + (n.bias ?? 0);
    const rs = n.res ?? inRes;
    const origin = n.kind === 'group' ? apply(chain(m, n.m), [0, 0, 0]) : apply(m, n.kind === 'anchor' || n.kind === 'label' || n.kind === 'accent' ? n.at : [0, 0, 0]);
    const L = detail + b + Math.log2(scaleAt(origin) / ref);
    if (n.lod !== undefined && L < n.lod) return;
    const p = path ? `${path}/${n.name}` : n.name;
    switch (n.kind) {
      case 'group': {
        out.detailAt[p] = L;
        const mm = chain(m, n.m);
        for (const c of n.children) walk(c, mm, p, b, rs);
        return;
      }
      case 'pick': {
        let best: Node | undefined;
        let bestMin = -Infinity;
        for (const opt of n.options) if (L >= opt.min && (!best || opt.min > bestMin)) { best = opt.node; bestMin = opt.min; }
        if (best) walk(best, m, p, b, rs);
        return;
      }
      case 'solid': {
        const sdf = placed(m, n.sdf);
        out.detailAt[p] = L;
        hosts.set(n.name, { sdf });
        out.parts.push({ index: out.parts.length, path: p, sdf, detail: L, res: rs, ink: { set: n.ink.set ?? n.name, weight: n.ink.weight ?? 1, crease: n.ink.crease ?? 50, lines: n.ink.lines ?? true, pencil: n.ink.pencil, fill: n.ink.fill } });
        return;
      }
      case 'curve': {
        if (n.wrap) { pendingWraps.push({ c: n, m, path: p, detail: L }); return; }
        out.curves.push({ path: p, pts: spline3(n.pts.map((q) => apply(m, q)), n.closed, n.smooth), closed: n.closed, ink: n.ink, detail: L, wrapped: false });
        return;
      }
      case 'anchor': out.anchors[n.name] = origin; return;
      case 'label': out.labels.push({ path: p, text: n.text, at: origin, size: n.size * scaleOf(m), align: n.align, right: normalize(applyDir(m, [1, 0, 0])), detail: L }); return;
      case 'accent': out.accents.push({ path: p, style: n.style, at: origin, u: applyDir(m, n.u), v: applyDir(m, n.v), value: n.value, mask: n.mask, glint: n.glint ?? [], glintSize: n.glintSize ?? 0.12, detail: L }); return;
    }
  };
  walk(root, IDENTITY, '', 0);

  // Decals: cast each (splined) point onto its host along the decal's direction.
  for (const w of pendingWraps) {
    const host = hosts.get(w.c.wrap!.host);
    if (!host) throw new Error(`${w.path}: wrap host "${w.c.wrap!.host}" is not in the scene (or is below its detail level)`);
    const f = { dist: (x: number, y: number, z: number) => evalSdf(host.sdf, x, y, z) };
    const dir = normalize(applyDir(w.m, w.c.wrap!.dir));
    const pts = spline3(w.c.pts.map((q) => apply(w.m, q)), w.c.closed, w.c.smooth);
    const cast: V3[] = [];
    for (const q of pts) {
      let t = 0, hit = false;
      for (let i = 0; i < 200 && t < 200; i++) {
        const d = f.dist(q[0] + dir[0] * t, q[1] + dir[1] * t, q[2] + dir[2] * t);
        if (d < 0.002) { hit = true; break; }
        t += d * 0.9;
      }
      if (hit) { const lt = t - w.c.wrap!.lift; cast.push([q[0] + dir[0] * lt, q[1] + dir[1] * lt, q[2] + dir[2] * lt]); }
    }
    if (cast.length >= 2) out.curves.push({ path: w.path, pts: cast, closed: w.c.closed, ink: w.c.ink, detail: w.detail, wrapped: true });
  }
  return out;
}

/** Catmull-Rom through 3D control points, about 0.25 cm per sample. */
export function spline3(pts: V3[], closed: boolean, smooth: boolean): V3[] {
  if (!smooth || pts.length < 3) return densify(closed ? [...pts, pts[0]] : pts, 0.25);
  const P = closed ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]];
  const out: V3[] = [];
  for (let i = 1; i + 2 < P.length; i++) {
    const p0 = P[i - 1], p1 = P[i], p2 = P[i + 1], p3 = P[i + 2];
    const n = Math.max(2, Math.ceil(length(sub(p2, p1)) / 0.25));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const c = (a: number, b: number, cc: number, d: number) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
      out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1]), c(p0[2], p1[2], p2[2], p3[2])]);
    }
  }
  out.push(closed ? pts[0] : pts[pts.length - 1]);
  return out;
}
function densify(pts: V3[], step: number): V3[] {
  const out: V3[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.ceil(length(sub(b, a)) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n, a[2] + (b[2] - a[2]) * k / n]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}
