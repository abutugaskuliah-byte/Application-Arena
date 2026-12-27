/** Langkah foto: Booth Mode (kamera otomatis) dan Manual Mode (unggah/kamera). */

import { CameraError, livePhotoSupport } from '../lib/camera';
import { PRESETS, getPreset } from '../lib/filters';
import { h, mount } from '../lib/ui';
import { icon } from '../lib/icons';
import { linkTo } from '../lib/shell';
import type { StudioCtx } from './context';
import { addPhotos, acceptString, fileToPhoto, photoFromCapture, removePhoto, updatePhoto, updatePhotoLive } from './photos';
import { buildSlotStrip } from './slot-strip';
import { button, filePicker, segmented, section, slider, toggle } from './ui-kit';

type TimerValue = 0 | 3 | 5 | 10;
type PauseValue = 'cepat' | 'normal' | 'santai';

const PAUSE_MS: Record<PauseValue, number> = { cepat: 350, normal: 900, santai: 1600 };

interface PhotoPrefs {
  timer: TimerValue;
  pause: PauseValue;
  mirror: boolean;
  grid: boolean;
  flash: boolean;
  sound: boolean;
  livePhoto: boolean;
  running: boolean;
  cameraStarting: boolean;
  cameraError: { message: string; hint: string } | null;
  selectedSlot: number | null;
  progress: string;
}

const prefsMap = new WeakMap<StudioCtx, PhotoPrefs>();

export function prefsFor(ctx: StudioCtx): PhotoPrefs {
  let prefs = prefsMap.get(ctx);
  if (!prefs) {
    prefs = {
      timer: 3,
      pause: 'normal',
      mirror: true,
      grid: false,
      flash: true,
      sound: true,
      livePhoto: false,
      running: false,
      cameraStarting: false,
      cameraError: null,
      selectedSlot: null,
      progress: '',
    };
    prefsMap.set(ctx, prefs);
  }
  return prefs;
}

/* ------------------------------------------------------------------ audio */
let audioContext: AudioContext | null = null;

function playShutter(): void {
  try {
    audioContext = audioContext ?? new AudioContext();
    const ctx = audioContext;
    const now = ctx.currentTime;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.09, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / data.length, 3);
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 2400;
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start(now);
  } catch {
    /* bunyi opsional */
  }
}

function flashScreen(): void {
  const flash = h('div', { class: 'flash', attrs: { 'aria-hidden': 'true' } });
  document.body.append(flash);
  window.setTimeout(() => flash.remove(), 450);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function countdown(timer: TimerValue, overlay: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    if (timer === 0) {
      overlay.textContent = '';
      resolve();
      return;
    }
    let remaining = timer;
    const show = () => {
      mount(overlay, h('div', { class: 'countdown', text: String(remaining) }));
    };
    show();
    const interval = window.setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        window.clearInterval(interval);
        overlay.textContent = '';
        resolve();
        return;
      }
      show();
    }, 1000);
  });
}

