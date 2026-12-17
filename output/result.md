# FitCAD フェーズ1 初期構築 完了レポート

- **実施日時**: 2026-12-17
- **プロダクト名**: `FitCAD`（識別子: `fitcad` / 本番ドメイン予定: `fitcadapp.com`）
- **作業ディレクトリ**: `C:\Users\AIWORKER-R\Documents\work\fitcad`
- **GitHub リポジトリ**: `https://github.com/kamecity/fitcad.git`（ブランチ: `main`）
- **共通仕様正本**: `..\common\ENVIRONMENT.md`（2026-12-17 最新化済） / `..\common\AGENTS.md`

---

## 1. 実行したタスクの要約・設定内容・起動URL

### 1.1 ローカルポート割当およびDB構成（既存アプリとの競合回避）
- **ローカル開発サーバー URL**: `http://localhost:3020`（`0.0.0.0:3020` 待機。`ooicp`: 3000、`vancierge`: 3000、`ooidoc`: 3010、`mac`: 5173/4173 と一切競合しない専用ポート）
- **ローカル PostgreSQL 接続先**: `postgresql://postgres:postgres@127.0.0.1:5432/fitcad?schema=public`（専用データベース `fitcad` を自動作成・マイグレーション適用・シード投入済）

### 1.2 マルチテナント・権限・3層クォータ設計（タスクB）
1. **8桁テナントID体系**:
   - アプリ番号2桁（デフォルト `24`）＋ テナント番号6桁の計8桁コード（例: 個人検証 `24100001`、法人検証 `24482915`）で一意採番。個人契約も内部構造上は「1名テナント」として統一管理。
   - テナント単位で `featureFlags`、`brandSettings`（OEM/ホワイトラベル用）、`externalIntegration`（基幹ポータル `ooicp` 連携用）を分離保持。
2. **4種プラン・法人3ロール設計**:
   - プラン: `PERSONAL_FREE`（広告あり・`.exe`不可）、`PERSONAL_PAID`（広告なし・`.exe`可）、`CORPORATE_FREE`（広告あり・`.exe`不可）、`CORPORATE_PAID`（広告なし・`.exe`可・法人管理機能）。
   - 法人3ロール:
     - `ADMIN_AND_USER`（管理者兼務ユーザ: 管理＋CAD利用権あり → **課金IDカウント対象**）
     - `CAD_USER`（利用ユーザ: CAD利用権のみ → **課金IDカウント対象**）
     - `ADMIN_ONLY`（管理者ユーザ: 管理設定のみ・CAD利用権なし → **課金IDカウント対象外**）
3. **3層クォータ制御**:
   - 第1層: `SystemConfig`（個人無料: **図面100枚 / DB 100MB**、法人無料: **図面1,000枚 / DB 1,000MB**）
   - 第2層: `/sysadmin` からのプラン別一括上書き・テナント個別上書き（`Tenant.quotaMaxDrawings` / `quotaMaxDbBytes`）
   - 第3層: `/settings` 法人管理画面からのユーザー別上限配分（`User.allocatedMaxDrawings` / `allocatedMaxDbBytes`）

### 1.3 アクセス制御・ステルス0バイト404・認証導線（タスクC）
- **ステルス応答ルール完全準拠**: `next.config.ts`（`poweredByHeader: false`）および `src/proxy.ts` + `src/lib/stealth-404.ts` により、未認可アクセス・無効QRトークン・未定義パスすべてに対してボディ完全空（**0バイト**）の HTTP `404`（ヘッダは `x-robots-tag: noindex, nofollow, noarchive` と `cache-control: no-store` のみ、`content-type` / `set-cookie` / `x-powered-by` 非出力）を返却。
- **公開ルート（`/`・`/login`・`/v/[token]`）**:
  - `/`: FitCAD プロダクト紹介ページ（LP）。ヘッダーおよびメインCTAから `/login` へ遷移。
  - `/login`: Firebase Auth Googleログイン（過剰なOAuthスコープ要求なし、初回ログイン時は自動で1名テナント＋`PERSONAL_FREE` をプロビジョニングして `/projects` へ遷移）＋ **`NODE_ENV === "development"` 限定のローカル開発専用ログインボタン**（本番ビルド時はUI非表示かつAPIも0バイト404で完全無効化）。
  - `/v/[token]`: ログイン不要のQR閲覧専用ビュー（ズーム・パン・レイヤー表示切替・2点間距離計測・パスコード認証対応。無効/期限切れトークン時は0バイト404）。
