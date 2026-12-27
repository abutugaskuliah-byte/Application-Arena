/** Halaman studio: langkah layout → foto → editor, dipakai Booth & Manual Mode. */

import { getBootstrap, getFonts, getLayouts, clearAssetCaches, ensureDefaultFonts, ensureFont, loadAssetImage } from '../lib/assets';
import { Camera, ClipRecorder } from '../lib/camera';
import { clearDraft, deleteLocalAsset, listLocalAssets, loadDraft, saveLocalAsset, type LocalAsset } from '../lib/idb';
import { renderLayoutThumb, renderSession, type RenderAssets } from '../lib/render';
import { createSession, hydrateSession, SessionStore, type Mutator, type SerializedSession } from '../lib/state';
import type { AppSettings, EditorTab, Layout, SessionState } from '../lib/types';
import { confirmDialog, dialog, h, isDialogOpen, mount, toast } from '../lib/ui';
import type { Step, StudioCtx } from '../studio/context';
import { renderEditorPanel, EDITOR_TABS } from '../studio/editor';
import { renderPhotoStep } from '../studio/photo-step';
import { attachPreviewInteractions } from '../studio/preview-interact';
import { button, emptyState, loadingRow } from '../studio/ui-kit';

const STEPS: Array<{ key: Step; label: string }> = [
  { key: 'layout', label: 'Pilih layout' },
  { key: 'photos', label: 'Ambil / unggah foto' },
  { key: 'editor', label: 'Edit & unduh' },
];

export function studioPage(mode: 'booth' | 'manual'): { node: HTMLElement; cleanup: () => void } {
  const studio = new Studio(mode);
  return { node: studio.root, cleanup: () => studio.destroy() };
}

class Studio implements StudioCtx {
  readonly mode: 'booth' | 'manual';
  readonly root = h('div', { class: 'studio wrap' });
  readonly canvas = document.createElement('canvas');
  readonly camera = new Camera();
  readonly clip = new ClipRecorder();
  store!: SessionStore;
  settings!: AppSettings;
  layouts: Layout[] = [];
  images = new Map<string, CanvasImageSource>();
  fonts = new Map<number, string>();
  selection: { stickerId: string | null; textId: string | null } = { stickerId: null, textId: null };
  step: Step = 'layout';
  tab: EditorTab = 'layout';
  selectedLayoutId: number | null = null;
  private busyCount = 0;
  private busyNode: HTMLElement | null = null;
  private keyHandler = (event: KeyboardEvent) => this.onKeyDown(event);
  private destroyed = false;
  private detachPreview: () => void = () => undefined;

  constructor(mode: 'booth' | 'manual') {
    this.mode = mode;
    this.canvas.setAttribute('role', 'img');
    this.canvas.setAttribute('aria-label', 'Pratinjau hasil photobooth');
    void this.init();
  }

  /* ------------------------------------------------------------- siklus */
  private async init(): Promise<void> {
    this.renderLoading();
    try {
      const [bootstrap, layouts] = await Promise.all([getBootstrap(true), getLayouts(true)]);
      this.settings = bootstrap.settings;
      this.layouts = layouts;
      await ensureDefaultFonts();
      const fallback = this.pickDefaultLayout();
      this.selectedLayoutId = fallback?.id ?? null;
      this.store = new SessionStore(
        createSession(fallback ?? this.emptyLayout(), this.mode),
      );
      this.detachPreview = attachPreviewInteractions(this);
      document.addEventListener('keydown', this.keyHandler);
      await this.offerDraftResume();
      if (!this.destroyed) {
        this.step = 'layout';
        this.render();
      }
    } catch (error) {
      mount(
        this.root,
        h(
          'div',
          { class: 'panel', attrs: { style: 'margin-block:24px' } },
          h('h1', { text: 'Studio tidak bisa dibuka' }),
          h('p', { class: 'muted', text: (error as Error).message }),
          button('Coba lagi', () => location.reload()),
          h('a', { class: 'btn ghost', text: 'Ke beranda', attrs: { href: '/' }, style: { marginLeft: '10px' } }),
        ),
      );
    }
  }

