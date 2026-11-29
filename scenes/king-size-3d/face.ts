// Mags' head and face, modelled rather than drawn on. The style is a stylized anime head: a shield
// shaped face with flat planes running down to a small pointed chin, large eyes set into the face
// under heavy lids that end in dark lash wings, thin high brows, a nose that is hardly there and a
// small mouth. Every feature is a solid, so its lines come out of the G-buffer like any contour,
// and the dark shapes (lids, pupils, the upper iris, brows, the mouth) are spot blacks (`fill`).
//
// Head local space: origin at the head centre, y up, the face looking down +z.
// The face has named slots that effects replace: 'eyes' (irises), 'mouth'.
import { type V3, chain, rotZ, translate } from '../../src/scene/math.ts';
import { type Sdf, at, blend, carve, cone, ellipsoid, evalSdf, inter, offset, plane, sphere, tube, union, xf } from '../../src/scene/sdf.ts';
import { type Node, accent, anchor, atDetail, curve, decal, group, solid } from '../../src/scene/scene.ts';

// ---------- the head form ----------

/** The face surface before the eyes are set in: cranium, a flat-planed jaw to a pointed chin. */
function faceForm(): Sdf {
  const cranium = at([0, 1.6, -0.8], ellipsoid(8.9, 10.2, 9.6));
  // Two jaw planes meet at the chin: straight sides from the cheekbones, the shield shape.
  const nR: V3 = [0.725, -0.688, 0], nL: V3 = [-0.725, -0.688, 0];
  const jaw = inter(
    at([0, -3.4, 2.2], ellipsoid(7.7, 7.8, 7.0)),
    plane(nR, 7.4), plane(nL, 7.4),
  );
  const softJaw: Sdf = { ...jaw, k: 1.3 } as Sdf;
  const nose = cone([0, -3.7, 8.35], [0, -5.0, 9.0], 0.32, 0.16);
  const lowerLip = at([0, -8.0, 7.0], ellipsoid(1.1, 0.42, 0.9));
  const front = blend(3.0, cranium, softJaw);
  // The front of the face is flattened a little: anime faces read as planes, not a ball.
  const flat: Sdf = { op: 'inter', k: 2.4, of: [front, plane([0, 0, 1], 8.75)] };
  return blend(0.5, blend(0.9, flat, lowerLip), nose);
}

const FACE = faceForm();

/** Where the face surface is in front of (x, y): a one-off query, used to seat features on it. */
export function surfZ(x: number, y: number): number {
  let z = 20;
  for (let i = 0; i < 80; i++) {
    const d = evalSdf(FACE, x, y, z);
    if (Math.abs(d) < 1e-4) break;
    z -= d * 0.8;
  }
  return z;
}

// ---------- eyes ----------

/** Eye layout, per side `s` (+1 her left, the viewer's right). */
export const EYE = { x: 3.7, y: -2.2, rx: 1.95, ry: 1.62, tilt: 7, ball: 2.4 };
export const eyeC = (s: number): V3 => [s * EYE.x, EYE.y, surfZ(s * EYE.x, EYE.y)];
/** Eye local (outward u, up v) to head space, on the face surface. */
function onFace(s: number, u: number, v: number, lift = 0): V3 {
  const a = (s * EYE.tilt * Math.PI) / 180, x0 = s * u;
  const x = s * EYE.x + x0 * Math.cos(a) - v * Math.sin(a), y = EYE.y + x0 * Math.sin(a) + v * Math.cos(a);
  return [x, y, surfZ(x, y) + lift];
}
/** The opening of the eye: a tilted ellipsoid pressed into the face. */
function opening(s: number): Sdf {
  const c = eyeC(s);
  return xf(chain(translate(c), rotZ(s * EYE.tilt)), ellipsoid(EYE.rx, EYE.ry, 0.95));
}
/** The eyeball behind the opening; irises and pupils are shells of it. */
export function eyeball(s: number): Sdf {
  const c = eyeC(s);
  return at([c[0], c[1], c[2] - 0.32 - EYE.ball], sphere(EYE.ball));
}
/** A shell of the eyeball, cut to a shape seen straight on (a prism along z through the eye). */
export function onBall(s: number, lift: number, shape: Sdf): Sdf {
  return inter(offset(lift, eyeball(s)), shape);
}
/** Head-space point on the eyeball surface in front of (x, y). */
export function ballPoint(s: number, x: number, y: number, lift = 0): V3 {
  const c = eyeC(s), cz = c[2] - 0.32 - EYE.ball, r = EYE.ball + lift;
  return [x, y, cz + Math.sqrt(Math.max(0, r * r - (x - c[0]) ** 2 - (y - c[1]) ** 2))];
}

/** The head with the eyes set into it. */
export function headSdf(): Sdf {
  return carve(FACE, union(opening(-1), opening(1)), 0.22);
}

