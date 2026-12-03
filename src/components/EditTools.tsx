import { CELL_M, WALL_JP, toCells, toM } from '../lib/constants';
import * as ops from '../lib/ops';
import { KEY } from '../lib/keys';
import type { Item, LayoutData } from '../lib/types';
import { isWall } from '../lib/types';
import { CommitInput } from './ui';

type Apply = (d: LayoutData, text: string) => void;

/** 左のメニュー：追加できるもの */
export function Palette({ data, onApply, onSelect, onNewDevice }: {
  data: LayoutData; onApply: Apply; onSelect: (id: string) => void; onNewDevice: () => void;
}) {
  const add = (kind: ops.NewItemKind) => {
    const r = ops.addItem(data, kind);
    onApply(r.data, `${r.item.name} を追加`);
    onSelect(r.item.id);
  };
  return (
    <nav className="card palette" aria-label="追加できるもの">
      <div className="group">置き場所を追加</div>
      <button className="btn" onClick={() => add('rack')}><span className="sym"><span style={{ width: 22, height: 12, border: '1.5px solid #1C2321', borderRadius: 2 }} /></span>3段ラック</button>
      <button className="btn" onClick={() => add('desk')}><span className="sym"><span style={{ width: 22, height: 14, border: '1.5px dashed #6B7672', borderRadius: 2 }} /></span>机・台</button>
      <button className="btn" onClick={() => add('pillar')}><span className="sym"><span style={{ width: 14, height: 14, background: '#1C2321' }} /></span>柱・障害物</button>
      <div className="group">壁につけるもの</div>
      <button className="btn" onClick={() => add('door')}>
        <span className="sym"><svg width="22" height="16" viewBox="0 0 22 16" fill="none" stroke="#1C2321" strokeWidth="1.5" aria-hidden="true"><path d="M1 15h4M17 15h4M5 15V3a12 12 0 0 1 12 12" /></svg></span>入口・ドア
      </button>
      <button className="btn" onClick={() => add('window')}>
        <span className="sym"><svg width="22" height="16" viewBox="0 0 22 16" fill="none" stroke="#1C2321" strokeWidth="1.5" aria-hidden="true"><path d="M1 8h4M17 8h4" /><rect x="5" y="6" width="12" height="4" fill="#BFDBFE" /></svg></span>窓
      </button>
      <div className="group">機器</div>
      <button className="btn" style={{ borderColor: '#1C2321', fontWeight: 700 }} onClick={onNewDevice}>＋ 新しい機器</button>
      <div className="note" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
        追加したものは部屋の中央に出ます。<br />ドラッグ：移動<br />四隅の■：サイズ変更<br />ダブルクリック：名前<br />R：90°回転<br />{KEY.del}：削除<br />{KEY.copy} / {KEY.paste}：コピー・貼り付け（中身ごと）<br />{KEY.dup}：中身ごと複製<br />{KEY.undo}：元に戻す<br />{KEY.redo}：やり直す
      </div>
    </nav>
  );
}