  private async offerDraftResume(): Promise<void> {
    const draft = await loadDraft<SerializedSession>();
    if (!draft || !draft.photos.some(Boolean)) return;
    const saved = new Date(draft.savedAt);
    const answer = await dialog({
      title: 'Lanjutkan sesi tersimpan?',
      body: h(
        'div',
        { class: 'stack' },
        h('p', {
          text: `Ada draft sesi ${draft.mode === 'booth' ? 'Booth' : 'Manual'} Mode dari ${saved.toLocaleString('id-ID')} di browser ini.`,
        }),
        h('p', {
          class: 'tiny muted',
          text: 'Draft disimpan lokal di perangkatmu. Kamu bisa melanjutkan atau memulai sesi baru tanpa menghapus foto lain yang sudah diunduh.',
        }),
      ),
      actions: [
        { label: 'Mulai baru', value: 'new', variant: 'ghost' },
        { label: 'Lanjutkan draft', value: 'resume' },
      ],
    });
    if (answer === 'resume') {
      try {
        const state = await hydrateSession(draft);
        this.store.replace(state);
        this.selectedLayoutId = state.layoutId;
        this.step = 'editor';
        this.tab = 'photo';
        toast('Draft dilanjutkan.', { type: 'success' });
      } catch {
        toast('Draft tidak bisa dibuka, mulai sesi baru saja.', { type: 'error' });
        await clearDraft();
      }
    } else {
      await clearDraft();
    }
  }

  private pickDefaultLayout(): Layout | null {
    const preferred = this.mode === 'booth' ? 'strip-3-v' : 'strip-4-v';
    return (
      this.layouts.find((layout) => layout.slug === preferred) ??
      this.layouts.find((layout) => layout.slot_count === 3) ??
      this.layouts[0] ??
      null
    );
  }

  private emptyLayout(): Layout {
    return {
      id: 0,
      name: 'Layout kosong',
      slug: 'kosong',
      category: 'strip',
      slot_count: 1,
      width: 620,
      height: 700,
      definition: {
        width: 620,
        height: 700,
        background: { type: 'solid', color: '#FFF6EC' },
        gap: 0,
        slots: [{ id: 's1', x: 40, y: 40, w: 540, h: 540, radius: 8, rotate: 0, mask: 'rounded' }],
        footer: { x: 40, y: 600, w: 540, h: 80, align: 'center' },
      },
    };
  }

  destroy(): void {
    this.destroyed = true;
    this.camera.stop();
    void this.clip.stop();
    document.removeEventListener('keydown', this.keyHandler);
    this.detachPreview();
    this.busyNode?.remove();
  }

  /* --------------------------------------------------------------- state */
  state(): SessionState {
    return this.store.state;
  }

  mutate(fn: Mutator, reason = 'ubah'): void {
    this.store.mutate(fn, reason);
    this.renderPreview();
  }

  live(fn: Mutator, reason = 'ubah'): void {
    this.store.live(fn, reason);
    this.renderPreview();
  }

  beginGesture(): void {
    this.store.beginGesture();
  }

  endGesture(): void {
    this.store.endGesture();
  }

  updateSettings(settings: AppSettings): void {
    this.settings = settings;
  }

  notify(message: string, type: 'info' | 'success' | 'error' = 'info'): void {
    toast(message, { type });
  }

  select(kind: 'sticker' | 'text' | null, id: string | null = null): void {
    this.selection.stickerId = kind === 'sticker' ? id : null;
    this.selection.textId = kind === 'text' ? id : null;
  }

  /* -------------------------------------------------------------- render */
  private renderLoading(): void {
    mount(this.root, loadingRow('Menyiapkan studio…'));
  }