- **会員エリア & システム管理者画面**:
  - `/projects`（図面管理）、`/editor/[drawingId]`（2D CADエディタ）、`/settings`（契約主体別設定・法人メンバー管理）
  - `/sysadmin`（許可固定IP `43.244.58.126` または承認済み端末のOR条件 ＋ `SYSADMIN` ロールで保護。8桁テナント発行、法人入金消込、3層クォータ設定・一括変更、無料枠広告配信管理、承認端末管理、代理ログイン機能を実装）

### 1.4 9言語多言語対応・ダークモード対応（タスクD）
- `ja`, `en`, `zh-CN`, `zh-TW`, `ko`, `vi`, `my`, `id`, `fil` の全9言語辞書およびキー整合性検証スクリプト（`npm run verify:i18n`）を実装。
- システム設定連動＋ライト/ダーク手動切替に対応し、ダークモード時はCADキャンバスの背景および黒系線色を自動反転表示（出力データの実色は保持）。

### 1.5 図面管理・2D CADエディタ・JWW/DXF互換・オフライン同期基盤（タスクE）
- **図面管理（`/projects`）**: 階層フォルダ（作成・名称変更・移動・削除）、図面新規作成、同フォルダ複製・別フォルダコピー、リビジョン履歴保存・復元切替、単体 `.jww` / `.dxf` ダウンロード、選択図面およびフォルダ単位の `.zip` 一括出力、有効期限・パスコード・無効化制御付きQR共有発行。
- **2D CADエディタ（`/editor/[drawingId]`）**:
  - **PCモード**: ホイールズーム、中ボタンドラッグ / `Space`ドラッグパン、`Shift`直交ロック、数値ダイレクト入力、OS/ブラウザ予約キー非競合の単キーショートカット、入力欄フォーカス時の自動一時停止、ワンクリックでのショートカットON/OFF切替。
  - **タブレットモード**: マルチタッチ（ピンチズーム、2本指パン、2本指タップUndo）、指で隠れないオフセット拡大ルーペ表示、指離し確定（Lift-to-Commit）、画面内テンキー。
  - **作図・編集機能**: 吸着スナップ（端点・中点・交点・垂線・通り芯）、整列（アライン6方向）、数値指定X/Y移動・回転・現場基準座標配置、レイヤー管理（ByLayer属性・追加・削除・名変・表示・ロック・同一/別レイヤーコピー・基準点コピー＆貼付）、線分・ポリライン・矩形・円・円弧・多角形・通り芯・オフセット・トリム・フィレット・壁交差包絡処理・寸法線（水平/垂直/平行）・引出線・雲マーク・ハッチング・多言語テキスト、図面枠フレーム＆連動パラメータ入力表、躯体×設備レイヤー重ね合わせ干渉チェック、CP932・建築特殊記号（`⌀`, `±`, `㎡`）正規化対応 JWW/DXF パーサー＆エクスポーター。
- **将来拡張（有料プラン `.exe` オフライン同期基盤）**: `SyncChangeLog` テーブルおよび `/api/sync/pull`・`/api/sync/push` 差分同期APIを実装済。

---

## 2. 新規作成・変更したファイルパス一覧

