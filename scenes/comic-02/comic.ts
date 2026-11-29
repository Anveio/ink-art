// Comic 02: "King Size". Mags closes the quarterly review, her stomach objects, and she finds
// the emergency snack she keeps in her blazer. Anime pencil linework over smudged side-of-the-
// lead shading, with one hyper-real studio panel for the bar itself.
import { Page, Pen, type Pt, Rig, balloon, balloonSize, type BalloonOpts, ellipsePts, letter, measureText } from '../../src/index.ts';
import { darknessOf, Grid, SOFT_ID, toneMap } from '../../src/studio/tonal.ts';
import { depthOfField } from '../../src/studio/sdf.ts';
import { ARMS, type Pens, animePens, magsBody, magsHead, tonedThenLined } from './mags.ts';
import { CAMERA, barReference, project } from './bar.ts';

export const PAGE = { width: 210, height: 270 } as const;
export type Rect = [number, number, number, number];
export const PANELS: Rect[] = [
  [8, 18, 194, 92],
  [8, 114, 95, 82],
  [107, 114, 95, 82],
  [8, 200, 194, 62],
];

export const page = { ...PAGE, paper: 'hotpress', seed: 'comic-02' } as const;

export default async function (p: Page) {
  const P = animePens(p);
  p.group('title', () => letter(p.pen('clean'), 'KING SIZE', [PANELS[0][0], 11.6], { size: 4.8, align: 'left', pressure: 0.92, width: 1.1, tracking: 0.18 }));
  p.group('borders', () => PANELS.forEach((r) => border(p, r)));
  const frame = ([x, y, w, h]: Rect): Pt[] => [[x + 0.3, y + 0.3], [x + w - 0.3, y + 0.3], [x + w - 0.3, y + h - 0.3], [x + 0.3, y + h - 0.3]];
  p.group('p1', () => p.within(frame(PANELS[0]), () => panel1(p, P, PANELS[0])));
  p.group('p2', () => p.within(frame(PANELS[1]), () => panel2(p, P, PANELS[1])));
  p.group('p4', () => p.within(frame(PANELS[3]), () => panel4(p, P, PANELS[3])));
  p.mark('cartoons');
  if (!process.env.SKIP_P3) await p.group('p3', () => panel3(p, PANELS[2]));
}

/** Hand-ruled panel border: four ruler strokes that overrun the corners a little. */
export function border(p: Page, [x, y, w, h]: Rect) {
  const pen = p.pen({ pencil: '2B', pressure: 0.9, width: 1.15, wobble: 0.04, tremor: 0.004, taper: [0.4, 0.6], passes: 1, flutter: 0.05 });
  const o = 0.7;
  pen.line([x - o, y], [x + w + o * 0.4, y + 0.05]);
  pen.line([x + w, y - o * 0.5], [x + w - 0.05, y + h + o]);
  pen.line([x + w + o * 0.3, y + h], [x - o * 0.6, y + h - 0.05]);
  pen.line([x, y + h + o * 0.4], [x + 0.05, y - o * 0.8]);
}

/** The area a balloon will cover (a little margin round its ellipse): art stays out of it. */
function keep(text: string, at: Pt, o: BalloonOpts, extra = 1.2): Pt[] {
  const { rx, ry } = balloonSize(text, o);
  return ellipsePts(at, rx + extra, ry + extra, 0, 40);
}

