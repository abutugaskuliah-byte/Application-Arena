/** Kamera: getUserMedia, ganti kamera, mirror, jepret, dan rekaman Live Photo. */

export interface CameraDevice {
  deviceId: string;
  label: string;
  facing: 'user' | 'environment' | 'unknown';
}

export interface Capture {
  bitmap: ImageBitmap;
  blob: Blob;
  thumb: string;
  width: number;
  height: number;
}

const WORK_MAX_EDGE = 2048;

export class CameraError extends Error {
  hint: string;
  code: string;
  constructor(message: string, hint: string, code: string) {
    super(message);
    this.name = 'CameraError';
    this.hint = hint;
    this.code = code;
  }
}

function describeError(error: unknown): CameraError {
  const domError = error as DOMException;
  const name = domError?.name ?? 'Error';
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return new CameraError(
        'Izin kamera ditolak.',
        'Buka pengaturan situs di browser, izinkan akses Kamera untuk LensaStrip, lalu muat ulang halaman. Kamu juga bisa memakai Manual Mode dengan unggah foto.',
        'izin_ditolak',
      );
    case 'NotFoundError':
    case 'OverconstrainedError':
      return new CameraError(
        'Kamera tidak ditemukan.',
        'Perangkat ini tidak mendeteksi kamera. Pakai Manual Mode untuk mengunggah foto dari galeri.',
        'tidak_ada_kamera',
      );
    case 'NotReadableError':
      return new CameraError(
        'Kamera sedang dipakai aplikasi lain.',
        'Tutup aplikasi lain yang memakai kamera (video call, kamera bawaan), lalu coba lagi.',
        'kamera_sibuk',
      );
    default:
      return new CameraError(
        'Kamera tidak bisa dinyalakan.',
        'Coba muat ulang halaman atau gunakan Manual Mode untuk mengunggah foto.',
        'gagal',
      );
  }
}

export class Camera {
  readonly video: HTMLVideoElement;
  stream: MediaStream | null = null;
  facing: 'user' | 'environment' = 'user';
  deviceId: string | null = null;
  private devices: CameraDevice[] = [];

  constructor() {
    this.video = document.createElement('video');
    this.video.autoplay = true;
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.setAttribute('aria-label', 'Pratinjau kamera');
  }

