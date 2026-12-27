/** Editor layout visual: susun slot langsung di kanvas, bukan mengetik koordinat buta. */

import { h, mount, toast } from '../lib/ui';
import { adminApi, errorMessage } from './api';
import type { AdminLayout, AdminSlot } from './types';
import {
  askDelete,
  card,
  checkRow,
  colorInput,
  emptyState,
  errorBox,
  field,
  admIconButton,
  iconButton,
  loading,
  numberInput,
  openModal,
  sectionHead,
  selectInput,
  statusBadge,
  textInput,
} from './ui';

const MASKS: Array<{ value: AdminSlot['mask']; label: string }> = [
  { value: 'rect', label: 'Persegi' },
  { value: 'rounded', label: 'Sudut membulat' },
  { value: 'circle', label: 'Lingkaran' },
  { value: 'oval', label: 'Oval' },
  { value: 'heart', label: 'Hati' },
  { value: 'star', label: 'Bintang' },
];

let cache: AdminLayout[] = [];

export async function layoutsSection(host: HTMLElement): Promise<void> {
  await reload(host);
}

async function reload(host: HTMLElement): Promise<void> {
  mount(host, sectionHead('Layout', 'Susunan slot foto. Layout bawaan tidak bisa dihapus, tapi bisa disembunyikan.', 'Layout baru', () => openEditor(null)), loading());
  try {
    const data = await adminApi<{ items: AdminLayout[] }>('/layouts');
    cache = data.items;
    render(host);
  } catch (error) {
    mount(host, sectionHead('Layout', 'Susunan slot foto.', 'Layout baru', () => openEditor(null)), errorBox(errorMessage(error), () => void reload(host)));
  }
}

function render(host: HTMLElement): void {
  const grid = h('div', { class: 'adm-layout-grid' });
  cache.forEach((layout) => {
    const preview = h('div', { class: 'adm-layout-preview' });
    preview.append(svgPreview(layout));
    grid.append(
      h(
        'article',
        { class: 'adm-layout-card' },
        preview,
        h('div', { class: 'adm-layout-meta' }, h('strong', { text: layout.name }), h('span', { class: 'adm-hint', text: `${layout.slot_count} slot · ${layout.width}×${layout.height}${layout.is_builtin ? ' · bawaan' : ''}` })),
        h('div', { class: 'adm-row-actions' }, statusBadge(layout.status)),
        h(
          'div',
          { class: 'adm-row-actions' },
          iconButton('Edit', 'Edit layout', () => openEditor(layout)),
          iconButton('Duplikat', 'Duplikat layout', () => void duplicate(host, layout)),
          !layout.is_builtin ? iconButton('Hapus', 'Hapus layout', () => void remove(host, layout), 'danger') : h('span', { class: 'adm-hint', text: 'bawaan' }),
        ),
      ),
    );
  });

  mount(
    host,
    sectionHead('Layout', 'Susunan slot foto. Layout bawaan tidak bisa dihapus, tapi bisa disembunyikan.', 'Layout baru', () => openEditor(null)),
    cache.length ? grid : card('Layout', emptyState('Belum ada layout.', 'Layout baru', () => openEditor(null))),
    h('p', { class: 'adm-hint', text: 'Seret kotak slot untuk memindahkan, tarik sudut kanan bawah untuk mengubah ukuran. Bentuk mask (hati, bintang, lingkaran) dipakai saat merender foto pengguna.' }),
  );
}

