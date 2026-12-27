# CLAUDE.md

このファイルは Claude Code (claude.ai/code) がこのリポジトリで作業する際のガイダンスを提供します。

## プロジェクト概要

`@ecauth/auth-js` は EcAuth のクライアントサイド認証ライブラリ（npm パッケージ）。
WebAuthn（パスキー）の authenticate/register をブラウザ上で実行するためのヘルパーを提供する。

## 技術スタック

- TypeScript (ES2020)
- Vite (ライブラリモード、ESM + UMD 出力)
- Vitest + jsdom (ユニットテスト)
- Playwright + @simplewebauthn/server (ブラウザテスト)

## 開発コマンド

```bash
# 依存関係インストール
npm install

# 型チェック
npm run lint

# テスト実行
npm run test

# ビルド
npm run build

# ブラウザテスト（ビルドした UMD を使うので、先にビルドする）
npx playwright install --only-shell chromium   # 初回だけ
npm run test:browser
```

## ディレクトリ構成

```
ecauth-auth-js/
├── src/
│   ├── index.ts          # エクスポート集約
│   ├── base64url.ts      # Base64URL encode/decode
│   ├── error.ts          # サーバーのエラーを表す EcAuthError
│   ├── signal.ts         # WebAuthn Signal API
│   └── webauthn.ts       # WebAuthn authenticate/register
├── tests/
│   ├── base64url.test.ts
│   ├── browser/          # 実ブラウザのテスト（Playwright）
│   ├── signal.test.ts
│   └── webauthn.test.ts
├── dist/                 # ビルド成果物（gitignore）
│   ├── ecauth-auth.esm.js
│   ├── ecauth-auth.umd.js
│   └── index.d.ts
├── package.json
├── playwright.config.ts
├── tsconfig.json
├── vite.config.ts
└── vitest.config.ts
```

## 利用方法

### UMD（EC-CUBE プラグイン等の `<script>` タグ）

```html
<script src="ecauth-auth.umd.js"></script>
<script>
  EcAuth.webauthn.authenticate({ optionsUrl, verifyUrl, csrfToken });
</script>
```

### ESM（モダンバンドラー）

```javascript
import { webauthn } from '@ecauth/auth-js';
await webauthn.authenticate({ optionsUrl, verifyUrl });
```

## テストの分担

- **ユニットテスト**: 関数ごとの動作。ブラウザとサーバーは模擬
- **ブラウザテスト**: ビルドした UMD を Chromium と仮想認証器で動かし、送ったデータを第三者の実装
  （`@simplewebauthn/server`）で検証する。EcAuth やプラグインには依存させない
  （互いの公開を待つ循環を作らないため）
- **EcAuth・EC-CUBE との結合**: EcAuth リポジトリのプラグイン結合 E2E で確かめる

## 配布

GitHub Release を公開すると、`publish.yml` が npm、GitHub Release の添付ファイル、CDN に配置する。

- npm への公開は Trusted Publishing を使い、トークンは持たない。npmjs.com の `@ecauth/auth-js` の
  Settings に、`EcAuth/ecauth-auth-js` の `publish.yml` を登録してある（`npm publish` の許可が要る）
- EC-CUBE プラグインは 0.2.0 から、ビルド済みの UMD ファイルを**同梱して**読み込む
- CDN は、0.1.3 を読み込む配布済みのプラグインと、EC-CUBE 以外での利用のために残す。1 回のデプロイで
  全ファイルが入れ替わるので、過去の版が欠けたままデプロイしない（`publish.yml` が確かめて止める）

## 関連リポジトリ

- [EcAuth](https://github.com/EcAuth/EcAuth) — IdentityProvider メインアプリケーション
- [ec-cube4-ecauth](https://github.com/EcAuth/ec-cube4-ecauth) — EC-CUBE 4系プラグイン（UMD を利用）
- [ec-cube2-ecauth](https://github.com/EcAuth/ec-cube2-ecauth) — EC-CUBE 2系プラグイン

## コーディング規約

- 行末の空白は削除
- 改行コードは LF
