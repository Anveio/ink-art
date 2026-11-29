// Bundle the live preview into one self-contained HTML file.
//   npx tsx scenes/king-size-3d/build-preview.ts <panel.png> <out.html>
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

const [png, out = 'out/king-size-scene.html'] = process.argv.slice(2);
const js = await build({ entryPoints: [new URL('./preview-app.ts', import.meta.url).pathname], bundle: true, format: 'iife', minify: true, write: false, target: 'es2022' });
const app = js.outputFiles[0].text.replace(/<\/script/g, '<\\/script');
const tpl = readFileSync(new URL('./preview.html', import.meta.url), 'utf8');
const img = png ? `data:image/png;base64,${readFileSync(png).toString('base64')}` : '';
writeFileSync(out, tpl.replace('__APP__', () => app).replace('__PANEL__', img));
console.log(`${out} ${(readFileSync(out).length / 1024).toFixed(0)} KiB`);
