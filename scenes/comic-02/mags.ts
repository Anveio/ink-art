// Mags, redesigned for comic 02: mostly anime pencil (big glossy eyes, tapered line weight, hair
// in pointed clumps) on somewhat western bones (longer nose bridge, defined jaw, fuller lips).
// Tall, broad-shouldered and curvy; derpy but lovable; always in a bodycon business outfit.
//
// Local units: about 1 unit = 1 mm at scale 1. Origin at the centre of the eye line, y down.
// Chin at y ~ 15, crown at y ~ -19, shoulders at y ~ 25, bust ~ 46, waist ~ 70, hips ~ 92.
import { Page, Pen, type Pt, Rig, type StrokeOpts, catmullRom, quad } from '../../src/index.ts';

export interface Pens { page: Page; ink: Pen; line: Pen; fine: Pen; hair: Pen; soft: Pen; heavy: Pen; fill: Pen; shade: Pen }

/** Anime line pens: a strong tapered contour, a fine interior line, soft 4B accents. */
export function animePens(p: Page): Pens {
  const base: StrokeOpts = { wobble: 0.04, tremor: 0.005, flutter: 0.08, passes: 1 };
  return {
    page: p,
    ink: p.pen({ ...base, pencil: '4B', pressure: 0.88, width: 1.05, taper: [1.6, 2.4], overshoot: 0.3 }),
    line: p.pen({ ...base, pencil: '2B', pressure: 0.8, width: 0.95, taper: [1.0, 1.8], overshoot: 0.2 }),
    fine: p.pen({ ...base, pencil: 'HB', pressure: 0.7, width: 0.75, taper: [0.7, 1.2], overshoot: 0.1 }),
    hair: p.pen({ ...base, pencil: '2B', pressure: 0.82, width: 0.8, taper: [0.5, 3.4], overshoot: 0.2, flutter: 0.12 }),
    soft: p.pen({ ...base, pencil: 'HB', pressure: 0.45, width: 0.7, taper: [1, 1.5] }),
    heavy: p.pen({ ...base, pencil: '6B', pressure: 0.95, width: 1.1, taper: [0.5, 1.0], wobble: 0.02 }),
    fill: p.pen({ pencil: '6B', pressure: 0.9 }),
    shade: p.pen({ pencil: '2B', pressure: 0.5, wobble: 0.02, tremor: 0.004 }),
  };
}

/**
 * Draw like a pencil artist: all the smudged tone first (side of the lead, stump), then the
 * linework on top, so blending never smears the lines. `fn` runs twice; in the tone pass only
 * the `shade` pen draws, in the line pass everything but `shade` draws.
 */
export function tonedThenLined<T>(P: Pens, fn: (P: Pens) => T): T {
  const scratch = new Page({ width: 1, height: 1 });
  const mute = (pen: Pen) => new Pen(scratch, pen.defaults);
  const tone: Pens = { page: P.page, ink: mute(P.ink), line: mute(P.line), fine: mute(P.fine), hair: mute(P.hair), soft: mute(P.soft), heavy: mute(P.heavy), fill: mute(P.fill), shade: P.shade };
  P.page.group('tone', () => fn(tone));
  return P.page.group('line', () => fn({ ...P, shade: mute(P.shade) }));
}

// ---------- helpers ----------

const lerp = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** Solid dark fill: soft lead worked round and round so the edge stays crisp. */
export function fillShape(r: Rig, P: Pens, poly: Pt[], o: { pencil?: '6B' | '4B' | '2B'; pressure?: number } = {}) {
  let cx = 0, cy = 0;
  for (const [x, y] of poly) { cx += x; cy += y; }
  cx /= poly.length; cy /= poly.length;
  let size = 0;
  for (const [x, y] of poly) size = Math.max(size, Math.hypot(x - cx, y - cy));
  const step = 0.12 / (size * r.scale);
  for (let k = 0; k < 1; k += step) {
    const ring = poly.map(([x, y]): Pt => [cx + (x - cx) * (1 - k), cy + (y - cy) * (1 - k)]);
    r.stroke(P.fill, [...ring, ring[0], ring[1]], { pencil: o.pencil ?? '6B', pressure: o.pressure ?? 0.95, width: 0.7, taper: [0.1, 0.1], wobble: 0.01, tremor: 0.003, flutter: 0.02, passes: 1, smooth: true });
  }
}

/** Leaf-shaped polygon between two roots and a tip, both edges bowing by `bend`. */
function leaf(a: Pt, b: Pt, tip: Pt, bend: number): [Pt[], Pt[]] {
  const edge = (root: Pt) => {
    const mx = (root[0] + tip[0]) / 2, my = (root[1] + tip[1]) / 2;
    const dx = tip[0] - root[0], dy = tip[1] - root[1], l = Math.hypot(dx, dy) || 1;
    return quad(root, [mx - (dy / l) * bend, my + (dx / l) * bend], tip, 14);
  };
  return [edge(a), edge(b)];
}

/** A hair clump: draws both edges (or one) and returns its outline (local units) for occlusion. */
export function clump(r: Rig, pen: Pen, a: Pt, b: Pt, tip: Pt, bend = 0, o: StrokeOpts & { only?: 'a' | 'b' } = {}): Pt[] {
  const [ea, eb] = leaf(a, b, tip, bend);
  if (o.only !== 'b') r.stroke(pen, ea, { smooth: false, ...o });
  if (o.only !== 'a') r.stroke(pen, eb, { smooth: false, ...o });
  return [...ea, ...eb.slice().reverse()];
}

// ---------- the face ----------

export type Expr = 'derp' | 'oops' | 'sparkle' | 'smug' | 'proud';

interface EyeOpts { side: number; open?: number; look?: Pt; size?: number; sparkle?: boolean; lid?: number }

/**
 * An anime eye. A heavy filled lash band along the upper lid with a flick at the outer corner,
 * a tall iris (dark top, lighter hatched lower half, darker pupil), two erased catch-lights,
 * a short light lower lid.
 */
