/** Komponen kecil untuk dashboard admin. */

import { confirmDialog, formatDateId, h, mount, toast } from '../lib/ui';
import { icon, type IconName } from '../lib/icons';
import { errorMessage, uploadAsset } from './api';
import type { UploadedAsset } from './types';

/* ------------------------------------------------------------------ form */
export interface FieldOptions {
  hint?: string;
  id?: string;
}

export function field(label: string, control: HTMLElement, options: FieldOptions = {}): HTMLElement {
  const id = options.id ?? `adm-${Math.random().toString(36).slice(2, 9)}`;
  if (!control.id) control.id = id;
  return h(
    'div',
    { class: 'adm-field' },
    h('label', { text: label, attrs: { for: control.id } }),
    control,
    options.hint ? h('span', { class: 'adm-hint', text: options.hint }) : null,
  );
}

export function textInput(options: {
  value?: string;
  placeholder?: string;
  maxlength?: number;
  type?: string;
  required?: boolean;
  onInput?: (value: string) => void;
} = {}): HTMLInputElement {
  const input = h('input', {
    class: 'adm-input',
    attrs: {
      type: options.type ?? 'text',
      value: options.value ?? '',
      placeholder: options.placeholder ?? '',
      maxlength: options.maxlength ?? 120,
      required: options.required ? 'true' : null,
    },
  });
  input.value = options.value ?? '';
  if (options.onInput) input.addEventListener('input', () => options.onInput?.(input.value));
  return input;
}

export function numberInput(options: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  onInput?: (value: number) => void;
}): HTMLInputElement {
  const input = h('input', {
    class: 'adm-input',
    attrs: { type: 'number', min: options.min ?? 0, max: options.max, step: options.step ?? 1 },
  });
  input.value = String(options.value);
  if (options.onInput) input.addEventListener('input', () => options.onInput?.(Number(input.value)));
  return input;
}

export function areaInput(options: { value?: string; maxlength?: number; rows?: number } = {}): HTMLTextAreaElement {
  const area = h('textarea', { class: 'adm-input', attrs: { rows: options.rows ?? 3, maxlength: options.maxlength ?? 280 } });
  area.value = options.value ?? '';
  return area;
}

export function selectInput(items: Array<{ value: string; label: string }>, value: string): HTMLSelectElement {
  const select = h('select', { class: 'adm-input' });
  items.forEach((item) => select.append(h('option', { text: item.label, attrs: { value: item.value, selected: item.value === value } })));
  select.value = value;
  return select;
}

export function checkRow(label: string, checked: boolean): { row: HTMLElement; input: HTMLInputElement } {
  const input = h('input', { attrs: { type: 'checkbox' } }) as HTMLInputElement;
  input.checked = checked;
  const row = h('label', { class: 'adm-check' }, input, h('span', { text: label }));
  return { row, input };
}

export function colorInput(value: string): HTMLInputElement {
  const input = h('input', { class: 'adm-color', attrs: { type: 'color' } }) as HTMLInputElement;
  input.value = value;
  return input;
}

/* ---------------------------------------------------------------- status */
export function statusBadge(status: string): HTMLElement {
  const map: Record<string, string> = { publish: 'Tayang', draft: 'Draf', hidden: 'Disembunyikan' };
  return h('span', { class: `adm-badge adm-badge-${status}`, text: map[status] ?? status });
}

/* ---------------------------------------------------------------- layout */
export function card(title: string, ...children: Array<Node | string | null>): HTMLElement {
  return h(
    'section',
    { class: 'adm-card' },
    h('div', { class: 'adm-card-head' }, h('h2', { text: title })),
    h('div', { class: 'adm-card-body' }, ...children),
  );
}

export function table(headers: string[], rows: HTMLElement[][]): HTMLElement {
  const headRow = h('tr', {}, ...headers.map((header) => h('th', { text: header })));
  const body = h('tbody', {});
  if (!rows.length) {
    body.append(h('tr', {}, h('td', { class: 'adm-empty', attrs: { colspan: headers.length }, text: 'Belum ada data.' })));
  } else {
    rows.forEach((cells) => body.append(h('tr', {}, ...cells.map((cell) => h('td', {}, cell)))));
  }
  return h('div', { class: 'adm-table-wrap' }, h('table', { class: 'adm-table' }, h('thead', {}, headRow), body));
}