/** A cloud balloon (laughing, joking): bumps round an ellipse. */
function cloud(pen: Pen, text: string, at: Pt, tail: Pt | null, o: { size?: number } = {}) {
  const size = o.size ?? 2.6;
  const { w, h } = measureText(text, { size });
  const rx = w / 2 * 1.28 + 2.6, ry = h / 2 * 1.35 + 2.4;
  letter(pen, text, at, { size });
  const n = Math.max(9, Math.round((rx + ry) / 2.2));
  const pts = ellipsePts(at, rx, ry, 0, n, 0.3, 0.3 + Math.PI * 2);
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[i + 1] ?? pts[0];
    const m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const ox = m[0] - at[0], oy = m[1] - at[1], l = Math.hypot(ox / rx, oy / ry) || 1;
    const bump = 1.5;
    const c: Pt = [m[0] + (ox / l / rx) * bump * rx / Math.max(rx, ry) * 1.6, m[1] + (oy / l / ry) * bump * ry / Math.max(rx, ry) * 1.6];
    pen.stroke([a, c, b], { pencil: '2B', pressure: 0.82, width: 1.05, taper: [0.3, 0.3], wobble: 0.05 });
  }
  if (tail) {
    const d = Math.hypot(tail[0] - at[0], tail[1] - at[1]);
    const ux = (tail[0] - at[0]) / d, uy = (tail[1] - at[1]) / d;
    const e = 1 / Math.hypot(ux / rx, uy / ry);
    for (const [k, r] of [[e + 2.4, 1.1], [e + 4.8, 0.7]] as const) pen.ellipse([at[0] + ux * k, at[1] + uy * k], r, r * 0.85, { pencil: '2B', pressure: 0.8 });
  }
}

/** Little motion ticks round a point (a rumbling stomach, a jolt). */
function rumble(pen: Pen, c: Pt, r: number) {
  for (const a of [-2.6, -2.2, -0.6, -0.2, 0.3, 2.8]) {
    const d: Pt = [Math.cos(a), Math.sin(a)];
    pen.line([c[0] + d[0] * r, c[1] + d[1] * r], [c[0] + d[0] * (r + 2.4), c[1] + d[1] * (r + 2.4)], { pencil: '2B', pressure: 0.7, taper: [0.3, 0.8] });
  }
}

