/** Panel editor bersama untuk Booth & Manual Mode. */

import { renderLayoutThumb } from '../lib/render';
import type { EditorTab, Layout } from '../lib/types';
import { h } from '../lib/ui';
import { icon } from '../lib/icons';
import type { IconName } from '../lib/icons';
import type { StudioCtx } from './context';
import { emptyState, button } from './ui-kit';
import { framePanel } from './panels/frame';
import { stickerPanel } from './panels/sticker';
import { textPanel } from './panels/text';
import { photoPanel } from './panels/photo';
import { effectPanel } from './panels/effect';
import { donePanel } from './panels/done';

export const EDITOR_TABS: Array<{ key: EditorTab; label: string; icon: IconName }> = [
  { key: 'layout', label: 'Layout', icon: 'layout' },
  { key: 'frame', label: 'Frame', icon: 'frame' },
  { key: 'sticker', label: 'Stiker', icon: 'sticker' },
  { key: 'text', label: 'Teks', icon: 'type' },
  { key: 'photo', label: 'Foto', icon: 'image' },
  { key: 'effect', label: 'Efek', icon: 'sparkle' },
  { key: 'done', label: 'Selesai', icon: 'download' },
];

export function renderEditorPanel(ctx: StudioCtx, tab: EditorTab): HTMLElement {
  switch (tab) {
    case 'frame':
      return framePanel(ctx);
    case 'sticker':
      return stickerPanel(ctx);
    case 'text':
      return textPanel(ctx);
    case 'photo':
      return photoPanel(ctx);
    case 'effect':
      return effectPanel(ctx);
    case 'done':
      return donePanel(ctx);
    default:
      return layoutPanel(ctx);
  }
}

/* --------------------------------------------------------------- layout */
let layoutCategory = 'semua';

function layoutPanel(ctx: StudioCtx): HTMLElement {
  const state = ctx.state();
  const categories = ['semua', ...Array.from(new Set(ctx.layouts.map((layout) => layout.category)))];
  const chips = h('div', { class: 'gallery-bar', attrs: { role: 'group', 'aria-label': 'Kategori layout' } });
  categories.forEach((category) => {
    const chip = h('button', {
      class: 'chip',
      text: category === 'semua' ? 'Semua' : category.charAt(0).toUpperCase() + category.slice(1),
      attrs: { type: 'button', 'aria-pressed': String(layoutCategory === category) },
    });
    chip.addEventListener('click', () => {
      layoutCategory = category;
      ctx.rerenderPanel();
    });
    chips.append(chip);
  });

  const grid = h('div', { class: 'layout-list' });
  const visible = ctx.layouts.filter(
    (layout) => layoutCategory === 'semua' || layout.category === layoutCategory,
  );
  if (!visible.length) grid.append(emptyState('Belum ada layout di kategori ini.'));
  visible.forEach((layout) => {
    const thumb = h('canvas', { attrs: { 'aria-hidden': 'true' } });
    renderLayoutThumb(thumb, layout.definition, '#E9827A');
    const node = h(
      'button',
      {
        class: 'layout-btn',
        attrs: { type: 'button', 'aria-pressed': String(state.layoutId === layout.id), title: `${layout.name} · ${layout.slot_count} slot` },
      },
      thumb,
      h('span', { class: 'asset-name', text: `${layout.name}` }),
    );
    node.addEventListener('click', () => void applyLayout(ctx, layout));
    grid.append(node);
  });

  return h(
    'div',
    {},
    h('h2', { text: 'Layout' }),
    h('p', {
      class: 'panel-lead',
      text: `Sekarang: ${state.layoutName} (${state.photos.length} slot). Mengganti layout mempertahankan foto yang sudah ada selama slotnya cukup.`,
    }),
    chips,
    grid,
    h(
      'div',
      { class: 'warn-box', attrs: { style: 'margin-top:14px' } },
      icon('info', { className: 'warn-icon' }),
      h('span', {
        text: 'Layout bebas tersedia dari 1 sampai 8 slot di kategori Bebas. Ukuran kanvas mengikuti layout yang dipilih, jadi hasil unduhan menyesuaikan bentuk strip.',
      }),
    ),
  );
}

async function applyLayout(ctx: StudioCtx, layout: Layout): Promise<void> {
  const state = ctx.state();
  if (state.layoutId === layout.id) return;
  const hasPhotos = state.photos.some(Boolean);
  if (hasPhotos) {
    const { confirmDialog } = await import('../lib/ui');
    const confirmed = await confirmDialog({
      title: `Pakai layout ${layout.name}?`,
      body: 'Foto tetap dipertahankan sesuai urutan slot. Foto pada slot yang hilang akan dilepas dari hasil, tapi tidak dihapus dari perangkat ini.',
      confirmLabel: 'Pakai layout',
    });
    if (!confirmed) return;
  }
  ctx.mutate((draft) => {
    draft.layout = JSON.parse(JSON.stringify(layout.definition));
    draft.layoutId = layout.id;
    draft.layoutName = layout.name;
    const photos = draft.photos.slice(0, draft.layout.slots.length);
    while (photos.length < draft.layout.slots.length) photos.push(null);
    draft.photos = photos;
  }, 'ganti-layout');
  ctx.setTab('layout');
}

export { button };
