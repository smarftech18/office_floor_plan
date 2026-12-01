// ===== データの型 =====
// 座標・サイズはすべて「マス」単位（1マス = 50cm）

/** 区分のID（例: 'pos'）。区分そのものは LayoutData.categories に持つ */
export type Category = string;
export type WallSide = 'top' | 'bottom' | 'left' | 'right';
export type UnitStatus = 'ok' | 'testing' | 'broken' | 'lent';

/** 区分（POS・釣銭機など）。色はベース色1つから自動で作る */
export interface CategoryDef {
  id: string;
  label: string; // 表示名（例: 釣銭機）
  initial: string; // 狭いときの頭文字（1〜2文字）
  color: string; // ベース色 #RRGGBB
}

/** 部屋 */
export interface Room {
  cols: number; // 幅（マス）
  rows: number; // 奥行（マス）
}

/** 床に置くもの（ラック・机・柱） */
export interface BoxItem {
  id: string;
  kind: 'rack' | 'desk' | 'pillar';
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 壁につくもの（入口・窓） */
export interface WallItem {
  id: string;
  kind: 'door' | 'window';
  name: string;
  wall: WallSide;
  pos: number; // 壁の端からの位置（マス）
  len: number; // 幅（マス）
}

export type Item = BoxItem | WallItem;

/** 置き場所（どのラック・机の何段目か）。null は仮置き */
export interface Place {
  itemId: string;
  level: number; // ラック: 0=上段 1=中段 2=下段 / 机: 0
}

/** 機種（写真・型番は機種に1回だけ登録） */
export interface Model {
  id: string;
  name: string;
  short: string; // 平面図に出す略称
  cat: Category;
  modelNo: string;
  maker: string;
  memo: string;
  photoIds: string[];
}

/** 1台ごとの機器 */
export interface Unit {
  id: string;
  modelId: string;
  place: Place | null;
  prev: Place | null; // 仮置きに移す前の場所
  status: UnitStatus;
  memo: string;
}

/** 機器同士の接続（例：セルフ外設機 ↔ 釣銭機） */
export interface Connection {
  id: string;
  a: string; // Unit.id
  b: string; // Unit.id
  since: string; // 接続した日時（ISO）
}

/** 保存・書き出しの対象になるデータ本体 */
export interface LayoutData {
  room: Room;
  categories: CategoryDef[];
  items: Item[];
  models: Model[];
  units: Unit[];
  connections: Connection[];
}

export interface LogEntry {
  at: string; // ISO日時
  text: string;
}

/** 名前をつけて保存した版 */
export interface Snapshot {
  id: string;
  name: string;
  at: string;
  data: LayoutData;
}

/** IndexedDB に保存するもの */
export interface SavedState {
  version: 1;
  data: LayoutData;
  log: LogEntry[];
  snapshots: Snapshot[];
}

export const isWall = (it: Item): it is WallItem => it.kind === 'door' || it.kind === 'window';
export const isBox = (it: Item): it is BoxItem => !isWall(it);