/** Lids: the heavy upper lid that ends in a lash wing, a thin lower lid, the lid crease. */
function lids(s: number, n: string): Node {
  const upper: V3[] = [], radii: number[] = [];
  for (let k = 0; k <= 8; k++) {
    const th = Math.PI * (1 - k / 8); // inner corner -> outer corner over the top
    const u = Math.cos(th) * EYE.rx * 1.02, v = Math.sin(th) * EYE.ry * 0.9 - 0.28;
    upper.push(onFace(s, u, v, -0.05));
    radii.push(0.06 + 0.24 * Math.sin((k / 8) * Math.PI * 0.85) ** 1.2);
  }
  // The wing: on past the outer corner, flicking out and up to a point.
  upper.push(onFace(s, EYE.rx + 0.55, 0.42, 0.05), onFace(s, EYE.rx + 1.05, 0.38, 0.05));
  radii.push(0.2, 0.03);
  const lower: V3[] = [];
  for (let k = 0; k <= 5; k++) {
    const th = -Math.PI * (0.1 + 0.55 * (k / 5)); // outer corner round under the eye
    lower.push(onFace(s, Math.cos(th) * EYE.rx * 1.0, Math.sin(th) * EYE.ry * 0.96, -0.02));
  }
  const crease: V3[] = [];
  for (let k = 0; k <= 5; k++) {
    const th = Math.PI * (0.82 - 0.62 * (k / 5));
    crease.push(onFace(s, Math.cos(th) * EYE.rx * 1.02, Math.sin(th) * EYE.ry + 0.62, -0.02));
  }
  return group(`lids-${n}`,
    solid(`lid-${n}`, tube(upper, radii, 0.15), { set: 'lash', fill: 0.92, lines: false }),
    solid(`lower-lid-${n}`, tube(lower, [0.06, 0.08, 0.08, 0.07, 0.05, 0.03], 0.05), { set: 'lash', fill: 0.75, lines: false }),
    atDetail(1.6, solid(`lid-crease-${n}`, tube(crease, [0.02, 0.05, 0.06, 0.06, 0.05, 0.02], 0.05), { set: 'lid', fill: 0.45, lines: false })),
    // Close up, the wing splits into a few swept lashes at the outer end, rooted in the lid.
    atDetail(2, group(`lashes-${n}`, ...[0.68, 0.82, 0.94].map((f, i) => {
      const th = Math.PI * (1 - f), u = Math.cos(th) * EYE.rx, v = Math.sin(th) * EYE.ry * 0.9 - 0.28;
      const root = onFace(s, u, v + 0.1, 0.05);
      const mid = onFace(s, u * 1.08 + 0.2, v + 0.42 - i * 0.05, 0.25);
      const tip = onFace(s, u * 1.14 + 0.55 + i * 0.12, v + 0.62 - i * 0.12, 0.4);
      return solid(`lash-${n}${i}`, tube([root, mid, tip], [0.1, 0.06, 0.01], 0.05), { set: 'lash', fill: 0.9, lines: false });
    }))),
  );
}

/** Where the iris sits (head x, y). */
export const irisC = (s: number): [number, number] => [eyeC(s)[0] - s * 0.05, EYE.y + 0.02];

/** One iris looking out: the iris, its dark upper band, the pupil, two catchlights. */
function iris(s: number, n: string): Node {
  const c = eyeC(s);
  const [ix, iy] = irisC(s);
  const prism = (rx: number, ry: number, dx = 0, dy = 0) => at([ix + dx, iy + dy, c[2]], ellipsoid(rx, ry, 6));
  const catchAt = (dx: number, dy: number, r: number) => at(ballPoint(s, ix + dx, iy + dy, 0.12), sphere(r));
  return group(`iris-${n}`,
    solid(`iris-${n}`, onBall(s, 0.03, prism(1.28, 1.58)), { set: 'iris', weight: 0.45, crease: 89 }),
    solid(`iris-top-${n}`, onBall(s, 0.05, inter(prism(1.28, 1.58), plane([0, -1, 0], -(iy + 0.55)))), { set: 'iris-top', fill: 0.8, lines: false }),
    solid(`pupil-${n}`, onBall(s, 0.07, prism(0.48, 0.78, 0, -0.05)), { set: 'pupil', fill: 0.95, lines: false }),
    solid(`catch-${n}`, catchAt(-0.5 * s, 0.5, 0.3), { set: 'catch', weight: 0.3, crease: 89 }),
    atDetail(0.6, solid(`catch2-${n}`, catchAt(0.55 * s, -0.75, 0.14), { set: 'catch', weight: 0.25, crease: 89 })),
  );
}

export const openEyes = (): Node => group('eyes', iris(1, 'l'), iris(-1, 'r'));