/* ------------------------------------------------------------ kamera UI */
function cameraStage(ctx: StudioCtx, prefs: PhotoPrefs, overlay: HTMLElement): HTMLElement {
  const stage = h('div', {
    class: 'cam-stage',
    dataset: { mirror: String(prefs.mirror), grid: String(prefs.grid) },
  });
  if (ctx.camera.isReady) {
    const preview = getPreset(ctx.state().filterPreset ?? 'normal');
    ctx.camera.video.style.filter = preview.filter === 'none' ? '' : preview.filter;
    stage.append(ctx.camera.video);
    stage.append(h('span', { class: 'cam-badge', text: prefs.mirror ? 'Cermin aktif' : 'Tanpa cermin' }));
  } else {
    stage.append(
      h(
        'div',
        { class: 'preview-empty', attrs: { style: 'color:#F3E7DC' } },
        h('p', { text: prefs.cameraStarting ? 'Menyalakan kamera…' : 'Kamera belum aktif' }),
        h('p', {
          class: 'tiny',
          text: prefs.cameraStarting ? 'Izinkan akses kamera bila browser bertanya.' : 'Tekan "Nyalakan kamera" untuk mulai.',
        }),
      ),
    );
  }
  stage.append(h('div', { class: 'cam-grid', attrs: { 'aria-hidden': 'true' } }));
  const overlayNode = h('div', { class: 'cam-overlay' });
  overlayNode.append(overlay);
  stage.append(overlayNode);
  if (prefs.cameraError) {
    stage.append(
      h(
        'div',
        { class: 'cam-msg error', attrs: { role: 'alert' } },
        h('strong', { text: prefs.cameraError.message }),
        h('p', { attrs: { style: 'margin:6px 0 0' }, text: prefs.cameraError.hint }),
        h(
          'div',
          { class: 'btn-row', attrs: { style: 'margin-top:8px' } },
          button('Coba nyalakan lagi', () => void startCamera(ctx, prefs), { small: true }),
          linkTo('/manual', 'Pakai Manual Mode', 'btn sm ghost'),
        ),
      ),
    );
  }
  return stage;
}

async function startCamera(ctx: StudioCtx, prefs: PhotoPrefs): Promise<void> {
  prefs.cameraStarting = true;
  prefs.cameraError = null;
  ctx.render();
  try {
    await ctx.camera.start(prefs.mirror ? 'user' : 'environment');
    prefs.cameraStarting = false;
    ctx.render();
  } catch (error) {
    prefs.cameraStarting = false;
    const cameraError = error instanceof CameraError ? error : new CameraError('Kamera gagal dinyalakan.', 'Coba muat ulang halaman.', 'gagal');
    prefs.cameraError = { message: cameraError.message, hint: cameraError.hint };
    ctx.render();
  }
}

function cameraControls(ctx: StudioCtx, prefs: PhotoPrefs): HTMLElement {
  const devices = ctx.camera.availableDevices;
  const controls = h('div', { class: 'stack' });
  const preset = ctx.state().filterPreset ?? 'normal';

  controls.append(
    h(
      'div',
      { class: 'field' },
      h('span', { class: 'field-label', text: 'Filter kamera' }),
      h(
        'div',
        { class: 'preset-row', attrs: { role: 'group', 'aria-label': 'Filter yang dipakai saat memotret' } },
        ...PRESETS.map((item) =>
          h('button', {
            class: 'chip',
            text: item.label,
            attrs: { type: 'button', 'aria-pressed': String(item.id === preset) },
            on: {
              click: () => {
                ctx.mutate((draft) => {
                  draft.filterPreset = item.id;
                  for (const photo of draft.photos) {
                    if (photo) photo.preset = item.id;
                  }
                }, 'filter-kamera');
                ctx.notify(
                  item.id === 'normal'
                    ? 'Filter kamera dimatikan untuk jepretan berikutnya.'
                    : `Filter ${item.label} dipakai untuk jepretan berikutnya dan semua foto di sesi ini.`,
                  'success',
                );
              },
            },
          }),
        ),
      ),
      h('p', { class: 'tiny muted', text: 'Filter berlaku untuk jepretan dan unggahan berikutnya, dan langsung diterapkan ke foto yang sudah ada. Penyesuaian halus ada di tab Efek.' }),
    ),
  );

  controls.append(
    segmented({
      label: 'Timer',
      value: String(prefs.timer),
      items: [
        { value: '0', label: 'Off' },
        { value: '3', label: '3 detik' },
        { value: '5', label: '5 detik' },
        { value: '10', label: '10 detik' },
      ],
      onChange: (value) => {
        prefs.timer = Number(value) as TimerValue;
        ctx.render();
      },
    }),
  );

  controls.append(
    segmented({
      label: 'Jeda antar foto',
      value: prefs.pause,
      items: [
        { value: 'cepat', label: 'Cepat' },
        { value: 'normal', label: 'Normal' },
        { value: 'santai', label: 'Santai' },
      ],
      onChange: (value) => {
        prefs.pause = value as PauseValue;
        ctx.render();
      },
    }),
  );

  controls.append(
    h(
      'div',
      { class: 'row-2' },
      toggle({ label: 'Mirror', checked: prefs.mirror, onChange: (value) => { prefs.mirror = value; ctx.render(); } }),
      toggle({ label: 'Grid 3×3', checked: prefs.grid, onChange: (value) => { prefs.grid = value; ctx.render(); } }),
      toggle({ label: 'Kilatan layar', checked: prefs.flash, onChange: (value) => { prefs.flash = value; ctx.render(); } }),
      toggle({ label: 'Bunyi jepret', checked: prefs.sound, onChange: (value) => { prefs.sound = value; ctx.render(); } }),
    ),
  );

  if (devices.length > 1) {
    const select = h(
      'select',
      { attrs: { 'aria-label': 'Pilih kamera' } },
      ...devices.map((device) =>
        h('option', { text: device.label, attrs: { value: device.deviceId, selected: device.deviceId === ctx.camera.deviceId } }),
      ),
    );
    select.addEventListener('change', async () => {
      try {
        await ctx.camera.setDevice(select.value);
        ctx.render();
      } catch (error) {
        prefs.cameraError = {
          message: (error as Error).message,
          hint: 'Kamera itu tidak bisa dipakai. Pilih kamera lain.',
        };
        ctx.render();
      }
    });
    controls.append(h('div', { class: 'field' }, h('span', { class: 'field-label', text: 'Kamera' }), select));
  } else if (ctx.camera.isReady) {
    controls.append(
      h(
        'div',
        { class: 'tool-row' },
        button('Ganti kamera depan/belakang', async () => {
          try {
            await ctx.camera.setFacing(ctx.camera.facing === 'user' ? 'environment' : 'user');
            ctx.render();
          } catch {
            ctx.notify('Perangkat ini hanya punya satu kamera yang bisa dipakai.', 'error');
          }
        }, { variant: 'ghost', small: true }),
      ),
    );
  }

  return controls;
}

