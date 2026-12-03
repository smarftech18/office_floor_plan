import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ContainerPanel, HistoryPanel, PlaceForm, SearchResults, TrayPanel, moveUnitWithLog, searchUnits, type PlaceFormState } from './components/Panels';
import { STATUSES } from './lib/constants';
import { FloorPlan } from './components/FloorPlan';
import { Header, SnapshotDialog } from './components/Header';
import { ItemToolbar, Palette, RoomBar } from './components/EditTools';
import { UnitDialog } from './components/UnitDialog';
import { initialData } from './lib/constants';
import { KEY } from './lib/keys';
import { CategoryDialog } from './components/CategoryDialog';
import { ConnectionsDialog, LinkIcon } from './components/Connections';
import { CategoryProvider, useCats } from './components/categories';
import { exportToFile, importFromFile } from './lib/exportImport';
import * as ops from './lib/ops';
import { toSaved, useStore } from './lib/store';
import type { BoxItem, Category, LayoutData, UnitStatus } from './lib/types';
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
  const [filterStatus, setFilterStatus] = useState<UnitStatus | null>(null);
  const [form, setForm] = useState<(PlaceFormState & { n: number }) | null>(null);
  const [openUnit, setOpenUnit] = useState<string | null>(null);
  const [showSnaps, setShowSnaps] = useState(false);
  const [showCats, setShowCats] = useState(false);
  const [showConns, setShowConns] = useState(false);
  // 名前欄にフォーカスする合図（どのアイテムに対してか）。別のものを選んだら消す
  const [focusName, setFocusName] = useState<{ id: string; t: number } | null>(null);
  useEffect(() => { if (focusName && focusName.id !== selId) setFocusName(null); }, [selId, focusName]);
  const [renameToken, setRenameToken] = useState(0); // 右パネルの名前変更を開く合図
  const clip = useRef<{ c: ops.ItemClip; n: number } | null>(null); // コピーしたラック
  const [hasClip, setHasClip] = useState(false); // 「貼り付け」ボタンを出すため
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null);
  const showToast = useCallback((text: string) => setToast({ text, id: Date.now() }), []);
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  const sel = data.items.find((i) => i.id === selId);
  const onApply = useCallback((d: LayoutData, text: string) => apply(d, text), [apply]);

  // 置き場所を選んで、平面図をそこまでスクロールする
  const [scrollTo, setScrollTo] = useState<{ id: string; t: number } | null>(null);
  const showPlace = useCallback((id: string) => { setSelId(id); setScrollTo({ id, t: Date.now() }); }, []);

  // 検索に当たった置き場所
  const hitIds = useMemo(() => {
    if (!query.trim()) return null;
    return new Set(searchUnits(data, query).filter((u) => !ops.isOnTray(data, u)).map((u) => u.place!.itemId));
  }, [data, query]);

  // 検索語を打ち終えて（0.4秒）、見つかった場所が1か所だけなら、そのラックを選んで表示する
  const hitRef = useRef(hitIds);
  hitRef.current = hitIds;
  useEffect(() => {
    if (!query.trim()) return;
    const t = window.setTimeout(() => {
      const h = hitRef.current;
      if (h && h.size === 1) showPlace([...h][0]);
    }, 400);
    return () => window.clearTimeout(t);
  }, [query, showPlace]);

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

  const statusCounts = useMemo(() => {
    const c: Record<string, number> = {};
    data.units.forEach((u) => { c[u.status] = (c[u.status] ?? 0) + 1; });
    return c;
  }, [data]);

  const counts = useMemo(() => {
    const models = new Map(data.models.map((m) => [m.id, m]));
    const c: Record<string, number> = {};
    data.units.forEach((u) => { const m = models.get(u.modelId); if (m) c[m.cat] = (c[m.cat] ?? 0) + 1; });
    return c;
  }, [data]);

  const openForm = (loc: string, mode: 'pick' | 'new') => setForm({ loc, mode, n: Date.now() });
  const openNew = () => openForm(sel && ops.levelsOf(sel) ? ops.placeKey({ itemId: sel.id, level: 0 }) : 'tray', 'new');

  // ---------- 元に戻す・やり直す ----------
  const undoText = state.past.length ? state.past[state.past.length - 1].text : null;
  const redoText = state.future.length ? state.future[0].text : null;
  const undo = useCallback(() => {
    if (!undoText) return;
    dispatch({ type: 'undo' });
  }, [undoText, dispatch]);
  const redo = useCallback(() => {
    if (!redoText) return;
    dispatch({ type: 'redo' });
  }, [redoText, dispatch]);

  // ---------- 削除・コピー・貼り付け ----------
  const removeSel = useCallback(() => {
    if (!sel) return;
    const r = ops.removeItem(data, sel.id);
    apply(r.data, `${sel.name} を削除${r.moved ? `（中身${r.moved}台は仮置きへ）` : ''}`);
    setSelId(null);
  }, [sel, data, apply]);

  const duplicateSel = useCallback((withContents: boolean) => {
    if (!sel) return;
    const r = ops.duplicateItem(data, sel.id, withContents);
    if (!r) return;
    apply(r.data, `${sel.name} を${withContents && r.unitCount ? `中身（${r.unitCount}台）ごと` : ''}複製（${r.item.name}）`);
    setSelId(r.item.id);
  }, [sel, data, apply]);

  const copySel = useCallback(() => {
    if (!sel) return;
    const c = ops.copyItem(data, sel.id, true);
    if (!c) return;
    clip.current = { c, n: 0 };
    setHasClip(true);
  }, [sel, data]);

  const paste = useCallback(() => {
    const cl = clip.current;
    if (!cl) return;
    cl.n += 1;
    const r = ops.pasteItem(data, cl.c, cl.n);
    apply(r.data, `${cl.c.item.name} を貼り付け（${r.item.name}${r.unitCount ? `・機器${r.unitCount}台` : ''}）`);
    setSelId(r.item.id);
  }, [data, apply]);

  // キーボード操作
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('input, textarea, select, [role="dialog"]') || openUnit || showSnaps || showCats || showConns) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); redo(); return; }
      if (e.key === 'Escape') { setSelId(null); return; }
      const layoutKey = e.key === 'Delete' || e.key === 'Backspace' || (mod && (k === 'c' || k === 'v' || k === 'd')) || (!mod && k === 'r');
      if (!layoutKey) return;
      if (!editing) {
        if (sel || (mod && k === 'v')) showToast('ラックの削除・コピー・回転は「配置を編集」中にできます');
        return;
      }
      if (mod && k === 'v') { e.preventDefault(); paste(); return; }
      if (!sel) return;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeSel(); }
      else if (mod && k === 'c') { e.preventDefault(); copySel(); }
      else if (mod && k === 'd') { e.preventDefault(); duplicateSel(true); }
      else if (!mod && k === 'r' && !isWall(sel)) apply(ops.rotateItem(data, sel.id), `${sel.name} を90°回転`);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [data, sel, editing, openUnit, showSnaps, showCats, showConns, apply, undo, redo, paste, removeSel, copySel, duplicateSel, showToast]);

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
        undoTitle={undoText ? `元に戻す：${undoText}（${KEY.undo}）` : '元に戻せる操作はありません'}
        redoTitle={redoText ? `やり直す：${redoText}（${KEY.redo}）` : 'やり直せる操作はありません'}
        canUndo={!!undoText} canRedo={!!redoText} onUndo={undo} onRedo={redo}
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
      <div className="filterbar sub">
        <span className="small muted">状態で絞り込み</span>
        <button className={'pill' + (filterStatus === null ? ' on' : '')} onClick={() => setFilterStatus(null)}>すべて</button>
        {STATUSES.filter((s) => s.key !== 'ok').map((s) => (
          <button key={s.key} className={'pill' + (filterStatus === s.key ? ' on' : '')} onClick={() => setFilterStatus(filterStatus === s.key ? null : s.key)}>
            <span className={`st-mark st-${s.key}`} />{s.label} <span className="mono small">{statusCounts[s.key] ?? 0}</span>
          </button>
        ))}
        <span className="small muted">（使用可 {statusCounts.ok ?? 0}台）</span>
      </div>
      <main className="main">
        {editing && <Palette data={data} onApply={onApply} onSelect={(id) => { setSelId(id); setFocusName({ id, t: Date.now() }); }} onNewDevice={openNew} />}
        <section className="card plan-card">
          <RoomBar data={data} editable={editing} zoom={zoom} setZoom={setZoom} onApply={onApply} />
          {editing && <ItemToolbar data={data} item={sel} onApply={onApply} focusName={focusName && sel && focusName.id === sel.id ? focusName.t : undefined} onDelete={removeSel} onDuplicate={duplicateSel} onCopy={copySel} onPaste={paste} canPaste={hasClip} keys={KEY} />}
          <div
            className="plan-scroll"
            onPointerDownCapture={() => {
              // 名前欄などに入力中のまま平面図を押したら、入力を確定してキー操作（Delete など）を平面図に戻す
              const a = document.activeElement as HTMLElement | null;
              if (a && a.matches('input, textarea, select')) a.blur();
            }}
          >
            <FloorPlan
              data={data} editable={editing} selId={selId} onSelect={setSelId} hitIds={hitIds} linkedIds={linkedIds} filterCat={filterCat} filterStatus={filterStatus} zoom={zoom}
              onDropUnit={(unitId, place) => moveUnitWithLog(data, unitId, place, onApply)}
              onRename={(id) => { setSelId(id); if (editing) setFocusName({ id, t: Date.now() }); else setRenameToken(Date.now()); }}
              scrollTo={scrollTo}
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
            <span className="legend-st"><span className="chip st-testing" style={{ background: '#E4E7E2', color: '#3D4643' }}>例</span>検証中</span>
            <span className="legend-st"><span className="chip st-broken" style={{ background: '#E4E7E2', color: '#3D4643' }}>例</span>故障</span>
            <span className="legend-st"><span className="chip st-lent" style={{ background: '#E4E7E2', color: '#3D4643' }}>例</span>貸出中</span>
            <span>ラックにマウスを乗せると中身を全部表示／クリックで右に一覧／機器はドラッグで別の段・仮置きへ移せます</span>
            {linkedIds.size > 0 && <span className="linked-legend"><span className="linked-sample" />選択中のラックの機器とつながっている機器がある場所</span>}
          </div>
        </section>
        <aside className="side">
          {form && <PlaceForm key={form.n} data={data} init={form} onApply={onApply} onClose={() => setForm(null)} />}
          {query.trim() && <SearchResults data={data} query={query} onSelectPlace={showPlace} onOpenUnit={setOpenUnit} />}
          {sel && ops.levelsOf(sel) > 0 && (
            <ContainerPanel data={data} item={sel as BoxItem} onApply={onApply} onOpenUnit={setOpenUnit} onAddAt={(loc) => openForm(loc, 'pick')} renameToken={renameToken} />
          )}
          <TrayPanel data={data} onApply={onApply} onOpenUnit={setOpenUnit} />
          <HistoryPanel log={state.log} />
        </aside>
      </main>
      {toast && <div key={toast.id} className="toast" role="status">{toast.text}</div>}
      {openUnit && <UnitDialog data={data} unitId={openUnit} onApply={onApply} onClose={() => setOpenUnit(null)} onSelectPlace={showPlace} />}
      {showConns && <ConnectionsDialog data={data} onApply={onApply} onClose={() => setShowConns(false)} onSelectPlace={showPlace} />}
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
