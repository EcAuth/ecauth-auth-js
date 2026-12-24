# CLAUDE.md

このファイルは Claude Code (claude.ai/code) がこのリポジトリで作業する際のガイダンスを提供します。

## プロジェクト概要

`@ecauth/auth-js` は EcAuth のクライアントサイド認証ライブラリ（npm パッケージ）。
WebAuthn（パスキー）の authenticate/register をブラウザ上で実行するためのヘルパーを提供する。

## 技術スタック

- TypeScript (ES2020)
- Vite (ライブラリモード、ESM + UMD 出力)
- Vitest + jsdom (テスト)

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
│   ├── signal.test.ts
│   └── webauthn.test.ts
├── dist/                 # ビルド成果物（gitignore）
│   ├── ecauth-auth.esm.js
│   ├── ecauth-auth.umd.js
│   └── index.d.ts
├── package.json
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

## 配布

GitHub Release を公開すると、`publish.yml` が npm、GitHub Release の添付ファイル、CDN に配置する。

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