// ---- Panel 1: the quarterly review, a triumphant chart, an ungrateful stomach. ----
function panel1(p: Page, P0: Pens, [x0, y0, w, h]: Rect) {
  const line = p.pen({ pencil: '2B', pressure: 0.75, width: 0.9, wobble: 0.08, tremor: 0.006, taper: [1, 1.5] });
  const soft = p.pen({ pencil: 'HB', pressure: 0.45, width: 0.75, wobble: 0.06, taper: [1, 1.5] });
  const shade = p.pen({ pencil: '2B', pressure: 0.5 });
  const mags = new Rig([x0 + 128, y0 + 30], 0.7);
  const magsSil = mags.map([[-26, -30], [26, -30], [30, 30], [34, 140], [-34, 140], [-30, 30]]);
  // The room: a whiteboard on the wall, a window strip, the table edge in front.
  const KO = [keep("...AND THAT, TEAM,\nIS HOW Q3 GREW\n400 PERCENT!", [x0 + 97, y0 + 15], { size: 2.7, pad: 2.4, minRx: 24, minRy: 11 })];
  p.behind(KO, () => {
  p.group('room', () => {
    p.behind([magsSil], () => {
      const wb: Rect = [x0 + 10, y0 + 12, 74, 48];
      // Wall shadow behind the board and a soft vignette down to the table.
      shade.shade([[wb[0] + 1.5, wb[1] + wb[3]], [wb[0] + wb[2] + 1.6, wb[1] + 2], [wb[0] + wb[2] + 3.4, wb[1] + 4], [wb[0] + wb[2] + 3.2, wb[1] + wb[3] + 2.4], [wb[0] + 3, wb[1] + wb[3] + 2.4]], { value: 0.3, angle: 30, broad: 1.8 });
      line.poly([[wb[0], wb[1]], [wb[0] + wb[2], wb[1]], [wb[0] + wb[2], wb[1] + wb[3]], [wb[0], wb[1] + wb[3]]], { pressure: 0.85, width: 1.1 });
      soft.line([wb[0] + 1.2, wb[1] + 1.2], [wb[0] + wb[2] - 1.2, wb[1] + 1.2], { pressure: 0.35 });
      // Marker tray.
      line.line([wb[0] + 8, wb[1] + wb[3] + 1.4], [wb[0] + wb[2] - 8, wb[1] + wb[3] + 1.4], { pressure: 0.7 });
      // The chart: four bars, the last one absurd, an arrow rocketing off the top.
      const base = wb[1] + wb[3] - 8, bx = wb[0] + 10;
      line.line([bx - 2, base], [bx + 54, base], { pressure: 0.8 });
      line.line([bx - 2, base], [bx - 2, wb[1] + 6], { pressure: 0.8 });
      const heights = [6, 9, 12, 31];
      heights.forEach((hh, i) => {
        const cx = bx + 4 + i * 13;
        const bar: Pt[] = [[cx, base], [cx, base - hh], [cx + 8, base - hh], [cx + 8, base]];
        line.stroke(bar, { smooth: false, pressure: 0.75 });
        shade.shade(bar, { value: i === 3 ? 0.62 : 0.42, angle: 70, broad: 1.6, soft: 0.3 });
        letter(soft, `Q${i + 1}`, [cx + 4, base + 3.6], { size: 2.2, pressure: 0.6 });
      });
      line.stroke([[bx + 2, base - 9], [bx + 16, base - 12], [bx + 30, base - 16], [bx + 44, base - 30], [bx + 52, base - 39]], { pressure: 0.85, width: 1.1 });
      line.stroke([[bx + 48.6, base - 38.6], [bx + 52.4, base - 39.4], [bx + 52.4, base - 35.6]], { smooth: false, pressure: 0.85 });
      letter(line, '+400%', [bx + 30, wb[1] + 8], { size: 3.2, pressure: 0.8 });
      // Window strip on the right with blinds.
      const win: Rect = [x0 + 160, y0 + 8, 34, 54];
      for (let i = 0; i < 12; i++) soft.line([win[0], win[1] + i * 4.6], [win[0] + win[2], win[1] + i * 4.6 + 0.4], { pressure: 0.45 });
      line.line([win[0], win[1] - 1], [win[0], win[1] + win[3]], { pressure: 0.7 });
    });
  });
  p.group('mags', () => {
    tonedThenLined(P0, (P) => {
      const head = magsHead(mags, P, 'sparkle', { body: true, look: [-0.5, -0.1] });
      p.behind([...head.front, [[x0 - 5, y0 + h - 9.6], [x0 + w + 5, y0 + h - 10.8], [x0 + w + 5, y0 + h + 5], [x0 - 5, y0 + h + 5]]], () => magsBody(mags, P, { right: { elbow: [-36, 30], wrist: [-58, 20], hand: 'point', handAngle: 112 }, left: ARMS.hip(1), cut: 140 }));
    });
    // The stomach.
    rumble(P0.line, mags.T([0, 64]), 12);
    letter(P0.ink, 'GRRRBLLMMM~', mags.T([66, 52]), { size: 3.6, pressure: 0.95, width: 1.2, tracking: 0.05 });
  });
  p.group('table', () => {
    const ty = y0 + h - 9;
    line.line([x0, ty], [x0 + w, ty - 1.2], { pressure: 0.9, width: 1.2 });
    shade.shade([[x0, ty + 0.8], [x0 + w, ty - 0.4], [x0 + w, y0 + h], [x0, y0 + h]], { value: 0.3, angle: 5, broad: 3, soft: 0.6 });
    // A coffee mug and a sheaf of papers on the table.
    const m: Pt = [x0 + 30, ty - 1];
    line.stroke([[m[0] - 4, m[1] - 9], [m[0] - 3.8, m[1] - 0.6], [m[0] + 3.8, m[1] - 0.6], [m[0] + 4, m[1] - 9]], { smooth: false, pressure: 0.8 });
    line.ellipse([m[0], m[1] - 9], 4, 1.1, { pressure: 0.7 });
    line.stroke([[m[0] + 4, m[1] - 7.4], [m[0] + 6.6, m[1] - 6.6], [m[0] + 6.4, m[1] - 3.6], [m[0] + 3.9, m[1] - 3.0]], { pressure: 0.7 });
    shade.shade([[m[0] + 0.6, m[1] - 8.4], [m[0] + 3.8, m[1] - 8.4], [m[0] + 3.7, m[1] - 0.8], [m[0] + 0.8, m[1] - 0.8]], { value: 0.45, angle: 85, broad: 1.4 });
    for (const k of [0, 1]) soft.stroke([[m[0] - 1 + k * 2, m[1] - 11], [m[0] - 0.2 + k * 2, m[1] - 13.6], [m[0] - 1.2 + k * 2, m[1] - 16]], { pressure: 0.4 });
    line.stroke([[x0 + 48, ty - 0.4], [x0 + 66, ty - 2.2], [x0 + 70, ty - 0.6]], { smooth: false, pressure: 0.6 });
  });
  });
  p.group('balloon', () => balloon(P0.line, "...AND THAT, TEAM,\nIS HOW Q3 GREW\n400 PERCENT!", [x0 + 97, y0 + 15], mags.T([-6, -26]), { size: 2.7, pad: 2.4, minRx: 24, minRy: 11 }));
}