export function eye(r: Rig, P: Pens, c: Pt, o: EyeOpts) {
  const s = o.side, k = o.size ?? 1, open = o.open ?? 1, look = o.look ?? [0, 0];
  const w = 6.6 * k, h = 2.6 * k * open;
  const inner: Pt = [c[0] - s * w * 0.5, c[1] + 0.1 * k];
  const outer: Pt = [c[0] + s * w * 0.5, c[1] - 0.5 * k];
  const lidDrop = (o.lid ?? 0) * h * 0.4; // heavy-lidded: flatten the arch
  // Quadratic control point at twice the wanted rise, so the lid tops out ~h above the centre.
  const peak: Pt = [c[0] + s * w * 0.04, c[1] - 2 * (h - lidDrop) + 0.2 * k];
  const lid = quad(inner, peak, outer, 30);
  const lidY = (x: number) => {
    let best = lid[0][1], bd = 1e9;
    for (const [px, py] of lid) if (Math.abs(px - x) < bd) { bd = Math.abs(px - x); best = py; }
    return best;
  };
  // Iris.
  const iry = 2.55 * k, irx = 2.05 * k;
  const ic: Pt = [c[0] + look[0] * w * 0.28, c[1] - 0.2 * k + look[1] * 1.2 * k];
  const lowY = c[1] + 2.0 * k; // lower lid line
  const irisPts: Pt[] = [];
  for (let i = 0; i <= 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const x = ic[0] + Math.cos(a) * irx;
    const y = Math.min(lowY + 0.15 * k, Math.max(ic[1] + Math.sin(a) * iry, lidY(x) + 0.1));
    irisPts.push([x, y]);
  }
  if (open > 0.2) {
    // Upper dark half of the iris (under the lid shadow), then the lower half in hatching.
    const cut = ic[1] + iry * 0.3;
    fillShape(r, P, irisPts.map(([x, y]): Pt => [x, Math.min(y, cut)]), { pencil: '6B' });
    // Pupil.
    fillShape(r, P, Array.from({ length: 16 }, (_, i): Pt => [ic[0] + Math.cos((i / 16) * Math.PI * 2) * irx * 0.42, Math.min(lowY, Math.max(lidY(ic[0]) + 0.1, ic[1] + 0.3 * k + Math.sin((i / 16) * Math.PI * 2) * iry * 0.45))]));
    // Iris rim.
    r.stroke(P.line, irisPts, { smooth: false, pressure: 0.75, taper: [0.2, 0.2] });
    // Lower iris: fine vertical-ish hatching that fades down (reflected light).
    r.hatch(P.shade, irisPts.map(([x, y]): Pt => [x, Math.max(y, cut - 0.2)]), { angle: 75, spacing: 0.32 * k, pressure: 0.55 });
    // Catch-lights: a big oval high on the light side, a small dot low on the other.
    const hl: Pt = [ic[0] - irx * 0.32, ic[1] - iry * 0.05];
    r.eraseArea(P.soft, Array.from({ length: 12 }, (_, i): Pt => [hl[0] + Math.cos((i / 12) * Math.PI * 2) * irx * 0.36, hl[1] + Math.sin((i / 12) * Math.PI * 2) * iry * 0.26]), { radius: 0.18 * k, amount: 1 });
    const hl2: Pt = [ic[0] + irx * 0.45, ic[1] + iry * 0.45];
    r.eraseArea(P.soft, Array.from({ length: 10 }, (_, i): Pt => [hl2[0] + Math.cos((i / 10) * Math.PI * 2) * irx * 0.15, hl2[1] + Math.sin((i / 10) * Math.PI * 2) * irx * 0.15]), { radius: 0.12 * k, amount: 1 });
    if (o.sparkle) {
      for (const [dx, dy, sz] of [[0.1, -0.1, 0.55], [-0.5, 0.55, 0.3]] as const) {
        const q: Pt = [ic[0] + dx * irx, ic[1] + dy * iry];
        const z = sz * irx;
        r.eraseArea(P.soft, [[q[0], q[1] - z], [q[0] + z * 0.22, q[1] - z * 0.22], [q[0] + z, q[1]], [q[0] + z * 0.22, q[1] + z * 0.22], [q[0], q[1] + z], [q[0] - z * 0.22, q[1] + z * 0.22], [q[0] - z, q[1]], [q[0] - z * 0.22, q[1] - z * 0.22]], { radius: 0.1, amount: 1 });
      }
    }
  }
  // Lash band: a crescent between the lid curve and a slightly lower inner curve, thickest at the
  // outer third, then a flick.
  // Built from parallel passes along the lid, each pushed down by a fraction of the local thickness.
  const thick = (t: number) => k * (0.16 + 0.58 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.08)), 0.7) * (0.45 + 0.55 * t));
  for (let f = 0; f <= 1.001; f += 0.2) {
    r.stroke(P.heavy, lid.map(([x, y], i): Pt => [x, y + (f - 0.25) * thick(i / 30)]), { smooth: false, width: 0.75, taper: [0.5 * k, 0.3 * k], pressure: 0.95 });
  }
  r.stroke(P.heavy, [lerp(outer, peak, 0.2), [outer[0] + s * 0.8 * k, outer[1] - 0.3 * k], [outer[0] + s * 1.6 * k, outer[1] - 1.3 * k]], { taper: [0.2, 0.9] });
  // A couple of separate lash ticks at the outer corner.
  r.stroke(P.line, [[outer[0] - s * 0.3 * k, outer[1] - 0.4 * k], [outer[0] + s * 0.6 * k, outer[1] - 1.9 * k]], { taper: [0.1, 0.6], pressure: 0.7 });
  // Lower lid: short, light, broken.
  r.curve(P.fine, [c[0] - s * w * 0.18, lowY + 0.25 * k], [c[0] + s * w * 0.12, lowY + 0.6 * k], [c[0] + s * w * 0.42, lowY - 0.2 * k], { pressure: 0.55 });
  // Crease line above the lid.
  r.curve(P.soft, [c[0] - s * w * 0.25, peak[1] - 1.3 * k], [c[0] + s * w * 0.15, peak[1] - 1.8 * k], [c[0] + s * w * 0.5, outer[1] - 1.6 * k], { pressure: 0.4 });
}

function closedEye(r: Rig, P: Pens, c: Pt, s: number, happy = true) {
  // ^ ^ happy arcs, heavy line with a lash flick.
  const a: Pt = [c[0] - 3.1, c[1] + 0.9], b: Pt = [c[0] + 3.1, c[1] + 0.9];
  r.curve(P.heavy, a, [c[0], happy ? c[1] - 2.6 : c[1] + 2.2], b, { width: 1.35, taper: [0.6, 0.8] });
  r.stroke(P.line, [[c[0] + s * 2.6, c[1] + 0.2], [c[0] + s * 3.8, c[1] - 0.6]], { taper: [0.1, 0.6] });
}

