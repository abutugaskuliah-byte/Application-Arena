/**
 * Satu set ikon garis untuk seluruh aplikasi.
 *
 * Aturan supaya terasa satu tangan: kanvas 24, tebal garis 1.7, ujung bulat,
 * sudut membulat, warna ikut `currentColor`. Tidak ada pustaka ikon, tidak ada
 * emoji. Ikon dibuat sedikit tidak simetris supaya terasa digambar tangan,
 * bukan dipotong dari paket stok.
 */

export type IconName =
  | 'arrow-left'
  | 'arrow-right'
  | 'camera'
  | 'check'
  | 'chevron-down'
  | 'chevron-left'
  | 'chevron-right'
  | 'close'
  | 'copy'
  | 'download'
  | 'down'
  | 'expand'
  | 'external'
  | 'face'
  | 'film'
  | 'filter'
  | 'frame'
  | 'gear'
  | 'heart'
  | 'image'
  | 'info'
  | 'layout'
  | 'link'
  | 'lock'
  | 'menu'
  | 'mirror'
  | 'pencil'
  | 'plus'
  | 'print'
  | 'qr'
  | 'refresh'
  | 'reset'
  | 'rotate'
  | 'save'
  | 'scan'
  | 'scissors'
  | 'share'
  | 'sparkle'
  | 'star'
  | 'sticker'
  | 'swap-h'
  | 'swap-v'
  | 'tap'
  | 'timer'
  | 'trash'
  | 'undo'
  | 'redo'
  | 'type'
  | 'unlock'
  | 'up'
  | 'upload'
  | 'video'
  | 'warning';

const NS = 'http://www.w3.org/2000/svg';