  render(): void {
    if (this.destroyed) return;
    const content =
      this.step === 'layout'
        ? this.renderLayoutStep()
        : this.step === 'photos'
          ? renderPhotoStep(this)
          : this.renderEditorStep();
    mount(this.root, this.stepsBar(), content);
    if (this.step === 'editor') this.renderPreview();
  }

  private stepsBar(): HTMLElement {
    const bar = h('div', { class: 'studio-bar' }, h('div', { class: 'steps', attrs: { 'aria-label': 'Langkah pengerjaan' } }));
    const steps = bar.querySelector('.steps') as HTMLElement;
    STEPS.forEach((step, index) => {
      const currentIndex = STEPS.findIndex((item) => item.key === this.step);
      const state = step.key === this.step ? 'active' : index < currentIndex ? 'done' : 'todo';
      const pill = h(
        'span',
        { class: 'step-pill', dataset: { state } },
        h('span', { class: 'num', text: String(index + 1) }),
        h('span', { text: step.label }),
      );
      steps.append(pill);
    });
    bar.append(
      h(
        'div',
        { class: 'btn-row' },
        this.step !== 'layout'
          ? button('Layout', () => this.setStep('layout'), { variant: 'ghost', small: true, icon: '▦' })
          : null,
        this.step === 'layout'
          ? button(this.mode === 'booth' ? 'Ke kamera' : 'Mulai unggah', () => this.setStep('photos'), {
              small: true,
              icon: this.mode === 'booth' ? '📷' : '🖼️',
            })
          : null,
        this.store.state.photos.some(Boolean)
          ? button('Edit & unduh', () => this.goDone(), { small: true, icon: '✂️' })
          : null,
        button('Sesi baru', () => this.requestNewSession(), { variant: 'quiet', small: true }),
      ),
    );
    return bar;
  }

  setStep(step: Step): void {
    this.step = step;
    if (step === 'editor' && this.tab === 'done') this.tab = 'layout';
    this.render();
  }

  setTab(tab: EditorTab): void {
    this.tab = tab;
    this.step = 'editor';
    this.render();
  }

  goDone(): void {
    this.tab = 'done';
    this.step = 'editor';
    this.render();
  }

  rerenderPanel(): void {
    if (this.step !== 'editor') {
      this.render();
      return;
    }
    const host = this.root.querySelector<HTMLElement>('#panel-host');
    if (!host) {
      this.render();
      return;
    }
    mount(host, renderEditorPanel(this, this.tab));
  }

  /* ---------------------------------------------------------- langkah 1 */
  private layoutCategory = 'semua';

