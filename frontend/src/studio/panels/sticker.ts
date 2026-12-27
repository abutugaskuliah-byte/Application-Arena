/** Tab Stiker: stiker admin, stiker buatan pengguna, dan pengaturan lapisan. */

import { getBootstrap, getStickers, usagePing } from '../../lib/assets';
import { newStickerLayer } from '../../lib/state';
import type { StickerAsset } from '../../lib/types';
import { clamp, confirmDialog, h, mount, promptDialog, toast } from '../../lib/ui';
import type { StudioCtx } from '../context';
import { button, emptyState, filePicker, iconButton, loadingRow, section, segmented, slider } from '../ui-kit';
import { icon } from '../../lib/icons';

const pageState = new Map<StudioCtx, { category: string; page: number; items: StickerAsset[]; hasMore: boolean }>();

export function stickerPanel(ctx: StudioCtx): HTMLElement {
  const state = ctx.state();
  const selected = state.stickers.find((item) => item.id === ctx.selection.stickerId) ?? null;
  const container = h(
    'div',
    {},
    h('h2', { text: 'Stiker' }),
    h('p', { class: 'panel-lead', text: 'Tambah stiker, geser langsung di pratinjau, dan atur ukuran atau rotasinya di sini.' }),
  );

  /* ---- galeri stiker admin ---- */
  const galleryHost = h('div', {});
  container.append(section('Galeri stiker', galleryHost));
  void renderGallery(ctx, galleryHost);

  /* ---- lapisan ---- */
  const layerHost = h('div', {});
  container.append(section(`Lapisan stiker (${state.stickers.length})`, layerHost));
  renderLayers(ctx, layerHost);

  if (selected) {
    container.append(
      section(
        `Atur "${selected.name}"`,
        slider({
          label: 'Ukuran',
          min: 5,
          max: 90,
          value: Math.round((selected.w / state.layout.width) * 100),
          format: (value) => `${value}% lebar`,
          onInput: (value) => {
            ctx.beginGesture();
            ctx.live((draft) => {
              const layer = draft.stickers.find((item) => item.id === selected.id);
              if (!layer) return;
              const ratio = layer.h / layer.w;
              layer.w = (value / 100) * draft.layout.width;
              layer.h = layer.w * ratio;
            }, 'ukuran-stiker');
          },
          onChange: () => ctx.endGesture(),
        }),
        slider({
          label: 'Rotasi',
          min: -180,
          max: 180,
          value: Math.round(selected.rotate),
          format: (value) => `${value}°`,
          onInput: (value) => {
            ctx.beginGesture();
            ctx.live((draft) => {
              const layer = draft.stickers.find((item) => item.id === selected.id);
              if (layer) layer.rotate = value;
            }, 'rotasi-stiker');
          },
          onChange: () => ctx.endGesture(),
        }),
        slider({
          label: 'Opasitas',
          min: 10,
          max: 100,
          value: Math.round(selected.opacity * 100),
          format: (value) => `${value}%`,
          onInput: (value) => {
            ctx.beginGesture();
            ctx.live((draft) => {
              const layer = draft.stickers.find((item) => item.id === selected.id);
              if (layer) layer.opacity = value / 100;
            }, 'opasitas-stiker');
          },
          onChange: () => ctx.endGesture(),
        }),
        h(
          'div',
          { class: 'row-2' },
          slider({
            label: 'Geser X',
            min: -10,
            max: 110,
            value: Math.round((selected.x / state.layout.width) * 100),
            format: (value) => `${value}%`,
            onInput: (value) => {
              ctx.beginGesture();
              ctx.live((draft) => {
                const layer = draft.stickers.find((item) => item.id === selected.id);
                if (layer) layer.x = (value / 100) * draft.layout.width;
              }, 'geser-stiker');
            },
            onChange: () => ctx.endGesture(),
          }),
          slider({
            label: 'Geser Y',
            min: -10,
            max: 110,
            value: Math.round((selected.y / state.layout.height) * 100),
            format: (value) => `${value}%`,
            onInput: (value) => {
              ctx.beginGesture();
              ctx.live((draft) => {
                const layer = draft.stickers.find((item) => item.id === selected.id);
                if (layer) layer.y = (value / 100) * draft.layout.height;
              }, 'geser-stiker');
            },
            onChange: () => ctx.endGesture(),
          }),
        ),
        h(
          'div',
          { class: 'tool-row' },
          button('Balik horizontal', () => {
            ctx.mutate((draft) => {
              const layer = draft.stickers.find((item) => item.id === selected.id);
              if (layer) layer.flipH = !layer.flipH;
            }, 'balik-stiker');
            ctx.rerenderPanel();
          }, { variant: 'ghost', small: true, icon: 'swap-h' }),
          button('Balik vertikal', () => {
            ctx.mutate((draft) => {
              const layer = draft.stickers.find((item) => item.id === selected.id);
              if (layer) layer.flipV = !layer.flipV;
            }, 'balik-stiker');
            ctx.rerenderPanel();
          }, { variant: 'ghost', small: true, icon: 'swap-v' }),
          button(selected.locked ? 'Buka kunci' : 'Kunci posisi', () => {
            ctx.mutate((draft) => {
              const layer = draft.stickers.find((item) => item.id === selected.id);
              if (layer) layer.locked = !layer.locked;
            }, 'kunci-stiker');
            ctx.rerenderPanel();
          }, { variant: 'ghost', small: true, icon: selected.locked ? 'unlock' : 'lock' }),
          button('Duplikat', () => {
            ctx.mutate((draft) => {
              const layer = draft.stickers.find((item) => item.id === selected.id);
              if (!layer) return;
              draft.stickers.push({
                ...layer,
                id: `sticker-${Math.random().toString(36).slice(2, 9)}`,
                x: layer.x + 24,
                y: layer.y + 24,
              });
            }, 'duplikat-stiker');
            ctx.rerenderPanel();
          }, { variant: 'ghost', small: true, icon: 'copy' }),
          button('Hapus', () => {
            ctx.mutate((draft) => {
              draft.stickers = draft.stickers.filter((item) => item.id !== selected.id);
            }, 'hapus-stiker');
            ctx.select(null);
            ctx.rerenderPanel();
          }, { variant: 'danger', small: true, icon: 'trash' }),
        ),
      ),
    );
  } else {
    container.append(
      h('div', { class: 'warn-box' }, icon('tap', { className: 'warn-icon' }), h('span', { text: 'Pilih stiker di pratinjau atau tambahkan dari galeri untuk mengatur ukuran, rotasi, dan opasitasnya.' })),
    );
  }

  container.append(customStickerSection(ctx));
  return container;
}

