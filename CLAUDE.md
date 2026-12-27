# CLAUDE.md

このファイルは Claude Code (claude.ai/code) がこのリポジトリで作業する際のガイダンスを提供します。

## プロジェクト概要

`@ecauth/auth-js` は EcAuth のクライアントサイド認証ライブラリ（npm パッケージ）。
WebAuthn（パスキー）の authenticate/register をブラウザ上で実行するためのヘルパーと、
パスキーの画面部品（スタイルシートと `EcAuth.ui`）を提供する。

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
│   ├── ui.css            # 画面部品のスタイルシート（dist/ecauth-auth.css として配る）
│   ├── ui.ts             # 画面部品の動き（EcAuth.ui）
│   └── webauthn.ts       # WebAuthn authenticate/register
├── tests/
│   ├── base64url.test.ts
│   ├── browser/          # 実ブラウザのテスト（Playwright）
│   ├── signal.test.ts
│   ├── ui.test.ts
│   └── webauthn.test.ts
├── dist/                 # ビルド成果物（gitignore）
│   ├── ecauth-auth.css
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
- **画面部品**: 見た目の好みではなく、読めること（コントラスト比）・押せること（高さ）・店舗が
  上書きできることを、明るい背景・濃い背景・要素を装飾するテーマの 3 通りで数値で確かめる
  （`tests/browser/ui.spec.ts`）
- **EcAuth・EC-CUBE との結合**: EcAuth リポジトリのプラグイン結合 E2E で確かめる

## 画面部品の決まり

- 文字と枠線のボタンは店舗の色と書体を継承する。色を自分で決めるのは、背景と文字を組で持つ部品
  （知らせ、塗りつぶしたボタン）だけにする
- セレクタはクラス 1 つだけにする。詳細度を上げると店舗が上書きできず、`:where()` で 0 にすると
  テーマの `button { ... }` に負けて読めなくなる。例外は、部品の状態（`:hover`、`[aria-current]`、
  `[data-ecauth-tone]` など）と、部品の内側の要素（`.ecauth-ui-choice > input` など）を指すとき。
  祖先の `data-ecauth-tone` を条件にするときは、条件だけを `:where()` に入れて詳細度を上げない
- 文字を `opacity` で薄くしない。継承した文字色が薄めの店舗で、読めなくなる。補足は大きさで区別する
- 文言と HTML は持たない。Twig と Smarty で書き方が違い、翻訳もプラグイン側で行うため
- **パスキーのアイコンは同梱しない**。FIDO Alliance の商標で、利用規約に同意して入手するもの。
  色の変更は認められていないので `currentColor` で塗らず、黒と白のファイルを `applyTone()` で切り替える。
  似せた自作のアイコンも作らない

## 配布

GitHub Release を公開すると、`publish.yml` が npm、GitHub Release の添付ファイル、CDN に配置する。

- npm への公開は Trusted Publishing を使い、トークンは持たない。npmjs.com の `@ecauth/auth-js` の
  Settings に、`EcAuth/ecauth-auth-js` の `publish.yml` を登録してある（`npm publish` の許可が要る）
- EC-CUBE プラグインは 0.2.0 から、ビルド済みの UMD ファイルを**同梱して**読み込む。0.3.0 からは
  スタイルシート（`ecauth-auth.css`）も同梱する
- CDN は、0.1.3 を読み込む配布済みのプラグインと、EC-CUBE 以外での利用のために残す。1 回のデプロイで
  全ファイルが入れ替わるので、過去の版が欠けたままデプロイしない（`publish.yml` が確かめて止める）

## 関連リポジトリ

- [EcAuth](https://github.com/EcAuth/EcAuth) — IdentityProvider メインアプリケーション
- [ec-cube4-ecauth](https://github.com/EcAuth/ec-cube4-ecauth) — EC-CUBE 4系プラグイン（UMD を利用）
- [ec-cube2-ecauth](https://github.com/EcAuth/ec-cube2-ecauth) — EC-CUBE 2系プラグイン

## コーディング規約

- 行末の空白は削除
- 改行コードは LF
