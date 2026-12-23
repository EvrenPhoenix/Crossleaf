// Copyright © 2026 Evren Phoenix (EvrenPhoenix). All Rights Reserved. See LICENSE.
// Builds the browser code: hashed CSS, JavaScript and fonts in dist/client, plus the manifest the Worker imports.
import { createHash } from 'node:crypto';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { build, transform } from 'esbuild';
import { MARK } from '../src/lib/mark.ts';

const root = new URL('..', import.meta.url).pathname;
const out = `${root}dist/client`;
const fonts = {
  'source-serif.woff2': '@fontsource-variable/source-serif-4/files/source-serif-4-latin-opsz-normal.woff2',
  'source-serif-italic.woff2': '@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-italic.woff2',
  'schibsted.woff2': '@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2',
};
const sheets = ['tokens', 'base', 'parts', 'screens', 'motion'];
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

// The favicon is the same mark as the one in the header, in the same two inks.
const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><style>.a{fill:#8e7138}.b{fill:#171614}@media(prefers-color-scheme:dark){.a{fill:#c6a969}.b{fill:#eae6df}}</style><path class="a" d="${MARK.leaf}"/><path class="b" d="${MARK.stem}"/></svg>`;
await writeFile(`${out}/favicon.svg`, mark);

const urls = {};
for (const [name, from] of Object.entries(fonts)) urls[name] = await emit(name, await readFile(`${root}node_modules/${from}`));

// Split bars use one class per whole percentage, which keeps inline styles out of the page and the CSP strict.
const widths = Array.from({ length: 101 }, (_, i) => `.w-${i}{--w:${i / 100}}`).join('');
let css = (await Promise.all(sheets.map((name) => readFile(`${root}client/styles/${name}.css`, 'utf8')))).join('\n') + widths;
// Ink is written once in the stylesheet, and given again here to readers whose system is dark.
css = css.replace(/:root\[data-theme='ink'\] (\{[^}]*\})/, (block, values) => `${block}\n@media (prefers-color-scheme: dark) { :root[data-theme='auto'] ${values} }`);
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

const manifest = { css: await emit('app.css', css), app: js['app.js'], auth: js['auth.js'], composer: js['composer.js'], serif: urls['source-serif.woff2'], sans: urls['schibsted.woff2'] };
await mkdir(`${root}src/generated`, { recursive: true });
const text = `// Written by scripts/build.mjs. Do not edit.\nexport const assets = ${JSON.stringify(manifest, null, 2)} as const;\n`;
const target = `${root}src/generated/assets.ts`;
// Left alone when nothing has changed, so that \`wrangler dev\` does not rebuild in a loop.
if ((await readFile(target, 'utf8').catch(() => '')) !== text) await writeFile(target, text);
const kb = (n) => `${(n / 1024).toFixed(1)} kB`;
console.log(`Built css ${kb(css.length)}, ${scripts.outputFiles.map((f) => `${f.path.split('/').at(-1)} ${kb(f.contents.length)}`).join(', ')}`);
