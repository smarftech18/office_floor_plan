import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { unitDragProps, useUnitDrop } from '../lib/dnd';
import { RACK_LEVELS } from '../lib/constants';
import * as ops from '../lib/ops';
import { importPhoto } from '../lib/photos';
import type { BoxItem, Category, LayoutData, LogEntry, Model, Place, Unit } from '../lib/types';
import { CameraIcon, CatTag, CommitInput, StatusLabel, Thumb, fmtTime } from './ui';
import { useCats } from './categories';
import { ConnectionLine } from './Connections';

type Apply = (d: LayoutData, text: string) => void;

const modelMap = (d: LayoutData) => new Map(d.models.map((m) => [m.id, m]));

/** 機器を移して、変更履歴に残す（同じ場所なら何もしない） */
export function moveUnitWithLog(data: LayoutData, unitId: string, to: Place | null, onApply: Apply) {
  const u = data.units.find((x) => x.id === unitId);
  if (!u) return;
  const now = ops.isOnTray(data, u) ? 'tray' : ops.placeKey(u.place);
  if (now === ops.placeKey(to)) return;
  onApply(ops.moveUnit(data, unitId, to), `${ops.unitLabel(data, unitId, false)} を ${ops.placeName(data, to)} へ移動`);
}

/** 機器1台の行（写真・名前・型番・接続・状態・移動）。ドラッグして別の段や仮置きへ移せる */
function UnitRow({ data, unit, model, onApply, onOpen, showPlace }: {
  data: LayoutData; unit: Unit; model: Model; onApply: Apply; onOpen: (id: string) => void; showPlace?: boolean;
}) {
  const opts = useMemo(() => ops.placeOptions(data), [data]);
  const key = ops.isOnTray(data, unit) ? 'tray' : ops.placeKey(unit.place);
  return (
    <div className="unit-row draggable" {...unitDragProps(unit.id)} title="ドラッグして、平面図のラックの段や仮置きへ移せます">
      <span className="grip" aria-hidden="true">⋮⋮</span>
      <Thumb model={model} />
      <button className="info" onClick={() => onOpen(unit.id)} title="詳細を開く">
        <span className="unit-name" title={model.name}><CatTag cat={model.cat}>{model.name}</CatTag></span>
        <span className="small muted mono ellipsis">{model.modelNo || '型番未登録'}</span>
        {showPlace && <span className="small muted ellipsis">{unit.prev && ops.isOnTray(data, unit) ? `元: ${ops.placeName(data, unit.prev)}` : ops.placeName(data, unit.place)}</span>}
        <ConnectionLine data={data} unitId={unit.id} />
        <StatusLabel status={unit.status} />
      </button>
      <label className="move-btn" title="移動先を選ぶ">
        移動
        <select
          aria-label={`${model.name} の移動先`} value={key}
          onChange={(e) => moveUnitWithLog(data, unit.id, ops.parsePlaceKey(e.target.value), onApply)}
        >
          {opts.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </label>
    </div>
  );
}

/** パネルの段（落とし先） */
function LevelBox({ data, onApply, place, children }: { data: LayoutData; onApply: Apply; place: Place | null; children: ReactNode }) {
  const { over, props } = useUnitDrop((id) => moveUnitWithLog(data, id, place, onApply));
  return <div className={'level' + (over ? ' drop-over' : '')} {...props}>{children}</div>;
}

// ---------------------------------------------------------------

/** 選択中のラック・机の中身 */
export function ContainerPanel({ data, item, onApply, onOpenUnit, onAddAt, renameToken }: {
  data: LayoutData; item: BoxItem; onApply: Apply; onOpenUnit: (id: string) => void; onAddAt: (placeKey: string) => void; renameToken?: number;
}) {
  const L = ops.levelsOf(item);
  const models = modelMap(data);
  const total = ops.unitsAt(data, item.id).length;
  const [renaming, setRenaming] = useState(false);
  useEffect(() => setRenaming(false), [item.id]);
  const handled = useRef(renameToken); // 表示した時点の合図は無視する
  useEffect(() => { if (renameToken && renameToken !== handled.current) { handled.current = renameToken; setRenaming(true); } }, [renameToken]);
  return (
    <section className="card strong">
      <div className="card-head" style={{ alignItems: 'center' }}>
        {renaming ? (
          <span className="rename">
            <CommitInput value={item.name} ariaLabel="名前" focusToken={1} onCommit={(v) => {
              const n = v.trim();
              if (n && n !== item.name) onApply(ops.updateItem(data, item.id, { name: n }), `${item.name} を「${n}」に名前変更`);
            }} onFinish={() => setRenaming(false)} />
            <span className="small muted">Enterで確定</span>
          </span>
        ) : (
          <h2 style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            {item.name} の中身
            <button className="btn ghost" style={{ height: 28, padding: '0 6px', fontSize: 12, fontWeight: 400 }} onClick={() => setRenaming(true)} aria-label={`${item.name} の名前を変更`}>✎ 名前を変更</button>
          </h2>
        )}
        <span className="small muted">{total}台</span>
      </div>
      <div className="stack" style={{ gap: 8 }}>
        {Array.from({ length: L }, (_, lv) => {
          const units = ops.unitsAt(data, item.id, lv);
          return (
            <LevelBox key={lv} data={data} onApply={onApply} place={{ itemId: item.id, level: lv }}>
              <div className="level-head">
                <b>{L === 3 ? RACK_LEVELS[lv] : '上に置いてあるもの'}（{units.length}）</b>
                <button className="btn" style={{ height: 32, fontSize: 12 }} onClick={() => onAddAt(ops.placeKey({ itemId: item.id, level: lv }))}>＋ ここに機器を置く</button>
              </div>
              {units.map((u) => {
                const m = models.get(u.modelId);
                return m ? <UnitRow key={u.id} data={data} unit={u} model={m} onApply={onApply} onOpen={onOpenUnit} /> : null;
              })}
              {units.length === 0 && <span className="small muted">空き（機器をドラッグして置けます）</span>}
            </LevelBox>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------

export interface PlaceFormState { loc: string; mode: 'pick' | 'new' }

/** 機器を置く（登録済みから選ぶ / 新しく登録） */
export function PlaceForm({ data, init, onApply, onClose }: {
  data: LayoutData; init: PlaceFormState; onApply: Apply; onClose: () => void;
}) {
  const [mode, setMode] = useState(init.mode);
  const [loc, setLoc] = useState(init.loc);
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const cats = useCats();
  const [cat, setCat] = useState<Category>(cats.list[0]?.id ?? '');
  const [short, setShort] = useState('');
  const [modelNo, setModelNo] = useState('');
  const [maker, setMaker] = useState('');
  const [photoIds, setPhotoIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const opts = ops.placeOptions(data);
  const place = ops.parsePlaceKey(loc);
  const where = ops.placeName(data, place);

  const catalog = useMemo(() => {
    const s = q.trim().toLowerCase();
    return [...data.models]
      .filter((m) => !s || [m.name, m.short, m.modelNo, m.maker].some((v) => v.toLowerCase().includes(s)))
      .sort((a, b) => a.name.localeCompare(b.name, 'ja', { numeric: true }))
      .map((m) => ({ m, units: data.units.filter((u) => u.modelId === m.id) }));
  }, [data, q]);

  const dup = name.trim() && data.models.some((m) => m.name === name.trim());

  const register = () => {
    if (!name.trim()) { setErr('機器名を入れてください'); return; }
    const r = ops.addModel(data, { name: name.trim(), short: short.trim() || ops.autoShort(name), cat, modelNo: modelNo.trim(), maker: maker.trim(), memo: '', photoIds });
    const u = ops.addUnit(r.data, r.model.id, place);
    onApply(u.data, `${r.model.name} を登録（${where}）`);
    onClose();
  };

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const ids: string[] = [];
      for (const f of Array.from(files)) if (f.type.startsWith('image/')) ids.push(await importPhoto(f));
      setPhotoIds((p) => [...p, ...ids]);
    } catch (e) { setErr('写真を読み込めませんでした: ' + String(e)); } finally { setBusy(false); }
  };

  return (
    <section className="card strong stack">
      <div className="card-head" style={{ marginBottom: 0 }}>
        <h2>機器を置く</h2>
        <button className="btn ghost icon" aria-label="閉じる" onClick={onClose}>×</button>
      </div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={mode === 'pick'} className={mode === 'pick' ? 'on' : ''} onClick={() => setMode('pick')}>登録済みから選ぶ</button>
        <button role="tab" aria-selected={mode === 'new'} className={mode === 'new' ? 'on' : ''} onClick={() => setMode('new')}>新しく登録</button>
      </div>
      <label className="field">置く場所
        <select className="select" value={loc} onChange={(e) => setLoc(e.target.value)}>
          {opts.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </label>

      {mode === 'pick' ? (
        <>
          <input className="input" type="search" placeholder="機器名・略称・型番で絞り込み" aria-label="登録済みの機器を検索" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="list">
            {catalog.map(({ m, units }) => {
              const one = units.length === 1 ? units[0] : null;
              const here = one && (ops.isOnTray(data, one) ? 'tray' : ops.placeKey(one.place)) === loc;
              const places = units.map((u) => ops.placeName(data, ops.isOnTray(data, u) ? null : u.place));
              return (
                <div key={m.id} className="unit-row">
                  <Thumb model={m} />
                  <div className="info">
                    <CatTag cat={m.cat}>{m.name}</CatTag>
                    <span className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {units.length > 1 ? `${units.length}台：` : '今：'}{places.slice(0, 2).join('、')}{places.length > 2 ? ' ほか' : ''}
                    </span>
                  </div>
                  {one && !here && (
                    <button className="btn" onClick={() => { onApply(ops.moveUnit(data, one.id, place), `${m.name} を ${where} へ移動`); onClose(); }}>ここへ移動</button>
                  )}
                  <button className="btn primary" onClick={() => { onApply(ops.addUnit(data, m.id, place).data, `${m.name} をもう1台 ${where} に置いた`); onClose(); }}>＋1台</button>
                </div>
              );
            })}
            {catalog.length === 0 && <div className="note" style={{ textAlign: 'center', padding: 12 }}>見つかりません。「新しく登録」から登録してください。</div>}
          </div>
          <div className="note">「ここへ移動」は今ある1台を動かします。「＋1台」は同じ機種をもう1台登録して置きます。</div>
        </>
      ) : (
        <>
          <label className="field">機器名
            <input className="input" value={name} onChange={(e) => { setName(e.target.value); setErr(null); }} placeholder="例: POS 5号機" autoFocus />
          </label>
          <div className="grid2">
            <label className="field">区分
              <select className="select" value={cat} onChange={(e) => setCat(e.target.value as Category)}>
                {cats.list.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
            <label className="field">図での略称
              <input className="input" value={short} onChange={(e) => setShort(e.target.value)} placeholder={name ? ops.autoShort(name) : '例: POS5'} />
            </label>
            <label className="field">型番
              <input className="input mono" value={modelNo} onChange={(e) => setModelNo(e.target.value)} />
            </label>
            <label className="field">メーカー
              <input className="input" value={maker} onChange={(e) => setMaker(e.target.value)} />
            </label>
          </div>
          <div>
            <div className="section-title">写真（正面・型番シールなど）</div>
            <label className="drop" style={{ width: '100%', height: 56, flexDirection: 'row' }}>
              <CameraIcon /> {busy ? '読み込み中…' : photoIds.length ? `${photoIds.length}枚 追加済み（さらに追加）` : '写真を選ぶ'}
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
            </label>
          </div>
          {dup && <div className="warn">同じ名前の機器がすでに登録されています。「登録済みから選ぶ」で選ぶこともできます。</div>}
          {err && <div className="err">{err}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button className="btn lg" onClick={onClose}>キャンセル</button>
            <button className="btn lg primary" onClick={register} disabled={busy}>登録</button>
          </div>
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------

export function TrayPanel({ data, onApply, onOpenUnit }: { data: LayoutData; onApply: Apply; onOpenUnit: (id: string) => void }) {
  const models = modelMap(data);
  const units = data.units.filter((u) => ops.isOnTray(data, u));
  const { over, props } = useUnitDrop((id) => moveUnitWithLog(data, id, null, onApply));
  return (
    <section className={'card' + (over ? ' drop-over' : '')} {...props}>
      <div className="card-head">
        <h2>仮置き・未配置（{units.length}台）</h2>
        <span className="small muted">新着・掃除中など</span>
      </div>
      <div className="stack" style={{ gap: 6 }}>
        {units.map((u) => {
          const m = models.get(u.modelId);
          if (!m) return null;
          return (
            <div key={u.id} className="stack" style={{ gap: 4 }}>
              <UnitRow data={data} unit={u} model={m} onApply={onApply} onOpen={onOpenUnit} showPlace />
              {u.prev && data.items.some((i) => i.id === u.prev!.itemId) && (
                <button className="btn" style={{ alignSelf: 'flex-end', height: 30, fontSize: 12 }}
                  onClick={() => onApply(ops.moveUnit(data, u.id, u.prev), `${m.name} を ${ops.placeName(data, u.prev)} に戻した`)}>
                  元の場所（{ops.placeName(data, u.prev)}）に戻す
                </button>
              )}
            </div>
          );
        })}
        {units.length === 0 && <span className="small muted">ありません（機器をここへドラッグすると仮置きにできます）</span>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------

export function SearchResults({ data, query, onSelectPlace, onOpenUnit }: {
  data: LayoutData; query: string; onSelectPlace: (itemId: string) => void; onOpenUnit: (id: string) => void;
}) {
  const hits = searchUnits(data, query);
  const models = modelMap(data);
  return (
    <section className="card">
      <div className="card-head"><h2>「{query}」の検索結果（{hits.length}台）</h2></div>
      <div className="list">
        {hits.map((u) => {
          const m = models.get(u.modelId)!;
          const onTray = ops.isOnTray(data, u);
          return (
            <div key={u.id} className="unit-row">
              <Thumb model={m} />
              <button className="info" onClick={() => onOpenUnit(u.id)}>
                <CatTag cat={m.cat}>{m.name}</CatTag>
                <span className="small muted mono">{m.modelNo}</span>
              </button>
              {onTray ? <span className="small muted">仮置き</span>
                : <button className="btn" onClick={() => onSelectPlace(u.place!.itemId)}>{ops.placeName(data, u.place)}</button>}
            </div>
          );
        })}
        {hits.length === 0 && <span className="small muted">見つかりません</span>}
      </div>
    </section>
  );
}

export function searchUnits(data: LayoutData, query: string): Unit[] {
  const s = query.trim().toLowerCase();
  if (!s) return [];
  const models = modelMap(data);
  return data.units.filter((u) => {
    const m = models.get(u.modelId);
    return !!m && [m.name, m.short, m.modelNo, m.maker, m.memo, u.memo].some((v) => v.toLowerCase().includes(s));
  });
}

// ---------------------------------------------------------------

export function HistoryPanel({ log }: { log: LogEntry[] }) {
  return (
    <section className="card">
      <div className="card-head"><h2>変更履歴</h2></div>
      <ol className="log">
        {log.slice(0, 50).map((l, i) => <li key={i}><time className="mono">{fmtTime(l.at)}</time><span>{l.text}</span></li>)}
      </ol>
      {log.length === 0 && <span className="small muted">まだ変更はありません</span>}
    </section>
  );
}
