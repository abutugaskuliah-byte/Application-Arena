/** Tab Teks: lapisan teks bebas plus pengaturan footer (logo, tanggal, waktu). */

import { getFonts } from '../../lib/assets';
import { newTextLayer } from '../../lib/state';
import type { TextLayer } from '../../lib/types';
import { h, mount, toast } from '../../lib/ui';
import type { StudioCtx } from '../context';
import { button, colorField, filePicker, iconButton, section, segmented, slider, toggle } from '../ui-kit';
import { icon } from '../../lib/icons';

const PRESETS = [
  'Happy Birthday',
  'Besties',
  'Graduation Day',
  'Our Moment',
  'Selamanya',
  'Squad Goals',
];

export function textPanel(ctx: StudioCtx): HTMLElement {
  const state = ctx.state();
  const selected = state.texts.find((item) => item.id === ctx.selection.textId) ?? null;
  const container = h(
    'div',
    {},
    h('h2', { text: 'Teks & footer' }),
    h('p', { class: 'panel-lead', text: 'Tulis apa saja, atur gaya hurufnya, lalu lengkapi logo, tanggal, dan waktu di footer.' }),
    h(
      'div',
      { class: 'btn-row' },
      button('Tambah lapisan teks', () => {
        const layer = newTextLayer(state.layout.width, state.layout.height);
        ctx.mutate((draft) => {
          draft.texts.push(layer);
        }, 'tambah-teks');
        ctx.select('text', layer.id);
        ctx.renderPreview();
        ctx.rerenderPanel();
        window.setTimeout(() => {
          const textarea = ctx.root.querySelector<HTMLTextAreaElement>('#text-content');
          textarea?.focus();
          textarea?.select();
        }, 60);
      }, { icon: 'plus' }),
    ),
  );

  if (selected) {
    container.append(textEditor(ctx, selected));
  } else {
    container.append(
      h('div', { class: 'warn-box', attrs: { style: 'margin-top:14px' } }, icon('pencil', { className: 'warn-icon' }), h('span', { text: 'Belum ada lapisan teks dipilih. Tambah lapisan baru atau pilih salah satu dari daftar di bawah.' })),
    );
  }

  const layerHost = h('div', {});
  container.append(section(`Lapisan teks (${state.texts.length})`, layerHost));
  renderTextLayers(ctx, layerHost);

  container.append(footerSection(ctx));
  return container;
}

