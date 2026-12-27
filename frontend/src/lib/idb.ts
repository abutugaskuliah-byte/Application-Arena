/** IndexedDB kecil untuk draft sesi dan aset buatan pengguna. */

const DB_NAME = 'lensastrip';
const DB_VERSION = 1;
const STORE_DRAFT = 'drafts';
const STORE_LOCAL = 'local-assets';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB tidak tersedia di browser ini.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_DRAFT)) db.createObjectStore(STORE_DRAFT);
      if (!db.objectStoreNames.contains(STORE_LOCAL)) db.createObjectStore(STORE_LOCAL, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Gagal membuka IndexedDB.'));
  });
  return dbPromise;
}

function tx<T>(store: string, mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDB().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(store, mode);
        const request = run(transaction.objectStore(store));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('Operasi penyimpanan gagal.'));
      }),
  );
}

export async function saveDraft(value: unknown): Promise<void> {
  await tx(STORE_DRAFT, 'readwrite', (store) => store.put(value, 'current') as IDBRequest<unknown>);
}

export async function loadDraft<T>(): Promise<T | null> {
  try {
    const value = await tx<T | undefined>(STORE_DRAFT, 'readonly', (store) => store.get('current'));
    return value ?? null;
  } catch {
    return null;
  }
}

export async function clearDraft(): Promise<void> {
  try {
    await tx(STORE_DRAFT, 'readwrite', (store) => store.delete('current'));
  } catch {
    /* diabaikan: draft opsional */
  }
}

export interface LocalAsset {
  id: string;
  kind: 'frame' | 'sticker' | 'font' | 'logo';
  name: string;
  dataUrl: string;
  mime: string;
  createdAt: string;
}

export async function saveLocalAsset(asset: LocalAsset): Promise<void> {
  await tx(STORE_LOCAL, 'readwrite', (store) => store.put(asset) as IDBRequest<unknown>);
}

export async function listLocalAssets(kind?: LocalAsset['kind']): Promise<LocalAsset[]> {
  try {
    const all = await tx<LocalAsset[]>(STORE_LOCAL, 'readonly', (store) => store.getAll());
    return kind ? all.filter((item) => item.kind === kind) : all;
  } catch {
    return [];
  }
}

export async function deleteLocalAsset(id: string): Promise<void> {
  await tx(STORE_LOCAL, 'readwrite', (store) => store.delete(id));
}

export async function clearAllLocal(): Promise<void> {
  await Promise.all([
    tx(STORE_DRAFT, 'readwrite', (store) => store.clear()),
    tx(STORE_LOCAL, 'readwrite', (store) => store.clear()),
  ]);
}