### FitCAD リポジトリ（`C:\Users\AIWORKER-R\Documents\work\fitcad`）
- `package.json`, `tsconfig.json`, `next.config.ts`, `eslint.config.mjs`, `.gitignore`, `.env.example`, `docker-compose.yml`
- `AGENTS.md`, `HANDOVER.md`, `README.md`
- `prisma/schema.prisma`, `prisma/seed.ts`, `prisma/migrations/20261216233148_init_fitcad_schema/migration.sql`
- `scripts/start-local-postgres.mjs`, `scripts/ensure-local-db.mjs`, `scripts/verify-i18n.ts`
- `src/proxy.ts`
- `src/lib/stealth-404.ts`, `src/lib/prisma.ts`, `src/lib/session.ts`, `src/lib/auth-guard.ts`, `src/lib/quota.ts`, `src/lib/firebase-client.ts`
- `src/lib/cad/types.ts`, `src/lib/cad/geometry.ts`, `src/lib/cad/operations.ts`, `src/lib/cad/renderer.ts`, `src/lib/cad/jww-dxf.ts`
- `src/i18n/dictionaries.ts`
- `src/components/AppPreferencesProvider.tsx`, `src/components/MemberHeader.tsx`
- `src/app/globals.css`, `src/app/layout.tsx`, `src/app/not-found.tsx`, `src/app/page.tsx`
- `src/app/login/page.tsx`, `src/app/login/LoginClient.tsx`
- `src/app/projects/page.tsx`, `src/app/projects/ProjectsClient.tsx`
- `src/app/editor/[drawingId]/page.tsx`, `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/settings/page.tsx`, `src/app/settings/SettingsClient.tsx`
- `src/app/sysadmin/page.tsx`, `src/app/sysadmin/SysadminClient.tsx`
- `src/app/v/[token]/page.tsx`, `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/app/api/auth/google/route.ts`, `src/app/api/auth/dev-login/route.ts`, `src/app/api/auth/logout/route.ts`, `src/app/api/auth/me/route.ts`
- `src/app/api/projects/route.ts`, `src/app/api/folders/route.ts`, `src/app/api/folders/[folderId]/route.ts`
- `src/app/api/drawings/route.ts`, `src/app/api/drawings/import/route.ts`, `src/app/api/drawings/export-zip/route.ts`
- `src/app/api/drawings/[drawingId]/route.ts`, `src/app/api/drawings/[drawingId]/copy/route.ts`, `src/app/api/drawings/[drawingId]/revisions/route.ts`, `src/app/api/drawings/[drawingId]/export/route.ts`, `src/app/api/drawings/[drawingId]/share/route.ts`
- `src/app/api/share/[shareId]/route.ts`, `src/app/api/public/share/[token]/route.ts`, `src/app/api/ads/route.ts`
- `src/app/api/settings/profile/route.ts`, `src/app/api/settings/tenant/route.ts`, `src/app/api/settings/users/route.ts`, `src/app/api/settings/users/[userId]/route.ts`
- `src/app/api/sync/pull/route.ts`, `src/app/api/sync/push/route.ts`
- `src/app/api/sysadmin/overview/route.ts`, `src/app/api/sysadmin/tenants/route.ts`, `src/app/api/sysadmin/tenants/[tenantId]/route.ts`, `src/app/api/sysadmin/quotas/route.ts`, `src/app/api/sysadmin/billing/route.ts`, `src/app/api/sysadmin/ads/route.ts`, `src/app/api/sysadmin/devices/route.ts`, `src/app/api/sysadmin/impersonate/route.ts`, `src/app/api/sysadmin/stop-impersonate/route.ts`
- `output/result.md`

### 共通ドキュメント更新
- `C:\Users\AIWORKER-R\Documents\work\common\ENVIRONMENT.md`（ポート `3020`・DB `fitcad`・セクション `4.5 fitcad` 追記）

---

## 3. DBスキーマ変更および環境変数追加の有無
- **DBスキーマ**: 新規データベース `fitcad` に全10モデル（`SystemConfig`, `AdminApprovedDevice`, `AdCampaign`, `Tenant`, `CorporateBillingRecord`, `User`, `Folder`, `Drawing`, `DrawingRevision`, `ShareLink`, `SyncChangeLog`）を新規マイグレーション適用済。
- **環境変数**: `.env.example` に `DATABASE_URL`, `FITCAD_SESSION_SECRET`, `FITCAD_APP_CODE`, `NEXT_PUBLIC_ENABLE_DEV_LOGIN`, `ADMIN_ALLOWED_IPS`, `ADMIN_ALLOWED_DEVICE_IDS`, `ALLOW_LOCALHOST_SYSADMIN`, `INITIAL_SYSADMIN_EMAIL`, `NEXT_PUBLIC_FIREBASE_*` を定義（秘匿値は Git 管理外）。

---

## 4. 動作確認結果および確認手順

