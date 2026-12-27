/** Strip slot foto: pilih, tukar (klik dua kali / drag), dan hapus. */

import { h } from '../lib/ui';
import { icon } from '../lib/icons';
import { movePhoto, removePhoto } from './photos';
import type { StudioCtx } from './context';

export interface SlotStripOptions {
  selected: number | null;
  onSelect: (index: number) => void;
  allowDelete?: boolean;
  allowReorder?: boolean;
}

export function buildSlotStrip(ctx: StudioCtx, options: SlotStripOptions): HTMLElement {
  const state = ctx.state();
  const strip = h('div', {
    class: 'slot-strip',
    attrs: { role: 'list', 'aria-label': 'Slot foto. Klik dua slot untuk menukar urutan, atau seret.' },
  });
  let swapSource: number | null = null;
  let dragFrom: number | null = null;

  state.photos.forEach((photo, index) => {
    const node = h('button', {
      class: 'slot-thumb',
      attrs: {
        type: 'button',
        role: 'listitem',
        draggable: options.allowReorder === false ? 'false' : 'true',
        'aria-label': photo ? `Foto slot ${index + 1}` : `Slot ${index + 1} kosong`,
        'aria-pressed': String(options.selected === index),
      },
      dataset: { empty: String(!photo), selected: String(options.selected === index) },
    });
    if (photo) {
      const image = h('img', { attrs: { src: photo.thumb, alt: `Isi slot ${index + 1}`, loading: 'lazy' } });
      node.append(image);
      node.append(h('span', { class: 'slot-num', text: String(index + 1) }));
      if (options.allowDelete !== false) {
        const del = h('span', {
          class: 'slot-del',
          attrs: { role: 'button', tabindex: '0', 'aria-label': `Hapus foto slot ${index + 1}` },
        }, icon('close', { size: 14 }));
        const remove = (event: Event) => {
          event.stopPropagation();
          event.preventDefault();
          removePhoto(ctx, index);
          options.onSelect(Math.min(index, ctx.state().photos.length - 1));
        };
        del.addEventListener('click', remove);
        del.addEventListener('keydown', (event) => {
          if (event.key === 'Enter' || event.key === ' ') remove(event);
        });
        node.append(del);
      }
    } else {
      node.append(icon('plus', { size: 18, className: 'slot-plus' }));
    }

    node.addEventListener('click', () => {
      if (swapSource !== null && swapSource !== index) {
        const from = swapSource;
        swapSource = null;
        ctx.mutate((draft) => {
          const list = draft.photos.slice();
          const temp = list[from];
          list[from] = list[index];
          list[index] = temp;
          draft.photos = list;
        }, 'tukar-slot');
        options.onSelect(index);
        return;
      }
      if (state.photos[index]) {
        swapSource = index;
        window.setTimeout(() => {
          if (swapSource === index) swapSource = null;
        }, 2500);
      }
      options.onSelect(index);
    });

    node.addEventListener('dragstart', (event) => {
      dragFrom = index;
      node.dataset.dragging = 'true';
      event.dataTransfer?.setData('text/plain', String(index));
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    });
    node.addEventListener('dragend', () => {
      dragFrom = null;
      node.dataset.dragging = 'false';
    });
    node.addEventListener('dragover', (event) => {
      if (dragFrom === null) return;
      event.preventDefault();
      node.style.outline = '3px solid var(--mint)';
    });
    node.addEventListener('dragleave', () => {
      node.style.outline = '';
    });
    node.addEventListener('drop', (event) => {
      event.preventDefault();
      node.style.outline = '';
      if (dragFrom === null || dragFrom === index) return;
      movePhoto(ctx, dragFrom, index);
      dragFrom = null;
      options.onSelect(index);
    });

    strip.append(node);
  });

  return strip;
}
