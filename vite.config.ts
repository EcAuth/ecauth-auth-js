import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import dts from 'vite-plugin-dts';

// 画面部品のスタイルシートは、JS に含めずに 1 ファイルとして配る。
// プラグインは <link> で読み込み、店舗は後から読み込んだ CSS で上書きできる。
const stylesheet = (): Plugin => ({
  name: 'ecauth-stylesheet',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'ecauth-auth.css',
      source: readFileSync('src/ui.css', 'utf8'),
    });
  },
});

export default defineConfig({
  plugins: [dts({ rollupTypes: true }), stylesheet()],
  build: {
    lib: {
      entry: 'src/index.ts',
      name: 'EcAuth',
      formats: ['es', 'umd'],
      fileName: (format) => `ecauth-auth.${format === 'es' ? 'esm' : 'umd'}.js`,
    },
  },
});
