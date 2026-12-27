/** Tab Efek: efek wajah (AR overlay) dan efek warna cepat. */

import { getFaceEffects, usagePing } from '../../lib/assets';
import { PRESETS } from '../../lib/filters';
import { anchorPoint, detectFace, faceDetectionAvailable } from '../../lib/face';
import type { FaceEffectAsset, FilterPreset } from '../../lib/types';
import { h, mount, toast } from '../../lib/ui';
import type { StudioCtx } from '../context';
import { button, emptyState, loadingRow, section, slider } from '../ui-kit';
import { icon } from '../../lib/icons';

export function effectPanel(ctx: StudioCtx): HTMLElement {
  const state = ctx.state();
  const container = h(
    'div',
    {},
    h('h2', { text: 'Efek' }),
    h('p', { class: 'panel-lead', text: 'Efek wajah digambar lokal di atas foto. Tidak ada gambar wajah yang dikirim ke server.' }),
  );

  if (!ctx.settings.face_effects_enabled) {
    container.append(
      h(
        'div',
        { class: 'warn-box' },
        icon('gear', { className: 'warn-icon' }),
        h('span', { text: 'Admin mematikan efek wajah untuk membuat aplikasi lebih ringan. Semua fitur lain tetap berfungsi normal.' }),
      ),
    );
  } else {
    const host = h('div', {});
    container.append(section('Efek wajah', host));
    mount(host, loadingRow('Memuat efek…'));
    void getFaceEffects().then((result) => {
      if (!result.enabled) {
        mount(host, h('p', { class: 'tiny muted', text: 'Efek wajah sedang dimatikan admin.' }));
        return;
      }
      if (!result.items.length) {
        mount(host, emptyState('Belum ada efek wajah yang dipublish.'));
        return;
      }
      effectList = result.items;
      const grid = h('div', { class: 'asset-grid', attrs: { style: 'max-height:none' } });
      result.items.forEach((effect) => {
        const node = h('button', {
          class: 'asset-btn',
          attrs: {
            type: 'button',
            title: effect.name,
            'aria-label': `Pakai efek ${effect.name}`,
            'aria-pressed': String(state.faceEffect?.id === effect.id),
          },
        });
        node.append(h('img', { attrs: { src: effect.thumb ?? effect.asset, alt: effect.name, loading: 'lazy' } }));
        node.addEventListener('click', async () => {
          await ctx.refreshAssetImages([effect.asset]);
          ctx.mutate((draft) => {
            draft.faceEffect = {
              id: effect.id,
              asset: effect.asset,
              name: effect.name,
              x: 0.5,
              y: 0.26,
              scale: 1,
              rotate: 0,
            };
          }, 'efek-wajah');
          usagePing('face_effect', effect.id);
          ctx.renderPreview();
          ctx.rerenderPanel();
          if (faceDetectionAvailable()) {
            await tryAutoPlace(ctx, effect);
          }
        });
        node.append(h('span', { class: 'asset-name', text: effect.name }));
        grid.append(node);
      });
      mount(host, grid);
    });
  }

  const current = state.faceEffect;
  if (current) {
    container.append(
      section(
        `Atur efek "${current.name}"`,
        h('p', { class: 'tiny muted', text: 'Geser langsung di pratinjau. Pinch atau slider untuk mengubah ukuran dan rotasi.' }),
        slider({
          label: 'Ukuran efek',
          min: 20,
          max: 260,
          value: Math.round(current.scale * 100),
          format: (value) => `${value}%`,
          onInput: (value) => {
            ctx.beginGesture();
            ctx.live((draft) => {
              if (draft.faceEffect) draft.faceEffect.scale = value / 100;
            }, 'efek');
          },
          onChange: () => ctx.endGesture(),
        }),
        slider({
          label: 'Rotasi',
          min: -60,
          max: 60,
          value: Math.round(current.rotate),
          format: (value) => `${value}°`,
          onInput: (value) => {
            ctx.beginGesture();
            ctx.live((draft) => {
              if (draft.faceEffect) draft.faceEffect.rotate = value;
            }, 'efek');
          },
          onChange: () => ctx.endGesture(),
        }),
        h(
          'div',
          { class: 'row-2' },
          slider({
            label: 'Geser X',
            min: 0,
            max: 100,
            value: Math.round(current.x * 100),
            format: (value) => `${value}%`,
            onInput: (value) => {
              ctx.beginGesture();
              ctx.live((draft) => {
                if (draft.faceEffect) draft.faceEffect.x = value / 100;
              }, 'efek');
            },
            onChange: () => ctx.endGesture(),
          }),
          slider({
            label: 'Geser Y',
            min: 0,
            max: 100,
            value: Math.round(current.y * 100),
            format: (value) => `${value}%`,
            onInput: (value) => {
              ctx.beginGesture();
              ctx.live((draft) => {
                if (draft.faceEffect) draft.faceEffect.y = value / 100;
              }, 'efek');
            },
            onChange: () => ctx.endGesture(),
          }),
        ),
        h(
          'div',
          { class: 'tool-row' },
          button('Deteksi wajah otomatis', async () => {
            const effect = effectList.find((item) => item.id === current.id);
            if (effect) await tryAutoPlace(ctx, effect, true);
          }, { variant: 'ghost', small: true, icon: 'scan' }),
          button('Taruh di tengah atas', () => {
            ctx.mutate((draft) => {
              if (draft.faceEffect) {
                draft.faceEffect.x = 0.5;
                draft.faceEffect.y = 0.26;
              }
            }, 'efek');
          }, { variant: 'quiet', small: true }),
          button('Hapus efek', () => {
            ctx.mutate((draft) => {
              draft.faceEffect = null;
            }, 'efek');
            ctx.rerenderPanel();
          }, { variant: 'danger', small: true, icon: 'trash' }),
        ),
        h('p', {
          class: 'tiny muted',
          text: faceDetectionAvailable()
            ? 'Deteksi wajah memakai FaceDetector bawaan browser. Bila wajah tidak terdeteksi, atur posisinya manual dengan drag.'
            : 'Browser ini belum punya FaceDetector, jadi posisi efek diatur manual (drag, pinch, atau slider). Semua efek tetap bisa dipakai.',
        }),
      ),
    );
  }

  /* efek warna cepat */
  const quick = h('div', { class: 'gallery-bar', attrs: { role: 'group', 'aria-label': 'Efek warna cepat' } });
  PRESETS.forEach((preset) => {
    const chip = h('button', { class: 'chip', text: preset.label, attrs: { type: 'button' } });
    chip.addEventListener('click', () => {
      ctx.mutate((draft) => {
        draft.photos.forEach((photo) => {
          if (photo) photo.preset = preset.id as FilterPreset;
        });
      }, 'efek-warna');
      ctx.notify(`Efek warna "${preset.label}" diterapkan ke semua foto.`, 'success');
    });
    quick.append(chip);
  });
  container.append(
    section(
      'Efek warna cepat',
      h('p', { class: 'tiny muted', text: 'Menerapkan filter ke semua foto sekaligus. Penyesuaian detail ada di tab Foto.' }),
      quick,
    ),
  );

  return container;
}