/* --------------------------------------------------------------- booth */
export function renderPhotoStep(ctx: StudioCtx): HTMLElement {
  const prefs = prefsFor(ctx);
  return ctx.mode === 'booth' ? boothStep(ctx, prefs) : manualStep(ctx, prefs);
}

function sessionSummary(ctx: StudioCtx, prefs: PhotoPrefs): HTMLElement {
  const state = ctx.state();
  const filled = state.photos.filter(Boolean).length;
  return h(
    'div',
    { class: 'tool-row' },
    h('span', { class: 'countdown-pill', text: `${filled}/${state.photos.length} foto` }),
    prefs.progress ? h('span', { class: 'tiny muted', text: prefs.progress }) : null,
    state.liveClip ? h('span', { class: 'tiny muted', text: `Live Photo ${state.liveClipFormat?.toUpperCase()} siap` }) : null,
  );
}

function boothStep(ctx: StudioCtx, prefs: PhotoPrefs): HTMLElement {
  const state = ctx.state();
  const overlay = h('div');
  const fill = state.photos.filter(Boolean).length;
  const allFilled = fill === state.photos.length;
  const support = livePhotoSupport();

  const mainAction = button(
    prefs.running ? 'Sedang memotret…' : allFilled ? 'Ulangi semua foto' : 'Ambil Foto',
    () => {
      if (prefs.running) return;
      void runBoothSession(ctx, prefs);
    },
    { icon: 'camera', disabled: prefs.running || !ctx.camera.isReady },
  );

  const startButton = ctx.camera.isReady
    ? mainAction
    : button(prefs.cameraStarting ? 'Menyalakan kamera…' : 'Nyalakan kamera', () => void startCamera(ctx, prefs), {
        icon: 'video',
        disabled: prefs.cameraStarting,
      });

  const stage = cameraStage(ctx, prefs, overlay);
  const strip = buildSlotStrip(ctx, {
    selected: prefs.selectedSlot,
    allowDelete: true,
    onSelect: (index) => {
      prefs.selectedSlot = index;
      ctx.render();
    },
  });

  const retakeRow = h('div', { class: 'btn-row' });
  const selectedSlot = prefs.selectedSlot;
  if (selectedSlot !== null && state.photos[selectedSlot]) {
    retakeRow.append(
      button(`Retake slot ${selectedSlot + 1}`, () => {
        void runBoothSession(ctx, prefs, selectedSlot);
      }, { variant: 'ghost', small: true, icon: 'refresh', disabled: prefs.running }),
      button(`Hapus slot ${selectedSlot + 1}`, () => {
        removePhoto(ctx, selectedSlot);
        ctx.render();
      }, { variant: 'quiet', small: true }),
    );
  }

  startButton.classList.add('capture-btn');

  return h(
    'div',
    { class: 'section booth-section', attrs: { style: 'padding-top:8px' } },
    h(
      'div',
      { class: 'booth-head' },
      h('span', { class: 'kicker', text: 'Booth Mode' }),
      h('h1', { text: 'Siap bergaya?' }),
      h('p', {
        text: `Satu tekan, kamera memotret ${state.photos.length} slot berurutan. Hitung mundur muncul besar di layar, jadi kamu sempat berganti pose.`,
      }),
    ),
    h(
      'div',
      { class: 'booth-grid' },
      h(
        'div',
        { class: 'booth-cam' },
        h('span', { class: 'tape tape-top' }),
        stage,
        h(
          'div',
          { class: 'capture-dock' },
          startButton,
          h('span', { class: 'tiny muted', text: ctx.camera.isReady ? 'Tekan sekali, sisanya kamera yang kerja.' : 'Nyalakan kamera dulu, lalu tekan tombol besar ini.' }),
        ),
        h('div', { class: 'booth-meta' }, sessionSummary(ctx, prefs), retakeRow),
      ),
      h(
        'div',
        { class: 'booth-side' },
        h(
          'div',
          { class: 'booth-strip' },
          h('h2', { class: 'hand-title', text: 'Jepretan' }),
          h('p', { class: 'tiny muted', text: 'Klik satu slot untuk memilih, lalu ulangi atau hapus.' }),
          strip,
        ),
        h(
          'details',
          { class: 'fold' },
          h('summary', {}, icon('gear', { size: 17 }), h('span', { text: 'Atur kamera & Live Photo' })),
          h(
            'div',
            { class: 'fold-body' },
            cameraControls(ctx, prefs),
            section(
              'Live Photo',
              h('p', {
                class: 'tiny muted',
                text: support.supported
                  ? `Rekaman pendek 2,6 detik dari kamera saat sesi berjalan. Format hasil: ${support.label}.`
                  : support.label,
              }),
              toggle({
                label: 'Rekam Live Photo saat sesi',
                checked: prefs.livePhoto,
                hint: support.supported ? '' : '(tidak tersedia)',
                onChange: (value) => {
                  prefs.livePhoto = value && support.supported;
                  ctx.render();
                },
              }),
            ),
            section(
              'Kalau kamera ditolak',
              h('p', { class: 'tiny muted', text: 'Buka pengaturan situs di bilah alamat, izinkan Kamera, lalu muat ulang halaman. Alternatif lain: pakai Manual Mode dan unggah foto dari galeri.' }),
              linkTo('/manual', 'Buka Manual Mode', 'btn ghost sm'),
            ),
          ),
        ),
        button('Lanjut ke editor', () => ctx.setStep('editor'), { variant: 'butter', icon: 'scissors', disabled: fill === 0 }),
      ),
    ),
  );
}

