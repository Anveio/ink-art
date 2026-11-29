// King Size, panel 1, rebuilt on a 3D scene: the boardroom and Mags are modelled once, the camera
// frames the panel, and the pencil draws what the projection says, at the panel's detail level.
//
//   npm run ink -- render scenes/king-size-3d/panel.ts --dpi 300
//   DETAIL=2 npm run ink -- render ...      more detail everywhere
//   EFFECT=starstruck npm run ink -- ...    apply an effect to Mags before drawing
import { Page, type Pt, balloon, balloonSize, ellipsePts, letter } from '../../src/index.ts';
import { writeImage } from '../../src/node.ts';
import { ANIME, inkView } from '../../src/scene/ink.ts';
import { previewImage } from '../../src/scene/preview-png.ts';
import { shoot } from '../../src/scene/shoot.ts';
import { CAMERA, PANEL, scene } from './scene.ts';

export const page = { width: 206, height: 104, paper: 'hotpress', seed: 'king-size-3d' } as const;
export { CAMERA, PANEL, scene };

export default async function (p: Page) {
  const detail = Number(process.env.DETAIL ?? 1);
  const v = await shoot(scene(process.env.EFFECT), CAMERA, { detail, log: (s) => console.error(s) });
  writeImage(previewImage(v, 1), 'out/king-size-3d.preview.png');
  const [x, y, w, h] = PANEL;
  const frame: Pt[] = [[x + 0.3, y + 0.3], [x + w - 0.3, y + 0.3], [x + w - 0.3, y + h - 0.3], [x + 0.3, y + h - 0.3]];
  const say = "...AND THAT, TEAM,\nIS HOW Q3 GREW\n400 PERCENT!";
  const sayAt: Pt = [x + 86, y + 13];
  const sayO = { size: 2.7, pad: 2.4, minRx: 24, minRy: 11 };
  const { rx, ry } = balloonSize(say, sayO);
  const keepOut = [ellipsePts(sayAt, rx + 1.2, ry + 1.2, 0, 48)];
  p.group('art', () => p.within(frame, () => p.behind(keepOut, () => inkView(p, v, ANIME))));
  p.group('lettering', () => {
    const pen = p.pen('clean');
    balloon(pen, say, sayAt, v.proj.anchors.speech, sayO);
    const s = v.proj.anchors.stomach;
    letter(pen, 'GRRRBLLMMM~', [s[0] + 34, s[1] + 6], { size: 3.4, pressure: 0.9, width: 1.15 });
  });
  p.group('border', () => border(p, PANEL));
}

/** Hand-ruled panel border. */
function border(p: Page, [x, y, w, h]: [number, number, number, number]) {
  const pen = p.pen({ pencil: '2B', pressure: 0.9, width: 1.15, wobble: 0.04, tremor: 0.004, taper: [0.4, 0.6], passes: 1, flutter: 0.05 });
  const o = 0.7;
  pen.line([x - o, y], [x + w + o * 0.4, y + 0.05]);
  pen.line([x + w, y - o * 0.5], [x + w - 0.05, y + h + o]);
  pen.line([x + w + o * 0.3, y + h], [x - o * 0.6, y + h - 0.05]);
  pen.line([x, y + h + o * 0.4], [x + 0.05, y - o * 0.8]);
}
