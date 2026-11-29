# ink-art

A scriptable graphite-pencil renderer. Drawings are TypeScript that calls a stroke SDK; the
renderer simulates paper tooth, graphite deposition, blending, erasing and sheen, and can render
any crop of a page at any DPI so previews stay small.

## Quick start

```sh
npm install
npm run ink -- info   scenes/demo-panel.ts                          # groups + bboxes (JSON)
npm run ink -- render scenes/demo-panel.ts --fit 900 --grid 10 --finish flat   # overview with mm grid
npm run ink -- render scenes/demo-panel.ts --group kid/face --dpi 600           # crop to a group
npm run ink -- render scenes/demo-panel.ts --region 24,34,26,16 --dpi 1200 --finish photo
npm run ink -- render scenes/demo-panel.ts --dpi 600 --finish photo --out out/final.png
```

## Model

- Units are millimetres, origin top-left. A `Page` has a size and a paper (`sketchbook`, `bristol`, `coldpress`).
- Drawing is an ordered list of ops: strokes, stump blends and eraser passes. Order matters, like real pencil.
- Every op belongs to a group (`page.group('kid', () => ...)`, nested as `kid/face`). Groups can be
  listed, rendered alone (`--only`), hidden (`--hide`) or used as a crop (`--group`).
- All randomness is seeded, and paper is position-based, so a crop renders exactly the same pixels as the full page.

## SDK

```ts
import { type Page } from '../src/index.ts';
export const page = { width: 120, height: 90, paper: 'sketchbook' } as const;
export default function (p: Page) {
  const pen = p.pen('sketch');               // styles: sketch, clean, construct, studio, or your own options
  pen.stroke([[10, 10], [30, 5], [50, 12]]);  // spline through points
  pen.line(a, b).curve(a, ctrl, b).ellipse(c, rx, ry).poly(pts);
  pen.hatch(poly, { angle: 45, spacing: 0.8 });
  pen.crosshatch(poly, { layers: 2 });
  pen.tone(poly, { value: 0.7 });             // even studio shading: hatch + cross + blend
  pen.blend(poly); pen.blendPath(path);       // blending stump
  pen.erase(path); pen.eraseArea(poly);       // kneaded eraser (lifts peaks first)
  pen.bubble(center, rx, ry, tailTip);        // speech bubble outline

  // Tools that change the paper itself
  pen.scrub(from, to, { n: 5, eraser: 'rubber' });  // n round trips; rubber smears + roughs the paper
  pen.scrubArea(poly, { eraser: 'vinyl' });         // erasers: kneaded | rubber | vinyl
  pen.dab(point, { radius: 3 });              // kneaded eraser pressed straight down
  pen.smudge(path, { radius: 2.5 });          // fingertip drags graphite along the path
  pen.indent(path);                           // stylus groove: later shading skips it (white line)
  pen.stroke(pts, { dent: 0.8 });             // heavy hard-lead stroke that also grooves the paper
  p.pen({ wear: 0.25 }) ... pen.sharpen();    // lead dulls as you draw; sharpen resets

  p.mark('linework');                         // name a point in the history
}
```

Stroke options: `pencil` (4H..8B), `pressure` (number, [start,end] or fn), `width`, `taper`,
`wobble`, `tremor`, `overshoot`, `passes`, `spread`, `flutter`, `smooth`, `seed`.

Render options: `dpi` or `fit`, `region`, `finish` (`flat` | `scan` | `photo`), `at`, `only`,
`hide`, `grid`, `sheen`, `light`.

## Lettering, rigs and occlusion

```ts
import { balloon, letter, Rig } from '../src/index.ts';
letter(pen, 'THE MISSING TILE', [8, 12], { size: 4.6, align: 'left' }); // single-stroke hand lettering
balloon(pen, "HOLD ON...\nI'M ONE TILE SHORT.", [40, 30], [60, 50]); // sized to its text, stubby tail
const head = new Rig([60, 80], 1.9);         // draw a character in its own units, placed/scaled on the page
head.stroke(pen, [[-9, 0], [0, 12], [9, 0]]);
p.behind([silhouette], () => ...);           // strokes stop behind a foreground shape
p.within(panelRect, () => ...);              // strokes stop at the panel frame
```

## Studio rendering (photoreal graphite)

High-fidelity panels are drawn from a lit 3D reference, the way a realist works from a photo:

1. Model the subject as a signed distance field (`src/studio/sdf.ts`: primitives, soft shadows,
   AO, one reflection bounce, `depthOfField`). `cachedSdf` in `src/studio/sdf-node.ts` renders it on
   every core and caches it in `out/cache` (see `scenes/comic-01/still-life.ts`).
