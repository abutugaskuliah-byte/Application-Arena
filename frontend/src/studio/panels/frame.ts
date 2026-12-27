/** Tab Frame: warna, gradasi, pola, frame admin, bingkai, dan frame buatan pengguna. */

import { getAllFrames, usagePing } from '../../lib/assets';
import type { FrameAsset, FrameKind } from '../../lib/types';
import { h, mount, toast } from '../../lib/ui';
import type { StudioCtx } from '../context';
import { PATTERN_OPTIONS } from '../../lib/patterns';
import { button, colorField, emptyState, filePicker, loadingRow, section, segmented, slider, toggle } from '../ui-kit';
import { icon } from '../../lib/icons';

const COLOR_PRESETS = [
  { name: 'Krem', value: '#FFF6EC' },
  { name: 'Pink', value: '#F7C9C1' },
  { name: 'Putih', value: '#FFFFFF' },
  { name: 'Cokelat', value: '#3B2A23' },
  { name: 'Mint', value: '#DDEFE4' },
  { name: 'Mentega', value: '#FBEBC8' },
  { name: 'Awan', value: '#E3EDF7' },
  { name: 'Ceri', value: '#C9484F' },
];

let adminFrameCache: FrameAsset[] | null = null;
let adminCategory = 'semua';

export function framePanel(ctx: StudioCtx): HTMLElement {
  const state = ctx.state();
  const frame = state.frame;
  const kind = frame.kind === 'none' ? 'color' : frame.kind;

  const swatches = h('div', { class: 'asset-grid', attrs: { style: 'grid-template-columns:repeat(auto-fill,minmax(46px,1fr));max-height:none' } });
  COLOR_PRESETS.forEach((preset) => {
    const swatch = h('button', {
      class: 'asset-btn',
      attrs: { type: 'button', 'aria-label': `Warna ${preset.name}`, title: preset.name, 'aria-pressed': String(frame.config.color === preset.value) },
    });
    const inner = h('span', { class: 'color-swatch' });
    inner.style.background = preset.value;
    swatch.append(inner);
    swatch.addEventListener('click', () => {
      applyColor(ctx, preset.value);
      ctx.rerenderPanel();
    });
    swatches.append(swatch);
  });

  const container = h(
    'div',
    {},
    h('h2', { text: 'Frame & latar' }),
    h('p', { class: 'panel-lead', text: 'Frame menentukan warna, pola, atau gambar yang mengisi area di belakang foto.' }),
    segmented({
      value: kind,
      items: [
        { value: 'color', label: 'Warna' },
        { value: 'gradient', label: 'Gradasi' },
        { value: 'pattern', label: 'Pola' },
        { value: 'image', label: 'Gambar' },
        { value: 'overlay', label: 'Overlay' },
      ],
      onChange: (value) => switchKind(ctx, value as FrameKind),
    }),
  );

  if (kind === 'color') {
    container.append(
      section('Warna polos', swatches, colorField({
        label: 'Warna custom',
        value: frame.config.color ?? '#FFF6EC',
        onChange: (value) => applyColor(ctx, value, false),
      })),
    );
  }

  if (kind === 'gradient') {
    container.append(
      section(
        'Gradasi',
        colorField({ label: 'Warna awal', value: frame.config.from ?? '#F7C9C1', onChange: (value) => { ctx.mutate((draft) => { draft.frame.config.from = value; }, 'frame'); ctx.renderPreview(); } }),
        colorField({ label: 'Warna akhir', value: frame.config.to ?? '#FFF6EC', onChange: (value) => { ctx.mutate((draft) => { draft.frame.config.to = value; }, 'frame'); ctx.renderPreview(); } }),
        slider({
          label: 'Arah gradasi',
          min: 0,
          max: 360,
          value: frame.config.angle ?? 160,
          format: (value) => `${value}°`,
          onInput: (value) => {
            ctx.beginGesture();
            ctx.live((draft) => {
              draft.frame.config.angle = value;
            }, 'gradasi');
          },
          onChange: () => ctx.endGesture(),
        }),
      ),
    );
  }

  if (kind === 'pattern') {
    const select = h(
      'select',
      { attrs: { 'aria-label': 'Pilih pola' } },
      ...PATTERN_OPTIONS.map((option) => h('option', { text: option.label, attrs: { value: option.key, selected: option.key === frame.config.pattern } })),
    );
    select.addEventListener('change', () => {
      updateFrame(ctx, (draft) => {
        draft.frame.config.pattern = select.value;
      });
    });
    container.append(
      section(
        'Pola',
        h('div', { class: 'field' }, h('label', { text: 'Jenis pola' }), select),
        colorField({ label: 'Warna pola', value: frame.config.patternColor ?? '#E9827A', onChange: (value) => { ctx.mutate((draft) => { draft.frame.config.patternColor = value; }, 'frame'); ctx.renderPreview(); } }),
        colorField({ label: 'Warna latar', value: frame.config.background ?? '#FFF6EC', onChange: (value) => { ctx.mutate((draft) => { draft.frame.config.background = value; }, 'frame'); ctx.renderPreview(); } }),
        slider({
          label: 'Ukuran pola',
          min: 50,
          max: 220,
          value: frame.config.scale ?? 100,
          format: (value) => `${value}%`,
          onInput: (value) => {
            ctx.beginGesture();
            ctx.live((draft) => {
              draft.frame.config.scale = value;
            }, 'pola');
          },
          onChange: () => ctx.endGesture(),
        }),
      ),
    );
  }

  if (kind === 'image' || kind === 'overlay') {
    container.append(
      section(
        kind === 'image' ? 'Frame gambar penuh' : 'Overlay transparan',
        h('p', { class: 'tiny muted', text: kind === 'image' ? 'Gambar dipakai sebagai latar penuh di belakang foto.' : 'Gambar transparan digambar di atas foto, cocok untuk renda, film strip, atau ornamen sudut.' }),
        frame.asset
          ? h(
              'div',
              { class: 'tool-row' },
              h('img', {
                attrs: { src: frame.asset, alt: 'Frame terpilih', style: 'height:64px;border:2px solid var(--ink);border-radius:8px;background:#fff;padding:4px' },
              }),
              h('span', { class: 'tiny muted', text: frame.name }),
              button('Hapus frame', () => {
                updateFrame(ctx, (draft) => {
                  draft.frame = {
                    id: null,
                    kind: 'color',
                    config: { color: '#FFF6EC', background: '#FFF6EC', border: { width: 0, color: '#3B2A23', radius: 18, style: 'solid' } },
                    asset: null,
                    name: 'Warna dasar',
                  };
                });
              }, { variant: 'quiet', small: true }),
            )
          : h('p', { class: 'tiny muted', text: 'Belum ada gambar. Pilih dari galeri frame admin di bawah atau unggah milikmu.' }),
        slider({
          label: 'Opasitas overlay',
          min: 0,
          max: 100,
          value: Math.round((frame.config.opacity ?? 1) * 100),
          format: (value) => `${value}%`,
          onInput: (value) => {
            ctx.beginGesture();
            ctx.live((draft) => {
              draft.frame.config.opacity = value / 100;
            }, 'opasitas');
          },
          onChange: () => ctx.endGesture(),
        }),
        frame.asset
          ? section(
              'Posisi & rotasi gambar',
              slider({
                label: 'Geser kiri/kanan',
                min: -100,
                max: 100,
                value: Math.round((frame.config.offsetX ?? 0) * 100),
                format: (value) => `${value}%`,
                onInput: (value) => {
                  ctx.beginGesture();
                  ctx.live((draft) => {
                    draft.frame.config.offsetX = value / 100;
                  }, 'geser-frame');
                },
                onChange: () => ctx.endGesture(),
              }),
              slider({
                label: 'Geser atas/bawah',
                min: -100,
                max: 100,
                value: Math.round((frame.config.offsetY ?? 0) * 100),
                format: (value) => `${value}%`,
                onInput: (value) => {
                  ctx.beginGesture();
                  ctx.live((draft) => {
                    draft.frame.config.offsetY = value / 100;
                  }, 'geser-frame');
                },
                onChange: () => ctx.endGesture(),
              }),
              slider({
                label: 'Rotasi gambar',
                min: -180,
                max: 180,
                value: frame.config.rotate ?? 0,
                format: (value) => `${value}°`,
                onInput: (value) => {
                  ctx.beginGesture();
                  ctx.live((draft) => {
                    draft.frame.config.rotate = value;
                  }, 'rotasi-frame');
                },
                onChange: () => ctx.endGesture(),
              }),
              button('Reset posisi', () => {
                ctx.mutate((draft) => {
                  draft.frame.config.offsetX = 0;
                  draft.frame.config.offsetY = 0;
                  draft.frame.config.rotate = 0;
                }, 'reset-frame');
                ctx.rerenderPanel();
              }, { variant: 'quiet', small: true, icon: 'reset' }),
            )
          : null,
      ),
    );
  }

  /* ---- galeri frame admin ---- */
  const adminHost = h('div', {});
  container.append(
    section(
      'Frame dari admin',
      h('p', { class: 'tiny muted', text: 'Thumbnail dimuat bertahap. Gambar ukuran penuh baru diambil saat kamu memilihnya.' }),
      adminHost,
    ),
  );
  void loadAdminFrames(ctx, adminHost);

  /* ---- bingkai tepi ---- */
  const border = state.frame.config.border ?? { width: 0, color: '#3B2A23', radius: 18, style: 'solid' };
  container.append(
    section(
      'Bingkai tepi',
      slider({
        label: 'Ketebalan',
        min: 0,
        max: 48,
        value: border.width,
        format: (value) => `${value} px`,
        onInput: (value) => {
          ctx.beginGesture();
          ctx.live((draft) => {
            draft.frame.config.border = { ...(draft.frame.config.border ?? border), width: value };
          }, 'bingkai');
        },
        onChange: () => ctx.endGesture(),
      }),
      colorField({ label: 'Warna bingkai', value: border.color, onChange: (value) => { ctx.mutate((draft) => { draft.frame.config.border = { ...(draft.frame.config.border ?? border), color: value }; }, 'frame'); ctx.renderPreview(); } }),
      segmented({
        label: 'Gaya garis',
        value: border.style,
        items: [
          { value: 'solid', label: 'Solid' },
          { value: 'dashed', label: 'Putus' },
          { value: 'dotted', label: 'Titik' },
          { value: 'double', label: 'Ganda' },
        ],
        onChange: (value) => updateFrame(ctx, (draft) => { draft.frame.config.border = { ...(draft.frame.config.border ?? border), style: value }; }),
      }),
      slider({
        label: 'Radius sudut',
        min: 0,
        max: 80,
        value: border.radius,
        format: (value) => `${value} px`,
        onInput: (value) => {
          ctx.beginGesture();
          ctx.live((draft) => {
            draft.frame.config.border = { ...(draft.frame.config.border ?? border), radius: value };
          }, 'radius');
        },
        onChange: () => ctx.endGesture(),
      }),
    ),
  );

  container.append(
    section(
      'Latar & bayangan',
      toggle({
        label: 'Latar transparan (PNG)',
        checked: state.transparentBackground,
        hint: 'hasil JPG otomatis diberi latar krem',
        onChange: (checked) => ctx.mutate((draft) => { draft.transparentBackground = checked; }, 'transparan'),
      }),
      toggle({
        label: 'Bayangan strip',
        checked: state.stripShadow,
        onChange: (checked) => ctx.mutate((draft) => { draft.stripShadow = checked; }, 'bayangan'),
      }),
    ),
  );

  container.append(customFrameSection(ctx));
  return container;
}

