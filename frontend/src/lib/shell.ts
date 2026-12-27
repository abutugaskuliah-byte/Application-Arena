/** Kerangka halaman publik: topbar, footer, dan helper navigasi. */

import { getBootstrap } from './assets';
import { h } from './ui';

export const NAV_ITEMS = [
  { href: '/booth', label: 'Booth Mode' },
  { href: '/manual', label: 'Manual Mode' },
  { href: '/#galeri', label: 'Galeri' },
  { href: '/tentang', label: 'Tentang' },
  { href: '/kontak', label: 'Kontak' },
];

export function brandMark(): SVGSVGElement {
  const wrapper = document.createElement('span');
  wrapper.className = 'brand-mark';
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.innerHTML =
    '<svg viewBox="0 0 64 64" role="img" focusable="false">' +
    '<rect x="14" y="6" width="36" height="52" rx="6" fill="#FFF6EC"/>' +
    '<rect x="20" y="12" width="24" height="13" rx="3" fill="#F7C9C1"/>' +
    '<rect x="20" y="28" width="24" height="13" rx="3" fill="#F2B33D"/>' +
    '<rect x="20" y="44" width="24" height="8" rx="3" fill="#7BC4A4"/>' +
    '</svg>';
  return wrapper.querySelector('svg') as SVGSVGElement;
}

export function appName(): string {
  return document.documentElement.dataset.appName || 'LensaStrip';
}

export function navigate(path: string, options: { replace?: boolean } = {}): void {
  if (options.replace) window.history.replaceState({}, '', path);
  else window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
}

export function linkTo(path: string, text: string, className = ''): HTMLAnchorElement {
  const anchor = h('a', { class: className, text, attrs: { href: path } });
  anchor.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    navigate(path);
  });
  return anchor;
}

export async function renderShell(root: HTMLElement): Promise<{ main: HTMLElement; updateActive: (path: string) => void }> {
  const bootstrap = await getBootstrap();
  document.documentElement.dataset.appName = bootstrap.settings.app_name;
  document.title = `${bootstrap.settings.app_name} — Photobooth tanpa akun`;
  if (bootstrap.settings.primary_color) {
    // Warna aksen dari pengaturan admin dipakai langsung oleh CSS publik.
    document.documentElement.style.setProperty('--pink', bootstrap.settings.primary_color);
  }

  const nav = h('nav', { class: 'nav', attrs: { id: 'nav', 'aria-label': 'Navigasi utama' } });
  const navLinks = new Map<string, HTMLAnchorElement>();
  NAV_ITEMS.forEach((item) => {
    const anchor = linkTo(item.href, item.label);
    navLinks.set(item.href, anchor);
    nav.append(anchor);
  });

  const toggle = h('button', {
    class: 'nav-toggle',
    text: '☰',
    attrs: { 'aria-expanded': 'false', 'aria-controls': 'nav', 'aria-label': 'Buka menu navigasi' },
  });
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.textContent = open ? '✕' : '☰';
  });

  const header = h(
    'header',
    { class: 'topbar' },
    h(
      'div',
      { class: 'wrap topbar-inner' },
      h(
        'a',
        { class: 'brand', attrs: { href: '/' } },
        brandMark(),
        h('span', { text: bootstrap.settings.app_name }),
      ),
      nav,
      h(
        'div',
        { class: 'topbar-actions' },
        linkTo('/manual', 'Upload Foto', 'btn sm ghost'),
        linkTo('/booth', 'Mulai Foto', 'btn sm'),
        toggle,
      ),
    ),
  );
  header.querySelector('.brand')?.addEventListener('click', (event) => {
    event.preventDefault();
    navigate('/');
  });

  const footer = h(
    'footer',
    { class: 'footer' },
    h(
      'div',
      { class: 'wrap' },
      h(
        'div',
        { class: 'footer-top' },
        h(
          'div',
          { class: 'footer-about' },
          h('a', { class: 'footer-brand', attrs: { href: '/' } }, brandMark(), bootstrap.settings.app_name),
          h('p', {
            text:
              'Photobooth ringan untuk strip, kolase, polaroid, GIF, dan Live Photo. Tanpa akun, tanpa langganan, foto diproses di perangkatmu sendiri.',
          }),
          h(
            'div',
            { class: 'btn-row' },
            linkTo('/booth', 'Booth Mode', 'btn sm butter'),
            linkTo('/manual', 'Manual Mode', 'btn sm ghost'),
          ),
        ),
        h(
          'div',
          {},
          h('h3', { text: 'Halaman' }),
          h(
            'ul',
            {},
            ...['/tentang:Tentang', '/privasi:Privasi', '/ketentuan:Ketentuan', '/disclaimer:Disclaimer', '/kontak:Kontak'].map(
              (item) => {
                const [href, label] = item.split(':');
                return h('li', {}, linkTo(href, label));
              },
            ),
          ),
        ),
        h(
          'div',
          {},
          h('h3', { text: 'Mode' }),
          h(
            'ul',
            {},
            h('li', {}, linkTo('/booth', 'Booth Mode (kamera otomatis)')),
            h('li', {}, linkTo('/manual', 'Manual Mode (upload & kamera)')),
            h('li', {}, linkTo('/#faq', 'Pertanyaan umum')),
            h('li', {}, linkTo('/kontak', 'Laporkan masalah')),
          ),
        ),
      ),
      h(
        'div',
        { class: 'footer-bottom' },
        h('span', { text: `© ${new Date().getFullYear()} ${bootstrap.settings.app_name}` }),
        h('span', {
          text:
            bootstrap.settings.footer_note ||
            'Dibuat dengan TypeScript, Canvas 2D, dan FastAPI. Tanpa iklan, tanpa pelacak.',
        }),
        // Pintu masuk pengelola konten: sengaja kecil dan tanpa label supaya tidak
        // mengganggu pengunjung. Keamanan tetap di password, sesi, dan CSRF.
        h('a', {
          class: 'footer-i',
          text: 'i',
          attrs: { href: '/admin/login', 'aria-label': 'Informasi situs', title: 'Informasi situs' },
        }),
      ),
    ),
  );
  footer.querySelectorAll<HTMLAnchorElement>('.footer-brand').forEach((anchor) => {
    anchor.addEventListener('click', (event) => {
      event.preventDefault();
      navigate('/');
    });
  });

  const main = h('main', { attrs: { id: 'main' } });
  root.replaceChildren(
    h('a', { class: 'skip-link', text: 'Lewati ke konten', attrs: { href: '#main' } }),
    header,
    main,
    footer,
  );

  const updateActive = (path: string) => {
    const base = '/'.concat(path.split('?')[0].split('/')[1] ?? '');
    navLinks.forEach((anchor, href) => {
      const isActive = base !== '/' && href.startsWith(base) && (base === '/booth' || base === '/manual');
      if (isActive) anchor.setAttribute('aria-current', 'page');
      else anchor.removeAttribute('aria-current');
    });
    nav.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.textContent = '☰';
  };

  return { main, updateActive };
}