function brows(): Node {
  const one = (s: number, n: string) => {
    // Many short pieces, each seated on the face: a long straight tube would sink into the curve.
    const ctl: [number, number][] = [[1.6, 1.35], [3.2, 1.95], [4.9, 2.1], [6.2, 1.7]];
    const pts: V3[] = [], radii: number[] = [];
    for (let k = 0; k <= 12; k++) {
      const t = (k / 12) * 3, i = Math.min(2, Math.floor(t)), f = t - i;
      const x = ctl[i][0] + (ctl[i + 1][0] - ctl[i][0]) * f, y = ctl[i][1] + (ctl[i + 1][1] - ctl[i][1]) * f;
      pts.push([s * x, y, surfZ(s * x, y) + 0.02]);
      radii.push(0.05 + 0.08 * Math.sin(Math.min(1, (k / 12) * 1.5) * Math.PI * 0.5) * (1 - (k / 12) ** 3));
    }
    return solid(`brow-${n}`, tube(pts, radii, 0.05), { set: 'brow', fill: 0.75, lines: false });
  };
  return group('brows', one(1, 'l'), one(-1, 'r'));
}

/** A shape seen straight on, laid on the face as a thin shell (mouths: flush with the skin). */
export const onSkin = (lift: number, shape: Sdf) => inter(offset(lift, FACE), shape);
export const prismAt = (x: number, y: number, rx: number, ry: number) => at([x, y, 6], ellipsoid(rx, ry, 8));

/** Wide open, proud grin: "...AND THAT, TEAM!" A smile shape: an oval cut by the arc above it. */
export function grin(): Node {
  const shape = carve(prismAt(0, -7.0, 1.45, 1.0), prismAt(0, -5.1, 2.5, 1.72), 0.1);
  return group('mouth',
    solid('mouth-inside', onSkin(0.02, shape), { set: 'mouth', fill: 0.75, weight: 0.5, crease: 89 }),
    atDetail(1.5, solid('teeth', onSkin(0.04, inter(shape, plane([0, -1, 0], 7.1))), { set: 'teeth', weight: 0.4, crease: 89 })),
    atDetail(1.5, solid('tongue', onSkin(0.04, inter(shape, prismAt(0.25, -8.0, 0.85, 0.42))), { set: 'tongue', weight: 0.4, crease: 89 })),
  );
}

function faceExtras(): Node {
  const blush = (s: number) => [0, 1, 2].map((i) => decal(`blush-${s > 0 ? 'l' : 'r'}${i}`, 'head', [[s * (4.3 + i * 0.75), -5.0], [s * (4.8 + i * 0.75), -5.9]], { pen: 'soft', weight: 0.7 }, { smooth: false }));
  return group('face-extras', atDetail(0.5, group('blush', ...blush(1), ...blush(-1))));
}

function glasses(): Node {
  const ring = (s: number): V3[] => Array.from({ length: 28 }, (_, k) => { const a = (k / 28) * Math.PI * 2; return [s * 3.75 + Math.cos(a) * 2.95, -2.0 + Math.sin(a) * 2.75, 10.2 - (s * Math.cos(a)) * 0.45] as V3; });
  return group('glasses',
    curve('rim-l', ring(1), { pen: 'inner', weight: 0.8 }, { closed: true }),
    curve('rim-r', ring(-1), { pen: 'inner', weight: 0.8 }, { closed: true }),
    curve('bridge', [[-0.85, -0.7, 10.5], [0, -0.35, 10.75], [0.85, -0.7, 10.5]], { pen: 'inner', weight: 0.75 }),
    curve('temple-l', [[6.7, -1.5, 9.6], [8.8, -1.2, 6], [9.4, -1.2, 0]], { pen: 'fine' }),
    curve('temple-r', [[-6.7, -1.5, 9.6], [-8.8, -1.2, 6], [-9.4, -1.2, 0]], { pen: 'fine' }),
    atDetail(2, group('glass-detail',
      ...[1, -1].flatMap((s) => {
        const n = s > 0 ? 'l' : 'r';
        const inner: V3[] = Array.from({ length: 28 }, (_, k) => { const a = (k / 28) * Math.PI * 2; return [s * 3.75 + Math.cos(a) * 2.68, -2.0 + Math.sin(a) * 2.48, 10.25 - (s * Math.cos(a)) * 0.42] as V3; });
        return [
          curve(`rim-in-${n}`, inner, { pen: 'fine', weight: 0.5 }, { closed: true }),
          curve(`glare-${n}0`, [[s * 3.75 - 1.9, -0.9, 10.4], [s * 3.75 - 1.0, 0.0, 10.4]], { pen: 'fine', weight: 0.45 }, { smooth: false }),
          curve(`glare-${n}1`, [[s * 3.75 - 1.85, -1.8, 10.4], [s * 3.75 - 0.45, -0.4, 10.4]], { pen: 'fine', weight: 0.4 }, { smooth: false }),
        ];
      }),
    )),
  );
}

/** The face: everything here is small on the page, so it asks for a finer G-buffer (`resolveTo`). */
export function face(): Node {
  return group('face',
    solid('head', headSdf(), { set: 'skin:face', crease: 80 }),
    solid('eyeball-l', eyeball(1), { set: 'eye', weight: 0.5, crease: 89 }),
    solid('eyeball-r', eyeball(-1), { set: 'eye', weight: 0.5, crease: 89 }),
    lids(1, 'l'), lids(-1, 'r'),
    openEyes(), brows(), grin(), faceExtras(),
    anchor('speech', [0, -7.2, surfZ(0, -7.2)]),
  );
}

export { glasses };
