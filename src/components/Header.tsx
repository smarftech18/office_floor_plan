import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../lib/types';
import { SearchIcon, fmtTime } from './ui';

export function Header({ editing, setEditing, query, setQuery, canUndo, canRedo, undoTitle, redoTitle, onUndo, onRedo, onNewDevice, onExport, onImport, onSnapshots, onCategories, onConnections, onReset, saveError }: {
  editing: boolean; setEditing: (v: boolean) => void; query: string; setQuery: (v: string) => void;
  canUndo: boolean; canRedo: boolean; undoTitle: string; redoTitle: string; onUndo: () => void; onRedo: () => void; onNewDevice: () => void;
  onExport: () => void; onImport: (f: File) => void; onSnapshots: () => void; onCategories: () => void; onConnections: () => void; onReset: () => void; saveError: string | null;
}) {
  const [menu, setMenu] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setMenu(false); };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [menu]);

  return (
    <header className={'header' + (editing ? ' editing' : '')}>
      <div className="title">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="1" /><path d="M3 9h18M9 9v12" /></svg>
        {editing ? '配置を編集中' : '作業部屋マップ'}
      </div>
      <label className="search">
        <SearchIcon />
        <span className="sr-only">機器を検索</span>
        <input type="search" placeholder="機器名・型番・メモで検索" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {saveError && <span className="save-err">{saveError}</span>}
      <span className="spacer" />
      <button className="btn primary" onClick={onNewDevice}>＋ 新しい機器を登録</button>
      <button className="btn" onClick={onUndo} disabled={!canUndo} title={undoTitle} aria-label={undoTitle}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></svg>元に戻す
      </button>
      <button className="btn" onClick={onRedo} disabled={!canRedo} title={redoTitle} aria-label={redoTitle}>
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="m15 14 5-5-5-5" /><path d="M20 9H10a6 6 0 0 0 0 12h3" /></svg>やり直す
      </button>
      <button className="btn" style={editing ? { background: '#1C2321', color: '#fff', borderColor: '#1C2321', fontWeight: 700 } : undefined} onClick={() => setEditing(!editing)}>
        {editing ? '編集を終了' : '配置を編集'}
      </button>
      <div className="menu-wrap" ref={ref}>
        <button className="btn" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>データ ▾</button>
        {menu && (
          <div className="menu" role="menu">
            <button role="menuitem" onClick={() => { setMenu(false); onSnapshots(); }}>版の保存・復元…</button>
            <button role="menuitem" onClick={() => { setMenu(false); onCategories(); }}>区分の編集（名前・色）…</button>
            <button role="menuitem" onClick={() => { setMenu(false); onConnections(); }}>接続の一覧…</button>
            <hr />
            <button role="menuitem" onClick={() => { setMenu(false); onExport(); }}>ファイルに書き出す（バックアップ・共有）</button>
            <label role="menuitem">
              ファイルから読み込む…
              <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; setMenu(false); if (f) onImport(f); }} />
            </label>
            <hr />
            <button role="menuitem" style={{ color: 'var(--danger)' }} onClick={() => { setMenu(false); onReset(); }}>最初の状態に戻す…</button>
          </div>
        )}
      </div>
    </header>
  );
}

export function SnapshotDialog({ snapshots, onSave, onRestore, onDelete, onClose }: {
  snapshots: Snapshot[]; onSave: (name: string) => void; onRestore: (id: string) => void; onDelete: (id: string) => void; onClose: () => void;
}) {
  const [name, setName] = useState('');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="版の保存・復元" style={{ maxWidth: 520 }}>
        <div className="dialog-head"><h2>版の保存・復元</h2><button className="btn ghost icon" aria-label="閉じる" onClick={onClose}>×</button></div>
        <div className="dialog-body">
          <div className="note">今の配置と機器の置き場所を、名前をつけて保存しておけます（例：「12月 掃除前」）。あとでその状態に丸ごと戻せます。</div>
          <form className="bar" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { onSave(name.trim()); setName(''); } }}>
            <input className="input" style={{ flex: 1 }} placeholder="版の名前" value={name} onChange={(e) => setName(e.target.value)} aria-label="版の名前" />
            <button className="btn primary lg" type="submit" disabled={!name.trim()}>今の状態を保存</button>
          </form>
          <div className="stack" style={{ gap: 6 }}>
            {snapshots.map((s) => (
              <div key={s.id} className="unit-row">
                <div className="info"><b>{s.name}</b><span className="small muted mono">{fmtTime(s.at)}・機器{s.data.units.length}台</span></div>
                <button className="btn" onClick={() => { if (window.confirm(`「${s.name}」の状態に戻します。今の状態は「元に戻す」で取り戻せます。`)) { onRestore(s.id); onClose(); } }}>この版に戻す</button>
                <button className="btn danger icon" aria-label={`${s.name} を削除`} onClick={() => { if (window.confirm(`版「${s.name}」を削除しますか？`)) onDelete(s.id); }}>×</button>
              </div>
            ))}
            {snapshots.length === 0 && <span className="small muted">保存した版はまだありません</span>}
          </div>
        </div>
      </div>
    </div>
  );
}
