// Build a single portable file for campus reviews. The normal web build retains
// its lazy-loaded room bundle. Pack the three campus assets and inline both small gate textures.
import { build } from 'vite';
import { gzipSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => readFileSync(resolve(root, file), 'utf8');
const bundled = await build({
  root,
  configFile: false,
  publicDir: false,
  base: './',
  build: {
    target: 'es2020',
    assetsInlineLimit: 256 * 1024,
    write: false,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      input: resolve(root, 'src/main.ts'),
      output: { inlineDynamicImports: true, format: 'iife', name: 'VJITverseLocal' },
    },
  },
});
const files = bundled.output;
const js = files.find((f) => f.type === 'chunk' && f.isEntry)?.code;
const css = files.find((f) => f.fileName.endsWith('.css'))?.source;
if (!js || !css || files.length !== 2) throw new Error('Expected one script and one stylesheet.');
const model = gzipSync(readFileSync(resolve(root, 'public/campus/VJITverse-Miniature.glb'))).toString('base64');
const assets = {
  register: read('public/campus/r05.json'),
  overrides: read('public/campus/overrides.json'),
};
const bootstrap = `
/*! Three.js
${read('node_modules/three/LICENSE')}
*/
(async () => {
  if (!('DecompressionStream' in globalThis)) {
    throw new Error('Open this file in a recent version of Chrome, Edge, Firefox or Safari.');
  }
  const data = atob('${model}');
  const packed = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i++) packed[i] = data.charCodeAt(i);
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const json = text => URL.createObjectURL(new Blob([text], {type:'application/json'}));
  const files = ${JSON.stringify(assets)};
  window.__vjitLocalAssets = {
    glb: URL.createObjectURL(await new Response(stream).blob()),
    register: json(files.register), overrides: json(files.overrides),
  };
  ${js}
})().catch(error => { document.getElementById('app').textContent = error.message; });
`;
const entry = '<script type="module" src="/src/main.ts"></script>';
const template = read('index.html');
if (!template.includes(entry)) throw new Error('No entry point found.');
const html = template
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace(entry, () => '<script>' + bootstrap.replace(/<\/script/gi, '<\\/script') + '</script>');
const destination = resolve(root, 'build/VJITverse.html');
mkdirSync(dirname(destination), { recursive: true });
writeFileSync(destination, html);
console.log('Wrote', destination);
