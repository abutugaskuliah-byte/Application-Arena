/** Kelola frame: warna, gradasi, pola, gambar, dan overlay transparan. */

import { h, mount, toast } from '../lib/ui';
import { adminApi, errorMessage, storedPath, uploadAsset } from './api';
import { PATTERN_OPTIONS } from '../lib/patterns';
import { framePreview } from './preview';
import type { AdminCategory, AdminFrame, UploadedAsset } from './types';
import {
  askDelete,
  card,
  checkRow,
  colorInput,
  emptyState,
  errorBox,
  field,
  bulkUploader,
  iconButton,
  loading,
  numberInput,
  openModal,
  sectionHead,
  selectInput,
  statusBadge,
  table,
  textInput,
  uploader,
} from './ui';

let cache: AdminFrame[] = [];
let categories: AdminCategory[] = [];

export async function framesSection(host: HTMLElement): Promise<void> {
  mount(host, sectionHead('Frame', 'Bingkai yang membungkus strip foto. Konten bawaan boleh diedit, tapi jangan dihapus semua — pengguna butuh pilihan.', 'Frame baru', () => openEditor(null)), loading());
  await reload(host);
}

async function reload(host: HTMLElement): Promise<void> {
  mount(host, sectionHead('Frame', 'Bingkai yang membungkus strip foto.', 'Frame baru', () => openEditor(null)), loading());
  try {
    const [frames, cats] = await Promise.all([
      adminApi<{ items: AdminFrame[] }>('/frames'),
      adminApi<{ items: AdminCategory[] }>('/categories'),
    ]);
    cache = frames.items;
    categories = cats.items.filter((category) => category.kind === 'frame');
    renderTable(host);
  } catch (error) {
    mount(host, sectionHead('Frame', 'Bingkai yang membungkus strip foto.', 'Frame baru', () => openEditor(null)), errorBox(errorMessage(error), () => void reload(host)));
  }
}

function renderTable(host: HTMLElement): void {
  const rows = cache.map((frame) => [
    h(
      'div',
      { class: 'adm-cell-preview' },
      frame.thumb || frame.asset
        ? h('img', { attrs: { src: frame.thumb ?? frame.asset ?? '', alt: frame.name } })
        : h('span', { class: 'adm-swatch', attrs: { style: `background:${(frame.config.color as string) ?? '#FFF6EC'}` } }),
    ),
    h(
      'div',
      {},
      h('strong', { text: frame.name }),
      h('span', { class: 'adm-hint', text: `${frame.kind}${frame.tags.length ? ` · ${frame.tags.join(', ')}` : ''}` }),
    ),
    h('span', { text: frame.category ?? '—' }),
    statusBadge(frame.status),
    h('span', { text: String(frame.sort_order) }),
    h('span', { text: frame.usage_count ? `${frame.usage_count}×` : '—' }),
    h(
      'div',
      { class: 'adm-row-actions' },
      iconButton('Edit', 'Edit frame', () => openEditor(frame)),
      iconButton(frame.status === 'publish' ? 'Sembunyikan' : 'Tayangkan', 'Ubah status', () => void toggleStatus(host, frame), 'primary'),
      iconButton('Hapus', 'Hapus frame', () => void remove(host, frame), 'danger'),
    ),
  ]);

  mount(
    host,
    sectionHead('Frame', 'Bingkai yang membungkus strip foto. Konten bawaan boleh diedit, tapi jangan dihapus semua — pengguna butuh pilihan.', 'Frame baru', () => openEditor(null)),
    bulkUploader({
      label: 'Unggah banyak frame',
      accept: 'image/png,image/webp,image/jpeg,image/svg+xml',
      hint: 'Setiap berkas menjadi frame overlay draf. Tayangkan setelah memeriksa hasilnya.',
      onFiles: (files) => bulkCreate(host, files),
    }),
    card(
      `${cache.length} frame`,
      cache.length ? table(['Pratinjau', 'Nama', 'Kategori', 'Status', 'Urutan', 'Dipakai', 'Aksi'], rows) : emptyState('Belum ada frame. Tambahkan frame pertama untuk mulai.', 'Frame baru', () => openEditor(null)),
    ),
    h('p', { class: 'adm-hint', text: 'Urutan kecil tampil lebih dulu di galeri pengguna. Frame "draft" tidak tampil di aplikasi publik.' }),
  );
}

