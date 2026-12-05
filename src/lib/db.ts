// ===== IndexedDB（ブラウザ内の保存場所） =====
// kv: アプリの状態（JSON） / photos: 写真（Blob・長辺1200px） / thumbs: サムネイル（Blob・長辺240px、キーは写真と同じID）
import type { SavedState } from './types';

const DB_NAME = 'workroom-map';
const STATE_KEY = 'state';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 2); // v2: thumbs を追加
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('photos')) db.createObjectStore('photos');
        if (!db.objectStoreNames.contains('thumbs')) db.createObjectStore('thumbs');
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
export const getThumb = (id: string) => run<Blob>('thumbs', 'readonly', (s) => s.get(id));
export const putThumb = (id: string, blob: Blob) => run('thumbs', 'readwrite', (s) => s.put(blob, id)).then(() => undefined);

/** 写真とサムネイルに入っているIDをすべて */
export async function listPhotoIds(): Promise<string[]> {
  const keys = async (store: string) => ((await run<IDBValidKey[]>(store, 'readonly', (s) => s.getAllKeys())) ?? []).map(String);
  return [...new Set([...(await keys('photos')), ...(await keys('thumbs'))])];
}
/** 写真とサムネイルを両方消す */
export async function deletePhotos(ids: string[]): Promise<void> {
  for (const store of ['photos', 'thumbs']) await run(store, 'readwrite', (s) => { ids.forEach((id) => s.delete(id)); });
}
export async function clearPhotos(): Promise<void> {
  for (const store of ['photos', 'thumbs']) await run(store, 'readwrite', (s) => s.clear());
}
