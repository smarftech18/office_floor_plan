// ===== 写真：縮小して保存・表示用URLの管理 =====
import { useEffect, useState } from 'react';
import { getPhoto, putPhoto } from './db';
import { uid } from './ops';

const MAX_SIDE = 1200;

/** 長辺1200pxのJPEGに縮小して保存し、写真IDを返す */
/** 取り込める写真ファイルの大きさの上限 */
export const MAX_PHOTO_FILE_BYTES = 30 * 1024 * 1024;

export async function importPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('画像ファイルではありません');
  if (file.size > MAX_PHOTO_FILE_BYTES) throw new Error(`写真が大きすぎます（上限 ${MAX_PHOTO_FILE_BYTES / 1024 / 1024}MB）`);
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas not available');
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), 'image/jpeg', 0.85));
  const id = uid('p');
  await putPhoto(id, blob);
  return id;
}

const urlCache = new Map<string, string>();

/** 写真IDから表示用URLを得る */
export function usePhotoUrl(id: string | undefined): string | null {
  const [url, setUrl] = useState<string | null>(id ? urlCache.get(id) ?? null : null);
  useEffect(() => {
    if (!id) { setUrl(null); return; }
    const cached = urlCache.get(id);
    if (cached) { setUrl(cached); return; }
    let alive = true;
    getPhoto(id).then((b) => {
      if (!b || !alive) return;
      const u = URL.createObjectURL(b);
      urlCache.set(id, u);
      setUrl(u);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [id]);
  return url;
}

export const blobToDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

export const forgetPhotoUrls = () => { urlCache.forEach((u) => URL.revokeObjectURL(u)); urlCache.clear(); };
