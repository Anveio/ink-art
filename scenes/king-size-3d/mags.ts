// Mags, as a 3D figure. Tall, broad-shouldered, voluptuous; a bodycon business dress; round
// glasses; long messy hair in pointed clumps; a stylized anime face (face.ts).
//
// Built from smooth forms so her contours come out as long clean curves: the body is one blended
// surface (no stitched-together outlines), with a natural bust (a full lower pole under a gentle
// upper slope, resting on the ribs), a narrow waist and wide hips; the dress is that surface
// offset a hair and cut at the neckline.
//
// The face has named slots ('eyes', 'mouth') that effects replace.
// Units cm, feet at y = 0, facing +z, her right hand on the -x side.
import { type V3, chain, normalize, rotX, rotY, sub, translate } from '../../src/scene/math.ts';
import { glasses } from './face.ts';
import { type Sdf, at, blend, box, carve, cone, ellipsoid, inter, offset, plane, sphere, tube, union, xf } from '../../src/scene/sdf.ts';
import { type Node, accent, anchor, atDetail, curve, decal, group, place, resolveTo, solid } from '../../src/scene/scene.ts';
import { face } from './face.ts';
export { grin, openEyes } from './face.ts';
import { FIST, POINT, frame, hand } from './hands.ts';

// ---------- body ----------

/** One breast: a full lower pole hanging from a gentle upper slope, set a little outward. */
function breast(s: number): { upper: Sdf; lower: Sdf } {
  return {
    // The upper slope runs down from the chest, so the top of the bust is a long shallow curve.
    upper: cone([s * 5.6, 135.0, 0.8], [s * 7.9, 125.6, 7.4], 4.0, 5.6),
    // The lower pole carries the weight: fuller, rounder, sitting on the front of the ribs.
    lower: at([s * 8.0, 123.6, 7.6], ellipsoid(6.6, 6.4, 6.8)),
  };
}

/** The skin surface of the torso, neck and bust as one blended form. */
export function torsoSdf(): Sdf {
  // The core is blended wide, so hips, waist and ribs read as one long S curve, not a stack.
  const core = blend(8,
    at([0, 89, -1.5], ellipsoid(18.6, 14, 12)), // hips
    at([-7.2, 87.5, -6.8], sphere(9.6)), at([7.2, 87.5, -6.8], sphere(9.6)), // seat
    at([0, 99, 2.2], ellipsoid(10.4, 8, 7.4)), // soft belly
    at([0, 107.5, -0.8], ellipsoid(10.8, 9, 7.8)), // waist
    at([0, 123, -1.6], ellipsoid(13.2, 12.6, 9.0)), // ribcage
    at([0, 136.5, -1.4], ellipsoid(12.8, 6.4, 7.4)), // upper chest
  );
  const frame = blend(3.4,
    core,
    cone([-13.5, 143, -2.2], [13.5, 143, -2.2], 4.8), // shoulder line
    at([-15.2, 141.5, -2], sphere(4.7)), at([15.2, 141.5, -2], sphere(4.7)), // deltoids
    cone([-6.5, 146.5, -3], [0, 151.5, -1.8], 2.6, 2.2), cone([6.5, 146.5, -3], [0, 151.5, -1.8], 2.6, 2.2), // trapezius
    cone([0, 141, -1.5], [0, 157, -0.6], 4.1, 3.5), // neck
    // Thighs, down behind the table.
    cone([-9.2, 86, 0], [-8.6, 50, 1], 9.0, 6.4),
    cone([9.2, 86, 0], [8.6, 50, 1], 9.0, 6.4),
  );
  const L = breast(1), R = breast(-1);
  // Upper slopes melt into the chest; the lower poles meet the ribs in a tighter fold.
  const chest = blend(5, frame, L.upper, R.upper);
  return blend(2.4, chest, blend(1.2, blend(3.6, L.upper, L.lower), blend(3.6, R.upper, R.lower)));
}

/** Where the dress covers the torso: below a V neckline at the front (or anywhere at the back), below the shoulders. */
function dressRegion(): Sdf {
  const n1 = normalize([-1.25, 1, 0.25]), n2 = normalize([1.25, 1, 0.25]);
  const belowV = union(plane(n1, n1[1] * 126.5), plane(n2, n2[1] * 126.5), plane([0, 0, 1], -3));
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
    ...both((s, n) => on('dress', `underbust-${n}`, [[s * 3.0, 118.4], [s * 6.6, 116.8], [s * 10.8, 117.2], [s * 14.4, 119.8]], 'inner', 0.85)),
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

// ---------- head ----------

const HEAD_C: V3 = [0, 166, 0];

/** Close up, strands in the hair (hair stays lines only). */
function hairDetail(): Node {
  const strands: Node[] = [];
  [[-7.8, 1.0], [-4.6, 3.2], [-1.4, 2.2], [1.9, 3.6], [5.0, 2.0], [7.9, 2.8]].forEach(([x, y], i) => {
    strands.push(decal(`fringe-strand-${i}`, 'bangs', [[x * 0.55 + 0.5, 9.4], [x * 0.9 + 0.3, 6.2], [x + 0.35, y + 1.3]], { pen: 'hair', weight: 0.45 }));
  });
  for (const s of [1, -1]) for (const [k, x] of [10.4, 11.5, 12.6].entries())
    strands.push(decal(`lock-strand-${s > 0 ? 'l' : 'r'}${k}`, 'hair-mass', [[s * (x - 0.4), 1 - k * 2], [s * x, -10 - k], [s * (x + 0.8), -22 - k * 2]], { pen: 'hair', weight: 0.45 }));
  return atDetail(2, group('hair-strands', ...strands));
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
  const tips: [number, number, number][] = [[-7.8, 1.6, 8.6], [-4.6, 3.9, 10.2], [-1.4, 3.0, 10.7], [1.9, 4.3, 10.6], [5.0, 2.8, 10.0], [7.9, 3.4, 8.2]];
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
    resolveTo(0.1, face()), hair(), hairDetail(), glasses(),
  ));
  // The one patch of tone in the panel: light catching sweat at the top of her cleavage.
  const glisten = atDetail(0.2, accent('cleavage-glisten', { style: 'glisten', at: [0, 128.4, 12.0], u: [2.8, 0, 0], v: [0, 2.4, -0.7], value: 0.36, mask: 'skin', glint: [[-0.45, 0.3], [0.5, 0.15]], glintSize: 0.07 }));
  const cleavage = decal('cleavage', 'body-skin', [[0.05, 124.8], [0.15, 126.8], [0.05, 128.6]], { pen: 'inner', weight: 0.8 }, { depth: 60 });
  const body = group('mags-body', skin, dress, belt, pointing, onHip, head, glisten, cleavage, formLines(), anchor('stomach', [6, 108, 11]));
  return place(rotY(o.yaw ?? 0), group('mags', body));
}

export { sub, xf };
