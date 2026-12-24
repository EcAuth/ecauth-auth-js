import { defineConfig } from '@playwright/test';

// ビルドした UMD（dist/）を実ブラウザで動かす。先に pnpm run build が要る。
export default defineConfig({
  testDir: 'tests/browser',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { browserName: 'chromium' },
});
