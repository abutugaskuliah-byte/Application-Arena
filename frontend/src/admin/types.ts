/** Tipe data khusus panel admin (bentuk JSON dari /api/admin/*). */

export interface AdminFrame {
  id: number;
  name: string;
  kind: 'color' | 'gradient' | 'pattern' | 'image' | 'overlay' | 'none';
  category_id: number | null;
  category: string | null;
  tags: string[];
  config: Record<string, unknown>;
  asset: string | null;
  thumb: string | null;
  status: 'draft' | 'publish' | 'hidden';
  badge: string | null;
  sort_order: number;
  usage_count: number;
}

export interface AdminSticker {
  id: number;
  name: string;
  category_id: number | null;
  category: string | null;
  tags: string[];
  asset: string | null;
  thumb: string | null;
  status: 'draft' | 'publish' | 'hidden';
  sort_order: number;
  usage_count: number;
}

export interface AdminSlot {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  radius: number;
  rotate: number;
  mask: 'rect' | 'rounded' | 'circle' | 'oval' | 'heart' | 'star';
}

export interface AdminLayout {
  id: number;
  name: string;
  slug: string;
  category: string;
  slot_count: number;
  width: number;
  height: number;
  status: 'draft' | 'publish' | 'hidden';
  sort_order: number;
  is_builtin: boolean;
  thumb: string | null;
  definition: {
    width?: number;
    height?: number;
    background?: { type: 'solid' | 'transparent'; color?: string };
    slots?: AdminSlot[];
    footer?: { x: number; y: number; w: number; h: number; align: 'left' | 'center' | 'right' } | null;
    gap?: number;
  };
}

export interface AdminFont {
  id: number;
  name: string;
  family: string;
  category: string;
  asset: string | null;
  weight: string;
  status: 'draft' | 'publish' | 'hidden';
  sort_order: number;
}

export interface AdminEffect {
  id: number;
  name: string;
  asset: string | null;
  thumb: string | null;
  anchor: string;
  scale: number;
  offset_x: number;
  offset_y: number;
  rotate_with_face: boolean;
  status: 'draft' | 'publish' | 'hidden';
  sort_order: number;
}

export interface AdminCategory {
  id: number;
  kind: 'frame' | 'sticker' | 'layout' | 'font';
  name: string;
  slug: string;
  sort_order: number;
  is_active: boolean;
  used?: boolean;
}

export interface AdminAnnouncement {
  id: number;
  text: string;
  link_label: string | null;
  link_url: string | null;
  starts_at: string | null;
  ends_at: string | null;
  is_active: boolean;
}

export interface AdminMessage {
  id: number;
  name: string;
  email: string;
  topic: string;
  is_read: boolean;
  created_at: string;
  message?: string;
}

export interface AdminActivity {
  id?: number;
  action: string;
  detail: string;
  created_at: string;
}

export interface AdminDashboard {
  counts: Record<string, number>;
  qr: {
    active: number;
    expired: number;
    total_files: number;
    storage_bytes: number;
    created_24h: number;
    total_created: number;
    total_downloads: number;
    total_revoked: number;
  };
  cleanup: { last_at: string | null; removed: string | number | null };
  activity: AdminActivity[];
  messages: AdminMessage[];
  settings: Record<string, unknown>;
}

export interface AdminSettingsPayload {
  settings: Record<string, string>;
  public: Record<string, unknown>;
  limits: {
    max_admin_asset_bytes: number;
    max_qr_file_bytes: number;
    max_qr_storage_bytes: number;
    qr_rate_limit_per_hour: number;
  };
}

export interface UploadedAsset {
  asset: string;
  thumb: string | null;
  format: string;
  width?: number;
  height?: number;
  size_bytes: number;
  warning: string | null;
}