  private renderLayoutStep(): HTMLElement {
    const categories = ['semua', ...Array.from(new Set(this.layouts.map((layout) => layout.category)))];
    const chips = h('div', { class: 'gallery-bar', attrs: { role: 'group', 'aria-label': 'Kategori layout' } });
    categories.forEach((category) => {
      const chip = h('button', {
        class: 'chip',
        text: category === 'semua' ? 'Semua layout' : category.charAt(0).toUpperCase() + category.slice(1),
        attrs: { type: 'button', 'aria-pressed': String(this.layoutCategory === category) },
      });
      chip.addEventListener('click', () => {
        this.layoutCategory = category;
        this.render();
      });
      chips.append(chip);
    });

    const visible = this.layouts.filter(
      (layout) => this.layoutCategory === 'semua' || layout.category === this.layoutCategory,
    );
    const grid = h('div', { class: 'layout-list', attrs: { style: 'max-height:none' } });
    if (visible.length === 0) grid.append(emptyState('Belum ada layout publish untuk kategori ini.'));
    visible.forEach((layout) => {
      const thumb = h('canvas', { attrs: { 'aria-hidden': 'true' } });
      renderLayoutThumb(thumb, layout.definition);
      const label = h('span', { class: 'asset-name', text: `${layout.name} · ${layout.slot_count} foto` });
      const btn = h('button', { class: 'layout-btn', attrs: { type: 'button', 'aria-pressed': String(this.selectedLayoutId === layout.id), title: layout.name } }, thumb, label);
      btn.addEventListener('click', () => {
        this.selectedLayoutId = layout.id;
        if (this.store.state.photos.some(Boolean)) {
          void this.applyLayout(layout, true);
        } else {
          this.applyLayoutToState(layout);
        }
        this.render();
      });
      grid.append(btn);
    });

    const selected = this.layouts.find((layout) => layout.id === this.selectedLayoutId) ?? this.layouts[0];
    const info = selected
      ? h(
          'div',
          { class: 'info-card' },
          h('h3', { text: selected.name }),
          h('p', {
            class: 'tiny muted',
            text: `${selected.slot_count} slot foto · kanvas ${selected.width} × ${selected.height} px · kategori ${selected.category}`,
          }),
          h('p', {
            class: 'tiny muted',
            text:
              this.mode === 'booth'
                ? 'Sekali tekan, kamera memotret semua slot berurutan dengan hitung mundur.'
                : 'Kamu bisa mengunggah beberapa foto sekaligus atau memotret satu per satu.',
          }),
        )
      : null;

    return h(
      'div',
      { class: 'section', attrs: { style: 'padding-top:8px' } },
      h(
        'div',
        { class: 'section-head' },
        h(
          'div',
          {},
          h('span', { class: 'kicker', text: this.mode === 'booth' ? 'Booth Mode' : 'Manual Mode' }),
          h('h1', { text: 'Pilih layout dulu' }),
          h('p', {
            text:
              this.mode === 'booth'
                ? 'Layout menentukan berapa jepretan yang diambil kamera. Semua layout di bawah sudah aktif dan bisa dipakai.'
                : 'Pilih bentuk hasil yang kamu mau. Foto yang sudah diunggah akan mengisi slot dari urutan pertama.',
          }),
        ),
      ),
      chips,
      h('div', { class: 'studio-grid' }, h('div', { class: 'panel' }, grid), h('div', { class: 'stack' }, info, this.shortcutCard())),
    );
  }

  private shortcutCard(): HTMLElement {
    return h(
      'div',
      { class: 'info-card' },
      h('h3', { text: this.mode === 'booth' ? 'Sebelum mulai' : 'Tips unggah' }),
      h(
        'ul',
        { class: 'muted tiny' },
        ...(this.mode === 'booth'
          ? [
              'Izinkan akses kamera saat browser bertanya.',
              'Timer, mirror, dan jeda bisa diatur di langkah berikutnya.',
              'Kalau kamera ditolak, kamu tetap bisa memakai Manual Mode.',
            ]
          : [
              'Format foto: JPG, PNG, WebP, AVIF. Maksimal 25 MB per file.',
              'Foto otomatis mengisi slot kosong berikutnya.',
              'Urutan slot bisa ditukar lewat tab Foto.',
            ]
        ).map((item) => h('li', { text: item })),
      ),
    );
  }

  private applyLayoutToState(layout: Layout): void {
    const next = createSession(layout, this.mode);
    this.store.replace(next);
    this.selectedLayoutId = layout.id;
    this.tab = 'layout';
  }

  private async applyLayout(layout: Layout, confirmNeeded: boolean): Promise<void> {
    if (confirmNeeded) {
      const confirmed = await confirmDialog({
        title: `Ganti ke layout ${layout.name}?`,
        body: 'Foto yang sudah diambil tetap disimpan selama jumlah slot baru cukup. Foto pada slot yang tidak ada lagi akan dilepas dari hasil (masih bisa diambil ulang).',
        confirmLabel: 'Ganti layout',
      });
      if (!confirmed) {
        this.render();
        return;
      }
    }
    this.mutate((draft) => {
      draft.layout = JSON.parse(JSON.stringify(layout.definition));
      draft.layoutId = layout.id;
      draft.layoutName = layout.name;
      const slots = draft.layout.slots.length;
      const photos = draft.photos.slice(0, slots);
      while (photos.length < slots) photos.push(null);
      draft.photos = photos;
      this.selectedLayoutId = layout.id;
    }, 'ganti-layout');
    this.tab = 'layout';
    this.render();
  }

