// One effect, two cameras. `starstruck` swaps Mags' eyes and mouth; the detail rule picks which
// eyes get drawn. Medium shot: she lands small enough on the page for cartoon stars. Close-up:
// her head reaches detail 2.4 and the stars become galaxies (tone, with stars lifted out).
//
//   npm run ink -- render scenes/king-size-3d/starstruck.ts --dpi 300
import { Page, type Pt } from '../../src/index.ts';
import type { Camera } from '../../src/scene/camera.ts';
import { ANIME, inkView } from '../../src/scene/ink.ts';
import { shoot } from '../../src/scene/shoot.ts';
import { scene } from './scene.ts';

export const page = { width: 206, height: 100, paper: 'hotpress', seed: 'starstruck' } as const;
const A: [number, number, number, number] = [8, 8, 93, 84];
const B: [number, number, number, number] = [105, 8, 93, 84];
export const MEDIUM: Camera = { pos: [16, 150, 172], target: [24, 146, 0], fov: 30, rect: A };
export const CLOSE: Camera = { pos: [38, 162, 60], target: [26.5, 160.5, 4], fov: 30, rect: B };

export default async function (p: Page) {
  const s = scene('starstruck');
  for (const [name, cam] of [['medium', MEDIUM], ['close', CLOSE]] as const) {
    const v = await shoot(s, cam, { detail: 1, log: (m) => console.error(name, m) });
    const [x, y, w, h] = cam.rect;
    const frame: Pt[] = [[x + 0.3, y + 0.3], [x + w - 0.3, y + 0.3], [x + w - 0.3, y + h - 0.3], [x + 0.3, y + h - 0.3]];
    // The close-up spends three accents: two galaxies and the glisten. A deliberate budget, not a default.
    p.group(name, () => p.within(frame, () => inkView(p, v, { ...ANIME, accentBudget: name === 'close' ? 3 : 2 })));
    const pen = p.pen({ pencil: '2B', pressure: 0.9, width: 1.15, wobble: 0.04, tremor: 0.004, taper: [0.4, 0.6], passes: 1 });
    pen.line([x - 0.6, y], [x + w + 0.3, y]); pen.line([x + w, y - 0.4], [x + w, y + h + 0.6]);
    pen.line([x + w + 0.3, y + h], [x - 0.5, y + h]); pen.line([x, y + h + 0.3], [x, y - 0.6]);
  }
}
