// Mags, as a 3D figure. Tall, broad-shouldered, curvy; a bodycon business dress; round glasses;
// long messy hair in pointed clumps; a derpy, lovable anime face.
//
// Built from a few smooth forms so her contours come out as long clean curves: the body is one
// blended surface (no stitched-together outlines), the dress is that surface offset a hair and cut
// at the neckline, and the face is drawn on the head as decals so it turns with it.
//
// The face has named slots ('eyes', 'brows', 'mouth', 'face-extras') that effects replace.
// Units cm, feet at y = 0, facing +z, her right hand on the -x side.
import { type V3, chain, normalize, rotX, rotY, sub, translate } from '../../src/scene/math.ts';
import { type Sdf, at, blend, box, carve, cone, ellipsoid, inter, offset, plane, sphere, torus, tube, union, xf } from '../../src/scene/sdf.ts';
import { type Node, accent, anchor, atDetail, curve, decal, group, pick, place, solid } from '../../src/scene/scene.ts';
import { FIST, POINT, frame, hand } from './hands.ts';

// ---------- body ----------

/** The skin surface of the torso, neck and bust as one blended form. */
export function torsoSdf(): Sdf {
  const bust = (side: number) => at([side * 8.2, 127.4, 8.0], ellipsoid(9.0, 8.6, 8.2));
  // The core is blended wide, so hips, waist and ribs read as one long S curve, not a stack.
  const core = blend(9,
    at([0, 90, -1], ellipsoid(18, 14, 12.5)), // hips
    at([0, 107, -0.5], ellipsoid(11.2, 10, 8.6)), // waist
    at([0, 124.5, -1.2], ellipsoid(13.6, 13.2, 9.6)), // ribcage
    at([0, 138, -1], ellipsoid(12.5, 6, 7.6)), // upper chest
  );
  return blend(3.6,
    core,
    cone([-14, 143, -2], [14, 143, -2], 5.0), // shoulder line
    blend(2.4, bust(-1), bust(1)),
    cone([0, 141, -1.5], [0, 156, 0], 4.9, 4.4), // neck
    // Thighs, down behind the table.
    cone([-9, 86, 0], [-8.5, 50, 1], 8.6, 6.4),
    cone([9, 86, 0], [8.5, 50, 1], 8.6, 6.4),
  );
}

/** Where the dress covers the torso: below a V neckline at the front (or anywhere at the back), below the shoulders. */
function dressRegion(): Sdf {
  const n1 = normalize([-1.25, 1, 0.25]), n2 = normalize([1.25, 1, 0.25]);
  const belowV = union(plane(n1, n1[1] * 127), plane(n2, n2[1] * 127), plane([0, 0, 1], -3));
  return inter(belowV, plane([0, 1, 0], 150));
}

interface ArmPose { shoulder: V3; elbow: V3; wrist: V3; /** Back of the hand faces this way. */ back: V3; fwd: V3 }

function arm(name: string, a: ArmPose, handNode: Node): Node {
  const sleeve = blend(1.5,
    tube([a.shoulder, a.elbow], [4.5, 3.7]),
    tube([a.elbow, a.wrist], [3.6, 2.8]),
    sphere(0.01),
  );
  return group(name,
    solid(`${name}-sleeve`, sleeve, { set: 'dress', crease: 70 }),
    place(frame(a.fwd, a.back, a.wrist), handNode),
  );
}

/**
 * A few drawn lines that say where the forms turn, the way an artist would add them: the inner
 * curves of the bust meeting the cleavage, where the bust sits on the ribs, the collarbones, a
 * pull in the dress at the waist. Contours alone leave the figure flat; these give it depth.
 */
