// ===== データ操作（すべて純粋関数：元のデータは変更せず、新しいデータを返す） =====
import { DEFAULT_CATEGORIES, RACK_LEVELS } from './constants';
import type { BoxItem, CategoryDef, Connection, Item, LayoutData, Model, Place, Unit, WallItem } from './types';
import { isWall } from './types';

export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/** 置き場所の段数（ラック3段・机1段・それ以外は置けない） */
export const levelsOf = (it: Item | undefined): number => (!it ? 0 : it.kind === 'rack' ? 3 : it.kind === 'desk' ? 1 : 0);

export const placeKey = (p: Place | null) => (p ? `${p.itemId}|${p.level}` : 'tray');
export const parsePlaceKey = (k: string): Place | null => {
  if (k === 'tray') return null;
  const [itemId, lv] = k.split('|');
  return { itemId, level: Number(lv) };
};

export function placeName(d: LayoutData, p: Place | null): string {
  if (!p) return '仮置き';
  const it = d.items.find((i) => i.id === p.itemId);
  if (!it) return '仮置き';
  return it.kind === 'rack' ? `${it.name}・${RACK_LEVELS[p.level] ?? ''}` : it.name;
}

/** 置き場所の選択肢（名前順） */
export function placeOptions(d: LayoutData): { key: string; label: string }[] {
  const out = [{ key: 'tray', label: '仮置き' }];
  [...d.items]
    .filter((i) => levelsOf(i) > 0)
    .sort((a, b) => a.name.localeCompare(b.name, 'ja', { numeric: true }))
    .forEach((i) => {
      for (let lv = 0; lv < levelsOf(i); lv++) out.push({ key: placeKey({ itemId: i.id, level: lv }), label: placeName(d, { itemId: i.id, level: lv }) });
    });
  return out;
}

/** 置き場所がなくなった機器は仮置き扱い */
export const isOnTray = (d: LayoutData, u: Unit) => !u.place || !d.items.some((i) => i.id === u.place!.itemId);

export const unitsAt = (d: LayoutData, itemId: string, level?: number) =>
  d.units.filter((u) => u.place && u.place.itemId === itemId && (level === undefined || u.place.level === level));

// ---------- 部屋・配置 ----------

/** 部屋に収まるように位置・サイズを寄せる */
export function fitItem(it: Item, cols: number, rows: number): Item {
  if (isWall(it)) {
    const edge = it.wall === 'top' || it.wall === 'bottom' ? cols : rows;
    const len = Math.max(1, Math.min(it.len, edge));
    return { ...it, len, pos: clamp(it.pos, 0, edge - len) };
  }
  const w = Math.max(1, Math.min(it.w, cols));
  const h = Math.max(1, Math.min(it.h, rows));
  return { ...it, w, h, x: clamp(it.x, 0, cols - w), y: clamp(it.y, 0, rows - h) };
}

export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export function resizeRoom(d: LayoutData, cols: number, rows: number): LayoutData {
  cols = clamp(Math.round(cols), 4, 200);
  rows = clamp(Math.round(rows), 4, 200);
  return { ...d, room: { cols, rows }, items: d.items.map((i) => fitItem(i, cols, rows)) };
}

export function updateItem(d: LayoutData, id: string, patch: Partial<BoxItem> | Partial<WallItem>): LayoutData {
  return { ...d, items: d.items.map((i) => (i.id === id ? fitItem({ ...i, ...patch } as Item, d.room.cols, d.room.rows) : i)) };
}

export function rotateItem(d: LayoutData, id: string): LayoutData {
  const it = d.items.find((i) => i.id === id);
  if (!it || isWall(it)) return d;
  return updateItem(d, id, { w: it.h, h: it.w });
}

/** 新しいラックの名前（空いているアルファベット → R1, R2...） */
export function nextRackId(d: LayoutData): string {
  const used = new Set(d.items.map((i) => i.id));
  const letter = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find((c) => !used.has(c));
  if (letter) return letter;
  let n = 1;
  while (used.has('R' + n)) n++;
  return 'R' + n;
}

export type NewItemKind = 'rack' | 'desk' | 'pillar' | 'door' | 'window';

