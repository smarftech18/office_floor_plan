// ===== 区分の色：ベース色1つから、ラベルの背景色・文字色を自動で作る =====

type RGB = [number, number, number];

export const hexToRgb = (hex: string): RGB => {
  let h = hex.trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  if (!/^[0-9a-fA-F]{6}$/.test(h.slice(0, 6)) || Number.isNaN(n)) return [107, 118, 114];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

export const rgbToHex = ([r, g, b]: RGB) => '#' + [r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('').toUpperCase();

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** 相対輝度（WCAG） */
export function luminance([r, g, b]: RGB): number {
  const f = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** コントラスト比（1〜21） */
export function contrast(a: string, b: string): number {
  const la = luminance(hexToRgb(a)), lb = luminance(hexToRgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];
const INK = '#1C2321';

export interface CatColors {
  solid: string; // ベース色（点・頭文字マス）
  onSolid: string; // ベース色の上の文字色
  bg: string; // ラベルの背景（薄い色）
  fg: string; // ラベルの文字（濃い色）
}

/** ベース色から、読みやすさ（コントラスト4.5以上）を保ったラベル色を作る */
export function deriveColors(base: string): CatColors {
  const rgb = hexToRgb(base);
  const solid = rgbToHex(rgb);
  const bg = rgbToHex(mix(rgb, WHITE, 0.8));
  let t = 0.35;
  let fg = rgbToHex(mix(rgb, BLACK, t));
  while (contrast(fg, bg) < 4.5 && t < 0.95) { t += 0.05; fg = rgbToHex(mix(rgb, BLACK, t)); }
  const onSolid = contrast('#FFFFFF', solid) >= 3 ? '#FFFFFF' : INK;
  return { solid, onSolid, bg, fg };
}

/** 区分の色として選びやすい候補（明るさも色相も離してある） */
export const PRESET_COLORS = ['#2563EB', '#D97706', '#059669', '#7C3AED', '#DB2777', '#0891B2', '#DC2626', '#65A30D', '#92400E', '#6B7672'];
