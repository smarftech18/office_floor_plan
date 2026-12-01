import { useCallback, useEffect, useMemo, useState } from 'react';
import { ContainerPanel, HistoryPanel, PlaceForm, SearchResults, TrayPanel, searchUnits, type PlaceFormState } from './components/Panels';
import { FloorPlan } from './components/FloorPlan';
import { Header, SnapshotDialog } from './components/Header';
import { ItemToolbar, Palette, RoomBar } from './components/EditTools';
import { UnitDialog } from './components/UnitDialog';
import { initialData } from './lib/constants';
import { CategoryDialog } from './components/CategoryDialog';
import { ConnectionsDialog, LinkIcon } from './components/Connections';
import { CategoryProvider, useCats } from './components/categories';
import { exportToFile, importFromFile } from './lib/exportImport';
import * as ops from './lib/ops';
import { toSaved, useStore } from './lib/store';
import type { BoxItem, Category, LayoutData } from './lib/types';
import { isWall } from './lib/types';

export default function App() {
  const store = useStore();
  return (
    <CategoryProvider categories={store.state.data.categories}>
      <AppBody store={store} />
    </CategoryProvider>
  );
}

function AppBody({ store }: { store: ReturnType<typeof useStore> }) {
  const cats = useCats();
  const { state, dispatch, apply, ready, saveError } = store;
  const data = state.data;
  const [editing, setEditing] = useState(false);
  const [selId, setSelId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState('');
  const [filterCat, setFilterCat] = useState<Category | null>(null);
  const [form, setForm] = useState<(PlaceFormState & { n: number }) | null>(null);
  const [openUnit, setOpenUnit] = useState<string | null>(null);
  const [showSnaps, setShowSnaps] = useState(false);
  const [showCats, setShowCats] = useState(false);
  const [showConns, setShowConns] = useState(false);
  const [focusName, setFocusName] = useState(0); // 名前欄にフォーカスする合図
  const [renameToken, setRenameToken] = useState(0); // 右パネルの名前変更を開く合図

  const sel = data.items.find((i) => i.id === selId);
  const onApply = useCallback((d: LayoutData, text: string) => apply(d, text), [apply]);

  // 検索に当たった置き場所
  const hitIds = useMemo(() => {
    if (!query.trim()) return null;
    return new Set(searchUnits(data, query).filter((u) => !ops.isOnTray(data, u)).map((u) => u.place!.itemId));
  }, [data, query]);

  // 選択中の置き場所の機器とつながっている機器の置き場所
  const linkedIds = useMemo(() => {
    const s = new Set<string>();
    if (!selId) return s;
    for (const u of ops.unitsAt(data, selId)) {
      for (const { partnerId } of ops.connectionsOf(data, u.id)) {
        const p = data.units.find((x) => x.id === partnerId);
        if (p && !ops.isOnTray(data, p) && p.place!.itemId !== selId) s.add(p.place!.itemId);
      }
    }
    return s;
  }, [data, selId]);

  const counts = useMemo(() => {
    const models = new Map(data.models.map((m) => [m.id, m]));
    const c: Record<string, number> = {};
    data.units.forEach((u) => { const m = models.get(u.modelId); if (m) c[m.cat] = (c[m.cat] ?? 0) + 1; });
    return c;
  }, [data]);

  const openForm = (loc: string, mode: 'pick' | 'new') => setForm({ loc, mode, n: Date.now() });
  const openNew = () => openForm(sel && ops.levelsOf(sel) ? ops.placeKey({ itemId: sel.id, level: 0 }) : 'tray', 'new');

  // キーボード操作
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [role="dialog"]') || openUnit || showSnaps || showCats || showConns) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); dispatch({ type: e.shiftKey ? 'redo' : 'undo' }); return; }
      if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); dispatch({ type: 'redo' }); return; }
      if (e.key === 'Escape') { setSelId(null); return; }
      if (!editing || !sel || mod) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        const r = ops.removeItem(data, sel.id);
        apply(r.data, `${sel.name} を削除${r.moved ? `（中身${r.moved}台は仮置きへ）` : ''}`);
        setSelId(null);
      } else if (e.key.toLowerCase() === 'r' && !isWall(sel)) {
        apply(ops.rotateItem(data, sel.id), `${sel.name} を90°回転`);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [data, sel, editing, openUnit, showSnaps, showCats, showConns, apply, dispatch]);

  const doExport = () => exportToFile(toSaved(state)).catch((e) => window.alert('書き出しに失敗しました: ' + String(e)));
  const doImport = async (f: File) => {
    if (!window.confirm('今のデータ（配置・機器・写真・版）を、ファイルの内容で置き換えます。\n先に「ファイルに書き出す」でバックアップを取ることをおすすめします。\n続けますか？')) return;
    try {
      const saved = await importFromFile(f);
      dispatch({ type: 'load', saved });
      setSelId(null);
      setForm(null);
    } catch (e) { window.alert('読み込めませんでした: ' + (e instanceof Error ? e.message : String(e))); }
  };
  const doReset = () => {
    if (!window.confirm('配置を最初の状態に戻し、登録した機器もすべて消します。\n（「元に戻す」で取り消せます）\n続けますか？')) return;
    apply(initialData(), '最初の状態に戻した');
    setSelId(null);
  };

  if (!ready) return <div style={{ padding: 40 }}>読み込み中…</div>;

  return (
    <div className="app">
      <Header
        editing={editing} setEditing={(v) => { setEditing(v); }} query={query} setQuery={setQuery}
        canUndo={state.past.length > 0} canRedo={state.future.length > 0}
        onUndo={() => dispatch({ type: 'undo' })} onRedo={() => dispatch({ type: 'redo' })}
        onNewDevice={openNew} onExport={doExport} onImport={doImport} onSnapshots={() => setShowSnaps(true)} onCategories={() => setShowCats(true)} onConnections={() => setShowConns(true)} onReset={doReset} saveError={saveError}
      />
      <div className="filterbar">
        <span className="small muted">区分で絞り込み</span>
        <button className={'pill' + (filterCat === null ? ' on' : '')} onClick={() => setFilterCat(null)}>すべて <span className="mono small">{data.units.length}</span></button>
        {cats.list.map((c) => (
          <button key={c.id} className={'pill' + (filterCat === c.id ? ' on' : '')} onClick={() => setFilterCat(filterCat === c.id ? null : c.id)}>
            <span className="sw" style={{ background: c.solid }} />{c.label} <span className="mono small">{counts[c.id] ?? 0}</span>
          </button>
        ))}
        <button className="btn" style={{ height: 34 }} onClick={() => setShowCats(true)}>区分を編集</button>
        <button className="btn" style={{ height: 34 }} onClick={() => setShowConns(true)}><LinkIcon size={14} />接続の一覧 <span className="mono small">{data.connections.length}</span></button>
      </div>
      <main className="main">
        {editing && <Palette data={data} onApply={onApply} onSelect={(id) => { setSelId(id); setFocusName(Date.now()); }} onNewDevice={openNew} />}
        <section className="card plan-card">
          <RoomBar data={data} editable={editing} zoom={zoom} setZoom={setZoom} onApply={onApply} />
          {editing && <ItemToolbar data={data} item={sel} onApply={onApply} onSelect={setSelId} focusName={focusName} />}
          <div className="plan-scroll">
            <FloorPlan
              data={data} editable={editing} selId={selId} onSelect={setSelId} hitIds={hitIds} linkedIds={linkedIds} filterCat={filterCat} zoom={zoom}
              onRename={(id) => { setSelId(id); if (editing) setFocusName(Date.now()); else setRenameToken(Date.now()); }}
              onPreview={(d) => dispatch({ type: 'preview', data: d })}
              onCommit={(d, text, before) => dispatch({ type: 'apply', data: d, text, before })}
            />
          </div>
          <div className="legend">
            {cats.list.map((c) => (
              <span key={c.id} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <span className="chip ini" style={{ background: c.solid, color: c.onSolid }}>{c.initial}</span>{c.label}
              </span>
            ))}
            <span>ラックにマウスを乗せると中身を全部表示／クリックで右に一覧</span>
            {linkedIds.size > 0 && <span className="linked-legend"><span className="linked-sample" />選択中のラックの機器とつながっている機器がある場所</span>}
          </div>
        </section>
        <aside className="side">
          {form && <PlaceForm key={form.n} data={data} init={form} onApply={onApply} onClose={() => setForm(null)} />}
          {query.trim() && <SearchResults data={data} query={query} onSelectPlace={setSelId} onOpenUnit={setOpenUnit} />}
          {sel && ops.levelsOf(sel) > 0 && (
            <ContainerPanel data={data} item={sel as BoxItem} onApply={onApply} onOpenUnit={setOpenUnit} onAddAt={(loc) => openForm(loc, 'pick')} renameToken={renameToken} />
          )}
          <TrayPanel data={data} onApply={onApply} onOpenUnit={setOpenUnit} />
          <HistoryPanel log={state.log} />
        </aside>
      </main>
      {openUnit && <UnitDialog data={data} unitId={openUnit} onApply={onApply} onClose={() => setOpenUnit(null)} onSelectPlace={setSelId} />}
      {showConns && <ConnectionsDialog data={data} onApply={onApply} onClose={() => setShowConns(false)} onSelectPlace={setSelId} />}
      {showCats && <CategoryDialog data={data} onApply={onApply} onClose={() => setShowCats(false)} />}
      {showSnaps && (
        <SnapshotDialog
          snapshots={state.snapshots}
          onSave={(name) => dispatch({ type: 'snapshotSave', name })}
          onRestore={(id) => dispatch({ type: 'snapshotRestore', id })}
          onDelete={(id) => dispatch({ type: 'snapshotDelete', id })}
          onClose={() => setShowSnaps(false)}
        />
      )}
    </div>
  );
}
