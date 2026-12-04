import { describe, expect, it } from 'vitest';
import { initialData } from './constants';
import { photoDataUrlToBlob, sanitizeData, sanitizeSaved } from './sanitize';

describe('読み込みデータの検査・修復', () => {
  it('正しいデータはそのまま', () => {
    const d = initialData();
    expect(sanitizeData(d)).toEqual(d);
  });

  it('形のおかしい項目を直す・取り除く', () => {
    const d = sanitizeData({
      room: { cols: 'x', rows: 1e9 },
      categories: [{ id: 'pos', label: 123, initial: '', color: 'url(https://evil/x.png)' }, { id: 'pos', label: 'dup' }, null],
      items: [
        { id: 'A', kind: 'rack', name: 999, x: 'abc', y: null, w: -5, h: 1e9 },
        { id: 'evil"]', kind: 'rack', x: 0, y: 0, w: 1, h: 1 },
        { id: 'Z', kind: 'unknown' },
        { id: 'D1', kind: 'door', wall: 'ceiling', pos: 500, len: 3 },
      ],
      models: [{ id: 'm1', name: null, short: null, cat: 'nope', photoIds: ['p1', 'https://evil', 5] }, { id: 'm2', name: 'OK' }],
      units: [
        { id: 'u1', modelId: 'm1', place: { itemId: 'A', level: 99 }, status: 'weird' },
        { id: 'u2', modelId: 'missing' },
        { id: 'u3', modelId: 'm2', place: { itemId: 'A', level: 1 }, status: 'broken', memo: 7 },
      ],
      connections: [{ id: 'k1', a: 'u1', b: 'u3', since: 'bad' }, { id: 'k2', a: 'u3', b: 'u1' }, { id: 'k3', a: 'u1', b: 'u2' }],
    });
    expect(d.room).toEqual({ cols: 40, rows: 200 });
    expect(d.categories).toHaveLength(1);
    expect(d.categories[0]).toMatchObject({ id: 'pos', label: '名称未設定', color: '#6B7672' });
    expect(d.items.map((i) => i.id)).toEqual(['A', 'D1']);
    const a = d.items[0] as { x: number; y: number; w: number; h: number; name: string };
    expect(a).toMatchObject({ name: 'ラックA', x: 0, y: 0, w: 1 });
    expect(a.h).toBeLessThanOrEqual(200);
    expect(d.items[1]).toMatchObject({ wall: 'bottom' });
    expect(d.models[0]).toMatchObject({ name: '名称未設定', cat: 'pos', photoIds: ['p1'] });
    expect(d.units.map((u) => u.id)).toEqual(['u1', 'u3']); // 機種がない u2 は除く
    expect(d.units[0]).toMatchObject({ place: null, status: 'ok' }); // 存在しない段は仮置き
    expect(d.units[1]).toMatchObject({ place: { itemId: 'A', level: 1 }, status: 'broken', memo: '' });
    expect(d.connections.map((c) => c.id)).toEqual(['k1']); // 重複・存在しない機器を除く
  });

  it('データでないものを渡されても止まらない', () => {
    for (const x of [null, 1, 'x', [], { data: 'x' }]) {
      const s = sanitizeSaved(x);
      expect(s.data.items).toEqual([]);
      expect(s.data.categories.length).toBeGreaterThan(0);
    }
  });

  it('長すぎる文字は切る・制御文字は除く', () => {
    const d = sanitizeData({ ...initialData(), models: [{ id: 'm', name: 'a'.repeat(500) + '\u0000\u0007', short: 'x'.repeat(50) }] });
    expect(d.models[0].name.length).toBe(60);
    expect(d.models[0].short.length).toBe(8);
  });
});

describe('写真の読み込み', () => {
  it('画像の dataURL だけを受け付ける（URLは受け付けない）', () => {
    expect(photoDataUrlToBlob('data:image/jpeg;base64,/9j/4AAQ')).not.toBeNull();
    expect(photoDataUrlToBlob('https://example.com/a.jpg')).toBeNull();
    expect(photoDataUrlToBlob('data:text/html;base64,PHNjcmlwdD4=')).toBeNull();
    expect(photoDataUrlToBlob('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
    expect(photoDataUrlToBlob(42)).toBeNull();
  });
});