// ---- Panel 2: close on her face. Something is in her pocket. ----
function panel2(p: Page, P0: Pens, [x0, y0, w, h]: Rect) {
  const mags = new Rig([x0 + 52, y0 + 40], 1.45, -4);
  const shade = p.pen({ pencil: '2B', pressure: 0.5 });
  // Speed-line burst behind her (sudden realisation), smudged.
  const KO = [keep("OOPS, HOLD ON\nY'ALL-", [x0 + 19, y0 + 10], { size: 2.4, pad: 2.2 }), keep('WAIT-\nSOMETHING IS IN\nMY "POCKET"', [x0 + 74, y0 + 13], { size: 2.4, pad: 2.2, minRx: 19.5, minRy: 10 })];
  p.behind(KO, () => {
  p.group('burst', () => {
    const c = mags.T([0, 6]);
    const pen = p.pen({ pencil: 'HB', pressure: 0.45, width: 0.8, taper: [0.2, 6], wobble: 0.05 });
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2 + Math.sin(i * 3.7) * 0.04;
      const r0 = 44 + Math.sin(i * 7.1) * 4;
      pen.line([c[0] + Math.cos(a) * 80, c[1] + Math.sin(a) * 80], [c[0] + Math.cos(a) * r0, c[1] + Math.sin(a) * r0]);
    }
  });
  p.group('mags', () => {
    tonedThenLined(P0, (P) => {
      const head = magsHead(mags, P, 'oops', { body: true, look: [0.4, 0.1] });
      p.behind(head.front, () => magsBody(mags, P, { right: ARMS.down(-1), left: { elbow: [27.4, 50], wrist: [17.4, 70], hand: 'open', handAngle: 34 }, cut: 60 }));
    });
    // Sweat drop.
    const d = mags.T([-14, -10]);
    P0.line.stroke([[d[0], d[1] - 3.2], [d[0] - 1.6, d[1] + 0.4], [d[0] - 0.9, d[1] + 1.6], [d[0] + 0.9, d[1] + 1.6], [d[0] + 1.6, d[1] + 0.4], [d[0], d[1] - 3.2]], { pressure: 0.75, taper: [0.2, 0.2] });
  });
  });
  p.group('balloons', () => {
    balloon(P0.line, "OOPS, HOLD ON\nY'ALL-", [x0 + 19, y0 + 10], mags.T([-10, -18]), { size: 2.4, pad: 2.2 });
    balloon(P0.line, 'WAIT-\nSOMETHING IS IN\nMY "POCKET"', [x0 + 74, y0 + 13], mags.T([14, -10]), { size: 2.4, pad: 2.2, minRx: 19.5, minRy: 10 });
  });
}

