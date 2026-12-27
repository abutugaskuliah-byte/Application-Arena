/** Tab Foto: urutan slot, potong/geser/putar, filter, dan penyesuaian warna. */

import { PRESETS, getPreset } from '../../lib/filters';
import { ZERO_ADJUSTMENT } from '../../lib/types';
import type { Adjustment, FilterPreset } from '../../lib/types';
import { h, mount, toast } from '../../lib/ui';
import type { StudioCtx } from '../context';
import { addPhotos, acceptString, fileToPhoto, removePhoto } from '../photos';
import { buildSlotStrip } from '../slot-strip';
import { button, filePicker, section, segmented, slider } from '../ui-kit';
import { icon } from '../../lib/icons';

const photosPrefs = new WeakMap<StudioCtx, { selected: number | null }>();

function prefs(ctx: StudioCtx): { selected: number | null } {
  let value = photosPrefs.get(ctx);
  if (!value) {
    const found = ctx.state().photos.findIndex(Boolean);
    value = { selected: found >= 0 ? found : null };
    photosPrefs.set(ctx, value);
  }
  return value;
}

export function photoPanel(ctx: StudioCtx): HTMLElement {
  const state = ctx.state();
  const local = prefs(ctx);
  if (local.selected !== null && local.selected >= state.photos.length) local.selected = null;
  const selected = local.selected;
  const photo = selected !== null ? state.photos[selected] : null;

  const container = h(
    'div',
    {},
    h('h2', { text: 'Foto' }),
    h('p', { class: 'panel-lead', text: 'Atur potongan, urutan, filter, dan warna tiap slot. Foto asli tetap disimpan, jadi filter bisa diganti kapan saja tanpa memotret ulang.' }),
  );

  const strip = buildSlotStrip(ctx, {
    selected,
    onSelect: (index) => {
      local.selected = index;
      ctx.rerenderPanel();
    },
  });
  container.append(strip);

  const uploadInput = h('input', {
    attrs: { type: 'file', accept: acceptString(), multiple: 'true', id: 'photo-add', 'aria-label': 'Tambah foto' },
  });
  uploadInput.addEventListener('change', async () => {
    const files = Array.from(uploadInput.files ?? []);
    uploadInput.value = '';
    if (!files.length) return;
    await ctx.busy('Menambahkan foto…', async () => {
      const photos = [];
      for (const file of files) {
        try {
          photos.push(await fileToPhoto(file));
        } catch (error) {
          toast((error as Error).message, 'error');
        }
      }
      if (photos.length) {
        addPhotos(ctx, photos);
        ctx.notify(`${photos.length} foto ditambahkan.`, 'success');
        ctx.render();
      }
    });
  });
  container.append(
    h(
      'div',
      { class: 'tool-row', attrs: { style: 'margin-block:10px' } },
      h('label', { class: 'btn ghost sm', attrs: { for: 'photo-add' }, text: 'Tambah / ganti foto' }),
      uploadInput,
      button('Ambil dari kamera', () => ctx.setStep('photos'), { variant: 'quiet', small: true, icon: 'camera' }),
    ),
  );

  if (selected === null || !photo) {
    container.append(
      h('div', { class: 'warn-box' }, icon('image', { className: 'warn-icon' }), h('span', { text: 'Pilih slot berisi foto untuk mulai mengatur potongan dan filter. Slot kosong bisa diisi lewat tombol tambah foto.' })),
    );
    return container;
  }

  const slot = state.layout.slots[selected];
  container.append(
    section(
      `Potong & posisi slot ${selected + 1}`,
      slider({
        label: 'Perbesar',
        min: 1,
        max: 3.5,
        step: 0.01,
        value: photo.zoom,
        format: (value) => `${value.toFixed(2)}×`,
        onInput: (value) => {
          ctx.beginGesture();
          ctx.live((draft) => {
            const item = draft.photos[selected];
            if (item) item.zoom = value;
          }, 'zoom');
        },
        onChange: () => ctx.endGesture(),
      }),
      h(
        'div',
        { class: 'row-2' },
        slider({
          label: 'Geser horizontal',
          min: -1,
          max: 1,
          step: 0.01,
          value: photo.offsetX,
          format: (value) => value.toFixed(2),
          onInput: (value) => {
            ctx.beginGesture();
            ctx.live((draft) => { const item = draft.photos[selected]; if (item) item.offsetX = value; }, 'geser');
          },
          onChange: () => ctx.endGesture(),
        }),
        slider({
          label: 'Geser vertikal',
          min: -1,
          max: 1,
          step: 0.01,
          value: photo.offsetY,
          format: (value) => value.toFixed(2),
          onInput: (value) => {
            ctx.beginGesture();
            ctx.live((draft) => { const item = draft.photos[selected]; if (item) item.offsetY = value; }, 'geser');
          },
          onChange: () => ctx.endGesture(),
        }),
      ),
      slider({
        label: 'Rotasi foto',
        min: -180,
        max: 180,
        value: Math.round(photo.rotate),
        format: (value) => `${value}°`,
        onInput: (value) => {
          ctx.beginGesture();
          ctx.live((draft) => { const item = draft.photos[selected]; if (item) item.rotate = value; }, 'rotasi');
        },
        onChange: () => ctx.endGesture(),
      }),
      h(
        'div',
        { class: 'tool-row' },
        button('Putar 90°', () => {
          ctx.mutate((draft) => {
            const item = draft.photos[selected];
            if (item) item.rotate = (item.rotate + 90) % 360;
          }, 'rotasi');
          ctx.rerenderPanel();
        }, { variant: 'ghost', small: true, icon: 'rotate' }),
        button('Balik horizontal', () => {
          ctx.mutate((draft) => {
            const item = draft.photos[selected];
            if (item) item.flipH = !item.flipH;
          }, 'balik');
          ctx.rerenderPanel();
        }, { variant: 'ghost', small: true, icon: 'swap-h' }),
        button('Paskan penuh', () => {
          ctx.mutate((draft) => {
            const item = draft.photos[selected];
            if (!item) return;
            item.zoom = 1;
            item.offsetX = 0;
            item.offsetY = 0;
          }, 'fit');
          ctx.rerenderPanel();
        }, { variant: 'ghost', small: true, icon: 'expand' }),
        button('Hapus foto', () => {
          removePhoto(ctx, selected);
          local.selected = null;
          ctx.render();
        }, { variant: 'danger', small: true, icon: 'trash' }),
      ),
      h('p', {
        class: 'tiny muted',
        text: `Slot ${selected + 1}: ${Math.round(slot.w * (photo.zoom))} × ${Math.round(slot.h * photo.zoom)} px terlihat dari foto ${photo.width} × ${photo.height} px.`,
      }),
    ),
  );

  const presetGrid = h('div', { class: 'gallery-bar', attrs: { role: 'group', 'aria-label': 'Filter foto' } });
  PRESETS.forEach((preset) => {
    const chip = h('button', {
      class: 'chip',
      attrs: { type: 'button', 'aria-pressed': String(photo.preset === preset.id), title: preset.label },
    });
    const thumb = h('img', {
      attrs: { src: photo.thumb, alt: '', style: 'width:28px;height:28px;object-fit:cover;border-radius:5px;border:1.5px solid var(--ink)' },
    });
    thumb.style.filter = preset.filter;
    chip.append(thumb, h('span', { text: preset.label }));
    chip.addEventListener('click', () => {
      ctx.mutate((draft) => {
        const item = draft.photos[selected];
        if (item) item.preset = preset.id as FilterPreset;
      }, 'filter');
      ctx.rerenderPanel();
    });
    presetGrid.append(chip);
  });

  container.append(
    section(
      'Filter',
      h('p', { class: 'tiny muted', text: 'Pratinjau filter memakai fotomu sendiri, bukan contoh orang lain.' }),
      presetGrid,
      h(
        'div',
        { class: 'btn-row' },
        button('Terapkan filter ini ke semua slot', () => {
          const preset = photo.preset;
          ctx.mutate((draft) => {
            draft.photos.forEach((item) => {
              if (item) item.preset = preset;
            });
          }, 'filter-semua');
          ctx.notify('Filter diterapkan ke semua foto.', 'success');
        }, { variant: 'ghost', small: true }),
        button('Reset filter', () => {
          ctx.mutate((draft) => {
            const item = draft.photos[selected];
            if (!item) return;
            item.preset = 'normal';
            item.adjust = { ...ZERO_ADJUSTMENT };
          }, 'reset-filter');
          ctx.rerenderPanel();
        }, { variant: 'quiet', small: true }),
      ),
    ),
  );

  const adjust = photo.adjust;
  const adjustSlider = (key: keyof Adjustment, label: string, min: number, max: number) =>
    slider({
      label,
      min,
      max,
      value: adjust[key],
      format: (value) => (value > 0 ? `+${value}` : String(value)),
      onInput: (value) => {
        ctx.beginGesture();
        ctx.live((draft) => {
          const item = draft.photos[selected];
          if (item) item.adjust[key] = value;
        }, 'penyesuaian');
      },
      onChange: () => ctx.endGesture(),
    });

  container.append(
    section(
      'Penyesuaian manual',
      adjustSlider('brightness', 'Kecerahan', -60, 60),
      adjustSlider('contrast', 'Kontras', -60, 60),
      adjustSlider('saturation', 'Saturasi', -70, 70),
      adjustSlider('temperature', 'Suhu warna', -60, 60),
      adjustSlider('tint', 'Tint', -60, 60),
      adjustSlider('sharpness', 'Ketajaman ringan', 0, 60),
      adjustSlider('blur', 'Blur', 0, 40),
      adjustSlider('vignette', 'Vignette', 0, 100),
      adjustSlider('grain', 'Grain', 0, 100),
      adjustSlider('fade', 'Fade', 0, 100),
      h('p', { class: 'tiny muted', text: 'Blur berguna untuk latar strip, bukan untuk menutupi wajah orang.' }),
      h(
        'div',
        { class: 'btn-row' },
        button('Salin penyesuaian ke semua', () => {
          const source = { ...adjust, preset: photo.preset };
          ctx.mutate((draft) => {
            draft.photos.forEach((item) => {
              if (!item) return;
              item.adjust = { ...source };
              item.preset = source.preset;
            });
          }, 'salin-penyesuaian');
          ctx.notify('Penyesuaian disalin ke semua foto.', 'success');
        }, { variant: 'ghost', small: true }),
        button('Reset penyesuaian', () => {
          ctx.mutate((draft) => {
            const item = draft.photos[selected];
            if (item) item.adjust = { ...ZERO_ADJUSTMENT };
          }, 'reset-penyesuaian');
          ctx.rerenderPanel();
        }, { variant: 'quiet', small: true }),
      ),
    ),
  );

  container.append(
    section(
      'Urutan & tambahan',
      segmented({
        label: 'Geser slot',
        value: 'none',
        items: [
          { value: 'left', label: 'Kiri' },
          { value: 'right', label: 'Kanan' },
        ],
        onChange: (value) => {
          const target = value === 'left' ? selected - 1 : selected + 1;
          if (target < 0 || target >= state.photos.length) return;
          ctx.mutate((draft) => {
            const list = draft.photos.slice();
            const temp = list[selected];
            list[selected] = list[target];
            list[target] = temp;
            draft.photos = list;
          }, 'tukar-slot');
          local.selected = target;
          ctx.rerenderPanel();
        },
      }),
      filePicker({
        label: 'Ganti foto slot ini',
        accept: acceptString(),
        hint: 'Foto baru menggantikan slot yang sedang dipilih.',
        onFiles: async (files) => {
          await ctx.busy('Memuat foto…', async () => {
            try {
              const newPhoto = await fileToPhoto(files[0]);
              ctx.mutate((draft) => {
                draft.photos[selected] = newPhoto;
              }, 'ganti-foto');
              ctx.notify('Slot diperbarui.', 'success');
              ctx.render();
            } catch (error) {
              toast((error as Error).message, 'error');
            }
          });
        },
      }),
    ),
  );

  void mount;
  void getPreset;
  return container;
}