/* ------------------------------------------------------------- helpers */
function applyColor(ctx: StudioCtx, color: string, rerender = true): void {
  const apply = (draft: ReturnType<StudioCtx['state']>) => {
    draft.frame.kind = 'color';
    draft.frame.asset = null;
    draft.frame.id = null;
    draft.frame.name = 'Warna custom';
    draft.frame.config = {
      ...draft.frame.config,
      color,
      background: color,
    };
  };
  if (rerender) updateFrame(ctx, apply);
  else {
    ctx.mutate(apply, 'frame');
    ctx.renderPreview();
  }
}

function switchKind(ctx: StudioCtx, kind: FrameKind): void {
  updateFrame(ctx, (draft) => {
    draft.frame.kind = kind;
    if (kind === 'color') {
      draft.frame.config.color = draft.frame.config.color ?? '#FFF6EC';
      draft.frame.asset = null;
    }
    if (kind === 'gradient') {
      draft.frame.config.from = draft.frame.config.from ?? '#F7C9C1';
      draft.frame.config.to = draft.frame.config.to ?? '#FFF6EC';
      draft.frame.asset = null;
    }
    if (kind === 'pattern') {
      draft.frame.config.pattern = draft.frame.config.pattern ?? 'polka';
      draft.frame.config.patternColor = draft.frame.config.patternColor ?? '#E9827A';
      draft.frame.config.background = draft.frame.config.background ?? '#FFF6EC';
      draft.frame.asset = null;
    }
  });
}