/** Isi `<svg>` per ikon (path saja, semuanya garis). */
const SHAPES: Record<IconName, string> = {
  'arrow-left': '<path d="M19.2 12.1c-4.7-.2-9.3-.1-13.9.1"/><path d="M10.7 6.3 5 12l5.5 5.7"/>',
  'arrow-right': '<path d="M4.8 11.9c4.7.2 9.3.1 13.9-.1"/><path d="M13.3 6.3 19 12l-5.5 5.7"/>',
  camera:
    '<path d="M4.2 9.1c0-1 .8-1.8 1.8-1.8h2.3l1.2-1.9c.2-.4.6-.6 1-.6h3c.4 0 .8.2 1 .6l1.2 1.9H18c1 0 1.8.8 1.8 1.8v8.1c0 1-.8 1.8-1.8 1.8H6c-1 0-1.8-.8-1.8-1.8V9.1Z"/><circle cx="12" cy="13" r="3.4"/><path d="M17.5 10.5h.01"/>',
  check: '<circle cx="12" cy="12.1" r="8.1"/><path d="M8.2 12.3c.9.8 1.7 1.7 2.5 2.6 1.6-1.9 3.2-3.6 5.1-5.2"/>',
  'chevron-down': '<path d="M5.4 9.2c2.2 2.2 4.4 4.3 6.6 6.5 2.2-2.2 4.4-4.3 6.6-6.5"/>',
  'chevron-left': '<path d="M14.8 4.7c-2.3 2.4-4.5 4.8-6.7 7.3 2.2 2.5 4.4 4.9 6.7 7.3"/>',
  'chevron-right': '<path d="M9.2 4.7c2.3 2.4 4.5 4.8 6.7 7.3-2.2 2.5-4.4 4.9-6.7 7.3"/>',
  close: '<path d="M6.3 6.5c3.8 3.7 7.5 7.4 11.3 11.1"/><path d="M17.5 6.4c-3.7 3.8-7.4 7.5-11.1 11.3"/>',
  copy:
    '<path d="M8.6 8.3V6.5c0-1 .8-1.8 1.8-1.8h6.9c1 0 1.8.8 1.8 1.8v7c0 1-.8 1.8-1.8 1.8h-1.8"/><path d="M5 8.4h8.3c1 0 1.8.8 1.8 1.8v7.5c0 1-.8 1.8-1.8 1.8H5c-1 0-1.8-.8-1.8-1.8v-7.5c0-1 .8-1.8 1.8-1.8Z"/>',
  download:
    '<path d="M12 4v10.8"/><path d="M7.6 10.9c1.5 1.5 2.9 2.9 4.4 4.3 1.5-1.4 2.9-2.8 4.4-4.3"/><path d="M4.6 17.3v1.5c0 .8.6 1.4 1.4 1.4h12c.8 0 1.4-.6 1.4-1.4v-1.5"/>',
  down: '<path d="M12 4.6c-.2 4.9-.1 9.7.1 14.5"/><path d="M6.8 13.8 12 19.1l5.2-5.4"/>',
  expand: '<path d="M9.4 4.5H5.8c-.7 0-1.3.6-1.3 1.3v3.6M14.6 4.5h3.6c.7 0 1.3.6 1.3 1.3v3.6M9.4 19.5H5.8c-.7 0-1.3-.6-1.3-1.3v-3.6M14.6 19.5h3.6c.7 0 1.3-.6 1.3-1.3v-3.6"/>',
  external: '<path d="M7.2 16.9c3.4-3.4 6.7-6.7 10-10.1"/><path d="M9.7 6.7c2.6-.1 5-.1 7.6 0 .1 2.5.1 5 0 7.5"/>',
  face: '<circle cx="12" cy="12" r="8.1"/><path d="M9.1 10.3h.01M15 10.3h.01"/><path d="M8.7 13.8c1.9 1.8 4.6 1.8 6.6 0"/>',
  film:
    '<path d="M5.6 5.3h12.8c1 0 1.8.8 1.8 1.8v9.8c0 1-.8 1.8-1.8 1.8H5.6c-1 0-1.8-.8-1.8-1.8V7.1c0-1 .8-1.8 1.8-1.8Z"/><path d="M7.4 5.5v12.9M16.6 5.5v12.9M4 9.2h3.3M4 12.2h3.3M4 15.2h3.3M16.7 9.2H20M16.7 12.2H20M16.7 15.2H20"/>',
  filter: '<path d="M4.1 5.4c5.3-.2 10.5-.2 15.8 0-2 2.4-4 4.8-6.1 7.2v5.5l-3.6 1.9v-7.4C8.1 10.2 6.1 7.8 4.1 5.4Z"/>',
  frame:
    '<path d="M5.5 4.6h13c.6 0 1.1.5 1.1 1.1v12.7c0 .6-.5 1.1-1.1 1.1h-13c-.6 0-1.1-.5-1.1-1.1V5.7c0-.6.5-1.1 1.1-1.1Z"/><path d="M7.6 7.9h8.9v8.3H7.6z"/>',
  gear: '<path d="M4.5 7.3h5.9M14.8 7.3h4.7M4.5 16.7h4.3M13.2 16.7h6.3"/><circle cx="12.6" cy="7.3" r="1.9"/><circle cx="11" cy="16.7" r="1.9"/>',
  heart: '<path d="M12 19.8c-2.2-1.6-6.9-5-6.9-9a4 4 0 0 1 6.9-2.7A4 4 0 0 1 18.9 10.8c0 4-4.7 7.4-6.9 9Z"/>',
  image:
    '<path d="M5.7 5.2h12.6c1 0 1.8.8 1.8 1.8v10c0 1-.8 1.8-1.8 1.8H5.7c-1 0-1.8-.8-1.8-1.8v-10c0-1 .8-1.8 1.8-1.8Z"/><circle cx="9.1" cy="10" r="1.4"/><path d="M4.4 16.4c1.5-1.3 2.9-2.7 4.3-4 1.1.9 2.1 1.9 3.1 2.9.9-.8 1.8-1.6 2.6-2.4l5 4.7"/>',
  info: '<circle cx="12" cy="12" r="8.1"/><path d="M12 11v5.2M12 7.9h.01"/>',
  layout:
    '<path d="M5.6 4.7h12.8c.6 0 1.1.5 1.1 1.1v12.5c0 .6-.5 1.1-1.1 1.1H5.6c-.6 0-1.1-.5-1.1-1.1V5.8c0-.6.5-1.1 1.1-1.1Z"/><path d="M4.5 9.6h15M9.7 9.7v9.6"/>',
  link: '<path d="M10.4 13.7a3.6 3.6 0 0 0 5.1 0l2.2-2.2a3.6 3.6 0 0 0-5.1-5.1l-1.1 1.1"/><path d="M13.6 10.3a3.6 3.6 0 0 0-5.1 0l-2.2 2.2a3.6 3.6 0 0 0 5.1 5.1l1.1-1.1"/>',
  lock: '<path d="M6.6 10.2h10.8c.7 0 1.3.6 1.3 1.3v7c0 .7-.6 1.3-1.3 1.3H6.6c-.7 0-1.3-.6-1.3-1.3v-7c0-.7.6-1.3 1.3-1.3Z"/><path d="M8.6 10V8.1a3.4 3.4 0 0 1 6.8 0V10M12 13.7v2.9"/>',
  menu: '<path d="M4.7 7.4c4.9-.4 9.8-.4 14.7 0M4.7 12c4.9-.4 9.8-.4 14.7 0M4.7 16.6c4.9-.4 9.8-.4 14.7 0"/>',
  mirror: '<path d="M12 4.3v15.4" stroke-dasharray="1.6 3"/><path d="M8.9 7.7 4.3 12l4.6 4.3M15.1 7.7 19.7 12l-4.6 4.3"/>',
  pencil: '<path d="M5 19.1c.4-1.6.8-3.2 1.2-4.7L15.7 4.9c.7-.7 1.8-.7 2.5 0l1 1c.7.7.7 1.8 0 2.5L9.7 17.9c-1.5.4-3.1.8-4.7 1.2Z"/><path d="M14.4 6.2c1.1 1 2.2 2.1 3.2 3.2"/>',
  plus: '<path d="M12 4.9c.2 4.7.2 9.5 0 14.2M4.9 12c4.7-.2 9.5-.2 14.2 0"/>',
  print: '<path d="M7.4 8.3V4.8h9.3v3.5"/><path d="M4.8 8.4h14.4c.6 0 1.1.5 1.1 1.1v5.9c0 .6-.5 1.1-1.1 1.1h-2.8M7.5 13.7H4.7c-.6 0-1.1-.5-1.1-1.1V9.5c0-.6.5-1.1 1.1-1.1"/><path d="M7.4 13.4h9.3v5.8H7.4z"/>',
  qr: '<path d="M5.1 3.9h4.5c.7 0 1.2.5 1.2 1.2v4.5c0 .7-.5 1.2-1.2 1.2H5.1c-.7 0-1.2-.5-1.2-1.2V5.1c0-.7.5-1.2 1.2-1.2Z"/><path d="M14.9 3.9h4.5c.7 0 1.2.5 1.2 1.2v4.5c0 .7-.5 1.2-1.2 1.2h-4.5c-.7 0-1.2-.5-1.2-1.2V5.1c0-.7.5-1.2 1.2-1.2Z"/><path d="M5.1 13.2h4.5c.7 0 1.2.5 1.2 1.2v4.5c0 .7-.5 1.2-1.2 1.2H5.1c-.7 0-1.2-.5-1.2-1.2v-4.5c0-.7.5-1.2 1.2-1.2Z"/><path d="M14.2 13.4h2.4v2.4h-2.4zM18.6 17.8h2v2h-2zM14.2 20.1h1.4M20.6 13.4v1.4"/>',
  refresh: '<path d="M19.6 11.8a7.7 7.7 0 0 0-13-4.9"/><path d="M19.8 4.8v5.1h-5.1"/><path d="M4.4 12.2a7.7 7.7 0 0 0 13 4.9"/><path d="M4.2 19.2v-5.1h5.1"/>',
  reset: '<path d="M18.9 12a7 7 0 1 1-2.1-5"/><path d="M19.4 4.7v4.4h-4.4"/>',
  rotate: '<path d="M18.6 12.1a6.7 6.7 0 1 1-2-4.8"/><path d="M18.9 5.2v3.9h-3.9"/>',
  save: '<path d="M5.1 5.7c0-1 .8-1.8 1.8-1.8h7.9l3.9 3.9v9.5c0 1-.8 1.8-1.8 1.8H6.9c-1 0-1.8-.8-1.8-1.8V5.7Z"/><path d="M8.5 4.1v4.3h5.8V4.1M8.4 19.1v-5.2h7.1v5.2"/>',
  scan: '<path d="M4.6 8.6V6.7c0-1.2.9-2.1 2.1-2.1h2M15.3 4.6h2c1.2 0 2.1.9 2.1 2.1v1.9M19.4 15.4v1.9c0 1.2-.9 2.1-2.1 2.1h-2M8.7 19.4h-2c-1.2 0-2.1-.9-2.1-2.1v-1.9"/><path d="M9.2 10.2v.9M15 10.2v.9M9.6 14.3c1.5 1.2 3.3 1.2 4.8 0"/>',
  scissors: '<circle cx="6.9" cy="7.4" r="2.2"/><circle cx="6.9" cy="16.6" r="2.2"/><path d="M8.8 9.1c3.5 3 7 5.9 10.5 8.9M8.8 14.9c3.5-3 7-5.9 10.5-8.9"/>',
  share: '<path d="M12 15.4V4.1"/><path d="M8.2 7.8 12 3.9l3.8 3.9"/><path d="M6 12.4H4.9v7.2c0 .3.2.5.5.5h13.2c.3 0 .5-.2.5-.5v-7.2H18"/>',
  sparkle:
    '<path d="M11.2 3.9c.8 4 2.2 5.4 6.2 6.2-4 .8-5.4 2.2-6.2 6.2-.8-4-2.2-5.4-6.2-6.2 4-.8 5.4-2.2 6.2-6.2Z"/><path d="M18.3 15.6c.3 1.6.9 2.2 2.5 2.5-1.6.3-2.2.9-2.5 2.5-.3-1.6-.9-2.2-2.5-2.5 1.6-.3 2.2-.9 2.5-2.5Z"/>',
  star: '<path d="M12 4.1c.9 2.2 1.8 4.3 2.7 6.3 2.2.1 4.4.2 6.6.3-1.7 1.6-3.4 3.2-5 4.8.5 2.2 1 4.4 1.5 6.6-1.9-1.2-3.9-2.4-5.8-3.6-1.9 1.2-3.9 2.4-5.8 3.6.5-2.2 1-4.4 1.5-6.6-1.6-1.6-3.3-3.2-5-4.8 2.2-.1 4.4-.2 6.6-.3.9-2 1.8-4.1 2.7-6.3Z"/>',
  sticker:
    '<path d="M6.1 4.9c3.6-1.4 8.9-1.6 11.4.8 2.3 2.2 2 6.4.4 8.9-1.7 2.6-5 4.2-8.1 3.6-3.3-.6-5.8-3.4-5.5-6.8.2-2.7 1-4.9 1.8-6.5Z"/><path d="M15.2 4.4c.7 1.3 1.4 2.6 2.1 3.9 1.4.6 2.8 1.2 4.2 1.8"/>',
  'swap-h': '<path d="M4.4 8.2c4.5-.2 9-.2 13.5 0"/><path d="M14.6 4.9 18 8.2l-3.4 3.3"/><path d="M19.6 15.8c-4.5.2-9 .2-13.5 0"/><path d="M9.4 12.5 6 15.8l3.4 3.3"/>',
  'swap-v': '<path d="M8.2 4.4c-.2 4.5-.2 9 0 13.5"/><path d="M4.9 14.6 8.2 18l3.3-3.4"/><path d="M15.8 19.6c.2-4.5.2-9 0-13.5"/><path d="M12.5 9.4 15.8 6l3.3 3.4"/>',
  tap: '<path d="M10.6 11.3V6.6c0-1 .8-1.8 1.8-1.8s1.8.8 1.8 1.8v5.1"/><path d="M14.2 11.5c0-.9.7-1.6 1.6-1.6s1.6.7 1.6 1.6v3.6c0 2.6-2 4.7-4.6 4.7-1.7 0-3-.9-3.9-2.3l-2.4-3.7c-.5-.8-.3-1.7.5-2.1.7-.4 1.6-.2 2.1.5l1 1.4"/><path d="M8 7.4a4.4 4.4 0 0 1 8.8 0"/>',
  timer: '<circle cx="12" cy="13.2" r="7.2"/><path d="M12 9.4v3.9l2.5 1.5M9.6 3.9h4.7M12 3.9v1.9"/>',
  undo: '<path d="M8.4 7.5 4.7 11.2l3.7 3.7"/><path d="M5 11.2h8.4c3.4 0 5.9 2.1 5.9 5.2"/>',
  redo: '<path d="M15.6 7.5 19.3 11.2l-3.7 3.7"/><path d="M19 11.2h-8.4c-3.4 0-5.9 2.1-5.9 5.2"/>',
  trash: '<path d="M5.4 7.4c4.4-.3 8.8-.3 13.2 0"/><path d="M9.4 7.2V5.5c0-.7.5-1.2 1.2-1.2h2.8c.7 0 1.2.5 1.2 1.2v1.7"/><path d="M6.9 7.7c.3 3.5.6 7 .9 10.5.1.9.8 1.6 1.7 1.6h5c.9 0 1.6-.7 1.7-1.6.3-3.5.6-7 .9-10.5"/><path d="M10.3 11v5.3M13.7 11v5.3"/>',
  type: '<path d="M5 6.1c4.7-.2 9.3-.2 14 0"/><path d="M12 6.3v13M9 19.5h6"/>',
  unlock: '<path d="M6.6 10.2h10.8c.7 0 1.3.6 1.3 1.3v7c0 .7-.6 1.3-1.3 1.3H6.6c-.7 0-1.3-.6-1.3-1.3v-7c0-.7.6-1.3 1.3-1.3Z"/><path d="M8.6 10V8.1a3.4 3.4 0 0 1 6.4-1.6M12 13.7v2.9"/>',
  up: '<path d="M12 19.4c.2-4.9.1-9.7-.1-14.5"/><path d="M6.8 10.2 12 4.9l5.2 5.4"/>',
  upload: '<path d="M12 15.9V5.1"/><path d="M8.2 8.8 12 5l3.8 3.8"/><path d="M4.6 15.4v3.1c0 .7.6 1.3 1.3 1.3h12.2c.7 0 1.3-.6 1.3-1.3v-3.1"/>',
  video: '<path d="M4.6 7.1h9.1c.9 0 1.6.7 1.6 1.6v6.6c0 .9-.7 1.6-1.6 1.6H4.6c-.9 0-1.6-.7-1.6-1.6V8.7c0-.9.7-1.6 1.6-1.6Z"/><path d="M15.4 11c1.4-.9 2.8-1.8 4.2-2.7v7.4c-1.4-.9-2.8-1.8-4.2-2.7"/>',
  warning: '<path d="M12 4.3c3 5.1 6 10.2 9 15.3-6-.1-12-.1-18 0 3-5.1 6-10.2 9-15.3Z"/><path d="M12 9.4v4.7M12 17.2h.01"/>',
};

/** Buat elemen SVG ikon. `className` tambahan opsional. */
export function icon(name: IconName, options: { size?: number; className?: string } = {}): SVGSVGElement {
  const size = options.size ?? 20;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('class', `icon${options.className ? ` ${options.className}` : ''}`);
  svg.innerHTML = SHAPES[name];
  return svg;
}

/** Ikon di dalam `<span>` supaya mudah ditempel di teks/tombol. */
export function iconSpan(name: IconName, className = 'icon-wrap'): HTMLSpanElement {
  const wrapper = document.createElement('span');
  wrapper.className = className;
  wrapper.setAttribute('aria-hidden', 'true');
  wrapper.append(icon(name));
  return wrapper;
}
