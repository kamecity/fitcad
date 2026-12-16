# FitCAD

日本国内の中小ゼネコンおよび現場施工管理向け 2D CAD システム（Web版 / 将来デスクトップ `.exe` 差分同期対応設計）。

## 技術スタック
- **Frontend / Backend**: Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS 4
- **ORM / Database**: Prisma 6 + PostgreSQL (`127.0.0.1:5432/fitcad`)
- **Authentication**: Firebase Authentication (Google Sign-In, 最小OAuthスコープ) + Server Session Cookie
- **Local Dev Port**: `http://localhost:3020`

## ローカル起動手順
1. 環境変数ファイルを準備（`.env.example` を `.env` にコピーして設定）
2. 依存パッケージのインストール:
   ```bash
   npm install
   ```
3. ローカル PostgreSQL 起動および `fitcad` DB 作成:
   ```bash
   npm run db:ensure
   ```
   （PostgreSQL が未起動の場合は別ターミナルで `npm run db:local` を実行）
4. マイグレーション適用・初期シード投入:
   ```bash
   npx prisma migrate deploy
   npm run db:seed
   ```
5. 開発サーバー起動（Port `3020`）:
   ```bash
   npm run dev
   ```

## 共通仕様の参照
- 全社共通の開発環境および「0バイト空応答 HTTP 404」セキュリティ基準については `../common/ENVIRONMENT.md` および `../common/AGENTS.md` を参照してください。