2. Turn luminance into a darkness target (`darknessOf`, 0 = paper, 1 = darkest graphite).
3. `toneMap(page, target, opts)` draws it with real strokes: 2H to 8B hatching layers at different
   angles (pressure follows the map, the pencil lifts at object edges), stump blending kept off the
   edges, an optional `polish` pass for light passages, then a look at the drawing and a correction
   layer. A measured response curve for the paper and layer stack pre-distorts the target, so the
   first pass lands within a couple of percent. `mask` keeps areas (speech balloons) paper-white.

Render with `--ss 2` (or 3) to supersample: fine hatching averages into tone instead of moire.

## 3D scenes (src/scene)

A panel can be drawn from a 3D scene instead of by hand. The scene is modelled once; a camera
frames the panel; lines come out of the geometry; the pencil harness draws them.

```
scene (plain data)  ->  resolve(camera, detail)  ->  G-buffer (part id, depth, normal per sample)
                    ->  lines (contours, creases, set boundaries) + projected curves, labels, accents
                    ->  inkView(page): accents (tone) first, then lines, then curves and lettering
```

- **Scene data.** `group`, `solid(name, sdf, { set })`, `curve`, `decal` (2D curves cast onto a
  surface: eyes, mouths), `label`, `anchor` (balloon tails), `accent` (a named patch of tone) and
  `pick` (alternatives by detail). Shapes are SDF trees (`sphere`, `ellipsoid`, `box`, `cone`,
  `tube`, `star`, `blend`, `carve`, `inter`, `offset`, ...) compiled to JS for the CPU and GLSL for the preview.
- **Line sets.** A line is drawn where depth jumps, where a surface creases, or where two line sets
  meet (dress against skin). Smoothly blended surfaces in one set draw no seam. Sets named
  `family:part` (fingers) draw lines between each other but join into one stroke.
- **Detail.** `L = panel detail + bias + log2(page mm per cm at the node / 0.7)`. Nodes carry
  `lod` (least detail drawn at) and `pick` chooses variants, so detail follows how big something
  lands on the page, the same in every panel.
- **Spot blacks.** `solid(..., { fill: 0.9 })` fills what is seen of a solid flat with soft lead
  (pupils, lash wings, brows, the inside of a mouth). Mags' face (`scenes/king-size-3d/face.ts`)
  is modelled this way: eyes set into sockets under lids, irises and pupils cut from the eyeball.
- **Fine detail.** `resolveTo(cm, subtree)` gives a subtree a finer G-buffer over just its screen
  box, so a small face resolves without sampling the whole panel finely.
- **Effects** are functions from tree to tree: `edit`, `replace`, `attach`, `compose`. See
  `scenes/king-size-3d/effects.ts` (`starstruck`: star irises and drool; galaxies close up).
- **Accents.** Tone is never automatic. An accent names where; the G-buffer decides how (darker
  where the surface turns from the light or sinks into a fold, shine lifted out with the eraser).
  `InkStyle.accentBudget` (default 2) throws if a panel spends more.

```sh
npm run ink -- render scenes/king-size-3d/panel.ts --dpi 400 --ss 2      # the panel
DETAIL=2 EFFECT=starstruck npm run ink -- render scenes/king-size-3d/panel.ts
npm run ink -- render scenes/king-size-3d/starstruck.ts --dpi 300         # one effect, two cameras
npx tsx scenes/king-size-3d/build-preview.ts out/panel.png out/king-size-scene.html   # live WebGL preview
```

## History

The op list is the history: small, exact and diffable in git. `at` renders the drawing as it
was at a mark, a group (the state just after it) or an op count. `Timeline` scrubs through
history for one region, keeping keyframes every N ops (16-bit quantised, byte-planed, deflated
in Node), so a jump replays at most N ops and stepping forward replays only the gap.

```sh
npm run ink -- render  scenes/doodle-sheet.ts --at lifted
npm run ink -- history scenes/doodle-sheet.ts --marks --group shocked   # one frame per mark
npm run ink -- history scenes/eraser-lab.ts --frames 8 --region 0,0,80,50
npm run ink -- diff    scenes/eraser-lab.ts --from shaded --to erased   # changes in red
```

From a script: `import { Page, render } from './src/index.ts'` (browser-safe) or
`import { renderToFile } from './src/node.ts'` (writes PNG with DPI metadata).

## Layout

- `src/core` seeded noise and geometry
- `src/sdk` page, pens, pencils, papers
- `src/render` the CPU renderer (tiled; works in Node and the browser)
- `src/node` CLI and PNG output
- `scenes/` drawings