function formLines(): Node {
  const on = (host: string, name: string, pts: [number, number][], pen: 'inner' | 'fine', weight: number) => decal(name, host, pts, { pen, weight }, { depth: 60 });
  const both = (f: (s: number, n: string) => Node) => [f(1, 'l'), f(-1, 'r')];
  return group('form-lines',
    ...both((s, n) => on('body-skin', `bust-inner-${n}`, [[s * 0.25, 128.4], [s * 1.6, 130.0], [s * 3.4, 131.6], [s * 5.0, 132.6]], 'fine', 0.8)),
    ...both((s, n) => on('dress', `underbust-${n}`, [[s * 2.4, 120.6], [s * 6.0, 119.3], [s * 10.0, 119.6], [s * 13.6, 121.6]], 'inner', 0.85)),
    atDetail(0.5, group('collarbones', ...both((s, n) => on('body-skin', `collar-${n}`, [[s * 2.6, 141.2], [s * 5.4, 141.9], [s * 8.8, 142.6]], 'fine', 0.7)))),
    atDetail(2.2, group('neck',
      on('body-skin', 'neck-l', [[2.3, 152.5], [2.0, 149.5], [1.5, 146.8]], 'fine', 0.5),
      on('body-skin', 'neck-r', [[-2.3, 152.5], [-2.0, 149.5], [-1.5, 146.8]], 'fine', 0.5),
    )),
    atDetail(0.8, group('dress-pull',
      on('dress', 'pull-0', [[13.2, 113.4], [11.0, 110.8], [9.8, 109.6]], 'fine', 0.65),
      on('dress', 'pull-1', [[12.8, 104.6], [10.6, 103.4]], 'fine', 0.6),
    )),
  );
}

// ---------- head and face ----------

const HEAD_C: V3 = [0, 166, 0];

/** Head local: origin at the head centre, eye line at y = -1.5, face front at z ~ 9.5. */
function headSdf(): Sdf {
  return blend(3.2,
    at([0, 1.2, -0.6], ellipsoid(9.2, 10.8, 10.0)), // cranium
    cone([0, -2.5, 3.0], [0, -9.6, 5.9], 7.0, 1.6), // jaw to a small, slightly pointed chin
    at([-4.0, -5.0, 4.4], sphere(3.2)), at([4.0, -5.0, 4.4], sphere(3.2)), // cheeks
  );
}

type P2 = [number, number];
const mirror = (pts: P2[]): P2[] => pts.map(([x, y]) => [-x, y]);

/** One open anime eye on the face plane; `s` = +1 her left (viewer's right), -1 her right. */
function eye(s: number, name: string): Node {
  const m = (pts: P2[]) => (s > 0 ? pts : mirror(pts));
  const cx = 3.75;
  return group(name,
    // Upper lash line: heavy, with the outer flick.
    decal(`${name}-lash`, 'head', m([[1.3, -0.9], [2.4, 0.1], [3.9, 0.55], [5.4, 0.15], [6.3, -0.7]]), { pen: 'heavy', weight: 1.1 }),
    decal(`${name}-flick`, 'head', m([[5.5, 0.1], [6.5, 0.3], [7.0, -0.1]]), { pen: 'heavy', weight: 0.8 }),
    atDetail(0.3, decal(`${name}-crease`, 'head', m([[2.2, 1.0], [3.8, 1.5], [5.4, 1.1]]), { pen: 'fine', weight: 0.75 })),
    decal(`${name}-lower`, 'head', m([[2.7, -4.35], [3.8, -4.55], [5.1, -4.2]]), { pen: 'fine', weight: 0.8 }),
    // Iris, pupil and catchlights.
    decal(`${name}-iris`, 'head', m(ellipse([cx, -2.1], 1.55, 2.05, 22, 0.3)), { pen: 'inner', weight: 0.9 }, { closed: true }),
    decal(`${name}-pupil`, 'head', m(ellipse([cx, -2.35], 0.62, 0.95, 14)), { pen: 'inner', fill: true, weight: 0.8 }, { closed: true }),
    decal(`${name}-catch`, 'head', m(ellipse([cx - 0.55 * s * s, -1.3], 0.42, 0.42, 10)), { pen: 'fine', weight: 0.6 }, { closed: true }),
    atDetail(1, decal(`${name}-iris-band`, 'head', m([[cx - 1.25, -1.1], [cx, -0.55], [cx + 1.25, -1.1]]), { pen: 'inner', weight: 0.7 })),
  );
}