function textEditor(ctx: StudioCtx, layer: TextLayer): HTMLElement {
  const state = ctx.state();
  const textarea = h('textarea', {
    attrs: { id: 'text-content', maxlength: '120', rows: '2', 'aria-label': 'Isi teks' },
  });
  textarea.value = layer.text;
  textarea.addEventListener('input', () => {
    ctx.live((draft) => {
      const item = draft.texts.find((entry) => entry.id === layer.id);
      if (item) item.text = textarea.value;
    }, 'teks');
  });

  const fontSelect = h('select', { attrs: { 'aria-label': 'Pilih font' } });
  fontSelect.append(h('option', { text: 'Memuat font…', attrs: { value: '' } }));
  void getFonts().then((fonts) => {
    fontSelect.replaceChildren(
      ...fonts.map((font) =>
        h('option', {
          text: `${font.name}${font.category ? ` · ${font.category}` : ''}`,
          attrs: { value: String(font.id), selected: layer.fontId === font.id },
        }),
      ),
    );
  });
  fontSelect.addEventListener('change', async () => {
    const fontId = Number(fontSelect.value);
    const fonts = await getFonts();
    const font = fonts.find((item) => item.id === fontId);
    if (!font) return;
    await ctx.loadFont(fontId);
    ctx.mutate((draft) => {
      const item = draft.texts.find((entry) => entry.id === layer.id);
      if (!item) return;
      item.fontId = fontId;
      item.fontFamily = font.family;
    }, 'font-teks');
    ctx.renderPreview();
  });

  const presetRow = h('div', { class: 'gallery-bar', attrs: { role: 'group', 'aria-label': 'Preset teks' } });
  PRESETS.forEach((preset) => {
    const chip = h('button', { class: 'chip', text: preset, attrs: { type: 'button' } });
    chip.addEventListener('click', () => {
      textarea.value = preset;
      ctx.live((draft) => {
        const item = draft.texts.find((entry) => entry.id === layer.id);
        if (item) item.text = preset;
      }, 'teks');
    });
    presetRow.append(chip);
  });

  return section(
    'Lapisan teks terpilih',
    h('div', { class: 'field' }, h('label', { text: 'Isi teks', attrs: { for: 'text-content' } }), textarea, h('span', { class: 'hint', text: 'Tekan Enter untuk baris baru. Emoji boleh.' })),
    presetRow,
    h('div', { class: 'field' }, h('label', { text: 'Font' }), fontSelect),
    slider({
      label: 'Ukuran huruf',
      min: 12,
      max: Math.round(state.layout.width * 0.2),
      value: Math.round(layer.fontSize),
      format: (value) => `${value} px`,
      onInput: (value) => {
        ctx.beginGesture();
        ctx.live((draft) => {
          const item = draft.texts.find((entry) => entry.id === layer.id);
          if (item) item.fontSize = value;
        }, 'teks');
      },
      onChange: () => ctx.endGesture(),
    }),
    colorField({ label: 'Warna teks', value: layer.color, onChange: (value) => { ctx.mutate((draft) => { const item = draft.texts.find((entry) => entry.id === layer.id); if (item) item.color = value; }, 'teks'); ctx.renderPreview(); } }),
    colorField({ label: 'Warna outline', value: layer.outlineColor, onChange: (value) => { ctx.mutate((draft) => { const item = draft.texts.find((entry) => entry.id === layer.id); if (item) item.outlineColor = value; }, 'teks'); ctx.renderPreview(); } }),
    slider({
      label: 'Ketebalan outline',
      min: 0,
      max: 18,
      value: layer.outlineWidth,
      format: (value) => `${value} px`,
      onInput: (value) => {
        ctx.beginGesture();
        ctx.live((draft) => {
          const item = draft.texts.find((entry) => entry.id === layer.id);
          if (item) item.outlineWidth = value;
        }, 'teks');
      },
      onChange: () => ctx.endGesture(),
    }),
    segmented({
      label: 'Perataan',
      value: layer.align,
      items: [
        { value: 'left', label: 'Kiri' },
        { value: 'center', label: 'Tengah' },
        { value: 'right', label: 'Kanan' },
      ],
      onChange: (value) => {
        ctx.mutate((draft) => {
          const item = draft.texts.find((entry) => entry.id === layer.id);
          if (item) item.align = value as TextLayer['align'];
        }, 'teks');
        ctx.renderPreview();
      },
    }),
    toggle({
      label: 'Bayangan teks',
      checked: layer.shadow,
      onChange: (checked) => {
        ctx.mutate((draft) => {
          const item = draft.texts.find((entry) => entry.id === layer.id);
          if (item) item.shadow = checked;
        }, 'teks');
        ctx.rerenderPanel();
      },
    }),
    h(
      'div',
      { class: 'row-2' },
      slider({
        label: 'Jarak huruf',
        min: -4,
        max: 24,
        value: layer.letterSpacing,
        format: (value) => `${value} px`,
        onInput: (value) => {
          ctx.beginGesture();
          ctx.live((draft) => { const item = draft.texts.find((e) => e.id === layer.id); if (item) item.letterSpacing = value; }, 'teks');
        },
        onChange: () => ctx.endGesture(),
      }),
      slider({
        label: 'Jarak baris',
        min: 0.8,
        max: 2.4,
        step: 0.05,
        value: layer.lineHeight,
        format: (value) => `${value.toFixed(2)}×`,
        onInput: (value) => {
          ctx.beginGesture();
          ctx.live((draft) => { const item = draft.texts.find((e) => e.id === layer.id); if (item) item.lineHeight = value; }, 'teks');
        },
        onChange: () => ctx.endGesture(),
      }),
    ),
    slider({
      label: 'Lengkung teks',
      min: -120,
      max: 120,
      value: layer.curve,
      format: (value) => `${value}°`,
      onInput: (value) => {
        ctx.beginGesture();
        ctx.live((draft) => { const item = draft.texts.find((e) => e.id === layer.id); if (item) item.curve = value; }, 'teks');
      },
      onChange: () => ctx.endGesture(),
    }),
    slider({
      label: 'Rotasi',
      min: -180,
      max: 180,
      value: Math.round(layer.rotate),
      format: (value) => `${value}°`,
      onInput: (value) => {
        ctx.beginGesture();
        ctx.live((draft) => { const item = draft.texts.find((e) => e.id === layer.id); if (item) item.rotate = value; }, 'teks');
      },
      onChange: () => ctx.endGesture(),
    }),
    slider({
      label: 'Opasitas',
      min: 10,
      max: 100,
      value: Math.round(layer.opacity * 100),
      format: (value) => `${value}%`,
      onInput: (value) => {
        ctx.beginGesture();
        ctx.live((draft) => { const item = draft.texts.find((e) => e.id === layer.id); if (item) item.opacity = value / 100; }, 'teks');
      },
      onChange: () => ctx.endGesture(),
    }),
    h(
      'div',
      { class: 'tool-row' },
      button('Geser ke tengah', () => {
        ctx.mutate((draft) => {
          const item = draft.texts.find((entry) => entry.id === layer.id);
          if (!item) return;
          item.x = draft.layout.width / 2;
          item.y = draft.layout.height / 2;
        }, 'teks');
        ctx.renderPreview();
      }, { variant: 'ghost', small: true }),
      button('Duplikat', () => {
        ctx.mutate((draft) => {
          const item = draft.texts.find((entry) => entry.id === layer.id);
          if (!item) return;
          draft.texts.push({ ...item, id: `text-${Math.random().toString(36).slice(2, 9)}`, y: item.y + item.fontSize });
        }, 'teks');
        ctx.rerenderPanel();
      }, { variant: 'ghost', small: true, icon: 'copy' }),
      button('Hapus teks', () => {
        ctx.mutate((draft) => {
          draft.texts = draft.texts.filter((entry) => entry.id !== layer.id);
        }, 'teks');
        ctx.select(null);
        ctx.rerenderPanel();
      }, { variant: 'danger', small: true, icon: 'trash' }),
    ),
    h('p', { class: 'tiny muted', text: 'Geser teks langsung di pratinjau. Panah keyboard menggeser 4 px, Shift+panah 12 px.' }),
  );
}

