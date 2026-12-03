import { describe, expect, it } from 'vitest';
import { initialData } from './constants';
import { fitShelf } from './fit';
import * as ops from './ops';
import { reducer, type StoreState } from './store';
import type { BoxItem, WallItem } from './types';

const base = () => initialData();

describe('部屋・配置', () => {
  it('部屋を縮めるとはみ出したラックが内側に寄る', () => {
    const d = ops.resizeRoom(base(), 20, 20);
    expect(d.room).toEqual({ cols: 20, rows: 20 });
    for (const it of d.items) {
      if ('x' in it) {
        expect(it.x + it.w).toBeLessThanOrEqual(20);
        expect(it.y + it.h).toBeLessThanOrEqual(20);
      } else {
        expect(it.pos + it.len).toBeLessThanOrEqual(20);
      }
    }
  });

  it('回転で幅と奥行が入れ替わる', () => {
    const d = ops.rotateItem(base(), 'A');
    const a = d.items.find((i) => i.id === 'A') as BoxItem;
    expect([a.w, a.h]).toEqual([3, 7]);
  });

  it('ラックを追加すると空いているアルファベット、なければR番号', () => {
    const { item } = ops.addItem(base(), 'rack');
    expect(item.id).toBe('R1');
    expect(item.name).toBe('ラックR1');
    const small = { ...base(), items: [] };
    expect(ops.addItem(small, 'rack').item.id).toBe('A');
  });

  it('入口は壁の範囲に収まる', () => {
    const d = ops.updateItem(base(), 'door2', { pos: 100 });
    const door = d.items.find((i) => i.id === 'door2') as WallItem;
    expect(door.pos + door.len).toBe(40);
  });
});

describe('機器', () => {
  it('登録・移動・仮置き・元の場所の記録', () => {
    let d = base();
    const r = ops.addModel(d, { name: 'POS 1号機', short: 'POS1', cat: 'pos', modelNo: '', maker: '', memo: '', photoIds: [] });
    d = r.data;
    const u = ops.addUnit(d, r.model.id, { itemId: 'A', level: 0 });
    d = u.data;
    expect(ops.unitsAt(d, 'A', 0)).toHaveLength(1);
    d = ops.moveUnit(d, u.unit.id, null);
    const moved = d.units[0];
    expect(moved.place).toBeNull();
    expect(moved.prev).toEqual({ itemId: 'A', level: 0 });
    expect(ops.placeName(d, moved.prev)).toBe('ラックA・上段');
    d = ops.moveUnit(d, u.unit.id, { itemId: 'B', level: 2 });
    expect(d.units[0].prev).toBeNull();
  });

  it('ラックを削除すると中の機器は仮置きへ', () => {
    let d = base();
    const r = ops.addModel(d, { name: 'X', short: 'X', cat: 'other', modelNo: '', maker: '', memo: '', photoIds: [] });
    d = ops.addUnit(r.data, r.model.id, { itemId: 'C', level: 1 }).data;
    const res = ops.removeItem(d, 'C');
    expect(res.moved).toBe(1);
    expect(ops.isOnTray(res.data, res.data.units[0])).toBe(true);
  });

  it('最後の1台を削除すると機種も消える', () => {
    let d = base();
    const r = ops.addModel(d, { name: 'X', short: 'X', cat: 'other', modelNo: '', maker: '', memo: '', photoIds: [] });
    const a = ops.addUnit(r.data, r.model.id, null);
    const b = ops.addUnit(a.data, r.model.id, null);
    d = ops.removeUnit(b.data, a.unit.id);
    expect(d.models).toHaveLength(1);
    d = ops.removeUnit(d, b.unit.id);
    expect(d.models).toHaveLength(0);
  });

  it('置き場所の選択肢にラック3段と机1段が並ぶ', () => {
    const opts = ops.placeOptions(base());
    expect(opts[0].key).toBe('tray');
    expect(opts.filter((o) => o.key.startsWith('A|'))).toHaveLength(3);
    expect(opts.filter((o) => o.key.startsWith('desk1|'))).toHaveLength(1);
  });
});

describe('段の表示の縮め方', () => {
  const names = ['POS1', 'POS2', '釣1', 'セA', 'フC'];
  it('広ければ略称', () => {
    expect(fitShelf(names, (s) => s, 300, 1).mode).toBe('text');
  });
  it('狭ければ頭文字', () => {
    const f = fitShelf(names, (s) => s, 80, 1);
    expect(f.mode).toBe('initial');
    expect(f.more).toBe(0);
  });
  it('もっと狭ければ +n', () => {
    const f = fitShelf(names, (s) => s, 40, 1);
    expect(f.more).toBeGreaterThan(0);
    expect(f.shown.length + f.more).toBe(5);
  });
});

