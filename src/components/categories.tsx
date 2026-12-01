import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { deriveColors, type CatColors } from '../lib/colors';
import type { CategoryDef } from '../lib/types';

/** 色を計算済みの区分 */
export type ResolvedCat = CategoryDef & CatColors;

interface Cats { list: ResolvedCat[]; get: (id: string) => ResolvedCat }

const UNKNOWN: CategoryDef = { id: '', label: '未分類', initial: '?', color: '#6B7672' };
const resolve = (c: CategoryDef): ResolvedCat => ({ ...c, ...deriveColors(c.color) });

const Ctx = createContext<Cats>({ list: [], get: () => resolve(UNKNOWN) });

export function CategoryProvider({ categories, children }: { categories: CategoryDef[]; children: ReactNode }) {
  const value = useMemo<Cats>(() => {
    const list = categories.map(resolve);
    const map = new Map(list.map((c) => [c.id, c]));
    const unknown = resolve(UNKNOWN);
    return { list, get: (id) => map.get(id) ?? { ...unknown, id } };
  }, [categories]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** 区分の一覧と、IDから区分を引く関数 */
export const useCats = () => useContext(Ctx);
