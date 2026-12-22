// Builds the browser code: hashed CSS, JavaScript and fonts in dist/client, plus the manifest the Worker imports.
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build, transform } from 'esbuild';

const root = new URL('..', import.meta.url).pathname;
const out = `${root}dist/client`;
const fonts = {
  'newsreader.woff2': '@fontsource-variable/newsreader/files/newsreader-latin-opsz-normal.woff2',
  'newsreader-italic.woff2': '@fontsource-variable/newsreader/files/newsreader-latin-opsz-italic.woff2',
  'instrument-sans.woff2': '@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2',
  'plex-mono.woff2': '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2',
};
const hash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 10);
const emit = async (name, data) => {
  const dot = name.lastIndexOf('.');
  const path = `/assets/${name.slice(0, dot)}.${hash(data)}${name.slice(dot)}`;
  await writeFile(out + path, data);
  return path;
};

await rm(out, { recursive: true, force: true });
await mkdir(`${out}/assets`, { recursive: true });
await cp(`${root}client/static`, out, { recursive: true });

const urls = {};
for (const [name, from] of Object.entries(fonts)) urls[name] = await emit(name, await readFile(`${root}node_modules/${from}`));

// Split bars use one class per whole percentage, which keeps inline styles out of the page and the CSP strict.
const widths = Array.from({ length: 101 }, (_, i) => `.w-${i}{--w:${i}%}`).join('');
let css = (await readFile(`${root}client/styles/app.css`, 'utf8')) + widths;
for (const [name, url] of Object.entries(urls)) css = css.replaceAll(`url("${name}")`, `url("${url}")`);
css = (await transform(css, { loader: 'css', minify: true, target: ['chrome111', 'safari16.4', 'firefox115'] })).code;

const scripts = await build({
  entryPoints: { app: `${root}client/app.ts`, auth: `${root}client/auth.ts`, composer: `${root}client/composer.tsx` },
  bundle: true,
  minify: true,
  format: 'esm',
  target: ['chrome111', 'safari16.4', 'firefox115'],
  write: false,
  outdir: out,
  define: { 'process.env.NODE_ENV': '"production"' },
  logLevel: 'warning',
});
const js = {};
for (const file of scripts.outputFiles) {
  const name = file.path.split('/').at(-1);
  js[name] = await emit(name, file.contents);
}

const manifest = { css: await emit('app.css', css), app: js['app.js'], auth: js['auth.js'], composer: js['composer.js'], serif: urls['newsreader.woff2'] };
await mkdir(`${root}src/generated`, { recursive: true });
const text = `// Written by scripts/build.mjs. Do not edit.\nexport const assets = ${JSON.stringify(manifest, null, 2)} as const;\n`;
const target = `${root}src/generated/assets.ts`;
// Left alone when nothing has changed, so that \`wrangler dev\` does not rebuild in a loop.
if ((await readFile(target, 'utf8').catch(() => '')) !== text) await writeFile(target, text);
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
console.log(`Built css ${kb(css.length)}, ${scripts.outputFiles.map((f) => `${f.path.split('/').at(-1)} ${kb(f.contents.length)}`).join(', ')}`);
