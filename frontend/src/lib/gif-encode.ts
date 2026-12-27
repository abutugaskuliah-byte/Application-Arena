/**
 * Encoder GIF89a + LZW + kuantisasi median-cut.
 * Dipakai di Web Worker supaya UI tidak macet saat membuat GIF.
 */

export interface GifFrameData {
  rgba: Uint8ClampedArray;
  delayMs: number;
}

interface Palette {
  colors: Uint8Array; // 256 * 3
  lookup: Int16Array; // cache 32^3
}

function medianCut(samples: number[][]): Palette {
  type Box = { pixels: number[][]; };
  const initial: Box = { pixels: samples };
  let boxes: Box[] = [initial];

  const channelRange = (box: Box): { channel: number; range: number } => {
    let best = { channel: 0, range: -1 };
    for (let channel = 0; channel < 3; channel += 1) {
      let min = 255;
      let max = 0;
      for (const pixel of box.pixels) {
        const value = pixel[channel];
        if (value < min) min = value;
        if (value > max) max = value;
      }
      if (max - min > best.range) best = { channel, range: max - min };
    }
    return best;
  };

  while (boxes.length < 256) {
    let target = -1;
    let targetRange = 0;
    let targetChannel = 0;
    boxes.forEach((box, index) => {
      if (box.pixels.length < 2) return;
      const { channel, range } = channelRange(box);
      if (range > targetRange) {
        targetRange = range;
        target = index;
        targetChannel = channel;
      }
    });
    if (target < 0) break;
    const box = boxes[target];
    box.pixels.sort((a, b) => a[targetChannel] - b[targetChannel]);
    const mid = Math.floor(box.pixels.length / 2);
    const left = box.pixels.slice(0, mid);
    const right = box.pixels.slice(mid);
    if (!left.length || !right.length) break;
    boxes.splice(target, 1, { pixels: left }, { pixels: right });
  }

  const colors = new Uint8Array(256 * 3);
  boxes.forEach((box, index) => {
    let r = 0;
    let g = 0;
    let b = 0;
    for (const pixel of box.pixels) {
      r += pixel[0];
      g += pixel[1];
      b += pixel[2];
    }
    const count = Math.max(1, box.pixels.length);
    colors[index * 3] = Math.round(r / count);
    colors[index * 3 + 1] = Math.round(g / count);
    colors[index * 3 + 2] = Math.round(b / count);
  });

  return { colors, lookup: new Int16Array(32 * 32 * 32).fill(-1) };
}

function nearestColor(palette: Palette, r: number, g: number, b: number): number {
  const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
  const cached = palette.lookup[key];
  if (cached >= 0) return cached;
  let best = 0;
  let bestDistance = Number.MAX_VALUE;
  for (let index = 0; index < 256; index += 1) {
    const dr = palette.colors[index * 3] - r;
    const dg = palette.colors[index * 3 + 1] - g;
    const db = palette.colors[index * 3 + 2] - b;
    const distance = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  }
  palette.lookup[key] = best;
  return best;
}

function lzwEncode(indices: Uint8Array, minCodeSize = 8): Uint8Array {
  const clearCode = 1 << minCodeSize;
  const endCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let nextCode = endCode + 1;
  let dictionary = new Map<number, number>();
  const output: number[] = [];
  let bitBuffer = 0;
  let bitCount = 0;

  const emit = (code: number) => {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      output.push(bitBuffer & 0xff);
      bitBuffer >>= 8;
      bitCount -= 8;
    }
  };

  emit(clearCode);
  if (indices.length === 0) {
    emit(endCode);
    if (bitCount > 0) output.push(bitBuffer & 0xff);
    return new Uint8Array(output);
  }

  let prevCode = indices[0];
  for (let i = 1; i < indices.length; i += 1) {
    const value = indices[i];
    const key = prevCode * 4096 + value;
    const existing = dictionary.get(key);
    if (existing !== undefined) {
      prevCode = existing;
      continue;
    }
    emit(prevCode);
    if (nextCode < 4096) {
      dictionary.set(key, nextCode);
      nextCode += 1;
      if (nextCode > 1 << codeSize && codeSize < 12) codeSize += 1;
    } else {
      // Kamus penuh: bersihkan dengan clear code (memakai ukuran kode saat ini).
      emit(clearCode);
      dictionary = new Map();
      codeSize = minCodeSize + 1;
      nextCode = endCode + 1;
    }
    prevCode = value;
  }
  emit(prevCode);
  emit(endCode);
  if (bitCount > 0) output.push(bitBuffer & 0xff);
  return new Uint8Array(output);
}

function pushSubBlocks(target: number[], data: Uint8Array): void {
  let offset = 0;
  while (offset < data.length) {
    const size = Math.min(255, data.length - offset);
    target.push(size);
    for (let i = 0; i < size; i += 1) target.push(data[offset + i]);
    offset += size;
  }
  target.push(0);
}

export function encodeGif(
  width: number,
  height: number,
  frames: GifFrameData[],
  options: { loop?: number; onProgress?: (ratio: number) => void } = {},
): Uint8Array {
  const samples: number[][] = [];
  const sampleStep = Math.max(4, Math.floor((width * height) / 24000)) * 4;
  for (const frame of frames) {
    for (let i = 0; i < frame.rgba.length; i += sampleStep) {
      samples.push([frame.rgba[i], frame.rgba[i + 1], frame.rgba[i + 2]]);
    }
  }
  const palette = medianCut(samples.length ? samples : [[255, 246, 236]]);

  const out: number[] = [];
  const pushString = (text: string) => {
    for (let i = 0; i < text.length; i += 1) out.push(text.charCodeAt(i));
  };
  const pushShort = (value: number) => {
    out.push(value & 0xff, (value >> 8) & 0xff);
  };

  pushString('GIF89a');
  pushShort(width);
  pushShort(height);
  out.push(0xf7, 0, 0); // global color table 256 warna
  for (let i = 0; i < 256 * 3; i += 1) out.push(palette.colors[i] ?? 0);

  // Netscape looping extension
  out.push(0x21, 0xff, 0x0b);
  pushString('NETSCAPE2.0');
  out.push(0x03, 0x01);
  pushShort(options.loop ?? 0);
  out.push(0x00);

  frames.forEach((frame, frameIndex) => {
    const indices = new Uint8Array(width * height);
    for (let pixel = 0; pixel < width * height; pixel += 1) {
      const offset = pixel * 4;
      indices[pixel] = nearestColor(palette, frame.rgba[offset], frame.rgba[offset + 1], frame.rgba[offset + 2]);
    }
    // Graphic control extension (delay dalam 1/100 detik)
    out.push(0x21, 0xf9, 0x04, 0x04);
    pushShort(Math.max(2, Math.round(frame.delayMs / 10)));
    out.push(0x00, 0x00);

    // Image descriptor
    out.push(0x2c);
    pushShort(0);
    pushShort(0);
    pushShort(width);
    pushShort(height);
    out.push(0x00);

    out.push(8); // LZW minimum code size
    pushSubBlocks(out, lzwEncode(indices));
    options.onProgress?.((frameIndex + 1) / frames.length);
  });

  out.push(0x3b);
  return new Uint8Array(out);
}
