import { useEffect, useState } from 'react';
import { PRESET_COLORS, deriveColors } from '../lib/colors';
import * as ops from '../lib/ops';
import type { CategoryDef, LayoutData } from '../lib/types';
import { CommitInput } from './ui';

type Apply = (d: LayoutData, text: string) => void;

/** 区分の追加・変更・並べ替え・削除 */
export function CategoryDialog({ data, onApply, onClose }: { data: LayoutData; onApply: Apply; onClose: () => void }) {
  const [deleting, setDeleting] = useState<string | null>(null);
  const [reassign, setReassign] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const cats = data.categories;
  const add = () => {
    const used = new Set(cats.map((c) => c.color.toUpperCase()));
    const color = PRESET_COLORS.find((c) => !used.has(c)) ?? PRESET_COLORS[0];
    const r = ops.addCategory(data, { label: '新しい区分', initial: '新', color });
    onApply(r.data, '区分「新しい区分」を追加');
  };
  const upd = (c: CategoryDef, patch: Partial<CategoryDef>, what: string) => onApply(ops.updateCategory(data, c.id, patch), `区分「${c.label}」の${what}を変更`);

  const startDelete = (c: CategoryDef) => {
    const count = ops.categoryUseCount(data, c.id);
    if (count === 0) {
      if (window.confirm(`区分「${c.label}」を削除しますか？`)) onApply(ops.removeCategory(data, c.id, null), `区分「${c.label}」を削除`);
      return;
    }
    setDeleting(c.id);
    setReassign(cats.find((x) => x.id !== c.id)?.id ?? '');
  };

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="区分の編集" style={{ maxWidth: 760 }}>
        <div className="dialog-head"><h2>区分の編集</h2><button className="btn ghost icon" aria-label="閉じる" onClick={onClose}>×</button></div>
        <div className="dialog-body">
          <div className="note">名前・頭文字・色を変えると、平面図と一覧にすぐ反映されます。ラベルの背景色と文字色は、選んだ色から読みやすい組み合わせを自動で作ります。変更は「元に戻す」で取り消せます。</div>
          <div className="cat-table">
            <div className="cat-row cat-headrow small muted">
              <span>見え方</span><span>名前</span><span>頭文字</span><span>色</span><span>機種数</span><span />
            </div>
            {cats.map((c, i) => {
              const col = deriveColors(c.color);
              const count = ops.categoryUseCount(data, c.id);
              return (
                <div key={c.id}>
                  <div className="cat-row">
                    <span className="cat-preview">
                      <span className="tagchip" style={{ background: col.bg, color: col.fg }}>{c.label}</span>
                      <span className="chip ini" style={{ background: col.solid, color: col.onSolid }}>{c.initial}</span>
                    </span>
                    <CommitInput key={c.id + c.label} value={c.label} ariaLabel="区分の名前" onCommit={(v) => { const n = v.trim(); if (n) upd(c, { label: n }, '名前'); }} />
                    <CommitInput key={c.id + c.initial} value={c.initial} ariaLabel="頭文字" width={56} onCommit={(v) => { const n = Array.from(v.trim()).slice(0, 2).join(''); if (n) upd(c, { initial: n }, '頭文字'); }} />
                    <ColorField value={c.color} onCommit={(v) => upd(c, { color: v }, '色')} />
                    <span className="mono small" style={{ textAlign: 'center' }}>{count}</span>
                    <span className="cat-actions">
                      <button className="btn icon" aria-label="上へ" disabled={i === 0} onClick={() => onApply(ops.moveCategory(data, c.id, -1), `区分「${c.label}」の順番を変更`)}>↑</button>
                      <button className="btn icon" aria-label="下へ" disabled={i === cats.length - 1} onClick={() => onApply(ops.moveCategory(data, c.id, 1), `区分「${c.label}」の順番を変更`)}>↓</button>
                      <button className="btn icon danger" aria-label={`${c.label} を削除`} disabled={cats.length <= 1} onClick={() => startDelete(c)}>×</button>
                    </span>
                  </div>
                  {deleting === c.id && (
                    <div className="warn bar" style={{ margin: '4px 0 8px' }}>
                      <span>「{c.label}」は{count}機種で使われています。削除する前に付け替える区分：</span>
                      <select className="select" value={reassign} onChange={(e) => setReassign(e.target.value)}>
                        {cats.filter((x) => x.id !== c.id).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                      </select>
                      <button className="btn danger" onClick={() => {
                        const to = cats.find((x) => x.id === reassign);
                        onApply(ops.removeCategory(data, c.id, reassign), `区分「${c.label}」を削除（${count}機種を「${to?.label ?? ''}」へ）`);
                        setDeleting(null);
                      }}>付け替えて削除</button>
                      <button className="btn" onClick={() => setDeleting(null)}>やめる</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div><button className="btn lg" onClick={add}>＋ 区分を追加</button></div>
        </div>
      </div>
    </div>
  );
}

/** 色の選択：候補の色＋自由に選べるカラーピッカー（ピッカーは閉じたときに確定） */
function ColorField({ value, onCommit }: { value: string; onCommit: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <span className="color-field">
      <button className="swatch-btn" aria-label={`色を選ぶ（今は ${value}）`} aria-expanded={open} style={{ background: deriveColors(value).solid }} onClick={() => setOpen(!open)} />
      {open && (
        <span className="swatch-pop">
          {PRESET_COLORS.map((c) => (
            <button key={c} className={'swatch' + (c.toUpperCase() === value.toUpperCase() ? ' on' : '')} style={{ background: c }} aria-label={c}
              onClick={() => { onCommit(c); setOpen(false); }} />
          ))}
          <label className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
            その他の色
            <input type="color" value={draft} onChange={(e) => setDraft(e.target.value)}
              onBlur={() => { if (draft.toUpperCase() !== value.toUpperCase()) onCommit(draft.toUpperCase()); }} />
          </label>
          {draft.toUpperCase() !== value.toUpperCase() && (
            <button className="btn primary" style={{ height: 30 }} onClick={() => { onCommit(draft.toUpperCase()); setOpen(false); }}>この色にする</button>
          )}
        </span>
      )}
    </span>
  );
}
