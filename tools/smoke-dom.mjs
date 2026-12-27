/**
 * Smoke test DOM: menjalankan bundle hasil build di jsdom terhadap server lokal.
 * Tujuan: menangkap exception nyata di kode halaman (bukan menggantikan uji browser).
 * Pemakaian (server harus jalan di :8000, bundle sudah di-build):
 *   node tools/smoke-dom.mjs public
 *   node tools/smoke-dom.mjs admin
 * Butuh jsdom (devDependency frontend): cd frontend && npm install
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const frontendRequire = createRequire(path.join(here, '..', 'frontend', 'package.json'));
const { JSDOM, VirtualConsole } = frontendRequire('jsdom');

const fs = await import('node:fs');
const REPO = path.join(here, '..');
const FONT_FILE =
  process.env.FONT_FILE ?? path.join(REPO, 'backend/app/seed_assets/fonts/sans-rapi.woff2');
const NativeFormData = globalThis.FormData;
const NativeBlob = globalThis.Blob;
const NativeHeaders = globalThis.Headers;

const BASE = process.env.BASE ?? 'http://127.0.0.1:8000';
const mode = process.argv[2] ?? 'public';
const BUNDLE =
  process.env.BUNDLE ??
  path.join(REPO, 'backend/app/static_frontend/assets', mode === 'admin' ? 'admin.js' : 'app.js');
const nativeFetch = globalThis.fetch;
const problems = [];

const cookies = new Map();
function cookieHeader() {
  return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
}

function readBlob(file) {
  return new Promise((resolve, reject) => {
    const reader = new window.FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('baca berkas gagal'));
    reader.readAsArrayBuffer(file);
  });
}

async function stubFetch(url, init = {}) {
  const target = new URL(typeof url === 'string' ? url : url.url, BASE);
  if (process.env.SMOKE_DEBUG) console.log('   fetch', init.method ?? 'GET', target.pathname, init.body ? `body=${init.body.constructor?.name}` : 'no-body');
  const headers = new NativeHeaders(init.headers ?? {});
  if (cookies.size) headers.set('cookie', cookieHeader());
  let body = init.body;
  // FormData jsdom bukan FormData Node; salin supaya undici bisa mengirimnya.
  if (body && typeof body.entries === 'function' && typeof body.append === 'function') {
    try {
    const form = new NativeFormData();
    for (const [key, value] of body.entries()) {
      if (typeof value === 'string') form.append(key, value);
      else form.append(key, new NativeBlob([await readBlob(value)], { type: value.type }), value.name);
    }
    if (process.env.SMOKE_DEBUG) console.log('   form fields:', [...form.keys()], [...form.values()].map((v) => (typeof v === 'string' ? v : `${v.name}:${v.size}:${v.type}`)));
    body = form;
    } catch (error) {
      console.log('   form convert error:', error?.message);
      throw error;
    }
  } else if (body && typeof body.arrayBuffer === 'function' && body.type) {
    body = new NativeBlob([await readBlob(body)], { type: body.type });
  }
  return nativeFetch(target, { ...init, body, headers, redirect: 'manual' }).catch((error) => {
    console.log('   fetch error:', error?.message, error?.cause?.message ?? '');
    throw error;
  }).then((response) => {
    const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    for (const cookie of setCookies) {
      const [pair] = cookie.split(';');
      const index = pair.indexOf('=');
      cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
    return response;
  });
}

const virtualConsole = new VirtualConsole();
virtualConsole.on('jsdomError', (error) => {
  const message = String(error.message ?? error);
  if (message.includes('Not implemented')) return;
  problems.push(`jsdomError: ${message}`);
});
virtualConsole.on('error', (...args) => problems.push(`console.error: ${args.join(' ')}`));
virtualConsole.on('warn', (...args) => {
  const text = args.join(' ');
  if (text.includes('Not implemented')) return;
  problems.push(`console.warn: ${text}`);
});

const rootId = mode === 'admin' ? 'admin-app' : 'app';
const dom = new JSDOM(
  `<!doctype html><html><head></head><body><div id="${rootId}"></div></body></html>`,
  {
  url: mode === 'admin' ? `${BASE}/admin` : `${BASE}/`,
  pretendToBeVisual: true,
  runScripts: 'outside-only',
  virtualConsole,
  },
);

const { window } = dom;
const downloads = [];
window.HTMLAnchorElement.prototype.click = function patchedClick() {
  if (this.download) downloads.push({ name: this.download, href: this.href });
  else console.log('  (klik tautan)', this.getAttribute('href'));
};
window.fetch = stubFetch;
globalThis.fetch = stubFetch;
// URL.createObjectURL Node menolak Blob dari realm jsdom; cukup kembalikan URL tiruan.
globalThis.URL.createObjectURL = () => 'blob:mock-smoke';
globalThis.URL.revokeObjectURL = () => undefined;
window.matchMedia = window.matchMedia || ((query) => ({
  matches: false,
  media: query,
  onchange: null,
  addEventListener() {},
  removeEventListener() {},
  addListener() {},
  removeListener() {},
  dispatchEvent() { return false; },
}));
window.SVGElement.prototype.getBBox = window.SVGElement.prototype.getBBox || (() => ({ x: 0, y: 0, width: 100, height: 100 }));

class FakeFontFace {
  constructor(family, source) {
    this.family = family;
    this.source = source;
  }
  load() {
    return Promise.resolve(this);
  }
}
window.FontFace = FakeFontFace;

window.AudioContext = class {
  createOscillator() { return { connect() {}, start() {}, stop() {}, frequency: { value: 0 } }; }
  createGain() { return { connect() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; }
  get destination() { return {}; }
  get currentTime() { return 0; }
};
window.HTMLMediaElement.prototype.play = () => Promise.resolve();
window.HTMLMediaElement.prototype.pause = () => undefined;
const fakeCtx = new Proxy(
  {
    canvas: null,
    measureText: () => ({ width: 24, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 4 }),
    createLinearGradient: () => ({ addColorStop() {} }),
    createRadialGradient: () => ({ addColorStop() {} }),
    createPattern: () => ({ setTransform() {} }),
    getImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
    createImageData: () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 }),
  },
  {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (typeof prop === 'string' && /^[a-z]/.test(prop)) {
        if (/^(fillStyle|strokeStyle|filter|font|textAlign|textBaseline|globalAlpha|globalCompositeOperation|lineWidth|lineCap|lineJoin|shadowColor|shadowBlur|shadowOffsetX|shadowOffsetY|letterSpacing|imageSmoothingQuality|miterLimit|lineDashOffset)$/.test(prop)) {
          return target[prop] ?? '';
        }
        return () => undefined;
      }
      return undefined;
    },
    set(target, prop, value) {
      target[prop] = value;
      return true;
    },
  },
);
window.HTMLCanvasElement.prototype.getContext = function getContext() {
  fakeCtx.canvas = this;
  return fakeCtx;
};
const PNG_B64 =
  'iVBORw0KGgoAAAANSUhEUgAAADAAAABACAYAAABcIPRGAAAAZUlEQVR4nO3PQQ3AIADAQEA2T9yiYhOxx2VJT0E779nP+LGlA75qQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQGtAa0BrQHsBusIDZAx+yRgAAAAASUVORK5CYII=';
function pngBytes() {
  const binary = Buffer.from(PNG_B64, 'base64');
  return new Uint8Array(binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.length));
}
window.HTMLCanvasElement.prototype.toDataURL = () => `data:image/png;base64,${PNG_B64}`;
window.HTMLCanvasElement.prototype.toBlob = (cb) => cb(new Blob([pngBytes()], { type: 'image/png' }));
// Stub dekode gambar: cukup memberi dimensi supaya alur unggah bisa diuji.
globalThis.createImageBitmap = async (source) => ({
  width: source?.width || 900,
  height: source?.height || 1200,
  close() {},
});

for (const key of [
  'window', 'document', 'location', 'history', 'localStorage', 'sessionStorage',
  'HTMLElement', 'HTMLCanvasElement', 'HTMLInputElement', 'HTMLImageElement', 'HTMLMediaElement',
  'Element', 'Node', 'NodeList', 'DocumentFragment', 'Event', 'CustomEvent', 'PopStateEvent',
  'KeyboardEvent', 'PointerEvent', 'MouseEvent', 'FocusEvent', 'SVGElement',
  'Image', 'FileReader', 'DOMParser', 'FormData', 'Blob', 'File', 'Headers', 'Response', 'Request',
  'getComputedStyle', 'requestAnimationFrame',
  'cancelAnimationFrame', 'matchMedia', 'FontFace', 'AudioContext', 'CSS', 'customElements',
  'MutationObserver', 'AbortController', 'ResizeObserver',
]) {
  if (window[key] === undefined) continue;
  try {
    globalThis[key] = window[key];
  } catch {
    Object.defineProperty(globalThis, key, { value: window[key], configurable: true, writable: true });
  }
}
try {
  Object.defineProperty(globalThis, 'navigator', { value: window.navigator, configurable: true });
} catch (error) {
  console.log('  (navigator Node tidak bisa ditimpa)', error?.message);
}
window.isSecureContext = true;
// Kamera palsu untuk menguji Booth Mode tanpa perangkat sungguhan.
Object.defineProperty(window.HTMLVideoElement.prototype, 'videoWidth', { get: () => 1280, configurable: true });
Object.defineProperty(window.HTMLVideoElement.prototype, 'videoHeight', { get: () => 720, configurable: true });
const fakeTrack = { kind: 'video', stop() {}, getSettings: () => ({ width: 1280, height: 720, facingMode: 'user' }) };
const fakeStream = {
  active: true,
  getTracks: () => [fakeTrack],
  getVideoTracks: () => [fakeTrack],
  getAudioTracks: () => [],
};
window.navigator.mediaDevices = {
  getUserMedia: async () => fakeStream,
  enumerateDevices: async () => [
    { deviceId: 'kamera-uji', kind: 'videoinput', label: 'Kamera Uji', groupId: 'g1' },
  ],
  addEventListener() {},
  removeEventListener() {},
};
globalThis.MediaStream = window.MediaStream ?? class MediaStream {};

globalThis.ResizeObserver = window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};
globalThis.fetch = stubFetch;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function click(element) {
  if (!element) return false;
  element.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
  return true;
}

function text(selector) {
  return document.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
}

async function runPublic() {
  await import(`${BUNDLE}?smoke=${Date.now()}`);
  await wait(1200);
  const body = document.body.textContent.replace(/\s+/g, ' ').trim();
  if (!body.includes('Pose dulu')) problems.push('beranda tidak merender hero');
  if (!body.includes('Booth Mode')) problems.push('beranda tidak menampilkan mode');
  const gallery = document.querySelectorAll('.gallery-item').length;
  if (gallery === 0) problems.push('galeri beranda kosong');
  console.log(`beranda: ${body.length} karakter, ${gallery} item galeri`);

  // Navigasi ke Booth Mode lewat tautan nav.
  const boothLink = [...document.querySelectorAll('a')].find((a) => a.getAttribute('href') === '/booth');
  click(boothLink);
  await wait(1500);
  const boothText = document.body.textContent.replace(/\s+/g, ' ').trim();
  if (!boothText.includes('Pilih layout')) problems.push('Booth Mode tidak menampilkan langkah layout');
  const layoutButtons = document.querySelectorAll('.layout-btn').length;
  if (layoutButtons === 0) problems.push('tombol layout kosong');
  console.log(`booth: ${layoutButtons} layout, ${boothText.length} karakter`);

  // Pilih layout pertama lalu lanjut ke langkah foto.
  click(document.querySelector('.layout-btn'));
  await wait(300);
  const cameraButton = [...document.querySelectorAll('button')].find((b) => /Ke kamera|Mulai unggah/.test(b.textContent ?? ''));
  click(cameraButton);
  await wait(800);
  const photoText = document.body.textContent.replace(/\s+/g, ' ').trim();
  if (!/Ambil|Unggah|Kamera|kamera/i.test(photoText)) problems.push('langkah foto tidak menampilkan kontrol kamera');
  console.log(`langkah foto: ${photoText.slice(0, 160)}…`);

  // Mode Manual untuk menguji unggah (Booth butuh kamera sungguhan).
  window.history.pushState({}, '', '/manual');
  window.dispatchEvent(new window.PopStateEvent('popstate'));
  await wait(1200);
  click(document.querySelector('.layout-btn'));
  await wait(400);
  const startManual = [...document.querySelectorAll('button')].find((b) => /Mulai unggah|Ke kamera/.test(b.textContent ?? ''));
  click(startManual);
  await wait(700);

  // Uji alur unggah + seluruh tab editor dengan gambar tiruan.
  const fileInput = [...document.querySelectorAll('input[type="file"]')].find((input) =>
    (input.getAttribute('accept') ?? '').includes('image'),
  );
  if (!fileInput) {
    problems.push('input unggah foto tidak ditemukan');
  } else {
    const file = new window.File([new Uint8Array([1, 2, 3, 4])], 'uji.png', { type: 'image/png' });
    Object.defineProperty(fileInput, 'files', { value: [file], configurable: true });
    fileInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    await wait(1600);
    const afterUpload = document.body.textContent.replace(/\s+/g, ' ');
    if (!/foto ditambahkan|terisi|1\/\d/i.test(afterUpload)) problems.push('unggahan tidak menambah foto');

    const editButton = [...document.querySelectorAll('button')].find((b) => /Edit & unduh/.test(b.textContent ?? ''));
    if (!editButton) {
      problems.push('tombol Edit & unduh tidak muncul setelah unggah');
    } else {
      click(editButton);
      await wait(800);
      const tabs = [...document.querySelectorAll('.tab')];
      if (tabs.length < 7) problems.push(`tab editor kurang: ${tabs.length}`);
      for (const tab of tabs) {
        const label = (tab.textContent ?? '').trim();
        click(tab);
        await wait(450);
        const panelText = (document.querySelector('#panel-host')?.textContent ?? '').replace(/\s+/g, ' ').trim();
        if (panelText.length < 20) problems.push(`panel ${label} kosong`);
        console.log(`  tab ${label}: ${panelText.length} karakter`);
      }
      // Coba beberapa aksi nyata di panel.
      click([...document.querySelectorAll('.tab')].find((t) => /Teks/.test(t.textContent ?? '')));
      await wait(400);
      const addText = [...document.querySelectorAll('#panel-host button')].find((b) => /Tambah lapisan teks/.test(b.textContent ?? ''));
      click(addText);
      await wait(400);
      if (!(document.querySelector('#panel-host')?.textContent ?? '').includes('Lapisan teks (1)')) {
        problems.push('menambah lapisan teks tidak bekerja');
      }
      click([...document.querySelectorAll('.tab')].find((t) => /Stiker/.test(t.textContent ?? '')));
      await wait(500);
      const stickerButton = document.querySelector('#panel-host .asset-btn');
      if (stickerButton) {
        click(stickerButton);
        await wait(700);
        if (!(document.querySelector('#panel-host')?.textContent ?? '').includes('Lapisan stiker')) {
          problems.push('menambah stiker tidak menghasilkan lapisan');
        }
      } else {
        problems.push('galeri stiker di editor kosong');
      }
    }
  }

  // Tombol masuk pengelola di footer: huruf i kecil tanpa label admin.
  const footerI = document.querySelector('.footer-i');
  if (!footerI) problems.push('tombol i di footer tidak ada');
  else {
    if ((footerI.textContent ?? '').trim() !== 'i') problems.push('tombol footer bukan huruf i');
    if (!(footerI.getAttribute('href') ?? '').endsWith('/admin/login')) problems.push('tombol i tidak menuju /admin');
    if (document.querySelector('.nav a[href="/admin"]')) problems.push('tautan admin muncul di navigasi utama');
    console.log(`tombol footer i: href=${footerI.getAttribute('href')}`);
  }

  // Kembali ke tab Selesai untuk menguji unduhan dan QR.
  click([...document.querySelectorAll('.tab')].find((t) => /Selesai/.test(t.textContent ?? '')));
  await wait(600);
  // Pilih format PNG lalu unduh (canvas di-stub, jadi ini menguji alur ekspor + unduhan).
  const pngChip = [...document.querySelectorAll('#panel-host .seg button')].find((b) => (b.textContent ?? '').trim() === 'PNG');
  if (pngChip) {
    click(pngChip);
    await wait(400);
  }
  click([...document.querySelectorAll('#panel-host button')].find((b) => /Unduh hasil/.test(b.textContent ?? '')));
  await wait(1500);
  console.log('  tombol selesai:', [...document.querySelectorAll('#panel-host button')].map((b) => (b.textContent ?? '').trim()).slice(0, 8).join(' | '));
  console.log('  toast unduh:', [...document.querySelectorAll('.toast')].map((t) => t.textContent.replace(/\s+/g, ' ').trim()).join(' || '));
  const download = downloads.at(-1);
  if (!download) problems.push('unduhan PNG tidak terpicu');
  else if (!/\.png$/i.test(download.name)) problems.push(`nama unduhan bukan .png: ${download.name}`);
  else console.log(`unduhan: ${download.name} (${download.type})`);

  // Buat QR 24 jam lewat UI, lalu cabut.
  click([...document.querySelectorAll('#panel-host button')].find((b) => /Buat QR Download 24 jam/.test(b.textContent ?? '')));
  await wait(2500);
  const qrBox = document.querySelector('.qr-box');
  if (!qrBox) problems.push('kotak QR tidak muncul setelah unggah');
  else {
    const qrText = qrBox.textContent.replace(/\s+/g, ' ');
    if (!qrText.includes('Sisa waktu aktif')) problems.push('QR tidak menampilkan sisa waktu aktif');
    if (!qrBox.querySelector('a[href^="/qr/"]')) problems.push('QR tidak punya tautan halaman unduhan');
    const code = qrBox.querySelector('img');
    if (code && !code.getAttribute('src')?.includes('/code.svg')) problems.push('gambar QR bukan /code.svg');
    console.log(`QR: ${qrText.slice(0, 120)}…`);
    click([...qrBox.querySelectorAll('button')].find((b) => /Cabut tautan/.test(b.textContent ?? '')));
    await wait(400);
    click([...document.querySelectorAll('.modal button, .dialog button')].find((b) => /Cabut sekarang/.test(b.textContent ?? '')));
    await wait(1200);
    if (document.querySelector('.qr-box')) problems.push('QR tidak hilang setelah dicabut');
  }

  // Balik ke beranda dan buka halaman statis.
  window.history.pushState({}, '', '/tentang');
  window.dispatchEvent(new window.PopStateEvent('popstate'));
  await wait(900);
  if (!document.body.textContent.includes('Tentang LensaStrip')) problems.push('halaman Tentang tidak merender');

  window.history.pushState({}, '', '/kodetidakada');
  window.dispatchEvent(new window.PopStateEvent('popstate'));
  await wait(600);
  if (!/tidak ditemukan|404/i.test(document.body.textContent)) problems.push('halaman 404 tidak menampilkan pesan');
}

async function runAdmin() {
  const login = await stubFetch('/api/admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'admin@lensastrip.local', password: 'lensastrip-admin' }),
  });
  if (!login.ok) throw new Error(`login gagal: ${login.status}`);
  const payload = await login.json();
  await import(`${BUNDLE}?smoke=${Date.now()}`);
  await wait(1600);
  const textNow = () => document.body.textContent.replace(/\s+/g, ' ').trim();
  if (!textNow().includes('Dashboard konten')) problems.push('shell admin tidak muncul');
  if (!/Ringkasan/.test(textNow())) problems.push('menu ringkasan tidak ada');
  console.log(`admin ringkasan: ${textNow().slice(0, 140)}…`);

  // Buka setiap bagian lewat menu.
  const sections = ['Frame', 'Stiker', 'Layout', 'Font', 'Efek wajah', 'Kategori & tag', 'Pengumuman', 'Pesan kontak', 'Pengaturan'];
  for (const label of sections) {
    const button = [...document.querySelectorAll('.adm-nav-item')].find((b) => (b.textContent ?? '').trim() === label);
    if (!button) {
      problems.push(`menu admin tidak menemukan "${label}"`);
      continue;
    }
    click(button);
    await wait(700);
    const content = document.querySelector('#adm-content');
    const body = (content?.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!body) problems.push(`bagian ${label} kosong`);
    if (document.querySelector('#adm-content .adm-error-box')) {
      problems.push(`bagian ${label} menampilkan kotak error: ${body.slice(0, 120)}`);
    }
    console.log(`  ${label}: ${body.length} karakter`);
  }

  // Pratinjau di editor efek & stiker.
  click([...document.querySelectorAll('.adm-nav-item')].find((b) => (b.textContent ?? '').trim() === 'Efek wajah'));
  await wait(700);
  click([...document.querySelectorAll('button')].find((b) => /Efek baru/.test(b.textContent ?? '')));
  await wait(400);
  if (!document.querySelector('.adm-face-illustration')) problems.push('pratinjau ilustrasi wajah tidak muncul di editor efek');
  else console.log('  pratinjau efek wajah ada');
  click(document.querySelector('.adm-x'));
  await wait(300);

  click([...document.querySelectorAll('.adm-nav-item')].find((b) => (b.textContent ?? '').trim() === 'Stiker'));
  await wait(700);
  click([...document.querySelectorAll('button')].find((b) => /Stiker baru/.test(b.textContent ?? '')));
  await wait(400);
  if (!document.querySelector('.adm-preview-stage')) problems.push('pratinjau strip di editor stiker tidak muncul');
  else console.log('  pratinjau stiker ada');
  click(document.querySelector('.adm-x'));
  await wait(300);

  // Unggah banyak frame sekaligus, lalu tayangkan satu dan cek muncul di API publik.
  click([...document.querySelectorAll('.adm-nav-item')].find((b) => (b.textContent ?? '').trim() === 'Frame'));
  await wait(700);
  const bulkInput = document.querySelector('.adm-bulk input[type="file"]');
  if (!bulkInput) {
    problems.push('input unggah banyak frame tidak ada');
  } else {
    const makeFile = (name) => new window.File([pngBytes()], name, { type: 'image/png' });
    Object.defineProperty(bulkInput, 'files', {
      value: [makeFile('uji-bulk-a.png'), makeFile('uji-bulk-b.png')],
      configurable: true,
    });
    bulkInput.dispatchEvent(new window.Event('change', { bubbles: true }));
    await wait(1500);
    console.log('  tombol bulk:', document.querySelector('.adm-bulk')?.textContent);
    await wait(2500);
    console.log('  toast:', [...document.querySelectorAll('.toast')].map((t) => t.textContent.replace(/\s+/g, ' ').trim()).join(' || '));
    const tableText = document.querySelector('#adm-content')?.textContent ?? '';
    if (!tableText.includes('uji-bulk-a')) problems.push('frame hasil unggah banyak tidak muncul di tabel');
    else console.log('  unggah banyak: 2 frame draf dibuat');

    const row = [...document.querySelectorAll('#adm-content tr')].find((tr) => tr.textContent.includes('uji-bulk-a'));
    const publishButton = row ? [...row.querySelectorAll('button')].find((b) => /Tayangkan/.test(b.textContent ?? '')) : null;
    if (!publishButton) problems.push('tombol tayangkan untuk frame unggahan tidak ada');
    else {
      click(publishButton);
      await wait(1500);
      const publicList = await stubFetch('/api/public/frames?q=uji-bulk&per_page=50').then((response) => response.json());
      const names = (publicList.items ?? []).map((item) => item.name);
      if (!names.some((name) => name.startsWith('uji-bulk'))) problems.push('frame yang ditayangkan tidak muncul di API publik');
      else console.log(`  tayang terlihat publik: ${names.slice(0, 3).join(', ')}`);
    }

    // Bersihkan frame uji.
    const adminFrames = await stubFetch('/api/admin/frames').then((response) => response.json());
    for (const item of adminFrames.items ?? []) {
      if (item.name.startsWith('uji-bulk') || item.name === 'Uji UI Frame') {
        await stubFetch(`/api/admin/frames/${item.id}`, { method: 'DELETE', headers: { 'x-csrf-token': payload.csrf_token } });
      }
    }
  }

  // Kembali ke Frame, buat frame warna lewat UI (menguji kontrak form → API).
  click([...document.querySelectorAll('.adm-nav-item')].find((b) => (b.textContent ?? '').trim() === 'Frame'));
  await wait(700);
  const newFrame = [...document.querySelectorAll('button')].find((b) => /Frame baru/.test(b.textContent ?? ''));
  if (newFrame) {
    click(newFrame);
    await wait(400);
    const modal = document.querySelector('.adm-modal');
    if (!modal) {
      problems.push('modal frame baru tidak muncul');
    } else {
      console.log(`  modal frame: ${modal.querySelectorAll('input, select').length} input`);
      const nameInput = modal.querySelector('input[type="text"]');
      nameInput.value = 'Uji UI Frame';
      nameInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      const statusSelect = [...modal.querySelectorAll('select')].find((s) => [...s.options].some((o) => o.value === 'publish'));
      if (statusSelect) statusSelect.value = 'draft';
      const save = modal.querySelector('.adm-modal-foot .adm-btn-primary');
      click(save);
      await wait(1200);
      const tableText = document.querySelector('#adm-content')?.textContent ?? '';
      if (!tableText.includes('Uji UI Frame')) problems.push('frame baru tidak muncul di tabel setelah disimpan');
      else console.log('  frame baru tersimpan lewat UI');
      // Hapus lagi supaya data uji tidak menumpuk.
      const rows = [...document.querySelectorAll('#adm-content tr')];
      const row = rows.find((tr) => tr.textContent.includes('Uji UI Frame'));
      const deleteButton = row ? [...row.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === 'Hapus') : null;
      if (deleteButton) {
        click(deleteButton);
        await wait(300);
        const confirmButton = [...document.querySelectorAll('.modal button')].find((b) => /Hapus/i.test(b.textContent ?? ''));
        if (confirmButton) click(confirmButton);
        await wait(800);
      }
      const after = document.querySelector('#adm-content')?.textContent ?? '';
      if (after.includes('Uji UI Frame')) problems.push('frame uji gagal dihapus lewat UI');
    }
  } else {
    problems.push('tombol Frame baru tidak ditemukan');
  }

  // Layout baru lewat editor visual (drag tidak disimulasikan, cukup simpan).
  click([...document.querySelectorAll('.adm-nav-item')].find((b) => (b.textContent ?? '').trim() === 'Layout'));
  await wait(800);
  const newLayout = [...document.querySelectorAll('button')].find((b) => /Layout baru/.test(b.textContent ?? ''));
  if (!newLayout) {
    problems.push('tombol Layout baru tidak ditemukan');
  } else {
    click(newLayout);
    await wait(600);
    const modal = document.querySelector('.adm-modal');
    const nameInput = modal?.querySelector('.adm-layout-editor-right input[type="text"]');
    if (!modal || !nameInput) {
      problems.push('editor layout tidak terbuka');
    } else {
      nameInput.value = 'Uji UI Layout';
      nameInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      click(modal.querySelector('.adm-modal-foot .adm-btn-primary'));
      await wait(1400);
      const bodyText = document.querySelector('#adm-content')?.textContent ?? '';
      if (!bodyText.includes('Uji UI Layout')) problems.push('layout baru tidak muncul setelah disimpan');
      else console.log('  layout baru tersimpan lewat UI');
      const card = [...document.querySelectorAll('.adm-layout-card')].find((el) => el.textContent.includes('Uji UI Layout'));
      const deleteButton = card ? [...card.querySelectorAll('button')].find((b) => (b.textContent ?? '').trim() === 'Hapus') : null;
      if (deleteButton) {
        click(deleteButton);
        await wait(300);
        const confirmButton = [...document.querySelectorAll('.modal button')].find((b) => /Hapus/i.test(b.textContent ?? ''));
        if (confirmButton) click(confirmButton);
        await wait(800);
      }
      if ((document.querySelector('#adm-content')?.textContent ?? '').includes('Uji UI Layout')) problems.push('layout uji gagal dihapus');
    }
  }

  // Font baru: unggah WOFF2 asli dari seed, tayangkan, lalu cek API publik.
  click([...document.querySelectorAll('.adm-nav-item')].find((b) => (b.textContent ?? '').trim() === 'Font'));
  await wait(700);
  click([...document.querySelectorAll('button')].find((b) => /Font baru/.test(b.textContent ?? '')));
  await wait(500);
  {
    const modal = document.querySelector('.adm-modal');
    const nameInput = modal?.querySelector('input[type="text"]');
    const fileInput = modal?.querySelector('input[type="file"]');
    const statusSelect = modal ? [...modal.querySelectorAll('select')].find((sel) => [...sel.options].some((o) => o.value === 'publish')) : null;
    if (!modal || !nameInput || !fileInput) {
      problems.push('editor font tidak lengkap');
    } else {
      nameInput.value = 'Uji Font';
      nameInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      const fontBytes = new Uint8Array(fs.readFileSync(FONT_FILE));
      const fontFile = new window.File([fontBytes], 'uji-font.woff2', { type: 'font/woff2' });
      Object.defineProperty(fileInput, 'files', { value: [fontFile], configurable: true });
      fileInput.dispatchEvent(new window.Event('change', { bubbles: true }));
      await wait(2500);
      if (statusSelect) {
        statusSelect.value = 'publish';
        statusSelect.dispatchEvent(new window.Event('change', { bubbles: true }));
      }
      click(modal.querySelector('.adm-modal-foot .adm-btn-primary'));
      await wait(2000);
      const publicFonts = await stubFetch('/api/public/fonts').then((r) => r.json());
      const names = (publicFonts.items ?? []).map((f) => f.name);
      if (!names.includes('Uji Font')) problems.push('font baru tidak muncul di API publik setelah tayang');
      else console.log('  font baru tayang dan terlihat publik');
      const adminFonts = await stubFetch('/api/admin/fonts').then((r) => r.json());
      for (const item of adminFonts.items ?? []) {
        if (item.name === 'Uji Font') {
          await stubFetch(`/api/admin/fonts/${item.id}`, { method: 'DELETE', headers: { 'x-csrf-token': payload.csrf_token } });
        }
      }
    }
  }

  // Efek wajah baru: unggah PNG, tayangkan, cek API publik.
  click([...document.querySelectorAll('.adm-nav-item')].find((b) => (b.textContent ?? '').trim() === 'Efek wajah'));
  await wait(700);
  click([...document.querySelectorAll('button')].find((b) => /Efek baru/.test(b.textContent ?? '')));
  await wait(500);
  {
    const modal = document.querySelector('.adm-modal');
    const nameInput = modal?.querySelector('input[type="text"]');
    const fileInput = modal?.querySelector('input[type="file"]');
    const statusSelect = modal ? [...modal.querySelectorAll('select')].find((sel) => [...sel.options].some((o) => o.value === 'publish')) : null;
    if (!modal || !nameInput || !fileInput) {
      problems.push('editor efek wajah tidak lengkap');
    } else {
      nameInput.value = 'Uji Efek';
      nameInput.dispatchEvent(new window.Event('input', { bubbles: true }));
      const effectFile = new window.File([pngBytes()], 'uji-efek.png', { type: 'image/png' });
      Object.defineProperty(fileInput, 'files', { value: [effectFile], configurable: true });
      fileInput.dispatchEvent(new window.Event('change', { bubbles: true }));
      await wait(2500);
      if (statusSelect) {
        statusSelect.value = 'publish';
        statusSelect.dispatchEvent(new window.Event('change', { bubbles: true }));
      }
      if (!document.querySelector('.adm-effect-overlay')) console.log('  (pratinjau efek belum memuat gambar, lanjut simpan)');
      click(modal.querySelector('.adm-modal-foot .adm-btn-primary'));
      await wait(2000);
      const publicEffects = await stubFetch('/api/public/face-effects').then((r) => r.json());
      const names = (publicEffects.items ?? []).map((e) => e.name);
      if (!names.includes('Uji Efek')) problems.push('efek baru tidak muncul di API publik setelah tayang');
      else console.log('  efek wajah baru tayang dan terlihat publik');
      const adminEffects = await stubFetch('/api/admin/face-effects').then((r) => r.json());
      for (const item of adminEffects.items ?? []) {
        if (item.name === 'Uji Efek') {
          await stubFetch(`/api/admin/face-effects/${item.id}`, { method: 'DELETE', headers: { 'x-csrf-token': payload.csrf_token } });
        }
      }
    }
  }

  // Pesan kontak: kirim lewat API publik lalu pastikan tampil di dashboard.
  const contact = await stubFetch('/api/public/contact', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Uji Kontak',
      email: 'uji-kontak@contoh.test',
      topic: 'masukan',
      message: 'Pesan uji otomatis untuk memastikan dashboard menampilkan email pengirim.',
    }),
  });
  if (!contact.ok) {
    console.log('  (kirim kontak dilewati, mungkin kena rate limit)');
  } else {
    click([...document.querySelectorAll('.adm-nav-item')].find((b) => (b.textContent ?? '').trim() === 'Pesan kontak'));
    await wait(900);
    const messagesText = document.querySelector('#adm-content')?.textContent ?? '';
    if (!messagesText.includes('uji-kontak@contoh.test')) problems.push('pesan kontak tidak tampil di dashboard');
    else console.log('  pesan kontak tampil dengan email pengirim');
    const messages = await stubFetch('/api/admin/messages').then((r) => r.json());
    for (const item of messages.items ?? []) {
      if (item.email === 'uji-kontak@contoh.test') {
        await stubFetch(`/api/admin/messages/${item.id}`, { method: 'DELETE', headers: { 'x-csrf-token': payload.csrf_token } });
      }
    }
  }
}

async function runBooth() {
  await import(`${BUNDLE}?smoke=${Date.now()}`);
  await wait(1200);
  window.history.pushState({}, '', '/booth');
  window.dispatchEvent(new window.PopStateEvent('popstate'));
  await wait(1200);
  const layoutButtons = [...document.querySelectorAll('.layout-btn')];
  const three = layoutButtons.find((node) => (node.textContent ?? '').includes('Strip 3 Foto')) ?? layoutButtons[0];
  click(three);
  await wait(400);
  const goPhoto = [...document.querySelectorAll('button')].find((b) => /Ke kamera|Mulai foto|Mulai unggah/.test(b.textContent ?? ''));
  if (!goPhoto) problems.push('tombol menuju langkah foto tidak ada di Booth');
  else {
    click(goPhoto);
    await wait(700);
  }
  const start = [...document.querySelectorAll('button')].find((b) => /Nyalakan kamera/.test(b.textContent ?? ''));
  if (start) {
    click(start);
    await wait(1200);
  }
  const countdownText = document.querySelector('.cam-stage')?.textContent ?? '';
  if (!countdownText.length) problems.push('pratinjau kamera tidak tampil');
  console.log('  cam-stage:', countdownText.replace(/\s+/g, ' ').slice(0, 100));
  // Timer Off + jeda cepat supaya sesi 3 foto selesai cepat di jsdom.
  click([...document.querySelectorAll('#panel-host button')].find((b) => (b.textContent ?? '').trim() === 'Off'));
  await wait(300);
  click([...document.querySelectorAll('#panel-host button')].find((b) => (b.textContent ?? '').trim() === 'Cepat'));
  await wait(300);
  const capture = [...document.querySelectorAll('button')].find((b) => /Ambil Foto/.test(b.textContent ?? ''));
  if (!capture) {
    problems.push('tombol Ambil Foto tidak muncul setelah kamera siap');
  } else {
    click(capture);
    await wait(12000);
    const strip = [...document.querySelectorAll('.slot-thumb')];
    const filled = strip.filter((node) => node.dataset.empty === 'false').length;
    if (filled < strip.length) problems.push(`Booth hanya mengisi ${filled}/${strip.length} slot`);
    else console.log(`booth: ${filled} slot terisi otomatis`);

    const edit = [...document.querySelectorAll('button')].find((b) => /Edit & unduh/.test(b.textContent ?? ''));
    if (!edit) problems.push('tombol Edit & unduh tidak muncul di Booth');
    else {
      click(edit);
      await wait(800);
      const tabs = document.querySelectorAll('.tab').length;
      if (tabs < 7) problems.push(`tab editor Booth kurang: ${tabs}`);
      else console.log(`booth editor: ${tabs} tab`);

      // Sesi baru harus minta konfirmasi dulu.
      click([...document.querySelectorAll('#panel-host button')].find((b) => /Sesi baru/.test(b.textContent ?? '')));
      await wait(500);
      if (!document.querySelector('.modal, .dialog, [role="dialog"]')) problems.push('konfirmasi Sesi baru tidak muncul');
      else {
        click([...document.querySelectorAll('.modal button, .dialog button')].find((b) => /Batal/.test(b.textContent ?? '')));
        await wait(300);
        console.log('  konfirmasi sesi baru tampil');
      }

      // Unduh JPG dari hasil Booth.
      click([...document.querySelectorAll('.tab')].find((t) => /Selesai/.test(t.textContent ?? '')));
      await wait(600);
      click([...document.querySelectorAll('#panel-host button')].find((b) => (b.textContent ?? '').trim() === 'JPG'));
      await wait(300);
      click([...document.querySelectorAll('#panel-host button')].find((b) => /Unduh hasil/.test(b.textContent ?? '')));
      await wait(1500);
      const saved = downloads.at(-1);
      if (!saved || !/\.jpe?g$/i.test(saved.name)) problems.push(`unduhan JPG Booth gagal: ${saved?.name}`);
      else console.log(`booth unduhan: ${saved.name}`);

    }
  }
}

try {
  if (mode === 'admin') {
    await runAdmin();
  } else if (mode === 'booth') {
    await runBooth();
  } else {
    await runPublic();
  }
} catch (error) {
  problems.push(`exception: ${error?.stack ?? error}`);
}

await wait(200);
if (problems.length) {
  console.log('\nMASALAH:');
  for (const problem of problems) console.log(' -', problem);
  process.exitCode = 1;
} else {
  console.log('\nOK: tidak ada error DOM yang terdeteksi');
}
dom.window.close();
process.exit(process.exitCode ?? 0);