// ---- Panel 3: the bar, as she sees it. ----
async function panel3(p: Page, rect: Rect) {
  const cell = Number(process.env.CELL ?? 0.1);
  const ref = await barReference(rect, cell, process.env.LOG ? console.error : undefined);
  const [x0, y0, w] = rect;
  // Balloon from off panel; keep its interior paper-white.
  const bc: Pt = [x0 + 36, y0 + 12], brx = 26, bry = 8.4;
  const mask = Grid.over(rect[0], rect[1], rect[2], rect[3], cell).fill((x, y) => {
    const q = Math.hypot((x - bc[0]) / (brx + 1.2), (y - bc[1]) / (bry + 1.2));
    return Math.min(1, Math.max(0, (q - 1) * 30));
  });
  // Focus on the veins at the bare end.
  const [fu, fv, fw] = [-30, 17, -4];
  const fx = fu * Math.cos((152 * Math.PI) / 180) + fw * Math.sin((152 * Math.PI) / 180), fz = -fu * Math.sin((152 * Math.PI) / 180) + fw * Math.cos((152 * Math.PI) / 180);
  const focus = Math.hypot(CAMERA.pos[0] - fx, CAMERA.pos[1] - fv, CAMERA.pos[2] - fz);
  const shot = depthOfField(ref, focus, 1.4);
  const ids = ref.id.map((v, x, y) => (Math.abs(1 - focus / Math.max(1, ref.depth.at(x, y))) * 1.4 > 0.35 ? SOFT_ID : v));
  const target = shot.lum.map((l) => darknessOf(l / 1.0));
  p.group('render', () => toneMap(p, target, { ids, mask, highlight: 0.04, blend: { radius: 0.7, amount: 0.75 }, polish: { radius: 1.3, amount: 0.95, below: 0.85 }, fineness: 0.5, edgeBand: 0.4, lift: false, seed: 'p3', log: process.env.LOG ? console.error : undefined }));
  // The parody logo on the wrapper's label, lettered by hand onto the rendering.
  p.group('logo', () => {
    const a = project(rect, 18, 18.6, 0), b = project(rect, 50, 18.6, 0);
    let ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (Math.abs(ang) > Math.PI / 2) ang += Math.PI;
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 2.8];
    const pen = p.pen({ pencil: '6B', pressure: 0.95, width: 1.5, wobble: 0.02, tremor: 0.003, taper: [0.2, 0.3] });
    const r = new Rig(mid, 1, (ang * 180) / Math.PI);
    const txt = 'SNOCKERS';
    const sz = Math.min(6, Math.hypot(b[0] - a[0], b[1] - a[1]) / 7.5);
    // Lettering in the rig's frame: draw at origin then map each stroke.
    const tmp = p.pen({ pencil: '6B' });
    void tmp;
    letterRotated(pen, txt, r, sz);
  });
  p.group('balloon', () => balloon(p.pen('clean'), 'KEPT IT FOR WHEN\nI GET HUNGRY.', bc, [x0 + w + 6, y0 + 4], { size: 2.6, pad: 2.2, minRx: brx, minRy: bry, maxTail: 4.5, line: { pressure: 0.9 } }));
}

/** Letter a word along a rotated baseline (the wrapper is at an angle). */
function letterRotated(pen: Pen, text: string, r: Rig, size: number) {
  const scratch = new Page({ width: 400, height: 400, seed: 'logo' });
  const sp = scratch.pen(pen.defaults);
  letter(sp, text, [200, 200], { size, tracking: 0.2, condense: 1 });
  for (const op of scratch.ops) {
    if (op.kind !== 'stroke') continue;
    const pts: Pt[] = [];
    for (let i = 0; i < op.data.length; i += 4) pts.push(r.T([op.data[i] - 200, op.data[i + 1] - 200]));
    pen.stroke(pts, { smooth: false, taper: [0.2, 0.2] });
  }
}

