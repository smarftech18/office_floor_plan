// ===== 読み込んだデータの検査と修復 =====
// 書き出しファイル・ブラウザの保存データ・保存した版は、壊れていたり細工されていたりする可能性がある。
// 画面を壊さないよう、すべての項目を「型・範囲・参照先」でチェックし、直せるものは直し、直せないものは取り除く。
import { DEFAULT_CATEGORIES } from './constants';
import { fitItem, levelsOf } from './ops';
import type { BoxItem, CategoryDef, Connection, Item, LayoutData, LogEntry, Model, Place, SavedState, Snapshot, Unit, UnitStatus, WallItem, WallSide } from './types';

/** 上限（これを超える分は切り捨てる） */
export const LIMITS = {
  items: 2000, models: 5000, units: 20000, connections: 20000, categories: 100, log: 300, snapshots: 200,
  name: 60, short: 8, initial: 2, text: 200, memo: 2000, photosPerModel: 30,
};

const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
const arr = (v: unknown, max: number): unknown[] => (Array.isArray(v) ? v.slice(0, max) : []);
/** 文字列なら制御文字を除いて長さを切る。文字列でなければ fallback */
const str = (v: unknown, max: number, fallback = ''): string => {
  if (typeof v !== 'string') return fallback;
  // eslint-disable-next-line no-control-regex
  return Array.from(v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')).slice(0, max).join('');
};
const int = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : fallback;
const id = (v: unknown): string | null => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : null);

export const isHexColor = (v: unknown): v is string => typeof v === 'string' && /^#[0-9A-Fa-f]{6}$/.test(v);
const isoDate = (v: unknown): string => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : new Date(0).toISOString());

const BOX_KINDS = new Set(['rack', 'desk', 'pillar']);
const WALL_KINDS = new Set(['door', 'window']);
const WALLS = new Set<WallSide>(['top', 'bottom', 'left', 'right']);
const STATUSES = new Set<UnitStatus>(['ok', 'testing', 'broken', 'lent']);

