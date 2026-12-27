/** Kerangka halaman publik: topbar, footer, dan helper navigasi. */

import { getBootstrap } from './assets';
import { h } from './ui';
import { icon } from './icons';

export const NAV_ITEMS = [
  { href: '/booth', label: 'Booth Mode' },
  { href: '/manual', label: 'Manual Mode' },
  { href: '/#galeri', label: 'Galeri' },
  { href: '/tentang', label: 'Tentang' },
  { href: '/kontak', label: 'Kontak' },
];

export function brandMark(): SVGSVGElement {
  const wrapper = document.createElement('span');
  wrapper.innerHTML =
    '<svg viewBox="0 0 64 64" role="img" focusable="false" aria-hidden="true">' +
    '<rect x="13" y="5" width="38" height="54" rx="4" fill="#FBF3E3" stroke="#3B2A21" stroke-width="2.4"/>' +
    '<rect x="19" y="11" width="26" height="14" rx="1.6" fill="#E8A3AA"/>' +
    '<rect x="19" y="28" width="26" height="14" rx="1.6" fill="#E4B95B"/>' +
    '<rect x="19" y="45" width="18" height="6" rx="1.4" fill="#96A582"/>' +
    '<path d="M41 46c1.6 1.3 3 2.6 4.4 4" stroke="#3B2A21" stroke-width="2" stroke-linecap="round"/>' +
    '</svg>';
  const svg = wrapper.querySelector('svg') as SVGSVGElement;
  svg.setAttribute('class', 'brand-mark');
  return svg;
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
    attrs: { 'aria-expanded': 'false', 'aria-controls': 'nav', 'aria-label': 'Buka menu navigasi' },
  }, icon('menu', { size: 22 }));
  const setToggle = (open: boolean) => {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Tutup menu navigasi' : 'Buka menu navigasi');
    toggle.replaceChildren(icon(open ? 'close' : 'menu', { size: 22 }));
  };
  toggle.addEventListener('click', () => {
    const open = nav.classList.toggle('open');
    setToggle(open);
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
        { class: 'foot-slip' },
        h(
          'div',
          { class: 'foot-main' },
          h(
            'a',
            { class: 'footer-brand', attrs: { href: '/' } },
            brandMark(),
            h('strong', { text: bootstrap.settings.app_name }),
            h('span', { class: 'foot-tag', text: 'photobooth kertas' }),
          ),
          h('p', {
            class: 'foot-note',
            text:
              bootstrap.settings.footer_note ||
              'Photobooth kecil di browser. Foto tinggal di perangkatmu; yang menumpang server cuma isi lemari dan tautan QR yang umurnya 24 jam.',
          }),
          h(
            'nav',
            { class: 'foot-links', attrs: { 'aria-label': 'Tautan footer' } },
            ...['/booth:Booth Mode', '/manual:Manual Mode', '/#galeri:Isi lemari', '/tentang:Tentang', '/kontak:Kontak', '/privasi:Privasi', '/ketentuan:Ketentuan', '/disclaimer:Disclaimer'].map((item) => {
              const [href, label] = item.split(':');
              return linkTo(href, label);
            }),
          ),
        ),
        h(
          'div',
          { class: 'foot-sign' },
          h('span', { class: 'foot-scribble', attrs: { 'aria-hidden': 'true' } }, icon('heart', { size: 15 })),
          h('span', { text: `© ${new Date().getFullYear()} ${bootstrap.settings.app_name}` }),
          h('span', { class: 'foot-dot', attrs: { 'aria-hidden': 'true' } }),
          h('span', { text: 'dibuat pakai TypeScript + Canvas' }),
          // Pintu masuk pengelola konten: sengaja kecil dan tanpa label supaya tidak
          // mengganggu pengunjung. Keamanan tetap di password, sesi, dan CSRF.
          h('a', {
            class: 'footer-i',
            text: 'i',
            attrs: { href: '/admin/login', 'aria-label': 'Informasi situs', title: 'Informasi situs' },
          }),
        ),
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
    setToggle(false);
  };

  return { main, updateActive };
}
