// ショートカットの表示（Mac と Windows で書き分け）
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

export const KEY = IS_MAC
  ? { undo: '⌘Z', redo: '⌘⇧Z', copy: '⌘C', paste: '⌘V', dup: '⌘D', del: 'delete' }
  : { undo: 'Ctrl+Z', redo: 'Ctrl+Y', copy: 'Ctrl+C', paste: 'Ctrl+V', dup: 'Ctrl+D', del: 'Delete' };