function renderTextLayers(ctx: StudioCtx, host: HTMLElement): void {
  const state = ctx.state();
  if (!state.texts.length) {
    mount(host, h('p', { class: 'tiny muted', text: 'Belum ada teks. Tambahkan lapisan teks pertama.' }));
    return;
  }
  const list = h('div', { class: 'stack' });
  state.texts.forEach((layer, index) => {
    const row = h(
      'div',
      { class: 'tool-row', attrs: { style: 'justify-content:space-between;border:2px solid var(--ink);border-radius:10px;padding:6px 10px' } },
      h(
        'button',
        { class: 'tool-row', attrs: { type: 'button', style: 'background:none;border:0;cursor:pointer;font-weight:650;gap:8px;text-align:left' } },
        h('span', { class: 'tiny muted', text: `${index + 1}.` }),
        h('span', { text: layer.text.slice(0, 26) || '(kosong)' }),
      ),
      iconButton('close', 'Hapus teks', () => {
        ctx.mutate((draft) => {
          draft.texts = draft.texts.filter((entry) => entry.id !== layer.id);
        }, 'hapus-teks');
        if (ctx.selection.textId === layer.id) ctx.select(null);
        ctx.rerenderPanel();
      }, { variant: 'quiet', small: true }),
    );
    row.querySelector('button')?.addEventListener('click', (event) => {
      event.stopPropagation();
      ctx.select('text', layer.id);
      ctx.rerenderPanel();
    });
    list.append(row);
  });
  mount(host, list);
}

