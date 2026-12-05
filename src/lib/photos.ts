// ===== 写真：縮小して保存・サムネイル・表示用URLの管理 =====
// 一覧などの小さな表示にはサムネイル（長辺240px・数十KB）を使い、
// 元の写真（長辺1200px）は拡大表示のときだけ読み込んで、閉じたらすぐメモリから解放する。
import { useEffect, useState, type RefObject } from 'react';
import { getPhoto, getThumb, putPhoto, putThumb } from './db';
import { uid } from './ops';

const MAX_SIDE = 1200;
const THUMB_SIDE = 240; // 一覧（44px）・写真タイル（120px）を高精細画面でもきれいに出せる大きさ

/** 取り込める写真ファイルの大きさの上限 */
export const MAX_PHOTO_FILE_BYTES = 30 * 1024 * 1024;

/** 画像を長辺 maxSide 以下のJPEGにする（描き直すので撮影場所などの情報は消える） */
async function encodeJpeg(src: ImageBitmap, maxSide: number, quality: number): Promise<Blob> {
  const scale = Math.min(1, maxSide / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas not available');
  ctx.drawImage(src, 0, 0, w, h);
  return new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('toBlob failed'))), 'image/jpeg', quality));
}

/** 写真を取り込む：長辺1200pxの写真と、長辺240pxのサムネイルを保存し、写真IDを返す */
export async function importPhoto(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('画像ファイルではありません');
  if (file.size > MAX_PHOTO_FILE_BYTES) throw new Error(`写真が大きすぎます（上限 ${MAX_PHOTO_FILE_BYTES / 1024 / 1024}MB）`);
  const bmp = await createImageBitmap(file);
  try {
    const full = await encodeJpeg(bmp, MAX_SIDE, 0.85);
    const thumb = await encodeJpeg(bmp, THUMB_SIDE, 0.8);
    const id = uid('p');
    await putPhoto(id, full);
    await putThumb(id, thumb);
    return id;
  } finally {
    bmp.close();
  }
}

/** サムネイルを取り出す。前の版で取り込んだ写真など、まだ無いときは元の写真から作って保存する */
const making = new Map<string, Promise<Blob | undefined>>();
export function loadThumb(id: string): Promise<Blob | undefined> {
  const pending = making.get(id);
  if (pending) return pending;
  const p = (async () => {
    const t = await getThumb(id);
    if (t) return t;
    const full = await getPhoto(id);
    if (!full) return undefined;
    const bmp = await createImageBitmap(full);
    try {
      const thumb = await encodeJpeg(bmp, THUMB_SIDE, 0.8);
      await putThumb(id, thumb);
      return thumb;
    } finally {
      bmp.close();
    }
  })().finally(() => making.delete(id));
  making.set(id, p);
  return p;
}

// サムネイルの表示用URL：小さいので上限つきで使い回す（古いものから解放）
const THUMB_CACHE_MAX = 300;
const thumbUrls = new Map<string, string>();
function rememberThumb(id: string, url: string) {
  thumbUrls.delete(id);
  thumbUrls.set(id, url);
  while (thumbUrls.size > THUMB_CACHE_MAX) {
    const [oldId, oldUrl] = thumbUrls.entries().next().value as [string, string];
    thumbUrls.delete(oldId);
    URL.revokeObjectURL(oldUrl);
  }
}

/** サムネイルのURL（enabled が false の間は読み込まない） */
export function useThumbUrl(id: string | undefined, enabled = true): string | null {
  const [url, setUrl] = useState<string | null>(id ? thumbUrls.get(id) ?? null : null);
  useEffect(() => {
    if (!id) { setUrl(null); return; }
    const cached = thumbUrls.get(id);
    if (cached) { rememberThumb(id, cached); setUrl(cached); return; }
    if (!enabled) return;
    let alive = true;
    loadThumb(id).then((b) => {
      if (!b || !alive) return;
      const u = thumbUrls.get(id) ?? URL.createObjectURL(b);
      rememberThumb(id, u);
      setUrl(u);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [id, enabled]);
  return url;
}

/** 元の写真のURL。使い回さず、表示が終わったらすぐ解放する（拡大表示用） */
export function useFullPhotoUrl(id: string | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!id) { setUrl(null); return; }
    let alive = true;
    let made: string | null = null;
    getPhoto(id).then((b) => {
      if (!b || !alive) return;
      made = URL.createObjectURL(b);
      setUrl(made);
    }).catch(() => undefined);
    return () => { alive = false; if (made) URL.revokeObjectURL(made); setUrl(null); };
  }, [id]);
  return url;
}

/** 要素が画面に近づいたら true（一覧の写真を、見えるものだけ読み込むため） */
export function useNearViewport(ref: RefObject<Element | null>): boolean {
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '200px' });
    io.observe(el);
    return () => io.disconnect();
  }, [ref, near]);
  return near;
}

export const blobToDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

/** 読み込みで写真を入れ替えたときなどに、使い回しているURLを全部解放する */
export const forgetPhotoUrls = () => { thumbUrls.forEach((u) => URL.revokeObjectURL(u)); thumbUrls.clear(); };
