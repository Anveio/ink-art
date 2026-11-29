// Effects are plain functions from scene tree to scene tree. One effect can touch several parts of
// a character at once (eyes and mouth), and can offer different art at different detail levels
// with `pick`: the detail rule then decides, per panel, which version gets drawn.
import { type Effect, type Node, accent, compose, curve, decal, group, pick, replace } from '../../src/scene/scene.ts';

type P2 = [number, number];
const mirror = (pts: P2[]): P2[] => pts.map(([x, y]) => [-x, y]);

function star(c: P2, r: number, rot = -Math.PI / 2): P2[] {
  return Array.from({ length: 10 }, (_, k) => { const a = rot + (k / 10) * Math.PI * 2, rr = k % 2 ? r * 0.45 : r; return [c[0] + Math.cos(a) * rr, c[1] + Math.sin(a) * rr] as P2; });
}

/** Cartoon star eyes: a big star in each eye, a sparkle beside it, the lash line kept. */
function starEyes(): Node {
  const one = (s: number) => {
    const m = (pts: P2[]) => (s > 0 ? pts : mirror(pts));
    const n = s > 0 ? 'l' : 'r';
    return group(`star-eye-${n}`,
      decal(`star-lash-${n}`, 'head', m([[1.3, -0.9], [2.4, 0.1], [3.9, 0.55], [5.4, 0.15], [6.3, -0.7]]), { pen: 'heavy', weight: 1.0 }),
      decal(`star-${n}`, 'head', m(star([3.75, -2.2], 2.3)), { pen: 'inner', weight: 1.0 }, { closed: true, smooth: false }),
      decal(`star-core-${n}`, 'head', m(star([3.75, -2.2], 0.8)), { pen: 'inner', fill: true, weight: 0.7 }, { closed: true, smooth: false }),
      decal(`sparkle-${n}`, 'head', m([[6.4, 1.8], [6.4, 3.4]]), { pen: 'fine', weight: 0.7 }),
      decal(`sparkle2-${n}`, 'head', m([[5.6, 2.6], [7.2, 2.6]]), { pen: 'fine', weight: 0.7 }),
    );
  };
  return group('star-eyes', one(1), one(-1));
}

/**
 * Close up, the stars become a galaxy: the iris worked dark with the side of the lead, and a
 * spiral of stars lifted out of it with the eraser (the milky way, glistening).
 */
function galaxyEyes(): Node {
  const one = (s: number) => {
    const m = (pts: P2[]) => (s > 0 ? pts : mirror(pts));
    const n = s > 0 ? 'l' : 'r';
    const spiral: [number, number][] = [];
    for (let k = 0; k < 26; k++) {
      const arm = k % 2, t = Math.floor(k / 2) / 13, a = t * Math.PI * 2.4 + arm * Math.PI;
      spiral.push([Math.cos(a) * (0.12 + t * 0.85) * s, Math.sin(a) * (0.12 + t * 0.85)]);
    }
    return group(`galaxy-eye-${n}`,
      decal(`g-lash-${n}`, 'head', m([[1.3, -0.9], [2.4, 0.1], [3.9, 0.55], [5.4, 0.15], [6.3, -0.7]]), { pen: 'heavy', weight: 1.1 }),
      decal(`g-iris-${n}`, 'head', m(Array.from({ length: 22 }, (_, k) => [3.75 + Math.cos(k / 22 * Math.PI * 2) * 1.6, -2.15 + Math.sin(k / 22 * Math.PI * 2) * 2.1] as P2)), { pen: 'inner', weight: 0.9 }, { closed: true }),
      decal(`g-lower-${n}`, 'head', m([[2.7, -4.35], [3.8, -4.55], [5.1, -4.2]]), { pen: 'fine', weight: 0.8 }),
      accent(`galaxy-${n}`, { style: 'smudge', at: [s * 3.75, -2.15, 9.7], u: [1.5, 0, 0], v: [0, 2.0, 0], value: 0.75, mask: 'skin', glint: spiral, glintSize: 0.05 }),
    );
  };
  return group('galaxy-eyes', one(1), one(-1));
}

/** Slack-jawed grin with a drip of drool at the corner. */
function droolMouth(): Node {
  return group('drool-mouth',
    decal('d-mouth', 'head', [[-2.6, -8.4], [0, -8.7], [2.4, -8.6], [1.6, -10.6], [0, -11.4], [-1.8, -10.4]], { pen: 'inner', weight: 0.95 }, { closed: true }),
    decal('d-dark', 'head', [[-2.0, -8.9], [0, -9.1], [1.9, -9.0], [1.0, -10.0], [-1.1, -9.9]], { pen: 'inner', fill: true, weight: 0.6 }, { closed: true }),
    // The drool hangs free in front of the chin, so it is a 3D curve, not a decal.
    curve('drool', [[1.85, -9.7, 8.7], [2.05, -11.2, 8.9], [2.1, -12.9, 8.9]], { pen: 'fine', weight: 0.85 }),
    curve('drop', [[2.1, -12.8, 8.9], [2.55, -13.6, 8.9], [2.1, -14.2, 8.9], [1.65, -13.6, 8.9]], { pen: 'fine', weight: 0.85 }, { closed: true }),
  );
}

/** Starstruck: stars (or, close up, galaxies) in her eyes, and drool. */
export const starstruck: Effect = compose(
  replace('eyes', pick('eyes', [-Infinity, starEyes()], [2.4, galaxyEyes()])),
  replace('mouth', droolMouth()),
);

export const EFFECTS: Record<string, Effect> = { starstruck };
