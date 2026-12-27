/** Filter foto berbasis Canvas (bukan CSS pada elemen), jadi hasil ekspor sama. */

import type { Adjustment, FilterPreset } from './types';

export interface PresetDefinition {
  id: FilterPreset;
  label: string;
  filter: string;
  /** Lapisan tambahan untuk efek yang tidak bisa dilakukan ctx.filter. */
  tint?: { color: string; mode: GlobalCompositeOperation; alpha: number };
  vignette?: number;
  grain?: number;
  fade?: number;
}

export const PRESETS: PresetDefinition[] = [
  { id: 'normal', label: 'Normal', filter: 'none' },
  { id: 'bw', label: 'Hitam Putih', filter: 'grayscale(1) contrast(1.06)' },
  { id: 'sepia', label: 'Sepia', filter: 'sepia(0.72) contrast(1.04) brightness(1.02)' },
  { id: 'bright', label: 'Bright', filter: 'brightness(1.12) contrast(1.02) saturate(1.05)' },
  { id: 'contrast', label: 'Kontras', filter: 'contrast(1.22) saturate(1.05)' },
  { id: 'vintage', label: 'Vintage', filter: 'sepia(0.35) contrast(0.94) brightness(1.03)', vignette: 0.35 },
  { id: 'retro', label: 'Retro', filter: 'saturate(0.82) contrast(1.08) hue-rotate(-8deg)', grain: 0.22 },
  { id: 'soft', label: 'Soft', filter: 'brightness(1.06) saturate(0.92) contrast(0.94)' },
  { id: 'noise', label: 'Noise', filter: 'contrast(1.05) saturate(0.95)', grain: 0.4 },
  { id: 'warm', label: 'Warm', filter: 'brightness(1.04)', tint: { color: '#F2A05A', mode: 'soft-light', alpha: 0.3 } },
  { id: 'cool', label: 'Cool', filter: 'brightness(1.02)', tint: { color: '#6C9BD8', mode: 'soft-light', alpha: 0.3 } },
  { id: 'pastel', label: 'Pastel', filter: 'saturate(0.78) brightness(1.1) contrast(0.92)' },
  { id: 'film', label: 'Film', filter: 'contrast(1.1) saturate(0.9)', fade: 0.16, grain: 0.18 },
  { id: 'neon', label: 'Neon Ringan', filter: 'saturate(1.35) contrast(1.08) brightness(1.03)' },
  { id: 'skin', label: 'Kulit Cerah', filter: 'brightness(1.06) saturate(1.02)', tint: { color: '#F4C9A8', mode: 'soft-light', alpha: 0.18 } },
];

export function getPreset(id: FilterPreset): PresetDefinition {
  return PRESETS.find((preset) => preset.id === id) ?? PRESETS[0];
}

/** Bangun string filter CSS dari preset + penyesuaian manual. */
export function buildFilterString(preset: FilterPreset, adjust: Adjustment): string {
  const base = getPreset(preset).filter;
  const parts: string[] = [];
  if (base !== 'none') parts.push(base);
  if (adjust.brightness) parts.push(`brightness(${(1 + adjust.brightness / 100).toFixed(3)})`);
  if (adjust.contrast) parts.push(`contrast(${(1 + adjust.contrast / 100).toFixed(3)})`);
  if (adjust.saturation) parts.push(`saturate(${(1 + adjust.saturation / 100).toFixed(3)})`);
  if (adjust.sharpness > 0) parts.push(`contrast(${(1 + adjust.sharpness / 400).toFixed(3)})`);
  if (adjust.blur > 0) parts.push(`blur(${(adjust.blur / 12).toFixed(2)}px)`);
  return parts.length ? parts.join(' ') : 'none';
}

export function hasAdjustments(adjust: Adjustment): boolean {
  return Object.values(adjust).some((value) => Math.abs(value) > 0.01);
}

export function resetAdjustment(): Adjustment {
  return {
    brightness: 0,
    contrast: 0,
    saturation: 0,
    temperature: 0,
    tint: 0,
    sharpness: 0,
    blur: 0,
    vignette: 0,
    grain: 0,
    fade: 0,
  };
}