  /* ---------------------------------------------------------- langkah 3 */
  private renderEditorStep(): HTMLElement {
    const preview = this.previewCard();
    const tabBar = h('div', { class: 'tabs', attrs: { role: 'tablist', 'aria-label': 'Tab editor' } });
    EDITOR_TABS.forEach((tab) => {
      const tabButton = h(
        'button',
        {
          class: 'tab',
          attrs: { type: 'button', role: 'tab', 'aria-selected': String(this.tab === tab.key), id: `tab-${tab.key}` },
        },
        h('span', { class: 'tab-emoji', text: tab.emoji, attrs: { 'aria-hidden': 'true' } }),
        h('span', { text: tab.label }),
      );
      tabButton.addEventListener('click', () => this.setTab(tab.key));
      tabBar.append(tabButton);
    });

    const panel = h(
      'section',
      { class: 'panel', attrs: { role: 'tabpanel', 'aria-labelledby': `tab-${this.tab}` } },
      tabBar,
      h('div', { attrs: { id: 'panel-host' } }, renderEditorPanel(this, this.tab)),
    );

    return h('div', { class: 'studio-grid', attrs: { style: 'margin-top:12px' } }, preview, panel);
  }

  private previewCard(): HTMLElement {
    const state = this.state();
    const filled = state.photos.filter(Boolean).length;
    const total = state.photos.length;
    const stage = h('div', { class: 'preview-stage' });
    stage.append(this.canvas);
    this.renderPreview();

    const undoButton = h('button', {
      class: 'icon-btn',
      text: '↶',
      attrs: { 'aria-label': 'Undo', title: 'Undo (Ctrl+Z)', type: 'button' },
    });
    undoButton.disabled = !this.store.canUndo;
    undoButton.addEventListener('click', () => {
      this.store.undo();
      this.render();
    });

    const redoButton = h('button', {
      class: 'icon-btn',
      text: '↷',
      attrs: { 'aria-label': 'Redo', title: 'Redo (Ctrl+Shift+Z)', type: 'button' },
    });
    redoButton.disabled = !this.store.canRedo;
    redoButton.addEventListener('click', () => {
      this.store.redo();
      this.render();
    });

    const resetButton = h('button', {
      class: 'icon-btn',
      text: '⟲',
      attrs: { 'aria-label': 'Reset editor', title: 'Reset editor', type: 'button' },
    });
    resetButton.addEventListener('click', () => {
      void this.resetEditor();
    });

    return h(
      'div',
      { class: 'preview-card' },
      h(
        'div',
        { class: 'preview-head' },
        h('h2', { text: 'Pratinjau hasil' }),
        h('div', { class: 'tool-row' }, undoButton, redoButton, resetButton),
      ),
      stage,
      h(
        'div',
        { class: 'tool-row', attrs: { style: 'margin-top:8px' } },
        button('Muat ulang aset', () => void this.reloadAssetList(), { variant: 'quiet', small: true, icon: '⟳', title: 'Ambil konten terbaru dari server' }),
        h('span', { class: 'tiny muted', text: 'Kalau frame atau stiker baru belum muncul.' }),
      ),
      h(
        'div',
        { class: 'preview-meta' },
        h('span', { text: `${state.layoutName} · ${filled}/${total} foto terisi` }),
        h('span', { class: 'tiny', text: `${state.layout.width} × ${state.layout.height} px` }),
      ),
      h(
        'div',
        { class: 'preview-actions', attrs: { style: 'margin-top:10px' } },
        button('Lanjut ke hasil', () => this.goDone(), { small: true }),
        button('Ambil lagi', () => this.setStep('photos'), { variant: 'ghost', small: true }),
      ),
    );
  }