function updateFrame(ctx: StudioCtx, mutator: (draft: ReturnType<StudioCtx['state']>) => void, reason = 'frame'): void {
  ctx.mutate(mutator, reason);
  ctx.rerenderPanel();
}

async function loadAdminFrames(ctx: StudioCtx, host: HTMLElement): Promise<void> {
  const categories = [
    { slug: 'semua', name: 'Semua' },
    { slug: 'warna', name: 'Warna' },
    { slug: 'gradasi', name: 'Gradasi' },
    { slug: 'pola', name: 'Pola' },
    { slug: 'gambar', name: 'Gambar' },
    { slug: 'overlay', name: 'Overlay' },
  ];
  const chips = h('div', { class: 'gallery-bar', attrs: { role: 'group', 'aria-label': 'Kategori frame' } });
  const gridHost = h('div', {});
  categories.forEach((category) => {
    const chip = h('button', {
      class: 'chip',
      text: category.name,
      attrs: { type: 'button', 'aria-pressed': String(adminCategory === category.slug) },
    });
    chip.addEventListener('click', () => {
      adminCategory = category.slug;
      chips.querySelectorAll('.chip').forEach((node) => node.setAttribute('aria-pressed', 'false'));
      chip.setAttribute('aria-pressed', 'true');
      void renderAdminGrid(ctx, gridHost);
    });
    chips.append(chip);
  });
  mount(host, chips, gridHost);
  mount(gridHost, loadingRow('Memuat frame…'));
  if (!adminFrameCache) {
    try {
      adminFrameCache = await getAllFrames();
    } catch {
      mount(gridHost, emptyState('Gagal memuat frame. Coba lagi nanti.'));
      return;
    }
  }
  await renderAdminGrid(ctx, gridHost);
}

