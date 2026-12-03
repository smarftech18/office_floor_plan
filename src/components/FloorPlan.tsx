import { useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type PointerEvent as RPointerEvent } from 'react';
import { UNIT_MIME, isUnitDrag, unitDragProps } from '../lib/dnd';
import { RACK_KEYS, RACK_LEVELS, WALL_JP, toM } from '../lib/constants';
import { CHIP_H, fitShelf } from '../lib/fit';
import { clamp, connectionsOf, levelsOf, overlappingIds, unitLabel } from '../lib/ops';
import type { BoxItem, Category, Item, LayoutData, Model, Place, Unit, UnitStatus, WallItem, WallSide } from '../lib/types';
import { isWall } from '../lib/types';
import { CatTag, StatusLabel } from './ui';
import { useCats } from './categories';

type Mode = 'move' | 'nw' | 'ne' | 'sw' | 'se';
interface Drag { id: string; mode: Mode; sx: number; sy: number; orig: Item; before: LayoutData; moved: boolean }

export interface FloorPlanProps {
  data: LayoutData;
  editable: boolean;
  selId: string | null;
  onSelect: (id: string | null) => void;
  hitIds: Set<string> | null; // 検索に当たった置き場所（null=検索していない）
  linkedIds: Set<string>; // 選択中の置き場所の機器と接続している機器がある置き場所
  filterCat: Category | null;
  filterStatus: UnitStatus | null;
  zoom: number;
  onPreview: (d: LayoutData) => void;
  onCommit: (d: LayoutData, text: string, before: LayoutData) => void;
  onRename: (id: string) => void; // ダブルクリックで名前の変更へ
  scrollTo: { id: string; t: number } | null; // この置き場所が見えるようにスクロールする合図
  onDropUnit: (unitId: string, place: Place) => void; // 機器をドラッグしてラックの段に落としたとき
}

type UnitWithModel = { unit: Unit; model: Model };