/** The bar as a cartoon prop: a chunky slab, the wrapper peeled back, veins on the bare end. */
function cartoonBar(p: Page, P: Pens, r: Rig) {
  const { ink, line, fine, soft, shade } = P;
  // Local: bar from x -20 (bare end) to 20 (wrapped end), 11 tall, seen slightly from above.
  const body: Pt[] = [[-20, -4.2], [-19, -5.6], [12, -5.6], [12, 5.4], [-19, 5.4], [-20.6, 4.0], [-21, 0]];
  r.shade(shade, [[-20, -4], [4, -5.4], [4, 5.4], [-20, 5.0]], { value: 0.7, angle: 20, broad: 1.6, soft: 0.4 });
  r.stroke(ink, [[4, -5.6], [-19, -5.6], [-20.6, -4.4], [-21, 0], [-20.6, 4.2], [-19, 5.4], [4, 5.4]], { smooth: true });
  // Top face edge.
  r.stroke(fine, [[-19.6, -3.4], [3.8, -3.6]], { pressure: 0.55 });
  // Veins: bulging wiggly cords with highlights lifted on top.
  const veins: Pt[][] = [
    [[-19, -1.0], [-14, -2.2], [-9, -0.6], [-4, -1.8], [1.8, -0.8]],
    [[-18, 2.6], [-13, 1.4], [-8, 3.0], [-3, 1.8], [1.6, 2.8]],
    [[-11, -0.4], [-9.6, 1.0], [-8.6, 2.6]],
    [[-4, -1.8], [-2.4, 0.4], [-3.0, 1.8]],
  ];
  veins.forEach((v, i) => {
    const k = i < 2 ? 1 : 0.7;
    // Shadow under each cord, the cord's lower edge, then a highlight lifted along its top.
    r.stroke(shade, v.map(([x, y]): Pt => [x, y + 0.7 * k]), { pencil: '4B', side: 1, width: 3 * k, pressure: 0.5 });
    r.stroke(line, v.map(([x, y]): Pt => [x, y + 0.45 * k]), { pressure: 0.85, width: 1.1 });
    r.stroke(fine, v.map(([x, y]): Pt => [x, y - 0.5 * k]), { pressure: 0.5 });
    r.erase(shade, v, { radius: 0.32 * k * r.scale, amount: 0.95 });
  });
  // Wrapper: crinkled, peeled back in jagged flaps at x ~ 4.
  const wrap: Pt[] = [[4, -6.6], [7, -6.0], [20, -5.8], [21.2, -6.8], [22.0, 6.8], [20, 6.0], [7, 6.2], [3.2, 7.2], [5.2, 4.0], [2.8, 2.0], [5.0, -0.6], [2.6, -3.4], [5.4, -4.8]];
  r.shade(shade, wrap, { value: 0.58, angle: 70, broad: 1.6, soft: 0.3 });
  r.stroke(ink, [...wrap, wrap[0]], { smooth: false, taper: [0.3, 0.3] });
  // Crinkles and the crimped end.
  for (const [a, b] of [[[9, -5.6], [10.4, -2]], [[15, 5.8], [16, 2.2]], [[12, -5.4], [13.6, -4]]] as [Pt, Pt][]) r.line(soft, a, b, { pressure: 0.6 });
  for (let i = 0; i < 6; i++) r.line(fine, [21.0 + i * 0.2, -6 + i * 2.2], [22.4 + i * 0.2, -5.6 + i * 2.2], { pressure: 0.6 });
  // Label lozenge with the parody name.
  const lab: Pt[] = ellipsePts([13, 0], 6.6, 3.4, 0, 28);
  r.eraseArea(shade, lab, { radius: 0.5 * r.scale, amount: 0.95 });
  r.stroke(line, [...lab, lab[0]], { smooth: false, pressure: 0.8 });
  letterRotated(line, 'SNOCKERS', r.sub([13, 0], 1, 0), 1.6);
  // Sheen streaks on the wrapper.
  r.erase(shade, [[8, -4.6], [18, -4.8]], { radius: 0.4 * r.scale, amount: 0.7 });
  void body;
  return r.map([[-21.4, -6], [22.6, -7.2], [22.6, 7.2], [-21.4, 6]]);
}

