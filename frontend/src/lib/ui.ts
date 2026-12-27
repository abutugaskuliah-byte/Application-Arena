/** Helper DOM, toast, dialogo. Tidak memakai alert/confirm bawaan browser. */

import { icon as svgIcon } from './icons';

type Props = {
  class?: string;
  text?: string;
  /** Hanya untuk markup internal yang sudah pasti aman. */
  html?: string;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  style?: Partial<CSSStyleDeclaration>;
  dataset?: Record<string, string>;
  on?: Partial<Record<keyof HTMLElementEventMap, (event: Event) => void>>;
};

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Array<Node | string | number | null | undefined | false>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  if (props.text !== undefined) node.textContent = props.text;
  if (props.html !== undefined) node.innerHTML = props.html;
  if (props.attrs) {
    for (const [key, value] of Object.entries(props.attrs)) {
      if (value === null || value === undefined || value === false) continue;
      node.setAttribute(key, String(value));
    }
  }
  if (props.style) Object.assign(node.style, props.style);
  if (props.dataset) {
    for (const [key, value] of Object.entries(props.dataset)) node.dataset[key] = value;
  }
  if (props.on) {
    for (const [key, handler] of Object.entries(props.on)) {
      if (handler) node.addEventListener(key, handler as EventListener);
    }
  }
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function clear(node: Element): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function mount(parent: Element, ...nodes: Array<Node | string | null | undefined>): void {
  clear(parent);
  for (const node of nodes) {
    if (node === null || node === undefined) continue;
    parent.append(node instanceof Node ? node : document.createTextNode(node));
  }
}

export const $ = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document) =>
  root.querySelector<T>(selector);

export const $$ = <T extends Element = HTMLElement>(selector: string, root: ParentNode = document) =>
  Array.from(root.querySelectorAll<T>(selector));

export function uid(prefix = 'id'): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function formatBytes(bytes: number): string {
  if (!bytes) return '0 KB';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h} jam ${m} menit`;
  if (m > 0) return `${m} menit ${s} detik`;
  return `${s} detik`;
}

const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const MONTHS_ID_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

export function formatDateId(
  date: Date,
  format: 'id-long' | 'id-short' | 'iso' | 'slash' = 'id-short',
): string {
  const d = date.getDate();
  const m = date.getMonth();
  const y = date.getFullYear();
  switch (format) {
    case 'id-long':
      return `${DAYS_ID[date.getDay()]}, ${d} ${MONTHS_ID[m]} ${y}`;
    case 'iso':
      return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    case 'slash':
      return `${String(d).padStart(2, '0')}/${String(m + 1).padStart(2, '0')}/${y}`;
    default:
      return `${d} ${MONTHS_ID_SHORT[m]} ${y}`;
  }
}

export function formatTimeId(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}.${String(date.getMinutes()).padStart(2, '0')}`;
}

export function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return '-';
  const diff = Math.round((Date.now() - then) / 1000);
  if (diff < 60) return 'baru saja';
  if (diff < 3600) return `${Math.round(diff / 60)} menit lalu`;
  if (diff < 86400) return `${Math.round(diff / 3600)} jam lalu`;
  if (diff < 604800) return `${Math.round(diff / 86400)} hari lalu`;
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
}

/* --------------------------------------------------------------- toast */
type ToastType = 'info' | 'success' | 'error';

function toastStack(): HTMLElement {
  let stack = document.querySelector<HTMLElement>('.toast-stack');
  if (!stack) {
    stack = h('div', { class: 'toast-stack', attrs: { role: 'status', 'aria-live': 'polite' } });
    document.body.append(stack);
  }
  return stack;
}

export function toast(
  message: string,
  options: ToastType | { type?: ToastType; title?: string; timeout?: number } = {},
): void {
  const options_ = typeof options === 'string' ? { type: options } : options;
  const type = options_.type ?? 'info';
  const close = h('button', {
    class: 't-close',
    attrs: { 'aria-label': 'Tutup pemberitahuan' },
  }, svgIcon('close', { size: 16 }));
  const node = h(
    'div',
    { class: `toast ${type}` },
    h('span', { class: 't-icon', attrs: { 'aria-hidden': 'true' } }, svgIcon(type === 'error' ? 'warning' : type === 'success' ? 'check' : 'info')),
    h('div', {}, options_.title ? h('strong', { text: options_.title }) : null, h('span', { text: message })),
    close,
  );
  const stack = toastStack();
  stack.append(node);
  const remove = () => node.remove();
  close.addEventListener('click', remove);
  const timeout = options_.timeout ?? (type === 'error' ? 7000 : 4200);
  window.setTimeout(remove, timeout);
}