  static isSupported(): boolean {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  async start(facing: 'user' | 'environment' = 'user', deviceId?: string): Promise<void> {
    if (!Camera.isSupported()) {
      throw new CameraError(
        'Browser ini tidak mendukung kamera web.',
        'Gunakan browser modern (Chrome, Safari, Firefox, Edge) atau pilih Manual Mode untuk mengunggah foto.',
        'tidak_didukung',
      );
    }
    this.stop();
    this.facing = facing;
    const constraints: MediaStreamConstraints = {
      audio: false,
      video: deviceId
        ? { deviceId: { exact: deviceId } }
        : {
            facingMode: { ideal: facing },
            width: { ideal: 1920, max: 2560 },
            height: { ideal: 1440, max: 2560 },
          },
    };
    try {
      this.stream = await navigator.mediaDevices.getUserMedia(constraints);
    } catch (error) {
      // Coba ulang dengan constraint paling longgar (kamera lama/aneh).
      try {
        this.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      } catch {
        throw describeError(error);
      }
    }
    this.video.srcObject = this.stream;
    this.deviceId = this.stream.getVideoTracks()[0]?.getSettings().deviceId ?? null;
    await this.video.play().catch(() => undefined);
    try {
      this.devices = await this.listDevices();
    } catch {
      this.devices = [];
    }
  }

  async listDevices(): Promise<CameraDevice[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const all = await navigator.mediaDevices.enumerateDevices();
    return all
      .filter((device) => device.kind === 'videoinput')
      .map((device, index) => {
        const label = device.label || `Kamera ${index + 1}`;
        const lower = label.toLowerCase();
        const facing: CameraDevice['facing'] = lower.includes('back') || lower.includes('belakang') || lower.includes('rear')
          ? 'environment'
          : lower.includes('front') || lower.includes('depan') || lower.includes('facetime')
            ? 'user'
            : 'unknown';
        return { deviceId: device.deviceId, label, facing };
      });
  }

  get availableDevices(): CameraDevice[] {
    return this.devices;
  }

  get hasMultipleCameras(): boolean {
    return this.devices.length > 1;
  }

  get isReady(): boolean {
    return !!this.stream && this.video.videoWidth > 0;
  }

  async setFacing(facing: 'user' | 'environment'): Promise<void> {
    await this.start(facing);
  }

  async setDevice(deviceId: string): Promise<void> {
    await this.start(this.facing, deviceId);
  }

  stop(): void {
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  /** Jepret satu foto. Mirror diterapkan ke hasil, bukan hanya pratinjau. */
  async capture(mirror: boolean): Promise<Capture> {
    if (!this.isReady) {
      throw new CameraError('Kamera belum siap.', 'Tunggu sebentar sampai pratinjau muncul, lalu coba lagi.', 'belum_siap');
    }
    const vw = this.video.videoWidth;
    const vh = this.video.videoHeight;
    const scale = Math.min(1, WORK_MAX_EDGE / Math.max(vw, vh));
    const width = Math.round(vw * scale);
    const height = Math.round(vh * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new CameraError('Canvas tidak tersedia.', 'Coba browser lain.', 'canvas');
    if (mirror) {
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(this.video, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((result) => (result ? resolve(result) : reject(new Error('Gagal membuat foto'))), 'image/jpeg', 0.92);
    });
    const bitmap = await createImageBitmap(canvas);

    const thumbCanvas = document.createElement('canvas');
    const thumbScale = 320 / Math.max(width, height);
    thumbCanvas.width = Math.round(width * thumbScale);
    thumbCanvas.height = Math.round(height * thumbScale);
    thumbCanvas.getContext('2d')?.drawImage(canvas, 0, 0, thumbCanvas.width, thumbCanvas.height);

    return {
      bitmap,
      blob,
      thumb: thumbCanvas.toDataURL('image/jpeg', 0.7),
      width,
      height,
    };
  }
}

/* ------------------------------------------------------- Live Photo clip */
export interface LivePhotoSupport {
  supported: boolean;
  mimeType: string | null;
  format: 'mp4' | 'webm' | null;
  label: string;
}

const MP4_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=h264',
  'video/mp4',
];
const WEBM_CANDIDATES = [
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

export function livePhotoSupport(): LivePhotoSupport {
  if (typeof MediaRecorder === 'undefined') {
    return { supported: false, mimeType: null, format: null, label: 'Browser tidak mendukung MediaRecorder.' };
  }
  for (const candidate of MP4_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return { supported: true, mimeType: candidate, format: 'mp4', label: 'MP4 (H.264)' };
    }
  }
  for (const candidate of WEBM_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      const label = candidate.includes('vp9') ? 'WebM (VP9)' : 'WebM';
      return { supported: true, mimeType: candidate, format: 'webm', label };
    }
  }
  return { supported: false, mimeType: null, format: null, label: 'Format rekaman tidak didukung browser ini.' };
}

export class ClipRecorder {
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private mimeType: string | null = null;
  private format: 'mp4' | 'webm' | null = null;

  start(stream: MediaStream, durationMs = 2600): void {
    const support = livePhotoSupport();
    if (!support.supported || !support.mimeType) throw new Error(support.label);
    this.mimeType = support.mimeType;
    this.format = support.format;
    this.chunks = [];
    this.recorder = new MediaRecorder(stream, { mimeType: support.mimeType, videoBitsPerSecond: 2_500_000 });
    this.recorder.ondataavailable = (event) => {
      if (event.data.size > 0) this.chunks.push(event.data);
    };
    this.recorder.start();
    window.setTimeout(() => this.stop(), durationMs);
  }

  get isRecording(): boolean {
    return this.recorder?.state === 'recording';
  }

  stop(): Promise<{ blob: Blob; format: 'mp4' | 'webm' } | null> {
    const recorder = this.recorder;
    if (!recorder || recorder.state === 'inactive') return Promise.resolve(null);
    return new Promise((resolve) => {
      recorder.onstop = () => {
        const blob = new Blob(this.chunks, { type: this.mimeType ?? 'video/webm' });
        this.recorder = null;
        resolve(blob.size > 0 && this.format ? { blob, format: this.format } : null);
      };
      recorder.stop();
    });
  }
}
