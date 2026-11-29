// Effects are plain functions from scene tree to scene tree. One effect can touch several parts of
// a character at once (eyes and mouth), and can offer different art at different detail levels
// with `pick`: the detail rule then decides, per panel, which version gets drawn.
//
// Mags' eyes and mouth are geometry, so the effects swap geometry: a star-shaped iris cut from the
// eyeball, a galaxy iris, an open mouth. The lines and spot blacks follow from the shapes.
import { type Effect, type Node, accent, compose, curve, group, pick, replace, solid } from '../../src/scene/scene.ts';
import { rotZ } from '../../src/scene/math.ts';
import { at, carve, inter, plane, star, xf } from '../../src/scene/sdf.ts';
import { ballPoint, eyeC, irisC, onBall, onSkin, prismAt } from './face.ts';

/** Cartoon star eyes: a five-point star cut from each eyeball in place of the iris. */
function starEyes(): Node {
  const one = (s: number, n: string) => {
    const [x, y] = irisC(s), z = eyeC(s)[2];
    return solid(`star-${n}`, onBall(s, 0.04, at([x, y - 0.05, z], star(1.55, 6, 0.48))), { set: 'star', weight: 0.6, crease: 89 });
  };
  return group('star-eyes', one(1, 'l'), one(-1, 'r'));
}

/**
 * Close up, the stars become a galaxy: the iris worked dark, and a spiral of stars lifted out of it
 * with the eraser (the milky way, glistening).
 */
function galaxyEyes(): Node {
  const one = (s: number, n: string) => {
    const [x, y] = irisC(s), z = eyeC(s)[2];
    const spiral: [number, number][] = [];
    for (let k = 0; k < 26; k++) {
      const arm = k % 2, t = Math.floor(k / 2) / 13, a = t * Math.PI * 2.4 + arm * Math.PI;
      spiral.push([Math.cos(a) * (0.12 + t * 0.8) * s, Math.sin(a) * (0.12 + t * 0.8)]);
    }
    return group(`galaxy-eye-${n}`,
      solid(`galaxy-${n}`, onBall(s, 0.03, prismAt(x, y, 1.28, 1.58)), { set: 'galaxy', fill: 0.7, weight: 0.5, crease: 89 }),
      solid(`galaxy-core-${n}`, onBall(s, 0.06, at(ballPoint(s, x, y, 0.06), xf(rotZ(s * 30), star(0.42, 0.2, 0.4)))), { set: 'galaxy-core', weight: 0.35, crease: 89 }),
      accent(`galaxy-${n}`, { style: 'smudge', at: ballPoint(s, x, y, 0.1), u: [1.25, 0, 0], v: [0, 1.5, 0], value: 0.25, mask: 'galaxy', glint: spiral, glintSize: 0.05 }),
    );
  };
  return group('galaxy-eyes', one(1, 'l'), one(-1, 'r'));
}

/** Slack-jawed, open mouth with a drip of drool at the corner. */
function droolMouth(): Node {
  const shape = carve(prismAt(0.1, -7.25, 1.5, 1.35), prismAt(0, -4.85, 2.6, 1.9), 0.1);
  return group('drool-mouth',
    solid('d-mouth', onSkin(0.02, shape), { set: 'mouth', fill: 0.75, weight: 0.5, crease: 89 }),
    solid('d-tongue', onSkin(0.04, inter(shape, prismAt(0.3, -8.45, 0.95, 0.5))), { set: 'tongue', weight: 0.4, crease: 89 }),
    solid('d-teeth', onSkin(0.04, inter(shape, plane([0, -1, 0], 6.9))), { set: 'teeth', weight: 0.4, crease: 89 }),
    // The drool hangs free in front of the chin, so it is a 3D curve, not a decal.
    curve('drool', [[1.35, -7.7, 8.3], [1.5, -8.9, 8.5], [1.52, -10.2, 8.5]], { pen: 'fine', weight: 0.8 }),
    curve('drop', [[1.52, -10.15, 8.5], [1.85, -10.7, 8.5], [1.52, -11.15, 8.5], [1.2, -10.7, 8.5]], { pen: 'fine', weight: 0.8 }, { closed: true }),
  );
}

/** Starstruck: stars (or, close up, galaxies) in her eyes, and drool. */
export const starstruck: Effect = compose(
  replace('eyes', pick('eyes', [-Infinity, starEyes()], [2.4, galaxyEyes()])),
  replace('mouth', droolMouth()),
);

export const EFFECTS: Record<string, Effect> = { starstruck };