/** 部屋のサイズと表示倍率 */
export function RoomBar({ data, editable, zoom, setZoom, onApply }: {
  data: LayoutData; editable: boolean; zoom: number; setZoom: (z: number) => void; onApply: Apply;
}) {
  const { cols, rows } = data.room;
  const setRoom = (w: number, h: number) => {
    if (!Number.isFinite(w) || !Number.isFinite(h)) return;
    const d = ops.resizeRoom(data, w, h);
    if (d.room.cols !== cols || d.room.rows !== rows) onApply(d, `部屋のサイズを ${toM(d.room.cols)}×${toM(d.room.rows)}m に変更`);
  };
  return (
    <div className="bar roombar">
      <b style={{ fontSize: 14 }}>部屋</b>
      {editable ? (
        <>
          <label className="inline-field">幅<CommitInput className="input mono num" type="number" step={CELL_M} min={2} value={toM(cols)} onCommit={(v) => setRoom(toCells(parseFloat(v)), rows)} />m</label>
          <span className="muted">×</span>
          <label className="inline-field">奥行<CommitInput className="input mono num" type="number" step={CELL_M} min={2} value={toM(rows)} onCommit={(v) => setRoom(cols, toCells(parseFloat(v)))} />m</label>
          <span className="small muted">1マス＝50cm</span>
        </>
      ) : (
        <span className="small muted mono">{toM(cols)}m × {toM(rows)}m</span>
      )}
      <span style={{ flex: 1 }} />
      <span className="small muted">表示</span>
      <button className="btn icon" aria-label="縮小" onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}>−</button>
      <span className="mono small" style={{ width: 44, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
      <button className="btn icon" aria-label="拡大" onClick={() => setZoom(Math.min(4, zoom + 0.25))}>＋</button>
    </div>
  );
}

/** 選択中のもの（名前・サイズ・回転・複製・削除） */
export function ItemToolbar({ data, item, onApply, focusName, onDelete, onDuplicate, onCopy, onPaste, canPaste, keys }: {
  data: LayoutData; item: Item | undefined; onApply: Apply; focusName?: number;
  onDelete: () => void; onDuplicate: (withContents: boolean) => void; onCopy: () => void; onPaste: () => void; canPaste: boolean;
  keys: { copy: string; paste: string; dup: string; del: string };
}) {
  if (!item) {
    return (
      <div className="bar" style={{ minHeight: 36 }}>
        <span className="small muted">クリックで選択、ドラッグで移動、四隅の■でサイズ変更（50cm単位）。ダブルクリックで名前を変更。入口・窓は壁に沿って動き、別の壁にも移せます。</span>
        {canPaste && <button className="btn" onClick={onPaste} title={`貼り付け（${keys.paste}）`}>貼り付け</button>}
      </div>
    );
  }
  const hasLevels = ops.levelsOf(item) > 0;
  const count = ops.unitsAt(data, item.id).length;
  const dupName = data.items.some((i) => i.id !== item.id && i.name === item.name);
  const rename = (v: string) => { const n = v.trim(); if (n && n !== item.name) onApply(ops.updateItem(data, item.id, { name: n }), `${item.name} を「${n}」に名前変更`); };
  return (
    <div className="bar" style={{ minHeight: 36 }}>
      <label className="inline-field">名前<CommitInput key={item.id + 'n'} value={item.name} onCommit={rename} width={130} focusToken={focusName} /></label>
      {dupName && <span className="small" style={{ color: '#92400E' }}>同じ名前がほかにもあります</span>}
      {!isWall(item) && ops.overlappingIds(data).has(item.id) && <span className="small" style={{ color: 'var(--danger)', fontWeight: 700 }}>ほかと重なっています</span>}
      {isWall(item) ? (
        <>
          <label className="inline-field">幅<CommitInput key={item.id + 'l'} className="input mono num" type="number" step={CELL_M} min={0.5} value={toM(item.len)}
            onCommit={(v) => onApply(ops.updateItem(data, item.id, { len: Math.max(1, toCells(parseFloat(v) || 0)) }), `${item.name} の幅を変更`)} />m</label>
          <span className="small muted">{WALL_JP[item.wall]}（ドラッグで別の壁へ）</span>
        </>
      ) : (
        <>
          <label className="inline-field">幅<CommitInput key={item.id + 'w'} className="input mono num" type="number" step={CELL_M} min={0.5} value={toM(item.w)}
            onCommit={(v) => onApply(ops.updateItem(data, item.id, { w: Math.max(1, toCells(parseFloat(v) || 0)) }), `${item.name} のサイズを変更`)} />m</label>
          <label className="inline-field">奥行<CommitInput key={item.id + 'h'} className="input mono num" type="number" step={CELL_M} min={0.5} value={toM(item.h)}
            onCommit={(v) => onApply(ops.updateItem(data, item.id, { h: Math.max(1, toCells(parseFloat(v) || 0)) }), `${item.name} のサイズを変更`)} />m</label>
          <button className="btn" onClick={() => onApply(ops.rotateItem(data, item.id), `${item.name} を90°回転`)}>90°回転</button>
        </>
      )}
      {hasLevels ? (
        <>
          <button className="btn" onClick={() => onDuplicate(true)} title={`置いてある機器${count}台も一緒に複製（${keys.dup}）`}>中身ごと複製</button>
          <button className="btn" onClick={() => onDuplicate(false)} title="空のラックとして複製">{item.kind === 'rack' ? 'ラックだけ複製' : '形だけ複製'}</button>
        </>
      ) : (
        <button className="btn" onClick={() => onDuplicate(false)}>複製</button>
      )}
      <button className="btn" onClick={onCopy} title={`コピー（${keys.copy}）。あとで ${keys.paste} で貼り付け`}>コピー</button>
      {canPaste && <button className="btn" onClick={onPaste} title={`貼り付け（${keys.paste}）`}>貼り付け</button>}
      <button className="btn danger" onClick={onDelete} title={`削除（${keys.del}）`}>削除</button>
    </div>
  );
}
