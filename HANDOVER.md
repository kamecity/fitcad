# FitCAD 引継ぎドキュメント（HANDOVER）

最終更新日時: 2026-12-17
共通仕様正本: `..\common\ENVIRONMENT.md` / `..\common\AGENTS.md`（全アプリ共通「0バイト空応答 HTTP 404」方針を含む）
対象リポジトリ: `https://github.com/kamecity/fitcad.git`（`main` ブランチ）

---

## 1. 技術スタックおよび構成

- **プロダクト名**: `FitCAD`（システム識別子: `fitcad` / 本番ドメイン予定: `fitcadapp.com`）
- **フレームワーク**: Next.js 16.5.0（App Router, `output: "standalone"`, `poweredByHeader: false`）+ React 19 + TypeScript + Tailwind CSS 4 + Zod
- **DB**: Prisma 6.19.3 + PostgreSQL（ローカル `127.0.0.1:5432`、DB名 `fitcad`、`embedded-postgres` / `docker-compose.yml` 対応）
- **ローカル開発ポート**: `3020`（`ooicp`: 3000、`vancierge`: 3000、`ooidoc`: 3010、`mac`: 5173/4173 と競合しない専用ポート）
- **認証方式**: Firebase Authentication（Googleログイン、基本スコープのみ）＋ サーバーサイド HMAC 署名セッションクッキー（ローカル開発時は `NODE_ENV === "development"` 限定の検証ログインボタン対応）
- **マルチテナント体系**: 8桁テナントコード（アプリ番号2桁 `24` + テナント番号6桁）、個人も1名テナントとして統一管理。4プラン（`PERSONAL_FREE`, `PERSONAL_PAID`, `CORPORATE_FREE`, `CORPORATE_PAID`）＋ 法人3ロール（課金IDカウントはCAD利用権保持者のみ）＋ 3層クォータ管理。
- **公開ルート（正常 `200` 維持）**:
  - 公開画面: `/`（LP）、`/login`、`/v/[token]`（有効なQR共有トークンのみ。無効時は0バイト404）
  - 公開 API: `/api/public/share/[token]`、`/api/auth/*`
- **制限エリアおよび 0 バイト HTTP 404 制御**:
  - `src/proxy.ts` および `src/lib/stealth-404.ts` にて、未定義パス、未ログインの会員エリア（`/projects`, `/editor/[drawingId]`, `/settings`）、許可固定IP（`43.244.58.126`）または承認済み端末＋最高権限ロールを満たさない `/sysadmin` および `/api/sysadmin/*` アクセスをすべて **ボディ完全空（0 バイト）の HTTP 404**（`x-robots-tag: noindex, nofollow, noarchive` および `cache-control: no-store` のみ）で遮断する。
