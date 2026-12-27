/** Titik masuk dashboard admin (bundle terpisah dari aplikasi publik). */

import { h, mount, toast } from '../lib/ui';
import { icon } from '../lib/icons';
import { errorMessage, logout, me, type AdminUser } from './api';
import { announcementsSection, categoriesSection, messagesSection } from './content';
import { dashboardSection } from './dashboard';
import { effectsSection } from './effects';
import { fontsSection } from './fonts';
import { framesSection } from './frames';
import { layoutsSection } from './layouts';
import { renderLogin } from './login';
import { settingsSection } from './settings';
import { stickersSection } from './stickers';

type SectionHandler = (host: HTMLElement, goTo: (section: string) => void) => Promise<void>;

interface SectionDef {
  id: string;
  label: string;
  group: string;
  run: SectionHandler;
}

const SECTIONS: SectionDef[] = [
  { id: 'dashboard', label: 'Ringkasan', group: 'Umum', run: (host, goTo) => dashboardSection(host, goTo) },
  { id: 'frames', label: 'Frame', group: 'Konten', run: (host) => framesSection(host) },
  { id: 'stickers', label: 'Stiker', group: 'Konten', run: (host) => stickersSection(host) },
  { id: 'layouts', label: 'Layout', group: 'Konten', run: (host) => layoutsSection(host) },
  { id: 'fonts', label: 'Font', group: 'Konten', run: (host) => fontsSection(host) },
  { id: 'effects', label: 'Efek wajah', group: 'Konten', run: (host) => effectsSection(host) },
  { id: 'categories', label: 'Kategori & tag', group: 'Kurasi', run: (host) => categoriesSection(host) },
  { id: 'announcements', label: 'Pengumuman', group: 'Kurasi', run: (host) => announcementsSection(host) },
  { id: 'messages', label: 'Pesan kontak', group: 'Kurasi', run: (host) => messagesSection(host) },
  { id: 'settings', label: 'Pengaturan', group: 'Sistem', run: (host) => settingsSection(host) },
];

let currentUser: AdminUser | null = null;
let contentHost: HTMLElement | null = null;
let navHost: HTMLElement | null = null;

function sectionFromHash(): string {
  const raw = location.hash.replace(/^#\/?/, '').trim();
  return SECTIONS.some((section) => section.id === raw) ? raw : 'dashboard';
}

export function goTo(id: string): void {
  location.hash = `#/${id}`;
}

function renderNav(activeId: string): void {
  if (!navHost) return;
  const groups = new Map<string, SectionDef[]>();
  SECTIONS.forEach((section) => {
    const list = groups.get(section.group) ?? [];
    list.push(section);
    groups.set(section.group, list);
  });
  const nodes: Node[] = [];
  groups.forEach((sections, group) => {
    nodes.push(h('span', { class: 'adm-nav-group', text: group }));
    sections.forEach((section) => {
      nodes.push(
        h('button', {
          class: `adm-nav-item${section.id === activeId ? ' is-active' : ''}`,
          text: section.label,
          attrs: { type: 'button', 'aria-current': section.id === activeId ? 'page' : null },
          on: { click: () => goTo(section.id) },
        }),
      );
    });
  });
  mount(navHost, ...nodes);
}

async function openSection(id: string): Promise<void> {
  if (!contentHost) return;
  const section = SECTIONS.find((item) => item.id === id) ?? SECTIONS[0];
  renderNav(section.id);
  document.title = `${section.label} — Admin LensaStrip`;
  try {
    await section.run(contentHost, (target) => goTo(target));
  } catch (error) {
    mount(
      contentHost,
      h(
        'div',
        { class: 'adm-error-box' },
        h('h2', { text: 'Bagian ini gagal dimuat' }),
        h('p', { text: errorMessage(error) }),
        h('button', { class: 'adm-btn', text: 'Muat ulang', attrs: { type: 'button' }, on: { click: () => void openSection(section.id) } }),
      ),
    );
  }
}

function renderShell(): void {
  const app = document.getElementById('admin-app');
  if (!app) return;
  navHost = h('nav', { class: 'adm-nav', attrs: { 'aria-label': 'Navigasi admin' } });
  contentHost = h('div', { class: 'adm-content', attrs: { id: 'adm-content' } });

  const logoutButton = h('button', { class: 'adm-nav-item adm-nav-logout', text: 'Keluar', attrs: { type: 'button' } });
  logoutButton.addEventListener('click', async () => {
    try {
      await logout();
    } catch {
      /* sesi mungkin sudah habis */
    }
    currentUser = null;
    renderLogin(boot);
  });

  const sidebar = h(
    'aside',
    { class: 'adm-side' },
    h(
      'div',
      { class: 'adm-brand' },
      h('span', { class: 'adm-logo-dot' }),
      h('div', {}, h('strong', { text: 'LensaStrip' }), h('span', { class: 'adm-hint', text: 'Panel admin' })),
    ),
    navHost,
    h(
      'div',
      { class: 'adm-side-foot' },
      h('a', { class: 'adm-nav-item', attrs: { href: '/' }, text: 'Buka aplikasi publik' }),
      logoutButton,
      h('span', { class: 'adm-hint', text: currentUser ? `Masuk sebagai ${currentUser.email}` : '' }),
    ),
  );

  const topbar = h(
    'header',
    { class: 'adm-topbar' },
    h('button', { class: 'adm-burger', attrs: { type: 'button', 'aria-label': 'Buka menu' }, on: { click: () => sidebar.classList.toggle('is-open') } }, icon('menu', { size: 22 })),
    h('div', { class: 'adm-topbar-title' }, h('strong', { text: 'Dashboard konten' }), h('span', { class: 'adm-hint', text: 'Perubahan langsung tampil di aplikasi publik' })),
    h('div', { class: 'adm-topbar-actions' }, h('a', { class: 'adm-btn adm-btn-sm', attrs: { href: '/', target: '_blank', rel: 'noopener' }, text: 'Lihat situs' })),
  );

  mount(app, h('div', { class: 'adm-shell' }, sidebar, h('div', { class: 'adm-main' }, topbar, contentHost)));
}

async function boot(): Promise<void> {
  try {
    const data = await me();
    currentUser = data.user;
    renderShell();
    window.removeEventListener('hashchange', onHashChange);
    window.addEventListener('hashchange', onHashChange);
    await openSection(sectionFromHash());
  } catch {
    currentUser = null;
    renderLogin(boot);
  }
}

function onHashChange(): void {
  if (!currentUser) return;
  if (!contentHost) {
    renderShell();
  }
  void openSection(sectionFromHash());
}

window.addEventListener('ls:unauthorized', () => {
  if (!currentUser) return;
  currentUser = null;
  toast('Sesi admin sudah berakhir. Silakan masuk lagi.', { type: 'info' });
  renderLogin(boot);
});

window.addEventListener('error', (event) => {
  console.error('[admin]', event.error ?? event.message);
});

void boot();
