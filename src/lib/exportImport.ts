// ===== JSONファイルへの書き出し・読み込み（写真も含む） =====
import { clearPhotos, getPhoto, putPhoto } from './db';
import { isLayoutData, photoIdsIn } from './ops';
import { blobToDataUrl, dataUrlToBlob, forgetPhotoUrls } from './photos';
import type { SavedState } from './types';

interface ExportFile {
  format: 'workroom-map';
  version: 1;
  exportedAt: string;
  state: SavedState;
  photos: Record<string, string>; // 写真ID → dataURL
}

const pad = (n: number) => String(n).padStart(2, '0');

export async function exportToFile(state: SavedState): Promise<void> {
  const ids = photoIdsIn([state.data, ...state.snapshots.map((s) => s.data)]);
  const photos: Record<string, string> = {};
  for (const id of ids) {
    const b = await getPhoto(id);
    if (b) photos[id] = await blobToDataUrl(b);
  }
  const file: ExportFile = { format: 'workroom-map', version: 1, exportedAt: new Date().toISOString(), state, photos };
  const d = new Date();
  const name = `workroom-map_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  const url = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 読み込んで写真を入れ替え、状態を返す（エラー時は例外） */
export async function importFromFile(file: File): Promise<SavedState> {
  const json = JSON.parse(await file.text()) as Partial<ExportFile>;
  if (json.format !== 'workroom-map' || !json.state || !isLayoutData(json.state.data)) {
    throw new Error('作業部屋マップの書き出しファイルではありません');
  }
  const state: SavedState = { version: 1, data: json.state.data, log: json.state.log ?? [], snapshots: json.state.snapshots ?? [] };
  await clearPhotos();
  forgetPhotoUrls();
  for (const [id, url] of Object.entries(json.photos ?? {})) {
    await putPhoto(id, await dataUrlToBlob(url));
  }
  return state;
}