/* --------------------------------------------------------------- dialog */
interface DialogAction {
  label: string;
  value: boolean | string | null;
  variant?: 'primary' | 'ghost' | 'danger';
}

interface DialogOptions {
  title: string;
  body?: Node | string;
  actions: DialogAction[];
  wide?: boolean;
}

let openDialogCount = 0;

export function dialog(options: DialogOptions): Promise<boolean | string | null> {
  return new Promise((resolve) => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const backdrop = h('div', { class: 'modal-backdrop', attrs: { role: 'presentation' } });
    const titleId = uid('dialog-title');
    const modal = h('div', {
      class: `modal${options.wide ? ' wide' : ''}`,
      attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId },
    });
    const body = h('div', { class: 'modal-body' });
    if (typeof options.body === 'string') body.textContent = options.body;
    else if (options.body) body.append(options.body);

    const actions = h('div', { class: 'modal-actions' });
    let settled = false;
    const finish = (value: boolean | string | null) => {
      if (settled) return;
      settled = true;
      openDialogCount = Math.max(0, openDialogCount - 1);
      backdrop.remove();
      document.removeEventListener('keydown', onKey);
      previousFocus?.focus?.();
      resolve(value);
    };

    for (const action of options.actions) {
      const button = h('button', {
        class: `btn ${action.variant === 'danger' ? 'danger' : action.variant === 'ghost' ? 'ghost' : ''}`.trim(),
        text: action.label,
      });
      button.addEventListener('click', () => finish(action.value));
      actions.append(button);
    }

    modal.append(h('h2', { text: options.title, attrs: { id: titleId } }), body, actions);
    backdrop.append(modal);

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(null);
      }
      if (event.key === 'Tab') {
        const focusables = modal.querySelectorAll<HTMLElement>(
          'button:not(:disabled), [href], input:not(:disabled), select, textarea, [tabindex]:not([tabindex="-1"])',
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) finish(null);
    });
    document.addEventListener('keydown', onKey);
    openDialogCount += 1;
    document.body.append(backdrop);
    const focusTarget = modal.querySelector<HTMLElement>('button, input, textarea, select');
    focusTarget?.focus();
  });
}

export async function confirmDialog(options: {
  title: string;
  body?: Node | string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}): Promise<boolean> {
  const result = await dialog({
    title: options.title,
    body: options.body,
    actions: [
      { label: options.cancelLabel ?? 'Batal', value: false, variant: 'ghost' },
      { label: options.confirmLabel ?? 'Lanjut', value: true, variant: options.danger ? 'danger' : 'primary' },
    ],
  });
  return result === true;
}

export async function promptDialog(options: {
  title: string;
  label?: string;
  value?: string;
  placeholder?: string;
  maxlength?: number;
  multiline?: boolean;
  confirmLabel?: string;
}): Promise<string | null> {
  const input = options.multiline
    ? h('textarea', { attrs: { maxlength: options.maxlength ?? 280, placeholder: options.placeholder ?? '' } })
    : h('input', {
        attrs: { type: 'text', maxlength: options.maxlength ?? 80, placeholder: options.placeholder ?? '' },
      });
  input.value = options.value ?? '';
  const wrapper = h(
    'div',
    { class: 'field' },
    options.label ? h('label', { text: options.label }) : null,
    input,
  );
  const result = await dialog({
    title: options.title,
    body: wrapper,
    actions: [
      { label: 'Batal', value: null, variant: 'ghost' },
      { label: options.confirmLabel ?? 'Simpan', value: 'ok' },
    ],
  });
  if (result !== 'ok') return null;
  return input.value.trim();
}

export function isDialogOpen(): boolean {
  return openDialogCount > 0;
}

/* --------------------------------------------------------------- misc */
export function debounce<T extends (...args: never[]) => void>(fn: T, delay = 200): T {
  let timer = 0;
  return ((...args: Parameters<T>) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => fn(...args), delay);
  }) as T;
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = h('a', { attrs: { href: url, download: filename } });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function copyText(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  return Promise.reject(new Error('Clipboard tidak tersedia'));
}