/**
 * Mags' head (front, a touch of 3/4). Returns silhouettes: `face` (skin area), `front` (hair that
 * sits in front of the face and neck), `all` (the whole head incl. hair) for occluding things behind.
 */
export function magsHead(r: Rig, P: Pens, expr: Expr = 'derp', o: { look?: Pt; blush?: number; body?: boolean } = {}) {
  const { ink, line, fine, hair, soft } = P;
  const look = o.look ?? [0, 0];

  // ---- face outline: soft cheeks, defined jaw corner, gently pointed chin ----
  const faceL: Pt[] = [[-10.2, -3], [-10.1, 2.5], [-9.4, 7.0], [-7.6, 10.6], [-4.4, 13.6], [-1.2, 15.2], [0.2, 15.4]];
  const faceR: Pt[] = faceL.map(([x, y]): Pt => [-x + 0.4, y]).map(([x, y], i): Pt => (i === faceL.length - 1 ? [0.2, 15.4] : [x, y]));
  // Ears peek out under the hair.
  r.stroke(fine, [[-10.1, 0.6], [-11.9, 0.2], [-12.3, 2.6], [-11.2, 5.2], [-9.8, 5.8]]);
  r.stroke(fine, [[10.4, 0.6], [12.2, 0.2], [12.6, 2.6], [11.5, 5.2], [10.2, 5.8]]);
  // Neck: long, with the sternocleidomastoid hinted.
  r.stroke(line, [[-4.4, 13.2], [-4.6, 17], [-5.4, 20.6]], { taper: [1, 2] });
  r.stroke(line, [[4.8, 13.2], [5.0, 17], [5.8, 20.6]], { taper: [1, 2] });
  r.stroke(soft, [[-3.0, 16.4], [-1.4, 19.6], [-0.4, 21.6]], { pressure: 0.3 });
  // Shadow under the chin onto the neck.
  r.shade(P.shade, [[-5.2, 12.6], [-1, 15.9], [1.4, 15.9], [5.6, 12.6], [5.4, 18.4], [0.2, 19.6], [-5.0, 18.4]], { value: 0.42, angle: 15, broad: 1.6 });

  const sideL: Pt[] = [[-5, -19.8], [-12.0, -17.4], [-16.4, -11.6], [-17.6, -2.0], [-18.2, 9.4], [-18.8, 16.0], [-21.0, 28.2], [-22.6, 39.0]];
  const sideR: Pt[] = [[3, -20.2], [11.4, -18.0], [16.2, -12.8], [17.8, -5.4], [17.6, 4.6], [19.4, 13.0], [20.4, 24.0], [22.4, 31.0], [22.0, 38.4]];
  const scallops = (pts: Pt[], dir: number) => {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      // Each lobe bows outward; past the first two it ends with a little flick out past b.
      const m = lerp(a, b, 0.5);
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
      const bow = Math.min(2.4, l * 0.16) * (i < 2 ? 0.7 : 1) * (0.7 + 0.6 * ((i * 7) % 3) / 2);
      const ctrl: Pt = [m[0] + (dy / l) * bow * -dir, m[1] - (dx / l) * bow * -dir];
      const flick = i >= 2 && i % 2 === 1;
      const tip: Pt = [b[0] + dir * 1.8, b[1] + 0.6];
      r.stroke(hair, [...quad(a, ctrl, b, 12), ...(flick ? [tip] : [])], { smooth: true, taper: [0.8, 1.6], pressure: 0.88 });
    }
  };
  P.page.behind(o.body ? [r.map(TORSO)] : [], () => {
  // ---- hair: back mass first (behind everything), then the front ----
  // Back hair: a big, airy, messy mass. Each side is a chain of outward bulges that end in small
  // pointed flicks, falling in waves past the shoulders (the reference's volume).
  sideR[0] = [3, -20.2];
  scallops(sideL, -1);
  scallops(sideR, 1);
  // Ragged ends: a few pointed clumps at the bottom of the mass.
  const endL = sideL[sideL.length - 1], endR = sideR[sideR.length - 1];
  clump(r, hair, endL, [-18.6, 37.0], [-20.6, 44.0], 0.8);
  clump(r, hair, [-18.6, 37.0], [-14.8, 34.0], [-15.6, 41.2], -0.5, { only: 'b' });
  clump(r, hair, endR, [19.2, 37.2], [21.2, 43.6], -0.8);
  clump(r, hair, [19.2, 37.2], [15.6, 34.0], [16.4, 40.6], 0.5, { only: 'b' });
  // Strand lines through the back mass: long waves.
  for (const k of [-1, 1]) {
    r.stroke(soft, [[k * 15.0, 4], [k * 16.6, 12], [k * 16.4, 20], [k * 18.4, 28], [k * 18.6, 35]], { pressure: 0.5 });
    r.stroke(soft, [[k * 13.4, 12], [k * 14.6, 20], [k * 14.6, 27], [k * 16.0, 33]], { pressure: 0.45 });
    r.stroke(soft, [[k * 15.6, -10], [k * 16.0, -4], [k * 15.0, 2]], { pressure: 0.45 });
  }

  });
  // Front side locks: framing the face, falling in front of the shoulders to the chest in S-waves.
  const frontPolys: Pt[][] = [];
  const wave = (a: Pt, b: Pt, pts: Pt[], o: StrokeOpts = {}) => {
    // Two edges through offset copies of a centre line, meeting at the last point (the tip).
    const tip = pts[pts.length - 1];
    const ea = [a, ...pts.slice(0, -1).map(([x, y], i): Pt => [x + (a[0] - b[0]) * 0.5 * (1 - (i + 1) / pts.length), y]), tip];
    const eb = [b, ...pts.slice(0, -1).map(([x, y], i): Pt => [x - (a[0] - b[0]) * 0.5 * (1 - (i + 1) / pts.length), y]), tip];
    r.stroke(hair, ea, { taper: [0.5, 3], ...o });
    r.stroke(hair, eb, { taper: [0.5, 3], ...o });
    return [...catmullRom(ea, 0.5), ...catmullRom(eb, 0.5).reverse()];
  };
  frontPolys.push(wave([-12.2, -7], [-8.8, -5], [[-11.8, 2], [-10.4, 9], [-12.4, 16], [-11.8, 23], [-13.6, 30.5]]));
  frontPolys.push(wave([12.4, -7], [9.2, -5], [[12.2, 2], [11.0, 9], [12.8, 16], [12.4, 22.4], [14.4, 28.6]]));
  r.stroke(soft, [[-10.8, 3], [-11.2, 10], [-11.6, 18]], { pressure: 0.45 });
  r.stroke(soft, [[11.2, 3], [11.6, 10], [12.0, 17]], { pressure: 0.45 });

  // Top of the head: crown lobes.
  scallops([[-2.4, -20.0], [-8.8, -19.0], [-13.2, -15.0]], -1);
  scallops([[-0.8, -20.2], [6.4, -19.8], [12.0, -16.6]], 1);
  // Bangs from a part at x ~ -2.5: long pointed S-locks, one dipping between the eyes, and one
  // big lock swooping across to her left over the lens.
  const bang = (a: Pt, b: Pt, mid: Pt, tip: Pt, o: StrokeOpts = {}) => {
    const off = (a[0] - b[0]) * 0.5;
    const ea: Pt[] = [a, [mid[0] + off * 0.75, mid[1]], tip], eb: Pt[] = [b, [mid[0] - off * 0.75, mid[1]], tip];
    r.stroke(hair, ea, { taper: [0.5, 2.6], pressure: 0.85, ...o });
    r.stroke(hair, eb, { taper: [0.5, 2.6], pressure: 0.85, ...o });
    frontPolys.push([...catmullRom(ea, 0.5), ...catmullRom(eb, 0.5).reverse()]);
  };
  bang([-4.8, -19.0], [-11.4, -15.0], [-11.4, -7.6], [-11.2, 0.4]);
  bang([-3.6, -19.2], [-7.0, -16.6], [-7.8, -8.6], [-5.8, -0.6]);
  bang([-2.8, -19.4], [-1.6, -17.6], [-3.0, -8.4], [-0.2, 2.8]);
  bang([-1.8, -19.4], [5.6, -17.8], [4.8, -9.4], [3.4, -1.4]);
  bang([0.6, -19.6], [12.6, -14.8], [11.0, -7.6], [11.8, 2.2]);
  // Secondary split tips and strand lines.
  r.stroke(hair, [[8.4, -11.6], [8.0, -6.4], [7.2, -2.6]], { taper: [0.4, 2.0], pressure: 0.7 });
  for (const [a, c, b] of [[[-2.0, -18], [0.0, -13], [0.4, -6]], [[0.0, -18.6], [7.0, -14.4], [8.0, -6.0]], [[-4.2, -18.2], [-8.2, -13.6], [-9.0, -6.0]]] as [Pt, Pt, Pt][])
    r.curve(soft, a, c, b, { pressure: 0.45 });
  // Flyaways: an ahoge and a couple of stray hairs off the crown.
  r.stroke(hair, [[-2.6, -19.6], [-2.2, -23.2], [0.6, -25.2], [3.6, -24.2]], { taper: [0.5, 2.4], pressure: 0.75 });
  r.stroke(hair, [[-7.4, -19.2], [-10.6, -21.8], [-13.2, -21.4]], { taper: [0.4, 2.0], pressure: 0.55 });
  r.stroke(hair, [[13.0, -15.6], [16.0, -17.6], [17.4, -16.8]], { taper: [0.4, 1.8], pressure: 0.55 });

  // ---- face features drawn behind the bangs and side locks ----
  const frontPage = frontPolys.map(r.map);
  const pg = P.page;
  const feat = () => {
    r.stroke(ink, faceL, { taper: [2, 1.6] });
    r.stroke(ink, faceR, { taper: [2, 1.6] });
    // Glasses: big round lenses, thin frame, slightly wider than the eyes.
    const L: Pt = [-5.2, 1.6], R: Pt = [5.6, 1.6];
    r.ellipse(line, L, 5.0, 4.6, { start: 3.2, pressure: 0.78 });
    r.ellipse(line, R, 5.0, 4.6, { start: 6.0, pressure: 0.78 });
    r.curve(line, [-0.3, 0.6], [0.2, -0.4], [0.7, 0.6], { pressure: 0.75 });
    r.line(fine, [-10.1, 0.8], [-10.6, 0.4], { pressure: 0.6 });
    r.line(fine, [10.5, 0.8], [11.0, 0.4], { pressure: 0.6 });
    // Lens glare: two diagonal ticks on one lens.
    r.line(soft, [6.8, -1.6], [8.4, -2.8], { pressure: 0.35 });
    r.line(soft, [7.8, -0.4], [9.4, -1.6], { pressure: 0.3 });

    // Eyes.
    const eL: Pt = [-5.2, 2.0], eR: Pt = [5.6, 2.0];
    if (expr === 'sparkle') {
      eye(r, P, eL, { side: -1, look, size: 1.16, sparkle: true });
      eye(r, P, eR, { side: 1, look, size: 1.16, sparkle: true });
    } else if (expr === 'proud') {
      closedEye(r, P, eL, -1); closedEye(r, P, eR, 1);
    } else if (expr === 'smug') {
      eye(r, P, eL, { side: -1, look: [0.5, 0.1], open: 0.75, lid: 1, size: 1.1 });
      eye(r, P, eR, { side: 1, look: [0.5, 0.1], open: 0.75, lid: 1, size: 1.1 });
    } else if (expr === 'oops') {
      eye(r, P, eL, { side: -1, look: [0.2, -0.1], size: 1.04, open: 0.95 });
      eye(r, P, eR, { side: 1, look: [0.2, -0.1], size: 1.1, open: 0.95 });
    } else {
      // Derp: relaxed heavy lids, eyes not quite level, looking slightly different ways.
      eye(r, P, eL, { side: -1, look: [0.15, 0.15], open: 0.85, lid: 0.7, size: 1.08 });
      eye(r, P, [eR[0], eR[1] - 0.3], { side: 1, look: [-0.1, 0.1], open: 0.9, lid: 0.55, size: 1.14 });
    }
    // Brows: thin and high (she's always a bit surprised by life), tapered both ends.
    const browUp = expr === 'oops' ? -1.4 : expr === 'smug' ? 0.6 : 0;
    r.stroke(line, [[-8.6, -4.4 + browUp], [-5.8, -5.8 + browUp], [-2.4, -5.0 + browUp]], { taper: [1.2, 1.6], pressure: 0.8 });
    r.stroke(line, [[2.8, -5.0 + browUp], [6.2, -5.9 + browUp * (expr === 'smug' ? -1.6 : 1)], [9.2, -4.6 + browUp]], { taper: [1.6, 1.2], pressure: 0.8 });
  };
  pg.behind(frontPage, feat);

  // ---- smudged side-of-the-lead shading (the owner's second reference) ----
  // Hair: the back mass and the crown go mid-grey, worked in with a stump; bangs stay light.
  const hairPoly: Pt[] = [...sideL, [-13.6, 40], [-11.4, 30], [-10.6, 20], [-9.6, 10.6], [-10.6, 2.5], [-10.8, -3], [-9.4, -9.6], [-4.4, -13.2], [0.2, -13.8], [4.8, -13.2], [9.8, -9.6], [11.2, -3], [11.0, 2.5], [10.0, 10.6], [11.0, 20], [11.8, 30], [14.0, 40], ...sideR.slice().reverse()];
  pg.behind(o.body ? [r.map(TORSO)] : [], () => {
    r.shade(P.shade, hairPoly, { value: 0.42, angle: 75, broad: 2.2, soft: 1.6 });
    // Angel-ring highlight lifted across the crown, and long lifted strand highlights.
    for (const k of [-1, 1]) {
      r.erase(P.shade, [[k * 15.2, -2], [k * 15.8, 8], [k * 16.8, 18], [k * 18.6, 28]], { radius: 0.6 * r.scale, amount: 0.6 });
      r.erase(P.shade, [[k * 12.8, 22], [k * 13.4, 30], [k * 15.2, 37]], { radius: 0.5 * r.scale, amount: 0.5 });
    }
  });
  // Shadow cast by the bangs across the forehead and under the side locks.
  pg.behind(frontPage, () => {
    r.shade(P.shade, [[-10.4, -9], [-4, -12.4], [4, -12.4], [10.6, -9], [10.6, -4.6], [4, -6.4], [-4, -6.4], [-10.4, -4.6]], { value: 0.34, angle: 10, broad: 1.6, soft: 1.2 });
    for (const k of [-1, 1]) r.shade(P.shade, [[k * 10.4, -4], [k * 10.4, 6], [k * 8.0, 10.4], [k * 7.2, 7], [k * 8.6, 0]], { value: 0.28, angle: 80, broad: 1.4, soft: 0.9 });
  });

  // Nose: a western bridge hint and a small anime tip with a shadow under it.
  r.stroke(soft, [[0.9, 3.2], [1.3, 6.0], [1.6, 7.6]], { pressure: 0.35 });
  r.stroke(fine, [[1.4, 8.0], [0.7, 8.6], [-0.4, 8.5]], { pressure: 0.7, taper: [0.5, 0.5] });
  r.hatch(P.shade, [[-0.6, 8.6], [1.6, 8.3], [1.2, 9.2], [-0.4, 9.2]], { angle: 20, spacing: 0.3, pressure: 0.35 });

  // Mouth.
  if (expr === 'derp' || expr === 'proud') {
    // Big open goofy smile with the tongue poking out: a D shape, dark inside, tongue in front.
    const top: Pt[] = [[-3.8, 10.4], [-1.4, 10.9], [1.4, 10.9], [3.9, 10.2]];
    const bot: Pt[] = [[3.9, 10.2], [2.8, 12.6], [0.2, 13.7], [-2.6, 12.8], [-3.8, 10.4]];
    const inside = catmullRom([...top, ...bot.slice(1)], 0.3, true);
    fillShape(r, P, inside, { pencil: '4B', pressure: 0.85 });
    // Tongue: lighter rounded shape pushing out over the lower lip, off-centre (derpy).
    const tongue: Pt[] = catmullRom([[-2.4, 12.0], [-1.2, 11.5], [1.2, 11.6], [2.2, 12.6], [1.8, 14.4], [0.3, 15.0], [-1.2, 14.4], [-1.9, 13.2]], 0.3, true);
    r.eraseArea(soft, tongue, { radius: 0.3, amount: 0.95 });
    r.stroke(line, tongue.slice(Math.floor(tongue.length * 0.25)), { smooth: false, pressure: 0.75 });
    r.curve(soft, [0.1, 12.2], [0.4, 13.2], [0.3, 14.0], { pressure: 0.45 });
    r.hatch(P.shade, tongue, { angle: 30, spacing: 0.55, pressure: 0.2 });
    // Lips: upper lip line heavier, a soft fuller lower lip hint under it.
    r.stroke(ink, top, { taper: [0.8, 0.8], pressure: 0.9 });
    r.stroke(fine, bot.slice(0, 2), { pressure: 0.6 });
    r.curve(soft, [-2.0, 15.0], [0.2, 15.9], [2.4, 14.6], { pressure: 0.35 });
  } else if (expr === 'oops') {
    // Small wobbly "o" of embarrassment.
    const m = catmullRom([[-1.4, 11.0], [0.2, 10.4], [1.6, 11.1], [1.4, 12.6], [0.1, 13.0], [-1.2, 12.4]], 0.3, true);
    fillShape(r, P, m, { pencil: '4B', pressure: 0.85 });
    r.stroke(line, m, { smooth: false, pressure: 0.8 });
  } else if (expr === 'sparkle') {
    // Wide happy open mouth, cat-like corners.
    const top: Pt[] = [[-4.4, 10.0], [-2.6, 10.9], [0.2, 10.5], [2.8, 10.9], [4.6, 10.0]];
    const inside = catmullRom([...top, [3.4, 12.8], [0.2, 14.4], [-3.0, 12.8]], 0.3, true);
    fillShape(r, P, inside, { pencil: '4B', pressure: 0.85 });
    const tongue = catmullRom([[-2.4, 13.2], [0.2, 12.2], [2.6, 13.2], [0.2, 14.2]], 0.3, true);
    r.eraseArea(soft, tongue, { radius: 0.3, amount: 0.8 });
    r.stroke(ink, top, { taper: [0.6, 0.6], pressure: 0.9 });
    r.curve(soft, [-2.0, 15.0], [0.2, 15.8], [2.4, 15.0], { pressure: 0.35 });
  } else {
    // Smug: a lopsided closed smile with a dimple.
    r.stroke(ink, [[-3.0, 11.2], [-0.6, 12.0], [2.0, 11.6], [3.8, 10.2]], { taper: [0.8, 0.6] });
    r.curve(fine, [3.4, 10.0], [4.2, 10.4], [4.1, 11.2], { pressure: 0.6 });
    r.curve(soft, [-1.6, 13.6], [0.2, 14.2], [1.8, 13.6], { pressure: 0.35 });
  }
  // Blush: short diagonal hatches on the cheeks.
  const blush = o.blush ?? (expr === 'oops' ? 1 : expr === 'sparkle' ? 0.8 : 0.5);
  if (blush > 0) for (const k of [-1, 1]) r.shade(P.shade, Array.from({ length: 14 }, (_, i): Pt => [k * 6.6 + Math.cos((i / 14) * Math.PI * 2) * 2.6, 6.9 + Math.sin((i / 14) * Math.PI * 2) * 1.3]), { value: 0.3 * blush, angle: 0, broad: 1.2, soft: 0.9 });
  if (blush > 0) for (const k of [-1, 1]) for (let i = 0; i < 5; i++) {
    const x = k * 6.4 + (i - 2) * 0.9 + (k > 0 ? 0.4 : 0);
    r.line(soft, [x + 0.5, 6.0], [x - 0.4, 7.8], { pressure: 0.45 * blush });
  }

  const all = [...sideL, ...sideR.slice().reverse()];
  return { front: frontPage, all: r.map(all) };
}

