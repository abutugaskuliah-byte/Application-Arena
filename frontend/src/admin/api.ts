/** Pembungkus API admin: sesi cookie + CSRF otomatis. */

import { api, ApiError, setCsrfToken, uploadForm } from '../lib/api';
import type { UploadedAsset } from './types';

export { ApiError };

export interface AdminUser {
  email: string;
  role: string;
}

export function setToken(token: string | null): void {
  setCsrfToken(token);
}

export async function login(email: string, password: string): Promise<{ user: AdminUser; csrf_token: string }> {
  const data = await api<{ user: AdminUser; csrf_token: string }>('/api/admin/login', {
    method: 'POST',
    body: { email, password },
  });
  setCsrfToken(data.csrf_token);
  return data;
}

export async function logout(): Promise<void> {
  try {
    await api('/api/admin/logout', { method: 'POST', admin: true });
  } finally {
    setCsrfToken(null);
  }
}

export async function me(): Promise<{ user: AdminUser; csrf_token: string; settings: Record<string, unknown> }> {
  const data = await api<{ user: AdminUser; csrf_token: string; settings: Record<string, unknown> }>('/api/admin/me', {
    admin: true,
  });
  setCsrfToken(data.csrf_token);
  return data;
}

export function adminApi<T>(
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  return api<T>(`/api/admin${path}`, { ...options, admin: true });
}

export async function uploadAsset(file: File, expect: string, onProgress?: (ratio: number) => void): Promise<UploadedAsset> {
  const form = new FormData();
  form.append('file', file);
  form.append('expect', expect);
  onProgress?.(0.15);
  const result = await uploadForm<UploadedAsset>('/api/admin/upload', form);
  onProgress?.(1);
  return result;
}

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Terjadi kesalahan yang tidak dikenal.';
}

/** Jalur aset dari API admin berbentuk URL (/media/...), database menyimpan jalur relatif. */
export function storedPath(url: string | null | undefined): string | null {
  if (!url) return null;
  return url.replace(/^\/media\//, '').replace(/^media\//, '');
}

export function publicPath(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith('/media/') || path.startsWith('http')) return path;
  return `/media/${path.replace(/^\/+/, '')}`;
}
