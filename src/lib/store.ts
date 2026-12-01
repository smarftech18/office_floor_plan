// ===== アプリの状態管理（元に戻す・やり直す・変更履歴・版・自動保存） =====
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { initialData } from './constants';
import { loadState, saveState } from './db';
import { normalizeData, uid } from './ops';
import type { LayoutData, LogEntry, SavedState, Snapshot } from './types';

const MAX_UNDO = 100;
const MAX_LOG = 300;

export interface StoreState {
  data: LayoutData;
  past: LayoutData[];
  future: LayoutData[];
  log: LogEntry[];
  snapshots: Snapshot[];
}

export type Action =
  | { type: 'apply'; data: LayoutData; text: string; before?: LayoutData }
  | { type: 'preview'; data: LayoutData }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'load'; saved: SavedState }
  | { type: 'snapshotSave'; name: string }
  | { type: 'snapshotRestore'; id: string }
  | { type: 'snapshotDelete'; id: string };

const entry = (text: string): LogEntry => ({ at: new Date().toISOString(), text });

export function reducer(s: StoreState, a: Action): StoreState {
  switch (a.type) {
    case 'apply': {
      const before = a.before ?? s.data;
      if (before === a.data) return s;
      return { ...s, data: a.data, past: [...s.past, before].slice(-MAX_UNDO), future: [], log: [entry(a.text), ...s.log].slice(0, MAX_LOG) };
    }
    case 'preview':
      return { ...s, data: a.data };
    case 'undo': {
      if (!s.past.length) return s;
      const prev = s.past[s.past.length - 1];
      return { ...s, data: prev, past: s.past.slice(0, -1), future: [s.data, ...s.future], log: [entry('元に戻した'), ...s.log].slice(0, MAX_LOG) };
    }
    case 'redo': {
      if (!s.future.length) return s;
      const [next, ...rest] = s.future;
      return { ...s, data: next, past: [...s.past, s.data], future: rest, log: [entry('やり直した'), ...s.log].slice(0, MAX_LOG) };
    }
    case 'load':
      return { data: normalizeData(a.saved.data), past: [], future: [], log: a.saved.log ?? [], snapshots: a.saved.snapshots ?? [] };
    case 'snapshotSave': {
      const snap: Snapshot = { id: uid('s'), name: a.name, at: new Date().toISOString(), data: s.data };
      return { ...s, snapshots: [snap, ...s.snapshots], log: [entry(`版「${a.name}」を保存`), ...s.log].slice(0, MAX_LOG) };
    }
    case 'snapshotRestore': {
      const snap = s.snapshots.find((x) => x.id === a.id);
      if (!snap) return s;
      return { ...s, data: normalizeData(snap.data), past: [...s.past, s.data].slice(-MAX_UNDO), future: [], log: [entry(`版「${snap.name}」に戻した`), ...s.log].slice(0, MAX_LOG) };
    }
    case 'snapshotDelete':
      return { ...s, snapshots: s.snapshots.filter((x) => x.id !== a.id) };
  }
}

export const toSaved = (s: StoreState): SavedState => ({ version: 1, data: s.data, log: s.log, snapshots: s.snapshots });

/** 状態とその操作。変更は0.4秒後にまとめてIndexedDBへ保存する */
export function useStore() {
  const [state, dispatch] = useReducer(reducer, undefined, () => ({ data: initialData(), past: [], future: [], log: [], snapshots: [] }));
  const [ready, setReady] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    loadState()
      .then((saved) => { if (saved?.data) dispatch({ type: 'load', saved }); })
      .catch((e) => setSaveError('保存データを読み込めませんでした: ' + String(e)))
      .finally(() => setReady(true));
  }, []);

  useEffect(() => {
    if (!ready) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      saveState(toSaved(state)).then(() => setSaveError(null)).catch((e) => setSaveError('保存に失敗しました: ' + String(e)));
    }, 400);
  }, [ready, state.data, state.log, state.snapshots]); // eslint-disable-line react-hooks/exhaustive-deps

  /** データを変更して履歴に残す */
  const apply = useCallback((data: LayoutData, text: string, before?: LayoutData) => dispatch({ type: 'apply', data, text, before }), []);

  return { state, dispatch, apply, ready, saveError };
}