/* ------------------------------------------------------------- gallery */
async function renderGallery(ctx: StudioCtx, host: HTMLElement): Promise<void> {
  let info = pageState.get(ctx);
  if (!info) {
    info = { category: 'semua', page: 0, items: [], hasMore: true };
    pageState.set(ctx, info);
  }
  const bootstrap = await getBootstrap();
  const categories = [
    { slug: 'semua', name: 'Semua' },
    ...bootstrap.categories.filter((category) => category.kind === 'sticker'),
  ];
  const chips = h('div', { class: 'gallery-bar', attrs: { role: 'group', 'aria-label': 'Kategori stiker' } });
  categories.forEach((category) => {
    const chip = h('button', {
      class: 'chip',
      text: category.name,
      attrs: { type: 'button', 'aria-pressed': String(info!.category === category.slug) },
    });
    chip.addEventListener('click', () => {
      info!.category = category.slug;
      info!.page = 0;
      info!.items = [];
      info!.hasMore = true;
      void renderGallery(ctx, host);
    });
    chips.append(chip);
  });

  const gridHost = h('div', {});
  const moreBtn = h('div', { class: 'tool-row', attrs: { style: 'margin-top:10px' } });
  mount(host, chips, gridHost, moreBtn);
  mount(gridHost, loadingRow('Memuat stiker…'));

  if (info.page === 0) {
    try {
      const result = await getStickers({ category: info.category, page: 1, perPage: 36 });
      info.items = result.items;
      info.page = 1;
      info.hasMore = result.has_more;
    } catch {
      mount(gridHost, emptyState('Gagal memuat stiker. Coba lagi nanti.'));
      return;
    }
  }

  const grid = h('div', { class: 'asset-grid' });
  if (!info.items.length) grid.append(emptyState('Belum ada stiker publish di kategori ini.'));
  info.items.forEach((asset) => {
    const node = h('button', {
      class: 'asset-btn',
      attrs: { type: 'button', title: asset.name, 'aria-label': `Tambah stiker ${asset.name}` },
    });
    node.append(h('img', { attrs: { src: asset.thumb ?? asset.asset, alt: asset.name, loading: 'lazy' } }));
    node.addEventListener('click', async () => {
      await ctx.refreshAssetImages([asset.asset]);
      ctx.mutate((draft) => {
        draft.stickers.push(newStickerLayer(asset.asset, asset.name, draft.layout.width));
      }, 'tambah-stiker');
      const layers = ctx.state().stickers;
      const last = layers[layers.length - 1];
      if (last) ctx.select('sticker', last.id);
      usagePing('sticker', asset.id);
      ctx.renderPreview();
      ctx.rerenderPanel();
    });
    grid.append(node);
  });
  mount(gridHost, grid);

  if (info.hasMore) {
    moreBtn.append(
      button('Muat stiker lagi', async () => {
        try {
          const result = await getStickers({ category: info!.category, page: info!.page + 1, perPage: 36 });
          info!.items.push(...result.items);
          info!.page += 1;
          info!.hasMore = result.has_more;
          await renderGallery(ctx, host);
        } catch {
          toast('Gagal memuat stiker berikutnya.', { type: 'error' });
        }
      }, { variant: 'ghost', small: true }),
    );
  }
}