### 実測検証結果
- `npm run verify:i18n`: 全9言語・53キー完全同期 OK
- `npm run lint`: エラー 0 件・警告 0 件 OK
- `npm run build`: Next.js 16 本番ビルド成功 OK
- **本番モード（`npm run start`）ステルス404実測**:
  - 公開ページ `/` (`200`), `/login` (`200`), 有効QR `/v/demo-site-qr-s101-token` (`200`)
  - 未定義パス `/unknown-xyz` (`status=404`, `bytes=0`), `/robots.txt` (`status=404`, `bytes=0`)
  - 未ログイン会員ページ `/projects`, `/editor/nonexistent`, `/api/projects` (`status=404`, `bytes=0`)
  - 外部IPからの `/sysadmin` (`status=404`, `bytes=0`)
  - 無効QRトークン `/v/invalid-token-999999` (`status=404`, `bytes=0`)
  - 本番モード時の `/api/auth/dev-login` (`status=404`, `bytes=0`)
  - すべての404応答において `x-robots-tag: noindex, nofollow, noarchive` と `cache-control: no-store` のみが付与され、`content-type` / `set-cookie` / `x-powered-by` が一切出力されないことを確認済。
- **開発モード（`npm run dev`）業務フロー実測**:
  - ローカル開発ログイン（個人プラン `24100001` および 法人有料＋SysAdmin `24482915`）、法人3名中課金対象2シートの正確な集計、`.dxf` / `.jww` / `.zip` エクスポート出力、外部IP時でも承認済み端末Cookie提示で `/sysadmin` が通過するOR条件動作を確認済。

### ローカル確認手順
1. `cd C:\Users\AIWORKER-R\Documents\work\fitcad`
2. `npm run db:ensure`（PostgreSQL未起動時は `npm run db:local`）
3. `npm run dev` を実行し、ブラウザで `http://localhost:3020` を開く。
4. トップLPから「ログイン」を押下し、「ローカル開発専用ログイン（個人プラン検証）」または「ローカル開発専用ログイン（法人有料＋システム管理者）」でログインして `/projects`、`/editor/[drawingId]`、`/settings`、`/sysadmin`、および `/v/demo-site-qr-s101-token` を確認する。

### 今後の残課題（フェーズ2以降）
- GCP プロジェクト / Cloud SQL / Cloud Run 本番インフラ作成および Firebase Web API キー本番値の設定・GitHub Actions 自動デプロイワークフロー接続
- 有料プラン向け Tauri + TypeScript + SQLite デスクトップ（`.exe`）クライアント実装と `/api/sync/pull`・`/api/sync/push` 接続

---

## 5. ローカル開発サーバー接続調査・常駐起動対応（2026-12-17 追記）

- **接続不可の原因**:
  - 前回フェーズの自動テスト完了時に一時検証用サーバープロセスを終了処理（`taskkill`）していたため、ポート `3020` で待機中の Next.js プロセスが存在しない状態となっていた（コードエラー・ポート競合・DB接続エラー・環境変数不備はなし）。
- **確認・対応内容**:
  1. **ポート・プロセス確認**: ポート `3020` に他プロセスの占有がないことを確認。
  2. **PostgreSQL・環境変数確認**: ローカル PostgreSQL（`127.0.0.1:5432`）が稼働中であり、`fitcad` DB への Prisma 接続（シード済みテナント2件）および `.env`・`package.json`（`next dev -H 0.0.0.0 -p 3020`）が正常であることを確認。
  3. **常駐起動および疎通確認**: `npm run dev` をバックグラウンド常駐デーモン（`0.0.0.0:3020` / PID `33572`）として起動し、停止せず維持している状態で以下を実測確認。
     - `GET http://localhost:3020/`（公開LP）: `HTTP 200`
     - `GET http://localhost:3020/login`（ログイン画面）: `HTTP 200`
     - 未ログイン時の `GET http://localhost:3020/projects`: `HTTP 404`（0バイト空応答維持）
     - `POST http://localhost:3020/api/auth/dev-login`（ローカル開発ログイン）→ `{"ok":true,"redirectTo":"/projects"}` および認証クッキー付与後の `GET http://localhost:3020/projects`: `HTTP 200`