export function iconButton(label: string, title: string, onClick: () => void, variant = 'ghost'): HTMLButtonElement {
  return h('button', { class: `adm-btn adm-btn-${variant} adm-btn-sm`, text: label, attrs: { type: 'button', title }, on: { click: onClick } });
}

/** Tombol ikon saja; tetap punya `aria-label` supaya terbaca pembaca layar. */
export function admIconButton(name: IconName, title: string, onClick: () => void, variant = 'ghost'): HTMLButtonElement {
  return h(
    'button',
    { class: `adm-btn adm-btn-${variant} adm-btn-sm adm-btn-icon`, attrs: { type: 'button', title, 'aria-label': title }, on: { click: onClick } },
    icon(name, { size: 18 }),
  );
}

export function emptyState(text: string, actionLabel?: string, onAction?: () => void): HTMLElement {
  return h(
    'div',
    { class: 'adm-empty-box' },
    h('p', { text }),
    actionLabel && onAction ? h('button', { class: 'adm-btn', text: actionLabel, attrs: { type: 'button' }, on: { click: onAction } }) : null,
  );
}

export function loading(text = 'Memuat…'): HTMLElement {
  return h('div', { class: 'adm-loading' }, h('span', { class: 'adm-spinner' }), h('span', { text }));
}

export function errorBox(message: string, retry?: () => void): HTMLElement {
  return h(
    'div',
    { class: 'adm-error-box' },
    h('p', { text: message }),
    retry ? h('button', { class: 'adm-btn adm-btn-sm', text: 'Coba lagi', attrs: { type: 'button' }, on: { click: retry } }) : null,
  );
}

/* ----------------------------------------------------------------- modal */
export interface ModalHandle {
  close: () => void;
  root: HTMLElement;
  body: HTMLElement;
  setSaving: (saving: boolean) => void;
}

export function openModal(options: {
  title: string;
  description?: string;
  body: HTMLElement;
  saveLabel?: string;
  wide?: boolean;
  onSave: () => Promise<void> | void;
}): ModalHandle {
  const saveButton = h('button', { class: 'adm-btn adm-btn-primary', text: options.saveLabel ?? 'Simpan', attrs: { type: 'button' } });
  const cancelButton = h('button', { class: 'adm-btn', text: 'Batal', attrs: { type: 'button' } });
  const errorHost = h('div', {});
  const dialog = h(
    'div',
    { class: `adm-modal${options.wide ? ' adm-modal-wide' : ''}`, attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-label': options.title } },
    h(
      'div',
      { class: 'adm-modal-head' },
      h('div', {}, h('h2', { text: options.title }), options.description ? h('p', { class: 'adm-hint', text: options.description }) : null),
      h('button', { class: 'adm-x', attrs: { type: 'button', 'aria-label': 'Tutup' }, on: { click: () => close() } }, icon('close', { size: 18 })),
    ),
    h('div', { class: 'adm-modal-body' }, options.body),
    errorHost,
    h('div', { class: 'adm-modal-foot' }, cancelButton, saveButton),
  );
  const backdrop = h('div', { class: 'adm-backdrop' }, dialog);

  let closed = false;
  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') close();
  };
  function close(): void {
    if (closed) return;
    closed = true;
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
  }
  function setSaving(saving: boolean): void {
    saveButton.disabled = saving;
    cancelButton.disabled = saving;
    saveButton.textContent = saving ? 'Menyimpan…' : options.saveLabel ?? 'Simpan';
  }

  cancelButton.addEventListener('click', close);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', onKey);
  saveButton.addEventListener('click', async () => {
    errorHost.replaceChildren();
    setSaving(true);
    try {
      await options.onSave();
      close();
    } catch (error) {
      mount(errorHost, h('p', { class: 'adm-error-box', text: errorMessage(error) }));
      setSaving(false);
    }
  });
  document.body.append(backdrop);
  const firstInput = dialog.querySelector<HTMLElement>('input, select, textarea');
  firstInput?.focus();
  return { close, root: dialog, body: dialog.querySelector<HTMLElement>('.adm-modal-body') ?? dialog, setSaving };
}