export function FloorPlan({ data, editable, selId, onSelect, hitIds, linkedIds, filterCat, filterStatus, zoom, onPreview, onCommit, onRename, scrollTo, onDropUnit }: FloorPlanProps) {
  const { cols: C, rows: R } = data.room;
  const planRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const suppressClick = useRef(false);
  const [planW, setPlanW] = useState(800);
  const [hover, setHover] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<Place | null>(null); // 機器をドラッグ中に、落とす先の段

  /** ポインターの高さから、どの段に落とすかを決める（見出しの下を段数で等分） */
  const levelAt = (e: DragEvent, L: number) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const head = 18;
    return clamp(Math.floor(((e.clientY - r.top - head) / Math.max(1, r.height - head)) * L), 0, L - 1);
  };
  const dropHandlers = (it: BoxItem, L: number) => ({
    onDragOver: (e: DragEvent) => {
      if (!isUnitDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      const level = levelAt(e, L);
      if (!dropAt || dropAt.itemId !== it.id || dropAt.level !== level) setDropAt({ itemId: it.id, level });
      setHover(null);
    },
    onDragLeave: (e: DragEvent) => {
      if (!(e.currentTarget as Node).contains(e.relatedTarget as Node)) setDropAt((p) => (p?.itemId === it.id ? null : p));
    },
    onDrop: (e: DragEvent) => {
      const id = e.dataTransfer.getData(UNIT_MIME);
      const level = levelAt(e, L);
      setDropAt(null);
      if (!id) return;
      e.preventDefault();
      onDropUnit(id, { itemId: it.id, level });
    },
  });

  useEffect(() => {
    const el = planRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setPlanW(el.getBoundingClientRect().width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!scrollTo || !planRef.current) return;
    const el = planRef.current.querySelector(`[data-item-id="${CSS.escape(scrollTo.id)}"]`);
    el?.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
  }, [scrollTo]);

  // 置き場所ごとの機器（段ごと）
  const byPlace = useMemo(() => {
    const models = new Map(data.models.map((m) => [m.id, m]));
    const map = new Map<string, UnitWithModel[][]>();
    for (const it of data.items) {
      const L = levelsOf(it);
      if (L) map.set(it.id, Array.from({ length: L }, () => []));
    }
    for (const u of data.units) {
      const m = models.get(u.modelId);
      if (!u.place || !m) continue;
      const lv = map.get(u.place.itemId)?.[u.place.level];
      if (lv) lv.push({ unit: u, model: m });
    }
    return map;
  }, [data]);

  const cell = planW / C;
  // 絞り込み（区分・状態）に合う機器か。合わないものは薄く表示する
  const match = (m: Model, u: Unit) => (!filterCat || m.cat === filterCat) && (!filterStatus || u.status === filterStatus);
  // 配置編集中は、ほかと重なっているものを赤枠で知らせる
  const overlapIds = useMemo(() => (editable ? overlappingIds(data) : new Set<string>()), [data, editable]);

  // ---------- ドラッグ ----------
  const startDrag = (it: Item, mode: Mode) => (e: RPointerEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelect(it.id);
    if (!editable) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    drag.current = { id: it.id, mode, sx: e.clientX, sy: e.clientY, orig: it, before: data, moved: false };
    setHover(null);
  };

  const onMove = (e: RPointerEvent) => {
    const d = drag.current;
    const el = planRef.current;
    if (!d || !el) return;
    const b = el.getBoundingClientRect();
    const cw = b.width / C, ch = b.height / R;
    const cur = data.items.find((i) => i.id === d.id);
    if (!cur) return;
    let next: Item;
    if (isWall(cur)) {
      // 入口・窓：いちばん近い壁に沿って動かす
      const px = (e.clientX - b.left) / cw, py = (e.clientY - b.top) / ch;
      const dist: Record<WallSide, number> = { top: py, bottom: R - py, left: px, right: C - px };
      const wall = (Object.keys(dist) as WallSide[]).reduce((a, k) => (dist[k] < dist[a] ? k : a), 'top');
      const horiz = wall === 'top' || wall === 'bottom';
      const edge = horiz ? C : R;
      const len = Math.min(cur.len, edge);
      const pos = clamp(Math.round((horiz ? px : py) - len / 2), 0, edge - len);
      if (wall === cur.wall && pos === cur.pos) return;
      next = { ...cur, wall, pos, len };
    } else {
      const o = d.orig as BoxItem;
      const dx = Math.round((e.clientX - d.sx) / cw), dy = Math.round((e.clientY - d.sy) / ch);
      let x1 = o.x, y1 = o.y, x2 = o.x + o.w, y2 = o.y + o.h;
      if (d.mode === 'move') {
        x1 = clamp(o.x + dx, 0, C - o.w); y1 = clamp(o.y + dy, 0, R - o.h); x2 = x1 + o.w; y2 = y1 + o.h;
      } else {
        if (d.mode.includes('w')) x1 = clamp(o.x + dx, 0, x2 - 1);
        if (d.mode.includes('e')) x2 = clamp(o.x + o.w + dx, x1 + 1, C);
        if (d.mode.includes('n')) y1 = clamp(o.y + dy, 0, y2 - 1);
        if (d.mode.includes('s')) y2 = clamp(o.y + o.h + dy, y1 + 1, R);
      }
      const c = cur as BoxItem;
      if (c.x === x1 && c.y === y1 && c.w === x2 - x1 && c.h === y2 - y1) return;
      next = { ...c, x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    }
    d.moved = true;
    onPreview({ ...data, items: data.items.map((i) => (i.id === d.id ? next : i)) });
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.moved) return;
    suppressClick.current = true;
    window.setTimeout(() => { suppressClick.current = false; }, 0);
    const it = data.items.find((i) => i.id === d.id)!;
    const text = isWall(it) ? `${it.name} を${WALL_JP[it.wall]}へ移動`
      : d.mode === 'move' ? `${it.name} を移動` : `${it.name} のサイズを ${toM(it.w)}×${toM(it.h)}m に変更`;
    onCommit(data, text, d.before);
  };

  // ---------- 描画 ----------
  const planStyle: CSSProperties = {
    width: `${zoom * 100}%`,
    aspectRatio: `${C} / ${R}`,
    backgroundSize: `calc(100% / ${C}) calc(100% / ${R})`,
  };
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;

  const boxes = data.items.filter((i): i is BoxItem => !isWall(i));
  const walls = data.items.filter(isWall);
  const hv = hover && !drag.current ? data.items.find((i) => i.id === hover) : undefined;

  return (
    <div
      ref={planRef}
      className={'plan' + (editable ? ' editable' : '')}
      style={planStyle}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } onSelect(null); }}
    >
      {walls.map((w) => <WallView key={w.id} it={w} C={C} R={R} sel={w.id === selId} onDown={startDrag(w, 'move')} onDouble={() => onRename(w.id)} />)}
      {boxes.map((it) => {
        const levels = byPlace.get(it.id);
        const total = levels ? levels.reduce((a, l) => a + l.length, 0) : 0;
        const sel = it.id === selId;
        const dim = hitIds !== null && !hitIds.has(it.id);
        const hit = hitIds !== null && hitIds.has(it.id);
        const linked = linkedIds.has(it.id) && !sel;
        const overlap = overlapIds.has(it.id);
        const dropLevel = dropAt?.itemId === it.id ? dropAt.level : null;
        return (
          <div
            key={it.id}
            data-item-id={it.id}
            className={`box ${it.kind}${sel ? ' sel' : ''}${dim ? ' dim' : ''}${hit && !sel ? ' hit' : ''}${linked ? ' linked' : ''}${overlap ? ' overlap' : ''}${dropLevel !== null ? ' drop-box' : ''}`}
            style={{ left: pct(it.x, C), top: pct(it.y, R), width: pct(it.w, C), height: pct(it.h, R) }}
            onPointerDown={startDrag(it, 'move')}
            onDoubleClick={(e) => { e.stopPropagation(); onRename(it.id); }}
            onClick={(e) => { e.stopPropagation(); if (suppressClick.current) suppressClick.current = false; }}
            onPointerEnter={() => { if (!drag.current && levels) setHover(it.id); }}
            onPointerLeave={() => setHover((h) => (h === it.id ? null : h))}
            title={levels ? undefined : it.name}
            {...(levels ? dropHandlers(it, levels.length) : {})}
          >
            {dropLevel !== null && levels && <span className="drop-label">{levels.length === 3 ? RACK_LEVELS[dropLevel] : it.name}に置く</span>}
            <div className="bhead">
              <span className="bname">{it.name}</span>
              <span className="bsub mono">{sel ? `${toM(it.w)}×${toM(it.h)}m` : levels ? `${total}台` : ''}</span>
            </div>
            {levels && <BoxContents it={it} levels={levels} cell={cell} match={match} dropLevel={dropLevel} chipsDraggable={!editable} />}
            {sel && editable && (['nw', 'ne', 'sw', 'se'] as const).map((m) => (
              <span
                key={m}
                className="handle"
                style={{ [m.includes('n') ? 'top' : 'bottom']: -8, [m.includes('w') ? 'left' : 'right']: -8, cursor: m === 'nw' || m === 'se' ? 'nwse-resize' : 'nesw-resize' }}
                onPointerDown={startDrag(it, m)}
              />
            ))}
          </div>
        );
      })}
      {hv && byPlace.get(hv.id) && <Popover data={data} it={hv as BoxItem} levels={byPlace.get(hv.id)!} C={C} R={R} />}
    </div>
  );
}

