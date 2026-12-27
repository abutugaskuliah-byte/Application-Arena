/** Tipe bersama untuk seluruh aplikasi. */

export type MaskShape = 'rect' | 'rounded' | 'circle' | 'oval' | 'heart' | 'star';

export interface SlotDef {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  rotate: number;
  mask: MaskShape;
}

export interface LayoutFooter {
  x: number;
  y: number;
  w: number;
  h: number;
  align: 'left' | 'center' | 'right';
}

export interface LayoutDefinition {
  width: number;
  height: number;
  background: { type: 'solid' | 'transparent'; color: string };
  gap: number;
  slots: SlotDef[];
  footer: LayoutFooter | null;
}

export interface Layout {
  id: number;
  name: string;
  slug: string;
  category: string;
  slot_count: number;
  width: number;
  height: number;
  definition: LayoutDefinition;
  status?: string;
  sort_order?: number;
  thumb?: string | null;
}

export type FrameKind = 'color' | 'gradient' | 'pattern' | 'image' | 'overlay' | 'none';

export interface FrameConfig {
  color?: string;
  from?: string;
  to?: string;
  angle?: number;
  pattern?: string;
  patternColor?: string;
  scale?: number;
  background?: string;
  mode?: 'cover' | 'contain' | 'stretch';
  opacity?: number;
  /** Pergeseran relatif terhadap ukuran kanvas (-0.5..0.5) khusus frame gambar. */
  offsetX?: number;
  offsetY?: number;
  rotate?: number;
  shadow?: boolean;
  border?: { width: number; color: string; radius: number; style: string };
}

export interface FrameAsset {
  id: number;
  name: string;
  kind: FrameKind;
  category_id: number | null;
  category?: string | null;
  tags: string[];
  config: FrameConfig;
  asset: string | null;
  thumb: string | null;
  status?: string;
  badge?: string | null;
  sort_order: number;
  usage_count?: number;
}

export interface StickerAsset {
  id: number;
  name: string;
  category_id: number | null;
  category?: string | null;
  tags: string[];
  asset: string;
  thumb: string | null;
  status?: string;
  sort_order: number;
  usage_count?: number;
}

export interface FontAsset {
  id: number;
  name: string;
  family: string;
  category: string;
  asset: string;
  weight: string;
  status?: string;
  sort_order: number;
}

export interface FaceEffectAsset {
  id: number;
  name: string;
  asset: string;
  thumb: string | null;
  anchor: 'left_eye' | 'right_eye' | 'nose' | 'mouth' | 'forehead' | 'head' | 'face';
  scale: number;
  offset_x: number;
  offset_y: number;
  rotate_with_face: boolean;
  status?: string;
  sort_order: number;
}

export interface Category {
  id: number;
  kind: 'frame' | 'sticker' | 'layout' | 'font';
  name: string;
  slug: string;
  sort_order: number;
  is_active: boolean;
}

export interface AppSettings {
  app_name: string;
  tagline: string;
  primary_color: string;
  logo_main: string | null;
  logo_alt: string | null;
  logo_mode_default: 'main' | 'alt' | 'text' | 'none';
  footer_note: string;
  face_effects_enabled: boolean;
  maintenance_mode: boolean;
  maintenance_message: string;
  contact_notice: string;
  max_admin_asset_bytes: number;
  max_qr_file_bytes: number;
  qr_ttl_hours: number;
}

export interface Announcement {
  id: number;
  text: string;
  link_label: string | null;
  link_url: string | null;
  is_active: boolean;
}

export interface Bootstrap {
  settings: AppSettings;
  announcement: Announcement | null;
  categories: Category[];
  counts: { frames: number; stickers: number; layouts: number };
  server_time: string;
}

export interface PagedList<T> {
  items: T[];
  page: number;
  per_page: number;
  total: number;
  has_more: boolean;
}

export type FilterPreset =
  | 'normal'
  | 'bw'
  | 'sepia'
  | 'bright'
  | 'contrast'
  | 'vintage'
  | 'retro'
  | 'soft'
  | 'noise'
  | 'warm'
  | 'cool'
  | 'pastel'
  | 'film'
  | 'neon'
  | 'skin';

export interface Adjustment {
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  tint: number;
  sharpness: number;
  blur: number;
  vignette: number;
  grain: number;
  fade: number;
}

export const ZERO_ADJUSTMENT: Adjustment = {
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

export interface Photo {
  /** Sumber gambar. Bitmap/animated source dipegang di memori saja. */
  src: CanvasImageSource & { width?: number; height?: number };
  /** Data URL versi kecil untuk thumbnail UI. */
  thumb: string;
  width: number;
  height: number;
  zoom: number;
  offsetX: number;
  offsetY: number;
  rotate: number;
  flipH: boolean;
  preset: FilterPreset;
  adjust: Adjustment;
  /** Asal foto: kamera atau unggahan. */
  origin: 'camera' | 'upload';
  /** Blob asli untuk Live Photo/GIF bila diperlukan. */
  blob?: Blob;
  label?: string;
}

export interface StickerLayer {
  id: string;
  src: string;
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotate: number;
  opacity: number;
  flipH: boolean;
  flipV: boolean;
  locked: boolean;
}

export interface TextLayer {
  id: string;
  text: string;
  fontId: number | null;
  fontFamily: string;
  fontSize: number;
  color: string;
  outlineColor: string;
  outlineWidth: number;
  shadow: boolean;
  opacity: number;
  rotate: number;
  align: 'left' | 'center' | 'right';
  letterSpacing: number;
  lineHeight: number;
  curve: number;
  x: number;
  y: number;
  width: number;
}

export interface FooterConfig {
  logoMode: 'main' | 'alt' | 'text' | 'none' | 'custom';
  customLogo: string | null;
  dateOn: boolean;
  timeOn: boolean;
  dateFormat: 'id-long' | 'id-short' | 'iso' | 'slash';
  align: 'left' | 'center' | 'right';
  bg: 'transparent' | 'solid' | 'frame';
  bgOpacity: number;
  customText: string;
}

export interface FrameSelection {
  id: number | null;
  kind: FrameKind;
  config: FrameConfig;
  asset: string | null;
  name: string;
}

export interface SessionState {
  mode: 'booth' | 'manual';
  layoutId: number;
  layout: LayoutDefinition;
  layoutName: string;
  photos: (Photo | null)[];
  frame: FrameSelection;
  stickers: StickerLayer[];
  texts: TextLayer[];
  footer: FooterConfig;
  transparentBackground: boolean;
  stripShadow: boolean;
  /** Efek wajah yang dipakai (id aset + posisi manual). */
  faceEffect: { id: number; asset: string; name: string; x: number; y: number; scale: number; rotate: number } | null;
  /** Filter yang dipakai otomatis untuk jepretan/unggahan berikutnya. */
  filterPreset: FilterPreset;
  /** Video Live Photo hasil rekaman Booth (kalau ada). */
  liveClip: Blob | null;
  liveClipFormat: 'mp4' | 'webm' | null;
  /** Penanda hasil sudah diunduh supaya Sesi Baru bisa memperingatkan. */
  downloaded: boolean;
  createdAt: string;
}

export type EditorTab = 'layout' | 'frame' | 'sticker' | 'text' | 'photo' | 'effect' | 'done';