async function renderAdminGrid(ctx: StudioCtx, host: HTMLElement): Promise<void> {
  const frames = (adminFrameCache ?? []).filter(
    (frame) => adminCategory === 'semua' || frame.category === adminCategory || (adminCategory === 'gambar' && frame.kind === 'image') || (adminCategory === 'overlay' && frame.kind === 'overlay'),
  );
  if (!frames.length) {
    mount(host, emptyState('Belum ada frame publish di kategori ini.'));
    return;
  }
  const grid = h('div', { class: 'asset-grid' });
  const state = ctx.state();
  frames.forEach((frame) => {
    const buttonNode = h('button', {
      class: 'asset-btn',
      attrs: {
        type: 'button',
        title: frame.name,
        'aria-label': `Pakai frame ${frame.name}`,
        'aria-pressed': String(state.frame.id === frame.id),
      },
    });
    if (frame.thumb || frame.asset) {
      buttonNode.append(h('img', { attrs: { src: frame.thumb ?? frame.asset ?? '', alt: frame.name, loading: 'lazy' } }));
    } else {
      const swatch = h('span', { class: 'color-swatch' });
      swatch.style.background =
        frame.kind === 'gradient'
          ? `linear-gradient(160deg, ${frame.config.from ?? '#F7C9C1'}, ${frame.config.to ?? '#FFF6EC'})`
          : frame.kind === 'pattern'
            ? frame.config.background ?? '#FFF6EC'
            : frame.config.color ?? '#FFF6EC';
      buttonNode.append(swatch);
    }
    if (frame.badge) buttonNode.append(h('span', { class: 'badge-dot', text: frame.badge }));
    buttonNode.append(h('span', { class: 'asset-name', text: frame.name }));
    buttonNode.addEventListener('click', async () => {
      if (frame.asset) await ctx.refreshAssetImages([frame.asset]);
      ctx.mutate((draft) => {
        draft.frame = {
          id: frame.id,
          kind: frame.kind,
          config: JSON.parse(JSON.stringify(frame.config)),
          asset: frame.asset,
          name: frame.name,
        };
      }, 'pilih-frame');
      usagePing('frame', frame.id);
      ctx.renderPreview();
      ctx.rerenderPanel();
    });
    grid.append(buttonNode);
  });
  mount(host, grid);
}