  private async resetEditor(): Promise<void> {
    const confirmed = await confirmDialog({
      title: 'Reset pengaturan editor?',
      body: 'Frame, stiker, teks, filter, dan footer kembali ke awal. Foto yang sudah diambil tetap ada.',
      confirmLabel: 'Reset',
      danger: true,
    });
    if (!confirmed) return;
    const layout = this.layouts.find((item) => item.id === this.state().layoutId) ?? this.layouts[0];
    const photos = this.state().photos;
    const next = createSession(layout ?? this.emptyLayout(), this.mode);
    next.photos = photos;
    next.layout = JSON.parse(JSON.stringify(this.state().layout));
    next.layoutName = this.state().layoutName;
    this.store.replace(next);
    this.tab = 'layout';
    this.render();
    toast('Editor direset. Foto tetap aman.', { type: 'success' });
  }

  /* ------------------------------------------------------------- render */
  private assetsNow(): RenderAssets {
    return {
      images: this.images,
      appName: this.settings.app_name,
      logoMain: this.settings.logo_main,
      logoAlt: this.settings.logo_alt,
      footerNote: this.settings.footer_note,
      fonts: this.fonts,
    };
  }

  renderPreview(): void {
    if (!this.store || !this.settings) return;
    const state = this.state();
    const maxEdge = Math.max(state.layout.width, state.layout.height);
    const scale = Math.min(1, 1000 / maxEdge);
    renderSession(this.canvas, state, this.assetsNow(), { scale, showSafeArea: false });
  }

  async refreshAssetImages(urls: Array<string | null | undefined>): Promise<void> {
    const pending = urls.filter((url): url is string => !!url && !this.images.has(url));
    await Promise.all(
      pending.map(async (url) => {
        try {
          this.images.set(url, await loadAssetImage(url));
        } catch {
          this.notify('Satu aset gagal dimuat. Coba muat ulang pratinjau.', 'error');
        }
      }),
    );
    this.renderPreview();
  }

  async reloadAssetList(): Promise<void> {
    clearAssetCaches();
    const [bootstrap, layouts] = await Promise.all([getBootstrap(true), getLayouts(true)]);
    this.settings = bootstrap.settings;
    this.layouts = layouts;
    await getFonts(true);
    this.notify('Konten terbaru dimuat.', 'success');
    this.render();
  }

  async loadFont(fontId: number): Promise<void> {
    const fonts = await getFonts();
    const font = fonts.find((item) => item.id === fontId);
    if (!font) return;
    const family = await ensureFont(font);
    this.fonts.set(font.id, family);
    this.renderPreview();
  }