/* ---------------------------------------------------------------- upload */
/** Tombol unggah beberapa berkas sekaligus (dipakai frame & stiker). */
export function bulkUploader(options: {
  label: string;
  accept: string;
  hint?: string;
  onFiles: (files: File[]) => Promise<void>;
}): HTMLElement {
  const input = h('input', { attrs: { type: 'file', accept: options.accept, multiple: 'true' } }) as HTMLInputElement;
  input.style.display = 'none';
  const status = h('span', { class: 'adm-hint', text: options.hint ?? '' });
  const button = h('button', {
    class: 'adm-btn',
    text: options.label,
    attrs: { type: 'button' },
    on: {
      click: () => input.click(),
    },
  }) as HTMLButtonElement;

  input.addEventListener('change', async () => {
    const files = Array.from(input.files ?? []);
    input.value = '';
    if (!files.length) return;
    button.disabled = true;
    const original = button.textContent;
    button.textContent = 'Mengunggah…';
    status.textContent = `${files.length} berkas diproses…`;
    try {
      await options.onFiles(files);
    } finally {
      button.disabled = false;
      button.textContent = original;
    }
  });

  return h('div', { class: 'adm-bulk' }, input, button, status);
}

export function uploader(options: {
  expect: 'frame' | 'sticker' | 'font' | 'logo' | 'face_effect';
  accept: string;
  label: string;
  hint?: string;
  current?: string | null;
  onUploaded: (asset: UploadedAsset) => void;
}): HTMLElement {
  const preview = h('div', { class: 'adm-upload-preview' });
  const setPreview = (src: string | null): void => {
    if (!src) {
      mount(preview, h('span', { class: 'adm-hint', text: 'Belum ada berkas' }));
      return;
    }
    if (src.includes('.svg') || src.endsWith('.svg')) {
      mount(preview, h('img', { attrs: { src, alt: 'Pratinjau', style: 'max-width:120px;max-height:90px' } }));
    } else if (src.includes('/fonts/') || src.endsWith('.woff2')) {
      mount(preview, h('span', { class: 'adm-hint', text: 'Berkas font WOFF2 siap dipakai.' }));
    } else {
      mount(preview, h('img', { attrs: { src, alt: 'Pratinjau', style: 'max-width:120px;max-height:90px' } }));
    }
  };
  setPreview(options.current ?? null);

  const input = h('input', { attrs: { type: 'file', accept: options.accept } }) as HTMLInputElement;
  const progress = h('progress', { attrs: { max: '1', value: '0' } });
  progress.style.display = 'none';

  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    progress.style.display = 'block';
    try {
      const asset = await uploadAsset(file, options.expect, (ratio) => {
        progress.value = ratio;
      });
      setPreview(asset.asset);
      options.onUploaded(asset);
      if (asset.warning) toast(asset.warning, { type: 'info' });
      else toast('Berkas terunggah.', { type: 'success' });
    } catch (error) {
      toast(errorMessage(error), 'error');
    } finally {
      progress.style.display = 'none';
    }
  });

  return h(
    'div',
    { class: 'adm-upload' },
    preview,
    h(
      'div',
      { class: 'adm-upload-actions' },
      h('label', { class: 'adm-btn adm-btn-sm' }, input, h('span', { text: options.label })),
      h('span', { class: 'adm-hint', text: options.hint ?? 'PNG, JPG, WEBP, atau SVG. Berkas besar otomatis dikompres.' }),
      progress,
    ),
  );
}

export async function askDelete(label: string): Promise<boolean> {
  return confirmDialog({
    title: `Hapus ${label}?`,
    body: 'Tindakan ini tidak bisa dibatalkan. Aset yang masih dipakai di layout atau sesi lain tidak terpengaruh langsung, tapi pengguna tidak akan bisa memilihnya lagi.',
    confirmLabel: 'Hapus',
    danger: true,
  });
}

export function timeAgo(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const diff = Date.now() - date.getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return 'baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  return formatDateId(date, 'id-short');
}

export function sectionHead(title: string, subtitle: string, actionLabel?: string, onAction?: () => void): HTMLElement {
  return h(
    'div',
    { class: 'adm-page-head' },
    h('div', {}, h('span', { class: 'adm-kicker', text: 'Admin' }), h('h1', { text: title }), h('p', { class: 'adm-hint', text: subtitle })),
    actionLabel && onAction
      ? h('button', { class: 'adm-btn adm-btn-primary', text: actionLabel, attrs: { type: 'button' }, on: { click: onAction } })
      : null,
  );
}
