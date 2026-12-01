import { useEffect, useMemo, useState } from 'react';
import * as ops from '../lib/ops';
import type { LayoutData } from '../lib/types';
import { useCats } from './categories';
import { CatTag, fmtTime } from './ui';

type Apply = (d: LayoutData, text: string) => void;

export function LinkIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true" style={{ flex: 'none' }}>
      <path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" />
    </svg>
  );
}

/** 2台をつなぐ */
export function connect(data: LayoutData, a: string, b: string, onApply: Apply): boolean {
  const d = ops.connectUnits(data, a, b);
  if (d === data) return false;
  onApply(d, `${ops.unitLabel(data, a, false)} と ${ops.unitLabel(data, b, false)} を接続`);
  return true;
}

/** 接続相手を選ぶプルダウン（区分ごとにまとめる） */
export function UnitSelect({ data, value, onChange, exclude, placeholder, ariaLabel }: {
  data: LayoutData; value: string; onChange: (id: string) => void; exclude?: Set<string>; placeholder: string; ariaLabel: string;
}) {
  const cats = useCats();
  const groups = useMemo(() => {
    const models = new Map(data.models.map((m) => [m.id, m]));
    return cats.list.map((c) => ({
      cat: c,
      units: data.units
        .filter((u) => models.get(u.modelId)?.cat === c.id && !exclude?.has(u.id))
        .map((u) => ({ id: u.id, label: ops.unitLabel(data, u.id) }))
        .sort((x, y) => x.label.localeCompare(y.label, 'ja', { numeric: true })),
    })).filter((g) => g.units.length);
  }, [data, cats, exclude]);
  return (
    <select className="select" value={value} onChange={(e) => onChange(e.target.value)} aria-label={ariaLabel} style={{ minWidth: 0, flex: 1 }}>
      <option value="">{placeholder}</option>
      {groups.map((g) => (
        <optgroup key={g.cat.id} label={g.cat.label}>
          {g.units.map((u) => <option key={u.id} value={u.id}>{u.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/** 機器1台の接続先（表示用の一行） */
export function ConnectionLine({ data, unitId }: { data: LayoutData; unitId: string }) {
  const list = ops.connectionsOf(data, unitId);
  if (!list.length) return null;
  return (
    <span className="conn-line">
      <LinkIcon />
      {list.map((x) => ops.unitLabel(data, x.partnerId)).join('、')}
    </span>
  );
}

/** 機器詳細の中の「接続」欄 */
export function UnitConnections({ data, unitId, onApply }: { data: LayoutData; unitId: string; onApply: Apply }) {
  const [pick, setPick] = useState('');
  const list = ops.connectionsOf(data, unitId);
  const exclude = useMemo(() => new Set([unitId, ...list.map((x) => x.partnerId)]), [unitId, list]);
  const models = new Map(data.models.map((m) => [m.id, m]));
  return (
    <div>
      <div className="section-title">接続 <span className="small muted">つないだ機器（例：セルフ外設機 ↔ 釣銭機）</span></div>
      <div className="stack" style={{ gap: 6 }}>
        {list.map(({ conn, partnerId }) => {
          const pu = data.units.find((u) => u.id === partnerId);
          const pm = pu && models.get(pu.modelId);
          return (
            <div key={conn.id} className="unit-row">
              <LinkIcon size={16} />
              <div className="info" style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                {pm && <CatTag cat={pm.cat}>{pm.name}</CatTag>}
                <span className="small muted">{pu ? ops.placeName(data, ops.isOnTray(data, pu) ? null : pu.place) : ''}</span>
                <span className="small muted mono">{fmtTime(conn.since)}〜</span>
              </div>
              <span style={{ width: 170 }}>
                <UnitSelect data={data} value="" exclude={exclude} placeholder="つなぎ替え…" ariaLabel={`${pm?.name ?? ''} からつなぎ替える先`}
                  onChange={(to) => {
                    if (!to) return;
                    onApply(ops.reconnect(data, conn.id, unitId, to), `${ops.unitLabel(data, unitId, false)} の接続を ${ops.unitLabel(data, partnerId, false)} から ${ops.unitLabel(data, to, false)} につなぎ替え`);
                  }} />
              </span>
              <button className="btn danger" onClick={() => onApply(ops.disconnect(data, conn.id), `${ops.unitLabel(data, unitId, false)} と ${ops.unitLabel(data, partnerId, false)} の接続を解除`)}>外す</button>
            </div>
          );
        })}
        {list.length === 0 && <span className="small muted">つながっている機器はありません</span>}
        <div className="bar">
          <UnitSelect data={data} value={pick} onChange={setPick} exclude={exclude} placeholder="つなぐ機器を選ぶ…" ariaLabel="つなぐ機器" />
          <button className="btn primary" disabled={!pick} onClick={() => { if (connect(data, unitId, pick, onApply)) setPick(''); }}>接続</button>
        </div>
        <div className="note">何台とでもつなげます。組み合わせを変えるときは「つなぎ替え…」で新しい相手を選ぶと、今の接続を外して付け替えます。</div>
      </div>
    </div>
  );
}

/** 接続の一覧（全体） */
export function ConnectionsDialog({ data, onApply, onClose, onSelectPlace }: {
  data: LayoutData; onApply: Apply; onClose: () => void; onSelectPlace: (itemId: string) => void;
}) {
  const cats = useCats();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const models = new Map(data.models.map((m) => [m.id, m]));
  const unit = (id: string) => data.units.find((u) => u.id === id);
  const catOf = (id: string) => ops.unitCat(data, id) ?? '';
  const order = new Map(cats.list.map((c, i) => [c.id, i]));

  // 区分の並び順に合わせて「左 ↔ 右」をそろえる
  const rows = data.connections
    .map((c) => ((order.get(catOf(c.a)) ?? 99) <= (order.get(catOf(c.b)) ?? 99) ? { c, l: c.a, r: c.b } : { c, l: c.b, r: c.a }))
    .filter(({ l, r }) => !q.trim() || [ops.unitLabel(data, l), ops.unitLabel(data, r)].some((s) => s.toLowerCase().includes(q.trim().toLowerCase())))
    .sort((x, y) => ops.unitLabel(data, x.l).localeCompare(ops.unitLabel(data, y.l), 'ja', { numeric: true }));

  // 接続を使っている区分のうち、どこにもつながっていない機器
  const usedCats = new Set(data.connections.flatMap((c) => [catOf(c.a), catOf(c.b)]));
  const connected = new Set(data.connections.flatMap((c) => [c.a, c.b]));
  const free = data.units.filter((u) => usedCats.has(models.get(u.modelId)?.cat ?? '') && !connected.has(u.id));

  const excludeB = useMemo(() => new Set(a ? [a, ...ops.connectionsOf(data, a).map((x) => x.partnerId)] : []), [a, data]);

  const side = (id: string) => {
    const u = unit(id);
    const m = u && models.get(u.modelId);
    if (!u || !m) return <span className="small muted">（削除された機器）</span>;
    const onTray = ops.isOnTray(data, u);
    return (
      <span className="conn-side">
        <CatTag cat={m.cat}>{m.name}</CatTag>
        {onTray ? <span className="small muted">仮置き</span>
          : <button className="linkish small" onClick={() => { onSelectPlace(u.place!.itemId); onClose(); }}>{ops.placeName(data, u.place)}</button>}
      </span>
    );
  };

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="接続の一覧" style={{ maxWidth: 820 }}>
        <div className="dialog-head"><h2>接続の一覧（{data.connections.length}件）</h2><button className="btn ghost icon" aria-label="閉じる" onClick={onClose}>×</button></div>
        <div className="dialog-body">
          <div>
            <div className="section-title">新しくつなぐ</div>
            <div className="bar">
              <UnitSelect data={data} value={a} onChange={(v) => { setA(v); setB(''); }} placeholder="機器を選ぶ（例：セルフ外設機）" ariaLabel="つなぐ機器1" />
              <LinkIcon size={18} />
              <UnitSelect data={data} value={b} onChange={setB} exclude={excludeB} placeholder="相手を選ぶ（例：釣銭機）" ariaLabel="つなぐ機器2" />
              <button className="btn primary lg" disabled={!a || !b} onClick={() => { if (connect(data, a, b, onApply)) { setA(''); setB(''); } }}>接続</button>
            </div>
            <div className="note" style={{ marginTop: 6 }}>何台とでもつなげます（今の接続はそのまま残ります）。組み合わせを変えるときは、下の一覧で「外す」か、機器の詳細の「つなぎ替え…」を使ってください。</div>
          </div>

          <div>
            <div className="section-title">
              今の接続
              <input className="input" type="search" placeholder="機器名で絞り込み" value={q} onChange={(e) => setQ(e.target.value)} style={{ height: 32, width: 200 }} aria-label="接続を絞り込み" />
            </div>
            <div className="list" style={{ maxHeight: 380 }}>
              {rows.map(({ c, l, r }) => (
                <div key={c.id} className="conn-row">
                  {side(l)}
                  <LinkIcon size={16} />
                  {side(r)}
                  <span className="small muted mono">{fmtTime(c.since)}〜</span>
                  <button className="btn danger" onClick={() => onApply(ops.disconnect(data, c.id), `${ops.unitLabel(data, l, false)} と ${ops.unitLabel(data, r, false)} の接続を解除`)}>外す</button>
                </div>
              ))}
              {rows.length === 0 && <span className="small muted">{data.connections.length ? '見つかりません' : 'まだ接続はありません'}</span>}
            </div>
          </div>

          {free.length > 0 && (
            <div>
              <div className="section-title">どこにもつながっていない機器（{free.length}台）</div>
              <div className="wrap">
                {free.map((u) => {
                  const m = models.get(u.modelId)!;
                  return (
                    <button key={u.id} className="free-chip" onClick={() => { setA(u.id); setB(''); }} title="この機器を「新しくつなぐ」に入れる">
                      <CatTag cat={m.cat}>{m.name}</CatTag>
                      <span className="small muted">{ops.placeName(data, ops.isOnTray(data, u) ? null : u.place)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
