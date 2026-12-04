// ===== アプリの状態管理（元に戻す・やり直す・変更履歴・版・自動保存） =====
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { initialData } from './constants';
import { deletePhotos, listPhotoIds, loadState, saveState } from './db';
import { photoIdsIn, uid } from './ops';
import { sanitizeData, sanitizeSaved } from './sanitize';
import type { LayoutData, LogEntry, SavedState, Snapshot } from './types';

const MAX_UNDO = 100;
const MAX_LOG = 300;

/** 元に戻す／やり直すの1件：その時点のデータと、何の操作だったか */
export interface HistEntry {
  data: LayoutData;
  text: string;
}

export interface StoreState {
  data: LayoutData;
  past: HistEntry[]; // 末尾ほど新しい。text はそこから先に進めた操作の名前
  future: HistEntry[]; // 先頭ほど近い。text はやり直す操作の名前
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
      return { ...s, data: a.data, past: [...s.past, { data: before, text: a.text }].slice(-MAX_UNDO), future: [], log: [entry(a.text), ...s.log].slice(0, MAX_LOG) };
    }
    case 'preview':
      return { ...s, data: a.data };
    case 'undo': {
      if (!s.past.length) return s;
      const prev = s.past[s.past.length - 1];
      return { ...s, data: prev.data, past: s.past.slice(0, -1), future: [{ data: s.data, text: prev.text }, ...s.future], log: [entry(`元に戻した：${prev.text}`), ...s.log].slice(0, MAX_LOG) };
    }
    case 'redo': {
      if (!s.future.length) return s;
      const [next, ...rest] = s.future;
      return { ...s, data: next.data, past: [...s.past, { data: s.data, text: next.text }], future: rest, log: [entry(`やり直した：${next.text}`), ...s.log].slice(0, MAX_LOG) };
    }
    case 'load':
    {
      // 保存データや読み込んだファイルは、壊れていても画面が止まらないよう検査・修復してから使う
      const saved = sanitizeSaved(a.saved);
      return { data: saved.data, past: [], future: [], log: saved.log, snapshots: saved.snapshots };
    }
    case 'snapshotSave': {
      const snap: Snapshot = { id: uid('s'), name: a.name, at: new Date().toISOString(), data: s.data };
      return { ...s, snapshots: [snap, ...s.snapshots], log: [entry(`版「${a.name}」を保存`), ...s.log].slice(0, MAX_LOG) };
    }
    case 'snapshotRestore': {
      const snap = s.snapshots.find((x) => x.id === a.id);
      if (!snap) return s;
      const text = `版「${snap.name}」に戻した`;
      return { ...s, data: sanitizeData(snap.data), past: [...s.past, { data: s.data, text }].slice(-MAX_UNDO), future: [], log: [entry(text), ...s.log].slice(0, MAX_LOG) };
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
      .then(async (saved) => {
        if (saved?.data) dispatch({ type: 'load', saved });
        // 起動時に、どこからも使われていない写真（外した写真など）をブラウザから消す
        const s = sanitizeSaved(saved ?? { data: initialData() });
        const used = photoIdsIn([s.data, ...s.snapshots.map((x) => x.data)]);
        const unused = (await listPhotoIds()).filter((id) => !used.has(id));
        if (unused.length) await deletePhotos(unused);
      })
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