function ellipse(c: P2, rx: number, ry: number, n: number, a0 = 0): P2[] {
  return Array.from({ length: n }, (_, k) => { const a = a0 + (k / n) * Math.PI * 2; return [c[0] + Math.cos(a) * rx, c[1] + Math.sin(a) * ry] as P2; });
}

export const openEyes = (): Node => group('eyes', eye(1, 'eye-l'), eye(-1, 'eye-r'));

function brows(): Node {
  return group('brows',
    decal('brow-l', 'head', [[1.6, 3.0], [3.6, 3.9], [6.0, 3.5]], { pen: 'fine', weight: 0.9 }),
    decal('brow-r', 'head', mirror([[1.6, 3.0], [3.6, 3.9], [6.0, 3.5]]), { pen: 'fine', weight: 0.9 }),
  );
}

/** Wide open, proud grin: "...AND THAT, TEAM!" */
export function grin(): Node {
  return group('mouth',
    decal('mouth-line', 'head', [[-1.80, -7.30], [-0.86, -7.56], [0.00, -7.60], [0.86, -7.56], [1.80, -7.30], [1.22, -8.57], [0.00, -9.10], [-1.22, -8.57]], { pen: 'inner', weight: 0.95 }, { closed: true }),
    decal('mouth-dark', 'head', [[-1.37, -7.64], [0.00, -7.75], [1.37, -7.64], [0.86, -8.12], [0.00, -8.31], [-0.86, -8.12]], { pen: 'inner', fill: true, weight: 0.6 }, { closed: true }),
    decal('tongue', 'head', [[-0.86, -8.54], [0.00, -8.24], [0.86, -8.54]], { pen: 'fine', weight: 0.7 }),
  );
}

function faceExtras(): Node {
  const blush = (s: number) => [0, 1, 2].map((i) => decal(`blush-${s > 0 ? 'l' : 'r'}${i}`, 'head', [[s * (4.2 + i * 0.75), -5.4], [s * (4.7 + i * 0.75), -6.3]], { pen: 'soft', weight: 0.7 }, { smooth: false }));
  return group('face-extras',
    decal('nose', 'head', [[0.35, -5.2], [0.05, -6.0], [-0.3, -6.1]], { pen: 'fine', weight: 0.7 }),
    atDetail(0.5, group('blush', ...blush(1), ...blush(-1))),
  );
}

/**
 * What a close-up adds to the whole face, not just the eyes: lashes, the lower lashes, the nose,
 * the lips, the chin, glass thickness and glare, and strands in the hair. All of it is gated on
 * detail 2+, so it appears exactly when her head is large on the page.
 */