async function runBoothSession(ctx: StudioCtx, prefs: PhotoPrefs, onlySlot?: number): Promise<void> {
  if (prefs.running) return;
  if (!ctx.camera.isReady) {
    ctx.notify('Kamera belum siap. Tekan "Nyalakan kamera" dulu.', 'error');
    return;
  }
  prefs.running = true;
  prefs.progress = '';
  ctx.render();
  const overlay = ctx.root.querySelector<HTMLElement>('.cam-overlay');
  const state = ctx.state();
  const slots = state.layout.slots.length;
  const indices =
    onlySlot !== undefined ? [onlySlot] : Array.from({ length: slots }, (_, index) => index);

  const support = livePhotoSupport();
  let recording = false;
  if (prefs.livePhoto && support.supported && ctx.camera.stream) {
    try {
      ctx.clip.start(ctx.camera.stream, 2600);
      recording = true;
    } catch {
      ctx.notify('Live Photo tidak bisa direkam di browser ini.', 'error');
    }
  }

  try {
    for (const index of indices) {
      if (onlySlot === undefined) {
        ctx.notify(`Bersiap untuk foto ${index + 1} dari ${slots}`, 'info');
      }
      if (overlay) await countdown(prefs.timer, overlay);
      const capture = await ctx.camera.capture(prefs.mirror);
      if (prefs.flash) flashScreen();
      if (prefs.sound) playShutter();
      const photo = photoFromCapture(capture);
      const preset = ctx.state().filterPreset ?? 'normal';
      if (photo.preset === 'normal') photo.preset = preset;
      ctx.mutate((draft) => {
        draft.photos[index] = photo;
      }, 'jepret');
      prefs.progress = `Foto ${index + 1}/${slots} tersimpan`;
      await wait(PAUSE_MS[prefs.pause]);
    }
    ctx.notify(onlySlot === undefined ? 'Semua foto selesai diambil.' : `Slot ${(onlySlot ?? 0) + 1} sudah diperbarui.`, 'success');
  } catch (error) {
    ctx.notify((error as Error).message || 'Gagal memotret. Coba lagi.', 'error');
  } finally {
    if (recording) {
      const clip = await ctx.clip.stop();
      if (clip) {
        ctx.mutate((draft) => {
          draft.liveClip = clip.blob;
          draft.liveClipFormat = clip.format;
        }, 'live-photo');
        ctx.notify(`Live Photo direkam (${clip.format.toUpperCase()}).`, 'success');
      }
    }
    prefs.running = false;
    prefs.progress = '';
    ctx.render();
  }
}

