// Browser entry for the live scene preview (bundled into one HTML file by build-preview.ts).
import { Orbit, mountViewer } from '../../src/scene/viewer.ts';
import { CAMERA, PANEL, scene } from './scene.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const detail = $<HTMLInputElement>('detail');
const effect = $<HTMLSelectElement>('effect');
let orbit = Orbit.from(CAMERA);

const CLOSE = { ...CAMERA, pos: [38, 162, 64] as const, target: [26.5, 160.5, 4] as const, fov: 30 };
let viewer: ReturnType<typeof mountViewer>;

try {
  viewer = mountViewer(canvas, orbit, {
    build: () => scene(effect.value || undefined),
    panelHeight: PANEL[3],
    detail: () => Number(detail.value),
    onResolve: (r) => {
      const head = Object.entries(r.detailAt).find(([k]) => k.endsWith('/mags-head'));
      $('lod').textContent = head ? head[1].toFixed(2) : 'n/a';
      const eyes = r.curves.some((c) => c.path.includes('galaxy')) || r.accents.some((a) => a.path.includes('galaxy')) ? 'galaxies' : r.curves.some((c) => c.path.includes('star-eye')) ? 'cartoon stars' : 'open eyes';
      $('eyes').textContent = eyes;
      $('parts').textContent = String(r.parts.length);
      $('curves').textContent = String(r.curves.length);
      $('accents').textContent = r.accents.map((a) => a.path.split('/').pop()).join(', ') || 'none';
      $('detail-out').textContent = Number(detail.value).toFixed(1);
    },
  });
} catch (e) {
  $('error').hidden = false;
  $('error').textContent = String(e instanceof Error ? e.message : e);
}

const setCam = (c: typeof CAMERA) => { const o = Orbit.from(c); Object.assign(orbit, o); viewer?.rebuild(); };
$('cam-panel').addEventListener('click', () => setCam(CAMERA));
$('cam-close').addEventListener('click', () => setCam(CLOSE));
detail.addEventListener('input', () => viewer?.rebuild());
effect.addEventListener('change', () => viewer?.rebuild());
for (const b of document.querySelectorAll<HTMLButtonElement>('[data-tab]')) {
  b.addEventListener('click', () => {
    const tab = b.dataset.tab!;
    for (const x of document.querySelectorAll<HTMLElement>('[data-tab]')) x.setAttribute('aria-pressed', String(x === b));
    $('pane-scene').hidden = tab !== 'scene';
    $('pane-pencil').hidden = tab !== 'pencil';
    if (tab === 'scene') viewer?.changed();
  });
}