// ---- Panel 4: the bar, presented with pride. ----
function panel4(p: Page, P0: Pens, [x0, y0, w, h]: Rect) {
  const mags = new Rig([x0 + 98, y0 + 26], 1.08, 3);
  const shade = p.pen({ pencil: '2B', pressure: 0.5 });
  // Sparkle background: soft radial tone with lifted star glints (a proud "ta-da").
  const KO = [keep("LOOK AT THOSE VEINS.\nNOW THAT'S A\nHARD-WORKING BAR.", [x0 + 34, y0 + 15], { size: 2.5, pad: 2.2, minRy: 10 }), keep('HAHA, JUST\nKIDDING!', [x0 + 160, y0 + 14], { size: 2.5, pad: 4.5 }), keep('...MEETING\nADJOURNED.', [x0 + 168, y0 + 46], { size: 2.2 })];
  p.behind(KO, () => {
  p.group('bg', () => {
    for (const [sx, sy, k] of [[x0 + 30, y0 + 40, 2.4], [x0 + 150, y0 + 48, 1.8], [x0 + 14, y0 + 52, 1.4]] as [number, number, number][]) {
      const star: Pt[] = [[sx, sy - 3 * k], [sx + 0.6 * k, sy - 0.6 * k], [sx + 3 * k, sy], [sx + 0.6 * k, sy + 0.6 * k], [sx, sy + 3 * k], [sx - 0.6 * k, sy + 0.6 * k], [sx - 3 * k, sy], [sx - 0.6 * k, sy - 0.6 * k]];
      P0.fine.stroke([...star, star[0]], { smooth: false, pressure: 0.6 });
    }
  });
  p.group('mags', () => {
    const grip = { elbow: [-32, 44] as Pt, wrist: [-29, 22] as Pt, hand: 'grip' as const, handAngle: 176 };
    // Where her arm and fist will be (a dry run with muted pens), so the bar can go behind them.
    const scratch = new Page({ width: 1, height: 1 });
    const mute = (pen: Pen) => new Pen(scratch, pen.defaults);
    const dry: Pens = { page: scratch, ink: mute(P0.ink), line: mute(P0.line), fine: mute(P0.fine), hair: mute(P0.hair), soft: mute(P0.soft), heavy: mute(P0.heavy), fill: mute(P0.fill), shade: mute(P0.shade) };
    const arms = magsBody(mags, dry, { right: grip, left: ARMS.hip(1), cut: 70 }).arms;
    // The bar in her fist: wrapped end in the hand, the veiny end up beside her face.
    p.group('bar', () => p.behind([arms[0]], () => cartoonBar(p, P0, mags.sub([-31, 4], 0.9, 112))));
    tonedThenLined(P0, (P) => {
      const head = magsHead(mags, P, 'derp', { body: true, look: [-0.4, 0] });
      p.behind(head.front, () => magsBody(mags, P, { right: grip, left: ARMS.hip(1), cut: 70 }));
    });
  });
  });
  p.group('balloons', () => {
    balloon(P0.line, "LOOK AT THOSE VEINS.\nNOW THAT'S A\nHARD-WORKING BAR.", [x0 + 34, y0 + 15], mags.T([-24, -6]), { size: 2.5, pad: 2.2, minRy: 10 });
    cloud(P0.line, 'HAHA, JUST\nKIDDING!', [x0 + 160, y0 + 14], mags.T([18, -14]), { size: 2.5 });
    balloon(P0.fine, '...MEETING\nADJOURNED.', [x0 + 168, y0 + 46], [x0 + w + 6, y0 + 52], { size: 2.2 });
  });
}