/* --------------------------------------------------------------- manual */
function manualStep(ctx: StudioCtx, prefs: PhotoPrefs): HTMLElement {
  const state = ctx.state();
  const filled = state.photos.filter(Boolean).length;
  const overlay = h('div');
  const selected = prefs.selectedSlot;
  const targetSlot = selected !== null && !state.photos[selected] ? selected : state.photos.findIndex((photo) => !photo);
  const hasEmptySlot = state.photos.some((photo) => !photo);

  const uploadInput = h('input', {
    attrs: {
      type: 'file',
      accept: acceptString(),
      multiple: 'true',
      'aria-label': 'Unggah foto dari galeri',
      id: 'manual-upload',
    },
  });
  uploadInput.addEventListener('change', () => {
    const files = Array.from(uploadInput.files ?? []);
    uploadInput.value = '';
    if (files.length) void handleUpload(ctx, files);
  });

  const dropZone = h(
    'div',
    {
      class: 'info-card',
      attrs: { style: 'border-style:dashed;text-align:center;padding:22px' },
    },
    icon('image', { size: 34, className: 'drop-icon' }),
    h('h3', { text: 'Unggah foto dari perangkat' }),
    h('p', { class: 'tiny muted', text: 'Pilih satu atau banyak foto sekaligus. Foto mengisi slot kosong berurutan. Format JPG, PNG, WebP, AVIF.' }),
    h('label', { class: 'btn', attrs: { for: 'manual-upload' }, text: 'Pilih foto' }),
    uploadInput,
  );
  dropZone.addEventListener('dragover', (event) => {
    event.preventDefault();
    dropZone.style.background = 'var(--butter-soft)';
  });
  dropZone.addEventListener('dragleave', () => {
    dropZone.style.background = '';
  });
  dropZone.addEventListener('drop', (event) => {
    event.preventDefault();
    dropZone.style.background = '';
    const files = Array.from(event.dataTransfer?.files ?? []).filter((file) => file.type.startsWith('image/'));
    if (files.length) void handleUpload(ctx, files);
  });

  const slotControls = selected !== null && state.photos[selected]
    ? section(
        `Atur slot ${selected + 1}`,
        slider({
          label: 'Perbesar',
          min: 1,
          max: 3,
          step: 0.01,
          value: state.photos[selected]!.zoom,
          format: (value) => `${value.toFixed(2)}×`,
          onInput: (value) => {
            ctx.beginGesture();
            updatePhotoLive(ctx, selected, (photo) => {
              photo.zoom = value;
            });
          },
          onChange: () => ctx.endGesture(),
        }),
        h(
          'div',
          { class: 'row-2' },
          h('div', { class: 'field' }, h('span', { class: 'field-label', text: 'Geser horizontal' }),
            slider({
              label: '',
              min: -0.8,
              max: 0.8,
              step: 0.01,
              value: state.photos[selected]!.offsetX,
              format: (value) => value.toFixed(2),
              onInput: (value) => {
                ctx.beginGesture();
                updatePhotoLive(ctx, selected, (photo) => {
                  photo.offsetX = value;
                });
              },
              onChange: () => ctx.endGesture(),
            }),
          ),
          h('div', { class: 'field' }, h('span', { class: 'field-label', text: 'Geser vertikal' }),
            slider({
              label: '',
              min: -0.8,
              max: 0.8,
              step: 0.01,
              value: state.photos[selected]!.offsetY,
              format: (value) => value.toFixed(2),
              onInput: (value) => {
                ctx.beginGesture();
                updatePhotoLive(ctx, selected, (photo) => {
                  photo.offsetY = value;
                });
              },
              onChange: () => ctx.endGesture(),
            }),
          ),
        ),
        h(
          'div',
          { class: 'tool-row' },
          button('Putar 90°', () => {
            updatePhoto(ctx, selected, (photo) => {
              photo.rotate = (photo.rotate + 90) % 360;
            });
          }, { variant: 'ghost', small: true, icon: 'rotate' }),
          button('Balik', () => {
            updatePhoto(ctx, selected, (photo) => {
              photo.flipH = !photo.flipH;
            });
          }, { variant: 'ghost', small: true, icon: 'swap-h' }),
          button('Reset potong', () => {
            updatePhoto(ctx, selected, (photo) => {
              photo.zoom = 1;
              photo.offsetX = 0;
              photo.offsetY = 0;
              photo.rotate = 0;
              photo.flipH = false;
            });
          }, { variant: 'quiet', small: true }),
        ),
        button('Pengaturan lengkap di tab Foto', () => ctx.setTab('photo'), { variant: 'ghost', small: true }),
      )
    : null;

  return h(
    'div',
    { class: 'section', attrs: { style: 'padding-top:8px' } },
    h(
      'div',
      { class: 'section-head' },
      h(
        'div',
        {},
        h('span', { class: 'kicker', text: 'Manual Mode' }),
        h('h1', { text: 'Kumpulkan fotonya' }),
        h('p', {
          text: `Kamu bisa mengunggah foto lama atau memotret satu per satu. Layout ini punya ${state.photos.length} slot; ${filled} sudah terisi.`,
        }),
      ),
    ),
    h(
      'div',
      { class: 'studio-grid' },
      h(
        'div',
        { class: 'stack' },
        dropZone,
        hasEmptySlot
          ? h(
              'div',
              { class: 'panel' },
              h('h2', { text: 'Atau potret satu per satu' }),
              h('p', { class: 'panel-lead', text: 'Kamera hanya mengambil satu foto setiap kali tombol ditekan.' }),
              cameraStage(ctx, prefs, overlay),
              cameraControls(ctx, prefs),
              h(
                'div',
                { class: 'btn-row' },
                ctx.camera.isReady
                  ? button(
                      targetSlot >= 0 ? `Ambil untuk slot ${targetSlot + 1}` : 'Tambahkan foto',
                      () => void captureManual(ctx, prefs, targetSlot ?? -1),
                      { icon: 'camera', disabled: prefs.running || targetSlot < 0 },
                    )
                  : button(prefs.cameraStarting ? 'Menyalakan…' : 'Nyalakan kamera', () => void startCamera(ctx, prefs), { icon: 'video' }),
              ),
            )
          : h(
              'div',
              { class: 'warn-box' },
              icon('check', { className: 'warn-icon' }),
              h('span', { text: 'Semua slot sudah terisi. Kamu bisa menukar urutan, mengatur potongan, atau menambahkan foto ke slot lain dengan menghapus salah satu dulu.' }),
            ),
      ),
      h(
        'div',
        { class: 'panel' },
        h('h2', { text: 'Slot foto' }),
        h('p', { class: 'panel-lead', text: 'Klik satu slot untuk memilih. Klik slot lain untuk menukar posisi, atau seret slot ke slot tujuan.' }),
        buildSlotStrip(ctx, {
          selected,
          allowDelete: true,
          onSelect: (index) => {
            prefs.selectedSlot = index;
            ctx.render();
          },
        }),
        selected !== null && state.photos[selected]
          ? h(
              'div',
              { class: 'tool-row' },
              button(`Hapus foto slot ${selected + 1}`, () => {
                removePhoto(ctx, selected);
                prefs.selectedSlot = null;
                ctx.render();
              }, { variant: 'ghost', small: true }),
              button('Ganti dengan unggahan', () => {
                const picker = document.getElementById('manual-upload') as HTMLInputElement | null;
                picker?.click();
              }, { variant: 'ghost', small: true }),
            )
          : h('p', { class: 'tiny muted', text: 'Pilih slot berisi foto untuk mengatur potongan dan urutannya.' }),
        slotControls,
        h('div', { attrs: { style: 'margin-top:12px' } }, sessionSummary(ctx, prefs)),
        button('Lanjut ke editor', () => ctx.setStep('editor'), { variant: 'butter', icon: 'scissors', disabled: filled === 0 }),
        filled === 0 ? h('p', { class: 'tiny muted', text: 'Tambahkan minimal satu foto untuk masuk ke editor.' }) : null,
      ),
    ),
  );
}