async function bulkCreate(host: HTMLElement, files: File[]): Promise<void> {
  let created = 0;
  const failures: string[] = [];
  for (const file of files) {
    try {
      const uploaded = await uploadAsset(file, 'frame');
      const name = file.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Frame unggahan';
      await adminApi('/frames', {
        method: 'POST',
        body: {
          name,
          kind: 'overlay',
          category_id: categories[0]?.id ?? null,
          tags: [],
          config: {
            background: '#FFF6EC',
            border: { width: 0, color: '#3B2A23', radius: 18, style: 'solid' },
            shadow: true,
            mode: 'contain',
            opacity: 1,
          },
          status: 'draft',
          badge: null,
          sort_order: 300,
          asset: storedPath(uploaded.asset),
          thumb: storedPath(uploaded.thumb ?? uploaded.asset),
        },
      });
      created += 1;
    } catch (error) {
      failures.push(`${file.name}: ${errorMessage(error)}`);
    }
  }
  toast(
    `${created} frame dibuat${failures.length ? `, ${failures.length} gagal` : ''}.`,
    { type: created ? 'success' : 'error' },
  );
  if (failures.length) toast(failures[0], 'error');
  await reload(host);
}

async function toggleStatus(host: HTMLElement, frame: AdminFrame): Promise<void> {
  const next = frame.status === 'publish' ? 'draft' : 'publish';
  try {
    await adminApi(`/frames/${frame.id}/status`, { method: 'POST', body: { status: next } });
    toast(next === 'publish' ? 'Frame ditayangkan.' : 'Frame disembunyikan dari publik.', { type: 'success' });
    await reload(host);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}

async function remove(host: HTMLElement, frame: AdminFrame): Promise<void> {
  if (!(await askDelete(`frame "${frame.name}"`))) return;
  try {
    await adminApi(`/frames/${frame.id}`, { method: 'DELETE' });
    toast('Frame dihapus.', { type: 'success' });
    await reload(host);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}

function openEditor(frame: AdminFrame | null): void {
  const state = {
    name: frame?.name ?? '',
    kind: frame?.kind ?? 'color',
    categoryId: frame?.category_id ?? null,
    tags: frame?.tags.join(', ') ?? '',
    status: frame?.status ?? 'draft',
    sort: frame?.sort_order ?? 300,
    badge: frame?.badge ?? '',
    asset: frame?.asset ?? null,
    thumb: frame?.thumb ?? null,
    config: { ...(frame?.config ?? {}) } as Record<string, unknown>,
  };
  const config = state.config as {
    background?: string;
    color?: string;
    from?: string;
    to?: string;
    angle?: number;
    pattern?: string;
    patternColor?: string;
    scale?: number;
    mode?: string;
    opacity?: number;
    shadow?: boolean;
    border?: { width?: number; color?: string; radius?: number; style?: string };
  };
  config.border ??= { width: 0, color: '#3B2A23', radius: 18, style: 'solid' };
  config.shadow ??= true;
  config.background ??= '#FFF6EC';

  const body = h('div', { class: 'adm-form' });
  const nameInput = textInput({ value: state.name, maxlength: 80, placeholder: 'Contoh: Renda Krem' });
  const kindSelect = selectInput(
    [
      { value: 'color', label: 'Warna solid' },
      { value: 'gradient', label: 'Gradasi' },
      { value: 'pattern', label: 'Pola' },
      { value: 'image', label: 'Gambar penuh' },
      { value: 'overlay', label: 'Overlay transparan' },
    ],
    state.kind,
  );
  const categorySelect = selectInput(
    [{ value: '', label: 'Tanpa kategori' }, ...categories.map((category) => ({ value: String(category.id), label: category.name }))],
    state.categoryId ? String(state.categoryId) : '',
  );
  const tagInput = textInput({ value: state.tags, placeholder: 'krem, klasik, lembut', maxlength: 120 });
  const sortInput = numberInput({ value: state.sort, min: 0, max: 9999 });
  const badgeInput = textInput({ value: state.badge, maxlength: 20, placeholder: 'Baru / Favorit' });
  const statusSelect = selectInput(
    [
      { value: 'draft', label: 'Draf (tidak tampil)' },
      { value: 'publish', label: 'Tayang' },
      { value: 'hidden', label: 'Disembunyikan' },
    ],
    state.status,
  );

  const configHost = h('div', { class: 'adm-form' });
  const assetHost = h('div', {});
  const previewHost = h('div', {});

  const refreshPreview = () => {
    mount(previewHost, framePreview({ kind: state.kind, asset: state.asset, config }));
  };

  function buildAssetArea(): void {
    if (state.kind !== 'image' && state.kind !== 'overlay') {
      mount(assetHost);
      return;
    }
    mount(
      assetHost,
      field(
        'Berkas frame',
        uploader({
          expect: 'frame',
          accept: 'image/png,image/webp,image/jpeg,image/svg+xml',
          label: 'Unggah berkas',
          current: state.asset,
          onUploaded: (asset: UploadedAsset) => {
            state.asset = asset.asset;
            state.thumb = asset.thumb ?? asset.asset;
            refreshPreview();
          },
        }),
        { hint: 'Gunakan PNG transparan untuk overlay. Gambar penuh akan menutup seluruh strip.' },
      ),
    );
  }

  function buildConfig(): void {
    const nodes: Node[] = [];
    const bg = colorInput(config.background ?? '#FFF6EC');
    bg.addEventListener('input', () => {
      config.background = bg.value;
    });
    nodes.push(h('div', { class: 'adm-grid-2' }, field('Warna latar frame', bg)));

    if (state.kind === 'color') {
      const color = colorInput(config.color ?? '#FFF6EC');
      color.addEventListener('input', () => {
        config.color = color.value;
      });
      nodes.push(field('Warna frame', color));
    }
    if (state.kind === 'gradient') {
      const from = colorInput(config.from ?? '#F7C9C1');
      const to = colorInput(config.to ?? '#FFF6EC');
      const angle = numberInput({ value: config.angle ?? 160, min: 0, max: 360 });
      from.addEventListener('input', () => {
        config.from = from.value;
      });
      to.addEventListener('input', () => {
        config.to = to.value;
      });
      angle.addEventListener('input', () => {
        config.angle = Number(angle.value);
      });
      nodes.push(h('div', { class: 'adm-grid-2' }, field('Warna awal', from), field('Warna akhir', to)), field('Arah gradasi (derajat)', angle));
    }
    if (state.kind === 'pattern') {
      const pattern = selectInput(
        PATTERN_OPTIONS.map((option) => ({ value: option.key, label: option.label })),
        String(config.pattern ?? 'polka'),
      );
      const patternColor = colorInput(String(config.patternColor ?? '#E9827A'));
      const scale = numberInput({ value: Number(config.scale ?? 100), min: 40, max: 220 });
      pattern.addEventListener('change', () => {
        config.pattern = pattern.value;
      });
      patternColor.addEventListener('input', () => {
        config.patternColor = patternColor.value;
      });
      scale.addEventListener('input', () => {
        config.scale = Number(scale.value);
      });
      nodes.push(field('Pola', pattern), h('div', { class: 'adm-grid-2' }, field('Warna pola', patternColor), field('Skala pola (%)', scale)));
    }
    if (state.kind === 'image' || state.kind === 'overlay') {
      const mode = selectInput(
        [
          { value: 'cover', label: 'Cover (penuhi)' },
          { value: 'contain', label: 'Contain (utuh)' },
          { value: 'stretch', label: 'Stretch' },
        ],
        String(config.mode ?? (state.kind === 'image' ? 'cover' : 'contain')),
      );
      const opacity = numberInput({ value: Number(config.opacity ?? 1), min: 0, max: 1, step: 0.05 });
      mode.addEventListener('change', () => {
        config.mode = mode.value;
      });
      opacity.addEventListener('input', () => {
        config.opacity = Math.max(0, Math.min(1, Number(opacity.value)));
      });
      nodes.push(h('div', { class: 'adm-grid-2' }, field('Cara pasang gambar', mode), field('Opasitas (0–1)', opacity)));
    }

    const border = config.border as { width: number; color: string; radius: number; style: string };
    const borderWidth = numberInput({ value: border.width ?? 0, min: 0, max: 80 });
    const borderColor = colorInput(border.color ?? '#3B2A23');
    const radius = numberInput({ value: border.radius ?? 18, min: 0, max: 120 });
    const style = selectInput(
      [
        { value: 'solid', label: 'Garis penuh' },
        { value: 'dashed', label: 'Putus-putus' },
        { value: 'dotted', label: 'Titik-titik' },
        { value: 'double', label: 'Ganda' },
      ],
      border.style ?? 'solid',
    );
    borderWidth.addEventListener('input', () => {
      border.width = Number(borderWidth.value);
    });
    borderColor.addEventListener('input', () => {
      border.color = borderColor.value;
    });
    radius.addEventListener('input', () => {
      border.radius = Number(radius.value);
    });
    style.addEventListener('change', () => {
      border.style = style.value;
    });
    const shadow = checkRow('Bayangan tepi', config.shadow !== false);

    nodes.push(
      h('h3', { class: 'adm-form-title', text: 'Bingkai tepi' }),
      h('div', { class: 'adm-grid-2' }, field('Ketebalan bingkai', borderWidth), field('Warna bingkai', borderColor)),
      h('div', { class: 'adm-grid-2' }, field('Radius sudut', radius), field('Gaya garis', style)),
      shadow.row,
    );
    mount(configHost, ...nodes);
    shadow.input.addEventListener('change', () => {
      config.shadow = shadow.input.checked;
    });
  }

  kindSelect.addEventListener('change', () => {
    state.kind = kindSelect.value as AdminFrame['kind'];
    buildConfig();
    buildAssetArea();
    refreshPreview();
  });
  configHost.addEventListener('input', refreshPreview);
  configHost.addEventListener('change', refreshPreview);
  statusSelect.addEventListener('change', refreshPreview);

  body.append(
    h('div', { class: 'adm-grid-2' }, field('Nama frame', nameInput), field('Jenis', kindSelect)),
    h('div', { class: 'adm-grid-2' }, field('Kategori', categorySelect), field('Label kecil (opsional)', badgeInput)),
    field('Tag', tagInput, { hint: 'Pisahkan dengan koma. Dipakai untuk pencarian di galeri.' }),
    h('div', { class: 'adm-grid-2' }, field('Status', statusSelect), field('Urutan', sortInput)),
    assetHost,
    previewHost,
    h('h3', { class: 'adm-form-title', text: 'Tampilan' }),
    configHost,
  );
  buildConfig();
  buildAssetArea();
  refreshPreview();

  openModal({
    title: frame ? `Edit frame · ${frame.name}` : 'Frame baru',
    description: 'Frame tanpa berkas hanya boleh disimpan sebagai draf. Publish akan ditolak server bila gambar belum ada.',
    body,
    wide: true,
    onSave: async () => {
      const payload = {
        name: nameInput.value.trim(),
        kind: state.kind,
        category_id: categorySelect.value ? Number(categorySelect.value) : null,
        tags: tagInput.value.split(',').map((tag) => tag.trim()).filter(Boolean),
        config,
        status: statusSelect.value,
        badge: badgeInput.value.trim() || null,
        sort_order: Number(sortInput.value),
        asset: storedPath(state.asset),
        thumb: storedPath(state.thumb),
      };
      if (!payload.name) throw new Error('Nama frame wajib diisi.');
      if (frame) await adminApi(`/frames/${frame.id}`, { method: 'PATCH', body: payload });
      else await adminApi('/frames', { method: 'POST', body: payload });
      toast('Frame disimpan.', { type: 'success' });
      const host = document.getElementById('adm-content');
      if (host) await reload(host);
    },
  });
}