/** 部屋の中央に追加する */
export function addItem(d: LayoutData, kind: NewItemKind): { data: LayoutData; item: Item } {
  const { cols, rows } = d.room;
  let item: Item;
  if (kind === 'door' || kind === 'window') {
    const wall = kind === 'door' ? 'bottom' : 'top';
    const len = 3;
    item = { id: uid(kind), kind, name: kind === 'door' ? '入口' : '窓', wall, len, pos: Math.max(0, Math.floor(cols / 2 - len / 2)) };
  } else {
    const size = kind === 'rack' ? [4, 7] : kind === 'desk' ? [4, 2] : [1, 1];
    const id = kind === 'rack' ? nextRackId(d) : uid(kind);
    const name = kind === 'rack' ? 'ラック' + id : kind === 'desk' ? '机' : '柱';
    item = { id, kind, name, w: size[0], h: size[1], x: Math.max(0, Math.floor((cols - size[0]) / 2)), y: Math.max(0, Math.floor((rows - size[1]) / 2)) };
  }
  item = fitItem(item, cols, rows);
  return { data: { ...d, items: [...d.items, item] }, item };
}

/** 削除。中の機器は仮置きへ */
export function removeItem(d: LayoutData, id: string): { data: LayoutData; moved: number } {
  let moved = 0;
  const units = d.units.map((u) => {
    if (u.place?.itemId === id) {
      moved++;
      return { ...u, place: null, prev: null };
    }
    return u.prev?.itemId === id ? { ...u, prev: null } : u;
  });
  return { data: { ...d, items: d.items.filter((i) => i.id !== id), units }, moved };
}

/** 選択中のラックを複製（中身は複製しない） */
export function duplicateItem(d: LayoutData, id: string): { data: LayoutData; item: Item } | null {
  const it = d.items.find((i) => i.id === id);
  if (!it) return null;
  let item: Item;
  if (isWall(it)) item = { ...it, id: uid(it.kind), pos: it.pos + it.len };
  else if (it.kind === 'rack') {
    const nid = nextRackId(d);
    item = { ...it, id: nid, name: 'ラック' + nid, x: it.x + 1, y: it.y + 1 };
  } else item = { ...it, id: uid(it.kind), x: it.x + 1, y: it.y + 1 };
  item = fitItem(item, d.room.cols, d.room.rows);
  return { data: { ...d, items: [...d.items, item] }, item };
}

// ---------- 機種・機器 ----------

export function addModel(d: LayoutData, m: Omit<Model, 'id'>): { data: LayoutData; model: Model } {
  const model: Model = { ...m, id: uid('m') };
  return { data: { ...d, models: [...d.models, model] }, model };
}

export function updateModel(d: LayoutData, id: string, patch: Partial<Model>): LayoutData {
  return { ...d, models: d.models.map((m) => (m.id === id ? { ...m, ...patch, id } : m)) };
}

export function addUnit(d: LayoutData, modelId: string, place: Place | null): { data: LayoutData; unit: Unit } {
  const unit: Unit = { id: uid('u'), modelId, place, prev: null, status: 'ok', memo: '' };
  return { data: { ...d, units: [...d.units, unit] }, unit };
}

export function moveUnit(d: LayoutData, unitId: string, to: Place | null): LayoutData {
  return {
    ...d,
    units: d.units.map((u) => {
      if (u.id !== unitId) return u;
      // 仮置きへ移すときは元の場所を覚えておく
      const prev = to === null && u.place && !isOnTray(d, u) ? u.place : to === null ? u.prev : null;
      return { ...u, place: to, prev };
    }),
  };
}

export function updateUnit(d: LayoutData, unitId: string, patch: Partial<Unit>): LayoutData {
  return { ...d, units: d.units.map((u) => (u.id === unitId ? { ...u, ...patch, id: u.id } : u)) };
}

/** 1台削除。最後の1台なら機種も消す。接続も外す */
export function removeUnit(d: LayoutData, unitId: string): LayoutData {
  const u = d.units.find((x) => x.id === unitId);
  if (!u) return d;
  const units = d.units.filter((x) => x.id !== unitId);
  const stillUsed = units.some((x) => x.modelId === u.modelId);
  return {
    ...d,
    units,
    models: stillUsed ? d.models : d.models.filter((m) => m.id !== u.modelId),
    connections: d.connections.filter((c) => c.a !== unitId && c.b !== unitId),
  };
}

// ---------- 機器同士の接続 ----------

export const unitCat = (d: LayoutData, unitId: string): string | undefined => {
  const u = d.units.find((x) => x.id === unitId);
  return u && d.models.find((m) => m.id === u.modelId)?.cat;
};

/** その機器の接続先の一覧 */
export function connectionsOf(d: LayoutData, unitId: string): { conn: Connection; partnerId: string }[] {
  return d.connections
    .filter((c) => c.a === unitId || c.b === unitId)
    .map((c) => ({ conn: c, partnerId: c.a === unitId ? c.b : c.a }));
}