async function handleUpload(ctx: StudioCtx, files: File[]): Promise<void> {
  await ctx.busy('Memproses foto…', async () => {
    const photos = [];
    for (const file of files) {
      try {
        photos.push(await fileToPhoto(file));
      } catch (error) {
        ctx.notify((error as Error).message, 'error');
      }
    }
    if (!photos.length) return;
    const added = addPhotos(ctx, photos);
    if (added < photos.length) {
      ctx.notify(`${added} foto masuk ke slot. ${photos.length - added} foto tidak muat karena slot penuh.`, 'info');
    } else {
      ctx.notify(`${added} foto ditambahkan.`, 'success');
    }
    ctx.render();
  });
}

async function captureManual(ctx: StudioCtx, prefs: PhotoPrefs, slot: number): Promise<void> {
  if (!ctx.camera.isReady) return;
  prefs.running = true;
  ctx.render();
  const overlay = ctx.root.querySelector<HTMLElement>('.cam-overlay');
  try {
    if (overlay) await countdown(prefs.timer, overlay);
    const capture = await ctx.camera.capture(prefs.mirror);
    if (prefs.flash) flashScreen();
    if (prefs.sound) playShutter();
    ctx.mutate((draft) => {
      if (slot >= 0) draft.photos[slot] = photoFromCapture(capture);
    }, 'jepret-manual');
    ctx.notify('Foto masuk ke slot.', 'success');
  } catch (error) {
    ctx.notify((error as Error).message, 'error');
  } finally {
    prefs.running = false;
    ctx.render();
  }
}

export { section, filePicker };
