/** Titik masuk aplikasi publik: router sederhana + pemasangan halaman. */

import { getBootstrap } from './lib/assets';
import { h, mount, toast } from './lib/ui';
import { navigate, renderShell } from './lib/shell';
import { contactPage } from './pages/contact';
import { homePage } from './pages/home';
import { qrPage } from './pages/qr';
import { studioPage } from './pages/studio';
import {
  aboutPage,
  disclaimerPage,
  maintenanceBanner,
  notFoundPage,
  privacyPage,
  termsPage,
} from './pages/static';

interface Mounted {
  node: HTMLElement;
  cleanup?: () => void;
}

let current: Mounted | null = null;
let main: HTMLElement | null = null;
let updateActive: ((path: string) => void) | null = null;

function errorScreen(message: string): HTMLElement {
  return h(
    'div',
    { class: 'page wrap' },
    h(
      'div',
      { class: 'panel' },
      h('h1', { text: 'Ada yang macet' }),
      h('p', { class: 'muted', text: message }),
      h(
        'div',
        { class: 'btn-row' },
        h('button', { class: 'btn', text: 'Muat ulang halaman', on: { click: () => location.reload() } }),
        h('a', { class: 'btn ghost', text: 'Ke beranda', attrs: { href: '/' } }),
      ),
    ),
  );
}

async function resolvePage(path: string, hash: string): Promise<Mounted> {
  if (path === '/' || path === '') {
    return { node: await homePage() };
  }
  if (path === '/booth') return studioPage('booth');
  if (path === '/manual') return studioPage('manual');
  if (path === '/tentang') return { node: aboutPage() };
  if (path === '/privasi') return { node: privacyPage() };
  if (path === '/ketentuan') return { node: termsPage() };
  if (path === '/disclaimer') return { node: disclaimerPage() };
  if (path === '/kontak') return { node: contactPage() };
  const qrMatch = path.match(/^\/qr\/([A-Za-z0-9_-]+)$/);
  if (qrMatch) return qrPage(qrMatch[1]);
  if (path.startsWith('/admin')) {
    window.location.replace(`/admin${path === '/admin' ? '' : path.slice(6)}`);
    return { node: h('div', { class: 'page wrap' }, h('p', { text: 'Mengalihkan ke dashboard…' })) };
  }
  void hash;
  return { node: notFoundPage() };
}

async function route(): Promise<void> {
  if (!main) {
    const shell = await renderShell(document.getElementById('app') as HTMLElement);
    main = shell.main;
    updateActive = shell.updateActive;
  }
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  updateActive?.(path);
  current?.cleanup?.();

  const bootstrap = await getBootstrap();
  if (bootstrap.settings.maintenance_mode && !path.startsWith('/admin')) {
    const banner = await maintenanceBanner();
    mount(
      main,
      banner,
      h(
        'div',
        { class: 'page wrap' },
        h(
          'div',
          { class: 'panel' },
          h('span', { class: 'kicker', text: 'Mode perawatan' }),
          h('h1', { text: 'LensaStrip sedang dirawat' }),
          h('p', { class: 'muted', text: bootstrap.settings.maintenance_message }),
          h('p', { class: 'muted tiny', text: 'Konten mungkin belum bisa dimuat sebentar lagi. Coba muat ulang beberapa menit lagi.' }),
          h(
            'div',
            { class: 'btn-row' },
            h('button', { class: 'btn ghost', text: 'Muat ulang', on: { click: () => location.reload() } }),
            h('a', { class: 'btn quietly', text: 'Halaman kontak', attrs: { href: '/kontak' } }),
          ),
        ),
      ),
    );
    current = null;
    return;
  }

  mount(main, h('div', { class: 'loading-block' }, h('span', { class: 'spinner lg' }), h('span', { text: 'Menyiapkan…' })));
  try {
    const page = await resolvePage(path, window.location.hash);
    current = page;
    mount(main, page.node);
    const hash = window.location.hash.replace('#', '');
    if (hash) {
      const target = document.getElementById(hash);
      if (target) target.scrollIntoView({ block: 'start', behavior: 'auto' });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  } catch (error) {
    const message = (error as Error)?.message ?? 'Halaman gagal dimuat.';
    mount(main, errorScreen(message));
    toast(message, { type: 'error' });
  }
}

// Intersepsi tautan internal supaya tetap SPA.
document.addEventListener('click', (event) => {
  const target = event.target as HTMLElement | null;
  if (event.defaultPrevented) return;
  const anchor = target?.closest('a');
  if (!anchor) return;
  const href = anchor.getAttribute('href');
  if (!href || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  if (!href.startsWith('/') || href.startsWith('//')) return;
  if (anchor.dataset.external === 'true') return;
  event.preventDefault();
  const [path, hashPart] = href.split('#');
  if (path === window.location.pathname && hashPart) {
    const element = document.getElementById(hashPart);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.history.replaceState({}, '', href);
      return;
    }
  }
  navigate(href);
});

window.addEventListener('popstate', () => {
  void route();
});

// Anggap QR yang dibuat di sesi ini bisa dicabut dari browser yang sama.
window.addEventListener('beforeunload', () => {
  current?.cleanup?.();
});

void getBootstrap()
  .then(() => route())
  .catch(() => route());
