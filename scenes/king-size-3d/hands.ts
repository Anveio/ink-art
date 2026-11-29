// Hands as real anatomy: a palm and four three-jointed fingers plus a thumb, posed by joint
// angles. Lines then come from the geometry, so knuckles, finger overlaps and the curl of a
// fist land where they would on a real hand instead of where a guess put them.
//
// Local frame (right hand): wrist at the origin, fingers along +y, back of the hand +z, palm -z,
// thumb on the -x side. Mirror x for a left hand. Units cm.
import { type Mat, type V3, cross, normalize } from '../../src/scene/math.ts';
import { type Sdf, at, blend, box, cone, ellipsoid, tube } from '../../src/scene/sdf.ts';
import { type Node, group, solid } from '../../src/scene/scene.ts';

export interface HandPose {
  /** Flex of each joint (degrees, toward the palm) for index, middle, ring, pinky. */
  fingers: [number, number, number][];
  /** Spread of each finger sideways (degrees, + toward the pinky side). */
  spread?: number[];
  /** Thumb: base direction and flex of its two outer joints. */
  thumb: { dir: V3; flex: [number, number] };
}

export const POINT: HandPose = {
  fingers: [[4, 6, 4], [78, 92, 48], [84, 96, 50], [88, 98, 52]],
  spread: [-3, 2, 5, 9],
  thumb: { dir: [0.4, 0.6, -0.7], flex: [22, 18] },
};
export const FIST: HandPose = {
  fingers: [[82, 94, 52], [86, 96, 54], [88, 98, 56], [90, 100, 58]],
  spread: [-2, 1, 3, 6],
  thumb: { dir: [-0.35, 0.8, -0.6], flex: [30, 30] },
};

const LEN = [[3.4, 2.3, 1.9], [3.7, 2.5, 2.0], [3.5, 2.4, 1.9], [2.8, 1.9, 1.7]];
const RAD = [0.86, 0.88, 0.82, 0.72];
const BASE: V3[] = [[-2.85, 8.6, 0.1], [-0.95, 8.9, 0.15], [0.95, 8.7, 0.1], [2.75, 8.0, 0]];

function chainPts(start: V3, lens: number[], flex: number[], spread: number): V3[] {
  const pts: V3[] = [start];
  let a = 0;
  const sp = (spread * Math.PI) / 180;
  let p = start;
  for (let i = 0; i < lens.length; i++) {
    a += (flex[i] * Math.PI) / 180;
    const d: V3 = [Math.sin(sp) * Math.cos(a), Math.cos(sp) * Math.cos(a), -Math.sin(a)];
    p = [p[0] + d[0] * lens[i], p[1] + d[1] * lens[i], p[2] + d[2] * lens[i]];
    pts.push(p);
  }
  return pts;
}

/** A hand as named solids (palm, fingers, thumb), all in line set `set`. */
export function hand(name: string, pose: HandPose, o: { left?: boolean; set?: string } = {}): Node {
  const fx = o.left ? -1 : 1;
  const mir = (p: V3): V3 => [p[0] * fx, p[1], p[2]];
  const set = o.set ?? 'skin';
  const palm: Sdf = blend(1.2,
    at([0, 4.6, 0], box(3.7, 4.3, 1.05, 0.95)),
    at(mir([-0.4, 1.2, -0.2]), ellipsoid(3.1, 2.4, 1.4)),
    // The heel of the thumb.
    at(mir([-2.6, 3.0, -0.8]), ellipsoid(1.7, 2.4, 1.3)),
  );
  const wrist = cone([0, -2.5, 0], [0, 1.2, 0], 2.15, 2.4);
  const kids: Node[] = [solid(`${name}-palm`, blend(1.0, palm, wrist), { set, crease: 60 })];
  pose.fingers.forEach((flex, i) => {
    const pts = chainPts(mir(BASE[i]), LEN[i], flex, (pose.spread?.[i] ?? 0) * fx);
    const r = RAD[i];
    kids.push(solid(`${name}-f${i}`, tube(pts, [r * 1.05, r * 0.95, r * 0.86, r * 0.8], 0.25), { set: `${set}:f${i}`, crease: 40 }));
  });
  // Thumb: from the heel of the palm, two flexing joints.
  const tb = mir([-3.1, 2.4, -0.7]);
  const d0 = normalize(mir(pose.thumb.dir));
  const side = normalize(cross(d0, [0, 0, 1]));
  const pts: V3[] = [tb];
  let p = tb, d = d0;
  const lens = [3.6, 2.9, 2.3];
  for (let i = 0; i < 3; i++) {
    if (i > 0) {
      const a = (pose.thumb.flex[i - 1] * Math.PI) / 180;
      d = normalize(rotate(d, side, a * fx));
    }
    p = [p[0] + d[0] * lens[i], p[1] + d[1] * lens[i], p[2] + d[2] * lens[i]];
    pts.push(p);
  }
  kids.push(solid(`${name}-thumb`, tube(pts, [1.25, 1.08, 0.92, 0.84], 0.4), { set: `${set}:thumb`, crease: 40 }));
  return group(name, ...kids);
}

/** Rotation whose +y is `fwd` and +z is as close to `back` as possible. */
export function frame(fwd: V3, back: V3, origin: V3): Mat {
  const Y = normalize(fwd);
  const X = normalize(cross(Y, back));
  const Z = cross(X, Y);
  return [X[0], Y[0], Z[0], origin[0], X[1], Y[1], Z[1], origin[1], X[2], Y[2], Z[2], origin[2]];
}

/** Rodrigues rotation of v about unit axis k by angle a (radians). */
function rotate(v: V3, k: V3, a: number): V3 {
  const c = Math.cos(a), s = Math.sin(a), kv = cross(k, v), kd = k[0] * v[0] + k[1] * v[1] + k[2] * v[2];
  return [v[0] * c + kv[0] * s + k[0] * kd * (1 - c), v[1] * c + kv[1] * s + k[1] * kd * (1 - c), v[2] * c + kv[2] * s + k[2] * kd * (1 - c)];
}

export { cone };
