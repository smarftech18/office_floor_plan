import { useEffect, useState, type ReactNode } from 'react';
import { CAT, STATUS } from '../lib/constants';
import { usePhotoUrl } from '../lib/photos';
import type { Category, Model, UnitStatus } from '../lib/types';

export function CatTag({ cat, children }: { cat: Category; children: ReactNode }) {
  const c = CAT[cat];
  return <span className="tagchip" style={{ background: c.bg, color: c.fg }} title={typeof children === 'string' ? children : undefined}>{children}</span>;
}

export function StatusLabel({ status }: { status: UnitStatus }) {
  if (status === 'ok') return null;
  const s = STATUS[status];
  return <span className="status" style={{ color: s.color }}>● {s.label}</span>;
}

export function CameraIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#6B7672" strokeWidth="1.8" aria-hidden="true">
      <path d="M4 7h3l2-3h6l2 3h3v12H4z" /><circle cx="12" cy="13" r="3.5" />
    </svg>
  );
}

export function Thumb({ model }: { model: Model | undefined }) {
  const url = usePhotoUrl(model?.photoIds[0]);
  return url ? <img className="thumb" src={url} alt="" /> : <span className="thumb"><CameraIcon /></span>;
}

/**
 * 数値・文字の入力欄。入力中は反映せず、Enter かフォーカスが外れたときに確定する
 * （入力途中の値で部屋が縮んだりしないように）
 */
export function CommitInput({ value, onCommit, type = 'text', className = 'input', ariaLabel, step, min, width }: {
  value: string; onCommit: (v: string) => void; type?: 'text' | 'number'; className?: string; ariaLabel?: string; step?: number; min?: number; width?: number;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = () => { if (draft !== value) onCommit(draft); };
  return (
    <input
      className={className} type={type} value={draft} step={step} min={min} aria-label={ariaLabel} style={width ? { width } : undefined}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        if (e.key === 'Escape') { setDraft(value); (e.target as HTMLInputElement).blur(); }
      }}
    />
  );
}

export function SearchIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>;
}

export const fmtTime = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const hm = `${p(d.getHours())}:${p(d.getMinutes())}`;
  return d.toDateString() === today.toDateString() ? hm : `${d.getMonth() + 1}/${d.getDate()} ${hm}`;
};
