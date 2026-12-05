// ===== JSONファイルへの書き出し・読み込み（写真も含む） =====
import { clearPhotos, getPhoto, putPhoto } from './db';
import { isLayoutData, photoIdsIn } from './ops';
import { blobToDataUrl, forgetPhotoUrls } from './photos';
import { photoDataUrlToBlob, sanitizeSaved } from './sanitize';
import type { SavedState } from './types';

interface ExportFile {
  format: 'workroom-map';
  version: 1;
  exportedAt: string;
  state: SavedState;
  photos: Record<string, string>; // 写真ID → dataURL
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * 書き出し。写真を1枚ずつ文字データにして部品として並べ、最後に1つのファイルにする
 * （全体を1本の巨大な文字列にしないので、写真が多くてもメモリを使いすぎない）。
 * サムネイルは書き出さない（読み込んだ側で必要になったときに作り直す）。
 */
export async function exportToFile(state: SavedState): Promise<void> {
  const ids = photoIdsIn([state.data, ...state.snapshots.map((s) => s.data)]);
  const head: Omit<ExportFile, 'photos'> = { format: 'workroom-map', version: 1, exportedAt: new Date().toISOString(), state };
  const parts: BlobPart[] = [JSON.stringify(head).slice(0, -1), ',"photos":{'];
  let first = true;
  for (const id of ids) {
    const b = await getPhoto(id);
    if (!b) continue;
    parts.push((first ? '' : ',') + JSON.stringify(id) + ':' + JSON.stringify(await blobToDataUrl(b)));
    first = false;
  }
  parts.push('}}');
  const d = new Date();
  const name = `workroom-map_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  const url = URL.createObjectURL(new Blob(parts, { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 読み込めるファイルの大きさの上限 */
export const MAX_IMPORT_BYTES = 200 * 1024 * 1024;

/**
 * 読み込んで写真を入れ替え、状態を返す（エラー時は例外）。
 * 中身はすべて検査・修復し、写真は画像の dataURL だけを受け付ける（外部へは接続しない）
 */
export async function importFromFile(file: File): Promise<SavedState> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error(`ファイルが大きすぎます（上限 ${MAX_IMPORT_BYTES / 1024 / 1024}MB）`);
  let json: Partial<ExportFile>;
  try { json = JSON.parse(await file.text()) as Partial<ExportFile>; } catch { throw new Error('JSONとして読めないファイルです'); }
  if (!json || json.format !== 'workroom-map' || !json.state || !isLayoutData(json.state.data)) {
    throw new Error('作業部屋マップの書き出しファイルではありません');
  }
  const state = sanitizeSaved(json.state);
  const wanted = photoIdsIn([state.data, ...state.snapshots.map((s) => s.data)]);
  const photos: [string, Blob][] = [];
  const src = json.photos && typeof json.photos === 'object' ? json.photos : {};
  for (const pid of wanted) {
    const blob = Object.prototype.hasOwnProperty.call(src, pid) ? photoDataUrlToBlob((src as Record<string, unknown>)[pid]) : null;
    if (blob) photos.push([pid, blob]);
  }
  await clearPhotos();
  forgetPhotoUrls();
  for (const [pid, blob] of photos) await putPhoto(pid, blob);
  return state;
}
