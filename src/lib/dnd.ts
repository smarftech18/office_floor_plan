// ===== 機器のドラッグ＆ドロップ（右パネル・仮置き・平面図のラベル → ラックの段・仮置き） =====
import { useState, type DragEvent } from 'react';

export const UNIT_MIME = 'application/x-workroom-unit';

export const isUnitDrag = (e: DragEvent) => Array.from(e.dataTransfer.types).includes(UNIT_MIME);

/** ドラッグ元に付ける */
export const unitDragProps = (unitId: string) => ({
  draggable: true,
  onDragStart: (e: DragEvent) => {
    e.stopPropagation();
    e.dataTransfer.setData(UNIT_MIME, unitId);
    e.dataTransfer.setData('text/plain', unitId);
    e.dataTransfer.effectAllowed = 'move';
  },
});

/** 落とし先に付ける（パネルの段・仮置き用）。over が true の間は強調表示する */
export function useUnitDrop(onDrop: (unitId: string) => void) {
  const [over, setOver] = useState(false);
  const props = {
    onDragOver: (e: DragEvent) => {
      if (!isUnitDrag(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (!over) setOver(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (!(e.currentTarget as Node).contains(e.relatedTarget as Node)) setOver(false);
    },
    onDrop: (e: DragEvent) => {
      const id = e.dataTransfer.getData(UNIT_MIME);
      setOver(false);
      if (!id) return;
      e.preventDefault();
      onDrop(id);
    },
  };
  return { over, props };
}
