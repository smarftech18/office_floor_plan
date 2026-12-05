import { useEffect, useRef, useState, type ReactNode } from 'react';
import { STATUS } from '../lib/constants';
import { useNearViewport, useThumbUrl } from '../lib/photos';
import type { Category, Model, UnitStatus } from '../lib/types';
import { useCats } from './categories';

export function CatTag({ cat, children }: { cat: Category; children: ReactNode }) {
  const c = useCats().get(cat);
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
  // 一覧の小さな写真：サムネイルを、画面に見えてから読み込む
  const ref = useRef<HTMLSpanElement>(null);
  const near = useNearViewport(ref);
  const url = useThumbUrl(model?.photoIds[0], near);
  return (
    <span ref={ref} className="thumb">
      {url ? <img src={url} alt="" decoding="async" /> : <CameraIcon />}
    </span>
  );
}

/**
 * 数値・文字の入力欄。入力中は反映せず、Enter かフォーカスが外れたときに確定する
 * （入力途中の値で部屋が縮んだりしないように）
 */
export function CommitInput({ value, onCommit, type = 'text', className = 'input', ariaLabel, step, min, width, focusToken, id, onFinish }: {
  value: string; onCommit: (v: string) => void; type?: 'text' | 'number'; className?: string; ariaLabel?: string; step?: number; min?: number; width?: number;
  focusToken?: number; // 値が変わるたびにフォーカスして全選択する
  id?: string;
  onFinish?: () => void; // 確定・取り消しのあと（変更がなくても）呼ぶ
}) {
  const [draft, setDraft] = useState(value);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => setDraft(value), [value]);
  useEffect(() => { if (focusToken) { ref.current?.focus(); ref.current?.select(); } }, [focusToken]);
  const commit = () => { if (draft !== value) onCommit(draft); onFinish?.(); };
  return (
    <input
      ref={ref} id={id}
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
