import { useEffect, useState } from 'react';
import { STATUSES } from '../lib/constants';
import * as ops from '../lib/ops';
import { importPhoto, useFullPhotoUrl, useThumbUrl } from '../lib/photos';
import type { Category, LayoutData, Model, Unit, UnitStatus } from '../lib/types';
import { CameraIcon, StatusLabel } from './ui';
import { useCats } from './categories';
import { UnitConnections } from './Connections';

/** 機器の詳細（機種の情報・写真・この1台の状態） */
export function UnitDialog({ data, unitId, onApply, onClose, onSelectPlace }: {
  data: LayoutData; unitId: string; onApply: (d: LayoutData, text: string) => void; onClose: () => void; onSelectPlace: (itemId: string) => void;
}) {
  const unit = data.units.find((u) => u.id === unitId);
  const model = unit && data.models.find((m) => m.id === unit.modelId);
  const [m, setM] = useState<Model | undefined>(model);
  const [u, setU] = useState<Unit | undefined>(unit);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [zoomPhoto, setZoomPhoto] = useState<string | null>(null);
  const cats = useCats();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { if (zoomPhoto) setZoomPhoto(null); else onClose(); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, zoomPhoto]);

  if (!unit || !model || !m || !u) return null;

  const siblings = data.units.filter((x) => x.modelId === model.id);
  const dirty = JSON.stringify(m) !== JSON.stringify(model) || JSON.stringify(u) !== JSON.stringify(unit);

  const addPhotos = async (files: FileList | File[] | null) => {
    const list = files ? Array.from(files).filter((f) => f.type.startsWith('image/')) : [];
    if (!list.length) return;
    setBusy(true);
    try {
      const ids: string[] = [];
      for (const f of list) ids.push(await importPhoto(f));
      setM((x) => (x ? { ...x, photoIds: [...x.photoIds, ...ids] } : x));
    } catch (e) { setErr('写真を読み込めませんでした: ' + String(e)); } finally { setBusy(false); }
  };

  const save = () => {
    if (!m.name.trim()) { setErr('機器名を入れてください'); return; }
    let d = ops.updateModel(data, model.id, { ...m, name: m.name.trim(), short: m.short.trim() || ops.autoShort(m.name) });
    d = ops.updateUnit(d, unit.id, { status: u.status, memo: u.memo });
    onApply(d, `${m.name.trim()} の情報を更新`);
    onClose();
  };

  const remove = () => {
    const last = siblings.length === 1;
    if (!window.confirm(`${model.name} を1台削除します。${last ? '\n最後の1台なので、写真や型番などの機種の情報も消えます。' : ''}\nよろしいですか？（「元に戻す」で取り消せます）`)) return;
    onApply(ops.removeUnit(data, unit.id), `${model.name} を1台削除`);
    onClose();
  };

  const setMF = <K extends keyof Model>(k: K, v: Model[K]) => setM((x) => (x ? { ...x, [k]: v } : x));

  return (
    <div className="overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={`${model.name} の詳細`}>
        <div className="dialog-head">
          <h2>{model.name}</h2>
          <button className="btn ghost icon" aria-label="閉じる" onClick={onClose}>×</button>
        </div>
        <div className="dialog-body">
          <div>
            <div className="section-title">写真 <span className="small muted">同じ機種の全台で共通</span></div>
            <div className="photos">
              {m.photoIds.map((id) => (
                <PhotoTile key={id} id={id} onZoom={setZoomPhoto} onDelete={() => setMF('photoIds', m.photoIds.filter((p) => p !== id))} />
              ))}
              <label
                className={'drop' + (over ? ' over' : '')}
                onDragOver={(e) => { e.preventDefault(); setOver(true); }}
                onDragLeave={() => setOver(false)}
                onDrop={(e) => { e.preventDefault(); setOver(false); addPhotos(e.dataTransfer.files); }}
              >
                <CameraIcon size={22} />
                {busy ? '読み込み中…' : <>写真を追加<br />（ドラッグでも可）</>}
                <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} />
              </label>
            </div>
          </div>

          <div>
            <div className="section-title">機種の情報 <span className="small muted">変更すると同じ機種の全台（{siblings.length}台）に反映</span></div>
            <div className="grid2">
              <label className="field">機器名<input className="input" value={m.name} onChange={(e) => setMF('name', e.target.value)} /></label>
              <label className="field">区分
                <select className="select" value={m.cat} onChange={(e) => setMF('cat', e.target.value as Category)}>
                  {cats.list.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  {!cats.list.some((c) => c.id === m.cat) && <option value={m.cat}>未分類</option>}
                </select>
              </label>
              <label className="field">図での略称<input className="input" value={m.short} placeholder={ops.autoShort(m.name)} onChange={(e) => setMF('short', e.target.value)} /></label>
              <label className="field">型番<input className="input mono" value={m.modelNo} onChange={(e) => setMF('modelNo', e.target.value)} /></label>
              <label className="field">メーカー<input className="input" value={m.maker} onChange={(e) => setMF('maker', e.target.value)} /></label>
            </div>
            <label className="field" style={{ marginTop: 10 }}>機種のメモ
              <textarea className="textarea" rows={2} value={m.memo} placeholder="用途・接続方法・注意点など" onChange={(e) => setMF('memo', e.target.value)} />
            </label>
          </div>

          <div>
            <div className="section-title">この1台</div>
            <div className="grid2">
              <label className="field">状態
                <select className="select" value={u.status} onChange={(e) => setU({ ...u, status: e.target.value as UnitStatus })}>
                  {STATUSES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                </select>
              </label>
              <div className="field">置き場所
                <span style={{ fontWeight: 400, lineHeight: '40px' }}>{ops.placeName(data, ops.isOnTray(data, unit) ? null : unit.place)}</span>
              </div>
            </div>
            <label className="field" style={{ marginTop: 10 }}>この1台のメモ
              <textarea className="textarea" rows={2} value={u.memo} placeholder="管理番号・検証中の店舗など" onChange={(e) => setU({ ...u, memo: e.target.value })} />
            </label>
          </div>

          <UnitConnections data={data} unitId={unit.id} onApply={onApply} />

          {siblings.length > 1 && (
            <div>
              <div className="section-title">同じ機種（{siblings.length}台）</div>
              <table className="table-units">
                <tbody>
                  {siblings.map((x, i) => {
                    const onTray = ops.isOnTray(data, x);
                    return (
                      <tr key={x.id} className={x.id === unit.id ? 'me' : ''}>
                        <td className="mono small">{i + 1}</td>
                        <td>{onTray ? '仮置き' : <button className="btn" style={{ height: 28 }} onClick={() => { onSelectPlace(x.place!.itemId); onClose(); }}>{ops.placeName(data, x.place)}</button>}</td>
                        <td><StatusLabel status={x.status} /></td>
                        <td className="small muted">{x.memo}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {err && <div className="err">{err}</div>}
        </div>
        <div className="dialog-foot">
          <button className="btn lg danger" onClick={remove}>この1台を削除</button>
          <div style={{ display: 'flex', gap: 8 }}>
            <button className="btn lg" onClick={onClose}>閉じる</button>
            <button className="btn lg primary" onClick={save} disabled={!dirty || busy}>保存</button>
          </div>
        </div>
      </div>
      {zoomPhoto && <Lightbox id={zoomPhoto} onClose={() => setZoomPhoto(null)} />}
    </div>
  );
}

function PhotoTile({ id, onZoom, onDelete }: { id: string; onZoom: (id: string) => void; onDelete: () => void }) {
  const url = useThumbUrl(id); // 写真タイルはサムネイル。押したときだけ元の写真
  return (
    <div className="photo">
      {url ? <img src={url} alt="機器の写真" onClick={() => onZoom(id)} /> : null}
      <button className="del" aria-label="写真を外す" onClick={onDelete}>×</button>
    </div>
  );
}

function Lightbox({ id, onClose }: { id: string; onClose: () => void }) {
  const url = useFullPhotoUrl(id); // 閉じるとメモリから解放
  return <div className="lightbox" onClick={onClose}>{url && <img src={url} alt="機器の写真（拡大）" />}</div>;
}