/**
 * 接続する。1台につき「相手の区分ごとに1台」まで。
 * 例：セルフ外設機Aを釣銭機Xにつなぐと、Aが前につながっていた釣銭機と、Xが前につながっていたセルフ外設機との接続は外れる（付け替え）
 */
export function connectUnits(d: LayoutData, a: string, b: string): { data: LayoutData; removed: Connection[] } {
  if (a === b || !d.units.some((u) => u.id === a) || !d.units.some((u) => u.id === b)) return { data: d, removed: [] };
  if (d.connections.some((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a))) return { data: d, removed: [] };
  const catA = unitCat(d, a), catB = unitCat(d, b);
  const clashes = (c: Connection) => {
    for (const [me, otherCat] of [[a, catB], [b, catA]] as const) {
      if (c.a !== me && c.b !== me) continue;
      const partner = c.a === me ? c.b : c.a;
      if (unitCat(d, partner) === otherCat) return true;
    }
    return false;
  };
  const removed = d.connections.filter(clashes);
  const conn: Connection = { id: uid('k'), a, b, since: new Date().toISOString() };
  return { data: { ...d, connections: [...d.connections.filter((c) => !clashes(c)), conn] }, removed };
}

export const disconnect = (d: LayoutData, connId: string): LayoutData => ({ ...d, connections: d.connections.filter((c) => c.id !== connId) });

/** 機器の表示名（同じ機種が複数台あるときは置き場所を付ける） */
export function unitLabel(d: LayoutData, unitId: string, withPlace = true): string {
  const u = d.units.find((x) => x.id === unitId);
  const m = u && d.models.find((x) => x.id === u.modelId);
  if (!u || !m) return '（削除された機器）';
  return withPlace ? `${m.name}（${placeName(d, isOnTray(d, u) ? null : u.place)}）` : m.name;
}

/** 略称の自動生成（空欄のとき） */
export const autoShort = (name: string) => name.replace(/\s/g, '').slice(0, 4);

/** 写真IDをすべて集める（書き出し用） */
export function photoIdsIn(datas: LayoutData[]): Set<string> {
  const s = new Set<string>();
  datas.forEach((d) => d.models.forEach((m) => m.photoIds.forEach((p) => s.add(p))));
  return s;
}

// ---------- 区分 ----------

/** 古いデータ（区分を持っていない版）に、最初の区分を補う */
export function normalizeData(d: LayoutData): LayoutData {
  const cats = Array.isArray(d.categories) && d.categories.length ? d.categories : DEFAULT_CATEGORIES.map((c) => ({ ...c }));
  const conns = Array.isArray(d.connections) ? d.connections : [];
  return cats === d.categories && conns === d.connections ? d : { ...d, categories: cats, connections: conns };
}

export const categoryUseCount = (d: LayoutData, id: string) => d.models.filter((m) => m.cat === id).length;

export function addCategory(d: LayoutData, c: Omit<CategoryDef, 'id'>): { data: LayoutData; category: CategoryDef } {
  const category: CategoryDef = { ...c, id: uid('c') };
  return { data: { ...d, categories: [...d.categories, category] }, category };
}

export function updateCategory(d: LayoutData, id: string, patch: Partial<Omit<CategoryDef, 'id'>>): LayoutData {
  return { ...d, categories: d.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
}

/** 並べ替え（dir: -1 で上へ、+1 で下へ） */
export function moveCategory(d: LayoutData, id: string, dir: -1 | 1): LayoutData {
  const i = d.categories.findIndex((c) => c.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= d.categories.length) return d;
  const cats = [...d.categories];
  [cats[i], cats[j]] = [cats[j], cats[i]];
  return { ...d, categories: cats };
}

/** 削除。使っている機種は reassignTo の区分へ付け替える（最後の1つは消せない） */
export function removeCategory(d: LayoutData, id: string, reassignTo: string | null): LayoutData {
  if (d.categories.length <= 1) return d;
  const used = categoryUseCount(d, id) > 0;
  if (used && (!reassignTo || reassignTo === id || !d.categories.some((c) => c.id === reassignTo))) return d;
  return {
    ...d,
    categories: d.categories.filter((c) => c.id !== id),
    models: used ? d.models.map((m) => (m.cat === id ? { ...m, cat: reassignTo! } : m)) : d.models,
  };
}

/** 読み込んだデータの最低限のチェック */
export function isLayoutData(x: unknown): x is LayoutData {
  const d = x as LayoutData;
  return !!d && typeof d === 'object' && !!d.room && Array.isArray(d.items) && Array.isArray(d.models) && Array.isArray(d.units)
    && Number.isFinite(d.room.cols) && Number.isFinite(d.room.rows);
}
