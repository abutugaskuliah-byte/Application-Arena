/** Pembungkus fetch dengan format error konsisten dari backend. */

export class ApiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status: number, code = 'kesalahan') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let csrfToken: string | null = null;

export function setCsrfToken(token: string | null): void {
  csrfToken = token;
}

export function getCsrfToken(): string | null {
  return csrfToken;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  form?: FormData;
  admin?: boolean;
  signal?: AbortSignal;
  headers?: Record<string, string>;
}

function networkError(): ApiError {
  return new ApiError(
    'Tidak bisa menghubungi server. Periksa koneksi internetmu lalu coba lagi.',
    0,
    'jaringan',
  );
}

export async function api<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  let body: BodyInit | undefined;
  if (options.form) {
    body = options.form;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }
  if (options.admin && csrfToken && (options.method ?? 'GET') !== 'GET') {
    headers['X-CSRF-Token'] = csrfToken;
  }

  let response: Response;
  try {
    response = await fetch(path, {
      method: options.method ?? (body ? 'POST' : 'GET'),
      body,
      headers,
      credentials: 'same-origin',
      signal: options.signal,
    });
  } catch (error) {
    if ((error as DOMException)?.name === 'AbortError') throw error;
    throw networkError();
  }

  if (response.status === 204) return undefined as T;

  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const message =
      (payload && payload.error && payload.error.message) ||
      `Permintaan gagal (${response.status}). Coba lagi.`;
    const code = (payload && payload.error && payload.error.code) || 'kesalahan';
    if (response.status === 401 && options.admin) {
      window.dispatchEvent(new CustomEvent('ls:unauthorized'));
    }
    throw new ApiError(message, response.status, code);
  }
  return payload as T;
}

export async function uploadForm<T>(path: string, form: FormData): Promise<T> {
  return api<T>(path, { method: 'POST', form, admin: true });
}

/** Muat gambar dengan URL, dipakai untuk aset thumbnail/nama file. */
export function preloadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new ApiError('Gambar gagal dimuat.', 0, 'gambar'));
    img.src = src;
  });
}
