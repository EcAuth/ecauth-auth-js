import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    // 実ブラウザのテストは Playwright で動かす
    exclude: [...configDefaults.exclude, 'tests/browser/**'],
  },
});
