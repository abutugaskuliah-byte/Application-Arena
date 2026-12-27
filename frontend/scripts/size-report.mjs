/**
 * Laporan ukuran bundle + pemeriksaan anggaran (spesifikasi bagian 16A).
 * Menjalankan build lebih dulu supaya angkanya selalu dari hasil terbaru.
 */
import { gzipSync } from 'node:zlib';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const root = path.dirname(new URL(import.meta.url).pathname);
const outDir = path.resolve(root, '../../backend/app/static_frontend');
const assets = path.join(outDir, 'assets');

const BUDGETS = [
  // [label, berkas-berkas, batas byte gzip]
  ['Halaman publik (HTML + CSS + JS)', ['index.html', 'assets/app.css', 'assets/app.js'], 500 * 1024],
  ['Halaman QR (CSS + JS bersama app.js)', ['index.html', 'assets/app.css', 'assets/app.js'], 500 * 1024],
  ['Dashboard admin (terpisah)', ['admin.html', 'assets/admin.css', 'assets/admin.js'], 400 * 1024],
];

async function sizeOf(relative) {
  const file = path.join(outDir, relative);
  try {
    const info = await stat(file);
    const buffer = await readFile(file);
    return { raw: info.size, gzip: gzipSync(buffer).length };
  } catch {
    return null;
  }
}

async function main() {
  let failed = false;
  for (const [label, files, budget] of BUDGETS) {
    let raw = 0;
    let gz = 0;
    const rows = [];
    for (const file of files) {
      const size = await sizeOf(file);
      if (!size) {
        rows.push(`  ! ${file} belum ada (jalankan npm run build)`);
        failed = true;
        continue;
      }
      raw += size.raw;
      gz += size.gzip;
      rows.push(`  ${file.padEnd(20)} ${(size.raw / 1024).toFixed(1).padStart(7)} KB  → ${(size.gzip / 1024).toFixed(1).padStart(6)} KB gzip`);
    }
    const ok = gz <= budget;
    if (!ok) failed = true;
    console.log(`\n${label}`);
    console.log(rows.join('\n'));
    console.log(
      `  TOTAL ${((raw / 1024).toFixed(1)).padStart(20)} KB  → ${(gz / 1024).toFixed(1).padStart(6)} KB gzip (${
        ok ? 'OK' : 'LEBIH'
      } dari batas ${(budget / 1024).toFixed(0)} KB)`,
    );
  }

  const worker = await sizeOf('assets/gif-worker.js');
  if (worker) {
    console.log(`\nWorker GIF (dimuat hanya saat membuat GIF)\n  assets/gif-worker.js  ${(worker.raw / 1024).toFixed(1)} KB → ${(worker.gzip / 1024).toFixed(1)} KB gzip`);
  }

  console.log('\nCatatan: MediaPipe/face detector dan font hanya dimuat saat dipakai, jadi tidak masuk angka di atas.');
  if (failed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