function faceDetail(): Node {
  const d = (name: string, pts: P2[], pen: 'fine' | 'soft' | 'heavy' | 'hair' | 'inner', weight: number) => decal(name, 'head', pts, { pen, weight });
  const both = (f: (s: number, n: string) => Node[]) => [...f(1, 'l'), ...f(-1, 'r')];
  const m = (s: number, pts: P2[]): P2[] => pts.map(([x, y]) => [x * s, y]);
  const lashes = both((s, n) => [
    [[3.2, 0.5], [3.35, 1.3]], [[4.2, 0.55], [4.5, 1.35]], [[5.0, 0.35], [5.6, 1.05]], [[5.8, -0.1], [6.6, 0.45]], [[6.3, -0.6], [7.1, -0.35]],
  ].map((pts, i) => d(`lash-${n}${i}`, m(s, pts as P2[]), 'heavy', 0.55)));
  const lower = both((s, n) => [[[3.0, -4.45], [2.9, -4.95]], [[4.0, -4.55], [4.0, -5.05]], [[4.8, -4.35], [5.0, -4.85]]].map((pts, i) => d(`lower-lash-${n}${i}`, m(s, pts as P2[]), 'fine', 0.5)));
  const under = both((s, n) => [d(`under-eye-${n}`, m(s, [[2.7, -5.3], [3.8, -5.55], [4.8, -5.3]]), 'soft', 0.55)]);
  const rimIn = (s: number): V3[] => Array.from({ length: 28 }, (_, k) => { const a = (k / 28) * Math.PI * 2; return [s * 3.75 + Math.cos(a) * 2.68, -2.0 + Math.sin(a) * 2.53, 10.95 - (s * Math.cos(a)) * 0.33] as V3; });
  const glare = (s: number, n: string) => [
    curve(`glare-${n}0`, [[s * 3.75 - 1.9, -0.9, 11.1], [s * 3.75 - 1.0, 0.0, 11.1]], { pen: 'fine', weight: 0.5 }, { smooth: false }),
    curve(`glare-${n}1`, [[s * 3.75 - 1.85, -1.8, 11.1], [s * 3.75 - 0.45, -0.4, 11.1]], { pen: 'fine', weight: 0.45 }, { smooth: false }),
  ];
  const strands: Node[] = [];
  [[-7.8, 1.0], [-4.6, 3.2], [-1.4, 2.2], [1.9, 3.6], [5.0, 2.0], [7.9, 2.8]].forEach(([x, y], i) => {
    strands.push(decal(`fringe-strand-${i}`, 'bangs', [[x * 0.55 + 0.5, 9.4], [x * 0.9 + 0.3, 6.2], [x + 0.35, y + 1.3]], { pen: 'hair', weight: 0.45 }));
  });
  for (const s of [1, -1]) for (const [k, x] of [10.4, 11.5, 12.6].entries())
    strands.push(decal(`lock-strand-${s > 0 ? 'l' : 'r'}${k}`, 'hair-mass', [[s * (x - 0.4), 1 - k * 2], [s * x, -10 - k], [s * (x + 0.8), -22 - k * 2]], { pen: 'hair', weight: 0.45 }));
  return atDetail(2, group('face-detail',
    ...lashes, ...lower,
    atDetail(2.3, group('under-eyes', ...under)),
    d('nose-bridge', [[0.95, -2.6], [0.85, -3.8], [0.75, -4.8]], 'soft', 0.5),
    d('nostril', [[0.55, -6.05], [0.9, -5.95]], 'fine', 0.6),
    d('nose-tip', [[-0.45, -6.2], [0.1, -6.38]], 'fine', 0.55),
    d('upper-lip', [[-1.95, -7.05], [-0.7, -6.85], [0, -7.0], [0.7, -6.85], [1.95, -7.05]], 'soft', 0.55),
    d('lower-lip', [[-0.95, -9.55], [0, -9.72], [0.95, -9.55]], 'soft', 0.6),
    atDetail(2.2, d('chin', [[-0.9, -10.55], [0, -10.75], [0.9, -10.55]], 'soft', 0.5)),
    curve('rim-in-l', rimIn(1), { pen: 'fine', weight: 0.55 }, { closed: true }),
    curve('rim-in-r', rimIn(-1), { pen: 'fine', weight: 0.55 }, { closed: true }),
    ...glare(1, 'l'), ...glare(-1, 'r'),
    group('hair-strands', ...strands),
  ));
}

function glasses(): Node {
  const ring = (s: number): V3[] => Array.from({ length: 28 }, (_, k) => { const a = (k / 28) * Math.PI * 2; return [s * 3.75 + Math.cos(a) * 2.95, -2.0 + Math.sin(a) * 2.8, 10.9 - (s * Math.cos(a)) * 0.35] as V3; });
  return group('glasses',
    curve('rim-l', ring(1), { pen: 'inner', weight: 0.85 }, { closed: true }),
    curve('rim-r', ring(-1), { pen: 'inner', weight: 0.85 }, { closed: true }),
    curve('bridge', [[-0.6, -0.6, 11.4], [0, -0.3, 11.6], [0.6, -0.6, 11.4]], { pen: 'inner', weight: 0.8 }),
    curve('temple-l', [[6.7, -1.5, 10.2], [8.8, -1.2, 6], [9.4, -1.2, 0]], { pen: 'fine' }),
    curve('temple-r', [[-6.7, -1.5, 10.2], [-8.8, -1.2, 6], [-9.4, -1.2, 0]], { pen: 'fine' }),
  );
}