export function sanitizeData(raw: unknown): LayoutData {
  const d = obj(raw) ?? {};
  const room = obj(d.room) ?? {};
  const cols = int(room.cols, 4, 200, 40);
  const rows = int(room.rows, 4, 200, 40);

  // 区分
  const catIds = new Set<string>();
  const categories: CategoryDef[] = [];
  for (const r of arr(d.categories, LIMITS.categories)) {
    const c = obj(r); const cid = c && id(c.id);
    if (!c || !cid || catIds.has(cid)) continue;
    catIds.add(cid);
    const label = str(c.label, LIMITS.name).trim() || '名称未設定';
    categories.push({ id: cid, label, initial: str(c.initial, LIMITS.initial).trim() || Array.from(label)[0], color: isHexColor(c.color) ? c.color.toUpperCase() : '#6B7672' });
  }
  if (!categories.length) DEFAULT_CATEGORIES.forEach((c) => { categories.push({ ...c }); catIds.add(c.id); });

  // 配置
  const itemIds = new Set<string>();
  const items: Item[] = [];
  for (const r of arr(d.items, LIMITS.items)) {
    const it = obj(r); const iid = it && id(it.id);
    if (!it || !iid || itemIds.has(iid) || typeof it.kind !== 'string') continue;
    if (BOX_KINDS.has(it.kind)) {
      const kind = it.kind as BoxItem['kind'];
      const fallbackName = kind === 'rack' ? 'ラック' + iid : kind === 'desk' ? '机' : '柱';
      const box: BoxItem = { id: iid, kind, name: str(it.name, LIMITS.name).trim() || fallbackName, x: int(it.x, 0, cols, 0), y: int(it.y, 0, rows, 0), w: int(it.w, 1, cols, 1), h: int(it.h, 1, rows, 1) };
      items.push(fitItem(box, cols, rows));
    } else if (WALL_KINDS.has(it.kind)) {
      const kind = it.kind as WallItem['kind'];
      const wall = (typeof it.wall === 'string' && WALLS.has(it.wall as WallSide) ? it.wall : 'bottom') as WallSide;
      const w: WallItem = { id: iid, kind, name: str(it.name, LIMITS.name).trim() || (kind === 'door' ? '入口' : '窓'), wall, pos: int(it.pos, 0, 200, 0), len: int(it.len, 1, 200, 1) };
      items.push(fitItem(w, cols, rows));
    } else continue;
    itemIds.add(iid);
  }
  const itemById = new Map(items.map((i) => [i.id, i]));
  const place = (v: unknown): Place | null => {
    const p = obj(v); const pid = p && id(p.itemId);
    if (!p || !pid) return null;
    const it = itemById.get(pid);
    const L = levelsOf(it);
    if (!L) return null;
    const level = int(p.level, 0, L - 1, -1);
    return level < 0 || p.level !== level ? null : { itemId: pid, level };
  };

  // 機種
  const modelIds = new Set<string>();
  const models: Model[] = [];
  for (const r of arr(d.models, LIMITS.models)) {
    const m = obj(r); const mid = m && id(m.id);
    if (!m || !mid || modelIds.has(mid)) continue;
    modelIds.add(mid);
    const name = str(m.name, LIMITS.name).trim() || '名称未設定';
    models.push({
      id: mid,
      name,
      short: str(m.short, LIMITS.short).trim() || Array.from(name.replace(/\s/g, '')).slice(0, 4).join(''),
      cat: typeof m.cat === 'string' && catIds.has(m.cat) ? m.cat : categories[categories.length - 1].id,
      modelNo: str(m.modelNo, LIMITS.name),
      maker: str(m.maker, LIMITS.name),
      memo: str(m.memo, LIMITS.memo),
      photoIds: arr(m.photoIds, LIMITS.photosPerModel).map(id).filter((x): x is string => !!x),
    });
  }

  // 1台ごと（機種がないものは取り除く）
  const unitIds = new Set<string>();
  const units: Unit[] = [];
  for (const r of arr(d.units, LIMITS.units)) {
    const u = obj(r); const uid = u && id(u.id); const mid = u && id(u.modelId);
    if (!u || !uid || !mid || unitIds.has(uid) || !modelIds.has(mid)) continue;
    unitIds.add(uid);
    units.push({
      id: uid, modelId: mid, place: place(u.place), prev: place(u.prev),
      status: typeof u.status === 'string' && STATUSES.has(u.status as UnitStatus) ? (u.status as UnitStatus) : 'ok',
      memo: str(u.memo, LIMITS.memo),
    });
  }

  // 接続（両方の機器があるもの・重複なし）
  const pairs = new Set<string>();
  const connections: Connection[] = [];
  for (const r of arr(d.connections, LIMITS.connections)) {
    const c = obj(r); const cid = c && id(c.id); const a = c && id(c.a); const b = c && id(c.b);
    if (!c || !cid || !a || !b || a === b || !unitIds.has(a) || !unitIds.has(b)) continue;
    const key = [a, b].sort().join('|');
    if (pairs.has(key)) continue;
    pairs.add(key);
    connections.push({ id: cid, a, b, since: isoDate(c.since) });
  }

  return { room: { cols, rows }, categories, items, models, units, connections };
}

export function sanitizeSaved(raw: unknown): SavedState {
  const s = obj(raw) ?? {};
  const log: LogEntry[] = arr(s.log, LIMITS.log)
    .map(obj).filter((x): x is Record<string, unknown> => !!x)
    .map((l) => ({ at: isoDate(l.at), text: str(l.text, LIMITS.text) }));
  const snapshots: Snapshot[] = [];
  for (const r of arr(s.snapshots, LIMITS.snapshots)) {
    const sn = obj(r); const sid = sn && id(sn.id);
    if (!sn || !sid) continue;
    snapshots.push({ id: sid, name: str(sn.name, LIMITS.name).trim() || '名称未設定', at: isoDate(sn.at), data: sanitizeData(sn.data) });
  }
  return { version: 1, data: sanitizeData(s.data), log, snapshots };
}

// ---------- 写真 ----------

/** 1枚の写真の上限（読み込み時） */
export const MAX_PHOTO_BYTES = 15 * 1024 * 1024;
const PHOTO_RE = /^data:image\/(jpeg|png|webp|gif);base64,([A-Za-z0-9+/]+={0,2})$/;

/**
 * 書き出しファイルの写真（dataURL）を Blob に戻す。
 * 画像の dataURL 以外（http の URL など）は受け付けない＝外部へは一切接続しない。
 */
export function photoDataUrlToBlob(s: unknown): Blob | null {
  if (typeof s !== 'string' || s.length > MAX_PHOTO_BYTES * 1.4) return null;
  const m = PHOTO_RE.exec(s);
  if (!m) return null;
  try {
    const bin = atob(m[2]);
    if (bin.length > MAX_PHOTO_BYTES) return null;
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: 'image/' + m[1] });
  } catch {
    return null;
  }
}
