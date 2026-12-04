// ===== IndexedDB（ブラウザ内の保存場所） =====
// kv: アプリの状態（JSON） / photos: 写真（Blob）
import type { SavedState } from './types';

const DB_NAME = 'workroom-map';
const STATE_KEY = 'state';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos');
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbPromise;
}

function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return openDb().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const req = fn(tx.objectStore(store));
        tx.oncomplete = () => resolve(req ? req.result : undefined);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      }),
  );
}

export const loadState = () => run<SavedState>('kv', 'readonly', (s) => s.get(STATE_KEY));
export const saveState = (st: SavedState) => run('kv', 'readwrite', (s) => s.put(st, STATE_KEY)).then(() => undefined);

export const getPhoto = (id: string) => run<Blob>('photos', 'readonly', (s) => s.get(id));
export const putPhoto = (id: string, blob: Blob) => run('photos', 'readwrite', (s) => s.put(blob, id)).then(() => undefined);
export const listPhotoIds = () => run<IDBValidKey[]>('photos', 'readonly', (s) => s.getAllKeys()).then((k) => (k ?? []).map(String));
export const deletePhotos = (ids: string[]) => run('photos', 'readwrite', (s) => { ids.forEach((id) => s.delete(id)); }).then(() => undefined);
export const clearPhotos = () => run('photos', 'readwrite', (s) => s.clear()).then(() => undefined);