/* -------------------------------------------------------- frame sendiri */
function customFrameSection(ctx: StudioCtx): HTMLElement {
  const state = ctx.state();
  const host = h('div', { class: 'stack' });
  const picker = filePicker({
    label: 'Frame sendiri (PNG/WebP transparan atau JPG)',
    accept: 'image/png,image/webp,image/jpeg',
    hint: 'Maksimal 4 MB. File hanya dipakai di browser ini dan tidak diunggah ke server.',
    onFiles: async (files) => {
      const file = files[0];
      if (file.size > 4 * 1024 * 1024) {
        toast('Ukuran file lebih dari 4 MB. Perkecil dulu, ya.', { type: 'error' });
        return;
      }
      const dataUrl = await readAsDataUrl(file);
      await ctx.refreshAssetImages([dataUrl]);
      ctx.mutate((draft) => {
        draft.frame = {
          id: null,
          kind: 'overlay',
          config: { ...draft.frame.config, opacity: 1, mode: 'stretch' },
          asset: dataUrl,
          name: file.name,
        };
      }, 'frame-lokal');
      ctx.notify(`Frame "${file.name}" terpasang. Atur mode di bawah.`, 'success');
      ctx.rerenderPanel();
    },
  });
  host.append(picker);

  if (state.frame.asset?.startsWith('data:')) {
    host.append(
      segmented({
        label: 'Mode',
        value: state.frame.kind === 'image' ? 'image' : 'overlay',
        items: [
          { value: 'image', label: 'Latar' },
          { value: 'overlay', label: 'Overlay' },
        ],
        onChange: (value) => {
          ctx.mutate((draft) => {
            draft.frame.kind = value === 'image' ? 'image' : 'overlay';
          }, 'mode-frame');
          ctx.rerenderPanel();
        },
      }),
      h(
        'div',
        { class: 'btn-row' },
        button('Simpan frame ini di perangkat', async () => {
          if (!state.frame.asset) return;
          await ctx.saveLocalAsset('frame', state.frame.name, state.frame.asset);
          ctx.rerenderPanel();
        }, { variant: 'ghost', small: true, icon: 'save' }),
      ),
    );
  }

  const localHost = h('div', {});
  void ctx.listLocalAssets('frame').then((assets) => {
    if (!assets.length) {
      mount(localHost, h('p', { class: 'tiny muted', text: 'Belum ada frame tersimpan di perangkat ini.' }));
      return;
    }
    const grid = h('div', { class: 'asset-grid', attrs: { style: 'max-height:none' } });
    assets.forEach((asset) => {
      const node = h('button', { class: 'asset-btn', attrs: { type: 'button', 'aria-label': `Pakai frame lokal ${asset.name}`, title: asset.name } });
      node.append(h('img', { attrs: { src: asset.dataUrl, alt: asset.name, loading: 'lazy' } }));
      node.append(h('span', { class: 'asset-name', text: asset.name }));
      node.addEventListener('click', async () => {
        await ctx.refreshAssetImages([asset.dataUrl]);
        ctx.mutate((draft) => {
          draft.frame = {
            id: null,
            kind: 'overlay',
            config: { ...draft.frame.config, opacity: 1 },
            asset: asset.dataUrl,
            name: asset.name,
          };
        }, 'frame-lokal');
        ctx.rerenderPanel();
      });
      const remove = h('span', { class: 'slot-del', attrs: { role: 'button', tabindex: '0', 'aria-label': `Hapus frame lokal ${asset.name}` } }, icon('close'));
      remove.addEventListener('click', async (event) => {
        event.stopPropagation();
        await ctx.removeLocalAsset(asset.id);
        node.remove();
      });
      node.append(remove);
      grid.append(node);
    });
    mount(localHost, h('p', { class: 'field-label', text: 'Tersimpan di perangkat' }), grid);
  });

  host.append(section('Frame tersimpan lokal', localHost));
  return section('Frame buatanmu', host);
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('File gagal dibaca.'));
    reader.readAsDataURL(file);
  });
}

export { readAsDataUrl };