/* -------------------------------------------------------------- layers */
function renderLayers(ctx: StudioCtx, host: HTMLElement): void {
  const state = ctx.state();
  if (!state.stickers.length) {
    mount(host, h('p', { class: 'tiny muted', text: 'Belum ada stiker di kanvas.' }));
    return;
  }
  const list = h('div', { class: 'stack' });
  state.stickers.forEach((layer, index) => {
    const row = h(
      'div',
      { class: 'tool-row', attrs: { style: 'justify-content:space-between;border:2px solid var(--ink);border-radius:10px;padding:6px 10px' } },
      h(
        'button',
        {
          class: 'tool-row',
          attrs: { type: 'button', style: 'background:none;border:0;cursor:pointer;font-weight:650;gap:8px' },
        },
        h('img', { attrs: { src: layer.src, alt: '', style: 'width:26px;height:26px;object-fit:contain' } }),
        h('span', { text: `${index + 1}. ${layer.name}` }),
        layer.locked ? icon('lock', { size: 14, className: 'tiny-icon' }) : null,
      ),
    );
    row.querySelector('button')?.addEventListener('click', () => {
      ctx.select('sticker', layer.id);
      ctx.rerenderPanel();
    });
    const actions = h('div', { class: 'tool-row' });
    actions.append(
      iconButton('up', 'Naikkan lapisan', () => moveLayer(ctx, index, index + 1), { variant: 'quiet', small: true }),
      iconButton('down', 'Turunkan lapisan', () => moveLayer(ctx, index, index - 1), { variant: 'quiet', small: true }),
      iconButton('close', 'Hapus stiker', () => {
        ctx.mutate((draft) => {
          draft.stickers = draft.stickers.filter((item) => item.id !== layer.id);
        }, 'hapus-stiker');
        if (ctx.selection.stickerId === layer.id) ctx.select(null);
        ctx.rerenderPanel();
      }, { variant: 'quiet', small: true }),
    );
    row.append(actions);
    list.append(row);
  });
  mount(host, list);
}

