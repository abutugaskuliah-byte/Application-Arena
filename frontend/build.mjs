// Build frontend dengan esbuild. Tanpa framework, tanpa runtime tambahan.
import * as esbuild from 'esbuild';
import { cp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const dev = process.argv.includes('--dev');
const watch = process.argv.includes('--watch');
const root = path.dirname(new URL(import.meta.url).pathname);
const outDir = path.resolve(root, '../backend/app/static_frontend');

/** @type {import('esbuild').BuildOptions} */
const shared = {
  bundle: true,
  minify: !dev,
  sourcemap: dev ? 'inline' : false,
  target: ['es2020'],
  legalComments: 'none',
  external: ['/assets/fonts/*'],
  logLevel: 'info',
};

const tasks = [
  {
    ...shared,
    entryPoints: [path.join(root, 'src/main.ts')],
    outfile: path.join(outDir, 'assets/app.js'),
    format: 'esm',
  },
  {
    ...shared,
    entryPoints: [path.join(root, 'src/admin/main.ts')],
    outfile: path.join(outDir, 'assets/admin.js'),
    format: 'esm',
  },
  {
    ...shared,
    entryPoints: [path.join(root, 'src/workers/gif.worker.ts')],
    outfile: path.join(outDir, 'assets/gif-worker.js'),
    format: 'iife',
  },
  {
    ...shared,
    entryPoints: [path.join(root, 'src/styles/main.css')],
    outfile: path.join(outDir, 'assets/app.css'),
  },
  {
    ...shared,
    entryPoints: [path.join(root, 'src/styles/admin.css')],
    outfile: path.join(outDir, 'assets/admin.css'),
  },
];

/** Font di-host sendiri. Tanpa CDN, jadi tetap tampil saat offline/preview. */
const FONTS = [
  ['@fontsource/caveat/files/caveat-latin-600-normal.woff2', 'caveat-600.woff2'],
  ['@fontsource/nunito/files/nunito-latin-400-normal.woff2', 'nunito-400.woff2'],
  ['@fontsource/nunito/files/nunito-latin-600-normal.woff2', 'nunito-600.woff2'],
  ['@fontsource/nunito/files/nunito-latin-700-normal.woff2', 'nunito-700.woff2'],
];

async function copyFonts() {
  const dir = path.join(outDir, 'assets/fonts');
  await mkdir(dir, { recursive: true });
  for (const [from, to] of FONTS) {
    await cp(path.join(root, 'node_modules', from), path.join(dir, to));
  }
}

async function copyHtml() {
  await mkdir(outDir, { recursive: true });
  for (const file of ['index.html', 'admin.html', 'favicon.svg', 'manifest.webmanifest']) {
    const src = path.join(root, file);
    if (existsSync(src)) await cp(src, path.join(outDir, file));
  }
  // Tambahkan versi aset ke HTML supaya cache browser aman saat update.
  const stamp = Date.now().toString(36);
  for (const file of ['index.html', 'admin.html']) {
    const target = path.join(outDir, file);
    if (!existsSync(target)) continue;
    const html = await readFile(target, 'utf8');
    await writeFile(target, html.replace(/__ASSET_VERSION__/g, stamp));
  }
}

async function run() {
  await rm(outDir, { recursive: true, force: true });
  if (watch) {
    const contexts = await Promise.all(tasks.map((t) => esbuild.context(t)));
    await Promise.all(contexts.map((c) => c.watch()));
    await copyFonts();
    await copyHtml();
    console.log('watch aktif');
    return;
  }
  await Promise.all(tasks.map((t) => esbuild.build(t)));
  await copyFonts();
  await copyHtml();
  console.log(`build selesai -> ${outDir}`);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