function svgPreview(layout: AdminLayout): SVGSVGElement {
  const width = layout.width || 620;
  const height = layout.height || 900;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Pratinjau layout ${layout.name}`);
  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  bg.setAttribute('width', String(width));
  bg.setAttribute('height', String(height));
  bg.setAttribute('fill', layout.definition.background?.type === 'transparent' ? '#ffffff' : layout.definition.background?.color ?? '#FFF6EC');
  svg.append(bg);
  (layout.definition.slots ?? []).forEach((slot) => {
    const shape = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    shape.setAttribute('x', String(slot.x));
    shape.setAttribute('y', String(slot.y));
    shape.setAttribute('width', String(slot.w));
    shape.setAttribute('height', String(slot.h));
    shape.setAttribute('rx', String(slot.mask === 'circle' ? Math.min(slot.w, slot.h) / 2 : slot.mask === 'oval' ? Math.min(slot.w, slot.h) / 2 : slot.radius));
    shape.setAttribute('fill', '#F3E0D4');
    shape.setAttribute('stroke', '#2E211B');
    shape.setAttribute('stroke-width', String(Math.max(2, width / 240)));
    svg.append(shape);
  });
  return svg;
}

async function duplicate(host: HTMLElement, layout: AdminLayout): Promise<void> {
  try {
    await adminApi(`/layouts/${layout.id}/duplicate`, { method: 'POST' });
    toast('Layout diduplikat sebagai draf.', { type: 'success' });
    await reload(host);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}

async function remove(host: HTMLElement, layout: AdminLayout): Promise<void> {
  if (!(await askDelete(`layout "${layout.name}"`))) return;
  try {
    await adminApi(`/layouts/${layout.id}`, { method: 'DELETE' });
    toast('Layout dihapus.', { type: 'success' });
    await reload(host);
  } catch (error) {
    toast(errorMessage(error), 'error');
  }
}

/* ------------------------------------------------------------------ editor */
interface Draft {
  name: string;
  category: string;
  width: number;
  height: number;
  status: string;
  sort: number;
  gap: number;
  backgroundType: 'solid' | 'transparent';
  background: string;
  footer: { x: number; y: number; w: number; h: number; align: 'left' | 'center' | 'right' } | null;
  slots: AdminSlot[];
}

let slotCounter = 0;

function makeSlot(index: number, width: number, height: number): AdminSlot {
  slotCounter += 1;
  return {
    id: `s${Date.now().toString(36).slice(-4)}${slotCounter}`,
    x: 40,
    y: 40 + index * 10,
    w: Math.min(220, width - 80),
    h: Math.min(260, height - 120),
    radius: 12,
    rotate: 0,
    mask: 'rounded',
  };
}

function openEditor(layout: AdminLayout | null): void {
  const def = layout?.definition ?? {};
  const width = layout?.width ?? 620;
  const height = layout?.height ?? 900;
  const draft: Draft = {
    name: layout?.name ?? 'Layout baru',
    category: layout?.category ?? 'bebas',
    width,
    height,
    status: layout?.status ?? 'draft',
    sort: layout?.sort_order ?? 300,
    gap: def.gap ?? 14,
    backgroundType: def.background?.type === 'transparent' ? 'transparent' : 'solid',
    background: def.background?.color ?? '#FFF6EC',
    footer: def.footer ? { ...def.footer } : null,
    slots: (def.slots ?? []).map((slot) => ({ ...slot })),
  };
  if (!draft.slots.length) draft.slots.push(makeSlot(0, draft.width, draft.height));

  const canvasHost = h('div', { class: 'adm-layout-canvas' });
  const slotList = h('div', { class: 'adm-slot-list' });
  const slotFields = h('div', { class: 'adm-form' });
  let selected = 0;

  const nameInput = textInput({ value: draft.name, maxlength: 80 });
  const categoryInput = textInput({ value: draft.category, maxlength: 40 });
  const widthInput = numberInput({ value: draft.width, min: 240, max: 3000 });
  const heightInput = numberInput({ value: draft.height, min: 240, max: 4000 });
  const statusSelect = selectInput(
    [
      { value: 'draft', label: 'Draf' },
      { value: 'publish', label: 'Tayang' },
      { value: 'hidden', label: 'Disembunyikan' },
    ],
    draft.status,
  );
  const sortInput = numberInput({ value: draft.sort, min: 0, max: 9999 });
  const gapInput = numberInput({ value: draft.gap, min: 0, max: 80 });
  const bgTypeSelect = selectInput(
    [
      { value: 'solid', label: 'Warna solid' },
      { value: 'transparent', label: 'Transparan' },
    ],
    draft.backgroundType,
  );
  const bgColor = colorInput(draft.background);
  const footerCheck = checkRow('Aktifkan area footer', Boolean(draft.footer));
  const footerAlign = selectInput(
    [
      { value: 'left', label: 'Kiri' },
      { value: 'center', label: 'Tengah' },
      { value: 'right', label: 'Kanan' },
    ],
    draft.footer?.align ?? 'center',
  );

  function selectSlot(index: number): void {
    selected = Math.max(0, Math.min(draft.slots.length - 1, index));
    redrawCanvas();
    renderSlotList();
    renderSlotFields();
  }

  function redrawCanvas(): void {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', `0 0 ${draft.width} ${draft.height}`);
    svg.setAttribute('class', 'adm-editor-svg');
    const bg = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    bg.setAttribute('width', String(draft.width));
    bg.setAttribute('height', String(draft.height));
    bg.setAttribute('fill', draft.backgroundType === 'transparent' ? 'url(#admChecker)' : draft.background);
    svg.append(bg);

    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const pattern = document.createElementNS('http://www.w3.org/2000/svg', 'pattern');
    pattern.setAttribute('id', 'admChecker');
    pattern.setAttribute('width', '24');
    pattern.setAttribute('height', '24');
    pattern.setAttribute('patternUnits', 'userSpaceOnUse');
    const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    p1.setAttribute('width', '24');
    p1.setAttribute('height', '24');
    p1.setAttribute('fill', '#ffffff');
    const p2 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    p2.setAttribute('width', '12');
    p2.setAttribute('height', '12');
    p2.setAttribute('fill', '#EEE3DA');
    const p3 = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    p3.setAttribute('x', '12');
    p3.setAttribute('y', '12');
    p3.setAttribute('width', '12');
    p3.setAttribute('height', '12');
    p3.setAttribute('fill', '#EEE3DA');
    pattern.append(p1, p2, p3);
    defs.append(pattern);
    svg.append(defs);

    if (draft.footer) {
      const footer = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      footer.setAttribute('x', String(draft.footer.x));
      footer.setAttribute('y', String(draft.footer.y));
      footer.setAttribute('width', String(draft.footer.w));
      footer.setAttribute('height', String(draft.footer.h));
      footer.setAttribute('fill', '#F7E9DE');
      footer.setAttribute('stroke', '#C9A99A');
      footer.setAttribute('stroke-dasharray', '6 6');
      svg.append(footer);
    }

    draft.slots.forEach((slot, index) => {
      const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      group.setAttribute('class', `adm-slot${index === selected ? ' is-selected' : ''}`);
      group.dataset.slot = String(index);
      const shape = shapeFor(slot);
      shape.setAttribute('fill', index === selected ? '#F7C9C1' : '#F3E0D4');
      shape.setAttribute('stroke', '#2E211B');
      shape.setAttribute('stroke-width', String(Math.max(2, draft.width / 220)));
      shape.dataset.slot = String(index);
      shape.style.cursor = 'grab';
      group.append(shape);

      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.setAttribute('x', String(slot.x + slot.w / 2));
      label.setAttribute('y', String(slot.y + slot.h / 2));
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('dominant-baseline', 'middle');
      label.setAttribute('font-size', String(Math.max(16, draft.width / 26)));
      label.setAttribute('fill', '#2E211B');
      label.setAttribute('pointer-events', 'none');
      label.textContent = String(index + 1);
      group.append(label);

      if (index === selected) {
        const handle = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        const size = Math.max(18, draft.width / 24);
        handle.setAttribute('x', String(slot.x + slot.w - size / 2));
        handle.setAttribute('y', String(slot.y + slot.h - size / 2));
        handle.setAttribute('width', String(size));
        handle.setAttribute('height', String(size));
        handle.setAttribute('fill', '#F2B33D');
        handle.setAttribute('stroke', '#2E211B');
        handle.setAttribute('stroke-width', String(Math.max(2, draft.width / 240)));
        handle.dataset.handle = String(index);
        handle.style.cursor = 'nwse-resize';
        group.append(handle);
      }
      svg.append(group);
    });

    mount(canvasHost, svg);
    attachDrag(svg);
  }

  function attachDrag(svg: SVGSVGElement): void {
    let mode: 'move' | 'resize' | null = null;
    let startX = 0;
    let startY = 0;
    let origin: AdminSlot | null = null;

    const toLayout = (event: PointerEvent): { x: number; y: number } => {
      const rect = svg.getBoundingClientRect();
      return {
        x: ((event.clientX - rect.left) / rect.width) * draft.width,
        y: ((event.clientY - rect.top) / rect.height) * draft.height,
      };
    };

    svg.addEventListener('pointerdown', (event) => {
      const target = event.target as SVGElement;
      const handleIndex = target.dataset.handle;
      const slotIndex = target.dataset.slot;
      if (handleIndex === undefined && slotIndex === undefined) return;
      const index = Number(handleIndex ?? slotIndex);
      selectSlot(index);
      origin = { ...draft.slots[index] };
      mode = handleIndex !== undefined ? 'resize' : 'move';
      const point = toLayout(event);
      startX = point.x;
      startY = point.y;
      svg.setPointerCapture(event.pointerId);
      event.preventDefault();
    });

    svg.addEventListener('pointermove', (event) => {
      if (!mode || !origin) return;
      const point = toLayout(event);
      const dx = point.x - startX;
      const dy = point.y - startY;
      const slot = draft.slots[selected];
      if (!slot) return;
      if (mode === 'move') {
        slot.x = Math.round(Math.max(0, Math.min(draft.width - slot.w, origin.x + dx)));
        slot.y = Math.round(Math.max(0, Math.min(draft.height - slot.h, origin.y + dy)));
      } else {
        slot.w = Math.round(Math.max(40, Math.min(draft.width - slot.x, origin.w + dx)));
        slot.h = Math.round(Math.max(40, Math.min(draft.height - slot.y, origin.h + dy)));
        slot.radius = Math.min(slot.radius, Math.floor(Math.min(slot.w, slot.h) / 2));
      }
      updateSlotGeometry(slot);
    });

    const end = (): void => {
      if (!mode) return;
      mode = null;
      origin = null;
      renderSlotFields();
    };
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
  }

  function updateSlotGeometry(slot: AdminSlot): void {
    const group = canvasHost.querySelector<SVGGElement>(`.adm-slot[data-slot="${selected}"]`);
    if (!group) return;
    const shape = group.querySelector<SVGElement>('rect, ellipse, path');
    if (!shape) return;
    if (shape.tagName.toLowerCase() === 'rect') {
      shape.setAttribute('x', String(slot.x));
      shape.setAttribute('y', String(slot.y));
      shape.setAttribute('width', String(slot.w));
      shape.setAttribute('height', String(slot.h));
      if (slot.mask === 'rounded') shape.setAttribute('rx', String(slot.radius));
    } else {
      redrawCanvas();
    }
    const handle = group.querySelector<SVGRectElement>('[data-handle]');
    const size = Math.max(18, draft.width / 24);
    if (handle) {
      handle.setAttribute('x', String(slot.x + slot.w - size / 2));
      handle.setAttribute('y', String(slot.y + slot.h - size / 2));
    }
    const label = group.querySelector('text');
    if (label) {
      label.setAttribute('x', String(slot.x + slot.w / 2));
      label.setAttribute('y', String(slot.y + slot.h / 2));
    }
  }

  function renderSlotList(): void {
    const list = h('div', { class: 'adm-slot-list' });
    draft.slots.forEach((slot, index) => {
      list.append(
        h(
          'div',
          { class: `adm-slot-row${index === selected ? ' is-selected' : ''}` },
          h('button', { class: 'adm-slot-name', text: `Slot ${index + 1}`, attrs: { type: 'button' }, on: { click: () => selectSlot(index) } }),
          h('span', { class: 'adm-hint', text: `${slot.x}×${slot.y} · ${slot.w}×${slot.h}` }),
          h(
            'div',
            { class: 'adm-row-actions' },
            admIconButton('up', 'Naikkan urutan', () => moveSlot(index, -1)),
            admIconButton('down', 'Turunkan urutan', () => moveSlot(index, 1)),
            admIconButton('close', 'Hapus slot', () => deleteSlot(index), 'danger'),
          ),
        ),
      );
    });
    list.append(
      h('button', {
        class: 'adm-btn adm-btn-sm',
        text: 'Tambah slot',
        attrs: { type: 'button' },
        on: {
          click: () => {
            if (draft.slots.length >= 8) {
              toast('Maksimal 8 slot per layout.', 'error');
              return;
            }
            draft.slots.push(makeSlot(draft.slots.length, draft.width, draft.height));
            selected = draft.slots.length - 1;
            redrawCanvas();
            renderSlotList();
            renderSlotFields();
          },
        },
      }),
    );
    mount(slotList, list);
  }

  function moveSlot(index: number, delta: number): void {
    const target = index + delta;
    if (target < 0 || target >= draft.slots.length) return;
    const list = draft.slots.slice();
    const temp = list[index];
    list[index] = list[target];
    list[target] = temp;
    draft.slots = list;
    selected = target;
    redrawCanvas();
    renderSlotList();
    renderSlotFields();
  }

  function deleteSlot(index: number): void {
    if (draft.slots.length <= 1) {
      toast('Layout minimal punya satu slot.', 'error');
      return;
    }
    draft.slots.splice(index, 1);
    selected = Math.max(0, Math.min(selected, draft.slots.length - 1));
    redrawCanvas();
    renderSlotList();
    renderSlotFields();
  }

  function renderSlotFields(): void {
    const slot = draft.slots[selected];
    if (!slot) {
      mount(slotFields, h('p', { class: 'adm-hint', text: 'Pilih slot untuk mengatur detailnya.' }));
      return;
    }
    const maskSelect = selectInput(MASKS.map((mask) => ({ value: mask.value, label: mask.label })), slot.mask);
    maskSelect.addEventListener('change', () => {
      slot.mask = maskSelect.value as AdminSlot['mask'];
      redrawCanvas();
      renderSlotList();
      renderSlotFields();
    });
    const xInput = numberInput({ value: slot.x, min: 0, max: draft.width });
    const yInput = numberInput({ value: slot.y, min: 0, max: draft.height });
    const wInput = numberInput({ value: slot.w, min: 40, max: draft.width });
    const hInput = numberInput({ value: slot.h, min: 40, max: draft.height });
    const radiusInput = numberInput({ value: slot.radius, min: 0, max: Math.floor(Math.min(slot.w, slot.h) / 2) });
    const rotateInput = numberInput({ value: slot.rotate, min: -45, max: 45, step: 1 });

    const apply = (): void => {
      slot.x = clampInt(Number(xInput.value), 0, Math.max(0, draft.width - slot.w));
      slot.y = clampInt(Number(yInput.value), 0, Math.max(0, draft.height - slot.h));
      slot.w = clampInt(Number(wInput.value), 40, draft.width - slot.x);
      slot.h = clampInt(Number(hInput.value), 40, draft.height - slot.y);
      slot.radius = clampInt(Number(radiusInput.value), 0, Math.floor(Math.min(slot.w, slot.h) / 2));
      slot.rotate = clampInt(Number(rotateInput.value), -45, 45);
      xInput.value = String(slot.x);
      yInput.value = String(slot.y);
      wInput.value = String(slot.w);
      hInput.value = String(slot.h);
      redrawCanvas();
      renderSlotList();
    };
    [xInput, yInput, wInput, hInput, radiusInput, rotateInput].forEach((input) => input.addEventListener('change', apply));

    mount(
      slotFields,
      h('h3', { class: 'adm-form-title', text: `Slot ${selected + 1}` }),
      field('Bentuk mask', maskSelect),
      h('div', { class: 'adm-grid-2' }, field('Posisi X', xInput), field('Posisi Y', yInput)),
      h('div', { class: 'adm-grid-2' }, field('Lebar', wInput), field('Tinggi', hInput)),
      h('div', { class: 'adm-grid-2' }, field('Radius sudut', radiusInput), field('Rotasi (°)', rotateInput)),
    );
  }

  // input sinkronisasi dasar
  widthInput.addEventListener('change', () => {
    draft.width = clampInt(Number(widthInput.value), 240, 3000);
    draft.slots.forEach((slot) => {
      slot.x = Math.min(slot.x, draft.width - 40);
      slot.w = Math.min(slot.w, draft.width - slot.x);
    });
    redrawCanvas();
    renderSlotList();
  });
  heightInput.addEventListener('change', () => {
    draft.height = clampInt(Number(heightInput.value), 240, 4000);
    draft.slots.forEach((slot) => {
      slot.y = Math.min(slot.y, draft.height - 40);
      slot.h = Math.min(slot.h, draft.height - slot.y);
    });
    redrawCanvas();
    renderSlotList();
  });
  bgTypeSelect.addEventListener('change', () => {
    draft.backgroundType = bgTypeSelect.value as Draft['backgroundType'];
    redrawCanvas();
  });
  bgColor.addEventListener('input', () => {
    draft.background = bgColor.value;
    redrawCanvas();
  });
  gapInput.addEventListener('change', () => {
    draft.gap = clampInt(Number(gapInput.value), 0, 80);
  });
  footerCheck.input.addEventListener('change', () => {
    draft.footer = footerCheck.input.checked
      ? { x: 0, y: Math.max(0, draft.height - 90), w: draft.width, h: 90, align: footerAlign.value as 'left' | 'center' | 'right' }
      : null;
    redrawCanvas();
  });
  footerAlign.addEventListener('change', () => {
    if (draft.footer) draft.footer.align = footerAlign.value as 'left' | 'center' | 'right';
  });

  const body = h(
    'div',
    { class: 'adm-layout-editor' },
    h('div', { class: 'adm-layout-editor-left' }, canvasHost, h('p', { class: 'adm-hint', text: 'Seret kotak untuk memindahkan. Tarik kotak kuning untuk mengubah ukuran.' })),
    h(
      'div',
      { class: 'adm-layout-editor-right' },
      h('div', { class: 'adm-form' }, field('Nama layout', nameInput), h('div', { class: 'adm-grid-2' }, field('Kategori', categoryInput), field('Status', statusSelect)), h('div', { class: 'adm-grid-2' }, field('Lebar kanvas', widthInput), field('Tinggi kanvas', heightInput)), h('div', { class: 'adm-grid-2' }, field('Jarak antar slot', gapInput), field('Urutan', sortInput)), h('div', { class: 'adm-grid-2' }, field('Latar', bgTypeSelect), field('Warna latar', bgColor)), footerCheck.row, draft.footer ? field('Perataan footer', footerAlign) : null),
      h('h3', { class: 'adm-form-title', text: 'Slot' }),
      slotList,
      slotFields,
    ),
  );

  redrawCanvas();
  renderSlotList();
  renderSlotFields();

  openModal({
    title: layout ? `Edit layout · ${layout.name}` : 'Layout baru',
    description: 'Koordinat dalam piksel kanvas. Slot harus berada di dalam kanvas agar bisa disimpan.',
    body,
    wide: true,
    saveLabel: 'Simpan layout',
    onSave: async () => {
      const definition = {
        background: { type: draft.backgroundType, color: draft.background },
        slots: draft.slots.map((slot) => ({
          id: slot.id,
          x: slot.x,
          y: slot.y,
          w: slot.w,
          h: slot.h,
          radius: slot.radius,
          rotate: slot.rotate,
          mask: slot.mask,
        })),
        footer: draft.footer,
        gap: draft.gap,
      };
      const payload = {
        name: nameInput.value.trim(),
        category: categoryInput.value.trim() || 'bebas',
        width: draft.width,
        height: draft.height,
        status: statusSelect.value,
        sort_order: draft.sort,
        definition,
      };
      if (!payload.name) throw new Error('Nama layout wajib diisi.');
      if (layout) await adminApi(`/layouts/${layout.id}`, { method: 'PATCH', body: payload });
      else await adminApi('/layouts', { method: 'POST', body: payload });
      toast('Layout disimpan.', { type: 'success' });
      const host = document.getElementById('adm-content');
      if (host) await reload(host);
    },
  });
}

function shapeFor(slot: AdminSlot): SVGElement {
  if (slot.mask === 'circle' || slot.mask === 'oval') {
    const ellipse = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
    ellipse.setAttribute('cx', String(slot.x + slot.w / 2));
    ellipse.setAttribute('cy', String(slot.y + slot.h / 2));
    ellipse.setAttribute('rx', String(slot.w / 2));
    ellipse.setAttribute('ry', String(slot.h / 2));
    return ellipse;
  }
  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  rect.setAttribute('x', String(slot.x));
  rect.setAttribute('y', String(slot.y));
  rect.setAttribute('width', String(slot.w));
  rect.setAttribute('height', String(slot.h));
  if (slot.mask === 'rounded') rect.setAttribute('rx', String(slot.radius));
  if (slot.mask === 'heart' || slot.mask === 'star') {
    rect.setAttribute('rx', String(Math.min(slot.w, slot.h) / 6));
    rect.setAttribute('stroke-dasharray', '10 6');
  }
  return rect;
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.round(Math.max(min, Math.min(max, value)));
}
