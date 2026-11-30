import type { Category, LayoutData, UnitStatus, WallSide } from './types';

/** 1マスの長さ（m） */
export const CELL_M = 0.5;
export const toM = (cells: number) => (cells * CELL_M).toFixed(1);
export const toCells = (m: number) => Math.round(m / CELL_M);

export const CATEGORIES: { key: Category; label: string; initial: string; bg: string; fg: string; solid: string }[] = [
  { key: 'pos', label: 'POS', initial: 'P', bg: '#DCE7FD', fg: '#1E40AF', solid: '#2563EB' },
  { key: 'chg', label: '釣銭機', initial: '釣', bg: '#FBE3C4', fg: '#7C2D12', solid: '#D97706' },
  { key: 'self', label: 'セルフ外設機', initial: 'セ', bg: '#CDEEE1', fg: '#065F46', solid: '#059669' },
  { key: 'full', label: 'フル外設機', initial: 'フ', bg: '#E6DBFC', fg: '#5B21B6', solid: '#7C3AED' },
  { key: 'other', label: 'その他', initial: '他', bg: '#E4E7E2', fg: '#3D4643', solid: '#6B7672' },
];
export const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.key, c])) as Record<Category, (typeof CATEGORIES)[number]>;

export const STATUSES: { key: UnitStatus; label: string; color: string }[] = [
  { key: 'ok', label: '使用可', color: '#3D4643' },
  { key: 'testing', label: '検証中', color: '#1D4ED8' },
  { key: 'broken', label: '故障・使用不可', color: '#B42318' },
  { key: 'lent', label: '貸出中', color: '#92400E' },
];
export const STATUS = Object.fromEntries(STATUSES.map((s) => [s.key, s])) as Record<UnitStatus, (typeof STATUSES)[number]>;

export const RACK_LEVELS = ['上段', '中段', '下段'];
export const RACK_KEYS = ['上', '中', '下'];
export const WALL_JP: Record<WallSide, string> = { top: '奥の壁', bottom: '手前の壁', left: '左の壁', right: '右の壁' };

/** 最初に開いたときの間取り（20m×20m、ラックと作業机、入口2か所） */
export function initialData(): LayoutData {
  const R = (id: string, x: number, y: number, w: number, h: number) =>
    ({ id, kind: 'rack' as const, name: 'ラック' + id, x, y, w, h });
  return {
    room: { cols: 40, rows: 40 },
    items: [
      R('A', 0, 0, 7, 3), R('U', 11, 0, 7, 4), R('T', 18, 0, 8, 4), R('S', 26, 0, 6, 4), R('B', 32, 0, 8, 4),
      R('W', 36, 4, 4, 9), R('X', 36, 13, 4, 7), R('R', 36, 20, 4, 7), R('E', 36, 27, 4, 8),
      R('R32', 13, 8, 4, 7), R('R33', 17, 8, 4, 7), R('Y', 25, 8, 4, 7), R('V', 29, 8, 4, 7),
      R('R31', 13, 15, 4, 7), R('Z', 17, 15, 4, 7), R('F', 25, 15, 4, 7), R('D', 29, 15, 4, 7),
      R('H', 0, 10, 4, 8), R('I', 0, 18, 4, 8), R('K', 0, 26, 4, 7), R('J', 0, 33, 4, 7),
      R('N', 11, 26, 4, 7), R('O', 15, 26, 4, 7), R('L', 11, 33, 4, 7), R('M', 15, 33, 4, 7),
      R('P', 25, 26, 4, 7), R('G', 29, 26, 4, 7), R('Q', 25, 33, 4, 7), R('C', 29, 33, 4, 7),
      { id: 'desk1', kind: 'desk', name: '作業机', x: 5, y: 10, w: 6, h: 9 },
      { id: 'door1', kind: 'door', name: '入口', wall: 'top', pos: 7, len: 4 },
      { id: 'door2', kind: 'door', name: '入口', wall: 'right', pos: 35, len: 3 },
    ],
    models: [],
    units: [],
  };
}