// ---------- hair ----------

function hair(): Node {
  // One blended mass: cap, the long back sheet, and side curtains, ending in points. Clump lines
  // are drawn on it as curves; only its outline and the fringe's edge come from the geometry.
  const tip = (a: V3, b: V3, r: number) => cone(a, b, r, 0.06);
  const backTips = [-12, -8, -4, 0, 4, 8, 12].map((x, i) => tip([x * 0.9, -34, -7.6], [x * 1.12 + (i % 2 ? 1.0 : -1.0), -47 - (i % 3) * 3.5, -7.2], 3.1));
  const sideTips = [1, -1].flatMap((s) => [tip([s * 10.6, -19, 1.6], [s * 12.6, -33, 3.6], 2.7), tip([s * 9.7, -16, 3.4], [s * 9.9, -27.5, 6.2], 2.2)]);
  const mass = carve(
    blend(2.6,
      at([0, 2.3, -1.1], ellipsoid(10.8, 12.3, 11.3)),
      at([0, -18, -7.6], ellipsoid(13.4, 21, 4.8)),
      at([-10.2, -7.5, 1.0], ellipsoid(3.0, 13.5, 5.0)),
      at([10.2, -7.5, 1.0], ellipsoid(3.0, 13.5, 5.0)),
      blend(1.0, ...backTips, ...sideTips),
      // Messy flicks at the sides: the outline should not read as a helmet.
      blend(0.8, ...[1, -1].flatMap((s) => [tip([s * 9.2, 5.5, -1.5], [s * 14.2, 0.8, -0.6], 2.4), tip([s * 9.8, -2, -3.5], [s * 14.6, -9.5, -3.2], 2.3)])),
    ),
    at([0, -5.5, 9.5], box(8.9, 9.6, 6.5, 2.0)),
    1.0,
  );
  // The fringe: overlapping clumps, one smooth sheet with a pointed lower edge.
  const tips: [number, number, number][] = [[-7.8, 1.0, 8.4], [-4.6, 3.2, 10.0], [-1.4, 2.2, 10.6], [1.9, 3.6, 10.5], [5.0, 2.0, 9.8], [7.9, 2.8, 8.0]];
  const fringe = blend(0.9, ...tips.map(([x, y, z]) => tube([[x * 0.5, 10.0, 6.2], [x * 0.88, 6.6, z + 0.2], [x, y, z + 1.4]], [2.5, 2.1, 0.32], 1.2)));
  // Clump lines run from the crown down into each notch between two points of the fringe.
  const notches = tips.slice(0, -1).map(([x, y], i) => [(x + tips[i + 1][0]) / 2, Math.max(y, tips[i + 1][1]) + 1.4] as const);
  const clumpLines = atDetail(0.5, group('clump-lines', ...notches.filter((_, i) => i % 2 === 0).map(([x, y], i) => decal(`notch-${i}`, 'bangs', [[x * 0.3 - 0.8, 9.8 - i * 0.6], [x * 0.75, 7.2], [x, y + 0.3]], { pen: 'hair', weight: 0.65 }))));
  const partLines = atDetail(1.6, group('part-lines',
    curve('part-0', [[-2.5, 12.2, -2], [-6.5, 9.8, -7.0], [-9.6, 3.0, -8.6]], { pen: 'hair', weight: 0.7 }),
    curve('part-1', [[3.0, 12.1, -2], [7.0, 9.4, -7.0], [10.0, 2.0, -8.2]], { pen: 'hair', weight: 0.7 }),
    curve('curtain-l', [[9.6, 1.5, 5.6], [10.4, -8, 5.8], [11.2, -18, 5.2]], { pen: 'hair', weight: 0.65 }),
    curve('curtain-r', [[-9.6, 1.5, 5.6], [-10.4, -8, 5.8], [-11.2, -18, 5.2]], { pen: 'hair', weight: 0.65 }),
  ));
  const ahoge = atDetail(0.2, curve('ahoge', [[0.6, 12.9, 1.0], [1.6, 16.4, 2.0], [3.6, 17.6, 3.0], [4.4, 15.4, 3.2]], { pen: 'hair', weight: 1.1 }));
  const strands = atDetail(1.4, group('strands',
    curve('strand-0', [[-11.6, -10, 3.2], [-12.4, -19, 4.0], [-13.0, -27, 4.5]], { pen: 'hair', weight: 0.55 }),
    curve('strand-1', [[11.4, -12, 3.0], [12.0, -20, 3.8], [12.4, -29, 4.6]], { pen: 'hair', weight: 0.55 }),
  ));
  return group('hair',
    solid('hair-mass', mass, { set: 'hair', crease: 89 }),
    solid('bangs', fringe, { set: 'hair', crease: 89 }),
    clumpLines, partLines, ahoge, strands,
  );
}