  async saveLocalAsset(kind: LocalAsset['kind'], name: string, dataUrl: string, mime = 'image/png'): Promise<LocalAsset | null> {
    try {
      const asset: LocalAsset = {
        id: `${kind}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        kind,
        name,
        dataUrl,
        mime,
        createdAt: new Date().toISOString(),
      };
      await saveLocalAsset(asset);
      this.notify(`"${name}" disimpan di perangkat ini.`, 'success');
      return asset;
    } catch {
      this.notify('Gagal menyimpan ke penyimpanan lokal browser.', 'error');
      return null;
    }
  }

  async listLocalAssets(kind: LocalAsset['kind']): Promise<LocalAsset[]> {
    return listLocalAssets(kind);
  }

  async removeLocalAsset(id: string): Promise<void> {
    await deleteLocalAsset(id);
    this.rerenderPanel();
  }

  /* --------------------------------------------------------------- busy */
  async busy<T>(label: string, task: () => Promise<T>): Promise<T> {
    this.busyCount += 1;
    if (!this.busyNode) {
      this.busyNode = h(
        'div',
        { class: 'modal-backdrop', attrs: { role: 'status', 'aria-live': 'polite' } },
        h(
          'div',
          { class: 'modal', attrs: { style: 'text-align:center;max-width:360px' } },
          h('span', { class: 'spinner lg' }),
          h('p', { attrs: { style: 'margin-top:14px;font-weight:700' }, text: label }),
        ),
      );
      document.body.append(this.busyNode);
    } else {
      const labelNode = this.busyNode.querySelector('p');
      if (labelNode) labelNode.textContent = label;
    }
    try {
      return await task();
    } finally {
      this.busyCount -= 1;
      if (this.busyCount <= 0) {
        this.busyCount = 0;
        this.busyNode?.remove();
        this.busyNode = null;
      }
    }
  }

  /* ------------------------------------------------------------- sesi */
  async requestNewSession(): Promise<void> {
    const state = this.state();
    const hasPhotos = state.photos.some(Boolean);
    if (hasPhotos && !state.downloaded) {
      const confirmed = await confirmDialog({
        title: 'Hasil belum diunduh. Mulai sesi baru?',
        body: 'Foto dan pengaturan di sesi ini akan hilang dari layar. Kalau belum diunduh, kamu bisa kembali dan mengunduhnya dulu.',
        confirmLabel: 'Ya, sesi baru',
        danger: true,
      });
      if (!confirmed) return;
    }
    await clearDraft();
    this.camera.stop();
    void this.clip.stop();
    const layout = this.layouts.find((item) => item.id === this.selectedLayoutId) ?? this.pickDefaultLayout();
    this.store.replace(createSession(layout ?? this.emptyLayout(), this.mode));
    this.selectedLayoutId = layout?.id ?? null;
    this.selection = { stickerId: null, textId: null };
    this.step = 'layout';
    this.tab = 'layout';
    this.render();
    toast('Sesi baru siap.', { type: 'success' });
  }

  markDownloaded(): void {
    this.store.markDownloaded();
  }

  /* ----------------------------------------------------------- keyboard */
  private onKeyDown(event: KeyboardEvent): void {
    if (isDialogOpen() || this.step !== 'editor') return;
    const target = event.target as HTMLElement | null;
    const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
    const meta = event.ctrlKey || event.metaKey;

    if (meta && event.key.toLowerCase() === 'z') {
      if (typing) return;
      event.preventDefault();
      if (event.shiftKey) this.store.redo();
      else this.store.undo();
      this.render();
      return;
    }
    if (meta && event.key.toLowerCase() === 'y') {
      if (typing) return;
      event.preventDefault();
      this.store.redo();
      this.render();
      return;
    }
    if (event.key === 'Escape') {
      if (typing) {
        (target as HTMLInputElement).blur();
        return;
      }
      this.select(null);
      this.rerenderPanel();
      return;
    }
    if (typing) return;

    if (event.key === 'Delete' || event.key === 'Backspace') {
      const stickerId = this.selection.stickerId;
      const textId = this.selection.textId;
      if (!stickerId && !textId) return;
      event.preventDefault();
      this.mutate((draft) => {
        draft.stickers = draft.stickers.filter((item) => item.id !== stickerId);
        draft.texts = draft.texts.filter((item) => item.id !== textId);
      }, 'hapus-lapisan');
      this.select(null);
      this.rerenderPanel();
      return;
    }

    const step = event.shiftKey ? 12 : 4;
    const deltas: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const delta = deltas[event.key];
    if (!delta) return;
    const sticker = this.state().stickers.find((item) => item.id === this.selection.stickerId);
    const text = this.state().texts.find((item) => item.id === this.selection.textId);
    if (!sticker && !text) return;
    event.preventDefault();
    this.mutate((draft) => {
      const draftSticker = draft.stickers.find((item) => item.id === this.selection.stickerId);
      const draftText = draft.texts.find((item) => item.id === this.selection.textId);
      if (draftSticker) {
        draftSticker.x += delta[0];
        draftSticker.y += delta[1];
      }
      if (draftText) {
        draftText.x += delta[0];
        draftText.y += delta[1];
      }
    }, 'geser-lapisan');
    this.renderPreview();
  }
}
