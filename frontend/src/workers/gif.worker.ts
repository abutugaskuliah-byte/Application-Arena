/// <reference lib="webworker" />
import { encodeGif, type GifFrameData } from '../lib/gif-encode';

interface EncodeRequest {
  type: 'encode';
  width: number;
  height: number;
  frames: Array<{ buffer: ArrayBuffer; delayMs: number }>;
}

self.onmessage = (event: MessageEvent<EncodeRequest>) => {
  const data = event.data;
  if (!data || data.type !== 'encode') return;
  try {
    const frames: GifFrameData[] = data.frames.map((frame) => ({
      rgba: new Uint8ClampedArray(frame.buffer),
      delayMs: frame.delayMs,
    }));
    const bytes = encodeGif(data.width, data.height, frames, {
      onProgress: (ratio) => self.postMessage({ type: 'progress', ratio }),
    });
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    self.postMessage({ type: 'done', buffer }, [buffer] as Transferable[]);
  } catch (error) {
    self.postMessage({ type: 'error', message: (error as Error)?.message ?? 'Gagal membuat GIF' });
  }
};

export {};