function moveLayer(ctx: StudioCtx, from: number, to: number): void {
  const length = ctx.state().stickers.length;
  if (to < 0 || to >= length) return;
  ctx.mutate((draft) => {
    const [item] = draft.stickers.splice(from, 1);
    draft.stickers.splice(to, 0, item);
  }, 'urut-stiker');
  ctx.rerenderPanel();
}

/* ------------------------------------------------------- stiker sendiri */
interface ShapeOptions {
  shape: 'none' | 'circle' | 'rounded' | 'heart' | 'star' | 'oval';
  removeBg: boolean;
  bgColor: string;
  tolerance: number;
}

function processSticker(file: File, options: ShapeOptions): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(url);
      const size = Math.min(1024, Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas tidak tersedia.'));
        return;
      }
      const scale = Math.min(size / image.naturalWidth, size / image.naturalHeight);
      const w = image.naturalWidth * scale;
      const h = image.naturalHeight * scale;
      const x = (size - w) / 2;
      const y = (size - h) / 2;

      if (options.removeBg) {
        const temp = document.createElement('canvas');
        temp.width = size;
        temp.height = size;
        const tctx = temp.getContext('2d');
        if (tctx) {
          tctx.drawImage(image, x, y, w, h);
          const data = tctx.getImageData(0, 0, size, size);
          const target = hexToRgb(options.bgColor);
          for (let i = 0; i < data.data.length; i += 4) {
            const dr = data.data[i] - target[0];
            const dg = data.data[i + 1] - target[1];
            const db = data.data[i + 2] - target[2];
            const distance = Math.sqrt(dr * dr + dg * dg + db * db);
            if (distance < options.tolerance) {
              data.data[i + 3] = 0;
            } else if (distance < options.tolerance * 1.35) {
              data.data[i + 3] = Math.round((255 * (distance - options.tolerance)) / (options.tolerance * 0.35));
            }
          }
          tctx.putImageData(data, 0, 0);
          ctx.drawImage(temp, 0, 0);
        }
      } else {
        ctx.drawImage(image, x, y, w, h);
      }

      if (options.shape !== 'none') {
        const shapeCanvas = document.createElement('canvas');
        shapeCanvas.width = size;
        shapeCanvas.height = size;
        const sctx = shapeCanvas.getContext('2d');
        if (sctx) {
          drawShape(sctx, options.shape, size);
          sctx.globalCompositeOperation = 'source-in';
          sctx.drawImage(canvas, 0, 0);
          resolve(shapeCanvas.toDataURL('image/png'));
          return;
        }
      }
      resolve(canvas.toDataURL('image/png'));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gambar tidak bisa dibaca.'));
    };
    image.src = url;
  });
}