export { Rig };

// ---------- the body ----------

/** Offset a polyline sideways by w(t) (positive = left of travel direction). */
function offset(pts: Pt[], w: (t: number) => number): Pt[] {
  const sm = catmullRom(pts, 0.6);
  return sm.map(([x, y], i) => {
    const a = sm[Math.max(0, i - 1)], b = sm[Math.min(sm.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const k = w(i / (sm.length - 1));
    return [x + (dy / l) * k, y - (dx / l) * k] as Pt;
  });
}

export type HandPose = 'point' | 'open' | 'grip' | 'hidden' | 'pat';

/**
 * A hand in its own rig: wrist at the origin, fingers pointing along +y. About 6.5 wide, 12 long
 * at scale 1 (her hands are long and slim). Returns the silhouette (local units of `h`).
 */
export function hand(h: Rig, P: Pens, pose: HandPose): Pt[] {
  const { line, fine, soft } = P;
  if (pose === 'hidden') return [];
  if (pose === 'point') {
    // Index straight out, thumb along it, other fingers curled into the palm.
    h.stroke(line, [[-2.8, 0], [-3.2, 3.2], [-2.6, 6.0], [-1.4, 7.4]], { taper: [0.5, 0.4] });
    h.stroke(line, [[-1.4, 7.4], [-1.6, 10.6], [-1.3, 13.4], [-0.4, 14.0], [0.5, 13.4], [0.6, 10.4], [0.8, 7.6]], { taper: [0.3, 0.3], pressure: 0.8 });
    h.curve(soft, [-1.0, 12.6], [-0.4, 12.2], [0.2, 12.6], { pressure: 0.4 });
    h.stroke(line, [[0.8, 7.6], [2.6, 7.4], [3.6, 8.4], [3.0, 9.6], [1.2, 9.2]], { taper: [0.3, 0.3], pressure: 0.75 });
    h.stroke(fine, [[1.2, 9.2], [2.8, 9.8], [3.2, 10.8], [2.2, 11.4], [0.8, 10.6]], { pressure: 0.7 });
    h.stroke(line, [[2.8, 0], [3.4, 2.8], [3.6, 5.6], [3.4, 7.6]], { taper: [0.5, 0.3] });
    // Thumb tucked along the curled middle finger.
    h.stroke(fine, [[-2.6, 4.0], [-1.0, 5.6], [0.6, 6.6], [1.8, 6.8]], { pressure: 0.65 });
    return [[-3.4, 0], [-3.4, 6], [-1.8, 7.4], [-1.8, 14.2], [0.8, 14.2], [0.9, 7.4], [3.8, 8.0], [3.6, 11.6], [3.6, 2], [3, 0]];
  }
  if (pose === 'open' || pose === 'pat') {
    // Relaxed open hand, fingers slightly fanned, long tapering fingers.
    h.stroke(line, [[-2.8, 0], [-3.4, 3.4], [-3.0, 6.4]], { taper: [0.5, 0.4] });
    h.stroke(line, [[2.8, 0], [3.2, 3.6], [3.0, 6.6]], { taper: [0.5, 0.4] });
    const fingers: [number, number, number][] = [[-2.3, 5.4, -6], [-0.8, 6.6, -2], [0.8, 6.4, 2], [2.3, 5.2, 7]];
    const sil: Pt[] = [[-3.4, 0], [3.4, 0]];
    for (const [x, len, ang] of fingers) {
      const f = h.sub([x, 6.4], 1, ang);
      f.stroke(line, [[-0.72, 0], [-0.75, len * 0.6], [-0.5, len], [0, len + 0.45], [0.5, len], [0.72, len * 0.6], [0.7, 0]], { taper: [0.2, 0.2], pressure: 0.78 });
      f.curve(soft, [-0.5, len * 0.45], [0, len * 0.5], [0.5, len * 0.45], { pressure: 0.35 });
      sil.push(...f.map([[-0.8, 0], [0, len + 0.6], [0.8, 0]]).map(([px, py]): Pt => [(px - h.origin[0]) / h.scale, (py - h.origin[1]) / h.scale]));
    }
    // Thumb out to the side.
    h.stroke(line, [[-3.0, 2.4], [-5.0, 4.6], [-6.0, 7.0], [-5.4, 7.6], [-4.2, 6.6], [-2.8, 5.4]], { taper: [0.3, 0.3], pressure: 0.78 });
    return [[-3.6, 0], [-6.4, 7], [-3, 13], [3, 13], [3.6, 0]];
  }
  // Grip: fist wrapped round something held horizontally across y ~ 7.
  h.stroke(line, [[-2.8, 0], [-3.4, 3.2], [-3.6, 6.2]], { taper: [0.5, 0.3] });
  h.stroke(line, [[2.8, 0], [3.4, 3.0], [3.8, 5.8], [3.8, 9.4], [3.0, 11.0]], { taper: [0.5, 0.3] });
  for (let i = 0; i < 4; i++) {
    const y = 6.4 + i * 1.3;
    h.stroke(fine, [[-3.4, y], [-1.0, y + 0.3], [1.6, y + 0.4], [3.4, y + 0.9]], { pressure: 0.65 });
  }
  h.stroke(line, [[-3.6, 6.2], [-3.8, 9.0], [-3.0, 11.4], [-0.6, 11.8], [1.8, 11.6], [3.0, 11.0]], { taper: [0.3, 0.3], pressure: 0.78 });
  // Thumb across the front.
  h.stroke(line, [[-3.0, 2.4], [-1.2, 4.6], [1.4, 5.4], [2.6, 5.0]], { taper: [0.3, 0.6], pressure: 0.75 });
  return [[-3.8, 0], [-4, 11.8], [3.9, 11.8], [3.9, 0]];
}

export interface ArmPose {
  /** Elbow and wrist in body-local units (the shoulder is fixed by the side). */
  elbow: Pt;
  wrist: Pt;
  hand: HandPose;
  /** Hand rotation (degrees, 0 = fingers pointing down). */
  handAngle?: number;
  handScale?: number;
  /** Draw the hand only (it's in front of something drawn later). */
}

/** One blazer sleeve plus hand. `side` -1 = her right (image left). Returns its silhouette in page mm. */
function arm(r: Rig, P: Pens, side: number, a: ArmPose): Pt[] {
  const { ink, line, soft } = P;
  const sh: Pt = [side * 20.0, 26.6];
  const path: Pt[] = [sh, a.elbow, a.wrist];
  const width = (t: number) => (t < 0.5 ? 4.4 - t * 1.6 : 3.6 - (t - 0.5) * 1.4);
  const L = offset(path, (t) => width(t)), R = offset(path, (t) => -width(t));
  r.stroke(ink, L.slice(2), { smooth: false, taper: [1.4, 0.6] });
  r.stroke(ink, R.slice(2), { smooth: false, taper: [1.4, 0.6] });
  // Elbow crease folds.
  const ei = Math.floor(L.length / 2);
  r.curve(soft, lerp(L[ei], R[ei], 0.1), lerp(lerp(L[ei], R[ei], 0.5), a.wrist, 0.06), lerp(L[ei], R[ei], 0.55), { pressure: 0.45 });
  r.curve(soft, lerp(L[ei + 2], R[ei + 2], 0.2), lerp(lerp(L[ei + 2], R[ei + 2], 0.5), a.wrist, 0.05), lerp(L[ei + 2], R[ei + 2], 0.6), { pressure: 0.4 });
  // Cuff: a shirt cuff peeking past the blazer sleeve.
  const wl = L[L.length - 1], wr = R[R.length - 1];
  const dir = Math.atan2(a.wrist[1] - a.elbow[1], a.wrist[0] - a.elbow[0]);
  const cx = Math.cos(dir), cy = Math.sin(dir);
  r.stroke(line, [wl, lerp(wl, wr, 0.5), wr], { pressure: 0.8 });
  const cuffL: Pt = [wl[0] + cx * 1.2 - (wl[0] - a.wrist[0]) * 0.15, wl[1] + cy * 1.6 - (wl[1] - a.wrist[1]) * 0.15];
  const cuffR: Pt = [wr[0] + cx * 1.2 - (wr[0] - a.wrist[0]) * 0.15, wr[1] + cy * 1.6 - (wr[1] - a.wrist[1]) * 0.15];
  r.stroke(line, [wl, cuffL, cuffR, wr], { smooth: false, pressure: 0.7, taper: [0.2, 0.2] });
  const hw: Pt = [a.wrist[0] + cx * 1.0, a.wrist[1] + cy * 1.0];
  const ang = a.handAngle ?? (dir * 180) / Math.PI - 90;
  const h = r.sub(hw, a.handScale ?? 1.3, ang);
  const hs = hand(h, P, a.hand);
  return [...r.map(L), ...r.map(R).reverse(), ...h.map(hs)];
}

/** The torso outline (local units), for hiding the back hair behind the body. */
export const TORSO: Pt[] = [[-5.4, 20.4], [-10.4, 22.2], [-16.8, 23.2], [-20.6, 24.6], [-23.0, 28.2], [-23.6, 33], [-21.8, 40], [-21.2, 47], [-17.4, 54], [-13.6, 61], [-13.4, 68], [-19.8, 84], [-20.4, 92], [-19.4, 102], [-16.8, 130], [16.8, 130], [19.4, 102], [20.4, 92], [19.8, 84], [13.4, 68], [13.6, 61], [17.4, 54], [21.2, 47], [21.8, 40], [23.6, 33], [23.0, 28.2], [20.6, 24.6], [16.8, 23.2], [10.4, 22.2], [5.4, 20.4], [5.6, 12], [-5.4, 12]];

export interface BodyOpts {
  left?: ArmPose; // her left (image right)
  right?: ArmPose; // her right (image left)
  /** How far down to draw (local y). */
  cut?: number;
  /** Tone the dress (dark charcoal knit) */
  dress?: number;
}

export const ARMS = {
  down: (side: number): ArmPose => ({ elbow: [side * 23.6, 52], wrist: [side * 23.4, 75], hand: 'open' }),
  hip: (side: number): ArmPose => ({ elbow: [side * 32, 50], wrist: [side * 21.0, 68], hand: 'hidden' }),
  point: (side: number): ArmPose => ({ elbow: [side * 33, 16], wrist: [side * 40, -2], hand: 'point', handAngle: side < 0 ? 150 : -150 }),
  pat: (side: number): ArmPose => ({ elbow: [side * 27.0, 52], wrist: [side * 18.6, 70], hand: 'open', handAngle: side * 30 }),
};

/**
 * Mags from the neck down (same local units as the head rig): broad shoulders, a full bust, a
 * small waist and wide hips, in a cropped single-button blazer over a bodycon sheath dress.
 */
export function magsBody(r: Rig, P: Pens, o: BodyOpts = {}) {
  const { ink, line, fine, soft } = P;
  const pg = P.page;
  const cut = o.cut ?? 120;
  const armR = o.right ?? ARMS.down(-1), armL = o.left ?? ARMS.down(1);
  const sil: Pt[][] = [];
  pg.group('arms', () => {
    sil.push(arm(r, P, -1, armR));
    sil.push(arm(r, P, 1, armL));
  });
  pg.behind(sil, () => {
    for (const s of [-1, 1]) {
      const X = (x: number) => x * s;
      // Shoulder line with a padded blazer shoulder.
      r.stroke(ink, [[X(5.4), 20.4], [X(10.4), 22.2], [X(16.8), 23.2], [X(20.6), 24.6], [X(23.0), 28.2], [X(23.6), 33]], { taper: [2, 1] });
      // Blazer side (under the arm), following the bust, nipped at the waist, flaring to the hem.
      r.stroke(ink, [[X(19.4), 33], [X(21.8), 40], [X(21.2), 47], [X(17.4), 54], [X(13.6), 61], [X(13.4), 68], [X(16.4), 74], [X(19.2), 78.6]], { taper: [2, 0.8] });
      // Skirt: hip curve to the thigh.
      r.stroke(ink, [[X(17.4), 77], [X(19.8), 84], [X(20.4), 92], [X(19.4), 102], [X(17.8), 112], [X(16.8), 122]], { taper: [1, 2] });
      // Collar and notched lapel.
      r.stroke(line, [[X(5.4), 20.4], [X(6.6), 24.2], [X(9.6), 28.6]], { pressure: 0.85 });
      r.stroke(line, [[X(9.6), 28.6], [X(12.8), 27.6], [X(11.8), 30.6]], { smooth: false, pressure: 0.85, taper: [0.2, 0.2] });
      // Lapel front edge: over the bust, converging on the single button under it.
      r.stroke(ink, [[X(11.8), 30.6], [X(13.0), 37.0], [X(13.0), 44.0], [X(10.6), 50.6], [X(5.4), 56.6], [X(1.0), 60.4]], { taper: [1, 0.4] });
      // Lapel roll line, and the curve of the bust under the blazer front.
      r.stroke(fine, [[X(6.6), 24.2], [X(12.2), 33.4], [X(15.2), 38.4]], { pressure: 0.5 });
      r.stroke(soft, [[X(20.4), 45.0], [X(17.6), 50.4], [X(13.2), 52.4]], { pressure: 0.5 });
      // Blazer hem: from the button the front edges part and curve to the hip (a short peplum).
      r.stroke(ink, [[X(1.0), 60.4], [X(2.6), 66.0], [X(6.6), 72.0], [X(12.4), 76.2], [X(19.2), 78.6]], { taper: [0.4, 1.2] });
      // Waist dart.
      r.stroke(fine, [[X(13.4), 52], [X(11.0), 60], [X(11.8), 67], [X(14.6), 74]], { pressure: 0.45 });
      // Pocket flap on the hip.
      r.stroke(fine, [[X(8.4), 69.0], [X(15.0), 70.6], [X(14.8), 72.4], [X(8.4), 70.8], [X(8.4), 69.0]], { smooth: false, pressure: 0.55 });
      // Collarbones.
      r.curve(soft, [X(1.8), 24.0], [X(3.8), 23.4], [X(6.0), 24.6], { pressure: 0.4 });
      // Under-bust: the knit pulls tight under it, visible between the lapels.
      r.stroke(line, [[X(11.0), 49.6], [X(7.2), 52.6], [X(3.2), 51.8], [X(0.6), 48.6]], { pressure: 0.65, taper: [0.6, 1.2] });
      // Tension wrinkles: pulling across the waist and from hip to hip on the skirt.
      r.stroke(soft, [[X(4.4), 54.0], [X(1.6), 55.2]], { pressure: 0.4 });
      r.stroke(soft, [[X(16.0), 84], [X(10.0), 86.4], [X(4.4), 87.4]], { pressure: 0.42 });
      r.stroke(soft, [[X(17.2), 90], [X(11.4), 92.6]], { pressure: 0.38 });
    }
    // Neckline of the dress: a modest scoop between the lapels, and a short cleavage line.
    const neck: Pt[] = [[-7.0, 25.0], [-5.0, 30.0], [-2.2, 33.6], [0.2, 34.4], [2.6, 33.6], [5.2, 30.0], [7.0, 25.0]];
    r.stroke(line, neck, { pressure: 0.72 });
    r.stroke(fine, [[0.2, 35.0], [0.0, 37.6], [0.3, 40.4]], { pressure: 0.55 });
    // Button.
    r.ellipse(line, [0.8, 61.4], 1.1, 1.1, { pressure: 0.8 });
    r.line(soft, [0.4, 61.2], [1.2, 61.6], { pressure: 0.5 });
    // Skirt slit.
    r.stroke(fine, [[3.4, 106], [3.6, 122]], { pressure: 0.6 });
    // Dress tone: charcoal knit between the lapels and below the blazer.
    const dress = o.dress ?? 0.45;
    if (dress > 0) {
      const top: Pt[] = [...neck, [9.6, 28.6], [12.8, 27.6], [11.8, 30.6], [13.0, 37.0], [13.0, 44.0], [10.6, 50.6], [5.4, 56.6], [1.0, 60.4], [-5.4, 56.6], [-10.6, 50.6], [-13.0, 44.0], [-13.0, 37.0], [-11.8, 30.6], [-12.8, 27.6], [-9.6, 28.6]];
      r.shade(P.shade, top, { value: dress, angle: 70, broad: 2.6, soft: 0.6 });
      const skirt: Pt[] = [[1.0, 60.4], [2.6, 66.0], [6.6, 72.0], [12.4, 76.2], [19.2, 78.6], [19.8, 84], [20.4, 92], [19.4, 102], [17.8, 112], [16.8, cut], [-16.8, cut], [-17.8, 112], [-19.4, 102], [-20.4, 92], [-19.8, 84], [-19.2, 78.6], [-12.4, 76.2], [-6.6, 72.0], [-2.6, 66.0]];
      r.shade(P.shade, skirt, { value: dress, angle: 80, broad: 2.8, soft: 0.6 });
      // Form shading: under the bust, and the turn of each hip.
      for (const s of [-1, 1]) {
        r.shade(P.shade, [[s * 11.0, 49.6], [s * 7.2, 52.6], [s * 3.2, 51.8], [s * 0.6, 48.6], [s * 1.0, 53.4], [s * 4.0, 56.0], [s * 8.4, 54.0]], { value: dress * 0.8, angle: -20, broad: 1.6, soft: 1.0 });
        r.shade(P.shade, [[s * 19.2, 78.6], [s * 19.8, 84], [s * 20.4, 92], [s * 19.4, 102], [s * 17.8, 112], [s * 15.4, 112], [s * 17.2, 100], [s * 17.4, 88], [s * 16, 80]], { value: dress * 0.8, angle: 80, broad: 2.0, soft: 1.4 });
        // Sheen where the knit stretches over the hip.
        r.erase(P.shade, [[s * 14.6, 84.0], [s * 15.6, 92.0], [s * 14.8, 101]], { radius: 0.8, amount: 0.55 });
      }
      // Sheen on the upper bust between the lapels.
      r.erase(P.shade, [[-7.6, 39.0], [-9.4, 43.0], [-10.0, 46.0]], { radius: 0.9, amount: 0.45 });
      r.erase(P.shade, [[7.0, 39.0], [8.8, 43.0], [9.4, 46.0]], { radius: 0.9, amount: 0.45 });
    }
  });
  void cut;
  return { arms: sil };
}
