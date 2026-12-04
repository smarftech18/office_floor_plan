import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * ビルドした dist/index.html に CSP（Content-Security-Policy）を入れる。
 * - スクリプトは、埋め込んだアプリ本体（ハッシュが一致するもの）だけ実行を許す
 * - 外部への通信・外部の画像/フォント/スクリプトの読み込みは、すべて禁止
 * 開発サーバー（npm run dev）では入れない（開発用の通信が止まるため）
 */
function cspPlugin(): Plugin {
  let outDir = 'dist';
  return {
    name: 'workroom-csp',
    apply: 'build',
    enforce: 'post',
    configResolved(c) { outDir = resolve(c.root, c.build.outDir); },
    closeBundle() {
      const file = resolve(outDir, 'index.html');
      let html = readFileSync(file, 'utf8');
      const hashes = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
        .map((m) => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
      const policy = [
        "default-src 'none'",
        `script-src ${hashes.join(' ')}`,
        "style-src 'unsafe-inline'", // 画面の配置に style 属性を使うため
        'img-src blob: data:', // 写真（ブラウザ内に保存したもの）だけ
        "connect-src 'none'",
        "font-src 'none'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
      ].join('; ');
      html = html.replace(/<head>/i, `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
      writeFileSync(file, html);
    },
  };
}

// ビルド結果を dist/index.html の1ファイルにまとめる（ダブルクリックで開ける）
export default defineConfig({
  plugins: [react(), viteSingleFile(), cspPlugin()],
  base: './',
});