// ---------- the whole figure ----------

export interface MagsOpts {
  /** Turn of the body (degrees about y). */
  yaw?: number;
  /** Turn and tilt of the head relative to the body. */
  headYaw?: number;
  headPitch?: number;
}

export function mags(o: MagsOpts = {}): Node {
  const skin = solid('body-skin', torsoSdf(), { set: 'skin', crease: 80 });
  const dress = solid('dress', inter(offset(0.28, torsoSdf()), dressRegion()), { set: 'dress', crease: 80 });
  const belt = atDetail(0.6, solid('belt', inter(offset(0.55, torsoSdf()), at([0, 106.7, 0], box(30, 0.95, 30))), { set: 'belt', weight: 0.9 }));
  const pointing = arm('arm-r', {
    shoulder: [-15.5, 142, -2], elbow: [-36, 134, 6], wrist: [-56.5, 141.5, 12.5],
    fwd: [-0.93, 0.3, 0.2], back: [0.05, 0.8, -0.6],
  }, hand('hand-r', POINT));
  const onHip = arm('arm-l', {
    shoulder: [15.5, 142, -2], elbow: [32, 120, -6], wrist: [19.5, 100.5, -1.0],
    fwd: [-0.35, -0.45, 0.82], back: [0.9, 0.1, 0.35],
  }, hand('hand-l', FIST, { left: true }));
  const head = place(chain(translate(HEAD_C), rotY(o.headYaw ?? 0), rotX(o.headPitch ?? 0)), group('mags-head',
    solid('head', headSdf(), { set: 'skin', crease: 80 }),
    hair(), openEyes(), brows(), grin(), faceExtras(), glasses(), faceDetail(),
    anchor('mouth', [0, -8.2, 9.0]),
  ));
  // The one patch of tone in the panel: light catching sweat at the top of her cleavage.
  const glisten = atDetail(0.2, accent('cleavage-glisten', { style: 'glisten', at: [0, 128.9, 14.0], u: [2.8, 0, 0], v: [0, 2.4, -0.7], value: 0.36, mask: 'skin', glint: [[-0.45, 0.3], [0.5, 0.15]], glintSize: 0.07 }));
  const cleavage = decal('cleavage', 'body-skin', [[0.05, 124.8], [0.15, 126.8], [0.05, 128.6]], { pen: 'inner', weight: 0.8 }, { depth: 60 });
  const body = group('mags-body', skin, dress, belt, pointing, onHip, head, glisten, cleavage, formLines(), anchor('stomach', [6, 108, 11]));
  return place(rotY(o.yaw ?? 0), group('mags', body));
}

export { sub, xf };