describe('元に戻す・版', () => {
  const s0 = (): StoreState => ({ data: base(), past: [], future: [], log: [], snapshots: [] });
  it('apply → undo → redo', () => {
    let s = s0();
    const d1 = ops.rotateItem(s.data, 'A');
    s = reducer(s, { type: 'apply', data: d1, text: '回転' });
    expect(s.past).toHaveLength(1);
    s = reducer(s, { type: 'undo' });
    expect((s.data.items.find((i) => i.id === 'A') as BoxItem).w).toBe(7);
    s = reducer(s, { type: 'redo' });
    expect((s.data.items.find((i) => i.id === 'A') as BoxItem).w).toBe(3);
  });
  it('版を保存して戻せる', () => {
    let s = reducer(s0(), { type: 'snapshotSave', name: '掃除前' });
    const id = s.snapshots[0].id;
    s = reducer(s, { type: 'apply', data: ops.removeItem(s.data, 'A').data, text: '削除' });
    expect(s.data.items.some((i) => i.id === 'A')).toBe(false);
    s = reducer(s, { type: 'snapshotRestore', id });
    expect(s.data.items.some((i) => i.id === 'A')).toBe(true);
  });
});

import { contrast, deriveColors, PRESET_COLORS } from './colors';

describe('区分', () => {
  const withModel = (cat: string) => ops.addModel(base(), { name: 'X', short: 'X', cat, modelNo: '', maker: '', memo: '', photoIds: [] }).data;

  it('追加・名前と色の変更・並べ替え', () => {
    let d = base();
    const r = ops.addCategory(d, { label: 'プリンタ', initial: 'プ', color: '#DB2777' });
    d = ops.updateCategory(r.data, r.category.id, { label: 'レシートプリンタ', color: '#0891B2' });
    const c = d.categories[d.categories.length - 1];
    expect([c.label, c.color]).toEqual(['レシートプリンタ', '#0891B2']);
    d = ops.moveCategory(d, c.id, -1);
    expect(d.categories[d.categories.length - 2].id).toBe(c.id);
  });

  it('使われている区分は付け替え先がないと削除できない', () => {
    const d = withModel('chg');
    expect(ops.removeCategory(d, 'chg', null)).toBe(d);
    const d2 = ops.removeCategory(d, 'chg', 'other');
    expect(d2.categories.some((c) => c.id === 'chg')).toBe(false);
    expect(d2.models[0].cat).toBe('other');
  });

  it('使われていない区分はそのまま削除できる・最後の1つは消せない', () => {
    let d = base();
    d = ops.removeCategory(d, 'full', null);
    expect(d.categories).toHaveLength(4);
    d = { ...d, categories: [d.categories[0]] };
    expect(ops.removeCategory(d, d.categories[0].id, null)).toBe(d);
  });

  it('区分を持たない古いデータには最初の区分を補う', () => {
    const old = { ...base(), categories: undefined } as unknown as ReturnType<typeof base>;
    expect(ops.normalizeData(old).categories.map((c) => c.id)).toEqual(['pos', 'chg', 'self', 'full', 'other']);
    let s: StoreState = { data: base(), past: [], future: [], log: [], snapshots: [] };
    s = reducer(s, { type: 'load', saved: { version: 1, data: old, log: [], snapshots: [] } });
    expect(s.data.categories).toHaveLength(5);
  });

  it('どの色でもラベル文字が読みやすい（コントラスト4.5以上）', () => {
    for (const c of [...PRESET_COLORS, '#FFFF00', '#000000', '#FFFFFF', '#88CCFF']) {
      const col = deriveColors(c);
      expect(contrast(col.fg, col.bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(col.onSolid, col.solid)).toBeGreaterThanOrEqual(1.9);
    }
  });
});

describe('機器の接続', () => {
  const setup = () => {
    let d = base();
    const add = (name: string, cat: string) => {
      const r = ops.addModel(d, { name, short: name, cat, modelNo: '', maker: '', memo: '', photoIds: [] });
      const u = ops.addUnit(r.data, r.model.id, { itemId: 'B', level: 0 });
      d = u.data;
      return u.unit.id;
    };
    const s1 = add('セルフA', 'self'), s2 = add('セルフB', 'self'), c1 = add('釣X', 'chg'), c2 = add('釣Y', 'chg'), p1 = add('POS1', 'pos');
    return { d: () => d, s1, s2, c1, c2, p1 };
  };

  it('つなぐと両方から接続先が見える', () => {
    const t = setup();
    const d = ops.connectUnits(t.d(), t.s1, t.c1);
    expect(ops.connectionsOf(d, t.s1).map((x) => x.partnerId)).toEqual([t.c1]);
    expect(ops.connectionsOf(d, t.c1).map((x) => x.partnerId)).toEqual([t.s1]);
  });

  it('同じ区分の相手にも何台でもつなげる（前の接続は残る）', () => {
    const t = setup();
    let d = ops.connectUnits(t.d(), t.c1, t.s1);
    d = ops.connectUnits(d, t.c1, t.s2);
    expect(ops.connectionsOf(d, t.c1).map((x) => x.partnerId).sort()).toEqual([t.s1, t.s2].sort());
    expect(ops.connectUnits(d, t.s1, t.c1)).toBe(d); // 同じ2台は増えない
  });

  it('つなぎ替え：1回の操作で相手を変える', () => {
    const t = setup();
    const d = ops.connectUnits(t.d(), t.s1, t.c1);
    const r = ops.reconnect(d, d.connections[0].id, t.s1, t.c2);
    expect(ops.connectionsOf(r, t.s1).map((x) => x.partnerId)).toEqual([t.c2]);
    expect(ops.connectionsOf(r, t.c1)).toHaveLength(0);
    expect(r.connections).toHaveLength(1);
  });

  it('違う区分の相手なら複数つなげる', () => {
    const t = setup();
    let d = ops.connectUnits(t.d(), t.s1, t.c1);
    d = ops.connectUnits(d, t.s1, t.p1);
    expect(ops.connectionsOf(d, t.s1)).toHaveLength(2);
  });

  it('機器を削除すると接続も消える・切断できる', () => {
    const t = setup();
    let d = ops.connectUnits(t.d(), t.s1, t.c1);
    const id = d.connections[0].id;
    expect(ops.disconnect(d, id).connections).toHaveLength(0);
    d = ops.removeUnit(d, t.c1);
    expect(d.connections).toHaveLength(0);
  });

  it('接続を持たない古いデータには空の一覧を補う', () => {
    const old = { ...base(), connections: undefined } as unknown as ReturnType<typeof base>;
    expect(ops.normalizeData(old).connections).toEqual([]);
  });
});

describe('ラックのコピー', () => {
  const withUnits = () => {
    let d = base();
    const r = ops.addModel(d, { name: 'POS1', short: 'POS1', cat: 'pos', modelNo: '', maker: '', memo: '', photoIds: [] });
    d = ops.addUnit(r.data, r.model.id, { itemId: 'A', level: 0 }).data;
    d = ops.addUnit(d, r.model.id, { itemId: 'A', level: 2 }).data;
    return d;
  };

  it('中身ごと複製すると、同じ機種の機器が同じ段に入る', () => {
    const d = withUnits();
    const r = ops.duplicateItem(d, 'A', true)!;
    expect(r.unitCount).toBe(2);
    expect(r.item.name).toBe('ラック' + r.item.id);
    expect(ops.unitsAt(r.data, r.item.id, 0)).toHaveLength(1);
    expect(ops.unitsAt(r.data, r.item.id, 2)).toHaveLength(1);
    expect(ops.unitsAt(r.data, 'A')).toHaveLength(2); // 元はそのまま
    expect(r.data.models).toHaveLength(1); // 機種は増えない
  });

  it('ラックだけ複製すると空', () => {
    const r = ops.duplicateItem(withUnits(), 'A', false)!;
    expect(r.unitCount).toBe(0);
  });

  it('名前を変えたラックは「〇〇 のコピー」', () => {
    const d = ops.updateItem(withUnits(), 'A', { name: 'POS検証棚' });
    expect(ops.duplicateItem(d, 'A', true)!.item.name).toBe('POS検証棚 のコピー');
  });

  it('元を消しても、コピーしておいたものは貼り付けられる', () => {
    let d = withUnits();
    const clip = ops.copyItem(d, 'A', true)!;
    d = ops.removeItem(d, 'A').data;
    const p1 = ops.pasteItem(d, clip, 1);
    const p2 = ops.pasteItem(p1.data, clip, 2);
    expect(p2.unitCount).toBe(2);
    expect(ops.overlappingIds(p2.data).size).toBe(0);
  });

  it('貼り付け・複製・追加は、ほかと重ならない空き場所に置く', () => {
    let d = withUnits();
    expect(ops.overlappingIds(d).size).toBe(0);
    for (let i = 0; i < 3; i++) d = ops.duplicateItem(d, 'A', true)!.data;
    d = ops.addItem(d, 'rack').data;
    d = ops.addItem(d, 'desk').data;
    expect(ops.overlappingIds(d).size).toBe(0);
  });

  it('重なりを見つける', () => {
    const d = ops.updateItem(base(), 'U', { x: 5, y: 0 }); // ラックA(0..7)と重なる
    expect([...ops.overlappingIds(d)].sort()).toEqual(['A', 'U']);
  });

  it('空き場所がなければ null', () => {
    const d = { ...base(), items: [{ id: 'x', kind: 'rack' as const, name: 'x', x: 0, y: 0, w: 40, h: 40 }] };
    expect(ops.findFreeSpot(d, 2, 2, 10, 10)).toBeNull();
  });
});

describe('元に戻す・やり直すの操作名', () => {
  it('戻す・やり直すときに何の操作かが分かる', () => {
    let s: StoreState = { data: base(), past: [], future: [], log: [], snapshots: [] };
    s = reducer(s, { type: 'apply', data: ops.rotateItem(s.data, 'A'), text: 'ラックA を90°回転' });
    expect(s.past[0].text).toBe('ラックA を90°回転');
    s = reducer(s, { type: 'undo' });
    expect(s.future[0].text).toBe('ラックA を90°回転');
    expect(s.log[0].text).toBe('元に戻した：ラックA を90°回転');
    s = reducer(s, { type: 'redo' });
    expect(s.log[0].text).toBe('やり直した：ラックA を90°回転');
  });
});
