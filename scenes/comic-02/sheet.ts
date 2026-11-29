// Character sheet for the comic 02 Mags: expressions, and the full outfit in a few poses.
import { type Page, Rig, letter } from '../../src/index.ts';
import { ARMS, animePens, magsBody, magsHead, tonedThenLined, type Expr } from './mags.ts';

export const page = { width: 250, height: 250, paper: 'hotpress', seed: 'mags-sheet' } as const;

export default function (p: Page) {
  const P0 = animePens(p);
  const exprs: Expr[] = ['derp', 'oops', 'sparkle', 'smug', 'proud'];
  exprs.forEach((e, i) => p.group(e, () => {
    tonedThenLined(P0, (P) => magsHead(new Rig([27 + i * 49, 30], 1.0), P, e));
    letter(p.pen('clean'), e.toUpperCase(), [27 + i * 49, 66], { size: 2.6 });
  }));
  const poses = [
    { right: ARMS.down(-1), left: ARMS.down(1), e: 'derp' as Expr },
    { right: ARMS.point(-1), left: ARMS.hip(1), e: 'sparkle' as Expr },
    { right: ARMS.down(-1), left: ARMS.pat(1), e: 'oops' as Expr },
  ];
  poses.forEach((ps, i) => p.group(`body${i}`, () => {
    const r = new Rig([45 + i * 80, 100], 1.15);
    tonedThenLined(P0, (P) => {
      const head = magsHead(r, P, ps.e, { body: true });
      p.behind(head.front, () => magsBody(r, P, { right: ps.right, left: ps.left, cut: 122 }));
    });
  }));
}
