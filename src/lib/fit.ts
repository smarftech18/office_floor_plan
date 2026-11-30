// ===== ラックの段に機器ラベルが入るかの計算 =====
// 略称 → 頭文字 → 「+n」 の順に、入るところまで縮める

export const CHIP_H = 14; // 1行の高さ(px)
const GAP = 2;
const INITIAL_W = 13;
const MORE_W = 22;

/** 略称チップの幅の目安(px) */
export const textChipWidth = (s: string) => 6 + Array.from(s).reduce((a, ch) => a + (ch.charCodeAt(0) < 128 ? 6.3 : 10.5), 0);

/** 幅 availW・最大 lines 行に、順に並べて何個入るか */
export function countThatFit(widths: number[], availW: number, lines: number): number {
  let line = 1;
  let x = 0;
  let n = 0;
  for (const w of widths) {
    const need = (x ? GAP : 0) + w;
    if (x + need > availW) {
      line++;
      if (line > lines || w > availW) break;
      x = w;
    } else x += need;
    n++;
  }
  return n;
}

export type ShelfFit<T> = { mode: 'text' | 'initial'; shown: T[]; more: number };

export function fitShelf<T>(items: T[], shortOf: (t: T) => string, availW: number, lines: number): ShelfFit<T> {
  if (countThatFit(items.map((t) => textChipWidth(shortOf(t))), availW, lines) === items.length) return { mode: 'text', shown: items, more: 0 };
  if (countThatFit(items.map(() => INITIAL_W), availW, lines) === items.length) return { mode: 'initial', shown: items, more: 0 };
  const k = Math.max(0, Math.min(items.length - 1, countThatFit([...items.map(() => INITIAL_W), MORE_W], availW, lines) - 1));
  // k 個 + 「+n」 が入るように、+nの分を含めて再確認
  let shown = k;
  while (shown > 0 && countThatFit([...Array(shown).fill(INITIAL_W), MORE_W], availW, lines) < shown + 1) shown--;
  return { mode: 'initial', shown: items.slice(0, shown), more: items.length - shown };
}