function drawShape(ctx: CanvasRenderingContext2D, shape: ShapeOptions['shape'], size: number): void {
  const s = size * 0.92;
  const offset = (size - s) / 2;
  const cx = size / 2;
  const cy = size / 2;
  ctx.beginPath();
  if (shape === 'circle') ctx.arc(cx, cy, s / 2, 0, Math.PI * 2);
  else if (shape === 'oval') ctx.ellipse(cx, cy, s / 2, s / 2.8, 0, 0, Math.PI * 2);
  else if (shape === 'rounded') ctx.roundRect(offset, offset, s, s, size * 0.14);
  else if (shape === 'heart') {
    const r = s * 0.52;
    ctx.moveTo(cx, cy + r * 0.9);
    ctx.bezierCurveTo(cx - r * 1.7, cy - r * 0.35, cx - r * 0.6, cy - r * 1.55, cx, cy - r * 0.5);
    ctx.bezierCurveTo(cx + r * 0.6, cy - r * 1.55, cx + r * 1.7, cy - r * 0.35, cx, cy + r * 0.9);
  } else {
    const outer = s / 2;
    const inner = outer * 0.46;
    for (let i = 0; i < 10; i += 1) {
      const radius = i % 2 === 0 ? outer : inner;
      const angle = (Math.PI / 5) * i - Math.PI / 2;
      const px = cx + Math.cos(angle) * radius;
      const py = cy + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
  ctx.fillStyle = '#fff';
  ctx.fill();
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  return [
    parseInt(full.slice(0, 2), 16) || 0,
    parseInt(full.slice(2, 4), 16) || 0,
    parseInt(full.slice(4, 6), 16) || 0,
  ];
}

function customStickerSection(ctx: StudioCtx): HTMLElement {
  const options: ShapeOptions = { shape: 'none', removeBg: false, bgColor: '#FFFFFF', tolerance: 42 };
  let currentFile: File | null = null;
  const preview = h('div', { attrs: { style: 'display:none;text-align:center' } });
  const previewImage = h('img', { attrs: { alt: 'Pratinjau stiker', style: 'max-height:110px;margin-inline:auto;border:2px solid var(--ink);border-radius:10px;background:repeating-conic-gradient(#eee 0% 25%, #fff 0% 50%) 50% / 12px 12px;padding:4px' } });
  preview.append(previewImage);

  const shapeSelect = segmented({
    label: 'Potong bentuk',
    value: options.shape,
    items: [
      { value: 'none', label: 'Utuh' },
      { value: 'circle', label: 'Lingkaran' },
      { value: 'rounded', label: 'Kotak' },
      { value: 'heart', label: 'Hati' },
      { value: 'star', label: 'Bintang' },
      { value: 'oval', label: 'Oval' },
    ],
    onChange: async (value) => {
      options.shape = value as ShapeOptions['shape'];
      await refresh();
    },
  });

  const bgColorInput = h('input', { attrs: { type: 'color', value: options.bgColor, 'aria-label': 'Warna latar yang dihapus' } });
  bgColorInput.addEventListener('input', async () => {
    options.bgColor = bgColorInput.value;
    if (options.removeBg) await refresh();
  });
  const pickFromImage = button('Ambil warna dari sudut gambar', () => {
    if (!currentFile) return;
    const image = new Image();
    const url = URL.createObjectURL(currentFile);
    image.onload = () => {
      URL.revokeObjectURL(url);
      const canvas = document.createElement('canvas');
      canvas.width = image.naturalWidth;
      canvas.height = image.naturalHeight;
      const ctx2 = canvas.getContext('2d');
      if (!ctx2) return;
      ctx2.drawImage(image, 0, 0);
      const pixel = ctx2.getImageData(2, 2, 1, 1).data;
      const hex = `#${[pixel[0], pixel[1], pixel[2]].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
      options.bgColor = hex;
      bgColorInput.value = hex;
      options.removeBg = true;
      bgToggleInput.checked = true;
      void refresh();
    };
    image.src = url;
  });

  const bgToggleInput = h('input', { attrs: { type: 'checkbox' } });
  bgToggleInput.addEventListener('change', async () => {
    options.removeBg = bgToggleInput.checked;
    await refresh();
  });

  const toleranceInput = h('input', { attrs: { type: 'range', min: '10', max: '120', value: String(options.tolerance) } });
  toleranceInput.addEventListener('input', async () => {
    options.tolerance = Number(toleranceInput.value);
    if (options.removeBg) await refresh();
  });

  const refresh = async () => {
    if (!currentFile) return;
    try {
      const dataUrl = await processSticker(currentFile, options);
      previewImage.src = dataUrl;
      preview.style.display = 'block';
    } catch (error) {
      toast((error as Error).message, 'error');
    }
  };

  const picker = filePicker({
    label: 'Stiker sendiri (PNG/WebP/JPG)',
    accept: 'image/png,image/webp,image/jpeg',
    hint: 'JPG dipotong bentuk di bawah. Hapus latar bisa dicoba dengan memilih warna latar dan toleransi.',
    onFiles: async (files) => {
      currentFile = files[0];
      if (currentFile.size > 6 * 1024 * 1024) {
        toast('Ukuran file lebih dari 6 MB. Perkecil dulu, ya.', { type: 'error' });
        currentFile = null;
        return;
      }
      await refresh();
    },
  });

  const addButton = button('Tambahkan ke kanvas', async () => {
    if (!currentFile) {
      toast('Pilih gambar stiker dulu.', 'error');
      return;
    }
    const dataUrl = await processSticker(currentFile, options);
    await ctx.refreshAssetImages([dataUrl]);
    ctx.mutate((draft) => {
      draft.stickers.push(newStickerLayer(dataUrl, currentFile?.name ?? 'Stiker', draft.layout.width));
    }, 'stiker-lokal');
    const layers = ctx.state().stickers;
    ctx.select('sticker', layers[layers.length - 1].id);
    ctx.renderPreview();
    ctx.rerenderPanel();
  }, { icon: 'plus' });

  const saveButton = button('Simpan ke perangkat', async () => {
    if (!currentFile) return;
    const name = await promptDialog({
      title: 'Nama stiker',
      label: 'Simpan stiker ini dengan nama apa?',
      value: currentFile.name.replace(/\.[^.]+$/, ''),
      maxlength: 40,
    });
    if (!name) return;
    const dataUrl = await processSticker(currentFile, options);
    await ctx.saveLocalAsset('sticker', name, dataUrl);
    ctx.rerenderPanel();
  }, { variant: 'ghost', icon: 'save' });

  const localHost = h('div', {});
  void ctx.listLocalAssets('sticker').then((assets) => {
    if (!assets.length) {
      mount(localHost, h('p', { class: 'tiny muted', text: 'Belum ada stiker tersimpan di perangkat ini.' }));
      return;
    }
    const grid = h('div', { class: 'asset-grid', attrs: { style: 'max-height:none' } });
    assets.forEach((asset) => {
      const node = h('button', { class: 'asset-btn', attrs: { type: 'button', 'aria-label': `Tambah stiker lokal ${asset.name}`, title: asset.name } });
      node.append(h('img', { attrs: { src: asset.dataUrl, alt: asset.name, loading: 'lazy' } }));
      node.append(h('span', { class: 'asset-name', text: asset.name }));
      node.addEventListener('click', async () => {
        await ctx.refreshAssetImages([asset.dataUrl]);
        ctx.mutate((draft) => {
          draft.stickers.push(newStickerLayer(asset.dataUrl, asset.name, draft.layout.width));
        }, 'stiker-lokal');
        ctx.renderPreview();
        ctx.rerenderPanel();
      });
      const remove = h('span', { class: 'slot-del', attrs: { role: 'button', tabindex: '0', 'aria-label': `Hapus stiker lokal ${asset.name}` } }, icon('close'));
      remove.addEventListener('click', async (event) => {
        event.stopPropagation();
        const confirmed = await confirmDialog({
          title: 'Hapus stiker lokal?',
          body: `"${asset.name}" akan dihapus dari perangkat ini.`,
          confirmLabel: 'Hapus',
          danger: true,
        });
        if (!confirmed) return;
        await ctx.removeLocalAsset(asset.id);
        node.remove();
      });
      node.append(remove);
      grid.append(node);
    });
    mount(localHost, h('p', { class: 'field-label', text: 'Stiker tersimpan di perangkat' }), grid);
  });

  return section(
    'Stiker buatanmu',
    picker,
    preview,
    shapeSelect,
    h('label', { class: 'check' }, bgToggleInput, h('span', { text: 'Hapus latar (chroma key sederhana)' })),
    h(
      'div',
      { class: 'row-2' },
      h('div', { class: 'field' }, h('span', { class: 'field-label', text: 'Warna latar' }), bgColorInput, pickFromImage),
      h('div', { class: 'field' }, h('span', { class: 'field-label', text: `Toleransi: ${options.tolerance}` }), toleranceInput),
    ),
    h('div', { class: 'btn-row' }, addButton, saveButton),
    h('p', { class: 'tiny muted', text: 'Stiker buatanmu hanya tersimpan di browser ini dan tidak diunggah ke server.' }),
    h('div', { attrs: { style: 'margin-top:12px' } }, localHost),
  );
}

export { clamp };