function BoxContents({ it, levels, cell, match, dropLevel, chipsDraggable }: {
  it: BoxItem; levels: UnitWithModel[][]; cell: number; match: (m: Model, u: Unit) => boolean; dropLevel: number | null; chipsDraggable: boolean;
}) {
  const cats = useCats();
  const L = levels.length;
  const usableH = it.h * cell - 7 - 16;
  const shelfH = Math.max(CHIP_H, usableH / L - 1);
  const full = it.w * cell >= 40 && usableH >= L * CHIP_H;
  if (!full) {
    // 小さすぎるときは色の点だけ
    return (
      <div className="dots">
        {levels.flat().map(({ unit, model }) => (
          <span key={unit.id} className={`dot st-${unit.status}`} title={model.name + statusSuffix(unit)} style={{ background: cats.get(model.cat).solid, opacity: match(model, unit) ? 1 : 0.2 }} {...(chipsDraggable ? unitDragProps(unit.id) : {})} />
        ))}
      </div>
    );
  }
  const lines = Math.max(1, Math.floor(shelfH / CHIP_H));
  const availW = it.w * cell - 11 - 13;
  return (
    <>
      {levels.map((xs, i) => {
        const f = fitShelf(xs, (x) => x.model.short, availW, lines);
        return (
          <div key={i} className={'shelf' + (dropLevel === i ? ' drop' : '')} style={{ height: Math.floor(shelfH) }}>
            <span className="k">{L === 3 ? RACK_KEYS[i] : '・'}</span>
            <div className="chips">
              {f.shown.map(({ unit, model }) => {
                const c = cats.get(model.cat);
                const cls = `${match(model, unit) ? '' : ' faded'} st-${unit.status}${chipsDraggable ? ' drag' : ''}`;
                const common = { key: unit.id, title: model.name + statusSuffix(unit), ...(chipsDraggable ? unitDragProps(unit.id) : {}) };
                return f.mode === 'text'
                  ? <span {...common} className={'chip' + cls} style={{ background: c.bg, color: c.fg }}>{model.short}</span>
                  : <span {...common} className={'chip ini' + cls} style={{ background: c.solid, color: c.onSolid }}>{c.initial}</span>;
              })}
              {f.more > 0 && <span className="chip more">+{f.more}</span>}
              {xs.length === 0 && <span className="chip empty">空き</span>}
            </div>
          </div>
        );
      })}
    </>
  );
}

