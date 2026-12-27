/** Kontrol kecil yang dipakai berulang di studio dan dashboard. */

import { h, uid } from '../lib/ui';
import { icon, type IconName } from '../lib/icons';

export function section(title: string, ...children: Array<Node | null | undefined | false>): HTMLElement {
  return h(
    'div',
    { class: 'panel-section' },
    h('h3', { text: title }),
    ...children.filter(Boolean) as Node[],
  );
}

export function slider(options: {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  format?: (value: number) => string;
  onInput: (value: number) => void;
  onChange?: (value: number) => void;
}): HTMLElement {
  const id = uid('range');
  const output = h('output', { text: (options.format ?? String)(options.value) });
  const input = h('input', {
    attrs: {
      type: 'range',
      id,
      min: options.min,
      max: options.max,
      step: options.step ?? 1,
      value: options.value,
    },
  });
  input.addEventListener('input', () => {
    const value = Number(input.value);
    output.textContent = (options.format ?? String)(value);
    options.onInput(value);
  });
  input.addEventListener('change', () => {
    options.onChange?.(Number(input.value));
  });
  return h(
    'div',
    { class: 'slider-field' },
    h('div', { class: 'slider-head' }, h('label', { text: options.label, attrs: { for: id } }), output),
    input,
  );
}

export function toggle(options: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
}): HTMLElement {
  const input = h('input', { attrs: { type: 'checkbox' } });
  input.checked = options.checked;
  input.addEventListener('change', () => options.onChange(input.checked));
  return h(
    'label',
    { class: 'check' },
    input,
    h('span', {}, h('span', { text: options.label }), options.hint ? h('span', { class: 'hint', text: ` ${options.hint}` }) : null),
  );
}

export function segmented(options: {
  label?: string;
  value: string;
  items: Array<{ value: string; label: string; title?: string }>;
  onChange: (value: string) => void;
  className?: string;
}): HTMLElement {
  const group = h('div', {
    class: `segmented ${options.className ?? ''}`.trim(),
    attrs: { role: 'group', 'aria-label': options.label ?? 'Pilihan' },
  });
  options.items.forEach((item) => {
    const button = h('button', {
      text: item.label,
      attrs: {
        type: 'button',
        'aria-pressed': String(options.value === item.value),
        title: item.title ?? item.label,
      },
    });
    button.addEventListener('click', () => {
      group.querySelectorAll('button').forEach((node) => node.setAttribute('aria-pressed', 'false'));
      button.setAttribute('aria-pressed', 'true');
      options.onChange(item.value);
    });
    group.append(button);
  });
  if (!options.label) return group;
  return h('div', { class: 'field-inline' }, h('span', { class: 'field-label', text: options.label }), group);
}

export function colorField(options: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}): HTMLElement {
  const color = h('input', { attrs: { type: 'color', value: normalizeHex(options.value), 'aria-label': `${options.label} color picker` } });
  const text = h('input', { attrs: { type: 'text', value: options.value, maxlength: 9, 'aria-label': `${options.label} hex` } });
  const apply = (value: string) => {
    const clean = normalizeHex(value);
    color.value = clean;
    text.value = clean.length > 7 ? clean.slice(0, 7) : clean;
    options.onChange(clean);
  };
  color.addEventListener('input', () => apply(color.value));
  text.addEventListener('change', () => {
    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(text.value.trim())) apply(text.value.trim());
    else text.value = color.value;
  });
  return h(
    'div',
    { class: 'field' },
    h('span', { class: 'field-label', text: options.label }),
    h('div', { class: 'inline-color' }, color, text),
  );
}

export function normalizeHex(value: string): string {
  const clean = (value || '#FFF6EC').trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(clean)) {
    if (clean.length === 4) {
      return `#${clean[1]}${clean[1]}${clean[2]}${clean[2]}${clean[3]}${clean[3]}`.toUpperCase();
    }
    return clean.toUpperCase();
  }
  return '#FFF6EC';
}

export function filePicker(options: {
  label: string;
  accept: string;
  multiple?: boolean;
  hint?: string;
  onFiles: (files: File[]) => void;
}): HTMLElement {
  const id = uid('file');
  const input = h('input', {
    attrs: { type: 'file', id, accept: options.accept, multiple: options.multiple ? 'true' : null },
  });
  input.addEventListener('change', () => {
    const files = Array.from(input.files ?? []);
    if (files.length) options.onFiles(files);
    input.value = '';
  });
  return h(
    'div',
    { class: 'field' },
    h('label', { text: options.label, attrs: { for: id } }),
    input,
    options.hint ? h('span', { class: 'hint', text: options.hint }) : null,
  );
}

export function button(
  label: string,
  onClick: () => void,
  options: { variant?: 'primary' | 'ghost' | 'danger' | 'quiet' | 'ink' | 'butter' | 'mint'; small?: boolean; icon?: IconName; title?: string; disabled?: boolean } = {},
): HTMLButtonElement {
  const node = h('button', {
    class: `btn ${options.variant && options.variant !== 'primary' ? options.variant : ''} ${options.small ? 'sm' : ''}`.trim(),
    attrs: { type: 'button', title: options.title ?? label },
  });
  if (options.icon) node.append(icon(options.icon, { className: 'btn-icon' }));
  node.append(document.createTextNode(label));
  if (options.disabled) node.disabled = true;
  node.addEventListener('click', onClick);
  return node;
}

export function iconButton(
  name: IconName,
  title: string,
  onClick: () => void,
  options: { variant?: 'primary' | 'ghost' | 'danger' | 'quiet' | 'ink' | 'butter' | 'mint'; small?: boolean; disabled?: boolean } = {},
): HTMLButtonElement {
  const node = h('button', {
    class: `btn icon-only ${options.variant && options.variant !== 'primary' ? options.variant : ''} ${options.small ? 'sm' : ''}`.trim(),
    attrs: { type: 'button', title, 'aria-label': title },
  });
  node.append(icon(name));
  if (options.disabled) node.disabled = true;
  node.addEventListener('click', onClick);
  return node;
}

export function emptyState(text: string): HTMLElement {
  return h('div', { class: 'gallery-empty' }, h('span', { text }), );
}

export function loadingRow(text = 'Memuat…'): HTMLElement {
  return h(
    'div',
    { class: 'loading-block' },
    h('span', { class: 'spinner' }),
    h('span', { text }),
  );
}