/* ---------------------------------------------------------------- footer */
function footerSection(ctx: StudioCtx): HTMLElement {
  const state = ctx.state();
  const footer = state.footer;

  const customLogoHost = h('div', {});
  if (footer.customLogo) {
    customLogoHost.append(
      h('div', { class: 'tool-row' }, h('img', { attrs: { src: footer.customLogo, alt: 'Logo custom', style: 'height:40px;border:2px solid var(--ink);border-radius:8px;background:#fff;padding:3px' } }),
        button('Hapus logo custom', () => {
          ctx.mutate((draft) => {
            draft.footer.customLogo = null;
            if (draft.footer.logoMode === 'custom') draft.footer.logoMode = 'main';
          }, 'footer');
          ctx.rerenderPanel();
        }, { variant: 'quiet', small: true }),
      ),
    );
  }

  const customTextInput = h('input', { attrs: { type: 'text', maxlength: '40', value: footer.customText, placeholder: 'Contoh: Wisuda Sari · 2026' } });
  customTextInput.addEventListener('input', () => {
    ctx.live((draft) => {
      draft.footer.customText = customTextInput.value;
    }, 'footer');
  });

  const dateFormat = h(
    'select',
    { attrs: { 'aria-label': 'Format tanggal' } },
    ...[
      { value: 'id-short', label: '27 Des 2026' },
      { value: 'id-long', label: 'Sabtu, 27 Desember 2026' },
      { value: 'slash', label: '27/12/2026' },
      { value: 'iso', label: '2026-12-27' },
    ].map((option) => h('option', { text: option.label, attrs: { value: option.value, selected: footer.dateFormat === option.value } })),
  );
  dateFormat.addEventListener('change', () => {
    ctx.mutate((draft) => {
      draft.footer.dateFormat = dateFormat.value as typeof footer.dateFormat;
    }, 'footer');
  });

  return section(
    'Footer: logo, tanggal, waktu',
    segmented({
      label: 'Logo',
      value: footer.logoMode,
      items: [
        { value: 'none', label: 'Tanpa logo' },
        { value: 'main', label: 'Logo utama' },
        { value: 'alt', label: 'Logo alt.' },
        { value: 'text', label: 'Teks nama' },
        { value: 'custom', label: 'Unggah' },
      ],
      onChange: (value) => {
        ctx.mutate((draft) => {
          draft.footer.logoMode = value as typeof footer.logoMode;
        }, 'footer');
        ctx.rerenderPanel();
      },
    }),
    h('p', { class: 'tiny muted', text: 'Logo aplikasi boleh dimatikan. Pilih "Tanpa logo" bila ingin hasil benar-benar bersih.' }),
    footer.logoMode === 'custom'
      ? filePicker({
          label: 'Unggah logo sendiri (PNG transparan)',
          accept: 'image/png,image/webp,image/svg+xml',
          hint: 'Logo hanya dipakai di browser ini, tidak diunggah ke server.',
          onFiles: async (files) => {
            const file = files[0];
            const dataUrl = await readFile(file);
            await ctx.refreshAssetImages([dataUrl]);
            ctx.mutate((draft) => {
              draft.footer.customLogo = dataUrl;
            }, 'footer');
            ctx.rerenderPanel();
          },
        })
      : null,
    customLogoHost,
    h('div', { class: 'field' }, h('label', { text: 'Teks footer tambahan (opsional)' }), customTextInput),
    toggle({
      label: 'Tampilkan tanggal',
      checked: footer.dateOn,
      onChange: (checked) => {
        ctx.mutate((draft) => { draft.footer.dateOn = checked; }, 'footer');
      },
    }),
    h('div', { class: 'field' }, h('label', { text: 'Format tanggal' }), dateFormat),
    toggle({
      label: 'Tampilkan waktu',
      checked: footer.timeOn,
      onChange: (checked) => {
        ctx.mutate((draft) => { draft.footer.timeOn = checked; }, 'footer');
      },
    }),
    segmented({
      label: 'Perataan footer',
      value: footer.align,
      items: [
        { value: 'left', label: 'Kiri' },
        { value: 'center', label: 'Tengah' },
        { value: 'right', label: 'Kanan' },
      ],
      onChange: (value) => {
        ctx.mutate((draft) => { draft.footer.align = value as typeof footer.align; }, 'footer');
      },
    }),
    segmented({
      label: 'Latar footer',
      value: footer.bg,
      items: [
        { value: 'transparent', label: 'Transparan' },
        { value: 'solid', label: 'Krem' },
        { value: 'frame', label: 'Gelap' },
      ],
      onChange: (value) => {
        ctx.mutate((draft) => { draft.footer.bg = value as typeof footer.bg; }, 'footer');
      },
    }),
    slider({
      label: 'Opasitas latar footer',
      min: 0,
      max: 100,
      value: Math.round(footer.bgOpacity * 100),
      format: (value) => `${value}%`,
      onInput: (value) => {
        ctx.beginGesture();
        ctx.live((draft) => {
          draft.footer.bgOpacity = value / 100;
        }, 'footer');
      },
      onChange: () => ctx.endGesture(),
    }),
    h('p', { class: 'tiny muted', text: 'Bila frame berpola ramai, nyalakan latar footer supaya teks dan logo tetap terbaca.' }),
  );
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > 3 * 1024 * 1024) {
      reject(new Error('Logo lebih dari 3 MB. Perkecil dulu, ya.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Logo gagal dibaca.'));
    reader.readAsDataURL(file);
  });
}

export { toast };