const STATUS_JP: Record<UnitStatus, string> = { ok: '', testing: '検証中', broken: '故障・使用不可', lent: '貸出中' };
const statusSuffix = (u: Unit) => (u.status === 'ok' ? '' : `（${STATUS_JP[u.status]}）`);

function WallView({ it, C, R, sel, onDown, onDouble }: { it: WallItem; C: number; R: number; sel: boolean; onDown: (e: RPointerEvent) => void; onDouble: () => void }) {
  const horiz = it.wall === 'top' || it.wall === 'bottom';
  const edge = horiz ? C : R;
  const a = `${(it.pos / edge) * 100}%`, l = `${(it.len / edge) * 100}%`;
  const box: CSSProperties = horiz ? { left: a, width: l, height: 24, [it.wall]: -13.5 } : { top: a, height: l, width: 24, [it.wall]: -13.5 };
  const bar: CSSProperties = {
    background: it.kind === 'window' ? '#BFDBFE' : 'var(--floor)',
    ...(horiz
      ? { left: 0, right: 0, top: 10.5, height: 3, borderLeft: '2px solid var(--ink)', borderRight: '2px solid var(--ink)' }
      : { top: 0, bottom: 0, left: 10.5, width: 3, borderTop: '2px solid var(--ink)', borderBottom: '2px solid var(--ink)' }),
  };
  const tag: CSSProperties = {
    top: { top: 24, left: '50%', transform: 'translateX(-50%)' },
    bottom: { bottom: 24, left: '50%', transform: 'translateX(-50%)' },
    left: { left: 24, top: '50%', transform: 'translateY(-50%)' },
    right: { right: 24, top: '50%', transform: 'translateY(-50%)' },
  }[it.wall];
  return (
    <div className={'wallitem' + (sel ? ' sel' : '')} style={box} onPointerDown={onDown} onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => { e.stopPropagation(); onDouble(); }} aria-label={it.name}>
      <span className="bar-line" style={bar} />
      <span className="tag" style={tag}>{it.name}</span>
    </div>
  );
}

function Popover({ data, it, levels, C, R }: { data: LayoutData; it: BoxItem; levels: UnitWithModel[][]; C: number; R: number }) {
  const L = levels.length;
  const right = (it.x + it.w) / C > 0.62;
  const style: CSSProperties = {
    top: `${Math.min((it.y / R) * 100, 70)}%`,
    ...(right ? { right: `calc(${((C - it.x) / C) * 100}% + 8px)` } : { left: `calc(${((it.x + it.w) / C) * 100}% + 8px)` }),
  };
  return (
    <div className="popover" style={style}>
      <div className="card-head" style={{ marginBottom: 6 }}>
        <b style={{ fontSize: 13 }}>{it.name}</b>
        <span className="small muted">{levels.reduce((a, l) => a + l.length, 0)}台</span>
      </div>
      {levels.map((xs, i) => (
        <div key={i} className="row">
          <span className="lv">{L === 3 ? RACK_LEVELS[i] : '上'}</span>
          <div className="wrap">
            {xs.map(({ unit, model }) => {
              const partners = connectionsOf(data, unit.id).map((x) => unitLabel(data, x.partnerId, false));
              return (
                <span key={unit.id} className="pop-unit">
                  <CatTag cat={model.cat}>{model.name}</CatTag>
                  {unit.status !== 'ok' && <StatusLabel status={unit.status} />}
                  {partners.length > 0 && <span className="pop-link">↔ {partners.join('、')}</span>}
                </span>
              );
            })}
            {xs.length === 0 && <span className="small muted" style={{ lineHeight: '20px' }}>空き</span>}
          </div>
        </div>
      ))}
    </div>
  );
}