let effectList: FaceEffectAsset[] = [];

async function tryAutoPlace(ctx: StudioCtx, effect: FaceEffectAsset, notify = false): Promise<void> {
  if (!faceDetectionAvailable()) {
    if (notify) toast('Browser ini tidak punya FaceDetector. Atur posisi efek secara manual.', 'info');
    return;
  }
  const photo = ctx.state().photos.find(Boolean);
  if (!photo) {
    if (notify) toast('Belum ada foto untuk dideteksi.', 'error');
    return;
  }
  const box = await detectFace(photo);
  if (!box) {
    if (notify) toast('Wajah tidak terdeteksi di foto pertama. Geser efek secara manual, ya.', 'info');
    return;
  }
  const point = anchorPoint(box, effect.anchor);
  ctx.mutate((draft) => {
    if (!draft.faceEffect) return;
    draft.faceEffect.x = Math.min(1, Math.max(0, point.x + effect.offset_x * box.width));
    draft.faceEffect.y = Math.min(1, Math.max(0, point.y + effect.offset_y * box.height));
    draft.faceEffect.scale = Math.max(0.3, Math.min(2.4, effect.scale * (box.width * 2.2)));
  }, 'efek-wajah');
  if (notify) toast('Efek diposisikan mengikuti wajah yang terdeteksi.', 'success');
}

export function rememberEffectList(items: FaceEffectAsset[]): void {
  effectList = items;
}
