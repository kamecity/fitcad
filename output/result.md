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


---

## 6. 機能改修・UI高密度化・QR埋め込み版固定PDF・JWW正規バイナリ出力対応（2026-12-17 追記）

### 6.1 実施内容（全5項目）

1. **新規図面作成の初期状態選択（白紙／図面枠あり）**
   - `src/app/projects/ProjectsClient.tsx` の新規図面作成モーダルおよび `POST /api/drawings`（`src/app/api/drawings/route.ts`）、初期ドキュメント生成 `createInitialCadDocument`（`src/lib/cad/types.ts`）を改修。
   - **白紙（`blank`）**: サンプル躯体図形も外枠も配置せず、`01_通り芯`〜`05_寸法注記` の基本5レイヤーのみ（`entities: []`, `titleBlock.enabled: false`）でエディタを起動。
   - **図面枠あり（`framed`）**: サンプル躯体図形は一切入れず、選択した用紙サイズ（`A4` / `A3` / `A2` / `A1`）・向き（横 `landscape` / 縦 `portrait`）・縮尺（`1:20`〜`1:200` 等）に応じた外枠および表題欄フレームのみを配置して起動。

2. **用紙サイズ・向き・縮尺の独立設定と印刷・PDF出力対応**
   - 図面データの実寸座標（ワールド座標 mm）と出力設定（`PrintConfig`: 用紙サイズ `A4`/`A3`/`A2`/`A1`、向き `landscape`/`portrait`、実寸縮尺 `1:10`〜`1:500` または `fit` 用紙自動フィット、図面枠表示有無、QR埋め込み有無）を分離。
   - `src/lib/cad/pdf-print.ts`（`jsPDF` + 高解像度オフスクリーン Canvas レンダラ）および `src/lib/cad/renderer.ts` の `overrideFrameSpec` により、同一の図面データから「普段はA4確認」「現場掲示用にA3/A2/A1へ拡大印刷・PDF出力」をエディタ上部ヘッダーの `印刷 / PDF` モーダルから即座に実行可能に実装。

3. **レイヤー一覧・図面一覧の密度改善（1行コンパクト化）**
   - **レイヤー一覧（`src/app/editor/[drawingId]/CadEditorClient.tsx` 右パネル）**: 従来の2段構成・広い余白を廃止し、**1レイヤー1行**（`色・線種チップ` / `レイヤー名` / `表示アイコン（目）` / `ロックアイコン` / `編集メニューボタン`）に圧縮。線種変更・名称変更・削除はクリック展開メニュー内に収納。
   - **図面一覧（`src/app/projects/ProjectsClient.tsx`）**: カード型から高密度1行テーブル表示へ刷新し、1行に `チェックボックス` / `図面番号` / `図面名称` / `最新Rev` / `更新日` / 主要操作ボタン（`開く`・`コピー`・`QR`・`版固定PDF`・`JWW`・`DXF`）を集約。

4. **QRコードの図面枠埋め込みと「最新版追従／版固定」・版固定PDF保管導線**
   - **DBスキーマ拡張**: `ShareLink` モデルに `pinnedRevisionNo Int?` を追加し、マイグレーション `20261217135028_add_share_link_pinned_revision` を適用。
   - **QR共有発行オプション**: 共有モーダルおよびAPI（`POST /api/drawings/[drawingId]/share`）で **「最新版に自動追従」**（`pinnedRevisionNo = null`）または **「この版（Rev）で固定」**（指定 `revisionNo` を記録）を選択可能に改修。閲覧ビュー `/v/[token]` および `POST /api/public/share/[token]` では、版固定トークンの場合は図面が後にRev更新されても `DrawingRevision` スナップショットから固定当時の版を正確に返却し、画面上部に `版固定 (Rev.X)` / `最新版追従` バッジを表示。
   - **図面枠へのQR埋め込み**: エディタ右パネル `図面枠表` タブおよび出力処理にて、`/v/[token]` のQRコードを表題欄内（または右上・左下・キャンバス上の任意クリック指定位置）へ埋め込んでキャンバス描画・ブラウザ印刷・PDF出力に対応。紙の印刷物からもタブレット画面上からも直接カメラ読取でWeb閲覧ビューへ遷移可能。
   - **ワンクリック「版固定PDF」ダウンロード**: 図面一覧の各行およびQR共有モーダルの各リンクに `版固定PDF` ボタンを配置し、版固定QRトークン（未発行時は自動発行）を埋め込んだ証跡保管用PDFをワンクリックでダウンロード可能に実装。

5. **JWWダウンロードファイルが Jw_cad で開けない問題の原因特定と改修**
   - **原因**: 初期実装の `.jww` エクスポーターが `JwwData.` マジックバイト後に独自テキスト表現（`#FITCAD_JWW_INTERCHANGE_V1`）を出力しており、Jw_cad 本来の Microsoft MFC `CArchive` バイナリシリアライズ構造（`CJwwHeader` ＋ `CObList` ポリモーフィック `CData` レコード群）と不一致であったため。
   - **対応内容**: `src/lib/cad/jww-dxf.ts` を全面刷新し、以下2系統を実装。
     1. **正規 Jw_cad Ver.600（`JW_DATA_VERSION = 600`）MFC `CArchive` バイナリ `.jww` 入出力**:
        - Jw_cad Ver.700 は Jw_cad 8系（CP932）と 10.01以降（UTF-16LE `CString`）で文字エンコーディング分岐が生じるため、Jw_cad 6.x〜10.x の全世代で一貫して CP932 バイナリとして読み込める **Ver.600 仕様**を採用。
        - ヘッダ部: `"JwwData."`（8バイト）＋ バージョン `600`（`DWORD`）＋ メモ文字列 ＋ 用紙サイズコード（A0〜A4 / 2A〜5A）＋ 書込レイヤグループ/レイヤ ＋ 16グループ×16レイヤ状態・縮尺テーブル ＋ 寸法環境設定・グリッド・256レイヤ名称・16グループ名称・表示/ペンカラー/線種ピッチ設定・SXF拡張257色テーブル・SXF拡張33線種テーブル・文字種設定を正規オフセット順でバイナリ出力。
        - エンティティリスト部: MFC `CObList` 件数出力、`wNewClassTag (0xFFFF)` ＋ スキーマ番号 ＋ クラス名（`CDataSen`, `CDataEnko`, `CDataMoji`, `CDataSunpou`）および2回目以降の `wClassTag (0x8000 | pid)` クラスPID参照管理、ならびに実寸座標（mm）から Jw_cad 用紙座標（`実寸mm / レイヤグループ縮尺分母`・用紙中心基準）への座標変換を実装。
     2. **Jw_cad 高互換 AutoCAD R12（`AC1009` / CP932）`.dxf` 出力の強化**:
        - `$ACADVER = AC1009`、`$DWGCODEPAGE = dos932`、`$EXTMIN` / `$EXTMAX`、`LTYPE` テーブル（`CONTINUOUS` / `DASHED` / `CENTER` / `DOT`）、`LAYER` テーブル、全エンティティへの明示的3D Z座標（`30` / `31` = `0.0`）を備えた CP932 DXF を出力。

---

### 6.2 JWW / DXF 出力検証結果（事実ベースの記録）

- **ローカル環境における実機 `Jw_win.exe` の有無**:
  - 本開発端末（Windows）には `Jw_win.exe`（Jw_cad 実機アプリケーション）がインストールされていないため（`C:\JWW` および Program Files 配下に不在）、GUI実機プロセスの直接起動確認は未実施。
- **代わりに実施したバイナリ仕様検証・実機フィクスチャ相互読込テスト（`npm run verify:jww` / `scripts/verify-jww-dxf.ts`）**:
  1. **実機 Jw_cad 生成バイナリフィクスチャの読込検証**:
     - Jw_cad 実機生成の公開バイナリテストデータ（`minimal-v600.jww`, `minimal-v700.jww`, `solids-v600.jww`）に対し、`parseGenuineJwwBinary` でヘッダ・用紙コード・縮尺・`CObList` クラスPIDテーブル・図形座標がエラーなく正確にデシリアライズできることを確認。
  2. **FitCAD 全主要図形（5レイヤー構成）の `.jww` 出力＆ラウンドトリップ検証**:
     - 線分・矩形・ポリライン・円・円弧・多角形・通り芯（軸線＋丸番号＋ラベル）・寸法線・引出線・雲マーク・ハッチング・CP932日本語および建築特殊記号テキスト（`⌀100`, `±0`, `25.4㎡`）を含むテスト図面を `exportCadToJwwBuffer` で出力。
     - 出力サイズ **19,194 bytes**（マジック `"JwwData."`, `version = 600`）、再読込結果 **5レイヤー・67エンティティ（`CDataSen` 53件、`CDataEnko` 5件、`CDataMoji` 7件、`CDataSunpou` 2件）**、実寸 `5,000mm`（縮尺 `1:100` → 用紙上 `50.0mm`）→ 再読込 `5,000.000mm` の座標一致および建築記号復元を確認。
  3. **現在のネイティブ `.jww` 出力における図形マッピング範囲と制約（事実記載）**:
     - **ネイティブ個別クラス出力**: 線分（`CDataSen`）、円・円弧（`CDataEnko`）、文字（`CDataMoji`）、寸法線（`CDataSunpou`: 補助線・寸法線・寸法値 `CDataMoji` 内包）。
     - **基本線分群への分解出力**: 矩形・ポリライン・多角形・引出線・雲マーク・ハッチング・通り芯記号・図面枠線は、Jw_cad 上で形状欠落なく確実に表示されるよう `CDataSen` / `CDataEnko` / `CDataMoji` のプリミティブ要素へ分解して出力（ブロック参照 `CDataBlock` やソリッド図形 `CDataSolid` としては格納していない）。
     - **QRコード画像**: Jw_cad の外部ビットマップ参照（`^@BM...` ローカルファイルパス依存）は単体 `.jww` ファイル配布時にリンク切れを起こすため、`.jww` / `.dxf` には埋め込まず、Web表示・ブラウザ印刷・PDF出力（版固定PDF含む）側でベクター/高解像度ラスタ描画する設計としている。
     - 万一取引先の Jw_cad 環境プラグイン等で差異が生じた場合も、同画面の **DXF出力（CP932 / AutoCAD R12 `AC1009` 厳格準拠: 出力サイズ 6,965 bytes / 55エンティティ検証済）** で Jw_cad 標準の「DXF読み込み」から確実に開ける二段構えを担保している。

---

### 6.3 今回追加・変更したファイル一覧

- `package.json` / `package-lock.json`（`jspdf` 追加、`npm run verify:jww` スクリプト追加）
- `prisma/schema.prisma`
- `prisma/migrations/20261217135028_add_share_link_pinned_revision/migration.sql`
- `src/proxy.ts`
- `src/lib/cad/types.ts`
- `src/lib/cad/renderer.ts`
- `src/lib/cad/pdf-print.ts`（新規作成: 用紙サイズ・向き・縮尺独立指定のPDF出力＆ブラウザ印刷モジュール）
- `src/lib/cad/jww-dxf.ts`（正規 Jw_cad Ver.600 MFCバイナリ `.jww` 入出力および `AC1009` CP932 `.dxf` 刷新）
- `src/app/api/drawings/route.ts`
- `src/app/api/drawings/[drawingId]/route.ts`
- `src/app/api/drawings/[drawingId]/share/route.ts`
- `src/app/api/public/share/[token]/route.ts`
- `src/app/v/[token]/page.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `scripts/verify-jww-dxf.ts`（新規作成: JWW Ver.600 バイナリ＆AC1009 DXF ラウンドトリップ検証スクリプト）
- `output/result.md`

---

## 7. Jw_cad 実機（`C:\Apps\jww\Jw_win.exe` Ver.10.3.8.0）による公式サンプル突合および実機読込検証（2026-12-18 追記）

### 7.1 公式サンプル `.jww`（全15ファイル）の読込可否とバイナリ構造突合結果

- **検証対象（`C:\Apps\jww\` 同梱の全15ファイル・すべて `JwwData.` Ver.600）**:
  - `Test1.jww`（1,686要素）、`Test2.jww`（71要素）、`Test3.jww`（199要素）、`Test4.jww`（112要素）、`Test5.jww`（89要素）、`Test6.jww`（1,962要素）、`Test7.jww`（4,207要素）、`サンプル.jww`（695要素）、`天空率表.jww`（6,475要素）、`敷地図.jww`（9要素）、`日影図.jww`（1,740要素）、`木造平面例.jww`（780要素）、`Ａマンション25d.jww`（2,232要素）、`Ａマンション平面例.jww`（1,754要素・`CDataSolid` 79件含む）、`Ａマンション立面例.jww`（613要素）
- **パーサー読込可否**:
  - `src/lib/cad/jww-dxf.ts` の `parseGenuineJwwBinary` にて **全15ファイル（合計 22,624 MFCレコード / 空白文字2件を除く 22,622 エンティティ）すべてエラー0件で読込成功**（`npm run verify:jww` に自動回帰検証として組み込み済）。
- **バイナリ構造のバイト単位突合結果と判明した差異**:
  - ヘッダ後半（レイヤ名・グループ名直後から `CObList` 先頭件数ワード直前までの表示設定＋SXF拡張257色/33線種テーブル＋文字種設定ブロック）のバイト長は、公式全15ファイルと FitCAD 出力の双方とも **完全一致（`11,653 bytes` 固定、`schema = 600`、終端ブロック定義リスト `0x0000` まで余剰バイト `0`）** であることを確認。
  - フィールド値の精密比較により以下の4点の初期値差異を特定し、公式 `Jw_win.exe` Ver.600 出力仕様と一致するよう修正した。
    1. **非アクティブレイヤグループ（グループ `1`〜`15`）内の書込レイヤ状態**: 公式 `.jww` では全16グループそれぞれに書込レイヤ（`state = 3`）が1つ存在するのに対し、従来出力はアクティブグループ以外の全レイヤを `state = 2` としていたため、各グループの `groupWriteLay` を `state = 3` に統一。
    2. **プリンタ出力ペン配列（`JWW_PRINTER_PENS`）の補助線色（index `0` / `9`）点半径**: `0.1` → 公式既定値 `1.0` へ修正。
    3. **SXF拡張プリンタペン配列の補助線色（index `256`）点半径**: `0.18` → 公式既定値 `18.0` へ修正。
    4. **2.5D視点水平位置初期値（`m_dEye_H_Ichi_1..3`）**: `0xFFFFFFFF (-1)` → 公式既定値 `-4500` へ修正。

### 7.2 実機 `Jw_win.exe`（Ver.10.3.8.0）での読込検証と実施した修正

5レイヤー構成（`01_通り芯`, `02_躯体壁柱`, `03_建具仕上げ`, `04_設備配管`, `05_寸法注記`）かつ全主要図形（線分・矩形・円・円弧・日本語と建築特殊記号テキスト `躯体実測 ⌀250 ±2mm 120㎡`・寸法線 `4,800` / `7,200`・引出線・雲マーク・ハッチング・通り芯 `X1`/`X2`/`Y1`/`Y2`）を含むテスト図面を出力し、`C:\Apps\jww\Jw_win.exe "<出力ファイル>"` で実機起動＋Win32 ダイアログ監視および描画ウィンドウキャプチャ（`PrintWindow`）による目視検証を実施した。

1. **FitCAD 出力 `.jww`（Ver.600 バイナリ）の実機読込結果**:
   - **読込可否**: **正常読込 OK**（エラーダイアログ・警告ダイアログ一切なし、クラッシュ・ハングなし、ウィンドウタイトル `fitcad_real_test - jw_win` で即時表示）。
   - **描画・文字・座標確認**: 通り芯（一点鎖線＋丸枠＋ラベル `X1`〜`Y2`）、柱矩形、壁線、円、円弧、赤斜線ハッチング、寸法線（`CDataSunpou`: 縦 `4,800` の90度回転文字・横 `7,200`）、引出線、日本語および建築記号（`躯体実測 φ250 ±2mm 120m2`）すべて文字化けや座標崩れなく正確に描画されることを実機画面で確認。
   - **追加改善**: 雲マーク（`cloud`）が従来4本の直線矩形に簡略化されていた点を、外向き連続円弧（`CDataEnko`）による正規の雲マーク形状へ改善し、実機 `Jw_win.exe` 上で雲マークとして描画されることを確認済。

2. **FitCAD 出力 `.dxf`（AutoCAD R12 `AC1009` / CP932）の実機読込結果と修正**:
   - **初回実機テストで判明した不具合（3点）**:
     1. AutoCAD 制御コード `%%C`（`⌀`）・`%%P`（`±`）を `Jw_win.exe` の DXF リーダーが制御コードとして解釈せず、`C250`・`P2mm` のようにリテラル英字 `C` / `P` として描画していた。
     2. ハッチング（`hatch`）が外周4辺のみで内部斜線が出力されていなかったほか、雲マーク（`cloud`）も直線矩形になっていた。
     3. 水平通り芯（`Y1`, `Y2`）の丸番号位置が軸方向ベクトルではなく `y - 200` 固定となっていたため軸線と重なり、また丸枠が通り芯レイヤの `CENTER` 線種を継承して破線円になっていた。
   - **実施した修正**:
     1. CP932 DXF 出力時は `%%C` / `%%P` 変換を行わず、CP932 ネイティブ文字（`φ`, `±`, `°`, `m2`）として直接エンコードするよう修正（DXF インポート側は引き続き `%%C` / `%%P` と実文字の双方を正規化読込可能）。
     2. DXF でもハッチング内部のクリップ済み斜線 `LINE` 群および雲マークの外向き連続 `ARC` 群を出力するよう修正。
     3. DXF の通り芯丸枠を軸始点延長方向へ配置し、丸枠 `CIRCLE` に明示的に `CONTINUOUS` 実線属性を付与。あわせて DXF `HEADER` に `$DIMSCALE` / `$LTSCALE` / `$LIMMIN` / `$LIMMAX`（余白付き）を追加。
   - **修正後の実機再検証結果**: **正常読込 OK**（エラー・警告なし、`躯体実測 φ250 ±2mm 120m2`・`貫通スリーブ φ250（補強筋要確認）` の記号表示、斜線ハッチング、通り芯記号すべて崩れなく描画されることを実機 `Jw_win.exe` 画面で確認済）。

### 7.3 今回変更したファイル一覧
- `src/lib/cad/jww-dxf.ts`
- `scripts/verify-jww-dxf.ts`
- `output/result.md`

---

## 8. ピンチズーム限定化・描画領域最大化・初期1レイヤー化・下端帯状動的連動フレーム改修（2026-12-18 追記）

### 8.1 実施内容（全4項目）

1. **2本指ピンチズーム・パンを図面キャンバス領域のみに限定（ブラウザ全体ズーム禁止）**
   - `src/app/editor/[drawingId]/page.tsx` および `src/app/v/[token]/page.tsx` に `viewport` 設定（`maximumScale: 1, userScalable: false`）を付与。
   - `src/app/editor/[drawingId]/CadEditorClient.tsx` および `src/app/v/[token]/PublicQrViewerClient.tsx` にて、`document` レベルで `gesturestart` / `gesturechange` / `gestureend`、2本指以上の `touchmove`、およびトラックパッドピンチ（`ctrlKey` 付き `wheel`）を `{ passive: false }` で `preventDefault()` することにより、上部ツールバー・左ツール・右パネルを含むページ全体のブラウザズームを完全抑止（UIは常時100%等倍固定）。
   - `canvas` 要素には `touch-action: none` および `{ passive: false }` のネイティブリスナーを適用し、**2本指の中心点（Midpoint）を基準座標として維持**したまま FitCAD キャンバス内のズーム倍率・パン座標のみを更新する変換式へ刷新。

2. **描画領域の最大化（全体表示・フルスクリーン・右パネル初期折りたたみ）**
   - **全体表示（ズームフィット）ボタン**: `computeFitViewport`（`src/lib/cad/renderer.ts`）を追加し、エディタ上部バー（およびQR閲覧ビュー上部バー）に `全体表示` ボタンを配置。初期起動時にも自動フィットを実行し、外枠または全図形がキャンバス内に一発で収まるよう対応。
   - **フルスクリーン表示トグル**: Fullscreen API（`requestFullscreen` / `exitFullscreen` ＋ `fullscreenchange` 同期）による `全画面` / `全画面解除` トグルボタンをエディタ上部バーに配置し、ブラウザのURLバーやタブバーを隠して描画領域を最大化可能に対応。
   - **右パネル初期折りたたみ＋オーバーレイ開閉**: エディタ右パネル（レイヤー・座標配置・図面枠・干渉確認）の常時表示を廃止して初期状態を折りたたみ（非表示）に変更し、画面右端の縦型スリムタブおよび上部 `パネル` ボタンから必要なときだけスライドインオーバーレイドロワーとして開閉できる構成に刷新。

3. **新規図面の初期レイヤーを最小構成（1レイヤーのみ）に変更**
   - `src/lib/cad/types.ts` の `createBaseLayers()` および `createInitialCadDocument()` を改修し、新規図面作成時（白紙／図面枠あり共通）のデフォルトレイヤーを **`0` の1レイヤーのみ** に変更（`src/app/projects/ProjectsClient.tsx` の新規作成モーダル表記およびエディタのレイヤー追加初期名も合わせて調整）。
   - JWW入出力（`src/lib/cad/jww-dxf.ts`）における 16×16 レイヤグループ／レイヤー番号マッピング互換はそのまま維持（`npm run verify:jww` で公式サンプル15件含め通過確認済）。

4. **図面枠（フレーム）の刷新：下端帯状レイアウトと動的データ連動**
   - **下端1行帯状レイアウト**: 右下ボックス型の表題欄を廃止し、`computeBottomTitleStripWorldLayout`（`src/lib/cad/renderer.ts`）により「全体を囲う外枠四角」＋「下端いっぱいに伸びる高さの低い1行（帯状）表題欄」へ刷新。帯内に左から **工事名 / 図面番号 / 図面名称 / 縮尺 / 会社名 / 作成者 / 作成・更新日 / QRコード（有効時・右端セル格納）** を横並び1行で配置し、作図有効面積を最大化。
   - **動的データ連動（設定変更の自動最新反映）**: `applyDynamicFrameMetadata`（`src/lib/cad/types.ts`）および `/settings`（`src/app/settings/SettingsClient.tsx` の会社名・規定工事名・担当者表示名設定）を接続。文字列を図形要素（`entities`）として固定焼き込みせず、エディタ表示・QR閲覧ビュー・ブラウザ印刷・PDF出力（版固定PDF含む）・JWW出力・DXF出力・ZIP一括出力のすべてにおいて、設定画面や図面プロパティの最新値が動的に反映されるよう実装（E2E自動テストにて、既存図面を開き直すだけで設定変更後の会社名・規定工事名が JSON / JWW / DXF すべてに動的反映されることを実測確認済）。

### 8.2 今回変更したファイル一覧
- `src/lib/cad/types.ts`
- `src/lib/cad/renderer.ts`
- `src/lib/cad/jww-dxf.ts`
- `src/app/editor/[drawingId]/page.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/v/[token]/page.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/api/drawings/[drawingId]/route.ts`
- `src/app/api/drawings/[drawingId]/export/route.ts`
- `src/app/api/drawings/export-zip/route.ts`
- `src/app/api/public/share/[token]/route.ts`
- `output/result.md`


---

## 9. 個人設定分離（上部バー簡素化）・線分描画修正・1行ステータスガイド・自動生成マニュアル改修（2026-12-21 追記）

### 9.1 線分が引けなかった原因（事実ベースの特定結果）

1. **タッチ対応 Windows PC での入力モード誤判定（`navigator.maxTouchPoints > 1`）**
   - 改修前の `src/app/editor/[drawingId]/CadEditorClient.tsx` では、端末自動判別ロジックが `mq.matches || navigator.maxTouchPoints > 1` となっていた。
   - Windows 11 PC（タッチパネル搭載ノートPC・ペン入力ドライバ有効環境など）ではマウス操作時でも `navigator.maxTouchPoints` が `10` 等（`> 1`）を返すため、`inputMode = "auto"` の状態で強制的に `effectiveMode = "tablet"`（タブレットモード）と判定されていた。
2. **タブレット判定時の `onMouseDown` 無条件破棄**
   - `<canvas onMouseDown>` の先頭に `if (effectiveMode === "tablet") return;` が入っていたため、`effectiveMode === "tablet"` になった瞬間、PCマウスの左クリック・右クリックイベントがすべて無視され、始点・終点の確定処理（`handleCanvasPointCommit`）に一切到達していなかった。
3. **右クリック終了処理の未接続**
   - `<canvas onContextMenu>` がブラウザ標準メニューの抑止（`e.preventDefault()`）のみを行っており、作図中の始点キャンセル・ポリライン確定・選択解除処理に接続されていなかった。

### 9.2 実施した改修内容（全3タスク）

1. **個人設定の分離（上部バーの簡素化）**
   - `src/components/MemberHeader.tsx` および `src/app/editor/[drawingId]/CadEditorClient.tsx` の上部バーから、常時表示されていた **カラーテーマ切替・9言語切替・CAD入力モード切替（自動判別 / PC / タブレット）** をすべて撤去し、上部バーを主要操作と `/manual` 導線のみに簡素化。
   - `src/components/AppPreferencesProvider.tsx` に `inputMode`（`"auto" | "pc" | "tablet"`、`localStorage` 同期対応）を統合し、`src/app/settings/SettingsClient.tsx` の **「個人設定」セクション** に `表示名`・`表示言語（9言語）`・`カラーテーマ設定`・`CAD入力モード既定値` の4項目を集約。変更時は `/projects`・`/editor/[drawingId]`・`/manual` へ即時反映されることを確認済。

2. **線分描画の修正・PCマウス操作統一・1行ステータスガイドの追加**
   - **マウス操作の確実な動作保証**: 自動タッチ判別を `(pointer: coarse) and (hover: none)` に厳密化するとともに、`<canvas onMouseDown>` から `effectiveMode === "tablet"` によるマウス遮断を廃止（実タッチ直後 450ms 以内のブラウザ合成マウスイベントのみを `lastTouchTimestampRef` で除外）。これにより `navigator.maxTouchPoints = 10` の Windows PC やタブレットモード設定時でも、マウス操作時は確実にPC作図処理が動作するよう修正。
   - **初期レイヤー・座標変換・右クリック終了の統一**: 初期レイヤー `0`（`layer-0`、アンロック・表示・アクティブ）へのフォールバック保証、`screenToWorld` による左クリック始点→左クリック終点確定、および右クリック（`e.button === 2`）と `Esc` キーの共通終了処理（`handleCancelOrFinishCurrentOp`：作図中ステップのキャンセル、2頂点以上ポリラインの確定、選択解除、選択ツール復帰）を統一実装。
   - **1行ステータスガイドバー**: `src/lib/cad/tools-catalog.ts` に全18ツールの待機時／作図中ステップ別ガイド文言を定義し、エディタ画面最下部（`<footer className="shrink-0 h-7 ...">`）に1行ステータスバーを常時配置（例：`線分: 始点を左クリック → 終点を左クリック（Shiftで直交ロック / 右クリックまたはEscで終了）` → 1点目クリック後に `線分 [始点確定済]: 終点を左クリック...` へリアルタイム遷移）。

3. **操作マニュアルの自動生成・常時閲覧（`/manual`・版管理なし）**
   - **自動生成スクリプト**: `scripts/generate-manual.ts` を新設し、コード上の単一ソース（`src/lib/cad/tools-catalog.ts` の全18コマンド・ショートカット・縮尺定義、`src/lib/cad/types.ts` の用紙サイズ定義、`src/i18n/dictionaries.ts` の9言語定義、`prisma/schema.prisma` のクォータ初期値定義）を読み取って `src/generated/manual-data.json` を常に最新の単一版として上書き生成（版管理・履歴保持なし、内容ハッシュ一致時は不要なタイムスタンプ差分を出さない冪等出力）。
   - **常時最新維持**: `package.json` に `"generate:manual"`・`"predev"`・`"prebuild"` を設定し、`npm run dev` / `npm run build` 実行時に自動更新される構成を実装。
   - **閲覧画面（`/manual`）とステルス404・ワンクリック導線**:
     - `src/app/manual/page.tsx` および `src/app/manual/ManualClient.tsx` を新設し、キーワード絞り込み付きで5章構成（①画面構成と初期設定・動的フレーム連動、②図面管理・JWW/DXF/ZIP入出力、③2D CAD基本操作と全18コマンド手順、④独立用紙設定による印刷/PDF出力とQR共有・版固定PDF、⑤共通ショートカット一覧と9言語対応）を表示。
     - `src/proxy.ts` の `MEMBER_EXACT_PATHS` に `/manual` を登録し、未認証アクセス時はボディ完全空（0バイト）の HTTP 404 を返却。
     - `/projects`（上部アクションバーおよび共通ヘッダー）と `/editor/[drawingId]`（上部バー右端 `マニュアル` ボタン）からワンクリックで遷移可能に接続。

### 9.3 検証結果サマリー

- `npm run generate:manual` : **PASS**（`sig=3f8b87e4456d, tools=18, langs=9`）
- `npm run verify:i18n` : **PASS**（9言語 × 54キー完全一致）
- `npx tsc --noEmit` : **PASS**（型エラー 0件）
- `npm run lint` : **PASS**（ESLint エラー・警告 0件）
- `npm run verify:jww` : **PASS**（JWW Ver.600 バイナリ往復・AC1009 CP932 DXF往復・公式サンプル15件全22,622要素パース成功）
- `npm run build` : **PASS**（`prebuild` 自動実行 ＋ Next.js 16.5.0 本番ビルド成功）
- **ブラウザ実機 E2E 検証（`http://localhost:3020` / Headless Chrome CDP、`navigator.maxTouchPoints = 10` 環境）**:
  - 未認証 `GET /manual` → `HTTP 404` / `0 bytes` / `content-type: null` / `x-robots-tag: noindex, nofollow, noarchive` / `cache-control: no-store` 確認済
  - `/projects`・`/editor/[drawingId]` 上部バー簡素化および `/settings`「個人設定」4項目集約を確認済
  - `/projects` → `/manual` および `/editor/[drawingId]` → `/manual` の遷移と全5章表示を確認済
  - `/editor/[drawingId]` で `線分` ツールを選択 → 1回目左クリックで下部1行ガイドが `線分 [始点確定済]` に遷移 → 2回目左クリックで線分エンティティ（`layerId: "layer-0"`, `type: "line"`）が描画・DB保存されること、および作図途中の右クリックで始点がキャンセルされることを実測確認済

### 9.4 今回変更・追加したファイル一覧

- `package.json`
- `scripts/generate-manual.ts`（新規）
- `src/generated/manual-data.json`（新規・自動生成）
- `src/lib/cad/tools-catalog.ts`（新規）
- `src/app/manual/page.tsx`（新規）
- `src/app/manual/ManualClient.tsx`（新規）
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/components/AppPreferencesProvider.tsx`
- `src/components/MemberHeader.tsx`
- `src/i18n/dictionaries.ts`
- `src/proxy.ts`
- `output/result.md`


---

## 10. 作図ツールメニューの上部横並び化と全18ツールへの専用アイコン付与（2026-12-21 追記）

### 10.1 実施した改修内容（全3項目）

1. **左サイド縦型メニューの廃止と上部横並び1列ツールバーへの移動**
   - `src/app/editor/[drawingId]/CadEditorClient.tsx` から左側の縦型 `<aside>` 作図ツールメニューを廃止し、上部ヘッダー直下に **横1列の作図ツールバー**（`<nav aria-label="作図ツールバー">`、`flex items-center gap-1 overflow-x-auto whitespace-nowrap`）として配置（画面幅が狭い環境では横スクロール可能）。
   - 左右の常時占有サイドバーが `0px` となり、図面キャンバス領域が画面左端（`left = 0px`）から右端まで **横幅100%いっぱい**（例：`1440px` 画面でキャンバス幅 `1440px`）を使用できる構成へ拡大。

2. **全18作図ツールへの専用2D CADアイコン付与・省スペース表示・ツールチップ整備**
   - `src/components/CadToolIcon.tsx` を新設し、全18ツール（`選択` / `線分` / `ポリライン` / `矩形` / `円` / `円弧` / `多角形` / `通り芯` / `オフセット` / `トリム` / `フィレット` / `包絡処理` / `寸法線` / `引出線` / `雲マーク` / `ハッチング` / `文字配置` / `距離計測`）に直感的な軽量専用 SVG アイコンを割り当て（自動生成マニュアル `/manual` のコマンド一覧テーブルにも同一アイコンを反映）。
   - `src/lib/cad/tools-catalog.ts` に `shortLabel` および `formatToolTooltip()` を追加。標準画面ではカテゴリ区切り線付きの **「アイコン＋短いラベル」** で1行に一覧表示し、狭い画面幅（`< 640px`）ではアイコン中心の省スペース表示へ自動切替。
   - ホバー時のツールチップ（`title`）に **「ツール名 [ショートカット] ＋ 操作要点」** を表示し、選択中ツールのブルーハイライト（`bg-blue-600 text-white`、`aria-pressed="true"`）を維持。

3. **既存機能との共存実測確認**
   - `http://localhost:3020` 上での Headless Chrome 実機 E2E 検証にて、上部横1列アイコンツールバーからのツール選択、マウス左クリックによる線分作図と右クリックによるキャンセル、最下部1行ステータスガイドバー、右端折りたたみパネル、全体表示（ズームフィット）・全画面トグル、キャンバス限定ピンチズーム制御、および `/manual` 自動生成表示がすべて正常に共存動作することを確認済。

### 10.2 検証結果サマリー

- `npm run generate:manual` : **PASS**（`sig=3831a4f9444a, tools=18, langs=9`）
- `npx tsc --noEmit` : **PASS**（型エラー 0件）
- `npm run lint` : **PASS**（ESLint エラー・警告 0件）
- `npm run verify:jww` : **PASS**
- `npm run build` : **PASS**（`prebuild` 自動実行 ＋ Next.js 16.5.0 本番ビルド成功）
- ブラウザ実測（`1440×900`）：全18ツールがヘッダー直下に横1列（`allSingleRow: true`）かつ全件アイコン・ツールチップ付きで表示され、`canvasLeft: 0` / `canvasWidth: 1440` で横幅100%の描画領域を確認済。

### 10.3 今回変更・追加したファイル一覧

- `src/components/CadToolIcon.tsx`（新規）
- `src/lib/cad/tools-catalog.ts`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/manual/ManualClient.tsx`
- `scripts/generate-manual.ts`
- `src/generated/manual-data.json`（自動更新）
- `output/result.md`


---

## 11. 知財クリーンルーム開発ポリシー明文化・ダイナミック入力（距離・角度・Tab切替）・業界標準2D CAD操作体系の実装（2026-12-21 追記）

### 11.1 実施した改修内容（全4タスク）

1. **知財（IP）クリーンルーム開発ポリシーの明文化と他社登録商標の完全排除**
   - `AGENTS.md` に将来の商用販売を前提とした **「FitCAD 知財（IP）クリーンルーム開発ポリシー（厳守）」**（①独自コードおよび独自アルゴリズムの徹底、②UIおよびアイコンの完全オリジナル化、③他社登録商標の完全排除と一般フォーマット名「JWW形式」「DXF形式」への統一、④一般化された業界標準2D CAD操作概念のみの採用）を明文化。
   - `src/` および `scripts/` 配下の全ファイル（UIツールチップ、エラー文言、自動生成マニュアルデータ、コード内コメント、検証スクリプト）を全件監査し、他社製品名や登録商標を完全に排除して「JWW形式（Ver.600 バイナリ仕様）」「DXF形式（AC1009 / CP932 仕様）」等の一般的な技術仕様表記へ統一（再帰検索で混入 `0件` を確認済）。

2. **ダイナミック入力（作図中の距離・角度リアルタイム表示と `Tab` 切替）**
   - 線分・ポリライン・矩形・円・円弧・多角形・通り芯・移動・複写などの始点確定後、ラバーバンド線付近（カーソル右下追従・`pointer-events-none` でクリック干渉ゼロ）に **距離（mm）** と **角度（°）** のコンパクトなフローティング入力欄を表示（待機時は自動非表示）。あわせてキャンバス上に基準水平線と角度円弧の破線ガイドを描画。
   - マウス移動に連動して距離と角度をリアルタイム更新し、直交モード（`F8` または `Shift`）有効時は `0° / 90° / 180° / 270°` と連動。
   - **`Tab` キー** で「距離（mm）」⇄「角度（°）」の入力対象を切り替え、数値キー入力で片方をロック（`🔒` 表示）したままもう片方をマウス移動または数値入力で指定し、**`Enter` キー**（または左クリック）で確定、**`Esc` または右クリック** で入力ロックと始点を一括キャンセルできる操作フローを実装。

3. **業界標準の2D CAD操作体系の実装**
   - **窓選択／交差選択（`src/lib/cad/geometry.ts`, `src/lib/cad/renderer.ts`）**:
     - 空領域から **左 → 右** へドラッグ：**窓選択**（青色実線枠・半透明青塗り、枠内に完全に含まれる図形のみ選択）。
     - 空領域から **右 → 左** へドラッグ：**交差選択**（緑色破線枠・半透明緑塗り、枠内に含まれるか枠線に交差・接触している図形を選択）。
     - `Shift + 左クリック` で選択追加／個別解除、`Shift + ドラッグ` で追加選択に対応。
   - **スナップ・直交補助（`F3` / `F8`）**:
     - **`F3`**：オブジェクトスナップ（端点 `□`・中点 `△`・交点 `×`・中心 `○`・垂線 `∟`・最近接 `◇`）の ON/OFF トグルおよび種別ごとの明確な幾何マーカー描画を実装。
     - **`F8`**：直交モード（`0° / 90° / 180° / 270°` 固定）の ON/OFF トグル（`Shift` 押下中の一時直交も維持）。
   - **マウス・ホイール・画面操作**:
     - ホイール上下でカーソル位置中心のズームイン／アウト、ホイール押し込みドラッグ（中ボタン）でパン、**ホイールダブルクリック** で全体表示（ズームフィット）、待機時の **`Enter` / `Space`** で直前に実行したコマンドの再実行を実装。
   - **基本コマンドエイリアス入力**:
     - 下端1行ステータスバー左端にコンパクトなコマンド入力欄（フォーカス切替なしの直接英字タイプまたは `/` キー即フォーカス対応）を配置し、`L`（線分）、`PL`（ポリライン）、`REC`（矩形）、`C`（円）、`A`（円弧）、`O`（オフセット）、`TR`（トリム）、`F`（フィレット）、`M`（移動）、`CO`（複写）、`Z`→`Enter`（全体表示）を含む全コマンドエイリアスを実装（`移動 [M]`・`複写 [CO]` は上部横1列アイコンツールバーにも追加し全20ツール構成に拡張）。

4. **マニュアルおよび1行ステータスガイドの自動同期**
   - 下端1行ステータスガイドに `Tab: 距離⇄角度切替`・`F3:スナップON/OFF`・`F8:直交ON/OFF` を常時反映し、`npm run generate:manual` により `/manual` に全20コマンド・ダイナミック入力・窓/交差選択・基本コマンドエイリアス一覧を自動反映。

### 11.2 検証結果サマリー

- `npm run generate:manual` : **PASS**（`sig=f1507e8cd57f, tools=20, langs=9`）
- `npm run verify:i18n` : **PASS**（9言語 × 54キー同期）
- `npx tsc --noEmit` : **PASS**（型エラー 0件）
- `npm run lint` : **PASS**（ESLint エラー・警告 0件）
- `npm run verify:jww` : **PASS**（JWW形式・DXF形式往復検証および参照サンプル15件読込成功）
- `npm run build` : **PASS**（`prebuild` 自動実行 ＋ Next.js 16.5.0 本番ビルド成功）
- `src/`・`scripts/` 内の他社登録商標混入監査 : **0件（PASS）**
- **ブラウザ実機 E2E 検証（`http://localhost:3020` / Headless Chrome CDP）**:
  - `L` → `Enter` で線分起動 → 始点クリック → `6000` → `Tab` → `30` → `Enter` で実寸長 `6000.0 mm`・角度 `30.0°` の線分が正確に作図・保存されることを確認済
  - 空領域の左→右ドラッグ（窓選択：完全包含のみ選択）および右→左ドラッグ（交差選択：部分交差線分を選択）の双方を確認済
  - `F3`／`F8` トグル、中ボタンドラッグパン、中ボタンダブルクリック全体表示、待機時 `Enter` による直前コマンド再実行、`REC`・`Z`→`Enter` エイリアス、および `/manual` の商標ゼロ・最新表示を確認済

### 11.3 今回変更したファイル一覧

- `AGENTS.md`
- `src/lib/cad/geometry.ts`
- `src/lib/cad/renderer.ts`
- `src/lib/cad/tools-catalog.ts`
- `src/lib/cad/operations.ts`
- `src/lib/cad/jww-dxf.ts`
- `src/components/CadToolIcon.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/manual/ManualClient.tsx`
- `scripts/generate-manual.ts`
- `scripts/verify-jww-dxf.ts`
- `src/generated/manual-data.json`（自動更新）
- `output/result.md`


---

## 12. ADバナーのデフォルト非表示化（将来広告スロット構造維持）・各動作完了後の「選択」自動復帰と待機時 `Enter` 再実行（2026-12-21 追記）

### 12.1 実施した改修内容（全3タスク）

1. **ADバナーのデフォルト非表示化と非侵襲広告スロット構造への整理**
   - `src/components/AdSlot.tsx` を新設し、将来の本番リリース時に一般的な外部広告ユニットを差し込むための共通広告スロット構造（`<AdSlot />`）へ一本化。
   - **開発・検証環境での完全デフォルト非表示（余白ゼロ）**：`NEXT_PUBLIC_ENABLE_ADS="true"` かつ広告クライアントID／ユニットIDが明示設定されていない限り完全に `null` を返却し、DOM要素・マージン・余白を一切残さないよう実装（`.env.example` に `NEXT_PUBLIC_ENABLE_ADS="false"` 等を追記、`src/app/api/ads/route.ts` も同フラグ連動で既定 `showAds: false` を返却）。
   - **有料プランでの常時非表示保証**：`PERSONAL_PAID` および `CORPORATE_PAID`（または `showsAds === false`）ではフラグ有効時でも常に `null` を返すガードを実装。
   - **CADエディタからの完全撤去と配置位置限定**：`src/app/editor/[drawingId]/CadEditorClient.tsx`（および `page.tsx`）から従来の `[AD] FitCAD 有料プラン案内` バナーを完全撤去し、CADエディタ内には広告枠を一切置かない構成に統一。`src/app/projects/ProjectsClient.tsx` も画面上部の旧バナーを撤去し、図面一覧下部の作業非干渉位置に `<AdSlot placement="projects-bottom" />`（既定 `null`）のみを配置。

2. **各動作完了後の「選択」モード自動復帰と、待機時 `Enter` での直前コマンド再実行**
   - **直前コマンドの記録（`lastTool`）**：「選択」以外の全作図・編集ツール（線分、ポリライン、矩形、円、円弧、多角形、通り芯、移動、複写、オフセット、トリム、フィレット、包絡処理、寸法線、引出線、雲マーク、ハッチング、文字配置、距離計測）を実行した際、内部状態 `lastTool` に記録。
   - **動作完了後の「選択」自動復帰**：1回の作図・編集動作が完了した時点で、アクティブツールを自動的に **「選択」** モード（`tool = "select"`）へ復帰するよう統一。複数頂点を連続指定するポリラインについても、確定操作（右クリック／`Enter`／`Esc`／上部「ポリライン確定」ボタン）完了時点で自動的に「選択」モードへ復帰するよう実装。
   - **待機時 `Enter`（および `Space`）での即座再実行**：「選択」モードの待機状態（コマンド入力欄・数値入力欄が空）で **`Enter` キー**（または `Space` キー）を押すと、`lastTool` に記録されている直前の動作モードへ即座に復帰。
   - **最下部1行ステータスガイドへの反映**：「選択」モードかつ `lastTool` が存在するとき、最下部1行ステータスバーの先頭に `選択 [V]: Enter: 直前コマンドを再実行（線分 [L]） / ...` の案内をリアルタイム表示。

3. **操作マニュアルの自動同期**
   - `npm run generate:manual` を実行し、`src/generated/manual-data.json` および `/manual`（`src/app/manual/ManualClient.tsx`）に「各動作完了後は選択モードへ自動復帰」「待機時に `Enter` で直前コマンド再実行」の仕様を最新反映。

### 12.2 検証結果サマリー

- `npm run generate:manual` : **PASS**（`sig=9779988f7483, tools=20, langs=9`）
- `npm run verify:i18n` : **PASS**（9言語 × 54キー同期）
- `npx tsc --noEmit` : **PASS**（型エラー 0件）
- `npm run lint` : **PASS**（ESLint エラー・警告 0件）
- `npm run verify:jww` : **PASS**
- `npm run build` : **PASS**（`prebuild` 自動実行 ＋ Next.js 16.5.0 本番ビルド成功）
- **ブラウザ実機 E2E 検証（`http://localhost:3020` / Headless Chrome CDP）**:
  - 個人無料プラン（`PERSONAL_FREE`）ログイン時でも `/projects` および `/editor/[drawingId]`（右パネル展開時含む）に AD バナーや余白が一切表示されないことを確認済
  - `線分` で1本引き終えた直後に自動で `選択` モードへ戻り、下部1行バーに `Enter: 直前コマンドを再実行（線分 [L]）` が表示されることを確認済
  - そのまま待機中に `Enter` を押すと即座に `線分` モードへ復帰し、ダイナミック入力作図後や `ポリライン` 右クリック確定後も自動で `選択` モードへ戻ることを確認済

### 12.3 今回変更・追加したファイル一覧

- `src/components/AdSlot.tsx`（新規）
- `.env.example`
- `src/app/api/ads/route.ts`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/editor/[drawingId]/page.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/lib/cad/tools-catalog.ts`
- `src/app/manual/ManualClient.tsx`
- `src/generated/manual-data.json`（自動更新）
- `output/result.md`


---

## 13. 設定画面のOEM/ooicp連携非表示化・図面の個別削除／一括削除・名称および図面番号変更・新規初期名称自動採番（2026-12-21 追記）

### 13.1 実施した改修内容（全5タスク）

1. **設定画面（`/settings`）の簡素化（OEMブランド・基幹ポータル（ooicp）連携の非表示化）**
   - `src/app/settings/SettingsClient.tsx` の見出しを **`ワークスペース基本設定・図面枠連動`** に簡素化し、一般ユーザー向けフォームから `ブランド表示タイトル（OEM用）` と `基幹ポータル（ooicp）連携識別子` を撤去して、`会社名 / テナント名称（図面枠連動）`・`規定工事名（図面枠の工事名規定値）`・`テナント規定言語` の3項目のみに整理。
   - `src/app/api/settings/tenant/route.ts` でも一般設定保存時に既存の OEM / `ooicp` 設定値を破壊しないよう保護しつつ、既存の DB カラム（`brandSettings` / `externalIntegration`）は維持し、システム管理画面（`/sysadmin`：`src/app/sysadmin/SysadminClient.tsx`・`src/app/api/sysadmin/overview/route.ts`・`src/app/api/sysadmin/tenants/[tenantId]/route.ts`）からのみ対象テナントへ OEM ブランド名および `ooicp` 識別子を設定・変更できるよう整備。

2. **図面管理ダッシュボード（`/projects`）の個別削除・一括削除とクォータ即時更新**
   - **個別削除**：`src/app/projects/ProjectsClient.tsx` の各行「操作」列に **`削除`** ボタンを追加し、確認モーダルを経て `DELETE /api/drawings/[drawingId]` を実行。関連するリビジョン履歴・共有QRリンクの削除、オフライン同期削除ログの記録、およびテナント／作成者の利用クォータ（登録図面数・DB使用容量）の即時再計算を実行。
   - **一括削除**：チェックボックスで1件以上選択中、上部ボタン群（`選択図面をZIP出力 (JWW+DXF)` の右隣）に **`選択図面を削除（N件）`** ボタンを表示。確認モーダルを経て新規バッチ削除API `POST /api/drawings/bulk-delete`（`src/app/api/drawings/bulk-delete/route.ts`、`src/proxy.ts` で未認証時は0バイト HTTP 404 保護）を実行し、ログインユーザーの `tenantId` とCAD操作権限を厳密検証したうえで一括削除・クォータ再計算を実行（他テナント図面ID指定時の遮断を実測確認済）。

3. **図面名称・図面番号の変更機能（動的フレーム連動）**
   - 各行に **`名称変更`** ボタンおよび編集モーダルを追加し、`PATCH /api/drawings/[drawingId]`（`src/app/api/drawings/[drawingId]/route.ts`）にて図面名称と図面番号（空欄時は `-`）を更新可能に実装。
   - 保存時に `cadData.titleBlock` および動的フレーム連動メタデータも同期されるため、キャンバス・印刷・PDF・JWW形式・DXF形式の下端表題欄へ即座に反映されることを確認済。

4. **新規図面作成時の初期名称・初期図面番号の自動採番改善**
   - 従来の `2階 躯体施工図` / `S-201` 固定初期値を廃止し、クライアント（新規作成モーダル起動時）およびサーバー（`POST /api/drawings`）の双方で同一テナント内の既存図面と重複しない初期値を自動採番（初期名称：`新規図面` → 重複時は `新規図面 1`, `新規図面 2`...、初期図面番号：`D-001`, `D-002`... または空欄指定時の `-`）。

5. **操作マニュアルの自動同期**
   - `npm run generate:manual` により `scripts/generate-manual.ts` / `src/generated/manual-data.json` / `src/app/manual/ManualClient.tsx`（`/manual`）へ自動採番・名称変更・個別削除・一括削除の手順を最新反映。

### 13.2 検証結果サマリー

- `npm run generate:manual` : **PASS**（`tools=20, langs=9`）
- `npm run verify:i18n` : **PASS**
- `npx tsc --noEmit` : **PASS**（型エラー 0件）
- `npm run lint` : **PASS**（ESLint エラー・警告 0件）
- `npm run verify:jww` : **PASS**
- `npm run build` : **PASS**（`prebuild` 自動実行 ＋ Next.js 16.5.0 本番ビルド成功）
- **ブラウザ実機 E2E 検証（`http://localhost:3020` / Headless Chrome CDP）**:
  - 未認証 `POST /api/drawings/bulk-delete` が `HTTP 404`・`0 bytes`（ステルス応答）を返すことを確認済
  - `/settings` から OEMブランドおよび基幹ポータル（ooicp）連携が非表示になり、`ワークスペース基本設定・図面枠連動` の3項目のみ表示されることを確認済
  - 新規作成で `新規図面 / D-001` → `新規図面 1 / D-002` → `新規図面 2 / D-003` と連番採番されることを確認済
  - 一覧からの図面名称・図面番号変更（動的フレーム連動）、個別削除、2件チェックからの `選択図面を削除（2件）` 一括削除、クォータ表示の即時増減、および他テナント図面削除の遮断をすべて実測確認済

### 13.3 今回変更・追加したファイル一覧

- `src/app/api/drawings/bulk-delete/route.ts`（新規）
- `src/proxy.ts`
- `src/app/settings/SettingsClient.tsx`
- `src/app/api/settings/tenant/route.ts`
- `src/app/sysadmin/SysadminClient.tsx`
- `src/app/api/sysadmin/overview/route.ts`
- `src/app/api/sysadmin/tenants/[tenantId]/route.ts`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/api/drawings/route.ts`
- `src/app/api/drawings/[drawingId]/route.ts`
- `scripts/generate-manual.ts`
- `src/app/manual/ManualClient.tsx`
- `src/generated/manual-data.json`（自動更新）
- `output/result.md`


---

## 14. 大型改修：プロジェクト3階層化（`work`・外部連携正本ルール・D&D）、編集/閲覧モード自動判定と切替、ピン留めコメント双方向連動、エディタ内図面即時切替、出力時用紙・縮尺一本化と双方向逆算、動的ズーム下限（2026-12-22 追記）

### 14.1 DBマイグレーション適用内容

- **マイグレーション名**: `20261222003547_add_projects_3tier_comments_and_output_defaults`
- **追加・拡張モデル**:
  - `Project`: 3階層の最上位プロジェクト（`isDefaultWork`, `externalProjectId`, `externalSiteCode`, `externalSyncedAt`, `sortOrder`, `deletedAt`）
  - `ProjectMember` / `enum ProjectMemberRole`（`EDITOR` = 編集可 / `VIEWER_COMMENTER` = 閲覧＋コメント可、`externalMemberId`）
  - `Folder` / `Drawing`: `projectId` 外部キー（および `Folder.externalFolderId` / `externalSiteCode`）を追加
  - `DrawingComment` / `DrawingCommentReply` / `enum DrawingCommentStatus`（`OPEN` / `RESOLVED`）：CADエンティティ本体とは完全分離された番号付きピン座標（`pinNo`, `worldX`, `worldY`）・本文・ステータス・返信スレッド
  - `User`: `defaultOutputPaperSize`（既定 `"A3"`）、`defaultOutputScale`（既定 `"1:100"`）、`externalMemberId`

### 14.2 実施した改修内容（全7タスク）

1. **プロジェクト ＞ フォルダ ＞ 図面の3階層化、`work` プロジェクト、外部連携の正本ルール、D&D移動・複製**
   - `src/lib/projects-access.ts` にて、テナントごとに削除・名称変更不可の既定作業用プロジェクト `work`（`isDefaultWork: true`）を自動保証し、未指定図面・既存フォルダを安全に `work` へ紐付ける処理を実装。
   - 外部識別子（`externalProjectId` / `externalSiteCode` / `externalMemberId`）は一般UIおよび一般会員APIレスポンスに一切露出させず、システム管理・内部同期API `POST /api/sysadmin/projects/external-sync` 経由で社内ポータル正本から **プロジェクト名・参加メンバー・権限（`EDITOR` / `VIEWER_COMMENTER`）** を上書き同期する正本優先ルールを実装。連携済みプロジェクトは FitCAD 側での手動変更・削除をロックし、「外部連携により同期管理されています」バッジ・案内を表示。
   - `/projects`（`src/app/projects/ProjectsClient.tsx`）の左ペインを `プロジェクト → フォルダ` の3階層ツリーへ刷新し、プロジェクトの作成・名称変更・削除・メンバー共有設定（非連携プロジェクトのみ）と、図面行（複数チェック一括対応）のドラッグ＆ドロップ移動（通常D&D）および複製（`Ctrl` / `Alt` + D&D または `コピー` モーダル：`POST /api/drawings/batch-transfer`）を実装。

2. **編集 / 閲覧モード切替（PC初期値：編集、タブレット・スマホ初期値：閲覧）**
   - `/editor/[drawingId]` 上部バーに **`編集` / `閲覧`** セグメントトグルを配置。
   - PCアクセス時は **`編集モード`**、タブレット・スマホ幅またはタッチ主体端末では **`閲覧モード`** で自動起動（`VIEWER_COMMENTER` や `ADMIN_ONLY` 等CAD編集権限がない場合は閲覧モード固定）。
   - 閲覧モードでは作図ツールバー・補助バー・選択・移動・削除・コマンド入力・Undo/Redoを非表示・無効化して描画領域を最大化し、パン・ズーム（1本指/左ドラッグ・ホイール・2本指ピンチ）、全体表示（`F`）、全画面表示、レイヤー表示/非表示切替、およびピン留めコメント追加・確認のみを有効化。

3. **閲覧モードのピン留めコメント機能と一覧リスト双方向連動**
   - `GET/POST /api/drawings/[drawingId]/comments` および `POST/PATCH/DELETE /api/drawings/[drawingId]/comments/[commentId]` を新設（`tenantId` およびプロジェクト権限を厳密検証）。JWW形式・DXF形式出力およびデフォルト印刷・PDFには一切混入しない構造を徹底。
   - 閲覧モードの **`コメント追加`** トグルON時のみタップ/クリック位置に番号付きピン（`#1`, `#2`...）を配置し、通常時のパン・ズーム誤タップを防止。
   - PC・タブレット・スマホ共通の **コメント一覧パネル**（`未解決のみ` / `すべて` フィルタ・返信スレッド・未解決バッジ付き）を実装し、**一覧クリック→該当ピン座標へ自動パン＆ハイライト**、**図面上のピンクリック→一覧パネルを開いて該当スレッドへスクロール** の双方向ジャンプと、編集モードでの **`解決済みにする`** 切替を実装。

4. **エディタ内での図面即時切替**
   - エディタ上部バーの図面番号・名称表示をクリック可能なドロップダウン（`InEditorDrawingSwitcher`）にし、現在開いている同じプロジェクト内のフォルダ・図面を最優先表示しつつ、番号・名称・フォルダ名でのインクリメンタル検索で別プロジェクトの図面にも即切替可能に実装。
   - 未保存変更がある場合は確認ダイアログ（`保存して切替` / `破棄して切替` / `キャンセル`）を表示し、切替後も現在の **編集 / 閲覧モード** と **コメント一覧パネルの開閉状態** を引き継ぐ仕組み（React StrictMode 二重マウント耐性付き）を実装。

5. **用紙サイズ・縮尺の出力時設定への一本化とA系フレーム統一・双方向逆算**
   - 新規図面作成モーダルから「用紙サイズ」「向き」「縮尺」の選択欄を廃止し、実寸座標（1:1 mm）キャンバスで即座に作図開始できるように変更。図面フレームはB系を排除し **A系（横長 $\sqrt{2}:1$）** に統一（エディタ上でワンクリック表示/非表示切替可能）。
   - `/settings` の個人設定に **「出力時の既定用紙サイズ（例：A3）」「出力時の既定縮尺（例：1:100）」** を追加し、JWW形式ダウンロード時のダイアログにも既定値を初期表示してその場限りで用紙・縮尺を変更出力できるよう実装。
   - `src/lib/cad/paper-scale-calc.ts` を新設し、印刷/PDFモーダルにて **用紙サイズ選択時は全体が収まる推奨縮尺を自動表示**、**実寸縮尺選択時は必要用紙サイズとはみ出し有無（例：`A3だと収まらないため A2推奨`）を即時表示** する双方向連動を実装。

6. **動的ズーム下限と全体把握（A2/1:100等の大型図面対策）**
   - `src/lib/cad/renderer.ts` に `computeDynamicZoomLimits()` を実装し、従来の固定 `0.003` 下限を撤廃。図面読込直後に外接矩形全体が余白付きで収まる倍率へ自動ズームフィットするとともに、「図面全体の外接矩形が画面の2〜3割（約25%）に収まる倍率」を最小ズーム下限として動的に算出。また `F` キー（および `全体表示 [F]` ボタン）でいつでも全体復帰できるよう整備（フィレットのエイリアスは `FL` / `FIL` へ整理）。

7. **操作マニュアル（`/manual`）の自動同期**
   - `npm run generate:manual` により `scripts/generate-manual.ts` / `src/generated/manual-data.json` / `src/app/manual/ManualClient.tsx` を最新仕様へ自動同期。

### 14.3 検証結果サマリー

- `npm run generate:manual` : **PASS**（`sig=19c00b979259, tools=20, langs=9`）
- `npm run verify:i18n` : **PASS**（9言語 54キー完全一致）
- `npx tsc --noEmit` : **PASS**（型エラー 0件）
- `npm run lint` : **PASS**（ESLint エラー・警告 0件）
- `npm run verify:jww` : **PASS**（JWW Ver.600 バイナリ生成・公式サンプル `.jww` 15件全22,622要素パース成功）
- `npm run build` : **PASS**（Next.js 16.5.0 本番ビルド成功）
- 他社登録商標監査（`src/`・`scripts/`）: **0件**
- **ブラウザ実機 E2E 検証（`http://localhost:3020` / Headless Chrome CDP 全7ステップ PASS）**:
  - `[1/7]` 新規API（`/api/projects`, `/api/drawings/batch-transfer`, `/api/drawings/*/comments`, `/api/sysadmin/projects/external-sync`）および未定義パスの未認可アクセスがすべて `HTTP 404`・`0 bytes`（ステルス応答）であることを確認済
  - `[2/7]` 3階層ツリー（プロジェクト ＞ フォルダ ＞ 図面）、`work` 既定プロジェクト（削除保護）、用紙・縮尺欄を廃止した1:1新規作成モーダル、および HTML5 D&D 移動・`Ctrl+D&D` 複製を実測確認済
  - `[3/7]` `/settings` の既定出力用紙・縮尺保存および一時指定付き JWW バイナリ出力（`JwwData.`）を実測確認済
  - `[4/7]` PC幅（`1440×900`）アクセス時の「編集モード」初期起動と、モバイル幅（`390×844`）アクセス時の「閲覧モード」初期起動（作図ツールバー・コマンド欄非表示）を実測確認済
  - `[5/7]` 閲覧モードでのピン留めコメント `#1` 追加、一覧クリック→ピン中央パンおよびピンクリック→一覧再表示の双方向ジャンプ、DXF出力への非混入、編集モードでの「解決済み」切替を実測確認済
  - `[6/7]` A2/1:100相当（`52,000 × 36,000 mm`）大型図面の自動ズームフィット、動的最小ズーム下限による画面2〜3割までの引き確認、`F` キー全体復帰、印刷モーダルの双方向逆算（`A3` 選択時に `1:200` 推奨、`1:100` 選択時に `A3だと収まらないため A2推奨` 表示）、およびエディタ上部ドロップダウンからの図面切替（モード・コメントパネル開閉状態引き継ぎ）を実測確認済
  - `[7/7]` `/manual` への最新仕様自動反映を確認済

### 14.4 今回変更・追加したファイル一覧

- `prisma/schema.prisma`
- `prisma/migrations/20261222003547_add_projects_3tier_comments_and_output_defaults/migration.sql`（新規）
- `prisma/seed.ts`
- `src/lib/projects-access.ts`（新規）
- `src/lib/cad/paper-scale-calc.ts`（新規）
- `src/components/EditorCommentsAndModals.tsx`（新規）
- `src/proxy.ts`
- `src/app/api/projects/route.ts`
- `src/app/api/projects/[projectId]/route.ts`（新規）
- `src/app/api/sysadmin/projects/external-sync/route.ts`（新規）
- `src/app/api/folders/route.ts`
- `src/app/api/folders/[folderId]/route.ts`
- `src/app/api/drawings/route.ts`
- `src/app/api/drawings/[drawingId]/route.ts`
- `src/app/api/drawings/[drawingId]/copy/route.ts`
- `src/app/api/drawings/[drawingId]/export/route.ts`
- `src/app/api/drawings/import/route.ts`
- `src/app/api/drawings/batch-transfer/route.ts`（新規）
- `src/app/api/drawings/bulk-delete/route.ts`
- `src/app/api/drawings/export-zip/route.ts`
- `src/app/api/drawings/[drawingId]/comments/route.ts`（新規）
- `src/app/api/drawings/[drawingId]/comments/[commentId]/route.ts`（新規）
- `src/app/api/settings/profile/route.ts`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/settings/page.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/editor/[drawingId]/page.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/lib/cad/renderer.ts`
- `src/lib/cad/tools-catalog.ts`
- `scripts/generate-manual.ts`
- `src/app/manual/ManualClient.tsx`
- `src/generated/manual-data.json`（自動更新）
- `output/result.md`

---

## 15. JWW直接パーサーの強化（クリーンルーム方式・オフセットズレ解消・複合縮尺/円弧/非SXF寸法/ブロック対応）

### 15.1 発生事象の原因特定（レコード・ストリーム位置・幾何復元の診断結果）
実建築 `.jww` データおよび同梱サンプル 15 件のバイナリストリーム診断を実施し、以下の複合原因を特定した（クリーンルーム開発ルールを厳守し、外部実行ファイルの逆解析や他社コード流用は一切行わず、公開フォーマット仕様および実 `.jww` バイナリ構造の突合のみで特定）。

1. **`CDataEnko`（円・円弧・楕円）の傾き角・負スイープ角・外接矩形の扱いによる巨大円2個の誤描画とズーム崩壊**
   - JWW 形式の `CDataEnko` は「開始角 `m_dKaishiKakudo` が傾き角 `m_dKatamukiKakudo` 基準の相対角」であり、かつ「円弧角 `m_dEnkoKakudo` に負値（時計回りスイープ）を取り得る」仕様である。
   - 旧パーサーは傾き角と扁平率 `m_dHenpeiRitsu` を破棄し、負のスイープ角のまま `endAngle = startAngle + sweepAngle`（`endAngle < startAngle`）として保存していた。
   - その結果、半径 `R = 11,884,052 mm`（約 11.88 km）・スイープ角 `-0.0041°`（実弧長約 `852 mm` の緩やかな敷地・外構曲線 2 本）が、Canvas2D の `ctx.arc(..., -ent.endAngle, -ent.startAngle)`（反時計回りフラグ省略）で **`359.996°` の巨大円 2 個**として描画されていた。
   - さらに `getEntityBoundingBox()` が部分円弧に対しても全円（`center ± radius`）を返していたため、図面全体の外接矩形が **約 `46,622,224 mm × 29,891,848 mm`（約 46.6 km）** に膨張し、初期ズーム倍率が `0.000021 px/mm` まで縮小されて実図面（約 `83 m × 45 m`）全体が画面中央の **`1.77 px × 0.95 px` の1点**に潰れ、配置図・断面図・面積表・外枠の線分が描画上消失していた。
2. **複合縮尺レイヤーグループ（`1:200` 本図 ＋ `1:1` 図面枠・下端表題欄）の個別乗算による位置・サイズ不整合**
   - JWW 形式では全レイヤーグループの図形が単一の「用紙座標（図寸 mm）」平面上に配置される。実図面ではグループ `2/3/C`（配置図・面積表・断面図）が `1:200`、グループ `1`（方位記号等）が `1:100`、グループ `F`（外枠・下端表題欄）が `1:1` に設定されていた。
   - 旧パーサーがグループごとに異なる `groupScales[g]` を個別乗算したため、`1:1` の外枠・下端表題欄が本図の **1/200 サイズ（`414 mm × 290 mm`）** に縮小されて原点 `(0, 0)` 付近へ凝縮し、表題欄文字も最小フォントサイズに張り付いていた。
3. **Ver.8 系以降の末尾非表示システム設定 `CDataMoji`（`Printer_*` 等）の本文混入**
   - Ver.8 系以降の `.jww` では後方互換維持のため、`m_DataList` 末尾の用紙外座標 `(0, -1000 mm)` に赤系ペン番号で `Printer_Orientation = 0`、`Printer_PaperSize = 0`、`Printer_D2dBMP = 0`、`Printer_BmpZENTAI = 0`、`View_Direct2d = 1`、`Draw_BMPTOUKA = 1` 等の内部設定が `CDataMoji` として格納される。旧パーサーはこれらを通常テキスト図形として取り込んでいたうえ、上記の極小ズーム時に最小 `10 px` クランプと重なって原点付近に赤文字・注記群が塊状に重なっていた。
4. **非 SXF モードの `CDataSunpou`（寸法図形）における未初期化補助点 `m_TenHo1/2` の誤参照**
   - `version >= 420` の `CDataSunpou` で `m_bSxfMode == 0`（標準 JWW 保存）の場合、`m_Sen`（寸法線）と `m_Moji`（`1,500` 等の寸法値文字）のみに実座標が入り、後半の `m_TenHo1/2` には `(0, 0)` や未初期化値が残る。旧パーサーが無条件に `m_TenHo1/2` で `p1, p2` を上書きしていたため、`p1 == p2` や原点 `(0, 0)` への寸法文字崩れが発生していた。
5. **ヘッダースキャン開始位置・`CDataBlock`（ブロック参照）・円ソリッド・ペン色復元の不足**
   - `findJwwEntityListOffset` がオフセット `100`（メモ・レイヤー名領域の前）から走査していたリスク、`CDataBlock` と末尾 `m_DataListList`（`CDataList` ブロック定義）の未展開、`CDataSolid` の円・円環ソリッド（`penStyle >= 101`）未対応、Win32 `COLORREF (0x00BBGGRR)` の固定パレット誤マッピング（6番青ペンが赤 `#dc2626` になっていた問題）、およびレイヤーグループ非表示状態（`gState == 0`）の未反映を確認した。

### 15.2 実施した修正内容
1. **決定論的ヘッダー読取＋Ver.700/800+ 拡張ヘッダー同期（`src/lib/cad/jww-dxf.ts`）**
   - Ver.230〜Ver.600 の全ヘッダー領域（レイヤーグループ状態 `gState`・縮尺・レイヤー名・画面/プリンタペン `COLORREF`・SXF 257色テーブル・文字種サイズ定義）をバイト単位で決定論的に読み進める方式へ刷新（同梱サンプル全 15 ファイルで `deterministicHeaderEndOffset === entityListStartOffset`、誤差 `0` バイトを確認）。
   - Ver.700 以降の拡張ヘッダー領域がある場合は、必ず確定ヘッダー終端 `r.pos` 以降からのみ既知 `CData*` クラスタグ＋件数整合性を検証して `m_DataList` 先頭へ同期するよう修正。
   - MFC `CArchive` の `NEW_CLASS_TAG` / `CLASS_TAG` / `BIG_OBJECT_TAG` / オブジェクト後方参照 PID 管理を `m_DataList` から後続 `m_DataListList`（`CDataList`）まで一貫して継続させ、32-bit / 64-bit `CTime` 差異も後続構造検証で自動判別。
2. **全エンティティ復元・複合縮尺シート統合・異常値ガード（`src/lib/cad/jww-dxf.ts`）**
   - **2パス構成と統一シート縮尺 `unifiedSheetScale`**：全図形を用紙 mm で一次読取後、可視図形の主縮尺（例：`1:200`）を基準シート縮尺として単一平面上で実寸変換することで、`1:1` 図面枠・下端表題欄と `1:200` 配置図・断面図・面積表・`1:100` 方位記号の位置関係をズレなく完全一致させた（単一縮尺図面の 1:1 実寸往復互換も完全維持）。
   - **`CDataEnko` 完全対応**：傾き角 `tilt`・負スイープ角（時計回り→正の反時計回り `[ccwStart, ccwEnd]` 正規化）・扁平率 `flat != 1`（回転楕円ポリライン展開）を実装。さらに `R > 50,000 mm` かつ微小スイープ角の緩曲線は真の円弧上の点列へ直接分割し、10 km 超の中心座標による外接矩形肥大化と描画精度劣化を根絶。
   - **`CDataSunpou` 対応**：SXF 補助点が有効な場合（FitCAD 出力ラウンドトリップ含む）は構造化 `dimension` として復元し、`m_bSxfMode == 0` で補助点未設定の実 JWW 寸法は `m_Sen`（寸法線）＋ `m_Moji`（本来の座標・角度・文字高の寸法文字）として正確に復元。
   - **`CDataBlock` + `CDataList` 再帰展開**：`m_DataListList` のブロック定義を読み取り、挿入基準点・X/Y倍率（左右反転ブロック `scaleX < 0` 時の文字正立補正含む）・回転角のアフィン変換で全子図形を展開。
   - **`CDataSolid` / `CDataTen` / `CDataMoji` / ペン色**：円・円環ソリッド（`penStyle >= 101`）対応、仮点（`m_bKariten != 0`）除外、Ver.8 系非表示設定文字列（`Printer_*` / `View_Direct2d` / `Draw_BMPTOUKA` / `^@BM`）の完全除外、上付き文字 `m^u2` → `㎡` 正規化、ヘッダー `0x00BBGGRR` ペン色の正確な `#rrggbb` 復元、および `NaN` / `Infinity` / 極端な異常座標の検出・警告スキップを実装。
3. **部分円弧の厳密外接矩形と縮小時の文字重なり防止（`src/lib/cad/geometry.ts`, `src/lib/cad/renderer.ts`）**
   - `getEntityBoundingBox()` および `hitTestEntity()` で部分円弧のスイープ区間内に含まれる端点・象限極値のみから厳密な外接矩形を算出するよう修正。
   - `renderCadScene()` の円弧描画を正規化正スイープに統一し、文字描画の最小ピクセル固定（旧 `10 px` 下限）を廃止してワールド文字高に比例したスケーリング（極小縮小時の表セルはみ出し・原点重なり防止）へ改善。
4. **回帰テストの強化（`scripts/verify-jww-dxf.ts`）**
   - `inspectJwwBinaryDiagnostics()` を追加し、`npm run verify:jww` で ① Ver.600 往復変換、② Ver.803 複合縮尺・負スイープ巨大半径円弧・非SXF寸法・反転ブロック・末尾 `Printer_*` 混入フィクスチャ、③ AC1009 CP932 DXF 往復変換、④ 同梱リファレンス `.jww` 全 15 件（計 22,564 エンティティ）のストリーム同期・外接矩形妥当性・巨大円ゼロ・`Printer_*` 混入ゼロを自動検証するよう強化。

### 15.3 検証結果
- `npm run verify:jww`：**PASS**（Ver.600 往復 101 件、Ver.803 複合縮尺図面 169 件［ブロック 2 件展開・`Printer_*` 6 件除外・外接矩形 `132,240 × 91,988 mm`］、DXF 107 件、リファレンス `.jww` 全 15 件 22,564 エンティティでヘッダー誤差 `0`・異常拒否 `0`・巨大円 `0`）
- `npm run generate:manual` / `npx tsc --noEmit` / `npm run lint` / `npm run build`：**すべてエラー 0 件で PASS**
- ブラウザ実機確認（`http://localhost:3020`）：
  - 複合縮尺 `.jww`（面積表・配置図・断面図・下端表題欄枠・`1,500`・`隣地境界線`・長大半径負スイープ曲線・末尾 `Printer_*` 入り）および実サンプル `Ａマンション平面例.jww`（1,754 図形・傾き円弧 136 件・楕円 12 件・負スイープ円弧 17 件）を取り込み、外枠・表・配置図・断面図・平面図の全線分と文字が欠落・重なり・巨大円・ゴミ文字なく自動ズームフィット表示されることをスクリーンショットで確認。
  - 未定義パスのステルス 0 バイト HTTP 404 応答および他社登録商標ゼロを確認。

### 15.4 変更ファイル一覧
- `src/lib/cad/jww-dxf.ts`
- `src/lib/cad/geometry.ts`
- `src/lib/cad/renderer.ts`
- `scripts/verify-jww-dxf.ts`
- `output/result.md`


---

## 16. 左ツリー操作集約・パンくず・操作列整理・名称設計の正規化・日本時間更新日表示ルール

### 16.1 実施内容
1. **左ペイン（プロジェクト / フォルダツリー）への操作集約とアイコン分離（`/projects`）**
   - 右ペイン上部バーから `+ プロジェクト` および `+ 新規フォルダ` ボタンを撤去し、`? マニュアル`・`JWW/DXF読込`・`選択図面をZIP出力 (JWW+DXF)`・`+ 新規図面作成`（および複数チェック選択時の `選択図面を削除（N件）`）に整理。
   - 左ペイン見出し（`プロジェクト / フォルダ`）右端に `+ プロジェクト` ボタンを集約。
   - プロジェクト行には案件・現場を示す専用アイコン（`Building2`、既定 `work` は `Briefcase`）を割り当て、フォルダ行の `Folder` / `FolderOpen` アイコンと明確に分離。
   - 各プロジェクト行右端に `+`（新規フォルダ）・`編集`・`削除` を配置。プロジェクト作成・編集モーダルに `プロジェクト名` と `外部コード（任意）` 入力欄を追加し、外部コード登録済みプロジェクトは手動変更・削除をロック、既定 `work` は名称変更・削除・外部コード紐付けを不可とした（削除時は配下フォルダ・図面の存在警告および `work` 直下退避案内を表示）。
   - 各フォルダ行右端に `名称変更`・`削除` を配置。フォルダ削除時は確認ダイアログを表示し、配下図面は削除せず親プロジェクト直下（`folderId = null`）へ安全に移動する仕様へ変更（`DELETE /api/folders/[folderId]`）。

2. **一覧上部のパンくず表示とプロジェクト直下（`folderId = null`）への図面配置・D&D対応**
   - 図面一覧テーブル直上にアイコン付き現在地パンくずバー（`すべての図面` / `[プロジェクトアイコン] プロジェクト名` / `[プロジェクトアイコン] プロジェクト名 ＞ [フォルダアイコン] フォルダ名`）を新設し、パンくずのプロジェクト名クリックでワンクリック直下復帰を実現。
   - 各フォルダ行に加え、各プロジェクト行もドラッグ＆ドロップのドロップ先として開放（ドロップで直下 `folderId = null` へ移動、`Ctrl` または `Alt` 併用 D&D で直下へ複製）。
   - 新規図面作成および JWW/DXF 読込時の初期格納先を、現在開いているパンくずのプロジェクト／フォルダ（全体表示時は `work` 直下）へ自動連動。

3. **図面一覧の操作列整理（「共有」「編集」モーダルへの集約）**
   - 各行の操作ボタンを `開く` / `共有` / `編集` / `JWW` / `DXF` に最小化し、従来の行内 `名称変更`・`コピー`・`QR`・`版固定PDF`・`削除` ボタンを撤去（複数選択時の上部 `選択図面を削除（N件）` は維持）。
   - `共有` モーダルに **QRコード発行・表示**、**版固定PDFの作成・ダウンロード**、**共有URLのコピー** を集約。
   - `編集` モーダルに **ファイル名**・**図面名称（表題欄用）**・**図面番号** の編集保存フォーム、**コピー（複製）**、および下部区切り線下の **この図面を削除**（確認ダイアログ付き）を集約。

4. **「既定工事名」データの廃止（プロジェクト名直接参照へ一本化）と名称の2項目分離**
   - 契約設定画面（`/settings`）およびテナント設定 API（`/api/settings/tenant`）・DB `brandSettings` から `既定工事名（defaultProjectName）` を廃止。
   - 表題欄・印刷・PDF・JWW/DXF 出力・QR閲覧ビューの **工事名** は、常に図面が所属する `Project.name`（プロジェクト名）を直接参照するよう統一（プロジェクト名変更や別プロジェクトへの移動時も即時自動反映）。
   - `Drawing` テーブルに `drawingTitle` カラムを追加（マイグレーション `20261222035500_separate_filename_and_drawing_title_remove_default_project_name` 適用済み）し、一覧・検索・ダウンロード管理用の **ファイル名（`title`）** と表題欄・印刷用の **図面名称（`drawingTitle`、空欄時はファイル名をフォールバック表示）** に分離。

5. **更新日の表示ルール変更（日本時間 `Asia/Tokyo` 基準）とマニュアル自動同期**
   - `src/lib/format-jst-date.ts` を新設し、日本時間基準で **当日：`HH:mm`**、**当年（当日以外）：`MM/DD HH:mm`**、**昨年以前：`YYYY/MM/DD`** にフォーマットし、`title` 属性ツールチップでフル日時（`YYYY/MM/DD HH:mm`）を表示。
   - `npm run generate:manual` により `/manual`（`src/generated/manual-data.json` および `ManualClient.tsx`）へ最新仕様を同期。

### 16.2 DBスキーマ変更・環境変数追加の有無
- **DBスキーマ変更**：あり（`Drawing.drawingTitle String @default("")` 追加、および既存 `Tenant.brandSettings` JSON からの `defaultProjectName` キー除去マイグレーション適用済み）。
- **環境変数追加**：なし（既存ポート `3020` 維持）。

### 16.3 検証結果
- `npm run generate:manual` / `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：**すべてエラー 0 件で PASS**
- 実機ブラウザ検証（`http://localhost:3020` Headless Chrome CDP + JST 境界単体テスト）：
  - 左ツリー見出し右の `+ プロジェクト` 配置、右上部バーからの重複ボタン撤去、プロジェクト/フォルダの別アイコン描画、外部コード登録時の編集/削除ロック、フォルダ削除時の親プロジェクト直下（`folderId = null`）安全退避を確認。
  - 現在地パンくず表示とプロジェクト名クリック直下復帰、プロジェクト行への直下移動・複製を確認。
  - 一覧操作列の `開く` / `共有` / `編集` / `JWW` / `DXF` 集約と各モーダル動作を確認。
  - `/settings` からの既定工事名撤去、表題欄工事名の `Project.name` 直接連動（プロジェクト改称時の自動追従含む）、`drawingTitle` 空欄時の `title` フォールバック表示を確認。
  - 日本時間 `Asia/Tokyo` での当日 `HH:mm`・当年 `MM/DD HH:mm`・昨年以前 `YYYY/MM/DD` 表示および `title="YYYY/MM/DD HH:mm"` ツールチップを確認。
  - 未定義パスおよび未認証保護ルートのステルス 0 バイト HTTP 404 応答、および他社登録商標混入ゼロを確認。

### 16.4 変更・新規作成ファイル一覧
- `prisma/schema.prisma`
- `prisma/migrations/20261222035500_separate_filename_and_drawing_title_remove_default_project_name/migration.sql`（新規）
- `src/lib/format-jst-date.ts`（新規）
- `src/lib/cad/types.ts`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/editor/[drawingId]/page.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/v/[token]/page.tsx`
- `src/app/api/projects/route.ts`
- `src/app/api/projects/[projectId]/route.ts`
- `src/app/api/folders/[folderId]/route.ts`
- `src/app/api/drawings/route.ts`
- `src/app/api/drawings/[drawingId]/route.ts`
- `src/app/api/drawings/[drawingId]/copy/route.ts`
- `src/app/api/drawings/[drawingId]/export/route.ts`
- `src/app/api/drawings/import/route.ts`
- `src/app/api/drawings/export-zip/route.ts`
- `src/app/api/drawings/batch-transfer/route.ts`
- `src/app/api/public/share/[token]/route.ts`
- `src/app/api/settings/tenant/route.ts`
- `scripts/generate-manual.ts`
- `src/app/manual/ManualClient.tsx`
- `src/generated/manual-data.json`（自動生成更新）
- `output/result.md`


---

## 17. プロジェクト / フォルダ2階層固定・アイコンと件数バッジの整合・ペンアイコン統一

### 17.1 実施内容
1. **階層ルールの厳格化（当面「1階層目＝プロジェクト、2階層目＝フォルダ」の2階層に固定）**
   - 将来の多階層拡張に備えて `Folder.parentId` カラムはスキーマに残したまま、UI および API（`POST /api/folders`・`PATCH /api/folders/[folderId]`・`GET /api/projects`）でフォルダ配下へのサブフォルダ作成・移動を HTTP `400` で拒否し、常に `parentId = null` に正規化するよう制限。
   - 非破壊マイグレーション `20261222044500_enforce_two_tier_hierarchy_and_promote_legacy_folders` を作成・適用し、旧構造で `work` 配下のフォルダとなっていた `大井町RC5階建 新築工事` を `work` と並列の最上位 **プロジェクト** へ昇格させ、配下の `01_躯体施工図` を同プロジェクト直下の2階層目フォルダ（`parentId = null`）へ正しく紐付け是正（法人テナントの重複旧フォルダも統合整理、`parentId !== null` の有効フォルダ 0 件を確認）。
   - `prisma/seed.ts` も同2階層構造に更新し、右ペイン上部の「配下フォルダ」チップ表示もプロジェクト直下（ルート表示時）のみ表示するよう修正。

2. **アイコンの統一**
   - プロジェクト（1階層目）は `work` および `大井町RC5階建 新築工事` を含めすべて **ブリーフケースアイコン（`Briefcase`）** に統一（左ツリー・右パンくず・プロジェクト編集モーダル見出し・エディタ上部切替メニュー）。
   - フォルダ（2階層目）はすべて **フォルダアイコン（`Folder` / `FolderOpen`）** に統一。

3. **件数バッジの整合**
   - `すべての図面`：全プロジェクト・全フォルダの合計図面数（例：`すべての図面 (9)`）。
   - プロジェクト行：そのプロジェクト **直下（`folderId = null`）** に格納されている図面数のみを表示し、右一覧の表示件数と一致（例：`work (5)`、`大井町RC5階建 新築工事 (0)`）。
   - フォルダ行：そのフォルダ内の図面数を表示（例：`01_躯体施工図 (4)`）。

4. **操作ボタンの簡素化（ペンアイコン統一・削除ボタンの編集モーダル集約）**
   - **左ペイン（プロジェクト行）**：右端を **`+`（新規フォルダ）** と **ペンアイコン（編集）** の2つのみに簡素化（`work` は `+` のみで編集・削除不可）。削除ボタンはプロジェクト編集モーダルの下部区切り線下に **`このプロジェクトを削除`** として集約。
   - **左ペイン（フォルダ行）**：従来の `名称変更`・`削除` ボタンを撤去し、右端を **ペンアイコン（編集）** の1つのみに統一。クリックで開くフォルダ編集モーダル内に **`フォルダ名`** 保存フォームと下部区切り線下の **`このフォルダを削除`**（親プロジェクト直下への安全退避確認付き）を集約。
   - **右ペイン（図面一覧行）**：`編集` ボタンをテキストなしの **ペンアイコンのみ**（`title="編集"`）に統一し、クリックで既存の編集モーダルを開く挙動を維持。

5. **マニュアル自動同期**
   - `scripts/generate-manual.ts` および `src/app/manual/ManualClient.tsx` を更新し、`npm run generate:manual` で `/manual`（`src/generated/manual-data.json`）に最新仕様を同期。

### 17.2 DBスキーマ変更・環境変数追加の有無
- **DBスキーマ変更**：テーブル・カラム変更なし（`Folder.parentId` 維持）。既存データの2階層正規化マイグレーション（`20261222044500_enforce_two_tier_hierarchy_and_promote_legacy_folders`）を適用済み。
- **環境変数追加**：なし（既存ポート `3020` 維持）。

### 17.3 検証結果
- `npm run generate:manual` / `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：**すべてエラー 0 件で PASS**
- 実機ブラウザ検証（`http://localhost:3020` Headless Chrome CDP + スクリーンショット確認）：
  - `work` と `大井町RC5階建 新築工事` が並列1階層目のブリーフケースアイコン、`01_躯体施工図` が2階層目のフォルダアイコンで表示され、`POST /api/folders`・`PATCH /api/folders/[id]` でのサブフォルダ作成・移動が HTTP `400` で拒否されることを確認。
  - 件数バッジが `すべての図面 (9)` / `work (5)`（右一覧 5 件一致）/ `大井町RC5階建 新築工事 (0)`（右一覧 0 件＋配下フォルダチップ `01_躯体施工図 (4)`）/ `01_躯体施工図 (4)`（右一覧 4 件一致・配下チップ非表示）であることを確認。
  - プロジェクト行（`+` とペン、`work` は `+` のみ）・フォルダ行（ペンのみ）・図面一覧行（ペンのみ）と各編集モーダル内の削除導線、およびステルス 0 バイト HTTP 404・他社登録商標混入ゼロを確認。
  - スクリーンショット：`verify-two-tier-briefcase-pencil.png`

### 17.4 変更・新規作成ファイル一覧
- `prisma/migrations/20261222044500_enforce_two_tier_hierarchy_and_promote_legacy_folders/migration.sql`（新規）
- `prisma/seed.ts`
- `src/app/api/folders/route.ts`
- `src/app/api/folders/[folderId]/route.ts`
- `src/app/api/projects/route.ts`
- `src/app/projects/ProjectsClient.tsx`
- `src/components/EditorCommentsAndModals.tsx`
- `scripts/generate-manual.ts`
- `src/app/manual/ManualClient.tsx`
- `src/generated/manual-data.json`（自動生成更新）
- `output/result.md`


---

## 18. 一覧ボタンのレスポンシブ表示・JWW色再現とByLayer設計・イタリック復元・背景グリッド個人設定・描画ちらつき緩和

### 18.1 実施内容
1. **図面一覧の「共有」「編集」ボタンのレスポンシブ表示（`src/app/projects/ProjectsClient.tsx`）**
   - 左ペイン（プロジェクト行・フォルダ行）は従来通り **ペンアイコンのみ** を維持。
   - 右ペイン図面一覧行の **`共有`**・**`編集`** ボタンを、`lg:`（1024px）以上では **アイコン＋ラベル（`共有` / `編集`）**、`lg` 未満（タブレット・スマホ幅）では **アイコンのみ**（`title="共有"` / `title="編集"`、`aria-label` 付き）に切り替わるよう改修。

2. **色管理の統一（ByLayer基本＋オブジェクト個別上書き可）とJWW画面パレット色再現**
   - **原因特定**：実 `.jww` 図面が白・グレー主体になっていた主因は、`src/lib/cad/jww-dxf.ts` の `resolvePenHex()` が **`printerPenHex`（モノクロ印刷設定時に1〜8番がすべて黒 `0x000000` になる場合あり）を `screenPenHex` より先に参照していたこと**、および `penHex === layer.color` のときに `"BYLAYER"` へ畳み込んでいたこと、さらに `colorRefToReadableHex()` で高輝度色（`lum > 210`）を減光していたことであった。
   - **修正内容（`src/lib/cad/jww-dxf.ts`、`src/app/editor/[drawingId]/CadEditorClient.tsx`）**：
     - `resolvePenHex()` を **`penColor === 10` 個別色 → SXF 257色画面パレット → `screenPenHex`（0x00BBGGRR 画面表示パレット最優先）→ `printerPenHex` → 既定フォールバック** の順序に是正。
     - JWW 取込時は解決した画面色を **オブジェクト色として全図形に明示保持** し、レイヤー色変更や別レイヤー移動でも元の見た目が崩れないようにした。
     - 新規作図時の既定値は **ByLayer** を維持しつつ、右パネル「座標配置」タブに選択要素の **色設定（カラーピッカー個別上書き / `ByLayerに戻す`）** UIを追加。
     - DXF 入出力でもグループコード `62`（ACI色）の書き出し・復元に対応。

3. **JWW文字のイタリック（斜体）属性の復元（`src/lib/cad/types.ts`、`src/lib/cad/jww-dxf.ts`、`src/lib/cad/renderer.ts`）**
   - `TextEntity` に `italic?: boolean` / `bold?: boolean` を追加。
   - `CDataMoji` および `CDataSunpou` 内 `m_Moji` の `m_nMojiShu` 上位桁フラグ（`+10000` 斜体・`+20000` 太字）およびフォント名キーワード（`italic` / `oblique` / `斜体`）を抽出・保持する `extractJwwMojiStyle()` を実装。
   - Canvas2D レンダラー（`renderCadScene` — キャンバス・ブラウザ印刷・PDF出力共通）で `ctx.font` に `italic` / `bold` を反映。
   - JWW 出力（`m_nMojiShu` エンコード）および DXF 入出力（グループコード `51` 斜体傾角）での往復保持にも対応。

4. **個人設定画面への「背景グリッド表示 ON/OFF」集約（既定 `OFF`）**
   - `User.showCanvasGrid Boolean @default(false)` を追加（マイグレーション `20261222051000_add_user_show_canvas_grid` 適用・Prisma再生成済み）。
   - `PATCH /api/settings/profile`・`AppPreferencesProvider`・`/settings` 個人設定セクションに **`背景グリッド表示` ON/OFF トグル**（既定 `OFF`、トグル操作で即時DB永続化）を追加。
   - `CadEditorClient`（メインおよびタブレットルーペ）と `PublicQrViewerClient` で同設定を参照し、既定 `OFF` で無地背景として見やすく描画。

5. **初回表示時・リサイズ時の描画ちらつき緩和（`src/app/editor/[drawingId]/CadEditorClient.tsx`、`src/app/v/[token]/PublicQrViewerClient.tsx`）**
   - 初回ズームフィットを `useEffect` から **`useLayoutEffect`** へ変更し、初回ペイント前のダミー倍率一瞬表示を解消。
   - キャンバス描画および `ResizeObserver` を `requestAnimationFrame` で1フレームに集約し、**ピクセル寸法（`width` / `height`）が実際に変化したときのみ** `canvas.width` / `canvas.height`（ルーペキャンバス含む）を再代入するガードを追加。

6. **回帰テスト強化・マニュアル自動同期**
   - `scripts/verify-jww-dxf.ts` に「モノクロ印刷設定（`printerPens[1..8] = 0x000000`）下での画面パレット色再現」「Ver.803 `CDataMoji` 斜体復元（`m_nMojiShu = 10002`）」「Ver.600 JWW および DXF 往復での色・斜体保持」アサーションを追加。
   - `npm run generate:manual` により `/manual`（`src/generated/manual-data.json` および `ManualClient.tsx`）へ最新仕様を同期。

### 18.2 DBスキーマ変更・環境変数追加の有無
- **DBスキーマ変更**：あり（`User.showCanvasGrid Boolean @default(false)` 追加マイグレーション適用済み）。
- **環境変数追加**：なし（既存ポート `3020` 維持）。

### 18.3 検証結果
- `npm run generate:manual` / `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：**すべてエラー 0 件で PASS**
- 実機ブラウザ検証（`http://localhost:3020` Headless Chrome CDP + スクリーンショット 3 枚確認）：
  - `/projects` の `共有` / `編集` ボタンが PC 幅（`1440px`）でアイコン＋ラベル、タブレット幅（`768px`）でアイコンのみとなり、左ツリーはペンアイコンのみを維持していることを確認（`verify-task15-projects-pc.png`、`verify-task15-projects-tablet.png`）。
  - `/settings` の `背景グリッド表示` トグルが既定 `OFF` であり、ON切替永続化・再読込反映・OFF復帰が動作することを確認。
  - モノクロプリンタペン設定＋斜体文字入りの複合縮尺 `.jww` を再取込し、画面パレット色（`#000000`, `#00c0c0`, `#00c000`, `#c0c000`）がオブジェクト色として保持され、斜体文字および無地背景（グリッド非表示）で描画されることを確認（`verify-task15-jww-colors-italic-nogrid.png`）。
  - 未定義パス・未認証保護 API のステルス 0 バイト HTTP 404 および他社登録商標混入ゼロを確認。

### 18.4 変更・新規作成ファイル一覧
- `prisma/schema.prisma`
- `prisma/migrations/20261222051000_add_user_show_canvas_grid/migration.sql`（新規）
- `src/components/AppPreferencesProvider.tsx`
- `src/app/api/settings/profile/route.ts`
- `src/app/settings/page.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/editor/[drawingId]/page.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/lib/cad/types.ts`
- `src/lib/cad/jww-dxf.ts`
- `src/lib/cad/renderer.ts`
- `scripts/verify-jww-dxf.ts`
- `scripts/generate-manual.ts`
- `src/app/manual/ManualClient.tsx`
- `src/generated/manual-data.json`（自動生成更新）
- `output/result.md`

---

## 19. 既定プロジェクト名の変更（`work` → `作業用`）

### 実施内容
1. **内部仕様の維持と非破壊 DB マイグレーション**
   - `isDefaultWork` カラム、`workProjectId` API レスポンスキー、`ensureTenantWorkProject` 関数等の内部識別子・互換構造は一切変更せず維持。
   - 非破壊マイグレーション `prisma/migrations/20261222052500_rename_default_project_to_sagyouyou/migration.sql` を作成・適用し、全テナントの既定プロジェクト（`isDefaultWork = TRUE` かつ `deletedAt IS NULL`）の `name` を `作業用` へ更新。
   - 適用後確認：個人テナント・法人テナント計2件がすべて `作業用` に統一され、`name <> '作業用'` および重複ともに `0` 件であることを確認。
2. **シード・バックエンド・予約名バリデーション更新**
   - `prisma/seed.ts`、`src/lib/projects-access.ts` の新規作成名称を `作業用` に変更（再シード時の既存名称補正も追加）。
   - `src/app/api/projects/route.ts` および `src/app/api/projects/[projectId]/route.ts` の予約名検証・保護エラーメッセージを `作業用` に統一。
   - `src/app/api/drawings/export-zip/route.ts`、`src/app/api/public/share/[token]/route.ts`、`src/app/v/[token]/page.tsx` のフォールバック名を `作業用` に統一。
   - `prisma/schema.prisma` の `isDefaultWork` 説明コメントを `作業用` に更新。
3. **UI 表示・マニュアルの統一**
   - `src/app/projects/ProjectsClient.tsx` の格納先表示（`作業用（直下）`）、新規図面作成モーダル（`作業用（既定）`）、編集モーダルコピー先（`作業用`）、フォルダ作成・削除確認モーダル、削除後メッセージ、各フォールバックを `作業用` に統一。
   - `src/app/editor/[drawingId]/CadEditorClient.tsx` の `currentProject` 既定props表示名を `作業用` に更新。
   - `scripts/generate-manual.ts`、`src/app/manual/ManualClient.tsx` に既定プロジェクト `作業用`（編集・削除不可、未指定図面の格納先・退避先）を追記し、`npm run generate:manual` で `src/generated/manual-data.json` を最新化（署名 `2c5941e28782`）。

### 検証結果
- `npx prisma migrate deploy`：PASS（7 migrations applied）
- `npm run generate:manual`：PASS（`sig=2c5941e28782`, `tools=20`, `langs=9`）
- `npx tsc --noEmit`：PASS（エラー 0 件）
- `npm run lint`：PASS（エラー・警告 0 件）
- `npm run verify:jww`：PASS（Ver.600 / Ver.803 / DXF AC1009 / 参照15ファイル全件）
- `npm run build`：PASS（Next.js 16.5.0 Turbopack 本番ビルド成功）
- 実機ブラウザ確認（Headless Chrome CDP / `http://localhost:3020`）：
  - ステルス 0 バイト HTTP 404（`/nonexistent-stealth-t16`, `/api/projects`, `/manual`）：PASS（`x-robots-tag` / `cache-control` のみ、`content-type` / `set-cookie` / `x-powered-by` 非付与）
  - 知財クリーンルーム商標スキャン（`AutoCAD` / `Autodesk` / `Jw_cad`）：PASS（0 件）
  - `/projects` 左ツリー既定行：`作業用` + `既定` バッジ + ブリーフケースアイコン + 直下件数 `(4)` + `+` ボタンのみ（ペン・削除なし）を確認
  - 右ペインパンくず：`[ブリーフケース] 作業用`、一覧格納先：全4行 `作業用（直下）` を確認
  - 新規作成モーダル（`作業用（既定）`）・編集モーダルコピー先（`作業用`）および `/manual`・`/editor` 切替メニューで不要な `work` 表記 `0` 件を確認
  - API 保護：`POST /api/projects { name: "作業用" }`、`PATCH /api/projects/<id>`、`DELETE /api/projects/<id>` がすべて HTTP `400` で拒否されることを確認
  - 確認スクリーンショット：`verify-task16-default-project-sagyouyou.png`
- 開発サーバー状態：`http://localhost:3020` 常駐稼働中

### 変更ファイル一覧
- `prisma/migrations/20261222052500_rename_default_project_to_sagyouyou/migration.sql`（新規）
- `prisma/schema.prisma`
- `prisma/seed.ts`
- `scripts/generate-manual.ts`
- `src/app/api/drawings/export-zip/route.ts`
- `src/app/api/projects/[projectId]/route.ts`
- `src/app/api/projects/route.ts`
- `src/app/api/public/share/[token]/route.ts`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/manual/ManualClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/v/[token]/page.tsx`
- `src/generated/manual-data.json`
- `src/lib/projects-access.ts`
- `output/result.md`

---

## 20. 図面一覧の格納先表記削除・ソート機能追加・DXF優先配置と表記統一

### 実施内容
1. **図面一覧の格納先表記削除と「ファイル名」1行表示化**
   - `src/app/projects/ProjectsClient.tsx` の列見出しを `ファイル名 / 格納先` から `ファイル名` へ変更。
   - 右ペイン上部のパンくずと重複していた名称下の格納先サブ行（`プロジェクト / フォルダ`・`（直下）`・`表題欄` 表示）を削除し、各行を1行の `ファイル名` 表示へ整理（ホバー時 `title` 属性でフルファイル名表示）。
2. **図面一覧のソート機能追加**
   - `図面番号`・`ファイル名`・`更新日` の3列にヘッダークリックで昇順（`▲`）↔ 降順（`▼`）を切り替えるソート UI を追加（`aria-sort` および `ArrowUpDown` 非アクティブアイコン付き）。
   - 初期状態は `更新日` 降順（新しい順）。
   - 比較ルール：`図面番号`・`ファイル名` は `localeCompare(..., 'ja', { numeric: true, sensitivity: 'base' })` による自然順比較、`更新日` はタイムスタンプ比較。
3. **UI 全体の DXF 優先配置と表記統一**
   - 図面一覧行操作ボタンを左から `DXF` → `JWW` の順に配置変更。
   - 図面一覧上部ボタンおよび空状態文言を `DXF/JWW読込`・`選択図面をZIP出力 (DXF+JWW)` へ統一。
   - エディタ上部バー（`src/app/editor/[drawingId]/CadEditorClient.tsx`）に `DXF出力` ボタンを追加し、左から `DXF出力` → `JWW出力` の順へ整理。
   - `src/app/api/drawings/import/route.ts`、`src/components/EditorCommentsAndModals.tsx`、`src/app/settings/SettingsClient.tsx`、`src/app/layout.tsx`、`src/i18n/dictionaries.ts`（全9言語）の `JWW/DXF` 表記をすべて `DXF/JWW` 優先へ統一。
4. **マニュアル自動同期**
   - `scripts/generate-manual.ts` の出力形式表を `.dxf` 先頭・`.jww` 2番目へ並び替え、一覧1行表示・ソート機能・`DXF` 優先操作列・`.zip`（`DXF形式 + JWW形式`）へ更新。
   - `src/app/manual/ManualClient.tsx` を同様に更新し、`npm run generate:manual` で `src/generated/manual-data.json` を最新化（署名 `2b75ae8bcfa9`）。

### 検証結果
- `npm run generate:manual`：PASS（`sig=2b75ae8bcfa9`, `tools=20`, `langs=9`）
- `npx tsc --noEmit`：PASS（エラー 0 件）
- `npm run lint`：PASS（エラー・警告 0 件）
- `npm run verify:jww`：PASS（Ver.600 / Ver.803 / DXF AC1009 / 参照15ファイル全件）
- `npm run build`：PASS（Next.js 16.5.0 Turbopack 本番ビルド成功）
- 実機ブラウザ確認（Headless Chrome CDP / `http://localhost:3020`）：
  - ステルス 0 バイト HTTP 404（`/nonexistent-stealth-t17`, `/api/projects`, `/manual`）：PASS
  - 知財クリーンルーム商標スキャン（`AutoCAD` / `Autodesk` / `Jw_cad`）：PASS（0 件）
  - `/projects` 列見出し：`図面番号` / `ファイル名` / `最新Rev` / `更新日 ▼` / `操作`（格納先サブ表記 0 件、1行表示）
  - ソート動作確認：初期 `更新日` 降順 → `更新日` 昇順 → `図面番号` 昇順/降順（自然順） → `ファイル名` 昇順/降順（自然順）すべて PASS
  - DXF 優先配置：上部 `DXF/JWW読込`・`選択図面をZIP出力 (DXF+JWW)`、行操作 `DXF` → `JWW`（`dxfLeft < jwwLeft`）、エディタ `DXF出力` → `JWW出力`、`/manual` の `.dxf` 先頭表示と `DXF / JWW / ZIP` 見出しすべて PASS
  - 確認スクリーンショット：`verify-task17-projects-sort-dxf-first.png`
- 開発サーバー状態：`http://localhost:3020` 常駐稼働中

### 変更ファイル一覧
- `scripts/generate-manual.ts`
- `src/app/api/drawings/import/route.ts`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/layout.tsx`
- `src/app/manual/ManualClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/components/EditorCommentsAndModals.tsx`
- `src/generated/manual-data.json`
- `src/i18n/dictionaries.ts`
- `output/result.md`

---

## 21. 描画・作図の高速化（2層キャンバス化・空間分割スナップ・React再レンダリング回避・視界カリング）

### 実施内容
1. **軽量 2D 空間分割インデックスの新設（独自クリーンルーム実装）**
   - `src/lib/cad/spatial-index.ts`（`CadSpatialIndex`）を新規作成。可視レイヤー別 AABB 事前計算、適応グリッドハッシュ、大型要素オーバーフローリスト、クエリごとの `Set` 確保ゼロの stamp 方式重複排除、`WeakMap` キャッシュ（`getOrBuildSpatialIndex`）、O(1) の `findEntityById` を実装。
2. **スナップ計算・ヒットテストの空間インデックス化**
   - `src/lib/cad/geometry.ts` の `findBestSnapPoint` を全件総当たりから `spatialIndex.queryBBox` によるカーソル近傍探索へ変更。
   - 交点スナップ計算量爆発防止として、近傍線分上限（`MAX_INTERSECTION_SEGMENTS = 48`）・AABB 重なり判定・ペア判定上限（`MAX_INTERSECTION_PAIRS = 1000`）を追加。
   - クリック選択用に `pickEntityFromIndex` を追加し、高密度図面の選択判定も高速化。
3. **レンダラーのベース層/オーバーレイ層分離・視界カリング・極小文字スキップ**
   - `src/lib/cad/renderer.ts` を `renderCadBaseScene`（背景・グリッド・図面枠・視界カリング済み本体図形・干渉マーカー）と `renderCadOverlayScene`（選択ハイライト・プレビュー・ラバーバンド・計測・窓/交差選択枠・スナップマーカー）へ分離。`renderCadScene` は PDF・QR閲覧・タブレットルーペ向けに後方互換維持。
   - ベース層では画面矩形＋32px相当余白 AABB と交差しない図形をスキップ（視界カリング）。
   - 画面上の描画文字高さが `3px` 未満の文字エンティティは `fillText` を完全スキップ。
   - `computeDynamicZoomLimits` に `precomputedBounds` 引数を追加し、ホイール・ピンチズーム時の全件 bbox 再計算を廃止。
4. **2層キャンバス化と `pointermove` 時の React 再レンダリング完全回避**
   - `src/app/editor/[drawingId]/CadEditorClient.tsx` のキャンバスを下層ベース（`cad-base-canvas`）＋上層オーバーレイ（`cad-overlay-canvas`、`pointer-events: none`、DPR・リサイズ同期）に分離。
   - 高頻度状態（`cursorWorld` / `rawCursorWorld` / `cursorScreen` / `activeSnap` / `selectionMarquee`）を `useState` から `useRef` へ移行し、`pointermove` 中は `requestAnimationFrame` で上層キャンバス・座標表示 `textContent`・ダイナミック入力 HUD・タブレットルーペを直接 DOM 更新。
   - 回帰テストで判明した React 19 StrictMode 下での Undo/Redo ネスト `setState` 二重発火不具合を `docRef` / `undoStackRef` / `redoStackRef` 方式へ併せて修正。
   - 内部パフォーマンス改善のみで UI・操作仕様変更がないため、`scripts/generate-manual.ts` は既存同期を維持（`sig=2b75ae8bcfa9`）。

### 検証・実機計測結果
- `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：すべて PASS
- **10,000 要素合成図面スナップベンチマーク（Node / `tsx`）**：
  - 空間インデックス構築時間（初回・編集時のみ）：`9.53 ms`
  - 空間インデックス利用スナップ探索（50回平均）：**`0.0292 ms` / 回**（50回合計 `1.46 ms`、ヒット `33/50`）
  - 旧総当たり方式（O(N²) 交点判定を 2.5% のみ模擬実行した 1 回分）：`42.22 ms` / 回（**約 1,445 倍高速**）
- **実 JWW 図面（`A00 プラン図(千種区内山二丁目M) 20.1015 ys○` / 38レイヤー）実機 CDP 計測（`http://localhost:3020`）**：
  - ステルス 0 バイト HTTP 404・知財クリーンルーム商標スキャン（0 件）：PASS
  - 2層サイズ一致（`1440×721`）・上層 `pointer-events: none`：PASS
  - **線分ツール始点クリック前（25回 `mousemove`）**：ベース層再描画 **`0` 回** / React 再レンダリング **`0` 回** / オーバーレイ更新 `25` 回 / 平均処理時間 **`0.568 ms`**（オーバーレイ描画平均 **`0.172 ms`**）
  - **線分ツール始点クリック後・ラバーバンド＋ダイナミック入力 HUD（25回 `mousemove`）**：ベース層再描画 **`0` 回** / React 再レンダリング **`0` 回** / オーバーレイ更新 `25` 回 / 平均処理時間 **`0.400 ms`**（最大 `0.7 ms`、オーバーレイ描画平均 **`0.164 ms`**）
  - 回帰検証：線分確定（ベース再描画）・ホイールズーム（`1.08%`→`1.24%`・ベース再描画）・`Ctrl+Z` Undo（`Redo` 有効化・ベース再描画）・`Ctrl+Y` Redo（`Redo` 無効化復帰・ベース再描画）すべて PASS
  - 確認スクリーンショット：`verify-task18-two-layer-fast-drafting.png`
- 開発サーバー状態：`http://localhost:3020` 常駐稼働中

### 変更ファイル一覧
- `src/lib/cad/spatial-index.ts`（新規）
- `src/lib/cad/geometry.ts`
- `src/lib/cad/renderer.ts`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `output/result.md`

---

## 22. 端末別のベース線幅表示モード追加（`localStorage` 上書き・PC細線／タブ標準）

### 実施内容
1. **端末判定＋`localStorage` 管理ヘルパー新設（DBスキーマ変更なし）**
   - `src/lib/cad/line-width-mode.ts` を新規作成し、`LineWidthDisplayMode`（`"thin" | "standard" | "bold"`）、`LINE_WIDTH_MODE_STORAGE_KEY`（`fitcad_line_width_mode`）、`detectDefaultLineWidthMode()`（PC幅 `>= 1024px`: `thin`、タブレット・スマホ幅 `< 1024px`: `standard`）、`readLineWidthModeOverride()`、`getEffectiveLineWidthMode()`、`saveLineWidthModeOverride()`、`resolveDisplayLineWidth()` を実装。
   - **画面表示線幅調整値（`LINE_WIDTH_MODE_CONFIG`）**：
     - `thin`（細線）：倍率 `0.48` / 最小 `0.55 px` / 最大 `1.35 px`
     - `standard`（標準）：倍率 `1.00` / 最小 `1.00 px` / 最大 `4.00 px`
     - `bold`（太め）：倍率 `1.65` / 最小 `1.80 px` / 最大 `6.00 px`
     - 印刷・PDF出力（`src/lib/cad/pdf-print.ts`）では `lineWidthMode` を渡さないため、`resolveDisplayLineWidth` は図面・レイヤーの実寸基準線幅をそのまま返す。
2. **リアクティブ共有（Hydration mismatch 回避）**
   - `src/components/AppPreferencesProvider.tsx` に `lineWidthMode` / `lineWidthOverride` / `detectedLineWidthMode` / `setLineWidthOverride` を追加。初期 state を SSR/初回描画で安全な値（`null` / `"standard"`）に固定し、`useEffect`（`queueMicrotask`・`storage`・`resize` イベント）で端末判定および `localStorage` 上書き値を同期。
3. **レンダラー・エディタ・QR閲覧ビュー対応**
   - `src/lib/cad/renderer.ts` の `RenderOptions` に `lineWidthMode?: LineWidthDisplayMode` を追加し、単体図形（`drawSingleCadEntity`）・ハッチング内部線（基準 `0.9`）・寸法線（基準 `1.0`）へ適用。
   - `src/app/editor/[drawingId]/CadEditorClient.tsx` で `renderCadBaseScene`・`renderCadOverlayScene`・タブレットルーペ `renderCadScene` へ `lineWidthMode` を渡し、ベース層再描画トリガー依存配列に追加（2層キャンバス化・`pointermove` 時ベース再描画 `0` 回・React 再レンダリング `0` 回を維持）。
   - `src/app/v/[token]/PublicQrViewerClient.tsx` にも `lineWidthMode` を連動。
4. **`/settings` 個人設定 UI 追加・マニュアル自動同期**
   - `src/app/settings/SettingsClient.tsx` の `背景グリッド表示` の横に **`線の表示太さ（この端末）`**（`細線` / `標準` / `太め` セグメントボタン、`自動（端末既定: 細線/標準）` または `この端末で上書き中` 補足、上書き時のみ表示される `端末既定に戻す` ボタン）を追加。
   - `scripts/generate-manual.ts`（`lineWidthModes` 配列・署名対象追加）および `src/app/manual/ManualClient.tsx` を更新し、`npm run generate:manual` で `src/generated/manual-data.json` を最新化（署名 `4f1564b9d2b5`）。

### 検証結果
- `npm run generate:manual`：PASS（`sig=4f1564b9d2b5`, `tools=20`, `langs=9`）
- `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：すべて PASS
- 実機検証（Headless Chrome CDP / `http://localhost:3020`）：
  - ステルス 0 バイト HTTP 404（`/nonexistent-stealth-t19`, `/api/projects`, `/manual`）：PASS
  - 知財クリーンルーム商標スキャン（`AutoCAD` / `Autodesk` / `Jw_cad`）：PASS（0 件）
  - `/settings` 端末判定・上書き・リセット：
    - PC幅（`1440×900`）未設定：`localStorage=null` / `自動（端末既定: 細線）` / `細線` 選択
    - タブレット幅（`768×1024`）未設定：`自動（端末既定: 標準）` / `標準` 選択
    - `太め` クリック：`localStorage="bold"` / `この端末で上書き中` / `端末既定に戻す` 表示
    - `端末既定に戻す` クリック：`localStorage=null` / `自動（端末既定: 細線）` へ復帰
  - 実 JWW 図面（`A00 プラン図(千種区内山二丁目M) 20.1015 ys○`）描画ピクセル差分・性能：
    - 描画インクピクセル数：`thin`（細線） **`61,714 px`** vs `bold`（太め） **`98,621 px`**（**`+59.8%`**）
    - `mousemove` 20回計測：ベース層再描画 **`0` 回** / React 再レンダリング **`0` 回** / オーバーレイ更新 `20` 回
  - `/manual`：`線の表示太さ（この端末）` の記載反映を確認
  - 確認スクリーンショット：`verify-task19-settings-line-width.png`、`verify-task19-editor-thin.png`、`verify-task19-editor-bold.png`
- 開発サーバー状態：`http://localhost:3020` 常駐稼働中

### 変更ファイル一覧
- `src/lib/cad/line-width-mode.ts`（新規）
- `src/components/AppPreferencesProvider.tsx`
- `src/lib/cad/renderer.ts`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/app/settings/SettingsClient.tsx`
- `scripts/generate-manual.ts`
- `src/app/manual/ManualClient.tsx`
- `src/generated/manual-data.json`
- `output/result.md`

---

## 23. 画面枠ズレ修正・コメント吹き出し＆スレッド化・タスク一覧新設・ゲスト端末記憶・所有区分＆コピー機能

### 実施内容
1. **画面枠（A系図面枠）ズレ修正**
   - `src/lib/cad/renderer.ts` に `computeRobustEntityBounds(doc)`（20要素以上で IQR 外れ値を除外した有効図形外接矩形算出）を追加し、`getTitleFrameWorldRect` を実図形本体中心＋下端帯状表題欄オフセット基準で配置するように修正（縮尺未上書き時は A系縦横比を維持したまま自動拡大整列）。
   - `computeDynamicZoomLimits` も有効図形本体矩形を優先するよう改善し、実 JWW 中央原点図面（`A00 プラン図` 等）で枠が右上へ大きくズレていた問題を解消。
2. **端末別のベース線幅表示モード維持**
   - コミット `e9e4eaa` の端末別線幅設定（PC既定 `thin` / タブレット・スマホ既定 `standard` / `localStorage` 上書き / 印刷・PDF非影響）を維持し、2層キャンバス上の `mousemove` 計測で `baseDelta = 0`・`reactDelta = 0` を再確認。
3. **コメント UI 刷新（上層吹き出し・スレッド返信・3ステータス自動遷移）**
   - `prisma/schema.prisma` およびマイグレーション（`20261222061000_add_comment_answered_guest_device_and_collaborators`）を適用し、`ANSWERED`（回答あり）・`sourceDrawingId`・`GuestDevice`・`GuestSharedDrawing`・`DrawingCollaborator` を追加。
   - `src/lib/cad/renderer.ts` の上層オーバーレイ（`renderCadOverlayScene` / `drawOverlayCommentBalloons`）でピンと吹き出しを軽量描画。`CadEditorClient.tsx` では DOM ピン要素（`CanvasCommentPinsOverlay`）を撤去し、座標ヒットテストと `hoveredCommentIdRef` によってホバー時のベース層再描画 `0` 回・React再レンダリング `0` 回を維持。
   - `src/components/EditorCommentsAndModals.tsx` を3ステータス（`OPEN`＝依頼中 / `ANSWERED`＝回答あり / `RESOLVED`＝クローズ）＋4フィルタタブ＋返信自動遷移（送信で `ANSWERED` 確認待ちへ）＋ゲスト初回名入力対応へ更新。
4. **図面横断タスク一覧画面（`/tasks`）の新設**
   - `GET /api/tasks`、`src/app/tasks/page.tsx`、`src/app/tasks/TasksClient.tsx` を新設し、`MemberHeader.tsx` に `タスク一覧` 導線を追加。
   - 自テナントの閲覧可能図面および `DrawingCollaborator` 共有図面のコメントを横断集計し、4ステータスフィルタ・キーワード絞り込み・6列ソート・行クリックによる `/editor/[drawingId]?commentId=...` ディープリンク（自動パン＆強調表示）を実装。
5. **アカウント不要のゲスト共有・端末記憶（HTTPOnly Cookie）・ログイン統合**
   - `src/lib/guest-device.ts`、`POST /api/public/share/[token]/session`、`/api/public/share/[token]/comments(/[commentId])`、`GET /api/public/guest/overview` を実装し、`src/app/v/[token]/PublicQrViewerClient.tsx` にコメント追加・吹き出し・返信・本人クローズ・初回名記憶を統合。
   - ゲスト専用ポータル `src/app/guest/page.tsx` / `GuestPortalClient.tsx` を新設（未発行・無効 Cookie 時は `src/proxy.ts` と `src/lib/stealth-404.ts` により0バイト HTTP 404）。`dev-login` / `google` ログイン時に `mergeGuestDeviceIntoUser` で閲覧履歴・コメントをアカウントへ自動統合。
6. **所有区分バッジ・アカウント指定共有・容量確認付きコピー**
   - `src/lib/drawing-access.ts`、`GET/POST/DELETE /api/drawings/[drawingId]/collaborators`、`GET /api/projects`、`POST /api/drawings/[drawingId]/copy` を整備。
   - `src/app/projects/ProjectsClient.tsx` に左ツリー `他者から共有 (N)` ノード、所有区分バッジ（`オーナー` / `他者共有` / `同期共有`）、`共有` モーダル内の「アカウント指定で共有」UI、他者共有図面向けの **`自分へコピー` 容量確認モーダル**（残り図面枠・残りDB容量の消費前後プレビュー・上限超過ガード付き）を実装。
7. **マニュアル自動同期**
   - `scripts/generate-manual.ts` を更新し `npm run generate:manual` で `src/generated/manual-data.json` を最新化（他社登録商標 0件）。

### 検証結果
- `npm run generate:manual`：PASS（`sig=40eec6a4ac0a`, tools=20, langs=9）
- `npx tsc --noEmit`：PASS（0エラー）
- `npm run lint`：PASS（0エラー / 0警告）
- `npm run verify:jww`：PASS（Ver.600 / Ver.803 / DXF CP932 / 同梱サンプル15本・22,564図形・リジェクト0・巨大誤認識円0）
- `npm run build`：PASS（全38ルート正常ビルド）
- Headless Chrome CDP E2E（`scratch/verify-task20-all-cdp.mjs`）：全8項目 PASS
  - ステルス 0バイト HTTP 404（`/nonexistent-stealth-t20`, `/tasks`, `/guest`, `/api/tasks`, `/api/public/guest/overview`, `/api/projects`, `/manual`）：PASS
  - 知財クリーンルーム商標スキャン（`AutoCAD` / `Autodesk` / `Jw_cad`）：PASS（0件）
  - Task 1 & 2（実 JWW 図面 `A00 プラン図` 枠整列＋`mousemove` 25回）：`baseDelta=0`, `reactDelta=0` PASS
  - Task 3（`OPEN` 依頼中 → 返信送信 → `ANSWERED` 回答あり自動遷移 → `RESOLVED` クローズ＋ホバー `baseDelta=0`, `reactDelta=0`）：PASS
  - Task 4（`/tasks` フィルタ・ソート・ディープリンク）：PASS
  - Task 5（ゲスト初回名記憶 → 2回目省略 → `/guest` ポータル → ログイン自動統合）：PASS
  - Task 6（法人→個人共有 → `他者共有` バッジ → 容量確認モーダル → `同期共有` コピー作成・クォータ更新）：PASS
  - 検証後の一時テストデータ（コメント・共有リンク・コラボレーター・ゲスト端末・コピー図面・クォータ集計）はクリーンアップ済み
- 確認スクリーンショット：`verify-task20-frame-aligned.png`、`verify-task20-comment-balloon-thread.png`、`verify-task20-tasks-page.png`、`verify-task20-guest-portal.png`、`verify-task20-ownership-copy-modal.png`
- 開発サーバー状態：`http://localhost:3020` 常駐稼働中

### 主な変更ファイル一覧
- `prisma/schema.prisma`、`prisma/migrations/20261222061000_add_comment_answered_guest_device_and_collaborators/migration.sql`
- `src/lib/cad/renderer.ts`、`src/lib/guest-device.ts`、`src/lib/drawing-access.ts`、`src/proxy.ts`
- `src/app/api/auth/dev-login/route.ts`、`src/app/api/auth/google/route.ts`
- `src/app/api/drawings/[drawingId]/comments/route.ts`、`src/app/api/drawings/[drawingId]/comments/[commentId]/route.ts`
- `src/app/api/drawings/[drawingId]/collaborators/route.ts`、`src/app/api/drawings/[drawingId]/copy/route.ts`
- `src/app/api/projects/route.ts`、`src/app/api/tasks/route.ts`
- `src/app/api/public/share/[token]/session/route.ts`、`src/app/api/public/share/[token]/comments/route.ts`、`src/app/api/public/share/[token]/comments/[commentId]/route.ts`、`src/app/api/public/guest/overview/route.ts`
- `src/components/MemberHeader.tsx`、`src/components/EditorCommentsAndModals.tsx`
- `src/app/editor/[drawingId]/page.tsx`、`src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/tasks/page.tsx`、`src/app/tasks/TasksClient.tsx`
- `src/app/guest/page.tsx`、`src/app/guest/GuestPortalClient.tsx`
- `src/app/v/[token]/page.tsx`、`src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `scripts/generate-manual.ts`、`src/generated/manual-data.json`
- `output/result.md`

---

## 24. 印刷・PDF出力時のカラーモード追加（画面色と印刷色の分離）

### 実施内容
1. **印刷・PDFカラーモードの型定義と色補正モジュール新設**
   - `src/lib/cad/types.ts` に `PrintColorMode = "monochrome" | "color_adjusted" | "original"` を追加し、`PrintConfig.colorMode`（既定値 `"color_adjusted"`）を追加。
   - `src/lib/cad/print-color.ts` を新規作成し、`PRINT_COLOR_MODE_OPTIONS`・`parseCssColorToRgb`・`computeRelativeLuminance`・`computeContrastOnWhite`・`adjustColorForWhitePaper`・`resolveEntityPrintColor` を実装。
2. **色補正ロジック（`color_adjusted`：白背景向け自動補正）**
   - 無彩色〜低彩度（`s < 0.14`）：`l >= 0.85` → `#000000`、`l >= 0.62` → `#334155`、その他は維持。
   - 明色有彩色（`Y > 0.50` / `l > 0.50` / 白背景コントラスト `< 4.5:1`）：色相別に濃色へ変換し、WCAG AA `4.5:1` 以上を満たすまで明度を自動調整。
     - `#ffffff`（1.00:1）→ `#000000`（21.00:1）
     - `#ffff00`（1.07:1）→ `#996b00`（4.71:1：濃茶・アンバー系）
     - `#00ffff`（1.25:1）→ `#007a7a`（5.17:1：濃ティール系）
     - `#00ff00`（1.37:1）→ `#008500`（4.82:1：深緑系）
     - `#a3e635`（1.51:1）→ `#557f10`（4.74:1：深黄緑系）
     - `#e2e8f0`（1.23:1）→ `#205397`（7.65:1）
     - `#38bdf8`（2.14:1）→ `#056894`（6.15:1）
     - `#f472b6`（2.65:1）→ `#aa0d5f`（7.16:1）
     - `#ff8800`（2.39:1）→ `#ad5c00`（4.87:1）
     - `#1e3a8a`（10.36:1）・`#b91c1c`（6.47:1）などの既存濃色はそのまま維持。
3. **レンダラー・PDF出力・UI分離統合**
   - `src/lib/cad/renderer.ts`：`RenderOptions.printColorMode` を追加。印刷・PDF時のみ `resolveEntityPrintColor` を使用（線分・図形・文字・寸法値・引出線・図面枠すべて追従、文字カリング下限も印刷時は `1px` に緩和）。画面表示（`resolveEntityDisplayColor`）は一切変更しない。`monochrome` 時は外枠・表題欄テキストも `#000000` で統一。
   - `src/lib/cad/pdf-print.ts`：`renderPrintableSheetCanvas` から `printColorMode` を渡し、`scaleMode === "fixed"` 時のフレーム位置算出を `getTitleFrameWorldRect` ベースへ改善（JWW中央原点図面のズレ防止）。
   - `src/app/editor/[drawingId]/CadEditorClient.tsx`：印刷・PDF出力設定モーダル内に「カラーモード」（**カラー（白背景向け補正）[推奨]** / **モノクロ（黒）** / **そのまま（元の色）**）の3択セレクタと、白背景ライブプレビューキャンバスを追加（モーダルを `max-w-2xl` に拡大し、`閉じる` ボタンの折り返し防止を調整）。
   - `src/app/projects/ProjectsClient.tsx`：版固定PDFダウンロード時も `colorMode` を引き継ぐよう更新。
4. **マニュアル自動同期**
   - `scripts/generate-manual.ts` に `printColorModes` を追加し、`src/app/manual/ManualClient.tsx` 第4章に反映。

### 検証結果
- `npm run generate:manual`：PASS（`sig=5bdc8a8b811e`, tools=20, langs=9）
- `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：すべて PASS（0エラー・0警告・全38ルート正常ビルド）
- 単体コントラスト検証（`print-color.ts`）：検証11色すべて WCAG `4.5:1` 以上、3モード切替ロジック PASS
- Headless Chrome CDP E2E（`scratch/verify-task21-print-color-cdp.mjs`）：全6項目 PASS
  - ステルス0バイト HTTP 404（`/nonexistent-stealth-t21`, `/api/projects`, `/manual`, `/tasks`, `/guest`）：PASS
  - 知財クリーンルーム商標スキャン（`AutoCAD` / `Autodesk` / `Jw_cad`）：PASS（0件）
  - 暗背景エディタ画面に対する白・黄・シアン・黄緑の線／文字／寸法の白背景プレビュー実測：
    - `color_adjusted`：`inkPixels=13327` / `darkChromatic=5576` / `brightYellowLike=0` / `brightCyanLike=0` PASS
    - `monochrome`：`inkPixels=13321` / `chromaticPixels=0`（100%純黒）PASS
    - `original`：`inkPixels=11211`（白文字・白線が白紙上で消失することを確認）/ `brightYellowLike=2055` / `brightCyanLike=1413` PASS
  - PDF出力ボタン実行（コンソールエラー0件）および画面側ダークキャンバスピクセルハッシュ完全一致（画面色非影響）：PASS
  - 実 JWW 図面（`A00 プラン図`）印刷プレビュー＆`/manual` 記載反映：PASS
  - 検証後の一時テスト図面はDBから削除済み
- 確認スクリーンショット：`verify-task21-print-modal-adjusted.png`、`verify-task21-print-modal-mono.png`、`verify-task21-jww-print-preview.png`
- 開発サーバー状態：`http://localhost:3020` 常駐稼働中

### 変更ファイル一覧
- `src/lib/cad/print-color.ts`（新規）
- `src/lib/cad/types.ts`
- `src/lib/cad/renderer.ts`
- `src/lib/cad/pdf-print.ts`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `scripts/generate-manual.ts`
- `src/app/manual/ManualClient.tsx`
- `src/generated/manual-data.json`
- `output/result.md`

## 25. 印刷UIシンプル化（横/縦・フィット既定）・編集/閲覧画面QR共有・QR出力位置右下固定・参照/同期/複製の3区分整理

### 実施内容
1. **印刷・PDF出力モーダルのUIシンプル化**
   - `src/app/editor/[drawingId]/CadEditorClient.tsx`：
     - 用紙の向きを `横` / `縦` の2択のみに簡素化（`√2:1` 等の補足表記を削除）。
     - 用紙サイズ表記を `A2 (594×420 mm)` 等のシンプル表記に統一。
     - 縮尺と拡大縮小モードで `用紙にフィット` を左側・既定値（初期選択固定）に、`実寸縮尺を指定` を右側に配置。
     - 下部ボタンを `プリンタ印刷` と `PDFダウンロード` に一本化し、`版固定PDF` ボタンを廃止して `閲覧ビューQRコードを用紙右下に埋め込む` チェックボックスに連動させた。
   - `src/lib/cad/types.ts`：`PrintConfig.scaleMode` の既定値を `"fit"` に統一。
2. **PDF出力時のQRコード配置を出力用紙の右下へ固定**
   - `src/lib/cad/pdf-print.ts`：`drawPrintSheetBottomRightQr` を新設し、図面座標や縮尺・向きに依存せず出力用紙の右下コーナー（余白 `8mm`、クワイエットゾーン `2.5mm`、白背景、細枠線、ラベル付き、サイズ `22〜38mm`）へ固定描画するよう変更。エディタの印刷プレビューキャンバスにも同一ロジックで反映した。
3. **編集・閲覧の両モードおよび `/v/[token]` 上部バーへの「共有（QR）」ボタン常設**
   - `src/app/editor/[drawingId]/CadEditorClient.tsx`：`編集`・`閲覧` どちらのモードでも常時 `共有` ボタン（`editor-share-qr-btn`）を表示し、大きなQRコード表示・リンクコピー・コメント投稿許可（`allowComments`）トグル・オーナー限定メール招待を備えた `editor-share-qr-modal` を実装。
   - `src/app/api/drawings/[drawingId]/share/route.ts`：`resolvePublicOrigin` ヘルパーを追加し、`x-forwarded-host` / `host` ヘッダーを参照して `0.0.0.0` を `localhost` へ正規化することで、QRコードおよびコピー用URLが常に有効なオリジンになるよう修正。
   - `src/app/v/[token]/PublicQrViewerClient.tsx`：上部バーに `共有` ボタン（`viewer-share-qr-btn`）とQRモーダルを追加し、`allowComments: false` 時は新規コメント追加・返信UIを抑止。
   - `src/app/api/share/[shareId]/route.ts`、`src/app/api/public/share/[token]/session/route.ts`、`comments/route.ts`、`comments/[commentId]/route.ts`：`allowComments` の更新・返却および `POST` コメント/返信時のサーバー側 `403` ガードを追加。
4. **所有・共有区分の3段階整理（参照 / 同期 / 複製）と図面一覧の「所有者」列**
   - DBマイグレーション `prisma/migrations/20261222073500_add_share_allow_comments_and_collaborator_sync/migration.sql` を作成・適用（`ShareLink.allowComments`、`DrawingCollaborator` の同期スナップショットカラム `isSynced`、`synced*`、`sourceDeleted`）。
   - `src/app/api/drawings/[drawingId]/sync/route.ts`（新規）：`POST` で同一行を `参照` から `同期` 状態へ切り替え（容量チェック＋スナップショット取得）、`DELETE` で同期解除。
   - `src/lib/drawing-access.ts`、`src/lib/quota.ts`、`src/app/api/drawings/[drawingId]/route.ts`、`bulk-delete/route.ts`、`projects/route.ts`、`tasks/route.ts`、`src/proxy.ts`：`OWNER` / `REFERENCE` / `SYNCED` / `DUPLICATED` の4区分統一、元図面更新時の同期自動反映、元図面削除時の同期データ保護（`sourceDeleted: true` で閲覧継続）、同期分のDB容量カウントを実装。
   - `src/app/projects/ProjectsClient.tsx`・`src/app/tasks/TasksClient.tsx`：`所有者` 列（`オーナー` / `参照` / `同期` / `複製`）と `同期する` / `解除` / `複製する` 操作（容量確認モーダル連動）を追加し、`版固定` を `複製` に統合して廃止。
5. **マニュアル自動同期**
   - `scripts/generate-manual.ts`、`src/app/manual/ManualClient.tsx`、`src/generated/manual-data.json` を最新仕様へ更新（`sig=b8e6eb1dd4f5`）。

### 検証結果
- `npm run generate:manual`：PASS（`sig=b8e6eb1dd4f5`, tools=20, langs=9）
- `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：すべて PASS（0エラー・0警告・全38ルート正常ビルド・公式サンプル `.jww` 全15件 22,564図形同期OK・拒否0件・巨大円0件）
- Headless Chrome CDP E2E（`verify-task22-all-cdp.mjs`）：全6項目 PASS
  - `[1/6]` ステルス0バイト HTTP 404（`/nonexistent-stealth-t22`, `/api/projects`, `/manual`, `/tasks`, `/guest`）：PASS
  - `[2/6]` 知財クリーンルーム商標スキャン（0件）：PASS
  - `[3/6]` 印刷モーダル簡素化（`A2 (594×420 mm)`・`横`/`縦`・`用紙にフィット` 左側かつ既定アクティブ・`版固定PDF` 廃止）および右下QR実測（`width=311, height=220, darkInBR=336`）：PASS
  - `[4/6]` 編集モード・閲覧モード双方および `/v/[token]` での `共有` QR表示（URL `http://localhost:3020/v/...`、`0.0.0.0` 非混入）：PASS
  - `[5/6]` `所有者` 列、`参照` → `同期`（同一行遷移）、`複製`（新規行追加）、元削除後の同期閲覧生存：PASS
  - `[6/6]` `/manual` 反映確認：PASS
  - 検証後の一時テストレコード削除およびクォータ再計算：完了
- 確認スクリーンショット：`verify-task22-print-modal-qr-br.png`、`verify-task22-editor-share-qr.png`、`verify-task22-projects-ownership-sync.png`、`verify-task22-projects-duplicated.png`
- 開発サーバー状態：`http://localhost:3020` 常駐稼働中

### 変更ファイル一覧
- `prisma/schema.prisma`
- `prisma/migrations/20261222073500_add_share_allow_comments_and_collaborator_sync/migration.sql`（新規）
- `src/app/api/drawings/[drawingId]/sync/route.ts`（新規）
- `src/app/api/drawings/[drawingId]/route.ts`
- `src/app/api/drawings/[drawingId]/share/route.ts`
- `src/app/api/drawings/bulk-delete/route.ts`
- `src/app/api/projects/route.ts`
- `src/app/api/public/share/[token]/comments/[commentId]/route.ts`
- `src/app/api/public/share/[token]/comments/route.ts`
- `src/app/api/public/share/[token]/session/route.ts`
- `src/app/api/share/[shareId]/route.ts`
- `src/app/api/tasks/route.ts`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/manual/ManualClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/tasks/TasksClient.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/generated/manual-data.json`
- `src/lib/cad/pdf-print.ts`
- `src/lib/cad/types.ts`
- `src/lib/drawing-access.ts`
- `src/lib/quota.ts`
- `src/proxy.ts`
- `scripts/generate-manual.ts`
- `output/result.md`

## 26. 上部ヘッダー大幅整理・出力の共有統合・版管理UI廃止と保存一本化・保護（ロック）機能追加

### 実施内容
1. **上部ヘッダーの整理・1行化（描画領域の拡大）**
   - `src/app/editor/[drawingId]/CadEditorClient.tsx`（1440×900 でヘッダー高さ `43px`・1行表示を達成）：
     - `ショートカット: ON` をヘッダーから削除し、`/settings` 個人設定の端末別 `localStorage` 設定へ移動（`src/components/AppPreferencesProvider.tsx` の `fitcad_shortcuts_enabled`、`src/app/settings/SettingsClient.tsx`）。
     - `DXF出力`・`JWW出力`・`印刷 / PDF` ボタンをヘッダーから撤去し、`共有` モーダル（タイトル `共有と出力`）内に **「QR / リンク共有」** と **「出力（印刷 / PDF / DXF / JWW 並列）」** の2セクションとして統合。
     - `吹き出し` ボタンをヘッダーから撤去し、`コメント` パネルヘッダー内へ移動（`src/components/EditorCommentsAndModals.tsx` の `CommentsListDrawer`）。
     - `全体表示 [F]` を `全体表示` に短縮し、`[F]` をツールチップへ移動。
     - `スナップ`・`直交` を短いラベルのみ＋背景色によるON/OFF判別（`スナップ` ON=緑 / `直交` ON=青 / OFF=グレー）に変更し、ショートカットキーと記号説明を `title` ツールチップへ集約。
2. **版管理（リビジョン更新）UI の廃止と「保存」一本化**
   - `CadEditorClient.tsx`：`上書き保存` と `保存（版更新）` を廃止し、単一の `保存` ボタン（`editor-save-btn`）に一本化。図面切替ドロップダウン（`InEditorDrawingSwitcher`）および図面枠QR設定の `Rev.` / 版固定UIを撤去。
   - `src/app/projects/ProjectsClient.tsx`：`最新Rev` 列とリビジョン版履歴モーダルを削除（既存DBカラム・テーブルは非破壊維持）。
3. **図面の「保護（ロック / 閲覧専用）」機能の新設**
   - 非破壊DBマイグレーション `prisma/migrations/20261222081000_add_drawing_is_protected/migration.sql` を作成・適用（`Drawing.isProtected Boolean NOT NULL DEFAULT false`、計10マイグレーション）。
   - バックエンド強制ガード：
     - `src/lib/drawing-access.ts`：`isProtected`・`canToggleProtect` を解決。
     - `src/app/api/drawings/[drawingId]/route.ts`：保護トグル専用 `PATCH`（管理者/オーナー/作成者許可、`ADMIN_ONLY` のトグル可）、保護中の通常編集・上書き保存 `PATCH` / 削除 `DELETE` を `403` で拒否。
     - `src/app/api/drawings/bulk-delete/route.ts`：保護中図面をスキップ（全件保護中は `403`）。
     - `src/app/api/drawings/batch-transfer/route.ts`：保護中図面の移動を `403` で拒否（複製は可）。
     - `src/app/api/drawings/[drawingId]/copy/route.ts`：保護中図面の複製を許可し、任意オプション `protectCopy` で「保護状態で複製（確定版保管）」に対応。
     - `src/app/api/drawings/[drawingId]/revisions/route.ts`・`src/app/api/sync/push/route.ts`：保護中図面への復元・上書き同期をブロック。
     - `src/app/api/projects/route.ts`：`isProtected`・`canToggleProtect` を返却。
   - UI：`ProjectsClient.tsx` の行操作・編集モーダルに `保護` トグルとバッジ、複製時の `保護状態で作成` チェックボックスを追加。`CadEditorClient.tsx` にも `保護` トグル（および保護中は自動で閲覧モード固定・`編集` ボタン無効化・`複製` ボタン表示）を追加。
4. **マニュアル自動同期**
   - `scripts/generate-manual.ts`・`src/app/manual/ManualClient.tsx`・`src/generated/manual-data.json` を最新仕様へ更新（`sig=20fbc00c31b4`）。

### 検証結果
- `npx prisma migrate deploy` / `npx prisma generate`：PASS（10マイグレーション適用済み）
- `npm run generate:manual`：PASS（`sig=20fbc00c31b4`, tools=20, langs=9）
- `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：すべて PASS（0エラー・0警告・全38ルート正常ビルド・公式サンプル `.jww` 全15件 22,564図形同期OK・拒否0件・巨大円0件）
- Headless Chrome CDP E2E（`verify-task23-all-cdp.mjs`）：全7項目 PASS
  - `[1/7]` ステルス0バイト HTTP 404（`/nonexistent-stealth-t23`, `/api/projects`, `/manual`, `/tasks`, `/settings`）：PASS
  - `[2/7]` 知財クリーンルーム商標スキャン（0件）：PASS
  - `[3/7]` `/settings` の `キーボードショートカット（この端末）` トグルおよび `localStorage` 保存：PASS
  - `[4/7]` エディタ上部ヘッダー整理（`headerHeight=43px`・1行）、短縮 `スナップ`/`直交`/`全体表示`/`保存`、コメントパネル内の `吹き出し` トグル：PASS
  - `[5/7]` 統合 `共有と出力` モーダル（QR/リンク共有＋印刷/PDF/DXF/JWW 4並列）：PASS
  - `[6/7]` 図面保護 ON/OFF（保護中 `PATCH=403`, `DELETE=403`, `bulk-delete=403`, コメント `POST=200`, 複製 `POST=200`、保護中エディタの編集無効化と複製導線、解除後の編集復帰）：PASS
  - `[7/7]` `/manual` 反映確認および検証後一時レコード削除・クォータ再計算：PASS
- 確認スクリーンショット：`verify-task23-settings-shortcuts.png`、`verify-task23-editor-header.png`、`verify-task23-share-export-modal.png`、`verify-task23-projects-protected.png`
- 開発サーバー状態：`http://localhost:3020` 常駐稼働中

### 変更ファイル一覧
- `prisma/schema.prisma`
- `prisma/migrations/20261222081000_add_drawing_is_protected/migration.sql`（新規）
- `src/lib/drawing-access.ts`
- `src/app/api/drawings/[drawingId]/route.ts`
- `src/app/api/drawings/[drawingId]/copy/route.ts`
- `src/app/api/drawings/[drawingId]/revisions/route.ts`
- `src/app/api/drawings/bulk-delete/route.ts`
- `src/app/api/drawings/batch-transfer/route.ts`
- `src/app/api/sync/push/route.ts`
- `src/app/api/projects/route.ts`
- `src/components/AppPreferencesProvider.tsx`
- `src/components/EditorCommentsAndModals.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/editor/[drawingId]/page.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/manual/ManualClient.tsx`
- `src/generated/manual-data.json`
- `scripts/generate-manual.ts`
- `output/result.md`

## 27. エディタ上部ヘッダー2行化（下端ステータスバー移動）・「契約設定 / 端末設定」の2画面分離（PC/タブレット/スマホ連動マトリクス）

### 実施内容
1. **「契約設定」と「端末設定」の2画面分離（DB永続化＋全端末連動マトリクス）**
   - 非破壊DBマイグレーション `prisma/migrations/20261222083500_add_user_device_settings/migration.sql` を作成・適用（`User.deviceSettings JSONB`、計11マイグレーション）。
   - 共通モジュール `src/lib/device-settings.ts`（`pc` / `tablet` / `mobile` の3枠＋項目別 `linked` フラグ・正規化・既定値：`Undo / Redo ボタン表示` は PC=OFF / タブレット・スマホ=ON、線の太さは PC=細線 / タブレット・スマホ=標準）を新設。
   - `src/app/api/settings/device/route.ts`（新規）・`src/app/api/auth/me/route.ts`・`src/proxy.ts`（`/device-settings` および `/api/settings/device` を会員エリアへ登録・未認可時ステルス0バイト404）を整備。
   - `src/components/AppPreferencesProvider.tsx`：DB `deviceSettings` を正本（`localStorage` キャッシュ併用）とし、画面幅に応じた現在端末種別の設定値を全画面へ即時反映（`showUndoRedoButtons` も公開）。
   - `src/components/MemberHeader.tsx`：`端末設定`（`/device-settings`）ナビを追加。
   - `src/app/settings/SettingsClient.tsx`：契約・アカウント・出力既定のみに整理（出力用紙サイズ表記を `A4 (297×210 mm)` / `A3 (420×297 mm)` 等へ簡素化し、`√2` や向き表記を削除、端末設定への誘導リンクを追加）。
   - `src/app/device-settings/page.tsx`・`src/app/device-settings/DeviceSettingsClient.tsx`（新規）：横軸 `PC` / `タブレット` / `スマホ`（現在端末に `使用中` ハイライト）× 縦軸6項目（カラーテーマ・線の表示太さ・背景グリッド表示・キーボードショートカット・Undo / Redo ボタン表示・CAD入力モード既定値）× 項目別 `全端末連動` チェックボックスのマトリクスUIを実装し、即時DB保存。
2. **エディタ上部ヘッダー2行化と下端ステータスバー統合**
   - `src/app/editor/[drawingId]/CadEditorClient.tsx`・`src/app/editor/[drawingId]/page.tsx`・`src/components/EditorCommentsAndModals.tsx`：
     - `保護` ボタンと図面名変更鉛筆アイコンをエディタ上部ヘッダーから撤去し、`/projects`（図面一覧）へ一本化（保護中は `InEditorDrawingSwitcher` 内に `🔒 保護` バッジを表示）。
     - `Undo` / `Redo` ボタンを端末設定の `Undo / Redo ボタン表示` が ON のときのみ表示（OFF 時も `Ctrl+Z` / `Ctrl+Y` は動作）。
     - 上部ヘッダーを **編集時2行（`43px` + `35.5px`）・閲覧時1行** に厳密固定。
     - 旧3行目の要素（`スナップ`・`直交`・`図面枠`・`基準点コピー`・ツール別パラメータ・`数値ダイレクト入力`）を **キャンバス下端の1行ステータスバー（`32px`）** へ移動。
3. **マニュアル自動同期**
   - `scripts/generate-manual.ts`・`src/app/manual/ManualClient.tsx`・`src/generated/manual-data.json` を最新仕様へ更新（`sig=283b918e74ff`）。

### 検証結果
- `npx prisma migrate deploy` / `npx prisma generate`：PASS（11マイグレーション適用済み）
- `npm run generate:manual`：PASS（`sig=283b918e74ff`, tools=20, langs=9）
- `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：すべて PASS（0エラー・0警告・全40ルート正常ビルド・公式サンプル `.jww` 全15件 22,564図形同期OK・拒否0件・巨大円0件）
- Headless Chrome CDP E2E（`verify-task24-all-cdp.mjs`）：全7項目 PASS
  - `[1/7]` ステルス0バイト HTTP 404（`/nonexistent-stealth-t24`, `/device-settings`, `/api/settings/device`, `/settings`, `/manual`）：PASS
  - `[2/7]` 知財クリーンルーム商標スキャン（0件）：PASS
  - `[3/7]` `/settings` 契約設定整理・シンプル用紙表記・`/device-settings` 導線：PASS
  - `[4/7]` `/device-settings` マトリクス（既定 `Undo/Redo`: PC=OFF / タブ・スマホ=ON）、`全端末連動` 3端末同時反映、DB永続化：PASS
  - `[5/7]` エディタ上部2行化（`headerH=43px`, `navH=35.5px`）・`保護`/`鉛筆` 非表示・PC既定 `Undo/Redo` 非表示・下端ステータスバー（`footerH=32px`、`スナップ`/`直交`/`図面枠`/`基準点コピー`/`数値ダイレクト入力`）：PASS
  - `[6/7]` `/device-settings` で PC の `Undo / Redo ボタン表示` を ON → `/editor` に即反映：PASS
  - `[7/7]` `/manual` 反映確認および検証後ユーザー設定の原状復元：PASS
- 確認スクリーンショット：`verify-task24-settings-clean.png`、`verify-task24-device-settings-matrix.png`、`verify-task24-editor-2row-bottom-bar.png`、`verify-task24-editor-undo-enabled.png`
- 開発サーバー状態：`http://localhost:3020` 常駐稼働中

### 変更ファイル一覧
- `prisma/schema.prisma`
- `prisma/migrations/20261222083500_add_user_device_settings/migration.sql`（新規）
- `src/lib/device-settings.ts`（新規）
- `src/app/api/settings/device/route.ts`（新規）
- `src/app/device-settings/page.tsx`（新規）
- `src/app/device-settings/DeviceSettingsClient.tsx`（新規）
- `src/proxy.ts`
- `src/app/api/auth/me/route.ts`
- `src/components/AppPreferencesProvider.tsx`
- `src/components/MemberHeader.tsx`
- `src/components/EditorCommentsAndModals.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/editor/[drawingId]/page.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/manual/ManualClient.tsx`
- `src/generated/manual-data.json`
- `scripts/generate-manual.ts`
- `output/result.md`

## 28. コメント機能の編集モード対応・表示3段階切替（表示なし/ピン表示/吹き出し表示）・クローズ済みフィルタ修正

### 実施内容
1. **編集モードでもコメント追加可能化（コメント一覧サブ画面内へ一本化）**
   - `src/components/EditorCommentsAndModals.tsx`（`CommentsListDrawer`）：サブ画面ヘッダー直下の操作バーへ **`コメント追加`** ボタン（`comments-drawer-pin-add-btn`）を配置し、編集モード・閲覧モード双方で図面上クリック／タップから新規ピン留めコメントを登録可能にした。
   - `src/app/editor/[drawingId]/CadEditorClient.tsx`：上部ヘッダーの閲覧専用 `コメント追加` ボタンを撤去し、編集モード中の `pinAddMode`（左クリックで座標確定、右クリック・`Esc` で解除、タッチタップ配置対応、カーソル `cursor-cell`・ガイド文言連動）を実装。
2. **コメント表示切替の3段階拡張**
   - `src/lib/cad/renderer.ts`：`CommentDisplayMode = "none" | "pins" | "balloons"` を追加。`none`（`表示なし`）はピン・吹き出しともに非描画、`pins`（`ピン表示`）は番号ピンのみ描画（ホバー／選択でも吹き出しを出さない）、`balloons`（`吹き出し表示`）はピン＋吹き出し本文を描画。
   - `EditorCommentsAndModals.tsx`・`CadEditorClient.tsx`・`src/app/v/[token]/PublicQrViewerClient.tsx`：既存の2択 `吹き出し: ON/OFF` を `表示なし` / `ピン表示` / `吹き出し表示` の3段階セグメント切替へ統一（`表示なし` 時はピンヒットテストも無効化）。
3. **ステータスフィルタにおけるクローズ済み漏洩の修正**
   - `CadEditorClient.tsx`・`PublicQrViewerClient.tsx`・`EditorCommentsAndModals.tsx`（`CanvasCommentPinsOverlay`）：`overlayComments` およびピン描画フィルタから `|| c.id === activeCommentId` を削除し、フィルタ切替時に対象外の `activeCommentId` をクリアすることで、`依頼中` / `回答あり` タブにクローズ済みコメントが残らない厳密抽出（`すべて` は全件、`依頼中` は `OPEN` のみ、`回答あり` は `ANSWERED` のみ、`クローズ` は `RESOLVED` のみ）へ修正。
4. **マニュアル自動同期**
   - `scripts/generate-manual.ts`・`src/app/manual/ManualClient.tsx`・`src/generated/manual-data.json` を最新仕様へ更新（`sig=283b918e74ff`）。

### 検証結果
- `npm run generate:manual` / `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：すべて PASS（0エラー・0警告・全40ルート正常ビルド・公式サンプル `.jww` 全15件 22,564図形同期OK・拒否0件・巨大円0件）
- Headless Chrome CDP E2E（`verify-task25-all-cdp.mjs`）：全6項目 PASS
  - `[1/6]` ステルス0バイト HTTP 404（`/nonexistent-stealth-t25`, `/api/projects`, `/manual`, `/tasks`）：PASS
  - `[2/6]` 知財クリーンルーム商標スキャン（0件）：PASS
  - `[3/6]` 編集モードでのコメント一覧サブ画面 `コメント追加` → キャンバスクリック → DB保存（ヘッダーに追加ボタン非露出確認）：PASS
  - `[4/6]` 3段階表示切替のオーバーレイ描画実測（`nonePx=0`, `pinsPx=3768`, `balloonsPx=58770`）：PASS
  - `[5/6]` クローズ選択状態からの `依頼中` / `回答あり` / `クローズ` / `すべて` フィルタ厳密検証：PASS
  - `[6/6]` `/manual` 反映確認および検証用一時コメント4件のDB削除：PASS
- 確認スクリーンショット：`verify-task25-edit-mode-add-comment.png`、`verify-task25-display-pins.png`、`verify-task25-display-balloons.png`、`verify-task25-filter-open-excludes-closed.png`
- 開発サーバー状態：`http://localhost:3020` 常駐稼働中

### 変更ファイル一覧
- `src/lib/cad/renderer.ts`
- `src/components/EditorCommentsAndModals.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/app/manual/ManualClient.tsx`
- `src/generated/manual-data.json`
- `scripts/generate-manual.ts`
- `output/result.md`

## 29. ピン形状のティアドロップ化＆ドラッグ移動・図面メタ情報拡張・区分フォルダ単位2.5Dモデル生成／干渉チェック・モデルQR共有＆3D空間コメント

### 実施内容
1. **コメントピンのティアドロップ化（先端アンカー）とドラッグ移動（2D / 2.5D 共通）**
   - `src/lib/cad/renderer.ts`：画面px基準（ズーム不変）の Google マップ風ドロップピン描画ヘルパー `drawTeardropPin` およびヒットテスト `hitTestTeardropPinScreen` を共通エクスポート。先端 `(tipX, tipY)` を実座標へ厳密一致させ、`overlayComments`・`PublicQrViewerClient.tsx`・3D ビューワすべてで統一。
   - `src/app/api/drawings/[drawingId]/comments/[commentId]/route.ts`：`PATCH` に `worldX / worldY` 座標更新を追加（保護中 `isProtected = true` 図面は `403` で移動禁止、編集権限／作成者本人検証付き）。
   - `src/app/editor/[drawingId]/CadEditorClient.tsx`：`draggingPinRef` によりドラッグ中は上層オーバーレイキャンバスのみ再描画（ベースキャンバス再描画 `0` 回・React再レンダリング `0` 回）、ドロップ時に `PATCH` で DB 永続化。失敗時は元座標へ自動ロールバック。
   - `src/components/EditorCommentsAndModals.tsx`：コメント一覧サブ画面にドラッグ移動案内（保護中は移動無効案内）を追加。
2. **図面のモデル化メタ情報と非破壊 DB スキーマ拡張（Migration 12）**
   - `prisma/schema.prisma` および `prisma/migrations/20261222130000_add_25d_modeling_and_spatial_comments/migration.sql`：
     - `Drawing` に任意メタ情報 7 カラムを追加（`drawingKind` / `discipline` / `floorLabel` / `baseElevationMm`（負値許容） / `extrusionHeightMm` / `originX` / `originY`）。
     - `ModelSet`・`ModelComment`・`ModelCommentReply` テーブルを新設（保護フラグ・QR共有トークン・カメラ視点保存・ゲスト端末対応）。
   - `src/app/api/drawings/[drawingId]/route.ts`：`GET` / `PATCH` で上記 7 メタ情報の取得・バリデーション付き保存に対応（通常の作図・登録時は既定値で任意のまま）。
3. **2.5D 空間モデル生成・自動干渉検出エンジン＆3D ビューワ（クリーンルーム独自実装）**
   - `src/lib/cad/model-25d.ts`：物理フォルダ構成を維持したまま図面群から 2.5D シーンを構築（平面系は押し出しボックス／円柱、立面図・断面図・ボーリング柱状図は垂直参照板）。異区分間かつ X/Y（OBB/円柱 SAT 判定）と Z 高さ範囲が重複する箇所（建築：梁×ダクト、地盤：杭×地下埋設物等）をクラスタリングして自動抽出。
   - `src/lib/cad/model-viewer-3d.ts`・`src/components/ModelViewer3DCanvas.tsx`：外部 WebGL 依存なし（ヘッドレス環境・任意ブラウザで確実に動作する純粋 TypeScript Canvas2D 3D 透視投影エンジン）。左ドラッグ回転・右/Shiftドラッグパン・ホイール/2本指ピンチズーム・視点プリセット（鳥瞰/平面/正面/側面/全体）・半透明赤/オレンジ干渉ボックス・3Dティアドロップピン・水平面レイ交差によるピン配置＆ドラッグ移動を実装。
4. **2.5D 干渉チェック画面（`/clash-check`）・モデルQR共有（`/v/model/[token]`）・API 群**
   - 会員向け API：`src/lib/model-set-helper.ts`、`src/app/api/models/route.ts`、`src/app/api/models/[modelId]/route.ts`、`src/app/api/models/[modelId]/share/route.ts`、`src/app/api/models/[modelId]/comments/route.ts`、`src/app/api/models/[modelId]/comments/[commentId]/route.ts`。
   - 公開モデル共有 API：`src/app/api/public/model-share/[token]/route.ts`、`src/app/api/public/model-share/[token]/comments/route.ts`、`src/app/api/public/model-share/[token]/comments/[commentId]/route.ts`（ゲスト端末 Cookie 記憶＋認証ユーザー対応）。
   - 画面：`src/app/clash-check/page.tsx`・`ClashCheckClient.tsx`、`src/app/v/model/[token]/page.tsx`・`PublicModelViewerClient.tsx`。区分表示 ON/OFF、個別図面除外、図面メタ編集・DB保存、干渉候補クリックフォーカス、空間コメント（座標 `(X,Y,Z)`＋カメラ視点保存・選択時視点復元・3ステータス厳密フィルタ・3段階表示切替）、保護ロック、QR共有（`resolveModelPublicOrigin` により `0.0.0.0` 非露出）。
   - `src/components/MemberHeader.tsx`・`src/app/projects/ProjectsClient.tsx`：`2.5D干渉チェック` 導線を追加。
   - `src/proxy.ts`：`/clash-check`、`/api/models*`、`/v/model/[token]`、`/api/public/model-share/[token]*` をステルス 0 バイト HTTP 404 検証対象へ登録。
5. **マニュアル自動同期**
   - `scripts/generate-manual.ts`・`src/generated/manual-data.json` を最新仕様へ更新（`sig=d0f5ad093e00`）。

### 検証結果
- `npx prisma migrate deploy && npx prisma generate`：12 マイグレーション適用完了・Prisma Client 再生成 OK
- `npm run generate:manual` / `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：すべて PASS（0エラー・全42ルート正常ビルド・公式サンプル `.jww` 全15件 22,564図形同期OK）
- Headless Chrome CDP E2E（`verify-task26-all-cdp.mjs`）：全項目 PASS
  - ステルス 0 バイト HTTP 404（`/clash-check`, `/api/models`, `/v/model/invalid-token-123456`, `/api/public/model-share/invalid-token-123456`, `/undefined-task26-probe`）：PASS
  - 知財クリーンルーム商標スキャン（0件）：PASS
  - 2D ティアドロップピン描画＆ドラッグ移動：`baseBefore=1 -> baseDuring=1`（ベース再描画0回）、`orig=(5000,5000) -> after=(12922.1,11898.8) distMm=10504.9` DB永続化確認：PASS
  - `/clash-check` 2.5Dモデル生成・回転・自動干渉検出：`clashes=5`（構造×機械＋電気地中配管×地盤杭）、`yaw 0.72 -> -0.16`：PASS
  - 3D 空間コメント視点復元：`savedYaw=-0.16 -> movedAway=-1.6 -> restored=-0.16`：PASS
  - モデルQR共有 `/v/model/[token]`：`http://localhost:3020/v/model/...`（`0.0.0.0` 非含有）、QR画像生成OK、公開ビュー `clashes=5`、機械区分OFFで `clashes=1`：PASS
  - 検証用一時レコード（2Dコメント・モデルセット・図面4件・フォルダ1件）はすべて削除済み
- 確認スクリーンショット：`verify-task26-2d-teardrop-pin.png`、`verify-task26-2d-pin-dragged.png`、`verify-task26-clash-check-3d.png`、`verify-task26-spatial-comment-restore.png`、`verify-task26-public-model-qr.png`
- 開発サーバー状態：`http://localhost:3020` 常駐稼働中

### 変更・新規作成ファイル一覧
- `prisma/schema.prisma`
- `prisma/migrations/20261222130000_add_25d_modeling_and_spatial_comments/migration.sql`
- `src/lib/cad/renderer.ts`
- `src/lib/cad/model-25d.ts`
- `src/lib/cad/model-viewer-3d.ts`
- `src/lib/model-set-helper.ts`
- `src/components/ModelViewer3DCanvas.tsx`
- `src/components/EditorCommentsAndModals.tsx`
- `src/components/MemberHeader.tsx`
- `src/proxy.ts`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/app/clash-check/page.tsx`
- `src/app/clash-check/ClashCheckClient.tsx`
- `src/app/v/model/[token]/page.tsx`
- `src/app/v/model/[token]/PublicModelViewerClient.tsx`
- `src/app/api/drawings/[drawingId]/route.ts`
- `src/app/api/drawings/[drawingId]/comments/[commentId]/route.ts`
- `src/app/api/models/route.ts`
- `src/app/api/models/[modelId]/route.ts`
- `src/app/api/models/[modelId]/share/route.ts`
- `src/app/api/models/[modelId]/comments/route.ts`
- `src/app/api/models/[modelId]/comments/[commentId]/route.ts`
- `src/app/api/public/model-share/[token]/route.ts`
- `src/app/api/public/model-share/[token]/comments/route.ts`
- `src/app/api/public/model-share/[token]/comments/[commentId]/route.ts`
- `scripts/generate-manual.ts`
- `src/generated/manual-data.json`
- `output/result.md`


## 30. 本番公開向け SaaS 基盤（個人Google認証×多対多マルチテナント・Stripe課金・Web Worker干渉計算・システム管理4分類検索・外部連携API窓口）

### 実施内容
1. **低コスト・低負荷アーキテクチャの徹底**
   - `src/lib/cad/clash-worker-client.ts`：2.5D モデル干渉チェック（OBB / 円柱 SAT 交差・高さ重複クラスタリング）をブラウザ内 **Web Worker** で非同期実行し、サーバー側の CPU・メモリ消費ゼロを実現。サーバーには軽量 JSON サマリー（`ModelSet.clashSummaryJson`）・コメント・ピンのみ保存。
   - `src/lib/client-image-compress.ts`：将来の画像添付・Cloudflare R2 直送を見据えたクライアント側画像リサイズ・圧縮ヘルパー（長辺 `1600px`、WebP/JPEG 変換）および `Tenant.storageLimitMb` クォータ連動を実装。
   - プラン選択画面（`/settings`・`/tenant-admin`）にセルフサービス方針（「個別サポートは大手法人契約を除き非対応（FAQおよび自動操作マニュアル・AIガイド対応のみ）」）を明記。
2. **個人Google認証 × 法人契約マルチテナント（`Membership` 多対多・招待・即時遮断・ワークスペース切替）**
   - `prisma/schema.prisma` および Migration 13（`prisma/migrations/20261222140000_saas_multitenant_stripe_external_api/migration.sql`）：
     - `User`（`googleSub`, `avatarUrl`, `isSuspended`）、`Tenant`（6桁 `tenantNumber`, 6種 `planCode`, `isAdHidden`, `seatLimit`, `storageLimitMb`, `modelLimit`, `clashCheckMonthlyLimit`, Stripe 管理カラム, 外部 API カラム）、`Membership`（`OWNER` / `ADMIN` / `MEMBER`, `ACTIVE` / `INVITED` / `REVOKED`）、`Invitation`（有効期限・最大人数・対象メール任意指定）、`ClashCheckRun`、`SystemConfig`、`StripeWebhookEvent` を追加し既存データを非破壊バックフィル。
   - `src/lib/auth-guard.ts`・`src/proxy.ts`：全保護ルートで `Membership(userId, tenantId, status="ACTIVE")` と `User.isSuspended` / `Tenant.status` を検証し、`REVOKED` 変更時に個人アカウントを残したまま法人データアクセスを即座に遮断（0バイト HTTP 404）。
   - `src/components/MemberHeader.tsx`・`src/app/api/workspaces/*`：ヘッダーにワークスペース切替ドロップダウン（個人ワークスペース ⇄ 複数法人ワークスペース）を常設。個人契約では `/settings`（`契約設定`）へ集約し、法人 `OWNER` / `ADMIN` のみ上部メニューに `管理画面`（`/tenant-admin`）を表示（法人 `MEMBER` には非表示かつ直アクセス時は0バイト HTTP 404）。
   - `src/app/tenant-admin/*`・`src/app/invite/[token]/*`：法人管理者による招待リンク発行・失効、個人の `@gmail.com` アカウントでの参加、シート上限チェック、メンバーロール変更、退職・外注終了時の即時切り離し（`REVOKED`）を実装。
3. **非会員からのタスク連携と会員・法人昇格フロー（`非会員 → 個人 → 法人`）**
   - `/v/[token]`・`/v/model/[token]` および `src/lib/guest-promotion-client.ts`：閲覧・コメントした共有トークンと表示名を `localStorage`（`fitcad_guest_promotion_v1`）および端末 Cookie に保持し、ログイン済みアクセス時はアカウント名・所属を自動セット。
   - `/login?promote=1` および `POST /api/workspaces/claim-guest`：Google ログイン完了直後に過去閲覧した共有図面・モデルを個人ワークスペースの「共有された図面」へ自動紐付け。
   - 個人アカウントから新規法人作成時（`POST /api/workspaces`）に「個人データを法人へ移行（`migrate`）」または「個人ワークスペースに残す（`keep`）」を選択可能。
4. **6プラン体系・月間2.5D干渉チェック上限・Stripe サブスクリプション基盤**
   - `src/lib/plans.ts`：`PERSONAL_FREE`（広告あり・干渉月5回）、`PERSONAL_ADFREE`（月額110円税込・広告なし・無料枠同一クォータ・干渉月5回）、`PERSONAL_PRO`（広告なし・干渉無制限・中クォータ）、`PERSONAL_MAX`（広告なし・干渉無制限・大クォータ）、`CORP_FREE`（広告あり・干渉月5回・最大3名）、`CORP_STANDARD`（広告なし・干渉無制限・シート数自動日割り計算・月額カード＋年額 `jp_bank_transfer` バーチャル口座銀行振込対応）。
   - `POST /api/models/[modelId]/clash-run`：当月（JST基準）の干渉チェック実行回数を計測し、無料枠・Ad-Free の月5回超過時は `429` とアップグレード導線を返却。
   - `src/lib/stripe.ts`・`src/app/api/billing/(checkout|portal|cancel|seats)`・`src/app/api/webhooks/stripe/route.ts`：
     - 外部 SDK 非依存の軽量 Stripe REST v1 クライアント＋`crypto.timingSafeEqual` による HMAC-SHA256 Webhook 署名検証＋`StripeWebhookEvent` 冪等テーブルを実装。
     - `checkout.session.completed`、`customer.subscription.updated`、`customer.subscription.deleted`、`invoice.payment_failed`、`invoice.paid` を処理し、期間末解約予約（`CANCEL_AT_PERIOD_END`）では `currentPeriodEnd` まで有料機能・広告非表示を維持し、期間満了時に自動で無料枠（`PERSONAL_FREE` / `CORP_FREE`）へ降格（データ非削除・閲覧維持）。
5. **システム最高管理者コンソール（`/sysadmin`）4分類横断検索・外部連携 API / `ooicp` 窓口**
   - `src/app/sysadmin/SysadminClient.tsx`・`src/app/api/sysadmin/*`：`個人無料` / `個人有料` / `法人無料` / `法人有料` の複数選択フィルタ、表示名・メール・法人名・6桁テナント番号での横断検索、個別クォータ／干渉回数上限オーバーライド、アカウント／テナントの一時停止・再開を実装。
   - `src/lib/external-api-guard.ts`・`src/app/api/external/v1/(projects|share-links|sync)`：全体マスタースイッチ `外部 API 公開（ON / OFF）`（既定 `OFF`）＋テナント個別スイッチ＋SHA-256 ハッシュ保存 API キー（`fcad_live_...`）＋許可 IP ホワイトリスト（`43.244.58.126` 等）を実装し、OFF または未認可時はボディ完全空（0バイト）の HTTP 404 で秘匿。

### Stripe CLI ローカル検証手順
1. `.env` に Stripe サンドボックスキー（`STRIPE_SECRET_KEY=sk_test_...`、`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...`、`STRIPE_WEBHOOK_SECRET=whsec_...`、および各 `STRIPE_PRICE_*`）を設定する。
2. 別ターミナルで Webhook フォワーディングを開始する：
   - `stripe listen --forward-to localhost:3020/api/webhooks/stripe`
3. イベント発火・決済テスト（テストカード `4242 4242 4242 4242` / Test Clock 対応）：
   - 新規契約完了：`stripe trigger checkout.session.completed`
   - シート数変更・期間末解約予約：`stripe trigger customer.subscription.updated`
   - 決済失敗（`PAST_DUE` 遷移）：`stripe trigger invoice.payment_failed`
   - 期間満了による無料プラン自動降格：`stripe trigger customer.subscription.deleted`

### 検証結果
- `npx prisma migrate deploy && npx prisma generate`：13 マイグレーション適用完了・Prisma Client 再生成 OK
- `npm run generate:manual` / `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：すべて PASS（0エラー・0警告・全57ルート正常ビルド・マニュアル `sig=a68a4ef125d7`）
- Headless Chrome CDP + API E2E（`verify-saas-platform.mjs`）：全7フェーズ PASS
  - `[1/7]` ステルス 0 バイト HTTP 404（未認証 `/tenant-admin`、無効招待トークン、GET `/api/webhooks/stripe`、不正署名 POST `/api/webhooks/stripe`、マスター OFF 時の `/api/external/v1/projects`）および知財クリーンルーム商標スキャン（0件）：PASS
  - `[2/7]` 個人アカウントからの新規法人テナント作成（個人データ維持モード）＋招待リンク発行：PASS
  - `[3/7]` 別個人 Gmail ユーザーの招待リンク参加（`MEMBER` での `/tenant-admin` 0バイト 404 遮断確認）→ `REVOKED` 変更による法人 `/projects` 即時 0バイト 404 遮断確認：PASS
  - `[4/7]` HMAC-SHA256 署名付き Stripe Webhook 一連検証（`checkout.session.completed` で `CORP_STANDARD` 有効化 → シート数更新＆`CANCEL_AT_PERIOD_END` 期間末解約予約 → `invoice.payment_failed` で `PAST_DUE` → `customer.subscription.deleted` で `CORP_FREE` 自動降格・広告再表示・月5回上限復帰）：PASS
  - `[5/7]` 無料プランでの月間 2.5D 干渉チェック 5 回上限検証（1〜5 回目 HTTP 200、6 回目 HTTP 429 ブロック）：PASS
  - `[6/7]` `/sysadmin` 外部 API マスタースイッチ OFF/ON・SHA-256 API キー発行・IP ホワイトリスト（未許可 IP `203.0.113.50` は 0バイト 404、許可 IP `43.244.58.126` は `/api/external/v1/projects` および `/api/external/v1/sync` HTTP 200）：PASS
  - `[7/7]` 画面スクリーンショット取得（`verify-saas-personal-settings.png`、`verify-saas-tenant-admin.png`、`verify-saas-sysadmin-directory.png`、`verify-saas-sysadmin-api-gateway.png`）および検証用一時データの完全削除・マスタースイッチ既定 `OFF` 復元：PASS
- 開発サーバー状態：`http://localhost:3020` 常駐稼働中

### 変更・新規作成ファイル一覧
- `..\common\ENVIRONMENT.md`
- `.env.example`
- `prisma/schema.prisma`
- `prisma/migrations/20261222140000_saas_multitenant_stripe_external_api/migration.sql`
- `src/lib/plans.ts`
- `src/lib/invitations.ts`
- `src/lib/guest-promotion-client.ts`
- `src/lib/stripe.ts`
- `src/lib/external-api-guard.ts`
- `src/lib/client-image-compress.ts`
- `src/lib/cad/clash-worker-client.ts`
- `src/lib/auth-guard.ts`
- `src/lib/quota.ts`
- `src/lib/guest-device.ts`
- `src/proxy.ts`
- `src/components/AdSlot.tsx`
- `src/components/MemberHeader.tsx`
- `src/app/login/LoginClient.tsx`
- `src/app/settings/page.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/tenant-admin/page.tsx`
- `src/app/tenant-admin/TenantAdminClient.tsx`
- `src/app/invite/[token]/page.tsx`
- `src/app/invite/[token]/InviteAcceptClient.tsx`
- `src/app/clash-check/ClashCheckClient.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/app/v/model/[token]/PublicModelViewerClient.tsx`
- `src/app/sysadmin/SysadminClient.tsx`
- `src/app/api/auth/google/route.ts`
- `src/app/api/auth/dev-login/route.ts`
- `src/app/api/auth/me/route.ts`
- `src/app/api/workspaces/route.ts`
- `src/app/api/workspaces/switch/route.ts`
- `src/app/api/workspaces/claim-guest/route.ts`
- `src/app/api/tenant-admin/members/route.ts`
- `src/app/api/tenant-admin/members/[membershipId]/route.ts`
- `src/app/api/tenant-admin/invitations/route.ts`
- `src/app/api/tenant-admin/invitations/[invitationId]/route.ts`
- `src/app/api/public/invitations/[token]/route.ts`
- `src/app/api/models/route.ts`
- `src/app/api/models/[modelId]/share/route.ts`
- `src/app/api/models/[modelId]/clash-run/route.ts`
- `src/app/api/public/model-share/[token]/route.ts`
- `src/app/api/public/model-share/[token]/comments/route.ts`
- `src/app/api/billing/checkout/route.ts`
- `src/app/api/billing/portal/route.ts`
- `src/app/api/billing/cancel/route.ts`
- `src/app/api/billing/seats/route.ts`
- `src/app/api/webhooks/stripe/route.ts`
- `src/app/api/sysadmin/overview/route.ts`
- `src/app/api/sysadmin/tenants/route.ts`
- `src/app/api/sysadmin/tenants/[tenantId]/route.ts`
- `src/app/api/sysadmin/users/[userId]/route.ts`
- `src/app/api/sysadmin/api-config/route.ts`
- `src/app/api/external/v1/projects/route.ts`
- `src/app/api/external/v1/share-links/route.ts`
- `src/app/api/external/v1/sync/route.ts`
- `scripts/generate-manual.ts`
- `src/generated/manual-data.json`
- `output/result.md`


## 31. 本番公開準備（`/admin` 統一・Stripe審査対応 `(public)` 公開6ページ整備・GCP / Cloud SQL / Cloud Run 本番構築）

### 実施内容
1. **法人管理画面パスの統一（`/tenant-admin` → `/admin`）**
   - `src/app/tenant-admin` → `src/app/admin`（`page.tsx` / `AdminClient.tsx`）および `src/app/api/tenant-admin/*` → `src/app/api/admin/*`（`members` / `invitations`）へ完全移行。
   - `src/proxy.ts`、`src/components/MemberHeader.tsx`、`src/app/settings/SettingsClient.tsx`、`src/app/api/billing/checkout/route.ts`、`src/app/api/billing/portal/route.ts`、`scripts/generate-manual.ts` の参照をすべて `/admin` へ統一。
   - 法人 `OWNER` / `ADMIN` 以外（未ログイン・個人契約・法人 `MEMBER`）の `/admin` アクセス、および廃止した旧 `/tenant-admin` への全アクセス（法人 `OWNER` を含む）に対してボディ完全空（0バイト）の HTTP 404 を返却。
2. **Stripe審査対応 `(public)` 公開ページ群の実装（ログイン不要）**
   - `src/lib/legal.ts`：販売事業者（`大井企画`）、運営統括責任者、所在地、連絡先メールアドレス・電話番号、営業時間等の定数を一元管理し、`NEXT_PUBLIC_LEGAL_*` 環境変数での差し替えに対応。
   - `src/components/PublicSiteShell.tsx` および `src/app/(public)/layout.tsx`：全公開ページ共通ヘッダー・フッターナビゲーション（`/`・`/pricing`・`/faq`・`/terms`・`/privacy`・`/legal`・`/login`）。
   - `src/app/(public)/page.tsx`（`/`）：ブラウザ完結 2D/2.5D CAD・Web Worker 干渉チェック・ティアドロップ型ピン連携・QR図面共有の概要、料金プラン概要、`/pricing` および `/login` 導線。
   - `src/app/(public)/pricing/page.tsx`（`/pricing`）：`src/lib/plans.ts` 直結の全6プラン（個人4・法人2）詳細カードおよび機能比較表、セルフサービス方針の明記。
   - `src/app/(public)/legal/page.tsx`（`/legal`）：特定商取引法に基づく表記（販売価格・支払方法と時期・即時引渡・期間満了解約条件・動作環境）。
   - `src/app/(public)/terms/page.tsx`（`/terms`）：SaaS 利用規約（Google認証、法人招待と `REVOKED` 即時遮断、Stripe決済と日割り、期間満了解約と無料枠自動移行、免責、東京地裁合意管轄）。
   - `src/app/(public)/privacy/page.tsx`（`/privacy`）：プライバシーポリシー（Google最小スコープ情報、図面JSON、Stripe PCI DSS 非保持決済、委託先 Google Cloud / Firebase / Stripe、開示請求窓口）。
   - `src/app/(public)/faq/page.tsx`（`/faq`）：料金プラン、干渉チェック月5回制限とWeb Worker演算、非会員QR共有、解約、法人アカウント管理、動作環境とDXF/JWW互換に関するFAQ。
3. **GCP / Firebase / Cloud SQL / Cloud Run 本番基盤構築（`project = fitcad` / `asia-northeast1`）**
   - **API 有効化**：`run.googleapis.com`、`sqladmin.googleapis.com`、`artifactregistry.googleapis.com`、`secretmanager.googleapis.com`、`firebase.googleapis.com`、`identitytoolkit.googleapis.com`、`cloudbuild.googleapis.com`。
   - **Artifact Registry**：`asia-northeast1-docker.pkg.dev/fitcad/fitcad`（Docker 形式）を作成。
   - **Cloud SQL（PostgreSQL 16）**：インスタンス `fitcad-db`（`asia-northeast1`、`ENTERPRISE` / `db-f1-micro` / 10GB SSD）、DB `fitcad`、専用ユーザー `fitcad_app` を作成し、`cloud-sql-proxy` v2.14.3 経由で既存 **Migration 1〜13 すべてを本番適用完了**。
   - **Secret Manager & IAM**：本番 Unix ソケット接続用 `DATABASE_URL` および `FITCAD_SESSION_SECRET` を Secret Manager に登録。最小権限の専用実行 SA `fitcad-cloudrun@fitcad.iam.gserviceaccount.com`（`roles/cloudsql.client`, `roles/secretmanager.secretAccessor`, `roles/firebaseauth.admin`）を作成。
   - **Firebase Authentication**：GCP プロジェクト `fitcad` に Firebase および Web アプリ `fitcad-web`（`1:27945614706:web:824ac66503781b76c731eb`）を追加し、Identity Toolkit 承認済みドメインに `fitcad.app` を追加完了。
   - **コンテナビルド & Cloud Run デプロイ**：`Dockerfile`（`node:22-bookworm-slim` / `output: "standalone"` / Prisma エンジン同梱 / 本番 `NEXT_PUBLIC_ENABLE_DEV_LOGIN=false`）および `.dockerignore` を作成し、Cloud Build でビルド・プッシュ後、Cloud Run サービス `fitcad`（`https://fitcad-27945614706.asia-northeast1.run.app`）へデプロイ完了。
   - **カスタムドメインマッピング**：Cloud Run `DomainMapping` リソース `fitcad.app` → `fitcad`（`asia-northeast1`）を作成済み（Google Search Console でのドメイン所有権確認完了後に証明書発行・ルーティング有効化）。

### 検証結果
- ローカルビルド検証：`npx next typegen` / `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build` すべて PASS（全62ルート正常ビルド・`tenant-admin` コード残存 0 件）
- ローカル & 本番 Cloud Run（`https://fitcad-27945614706.asia-northeast1.run.app`）実機疎通検証：
  - 未ログイン HTTP 200：`/`、`/pricing`、`/legal`、`/terms`、`/privacy`、`/faq`、`/login`、`/api/auth/me` すべて HTTP 200 PASS
  - `/admin` 権限検証：法人 `OWNER` / `ADMIN` のみ HTTP 200、未ログイン・個人契約・法人 `MEMBER`・旧 `/tenant-admin` はすべてボディ完全空（0バイト）の HTTP 404 PASS
  - 本番 Cloud Run ステルス 0 バイト HTTP 404：`/admin`、`/api/admin/members`、`/tenant-admin`、`/projects`、`/sysadmin`、POST `/api/auth/dev-login`、`/api/external/v1/projects`、`/robots.txt`、未定義パスすべて `status=404`・`bytes=0`・`set-cookie=null`・`x-powered-by=null` PASS

### 変更・新規作成ファイル一覧
- `..\common\ENVIRONMENT.md`
- `.env.example`
- `Dockerfile`（新規）
- `.dockerignore`（新規）
- `src/lib/legal.ts`（新規）
- `src/components/PublicSiteShell.tsx`（新規）
- `src/app/(public)/layout.tsx`（新規）
- `src/app/(public)/page.tsx`（新規、`src/app/page.tsx` から移行・刷新）
- `src/app/(public)/pricing/page.tsx`（新規）
- `src/app/(public)/legal/page.tsx`（新規）
- `src/app/(public)/terms/page.tsx`（新規）
- `src/app/(public)/privacy/page.tsx`（新規）
- `src/app/(public)/faq/page.tsx`（新規）
- `src/app/admin/page.tsx`（`src/app/tenant-admin/page.tsx` から移動）
- `src/app/admin/AdminClient.tsx`（`src/app/tenant-admin/TenantAdminClient.tsx` から移動）
- `src/app/api/admin/members/route.ts`（移動）
- `src/app/api/admin/members/[membershipId]/route.ts`（移動）
- `src/app/api/admin/invitations/route.ts`（移動）
- `src/app/api/admin/invitations/[invitationId]/route.ts`（移動）
- `src/proxy.ts`
- `src/components/MemberHeader.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/api/billing/checkout/route.ts`
- `src/app/api/billing/portal/route.ts`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `scripts/generate-manual.ts`
- `src/generated/manual-data.json`
- `output/result.md`


## 32. トップページ文言更新および Cloud Build 自動デプロイ基盤（`cloudbuild-fitcad.yaml`・専用SA・IAM整備）

### 実施内容
1. **トップページ・ヘッダー・メタ文言の統一**
   - `src/components/PublicSiteShell.tsx`：ヘッダー（ロゴ下）サブコメントを `建築現場での実務特化 2D / 2.5D CAD` へ更新（フッター説明文も同表現へ統一）。
   - `src/app/(public)/page.tsx`：トップページヒーローバッジを `建築現場での実務に特化したクラウド 2D / 2.5D CAD` へ更新。
   - `src/app/layout.tsx` および `src/i18n/dictionaries.ts`：`metadata.title`・`metadata.description`・`app.subtitle`・`lp.heroBadge` に残っていた旧表現（「中小ゼネコンと現場施工管理向け」等）を `建築現場での実務特化 2D / 2.5D CAD` 系へ統一。
2. **Cloud Build 自動デプロイ構成（GitHub Secrets 不要のキーレス構成）の構築**
   - `cloudbuild-fitcad.yaml`（リポジトリルートへ新設）：
     - GCP Secret Manager の `NEXT_PUBLIC_FIREBASE_API_KEY` を `availableSecrets` で注入して Docker ビルドを実行（GitHub Secrets や手動トリガー変数の登録が一切不要）。
     - Artifact Registry（`asia-northeast1-docker.pkg.dev/$PROJECT_ID/fitcad/fitcad:$BUILD_ID` / `:latest`）へプッシュ後、Cloud Run サービス `fitcad`（`asia-northeast1`）へ自動デプロイ（`options.logging: CLOUD_LOGGING_ONLY` 指定済み）。
   - **Secret Manager & IAM 権限付与**：
     - Secret Manager に `NEXT_PUBLIC_FIREBASE_API_KEY` を登録完了。
     - 専用ビルド SA `fitcad-cloudbuild@fitcad.iam.gserviceaccount.com` を作成し（既存 `27945614706@cloudbuild.gserviceaccount.com` および `27945614706-compute@developer.gserviceaccount.com` にも同権限を付与）、`roles/artifactregistry.writer`、`roles/run.admin`、`roles/secretmanager.secretAccessor`、`roles/logging.logWriter`、および実行 SA `fitcad-cloudrun@fitcad.iam.gserviceaccount.com` に対する `roles/iam.serviceAccountUser` をすべて付与完了。
   - **GitHub トリガー状態**：
     - GCP プロジェクト `fitcad` にて初回の Google Cloud Build GitHub App リポジトリ認可（ブラウザ OAuth 連携）が未完了のため、`gcloud builds triggers create github` は `Repository mapping does not exist` を返却。ブラウザから最短1分で完了できる接続 URL と設定値を整理し、`cloudbuild-fitcad.yaml`＋`fitcad-cloudbuild` SA による本番ビルド＆Cloud Run 自動デプロイパイプライン自体は `gcloud builds submit` で実機完走・本番反映済み。

### 変更・新規作成ファイル一覧
- `..\common\ENVIRONMENT.md`
- `cloudbuild-fitcad.yaml`（新規）
- `src/components/PublicSiteShell.tsx`
- `src/app/(public)/page.tsx`
- `src/app/layout.tsx`
- `src/i18n/dictionaries.ts`
- `src/generated/manual-data.json`
- `output/result.md`


## 33. 認証・テナント仕様確定、個人無料枠クォータ（10図面/10MB）統一、コメント肩書およびシステム管理統制の実装

### 実施内容
1. **個人無料プラン（`PERSONAL_FREE`）のクォータ設定統一（最大 10図面 / 最大 10MB）**
   - `src/lib/plans.ts`：`PERSONAL_FREE`（および無料枠と同容量の `PERSONAL_ADFREE`）を `defaultMaxDrawings: 10`、`defaultStorageLimitMb: 10` に変更。
   - `prisma/schema.prisma`・`src/lib/quota.ts`・`prisma/seed.ts`：`SystemConfig` の `personalFreeMaxDrawings = 10`、`personalFreeMaxDbBytes = 10485760`（10MB）、`Tenant.storageLimitMb @default(10)` に統一。
   - `(public)` 公開ページ（`src/app/(public)/page.tsx`、`/pricing`、`/faq`）および全9言語辞書 `src/i18n/dictionaries.ts` の表記を `10図面 / 10MB` に統一。
   - 上限到達時のエラーメッセージ（`buildQuotaExceededMessage`：新規作成・保存・インポート・コピー・同期・一括移動 API 全7箇所）および `/projects` 上部の案内バナー（`quota-limit-guidance-banner`）に、「不要な図面を削除する」か「ヘッダーのワークスペース切替で法人ワークスペースへ移動する、または契約設定（`/settings`）から有料プランへアップグレードする」導線を実装。
2. **ログイン後のワークスペース選択導線（個人 / 法人 N:N 常時保持）**
   - `src/lib/workspace-login.ts`（`ensurePersonalWorkspaceForUser` / `resolvePostLoginWorkspaceRouting`）：法人所属ユーザーでも個人ワークスペースを無効化・削除せず常時有効に保持（未作成の既存法人ユーザーには自動プロビジョニング）。
   - `src/app/api/auth/google/route.ts`・`src/app/api/auth/dev-login/route.ts`・`src/app/login/LoginClient.tsx`：
     1) `/login?tenant=[6桁番号]` からログインした場合：指定された法人ワークスペースを直接開く。
     2) 通常の `/login` からログインした場合：個人枠のみならそのまま `/projects` へ遷移し、法人テナントに1つ以上所属している場合は個人枠と所属法人枠から作業先を選べるワークスペース選択カード（`workspace-selector-card`）を表示。
     3) 作業中も `MemberHeader.tsx` のワークスペース切替ドロップダウンから個人枠 ⇄ 各法人枠を随時切替可能。
3. **コメント投稿者の表示名・肩書ルールと DB マイグレーション（Migration 14）**
   - `prisma/migrations/20261223000000_personal_free_10mb_comment_titles_sysadmin/migration.sql`：`User.personalTitle`、`Membership.commentTitle`（複数法人所属時に法人ごとの肩書を個別保持）、`GuestDevice.guestTitle` を非破壊追加し、既存 `PERSONAL_FREE` / `PERSONAL_ADFREE` の容量上限を 10MB に更新。ローカル PostgreSQL および本番 Cloud SQL（`fitcad:asia-northeast1:fitcad-db`）双方へ適用完了（全14マイグレーション適用済み）。
   - `/settings`（`src/app/settings/SettingsClient.tsx`・`PATCH /api/settings/profile`）：表示名・個人ワークスペース時の肩書・所属法人ごとの肩書を編集・保存可能に拡張。
   - `src/lib/comment-author.ts` および 2D 図面 / 2.5D モデル全コメント API・UI：
     - 法人ワークスペース利用時：`表示名（所属法人名 / 肩書）`（肩書未設定時は `表示名（所属法人名）`）
     - 個人ワークスペース利用時：`表示名（肩書）`（肩書未設定時は `表示名`）
     - QR共有リンク（`/v/[token]`・`/v/model/[token]`）：未ログインゲストは `名前（任意）`・`肩書（任意）` を表示し、空欄のまま送信してもエラーにせず `ゲスト`（名前/肩書入力時は `名前（肩書）` / `名前` / `ゲスト（肩書）`）として保存。ログイン済みアクセス時は上記の表示名・所属・肩書を自動セット。
4. **システム管理画面（`/sysadmin`）と一般法人管理画面（`/admin`）のアクセス制御徹底**
   - `src/lib/auth-guard.ts`・`src/proxy.ts`・`src/components/MemberHeader.tsx`：
     - `/sysadmin`（`/api/sysadmin/*`）：Google OAuth `ryosuke.kamei@gmail.com` のみ許可 ＋ 許可 IP ホワイトリスト（`ADMIN_ALLOWED_IPS`、本番での localhost バイパスおよび端末 Cookie による IP 制限バイパスを廃止）。条件不一致時はすべてボディ完全空（0バイト）の HTTP 404。
     - `/admin`（`/api/admin/*`）：Google OAuth ＋ 対象法人の `OWNER` / `ADMIN` ロールのみで認可し、**IP 制限を一切かけない**（協力会社ネットワーク・モバイル回線から利用可能）。

### 検証結果
- `npm run generate:manual` / `npm run verify:i18n` / `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build`：すべて PASS（0エラー・0警告・全62ルート正常ビルド・9言語54キー同期）
- ローカル E2E 自動検証（`verify-auth-quota-comments.mjs`）：全4項目 PASS
  - `/pricing` および `/api/auth/me` で `PERSONAL_FREE` が `10図面 / 10MB` であることを確認
  - 個人専用ユーザーの直接遷移、法人所属ユーザーの `/login` ワークスペース選択UI（個人＋法人並立）、`/login?tenant=482915` の法人直接遷移を確認
  - 法人肩書あり/なし、個人肩書あり/なし、QR未ログイン空欄ゲスト→`ゲスト`、QR肩書付きゲスト→`協力太郎（山田電設 職長）`、QRログイン済みプリセットを確認
  - `/sysadmin` が外部IP（`203.0.113.99`）および他メールアドレスに対して 0バイト HTTP 404 を返し、`ryosuke.kamei@gmail.com`＋許可IP（`43.244.58.126`）のみ HTTP 200 を返すこと、かつ `/admin`・`/api/admin/members` が外部モバイルIP（`203.0.113.99`）から HTTP 200 で利用できることを確認
- 本番 Cloud SQL（`fitcad:asia-northeast1:fitcad-db`）：Migration 14 適用完了

### 変更・新規作成ファイル一覧
- `..\common\ENVIRONMENT.md`
- `prisma/schema.prisma`
- `prisma/migrations/20261223000000_personal_free_10mb_comment_titles_sysadmin/migration.sql`（新規）
- `prisma/seed.ts`
- `src/lib/plans.ts`
- `src/lib/quota.ts`
- `src/lib/comment-author.ts`（新規）
- `src/lib/workspace-login.ts`（新規）
- `src/lib/auth-guard.ts`
- `src/proxy.ts`
- `src/i18n/dictionaries.ts`
- `src/app/(public)/page.tsx`
- `src/app/(public)/faq/page.tsx`
- `src/app/login/LoginClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/settings/page.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/app/v/model/[token]/PublicModelViewerClient.tsx`
- `src/components/MemberHeader.tsx`
- `src/components/EditorCommentsAndModals.tsx`
- `src/app/api/auth/google/route.ts`
- `src/app/api/auth/dev-login/route.ts`
- `src/app/api/auth/me/route.ts`
- `src/app/api/workspaces/route.ts`
- `src/app/api/settings/profile/route.ts`
- `src/app/api/drawings/route.ts`
- `src/app/api/drawings/[drawingId]/route.ts`
- `src/app/api/drawings/import/route.ts`
- `src/app/api/drawings/[drawingId]/copy/route.ts`
- `src/app/api/drawings/[drawingId]/sync/route.ts`
- `src/app/api/drawings/batch-transfer/route.ts`
- `src/app/api/drawings/[drawingId]/comments/route.ts`
- `src/app/api/drawings/[drawingId]/comments/[commentId]/route.ts`
- `src/app/api/models/[modelId]/comments/route.ts`
- `src/app/api/models/[modelId]/comments/[commentId]/route.ts`
- `src/app/api/public/share/[token]/session/route.ts`
- `src/app/api/public/share/[token]/comments/route.ts`
- `src/app/api/public/share/[token]/comments/[commentId]/route.ts`
- `src/app/api/public/model-share/[token]/route.ts`
- `src/app/api/public/model-share/[token]/comments/route.ts`
- `src/app/api/public/model-share/[token]/comments/[commentId]/route.ts`
- `scripts/generate-manual.ts`
- `src/generated/manual-data.json`
- `output/result.md`


## 34. 有料料金プランの「準備中」化および無料ユーザー（`PERSONAL_FREE`）限定受け入れ対応

### 実施内容
1. **プラン公開スイッチの一元化（将来の有料プラン再開容易性を維持）**
   - `src/lib/plans.ts`：既存の DB スキーマ・6プラン定義・クォータ判定・Stripe 課金コード構造を保持したまま、`PAID_PLANS_COMING_SOON = true`、`PAID_PLANS_COMING_SOON_MESSAGE = "現在、有料プランは準備中です"`、`isPubliclyAvailablePlan`、`getPublicPlanPriceDisplay` を追加。
2. **公開ページ（LP / 料金ページ / FAQ / 特商法表記 / 9言語辞書）の変更**
   - `src/app/(public)/page.tsx`・`src/app/(public)/pricing/page.tsx`・`src/app/(public)/legal/page.tsx`：具体的な月額・年額の金額表記をすべて非表示にし、`PERSONAL_FREE` は `無料`（申込導線：`無料で始める（10図面 / 10MB）`）、有料プランおよび法人プランは `準備中（近日公開）` 表示＋申込ボタン無効化に変更。
   - `src/app/(public)/faq/page.tsx`：料金・課金・解約に関する FAQ 回答を「現在は個人無料プラン（10図面 / 10MB）のみ提供中、有料プランおよび法人プランは準備中」に整合。
   - `src/i18n/dictionaries.ts`：全9言語（54キー）のプラン見出しおよびログイン説明文を「無料プラン提供中・有料プラン準備中」表記に同期。
3. **アプリ内導線（設定画面 / 法人管理画面 / 上限到達バナー・エラーメッセージ）の変更**
   - `src/app/settings/SettingsClient.tsx`・`src/app/admin/AdminClient.tsx`：プラン変更・決済ボタンおよび新規法人ワークスペース開設フォームを無効化し、「有料プランは準備中です」の案内を表示。
   - `src/lib/quota.ts`（`buildQuotaExceededMessage`）・`src/app/projects/page.tsx`・`src/app/projects/ProjectsClient.tsx`・`src/app/api/models/[modelId]/clash-run/route.ts`：上限（10図面 / 10MB）到達時のバナーおよび API エラーメッセージから「有料プランへの移行（`/settings`）」導線を撤去し、「不要な図面を削除して空き枠を確保する」（既に法人ワークスペースに所属しているユーザーのみ「所属法人ワークスペースへの切替」も併記）に統一。
4. **新規申込・プラン変更 API のサーバーサイドガード**
   - `src/app/api/billing/checkout/route.ts`（新規有料申込・プラン変更）、`src/app/api/billing/seats/route.ts`（シート課金変更）、`src/app/api/billing/cancel/route.ts`（`resume: true` 解約取消）、`src/app/api/workspaces/route.ts`（`POST` 新規法人ワークスペース開設）にて、リクエスト時に HTTP `403`（`{ error: "現在、有料プランは準備中です" }`）を返却。無料プラン（`PERSONAL_FREE`）の新規登録・ログイン・通常作図利用はそのまま動作。

### 検証・本番デプロイ結果
- ローカル検証：`npm run generate:manual` / `npm run verify:i18n` / `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build` すべて PASS
- ローカル E2E 検証（`verify-coming-soon.mjs`）：公開4ページおよび `/settings` での金額非露出・`準備中` 表示、無料ユーザー登録＆10枚上限時の削除案内メッセージ、課金/法人開設 API の HTTP `403` ガードすべて PASS
- GitHub `origin/main` プッシュ（コミット `0323814`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `7d76ecb3-0d99-4471-81bc-f66cce122c67`）`SUCCESS`
- **本番 Cloud Run リビジョン番号**：**`fitcad-00004-758`**（本番 `/`・`/pricing`・`/faq`・`/legal` で金額非表示および `準備中` 表示を実測確認済み）

### 変更ファイル一覧
- `..\common\ENVIRONMENT.md`
- `src/lib/plans.ts`
- `src/lib/quota.ts`
- `src/i18n/dictionaries.ts`
- `src/app/(public)/page.tsx`
- `src/app/(public)/pricing/page.tsx`
- `src/app/(public)/faq/page.tsx`
- `src/app/(public)/legal/page.tsx`
- `src/app/projects/page.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/admin/AdminClient.tsx`
- `src/app/api/billing/checkout/route.ts`
- `src/app/api/billing/seats/route.ts`
- `src/app/api/billing/cancel/route.ts`
- `src/app/api/workspaces/route.ts`
- `src/app/api/models/[modelId]/clash-run/route.ts`
- `src/generated/manual-data.json`
- `output/result.md`


## 35. `/sysadmin` 0バイト HTTP 404 遮断の原因調査・堅牢化・非PII拒否理由ログ追加

### 原因特定結果
1. **主原因（未ログイン状態での直接アクセス＝`no_session`）**
   - 本番 Cloud Run のアクセスログを確認したところ、`https://fitcad.app` への `POST /api/auth/google`（Google ログイン完了リクエスト）は 0 件であり、`06:10:07Z` の `GET https://fitcad.app/api/auth/me` も未認証応答、`05:58:15Z` には Firebase 承認ドメイン外の `*.run.app` 側で `/login` が開かれていた。
   - `06:14:11Z`・`06:18:51Z` の `GET https://fitcad.app/sysadmin` は **`fitcad_session` Cookie なし**で到達しており、`src/proxy.ts` はセキュリティ設計どおり **「`ADMIN_ALLOWED_IPS` かつ有効な署名済み `fitcad_session` Cookie（Google OAuth `ryosuke.kamei@gmail.com` / `SYSADMIN`）の AND 条件」** を満たさないため `/login` へリダイレクトせず DB 参照前に即座に **0バイト HTTP 404**（`0.005s`）を返していた。
2. **確認済みの正常項目**
   - `X-Forwarded-For` 解析（Cloud Run / GFE が末尾へ付与する IP 取得、`::ffff:`・ポート・角括弧除去）および実行時 `process.env.ADMIN_ALLOWED_IPS`（`43.244.58.126`）は正常動作。
   - Firebase Auth の Google ログイン（`enabled: true`）および承認済みドメイン（`fitcad.app`）登録、Secret Manager シークレット（`FITCAD_SESSION_SECRET` / `NEXT_PUBLIC_FIREBASE_API_KEY` / `DATABASE_URL` の末尾改行なし）も正常。

### 実施した最小修正（セキュリティ条件は一切緩和なし）
- `src/lib/auth-guard.ts`：
  - `getAllowedSysadminEmail()` を追加し、環境変数 `SYSADMIN_EMAIL` / `INITIAL_SYSADMIN_EMAIL`（Cloud Run に設定済み）を参照したうえで既定値 `ryosuke.kamei@gmail.com` と比較（小文字・トリム正規化）。
  - `normalizeIp()` に前後引用符（`"` / `'`）と `/32` CIDR 接尾辞の除去を追加。
  - 非 PII の拒否理由ログ関数 `logSysadminGuardDenied()`（`ip_mismatch` / `no_session` / `invalid_session` / `user_not_found` / `account_inactive` / `role_mismatch` / `email_mismatch` / `missing_google_sub`。IP・メール・Cookie・トークン・ユーザーIDは一切非出力）を追加し、`getSysadminAuthenticatedContext()` の全拒否分岐へ組み込み。
- `src/proxy.ts`：
  - `/sysadmin`・`/api/sysadmin/*` の拒否分岐で `logSysadminGuardDenied("proxy", path, reason, ...)` を出力してから従来どおり `createStealth404Response()`（0バイト HTTP 404）を返すように変更。

### 検証・本番デプロイ結果
- ローカル検証：`npm run generate:manual` / `npm run verify:i18n` / `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build` すべて PASS
- ローカル E2E（`verify-sysadmin-guard.mjs`）：`no_session` / `ip_mismatch` / `invalid_session` / `role_mismatch` すべて 0バイト HTTP 404＋非PIIログ出力、`::ffff:43.244.58.126` および `10.0.0.1, 43.244.58.126` からの管理者アクセス HTTP 200、`/admin` の外部 IP（`203.0.113.99`）からの HTTP 200 を確認。
- GitHub `origin/main` プッシュ（コミット `034f457`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `7f36e0eb-a8f9-4f15-9a51-8d1e811525b9`）`SUCCESS`
- **本番 Cloud Run リビジョン番号**：**`fitcad-00005-mnk`**
- **本番 Cloud Logging 実測（`https://fitcad.app/sysadmin` 未認証プローブ）**：
  - `STATUS=404` / `bytes=0` / `REMOTE_IP=43.244.58.126`
  - `[sysadmin-guard] denied {"source":"proxy","path":"/sysadmin","reason":"no_session"}`（**`43.244.58.126` は IP チェックを通過し、セッション未付与のみで遮断されていることを本番ログで実証**）

### 変更ファイル一覧
- `src/lib/auth-guard.ts`
- `src/proxy.ts`
- `output/result.md`


## 36. `/sysadmin` 認証の通常ユーザー分離・専用ログイン（`/sysadmin/login`）・IP/承認端末 OR ゲート統一

### 実施内容
1. **システム管理専用セッション Cookie の分離（`src/lib/session.ts`）**
   - 通常ユーザー用 Cookie（`fitcad_session`）とは独立した専用 Cookie `fitcad_sysadmin_session`（`HttpOnly` / `SameSite=Lax` / 本番 `Secure` / `Path=/` / 有効期限 12 時間）を追加。
   - HMAC 署名入力に `sysadmin:` プレフィックスを付与してドメイン分離し、通常ユーザー用トークンとの流用・干渉を完全防止。
2. **固定 IP または承認済み端末の OR 条件ゲート（`src/lib/auth-guard.ts` / `src/proxy.ts`）**
   - `evaluateSysadminGate()` を新設し、`ADMIN_ALLOWED_IPS`（`43.244.58.126`）または `ADMIN_ALLOWED_DEVICE_IDS` または DB `AdminApprovedDevice`（`isActive: true`）の OR 条件で `/sysadmin`・`/sysadmin/login`・`/api/sysadmin/*` の入口を判定。
   - 両方不一致時は `Set-Cookie` 非付与の **0バイト HTTP 404**（`x-robots-tag: noindex, nofollow, noarchive`・`cache-control: no-store`）を返し、`[sysadmin-guard]` に非PII理由コード（`ip_or_device_mismatch`）を出力。
   - ゲート通過時のみ、未ログインまたは無効セッションの `/sysadmin` ページアクセスを専用ログイン画面 `/sysadmin/login` へリダイレクトし、`/api/sysadmin/*`（認証API除く）は 0バイト HTTP 404（`no_session` / `invalid_session`）を返却。
3. **システム管理専用ログイン画面・認証 API の新設と UI 分離**
   - 専用ログイン画面：`src/app/sysadmin/login/page.tsx`・`SysadminLoginClient.tsx`（**本番専用ログイン URL：`https://fitcad.app/sysadmin/login`**、通常 `/login` への導線なし）。
   - 専用認証 API：`POST /api/sysadmin/auth/google`（`SYSADMIN_EMAIL || INITIAL_SYSADMIN_EMAIL` 厳密一致のみ専用 Cookie 発行、不一致時は 0バイト HTTP 404＋`email_mismatch` ログ）、`POST /api/sysadmin/auth/logout`（`fitcad_sysadmin_session` のみ削除）、ローカル開発限定 `POST /api/sysadmin/auth/dev-login`（本番は 0バイト HTTP 404）。
   - `src/app/sysadmin/page.tsx`・`SysadminClient.tsx`：通常会員ヘッダーから切り離したシステム管理専用ヘッダー（専用ログアウト付き）へ変更し、「承認済み端末管理」タブに現在ブラウザの `fitcad_device_id` 自動入力ボタンを追加。
   - `src/components/MemberHeader.tsx`：通常ユーザー向けヘッダーから `/sysadmin` リンクを完全撤去。
   - `src/app/api/sysadmin/impersonate/route.ts`・`stop-impersonate/route.ts`：代理ログイン時に `fitcad_sysadmin_session` を維持したまま `fitcad_session` のみ発行・削除する分離仕様へ更新。

### 検証・本番デプロイ結果
- ローカル検証：`npx next typegen` / `npm run generate:manual` / `npm run verify:i18n` / `npx tsc --noEmit` / `npm run lint` / `npm run verify:jww` / `npm run build` すべて PASS（全66ルート正常ビルド）
- ローカル E2E（`verify-sysadmin-separated-auth.mjs`）：全7シナリオ PASS
  1. 未承認 IP かつ未承認端末 → `/sysadmin`・`/sysadmin/login`・`/api/sysadmin/overview`・`POST /api/sysadmin/auth/google` すべて 0バイト HTTP 404（ステルスヘッダ・`set-cookie` なし・`content-type` なし）
  2. 許可 IP（`43.244.58.126`）・未ログイン → `/sysadmin` が `/sysadmin/login`（HTTP 200）へリダイレクト
  3. 通常 `/login` ログイン済み（`fitcad_session` 保有）のみ → `/sysadmin` は引き続き `/sysadmin/login` へリダイレクト、`/api/sysadmin/overview` は 0バイト HTTP 404、通常ヘッダーに `/sysadmin` リンクなし
  4. 別アカウントでの専用ログイン試行 → 0バイト HTTP 404 拒否
  5. `ryosuke.kamei@gmail.com` 専用ログイン → `/sysadmin`・`/api/sysadmin/overview` ともに HTTP 200
  6. 承認済み端末登録 → 外部 IP（`203.0.113.99`）からのアクセス通過（OR 条件動作）を確認後、一時端末を削除
  7. 専用ログアウト → `fitcad_sysadmin_session` のみ削除され `fitcad_session` は維持
- GitHub `origin/main` プッシュ（コミット `4fdb73b`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `85ca9c80-d521-4fb5-b13a-d28fdc371b8a`）`SUCCESS`
- **本番 Cloud Run リビジョン番号**：**`fitcad-00006-k7z`**
- **本番専用ログイン URL**：**`https://fitcad.app/sysadmin/login`**
- **本番実測（`43.244.58.126`・未認証）**：
  - `GET https://fitcad.app/sysadmin` → **`307 Location: /sysadmin/login`**
  - `GET https://fitcad.app/sysadmin/login` → **`200`**（「FitCAD システム管理ログイン」表示確認）
  - `GET https://fitcad.app/api/sysadmin/overview` → **`404`（0バイト）**

### 変更・新規作成ファイル一覧
- `..\common\ENVIRONMENT.md`
- `src/lib/session.ts`
- `src/lib/auth-guard.ts`
- `src/proxy.ts`
- `src/app/sysadmin/page.tsx`
- `src/app/sysadmin/SysadminClient.tsx`
- `src/app/sysadmin/login/page.tsx`（新規）
- `src/app/sysadmin/login/SysadminLoginClient.tsx`（新規）
- `src/app/api/sysadmin/auth/google/route.ts`（新規）
- `src/app/api/sysadmin/auth/logout/route.ts`（新規）
- `src/app/api/sysadmin/auth/dev-login/route.ts`（新規）
- `src/app/api/sysadmin/impersonate/route.ts`
- `src/app/api/sysadmin/stop-impersonate/route.ts`
- `src/components/MemberHeader.tsx`
- `output/result.md`

---

## 37. A3混在 `.jww` からのレイヤー非依存領域切り出し＋基準点合わせ3Dモデル生成（2026-12-23）

### 実施概要
1枚に複数図面・異縮尺（基礎伏図 1/100 と基礎断面図 1/50 など）がレイヤー分けなしで混在する `.jww` 図面に対し、元の `Drawing.cadData` を一切書き換えずに「矩形領域切り出し → 縮尺指定または2点実長キャリブレーション → 通り芯/GL基準点合わせ」の3ステップで 3D モデル合成できる機能を実装・本番反映しました。

### データ構造（非破壊メタ情報）
- `prisma/schema.prisma`：`model Drawing` に `drawingViewsJson Json @default("[]")` を追加（Migration 15: `20261223160000_add_drawing_views_json`、ローカル DB および本番 Cloud SQL ともに全15マイグレーション適用済み）。
- `DrawingViewDefinition`（`src/lib/cad/drawing-views.ts`）：
  - `id`, `label`, `sourceDrawingId`, `kind`（`plan` | `section` | `detail`）, `discipline`
  - `cropBounds`：`{ x, y, width, height }`（元図面座標系上の切り出し矩形）
  - `scale`：`{ scaleDenominator, sourceSheetScaleDenominator, calibrationFactor, calibrationMode, twoPoint? }`
  - `planAnchor`：`{ x, y, gridLabelX, gridLabelY, elevationMm, extrusionHeightMm }`
  - `sectionAnchor`：`{ x, y, gridLabel, levelLabel, elevationMm, orientationAxis, planeOffsetMm }`
- `PATCH /api/drawings/[drawingId]`：`drawingViews` のみの更新時は `cadData`・`contentHash`・リビジョン履歴を変更せずに `drawingViewsJson` のみ保存します。

### UI・エンジン変更
- `src/lib/cad/drawing-views.ts`（新規）：縮尺係数計算、2点キャリブレーション、Liang-Barsky 矩形クリッピング、レイヤー非依存の図形抽出ヘルパーを実装。
- `src/lib/cad/model-25d.ts`：`build25DScene` で `drawingViews` を持つ図面から切り出しビュー単位の実寸正規化・通り芯/GL基準点合わせ3D要素を生成（`drawingViews` が空の従来図面は既存挙動を維持）。
- `src/lib/cad/model-viewer-3d.ts`：XZ/YZ 両軸の断面垂直プレーンおよびアンカー十字マーカー描画に対応。
- `src/components/DrawingViewExtractorModal.tsx`（新規）：2Dキャンバス矩形クロップ・パン/ズーム/全体表示・2点キャリブレーション・基準点クリック・リアルタイム3D合成プレビュー（`ModelViewer3DCanvas`）を備えた3ステップモーダルを実装。React Hook ESLint（`react-hooks/set-state-in-effect`）エラーゼロを確認済み。
- `src/app/clash-check/ClashCheckClient.tsx`：`領域切り出し3D合成` ボタンと図面別 `切り出し設定 (N)` ボタンを追加し、`key={target.id}` 指定で `DrawingViewExtractorModal` を統合。

### 検証・本番デプロイ結果
- 静的検証：`npx next typegen` / `npm run generate:manual`（`sig=3ad17a8058aa`） / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run build`（全66ルート正常ビルド）すべて PASS。
- 混在 `.jww` E2E 検証（`verify-mixed-jww-3d-views.mjs`、`npx tsx` 実行）：全6ステップ PASS
  1. 単一レイヤー（`0` のみ）・異縮尺（1/100 基礎伏図＋1/50 A-A断面）の A3 `.jww` 生成（14,998 bytes）
  2. `/api/drawings/import` による取込（`entities=9`, `distinctLayers=1`, 元 `cadData` SHA-256 `ee240d91c4cc`）
  3. 2点キャリブレーション検証（`measured=4000.0`, `actualMm=2000` → `factor=0.5000 (1/50)`）
  4. 非破壊保存検証（保存後 `cadData` SHA-256 完全一致 `ee240d91c4cc`）
  5. 3D合成検証（`boxes=5`, `verticalPlanes=1`, `Z=-1200..0mm`, `depth=1200mm`, `anchor=X1 / GL=0`）
  6. `/clash-check` HTTP 200 確認および一時データ削除完了
- ブラウザスモークテスト：Chrome リモートデバッグ（`DevToolsActivePort`）未有効のため `chrome_devtools` MCP 接続不可（手動ブラウザ確認待ち）。
- GitHub `origin/main` プッシュ（コミット `271f5a1`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `19bf194f-a5c6-4c4b-b6e6-da03af4cd02f`）`SUCCESS`（`2026-12-23T07:15:15Z`）
- **本番 Cloud Run リビジョン番号**：**`fitcad-00007-qcg`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）

### 変更・新規作成ファイル一覧
- `prisma/schema.prisma`
- `prisma/migrations/20261223160000_add_drawing_views_json/migration.sql`（新規）
- `src/lib/cad/drawing-views.ts`（新規）
- `src/lib/cad/model-25d.ts`
- `src/lib/cad/model-viewer-3d.ts`
- `src/lib/model-set-helper.ts`
- `src/app/api/drawings/[drawingId]/route.ts`
- `src/components/DrawingViewExtractorModal.tsx`（新規）
- `src/app/clash-check/ClashCheckClient.tsx`
- `src/generated/manual-data.json`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

---

## 38. UIシンプル化（ヘッダー1行化・`/sysadmin` 文言整理）、テナント中心アコーディオン一覧化、特商法表記DB管理化（2026-12-23）

### 実施概要
1. **通常ヘッダー（`MemberHeader.tsx`）の1行化**
   - PC幅で `lg:flex-nowrap` とし、ロゴ・ナビゲーション・ワークスペース切替・ユーザー名・ログアウトが1行に収まるよう余白・フォントサイズを調整。
   - `2.5D干渉チェック` → `干渉チェック`、`タスク一覧` → `タスク` へ短縮（`title` に正式名称保持）。
   - ワークスペース切替プルダウンに最大幅制限と `truncate` を設定し、ユーザー名下の `{user.tenantName}` サブテキストを削除。
2. **`/sysadmin/login`・`/sysadmin` の余計な文言削除**
   - `/sysadmin/login` から説明文「許可された管理者Googleアカウントのみでサインインできます...」および緑バッジ「許可固定IPで到達確認済み」を削除（タイトルと Google ログインボタン中心のシンプル構成）。
   - `/sysadmin` ヘッダー下の「専用セッション分離稼働中（...）」およびコンソール見出し下の「許可固定IPまたは承認済み端末のOR条件および...」を削除。
3. **`/sysadmin` テナント中心アコーディオン一覧化・ユーザー数統一・実プラン軸整理**
   - `prisma/schema.prisma` の `enum PlanCode` に `PERSONAL_MINI` / `PERSONAL_BASIC` / `CORP_MINI` / `CORP_BASIC` / `CORP_PRO` を追加（Migration 16: `20261223180000_add_plan_codes_and_legal_notice_json`、ローカルおよび本番 Cloud SQL ともに全16マイグレーション適用済み）。
   - `src/app/api/sysadmin/overview/route.ts` の各テナント行に `members` 配列（N:N `Membership`＋レガシー `users` 統合）および `legalNotice` を追加。
   - `SysadminClient.tsx` の一覧を「テナント親行＋クリック開閉アコーディオン子行（配下ユーザー一覧）」へ刷新。個人プランも 1テナント=1ユーザー（本人 OWNER）として統一表示。
   - 画面内の「シート」表記を「ユーザー数」（`最大ユーザー数`）へ統一。
   - 新規発行フォームのメール欄を「初期管理者 Google メール」（`google-account@gmail.com`）とし、初期プランを法人（`CORP_FREE` / `CORP_MINI` / `CORP_BASIC` / `CORP_PRO`）と個人（`PERSONAL_FREE` / `PERSONAL_MINI` / `PERSONAL_BASIC` / `PERSONAL_PRO`）の実プラン軸 `<optgroup>` へ整理。
   - `POST /api/sysadmin/tenants` が `planCode` / `maxUsers` を受け取りプラン定義からデフォルト上限値を反映するよう更新（既存 `planType` / `maxBillableSeats` 後方互換維持）。
4. **特定商取引法に基づく表記（`/legal`）のシステム管理編集化**
   - `SystemConfig.legalNoticeJson`（JSONB）を追加し、`src/lib/legal.ts`（クライアント安全）に `DEFAULT_LEGAL_NOTICE` と `normalizeLegalNoticeConfig`、`src/lib/legal-server.ts` に `getLegalNoticeConfig` / `saveLegalNoticeConfig` を実装。
   - `GET` / `PUT /api/sysadmin/legal` を新設し、`src/proxy.ts` の `SYSADMIN_API_PATTERNS` に `legal` を登録（未認可時は 0バイト HTTP 404）。
   - `/sysadmin` に「特商法表記」タブを追加し、`/legal`（`dynamic = "force-dynamic"`）が DB から最新値を即時反映するよう変更（`PAID_PLANS_COMING_SOON` 注記との整合維持）。

### 検証・本番デプロイ結果
- DB マイグレーション：ローカル PostgreSQL（`127.0.0.1:5432/fitcad`）および本番 Cloud SQL（`fitcad:asia-northeast1:fitcad-db`）ともに **全16マイグレーション適用済み**。
- 静的検証：`npx next typegen` / `npm run generate:manual`（`sig=3ff85c995978`） / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run build`（全66ルート、`/legal` が `ƒ (Dynamic)`）すべて PASS。
- ローカル E2E（`verify-ui-sysadmin-legal.mjs`）：全8ステップ PASS
  1. `MemberHeader` 1行レイアウト（`lg:flex-nowrap`）＆ラベル短縮 OK
  2. `/sysadmin/login` 不要文言・緑バッジ削除 OK
  3. 未認可 `GET` / `PUT /api/sysadmin/legal` 0バイト HTTP 404 OK（未承認 IP `203.0.113.99` からの `GET` / `PUT` も `404` / `0 bytes` 確認）
  4. `/sysadmin` ヘッダー・コンソール不要サブテキスト削除 OK
  5. `/api/sysadmin/overview` `tenants[].members`・`legalNotice` 返却 OK
  6. `CORP_MINI` / `maxUsers: 7` によるテナント新規発行 OK
  7. `PUT /api/sysadmin/legal` 更新 → `GET /legal` 即時反映 OK
  8. テストデータ削除・`legalNoticeJson` 復元 OK
- GitHub `origin/main` プッシュ（コミット `198f4c1`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `dc7433d2-b0e9-448a-b3f1-c1e69c53e5d6`）`SUCCESS`（`2026-12-23T08:41:00Z`）
- **本番 Cloud Run リビジョン番号**：**`fitcad-00008-845`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）

### 変更・新規作成ファイル一覧
- `prisma/schema.prisma`
- `prisma/migrations/20261223180000_add_plan_codes_and_legal_notice_json/migration.sql`（新規）
- `src/lib/plans.ts`
- `src/lib/legal.ts`
- `src/lib/legal-server.ts`（新規）
- `src/components/AdSlot.tsx`
- `src/components/MemberHeader.tsx`
- `src/proxy.ts`
- `src/app/(public)/legal/page.tsx`
- `src/app/api/sysadmin/legal/route.ts`（新規）
- `src/app/api/sysadmin/overview/route.ts`
- `src/app/api/sysadmin/tenants/route.ts`
- `src/app/sysadmin/page.tsx`
- `src/app/sysadmin/SysadminClient.tsx`
- `src/app/sysadmin/login/page.tsx`
- `src/app/sysadmin/login/SysadminLoginClient.tsx`
- `src/generated/manual-data.json`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

---

## 39. 内部非公開プラン「Mini（月額300円・税別）」の追加（2026-12-23）

### 実施概要
- `src/lib/plans.ts` に表示制御フラグ（`isPublic: boolean`、`hiddenFromTenantAdmin: boolean`、`sysadminLabel?: string`）および `getTenantFacingPlanDisplay()` ヘルパーを追加。
- `PERSONAL_MINI` / `CORP_MINI` を以下の内部設定へ更新（DBスキーマ変更なし、Migration 16 で `enum PlanCode` 追加済み）：
  - 月額参考価格（内部値）：`300` 円（税別）
  - 広告表示：非表示（`isAdHidden: true`）
  - 初期ユーザー数：`2` ユーザー（`defaultSeatLimit: 2`、`/sysadmin` から上限変更可能）
  - 公開制御：`isPublic: false` / `hiddenFromTenantAdmin: true`
  - システム管理用ラベル：`法人Mini（月額300円 / 非公開）` / `個人Mini（月額300円 / 非公開）`
- 非表示範囲・広告判定の徹底：
  - `/pricing`（`src/app/(public)/pricing/page.tsx`）：`isPublic && !hiddenFromTenantAdmin` フィルタで Mini カード・価格・申込ボタンを完全除外。
  - `/admin`（`src/app/admin/AdminClient.tsx`）・`/settings`（`src/app/settings/SettingsClient.tsx`）：非公開プラン割当済みテナントには「契約中プラン」のみ表示し、名称「Mini」・価格「300円」・変更用ボタンを非露出。
  - `POST /api/billing/checkout`：非公開プランコード指定時は HTTP 403 で拒否。
  - `GET /api/ads`・`/projects`（`src/app/projects/page.tsx` / `ProjectsClient.tsx`）：`planShowsAds` に `isAdHidden` および `planCode` を渡し、`AdSlot` 側でも確実に非表示化。
  - `src/lib/stripe.ts`・`POST /api/sysadmin/tenants`・`SysadminClient.tsx`：`PERSONAL_MINI` / `CORP_MINI` ともに初期 2ユーザーで発行し、`/sysadmin` から上限調整可能に統一。

### 検証・本番デプロイ結果
- 静的検証：`npx next typegen` / `npm run generate:manual`（`sig=3ff85c995978`） / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run build`（全66ルート）すべて PASS。
- ローカル E2E（`verify-mini-hidden-plan.mjs`、`npx tsx` 実行）：全6ステップ PASS
  1. `CORP_MINI` / `PERSONAL_MINI` 単体検証（`300`円・`isAdHidden: true`・`defaultSeatLimit: 2`・`isPublic: false`・`hiddenFromTenantAdmin: true`・`isAdPlanEligible: false`）
  2. `/pricing` に Mini 名称・コード・`300円` が一切含まれないことを確認
  3. `/sysadmin` でテスト用 `CORP_MINI` / `PERSONAL_MINI` テナント発行（`seatLimit: 2`、`/api/sysadmin/overview` の専用ラベル表示確認）
  4. `CORP_MINI` 代理ログイン → `/api/auth/me` `showsAds: false`、`/api/ads` `showAds: false`、`/admin` は「契約中プラン」表示で `Mini`/`300円` 非露出
  5. `PERSONAL_MINI` 代理ログイン → `/api/auth/me` `showsAds: false`、`/api/ads` `showAds: false`、`/settings` は「契約中プラン」＋「広告表示: 非表示」表示で `Mini`/`300円` 非露出
  6. テスト用テナント・ユーザーを全件削除完了
- GitHub `origin/main` プッシュ（コミット `575de4a`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `319613d3-14a1-4ef3-9f58-9abba23647bc`）`SUCCESS`（`2026-12-23T09:04:12Z`）
- **本番 Cloud Run リビジョン番号**：**`fitcad-00009-mbw`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）

### 変更ファイル一覧
- `src/lib/plans.ts`
- `src/lib/stripe.ts`
- `src/app/(public)/pricing/page.tsx`
- `src/app/admin/AdminClient.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/projects/page.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/api/ads/route.ts`
- `src/app/api/billing/checkout/route.ts`
- `src/app/api/sysadmin/overview/route.ts`
- `src/app/api/sysadmin/tenants/route.ts`
- `src/app/sysadmin/SysadminClient.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

---

## 40. 公開4プラン仕様更新（Mini公開・金額非表示／初期2ユーザー・広告・想定利用シーン掲載）（2026-12-23）

### 実施概要
- **非公開価格ラベルの完全分離**
  - `src/lib/sysadmin-plans.ts` を新設し、`/sysadmin` 専用のラベル（`法人Mini（月額300円 / 非公開価格）`・`個人Mini（月額300円 / 非公開価格）`）を `src/lib/plans.ts` から分離。
  - `src/lib/plans.ts` には `hidePriceOnPublic: boolean` と `PUBLIC_SHOWCASE_PLANS`（4プラン）を定義し、`300円` 文字列を除去（内部数値 `monthlyPriceYen: 300` と `hiddenFromTenantAdmin: true` は維持）。
- **公開ページ更新（`/pricing`・`/`）**
  - `src/app/(public)/pricing/page.tsx`：4プラン（無料トライアル / Mini / Basic / Pro）のカードおよび4プラン比較表へ刷新。
    - 無料トライアル：`無料` / 初期ユーザー数 `2ユーザー` / 広告表示 `あり` / 想定利用シーン `機能確認や1対1の図面共有とコメント体験`
    - Mini：`準備中` / 初期ユーザー数 `2ユーザー` / 広告表示 `なし` / 想定利用シーン `広告なしで実務を回し完了後にダウンロードして削除する使い切り運用`
    - Basic：`準備中` / 初期ユーザー数 `2ユーザー（追加可）` / 広告表示 `なし` / 想定利用シーン `複数現場や複数人のレビュー管理（横断フィルタ、担当者指定、期限設定、リビジョン履歴保持）`
    - Pro：`準備中` / 初期ユーザー数 `2ユーザー（追加可）` / 広告表示 `なし` / 想定利用シーン `組織や管理向けの運用（Basicの全機能に加えて経理や総務などの管理専用ユーザーを許容）`
  - `src/app/(public)/page.tsx`：プラン概要セクションも同 4プラン構成へ統一。
- **テナント管理画面・APIガード維持**
  - `/admin`・`/settings`・`POST /api/billing/checkout` の `hiddenFromTenantAdmin` ガードは変更なし（セルフサービス変更および金額露出を継続ブロック）。
  - `/sysadmin`（`SysadminClient.tsx` / `GET /api/sysadmin/overview`）は `src/lib/sysadmin-plans.ts` から専用ラベルを取得し、Mini / Basic / Pro の割り当て・ユーザー上限変更を継続可能。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い新規起動なし。
- 静的検証：`npx next typegen` / `npm run generate:manual`（`sig=3ff85c995978`） / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（警告1件解消後エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run build`（全66ルート）すべて PASS。
- GitHub `origin/main` プッシュ（コミット `8d3845d`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `c4fa84c0-16fc-419f-b4fb-20c414808a84`）`SUCCESS`（`2026-12-23T09:30:53Z`）
- **本番 Cloud Run リビジョン番号**：**`fitcad-00010-dwp`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番実測（`verify-prod-pricing-4plans.mjs`）**：
  - `https://fitcad.app/pricing`：`HTTP 200`、4プラン・初期ユーザー数・広告表示・全4想定利用シーン・`準備中` 表示を確認、HTML および読込 JS チャンク全10本に `300円` 非混入を確認。
  - `https://fitcad.app/`：`HTTP 200`、同4プラン表示および読込 JS チャンク全10本に `300円` 非混入を確認。

### 変更・新規作成ファイル一覧
- `src/lib/sysadmin-plans.ts`（新規）
- `src/lib/plans.ts`
- `src/app/(public)/pricing/page.tsx`
- `src/app/(public)/page.tsx`
- `src/app/api/sysadmin/overview/route.ts`
- `src/app/sysadmin/SysadminClient.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

---

## 41. UI・操作性・広告配置の一括更新（ツール配置端末設定 / JWWスタイルモード / 共有ビュー整理 / 計測ピンドラッグ）（2026-12-23）

### 実施概要（知財クリーンルームポリシー遵守）
- 他社登録商標を排除するため、UI・コード・設定値上の操作モード名は **`JWWスタイル`**（内部値 `jww_style`）に統一しました。変更・新規全14ファイルで他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad`）ゼロを確認済みです。
1. **ツール配置・サブツール配置の端末設定（`localStorage`）＆無料プランPCワイド画面サイド広告枠**
   - `src/lib/editor-layout.ts`（新規）：`fitcad_editor_layout_v1` / `fitcad_operation_mode_v1` の読込・保存・正規化ヘルパーを実装。
   - `CadEditorClient.tsx`：ヘッダーに設定歯車ボタン（`editor-settings-gear-btn`）を追加し、ポップオーバー内で以下を即時切替・端末保存可能にしました。
     - メインツールバー配置：`上` / `下` / `非表示`（非表示時も設定歯車と下端ステータスバー/コマンド入力は常時維持）
     - サブツール配置：`右` / `左`
     - サブツール表示方式：`常時並列`（デスクトップ幅でキャンバス余白を連動調整し非重複化） / `オーバーレイ`
   - `src/components/AdSlot.tsx`（`EditorWideSideAdColumn` 追加）・`src/app/editor/[drawingId]/page.tsx`：無料プラン（広告表示対象）かつ `1440px` 以上の PC 画面でのみ、**サブツール配置とは反対側の外端**に独立カラム（`180px`）として広告枠を表示。ノートPC/タブレット/スマホ幅や広告非表示プラン（Mini/Basic/Pro 等）では一切描画しません。
2. **JWWスタイルモード（個人設定）**
   - `src/lib/device-settings.ts`（`operationMode` 追加・DBマイグレーション不要）・`AppPreferencesProvider.tsx`・`DeviceSettingsClient.tsx`・`SettingsClient.tsx`：未ログイン時は `localStorage`、ログイン時は `User.deviceSettings` へ保存。
   - `JWWスタイル` 選択時のみ有効化：
     - 画面上部の細い1行コントロールバー（`移動` / `複写` 切替、`倍率`、`角度(°)`、`オフセット(mm)`）
     - 下端ステータスバーの短い操作ガイド（`始点を指示` / `基点を指示` / `移動先を指示` 等）
     - 移動・複写時の2点クリック確定＋基準点中心の倍率/角度変換（`scaleEntityAround` / `rotateEntity`）
     - 右クリックでの端点/交点スナップ読取（`findEndpointOrIntersectionSnap`）とブラウザ標準メニュー抑止
     - 両ボタンドラッグ（`buttons & 3 === 3`）での拡大縮小・パン操作
3. **未ログイン共有ビュー（`/v/[token]`）のUI整理**
   - `PublicQrViewerClient.tsx`：ヘッダーを1行化し、`QR閲覧専用ビュー`・版固定/リビジョンバッジ・ファイル名ブロック・`共有` ボタンを撤去。言語切替・テーマ切替・コメント表示切替・サブツール配置・操作モード・アカウント保存導線を `設定（歯車）` ポップオーバーへ集約。
   - `src/lib/guest-promotion-client.ts`・`src/app/guest/GuestPortalClient.tsx`：未ログイン時の閲覧履歴をブラウザ `localStorage`（`fitcad_guest_view_history_v1`）へ保存し、ヘッダー左端に `図面一覧` 動線を配置（`/guest` でサーバー履歴と統合表示）。
   - スマホ幅ではレイヤー・コメントパネルを初期閉・オーバーレイ表示とし、`コメント追加` を ON にした時点で開いているパネルを自動閉鎖します。
4. **2点間距離計測ピンのドラッグ微調整**
   - `src/lib/cad/renderer.ts`：`hitTestMeasurePinScreen` を追加し、始点・終点ピンを視認性の高いハンドル形状（7px＋白枠）で描画。
   - `CadEditorClient.tsx`（編集/閲覧モード・マウス/タッチ）および `PublicQrViewerClient.tsx`（マウス/タッチ）で、配置済み始点・終点ピンを後からドラッグ移動でき、ドラッグ中も計測距離（mm / ΔX / ΔY）をリアルタイム更新します。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い新規起動なし。
- 知財チェック：変更・新規全14ファイルで他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad`）**0件**確認。
- 静的検証：`npx next typegen` / `npm run generate:manual`（`sig=3ff85c995978`） / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（警告1件解消後エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run build`（全66ルート）すべて PASS。
- GitHub `origin/main` プッシュ（コミット `1936eb5`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `0e703f3d-536f-4c51-8388-f5f3247f0598`）`SUCCESS`（`2026-12-23T09:45:00Z`）
- **本番 Cloud Run リビジョン番号**：**`fitcad-00011-pjj`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 疎通確認**：`/` `200`、`/pricing` `200`、`/login` `200`、無効 `/v/invalid-token-check` `404`（`0 bytes`）、未認証 `/projects` `404`（`0 bytes`）。
- ※認証後エディタ画面および有効な共有トークンでのマウス/タッチ実機操作（配置切替リロード保持・1440px広告枠・JWWスタイル操作・計測ピンドラッグ）は、ローカルサーバー未起動かつ Chrome リモートデバッグ未有効のため自動ブラウザ操作未実施（本番 `https://fitcad.app` での手動確認対象）。

### 変更・新規作成ファイル一覧
- `src/lib/editor-layout.ts`（新規）
- `src/lib/device-settings.ts`
- `src/lib/guest-promotion-client.ts`
- `src/lib/cad/geometry.ts`
- `src/lib/cad/renderer.ts`
- `src/components/AdSlot.tsx`
- `src/components/AppPreferencesProvider.tsx`
- `src/components/EditorCommentsAndModals.tsx`
- `src/app/device-settings/DeviceSettingsClient.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/guest/GuestPortalClient.tsx`
- `src/app/editor/[drawingId]/page.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


---

## 42. `/sysadmin` プラン一覧一本化・価格表記削除 および `/login`・新規ワークスペース作成導線の整理（2026-12-23）

### 実施概要
1. **`/sysadmin` プラン選択肢の一本化・価格表記削除・最大ユーザー数初期値 `2` 化**
   - `src/lib/sysadmin-plans.ts`：`SYSADMIN_PLAN_OPTIONS` を `Record<TenantType, ...>` からフラットな4択配列（`無料トライアル` / `Mini` / `Basic` / `Pro`）へ変更し、法人と個人の区分および `（月額300円 / 非公開価格）` などの価格表記を完全削除。`normalizeSysadminPlanCode` を追加し、`getSysadminPlanLabel` も4プラン名のみ返すよう統一。
   - `src/lib/plans.ts`：統一4プラン（`CORP_FREE` / `CORP_MINI` / `CORP_BASIC` / `CORP_PRO`）の `defaultSeatLimit` をすべて `2` に統一（`CORP_FREE` の `priceLabel` / `summary` の `最大3名` も `最大2名` に変更）。
   - `src/app/sysadmin/SysadminClient.tsx`：新規テナント発行フォーム・既存テナント個別編集パネルから `<optgroup label="法人">` / `<optgroup label="個人">` を撤去してフラットな4択に統一。`newMaxUsers` 初期値を `5` から `2` に変更し、`isFixedSingle` による1人固定・入力無効化分岐を削除。
2. **`/login` 画面の文言・表記整理および既存メンバー自動入室整合**
   - `src/i18n/dictionaries.ts`（全9言語）：`login.googleBtn` を `Googleでログイン` へ、`login.desc` を「既存のワークスペースに所属済みの方はそのまま入室します。未所属の方は初回ログイン時に新しいワークスペース（無料トライアル）が作成されます。」（他8言語も同意）へ更新。
   - `src/app/login/LoginClient.tsx`：
     - ラベル：`6桁テナント番号（法人を直接指定して開く場合のみ任意入力）` → `6桁テナント番号（ワークスペースを指定して開く場合のみ任意入力）`
     - プレースホルダー：`例: 482915（空欄で自動判定）` に短縮（枠内見切れ防止）
     - 招待リンク・URLパラメータ・プロモーション文言から不要な「法人」固定表記や中黒（`・`）を整理
     - ログイン後の複数ワークスペース選択カードにも `+ 新しいワークスペースを作成` フォームを追加
   - `src/app/api/auth/google/route.ts`・`src/lib/workspace-login.ts`：
     - 既存所属メンバーへの無条件 `ensurePersonalWorkspaceForUser` 呼び出しを撤去し、有効所属が0件の場合のみ1件発行する方針へ変更。
     - 新規Googleログイン時も、有効な招待リンクがある場合は別ワークスペースを自動発行せず参加先へ入室させ、未所属の場合のみ「1ワークスペース＝1テナント（`CORP_FREE` / 無料トライアル / 最大ユーザー数 `2` / 10図面 / 10MB）」を1件発行。
     - `resolvePostLoginWorkspaceRouting` の `requiresWorkspaceSelection` を `choices.length > 1` に変更し、1件のみ所属時は直接入室するよう整理。
3. **ログイン後の「新しいワークスペースを作成」導線・API実装**
   - `src/app/api/workspaces/route.ts`（`POST`）：無料トライアルの新規ワークスペース作成を阻んでいた `PAID_PLANS_COMING_SOON` 403 ガードを撤去し、`name`（または `companyName`）を受け付けて「1ワークスペース＝1テナント（初期プラン: 無料トライアル / `CORP_FREE` / 最大ユーザー数: `2` / 10図面 / 10MB / `作業用` プロジェクト）」を発行し、`OWNER` 権限と `fitcad_session` を即座に切り替え。
   - `src/components/MemberHeader.tsx`：PC1行表示（`lg:flex-nowrap`）を維持したまま、ワークスペース切替 `<select>` 内の `+ 新しいワークスペースを作成` および右隣の `+` ボタン（`open-create-workspace-btn`）から開ける新規ワークスペース作成モーダルを実装。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い新規起動なし。
- 表記・クリーンルーム確認：変更対象ファイルで `月額300円` / `非公開価格` / `optgroup` / `法人を直接指定` / `無料で始める` / `個人無料ワークスペース` / 他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad`）すべて **0件**。
- 静的検証：`npx next typegen` / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（警告1件解消後エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run generate:manual`（`sig=8a159998d12c`） / `npm run build`（全66ルート）すべて PASS。
- GitHub `origin/main` プッシュ（コミット `777b5e7`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `11d4fc1f-cde0-4ef7-b094-1cd8caab0033`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00012-dd8`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認**：
  - `GET /login`：`200`（旧文言 `無料で始める`・`個人無料ワークスペース`・`法人を直接指定して` なし、新ラベル `6桁テナント番号（ワークスペースを指定して開く場合のみ任意入力）` および新プレースホルダー `例: 482915（空欄で自動判定）` あり）。
  - `GET /api/workspaces`（未認証）：`404`（`0 bytes`, `x-robots-tag: noindex, nofollow, noarchive`）。
  - `GET /sysadmin`（許可IP・未認証）：`307` → `/sysadmin/login`。
  - `GET /no-such-path-check-404`：`404`（`0 bytes`, `x-robots-tag: noindex, nofollow, noarchive`）。
- ※実ブラウザ目視確認（Chrome DevTools リモートデバッグ未有効のため自動接続不可）：`/login` プレースホルダーの実表示確認、および Google OAuth 認証後の `/sysadmin` 選択肢・最大ユーザー数初期値 `2`・ログイン後「新しいワークスペースを作成」操作は本番 `https://fitcad.app` での手動確認対象。

### 変更ファイル一覧
- `src/lib/sysadmin-plans.ts`
- `src/lib/plans.ts`
- `src/app/sysadmin/SysadminClient.tsx`
- `src/i18n/dictionaries.ts`
- `src/app/login/LoginClient.tsx`
- `src/lib/workspace-login.ts`
- `src/app/api/auth/google/route.ts`
- `src/app/api/workspaces/route.ts`
- `src/components/MemberHeader.tsx`
- `src/generated/manual-data.json`（自動生成更新）
- `..\common\ENVIRONMENT.md`
- `output/result.md`


---

## 43. UI文言・ボタンアイコン統一、ZIP展開アップロード、`/sysadmin` 3層クォータ・既定値ラベル・契約料金変更モーダル実装（2026-12-23）

### 実施概要
1. **管理専用ユーザーの表記統一（`あり` / `なし`）**
   - `src/lib/plans.ts`：`PublicShowcasePlan` に `adminOnlyUserLabel: "あり" | "なし"` を追加（`無料トライアル` / `Mini` / `Basic`: `なし`、`Pro`: `あり`）し、`Pro` 説明文から `許容` を撤去。あわせて `CORP_FREE` 既定値を `10図面 / 10MB / 最大2名 / 干渉月5回` に整合。
   - `src/app/(public)/pricing/page.tsx`・`src/app/(public)/page.tsx`：4プランカードおよび比較表に `管理専用ユーザー`（`あり` / `なし`）を表示し、`管理専用ユーザー許容`・`対応`・`対象外` 表記を廃止。
2. **図面一覧ヘッダー5ボタンの統一と ZIP展開アップロード対応**
   - `src/app/projects/ProjectsClient.tsx`：カッコ書き・記号を除去し、`干渉チェック`（`Box`）・`マニュアル`（`BookOpen`）・`図面取込`（`Upload`）・`図面出力`（`Download`）・`新規図面`（`Plus`）に統一。空状態案内文も `「新規図面」または「図面取込」` に統一。
   - `src/lib/cad/zip-import.ts`（新規）：`jszip` + `iconv-lite` による安全な ZIP 展開処理を実装。UTF-8 / Shift_JIS（CP932）自動判別、`__MACOSX` / `._*` / `.DS_Store` / 対象外拡張子スキップ、サブフォルダ階層のフラット化、ZIPボム対策（展開後合計上限 `100MB` / 最大抽出件数 `50件`）、拡張子を除いたフォルダ名自動算出を実装。
   - `src/app/api/drawings/import/route.ts`：複数ファイル（`files`）および後方互換 `file` を受け付け、`.zip` 取込時は ZIP名フォルダを対象プロジェクト直下に自動作成（既存同名フォルダがあれば再利用）して `.dxf` / `.jww` をフラット格納。残り図面枚数・容量枠ガード、取込成功件数・フォルダ名・スキップ件数・上限停止のサマリー返却に対応。
3. **`/sysadmin` 個別クォータ既定値ラベル表示 & 3層クォータ規定値タブの4プラン一本化**
   - `src/lib/sysadmin-plans.ts`：`UnifiedPlanCode`・`DEFAULT_UNIFIED_PLAN_QUOTAS`・`expandUnifiedPlanToPlanCodes` を追加。
   - `src/lib/quota.ts`：`SystemConfig` 補助行 `id: "plan_max_users"`（非破壊・マイグレーション不要）で4プラン既定ユーザー数を永続化するヘルパーを追加し、`resolveLayer1PlanDefaults` が `planCode` 基準で第1層デフォルトを返すよう拡張。
   - `src/app/api/sysadmin/quotas/route.ts`・`src/app/api/sysadmin/overview/route.ts`：第1層 `planDefaults`（4プランごとの最大図面枚数・容量MB・最大ユーザー数）および第2層統一4プラン一括上書き（`targetPlanCode`）に対応。
   - `src/app/sysadmin/SysadminClient.tsx`：個別クォータ設定パネルで選択中プランに応じた既定値ラベル（`最大ユーザー数（既定: 2）`・`図面枚数上限（空=既定: 10）`・`容量上限MB（空=既定: 10）`・`月間干渉回数（空=無制限 / 既定: 5）` 等）を動的表示。3層クォータ規定値タブの第1層・第2層を4プラン（`無料トライアル` / `Mini` / `Basic` / `Pro`）に一本化。
4. **契約管理メニューの権限制御**
   - `src/components/MemberHeader.tsx`：`currentRole` 初期値を `"MEMBER"` に変更し、ロード前の管理メニュー一瞬表示を防止。`/settings` 表示ラベルを `OWNER` / `ADMIN` は `契約設定`、`MEMBER` は `個人設定` に切替。
   - `src/app/settings/SettingsClient.tsx`：契約概要・プラン変更・請求・解約・法人開設セクションを `OWNER` / `ADMIN` のみに限定し、`MEMBER` には個人設定のみ表示。
   - `src/app/api/settings/tenant/route.ts`：`OWNER` / `ADMIN` の `membershipRole` 検証を補強。
5. **`/sysadmin`「契約・料金変更」モーダル実装**
   - `src/lib/tenant-contract.ts`（新規）：支払方法（カード / 請求書）、締め日（月末締め / 20日締め / 契約日基準）、適用タイミング（即時 / 次回更新日）、標準・個別月額料金解決、値上げ判定、監査ログ管理（`Tenant.featureFlags.contractBilling` 非破壊JSON保存）を実装。
   - `src/lib/stripe.ts`：カード決済・個別料金変更時に Stripe 非公開カスタム Price を動的発行してサブスクリプション明細を差し替える `syncCustomStripePriceForTenant` を追加。
   - `src/app/api/sysadmin/tenants/[tenantId]/contract/route.ts`（新規）＋ `src/proxy.ts` 登録：サーバー側でも値上げ時の `customerNotifiedConfirmed` 必須ガードを強制し、監査ログ（最大50件）を保存。
   - `src/app/sysadmin/SysadminClient.tsx`：テナント行および個別設定パネルに **`契約・料金変更`** ボタンを追加し、変更前→変更後の差分サマリー・値上げ時の `顧客への事前通知済み` 必須チェック・変更メモ・直近監査履歴を備えた専用モーダルを実装。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い新規起動なし。
- 単体検証（`npx tsx`）：`[unit-check] OK`（ZIP展開 UTF-8 / CP932 / サブフォルダフラット化 / `__MACOSX` 除外 / 対象外スキップ / 50件上限 / 100MB制限、契約料金・値上げ判定、プラン正規化・展開）。
- クリーンルーム確認：対象ファイルで `管理専用ユーザーを許容` / `管理専用ユーザー許容` / 他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad`）**0件**。
- 静的検証：`npx next typegen` / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run generate:manual`（`sig=8a159998d12c`） / `npm run build`（全67ルート）すべて PASS。
- GitHub `origin/main` プッシュ（コミット `a431c0f`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `fe53df7b-20e9-4fcb-ae3c-502b1c6ecd67`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00013-qpm`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `GET /`：`200`（`管理専用ユーザー` あり、`許容` なし、`300円` なし）
  - `GET /pricing`：`200`（`管理専用ユーザー` あり、`>あり<` / `>なし<` あり、`許容`・`管理専用ユーザー許容`・`300円` なし）
  - 公開 JS チャンク 10 件：`300円` 非混入
  - 未認証 0バイト HTTP 404：`/api/sysadmin/tenants/dummy123/contract`・`/api/drawings/import`・`/projects`・`/no-such-path-check-t43` すべて `404`（`0 bytes`, `x-robots-tag: noindex, nofollow, noarchive`）
- ※認証後画面（図面一覧5ボタン・実ZIPアップロード・`/sysadmin` 個別クォータ既定値ラベル・3層クォータタブ・`契約・料金変更` モーダル・チームメンバー表示制御）のブラウザ実操作は Google OAuth が必要かつ Chrome DevTools リモートデバッグ未有効のため、本番 `https://fitcad.app` での手動確認対象。

### 変更・新規作成ファイル一覧
- `src/lib/plans.ts`
- `src/app/(public)/page.tsx`
- `src/app/(public)/pricing/page.tsx`
- `src/lib/cad/zip-import.ts`（新規）
- `src/app/api/drawings/import/route.ts`
- `src/app/projects/ProjectsClient.tsx`
- `src/lib/sysadmin-plans.ts`
- `src/lib/quota.ts`
- `src/app/api/sysadmin/quotas/route.ts`
- `src/app/api/sysadmin/overview/route.ts`
- `src/components/MemberHeader.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/api/settings/tenant/route.ts`
- `src/lib/tenant-contract.ts`（新規）
- `src/lib/stripe.ts`
- `src/proxy.ts`
- `src/app/api/sysadmin/tenants/[tenantId]/contract/route.ts`（新規）
- `src/app/sysadmin/SysadminClient.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


---

## 44. `/sysadmin` 4分類廃止・プラン英語表記統一、図面一覧横スクロール解消・図面番号整理、QR共有アカウント取込導線、無アカウントコメント名前入力（2026-12-23）

### 実施概要
1. **プラン表記統一（英語メイン＋サブ文字でカタカナ）& `/sysadmin` 4分類廃止・内部コード非露出**
   - `src/lib/sysadmin-plans.ts`：`SYSADMIN_PLAN_OPTIONS` に `kana` を追加し、`Trial`（`トライアル`）/ `Mini`（`ミニ`）/ `Basic`（`ベーシック`）/ `Pro`（`プロ`）に統一。`getSysadminPlanLabel`（英語のみ）、`getSysadminPlanKana`（カタカナ）、`formatSysadminPlanWithKana`（`英語（カタカナ）`）および `ALL_UNIFIED_PLAN_CODES` を整備。
   - `src/lib/plans.ts`・`src/app/(public)/pricing/page.tsx`・`src/app/(public)/page.tsx`：公開カードおよび比較表ヘッダーで英語名を大きく、直下にカタカナを小さく併記。
   - `src/app/sysadmin/SysadminClient.tsx`：
     - 旧 `4分類フィルタ（個人無料 / 個人有料 / 法人無料 / 法人有料）` を廃止し、**`プランフィルタ（複数選択可）：Trial / Mini / Basic / Pro`**（英語のみボタン）へ統一。
     - テナント一覧テーブルの **`4分類` 列を削除**（7列構成）し、`プラン` 列に英語のみのプランバッジを表示。下部に露出していた内部コード（`PERSONAL_FREE` 等）を削除し、`title` ツールチップのみへ退避。
     - 3層クォータ規定値タブ第1層および `契約・料金変更` モーダルのプラン選択UIを英語メイン＋サブカタカナ表示に更新（モーダルでは4択カードボタン化・差分確認は `英語（カタカナ）` 表記）。
2. **図面一覧テーブルの横スクロールバー解消と図面番号列の整理**
   - `src/app/projects/page.tsx`・`src/app/projects/ProjectsClient.tsx`：
     - **`図面番号` 列を `Pro` 限定表示**（`Pro` 以外は非表示、データ自体は保持）。
     - ファイル名セルに `max-w` 段階設定と `truncate` を適用し、`共有` / `編集` のラベル表示を `xl:` 以上へ調整して一般的な PC 幅で1行に収まるよう最適化。
   - `src/app/globals.css`：`.fitcad-table-scroll`（`scrollbar-width: thin` / `::-webkit-scrollbar` ダークトーン細スクロールバー）を定義し、狭い画面でスクロールが発生しても背景に馴染むよう改善。
3. **QR / 共有リンクの受け手側アカウント取込導線**
   - `src/app/v/[token]/PublicQrViewerClient.tsx`：ヘッダー1行内に **`アカウントに保存`** 導線を常設。
     - ログイン済み：押下で `POST /api/workspaces/claim-guest` を呼び出し、自分のアカウント（「他者から共有」）へ即座に保存（`保存済み` 状態へ切替）。
     - 未ログイン：`/login?promote=1` へ誘導しつつ `localStorage` にトークンと入力済み表示名を記録し、ログイン後に自動取込（未ログインのまま閲覧・コメントのみも可能）。
4. **無アカウント時のコメント名前入力**
   - `src/lib/guest-promotion-client.ts`：`GUEST_COMMENT_NAME_STORAGE_KEY`（`fitcad_guest_comment_name_v1`）、`readGuestCommentName`、`saveGuestCommentName` を追加。
   - `src/lib/comment-author.ts`・`src/app/api/public/share/[token]/comments/route.ts`・`src/app/api/public/share/[token]/comments/[commentId]/route.ts`：空欄時のフォールバックを `ゲスト` から **`匿名`**（肩書のみ時は `匿名（肩書）`）に統一。
   - `src/components/EditorCommentsAndModals.tsx`・`src/app/v/[token]/PublicQrViewerClient.tsx`：未ログイン時のみ表示するコメント名前入力欄のプレースホルダーを **`例: 施工組 施工太郎`** に統一し、`localStorage` 保存・次回自動補完を実装（ログイン済み時はアカウント表示名を自動付与し入力欄は非表示）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い新規起動なし。
- 単体検証（`npx tsx`）：`[unit-check] OK`（英語・カタカナ表記、`formatSysadminPlanWithKana`、正規化、`匿名` フォールバック）。
- クリーンルーム確認：対象ファイルで `4分類フィルタ` / 他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad`）**0件**。
- 静的検証：`npx next typegen` / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run generate:manual`（`sig=8a159998d12c`） / `npm run build`（全67ルート）すべて PASS。
- GitHub `origin/main` プッシュ（コミット `56dae2b`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `93c99011-717e-4543-98aa-1b7ccb51b701`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00014-q57`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP / CSS 確認（`https://fitcad.app`）**：
  - `GET /`：`Trial` / `トライアル` / `ミニ` / `ベーシック` / `プロ` あり、`300円` なし
  - `GET /pricing`：`Trial` / `トライアル` / `ミニ` / `ベーシック` / `プロ` あり、`>無料トライアル<`・`300円` なし
  - 配信 CSS：`.fitcad-table-scroll` ルール含有確認済み
  - 未認証 0バイト HTTP 404：`/projects`・`/api/workspaces/claim-guest`・`/no-such-path-check-t44` すべて `404`（`0 bytes`, `x-robots-tag: noindex, nofollow, noarchive`）
- ※認証後画面（`/sysadmin`・`/projects` の PC 幅テーブル表示・有効トークン `/v/[token]` での保存導線とコメント名前入力）のブラウザ実操作は Google OAuth が必要かつ Chrome DevTools リモートデバッグ未有効のため、本番 `https://fitcad.app` での手動確認対象。

### 変更ファイル一覧
- `src/lib/sysadmin-plans.ts`
- `src/lib/plans.ts`
- `src/app/(public)/pricing/page.tsx`
- `src/app/(public)/page.tsx`
- `src/app/sysadmin/SysadminClient.tsx`
- `src/app/globals.css`
- `src/app/projects/page.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/lib/guest-promotion-client.ts`
- `src/lib/comment-author.ts`
- `src/app/api/public/share/[token]/comments/route.ts`
- `src/app/api/public/share/[token]/comments/[commentId]/route.ts`
- `src/components/EditorCommentsAndModals.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


---

## 45. 図面取込のシンプル化（ZIP廃止・複数選択のみ）、`/sysadmin`・`/settings` のユーザー追加・管理画面実装（2026-12-23）

### 実施概要
1. **図面取込のシンプル化（ZIP廃止・`.dxf` / `.jww` 複数選択のみ）**
   - `src/lib/cad/zip-import.ts` を削除。なお `jszip`（`/api/drawings/export-zip` で使用）および `iconv-lite`（`src/lib/cad/jww-dxf.ts` で使用）は既存機能で必須のため `package.json` で維持。
   - `src/app/api/drawings/import/route.ts`：ZIP展開・フォルダ自動作成・UTF-8/CP932判別・ZIPボム対策の分岐をすべて撤去。`.dxf` / `.jww` の複数ファイル（`files` / 後方互換 `file`）を現在のプロジェクト（または選択中フォルダ）へそのまま格納し、`.zip` 等の対象外形式はスキップ計上。
   - `src/app/projects/ProjectsClient.tsx`：`<input type="file" accept=".dxf,.jww" multiple />` へ変更。ファイル選択後〜API応答までは `disabled`＋スピナー（`Loader2 animate-spin`）＋`取込中 (N件)...` 表示を出し、完了後に取込成功件数・スキップ件数を通知。
2. **`/sysadmin` 側の「ユーザー追加」機能（テナント単位モーダル＋API）**
   - `src/app/api/sysadmin/tenants/[tenantId]/users/route.ts`（新規）＋ `src/proxy.ts` 登録：表示名・正規化済みGoogleメールアドレス（同一テナント重複チェック）・ロール（`OWNER` / `ADMIN` / `MEMBER`）で直接追加可能。プラン上限到達時は `allowOverLimit` 確認フラグ必須で安全制御。
   - `src/app/sysadmin/SysadminClient.tsx`：テナント一覧の各行に **`ユーザー追加`** ボタンと専用モーダルを追加。上限到達時は警告と確認チェックボックス **`上限超過を確認の上で追加する`** を必須化。追加後は対象テナントを自動展開してユーザー数・メンバー一覧を即座に再取得。
3. **利用ユーザー側の「ユーザー管理」画面（`/settings`・`OWNER` / `ADMIN` 限定）**
   - `src/app/api/settings/members/route.ts`（新規：`GET` / `POST`）・`src/app/api/settings/members/[membershipId]/route.ts`（新規：`PATCH` / `DELETE`）＋ `src/proxy.ts` 登録：`membershipRole` が `OWNER` / `ADMIN` 以外（`MEMBER` 等）は 0バイト HTTP 404 で遮断。重複メール防止・プラン上限到達ブロック・`ADMIN` による `OWNER` 変更/付与禁止・`OWNER` 自身削除禁止・最後の `OWNER` 降格/削除禁止を実装。
   - `src/app/settings/SettingsClient.tsx`：`OWNER` / `ADMIN` のみに **`ユーザー管理`** セクションを表示（`MEMBER` には完全非表示）。利用枠バッジ・上限到達バナー・メンバー追加フォーム・一覧テーブル（表示名・Googleメール・ロール切替・削除ボタン・各種ガード無効化）を実装。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い新規起動なし。
- 静的検証：`npx next typegen` / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run generate:manual`（`sig=8a159998d12c`） / `npm run build`（全67ルート）すべて PASS。
- クリーンルーム確認：`zip-import` / `accept=".zip` / 他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad`）**0件**。
- GitHub `origin/main` プッシュ（コミット `a0522b6`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `cf2bf7c5-4275-44b3-a0f2-83a84402ab6b`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00015-jw8`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `GET /`・`/pricing`・`/login`：`200`
  - 未認証 0バイト HTTP 404：`/api/settings/members`・`/api/settings/members/dummy123`・`/api/sysadmin/tenants/dummy123/users`・`/api/drawings/import`・`/projects`・`/settings`・`/no-such-path-check-t45` すべて `404`（`0 bytes`, `x-robots-tag: noindex, nofollow, noarchive`）
- ※認証後画面（図面取込ダイアログ・`/sysadmin` ユーザー追加モーダル・`/settings` ユーザー管理の `OWNER`/`ADMIN`/`MEMBER` 出し分け）のブラウザ実操作は Google OAuth が必要かつ Chrome DevTools リモートデバッグ未有効のため、本番 `https://fitcad.app` での手動確認対象。

### 変更・新規・削除ファイル一覧
- `src/lib/cad/zip-import.ts`（削除）
- `src/app/api/drawings/import/route.ts`
- `src/app/projects/ProjectsClient.tsx`
- `src/proxy.ts`
- `src/app/api/sysadmin/tenants/[tenantId]/users/route.ts`（新規）
- `src/app/sysadmin/SysadminClient.tsx`
- `src/app/api/settings/members/route.ts`（新規）
- `src/app/api/settings/members/[membershipId]/route.ts`（新規）
- `src/app/settings/SettingsClient.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


---

## 46. 公開ページ・FAQ・アプリ内説明文のクリーンアップ（不要FAQ削除、表現マイルド化、内部パス削除、`2.5D`表記統一）（2026-12-23）

### 実施概要
1. **不要FAQ削除・表現マイルド化・内部パス削除（公開ページ群・メタ情報・特商法規定値）**
   - `src/app/(public)/faq/page.tsx`：
     - 技術FAQ「重い図面で2.5D干渉チェックを実行してもサーバーに図面処理が滞留しませんか？」（`Web Worker` 説明含む）を削除。
     - `/admin`、`遮断`、`REVOKED`、`2.5D` を除去し、`管理画面`、`利用停止`、`干渉チェック` / `立体プレビュー`、`無料プラン` へ統一。
   - `src/app/(public)/page.tsx`・`src/components/PublicSiteShell.tsx`・`src/app/layout.tsx`：
     - `2D / 2.5D CAD` → `2D CAD`、`2.5D干渉チェック` → `干渉チェック` / `干渉チェック機能`、`2.5Dモデル` → `立体モデル` / `立体プレビュー`、`Web Worker` → 削除/言い換え、`即時遮断` / `遮断（REVOKED）` → `アクセス停止` / `無効化`、`無料トライアル` → `Trial（トライアル）` へ統一。
   - `src/app/(public)/terms/page.tsx`・`src/app/(public)/privacy/page.tsx`：
     - `2.5D`、`遮断（REVOKED）`、`PAST_DUE 等`、`JSON`、`/v/ 等`、`HTTPOnly`、`TLS`、`SHA-256`、`Web Worker` を一般ユーザー向けの平易な業務表現へ言い換え。
   - `src/lib/legal.ts`：
     - `DEFAULT_LEGAL_NOTICE.operatingEnvironment` を `最新の標準Web機能が有効なブラウザ環境` へ変更。
     - 本番 DB `SystemConfig.legalNoticeJson` に保存済みの旧文字列（`Canvas 2D および Web Worker が有効なブラウザ環境`）も `normalizeLegalNoticeConfig` で自動正規化するよう対応。
2. **アプリ内 UI・辞書・マニュアル自動生成の表記統一（DB Enum・API契約・内部識別子は非破壊維持）**
   - `src/i18n/dictionaries.ts`（`app.subtitle`, `lp.heroBadge`）および `src/components/MemberHeader.tsx`（`title="干渉チェック"`）：`2.5D` 除去。
   - `src/app/settings/SettingsClient.tsx`：`2.5D` → `干渉チェック` / `干渉チェックモデル`。
   - `src/app/admin/AdminClient.tsx`・`src/app/api/billing/seats/route.ts`：`遮断（REVOKED）` → `アクセス停止` / `利用停止`、`失効` / `失効済` → `無効化` / `無効済`、ステータスバッジ日本語化（`有効` / `招待中` / `利用停止`）。
   - `src/app/clash-check/ClashCheckClient.tsx`・`src/app/v/model/[token]/PublicModelViewerClient.tsx`：`2.5D` / `Web Worker` 表現を `干渉チェック` / `立体モデル` / `干渉チェック共有モデル` 等へ統一。
   - `src/app/sysadmin/SysadminClient.tsx`：`0バイト404遮断` / `HTTP 404` / `/api/external/v1/*` / `OFF（遮断中）` / `失効` / `2.5D` を業務表現へ統一（`apiKeyAction: "revoke"` 等の内部契約は維持）。
   - `scripts/generate-manual.ts`・`src/app/manual/ManualClient.tsx`：`2.5D`、`遮断`、`REVOKED`、`HTTPOnly Cookie`、内部URLパス文字列（`/settings`, `/admin`, `/device-settings`, `/login?tenant=[6桁番号]`, `/projects`, `/clash-check`, `/v/model/[token]`, `/tasks`, `/v/[token]`, `/guest`）を除去し、`src/generated/manual-data.json` を再生成（`sig=07f8bb2dff30`）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い新規起動なし。
- 全体検索確認：公開対象ファイルおよび `src/generated/manual-data.json` で `2.5D`・`遮断`・`失効`・`REVOKED`・`Web Worker`・`HTTPOnly`・`SHA-256`・`/admin`・`/sysadmin`・`/settings`・`/v/` **0件**（リポジトリ全体の残りはコード内コメントのみ）。
- 静的検証：`npx next typegen` / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run build`（全67ルート）すべて PASS。
- GitHub `origin/main` プッシュ：
  - コミット `a23b216`（公開ページ・FAQ・アプリ内文言・マニュアル一括整理）→ Cloud Build `a953bde2-5fd8-446c-a9c2-fc4f9f8afa8d` `SUCCESS`（`fitcad-00016-wst`）
  - コミット `51811d9`（`normalizeLegalNoticeConfig` で旧DB文字列 `Canvas 2D および Web Worker が有効なブラウザ環境` を正規化）→ Cloud Build `3d13bada-9573-43d9-b046-b59a9d62fbfd` `SUCCESS`
- **本番 Cloud Run リビジョン番号**：**`fitcad-00017-4n4`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/`・`/pricing`・`/faq`・`/terms`・`/privacy`・`/legal` すべて **`HTTP 200`**
  - 全6ページで `重い図面で`・`Web Worker`・`2.5D`・`遮断`・`REVOKED`・`HTTPOnly`・`SHA-256`・`/admin`・`/sysadmin`・`/settings`・`/v/` **`0件`**
  - 全6ページで `干渉チェック`・`建築現場での実務特化 2D CAD` 確認、`/legal` で `最新の標準Web機能が有効なブラウザ環境` 確認
  - `/nonexistent-check-404`：`404`（`0 bytes`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`）
- ※認証後画面（`/settings`・`/admin`・`/clash-check`・`/sysadmin`・`/manual`）の目視確認は Google OAuth 認証が必要なため、本番 `https://fitcad.app` での手動確認対象。

### 変更ファイル一覧
- `src/app/(public)/faq/page.tsx`
- `src/app/(public)/page.tsx`
- `src/app/(public)/privacy/page.tsx`
- `src/app/(public)/terms/page.tsx`
- `src/components/PublicSiteShell.tsx`
- `src/app/layout.tsx`
- `src/lib/legal.ts`
- `src/i18n/dictionaries.ts`
- `src/components/MemberHeader.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/admin/AdminClient.tsx`
- `src/app/api/billing/seats/route.ts`
- `src/app/clash-check/ClashCheckClient.tsx`
- `src/app/v/model/[token]/PublicModelViewerClient.tsx`
- `src/app/sysadmin/SysadminClient.tsx`
- `src/app/manual/ManualClient.tsx`
- `scripts/generate-manual.ts`
- `src/generated/manual-data.json`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


---

## 47. 図面取込ダイアログ遅延・初期値残りの解消、`/sysadmin` 3フォームのモーダル統一、`/settings` ユーザー管理 UI 仕上げ（2026-12-23）

### 1. `git diff` で特定した「図面取込」ダイアログ遅延・初期値残りの原因
- `777b5e7..a431c0f`（`fitcad-00013-qpm`）で `<input type="file">` が単一 `accept=".dxf,.jww"` から `accept=".zip,.dxf,.jww" multiple` へ変更され、`a0522b6`（`fitcad-00015-jw8`）で `.zip` を外したあとも **`accept=".dxf,.jww"` が残存**していた。
- これにより Windows エクスプローラー側でカスタムフィルタ（`*.dxf;*.jww`）のディレクトリ走査遅延と直前フィルタ/選択値のキャッシュ挙動が発生し得た。
- 加えて `e.target.value = ""` が `handleImportFile` 冒頭のみ（`finally` 未保証）であり、クライアント側 JS での拡張子検証も未実装だった。
- なお、`図面取込` ボタンの `onClick` は `() => fileInputRef.current?.click()` のみで、余計な状態更新・非同期処理・要素生成はなかった。

### 2. 実施内容
1. **図面取込の `accept` 属性廃止と JS 拡張子検証化（`src/app/projects/ProjectsClient.tsx`）**
   - `<input ref={fileInputRef} type="file" multiple className="hidden" onChange={handleImportFile} />` とし、`accept` 属性を完全削除。
   - `onChange` 冒頭で `/\.(dxf|jww)$/i` による拡張子判定を実施。対象外ファイルのみの場合は API 送信せず `対象外のファイル形式のためスキップしました（N件: DXF形式またはJWW形式のみ対応）` を通知し、混在時は有効ファイルのみ送信してスキップ件数と理由をまとめて通知。
   - `finally` で **`inputEl.value = ""`**・`setImportingFiles(false)`・`setImportingFileCount(0)` を必ず実行し、再選択・キャンセル後の前回値残りを防止。
   - API 側 `src/app/api/drawings/import/route.ts` の `isSupportedCadFileName` 検証は多層防御として維持。
2. **`/sysadmin` 3フォームのモーダルウィンドウ統一と中黒掃除（`src/app/sysadmin/SysadminClient.tsx`）**
   - 共通仕様：背景 `bg-black/60` 暗転・画面中央表示、`×` ボタン（`X` アイコン）・背景クリック・`Esc` キーで閉じる（送信中は誤操作防止で抑止）。
   - **上限変更モーダル（`sysadmin-quota-modal`）**：テーブル上部のインライン紫枠パネルを撤去。各行の `上限変更` ボタンから開き、タイトル **`上限設定：{テナント名}（#{6桁番号}）`** を表示。重複していた契約変更ボタンを撤去し、入力値を制御 state 化して保存成功時に自動クローズ。
   - **新規テナント作成モーダル（`sysadmin-create-tenant-modal`）**：テーブル下の常設作成フォームを撤去し、フィルタバー右側に **`新規テナント作成`** ボタンを配置。全5入力項目とエラー表示・作成中 disabled を実装。
   - **ユーザー追加モーダル（`sysadmin-add-user-modal`）**：共通モーダルシェルへ統一（`×` ボタン・`bg-black/60`・`Esc` キー対応）、上限超過時の警告・確認チェック・追加後自動展開＆再取得を維持。
   - **中黒（`・`）および生ステータス掃除**：`契約・料金変更` → **`契約変更`**（一覧ボタン・モーダルタイトル）、`案件・フォルダ・図面・モデルセット一覧取得` → `案件、フォルダ、図面、モデルセット一覧取得`、メンバー状態バッジを `有効` / `招待中` / `利用停止` へ日本語化。
3. **`/settings` ユーザー管理 UI 仕上げ（`src/app/settings/SettingsClient.tsx`）**
   - 既存の `OWNER` / `ADMIN` 限定 **`ユーザー管理`** セクションおよび `/api/settings/members`・`/api/settings/members/[membershipId]`（`MEMBER` 非表示・API 側 `membershipRole` 検証で 0バイト HTTP 404・重複メール防止・上限到達ブロック・`OWNER` 自身削除／最後の `OWNER` 降格・削除防止）を維持。
   - `memberSeatLimit` 初期値を `null` に変更し、初回取得前に上限到達バナーや追加ボタン無効化が一瞬表示されるちらつきを防止。
   - 同ファイル内の中黒（`・`）6箇所もすべて整理し、`・` を **0件** に統一。

### 3. 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 静的チェック：`ProjectsClient.tsx` の `accept=` **0件**、`SysadminClient.tsx` / `SettingsClient.tsx` の `・`・`契約・料金変更` **0件**、知財クリーンルーム（他社登録商標）**0件**。
- 静的検証・ビルド：`npx next typegen` / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run build`（全67ルート）すべて PASS。
- ビルド成果物 JS チャンク確認：`sysadmin-quota-modal` / `sysadmin-create-tenant-modal` / `sysadmin-add-user-modal` / `settings-user-management-section` / `対象外形式 ` あり、`契約・料金変更` / `accept:".dxf,.jww"` **0件**。
- GitHub `origin/main` プッシュ（コミット `6fdc2c1`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `033d1997-854e-4660-ac94-bf5070926d68`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00018-j2r`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/`・`/pricing`・`/faq`・`/login`：`200`
  - 未認証 0バイト HTTP 404：`/projects`・`/settings`・`/api/settings/members`・`/api/settings/members/dummy123`・`/api/sysadmin/tenants/dummy123/users`・`/api/drawings/import`・`/nonexistent-check-t47` すべて `404`（`0 bytes`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`）
- ※認証後画面でのファイル選択ダイアログ体感速度・`/sysadmin` 3モーダルの開閉操作・`/settings` ユーザー管理の `OWNER`/`ADMIN`/`MEMBER` 出し分け操作は Google OAuth が必要かつ Chrome リモートデバッグ未有効のため、本番 `https://fitcad.app` での手動確認対象。

### 変更ファイル一覧
- `src/app/projects/ProjectsClient.tsx`
- `src/app/sysadmin/SysadminClient.tsx`
- `src/app/settings/SettingsClient.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


---

## 48. 外部コード表示制御、および干渉チェック画面（領域切り出し）の操作性・要素分離改善（2026-12-23）

### 実施概要
1. **外部コード入力欄の表示制御（外部API連携 ON 時のみ表示・API整合）**
   - `src/lib/external-api-guard.ts`：`isExternalApiEnabledForTenant(tenant)` を追加（全体スイッチ `SystemConfig.externalApiEnabled === true` かつ `tenant.apiEnabled === true` のときのみ `true`）。
   - `src/app/projects/page.tsx`・`src/app/api/projects/route.ts`：サーバー側および `GET /api/projects` で `externalApiEnabled` を返却し、`POST /api/projects` では OFF 時の非空 `externalCode` を HTTP 400 で拒否。
   - `src/app/api/projects/[projectId]/route.ts`：`PATCH` でも OFF 時の非空 `externalCode` を HTTP 400 で拒否し、未指定・空は変更しないよう保護。
   - `src/app/projects/ProjectsClient.tsx`：`effectiveExternalApiEnabled === true` 時のみ `外部コード（任意）` 入力欄・注記（`data-testid="project-external-code-field"`）を表示し、POST/PATCH ボディでも ON 時のみ送信。注記内 `名称・メンバー変更` → `名称やメンバーの変更`、およびロック案内文・同期バナーの `プロジェクト名・参加メンバー・権限` → `プロジェクト名、参加メンバー、権限` へ修正して中黒（`・`）を排除。
2. **干渉チェック画面（ステップ1 領域切り出し）の `移動` モード追加**
   - `src/components/DrawingViewExtractorModal.tsx`：ツールバー先頭に **`移動`** ボタン（`extractor-tool-pan`、`Hand` アイコン）を追加。既存ビューあり時は `pan` を初期モードとし、左ドラッグで図面パン・`grab` / `grabbing` カーソル切替・選択モードの明瞭ハイライト（`ring-1 ring-white/80`）・`Space`＋ドラッグ／右ドラッグ／中ボタンドラッグ併用に対応。左下ガイド文言をモード別に動的切替。
3. **「新規作成」と「選択中ビューの編集」の導線分離**
   - `切り出しビュー一覧` ヘッダーに **`+ 新規切り出し`** ボタン（`extractor-list-new-btn`）を配置。
   - ステップ1 右パネルは `toolMode === "crop_new"`（または未選択時）のみ **新規切り出しの作成設定**（`extractor-new-view-panel`）を表示し、それ以外は **`選択中ビューの編集`**（`extractor-edit-view-panel`）のみに集中する構成へ分離。既存ビュー選択時・新規矩形切り出し完了時は自動で `pan` モードへ戻り編集パネルを開く。
4. **寸法線・通り芯と設計実線の分離＆3Dプレビューラベル重なり対策**
   - `src/lib/cad/jww-dxf.ts`：`CDataSunpou` 由来の寸法線・補助線 ID を `jww-dim-` プレフィックスで識別可能化（既存取込済みデータは水色系RGB＋レイヤー名ヒューリスティックで判定）。
   - `src/lib/cad/drawing-views.ts`：`DrawingViewEntityFilter`（既定：`設計実線 ON` / `破線・点線 ON` / `寸法線 OFF` / `通り芯 OFF` / `excludedLayerIds: []`）、`classifyEntityForExtraction`、`normalizeEntityFilter` を実装。`extractCroppedSegmentsAndCircles` がカテゴリ別件数（`counts`）とレイヤー別件数（`layerCounts`）を返し、フィルタ適用後の要素のみ抽出。
   - `src/lib/cad/model-25d.ts`：`drawingViews` 合成時に `view.entityFilter` を適用し、通常パスでも主設計図形がある場合は寸法線・通り芯を自動除外。
   - `src/components/DrawingViewExtractorModal.tsx`：`選択中ビューの編集` 内に **`抽出要素フィルタ`**（`extractor-entity-filter`：4チェックボックス＋件数＋`既定除外`バッジ＋2レイヤー以上時のレイヤー別切替チップ）を追加し、3Dプレビューヘッダーに **`ラベル: ON / OFF`** 切替（`extractor-toggle-3d-labels`）を追加。
   - `src/lib/cad/model-viewer-3d.ts`・`src/components/ModelViewer3DCanvas.tsx`：垂直面ヘッダー／基準点ラベルをピル背景付き・重複アンカー統合・2D衝突回避オフセット（引き出し線付き）へ刷新し、`showViewLabels` で ON/OFF 切替可能化。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`verify-entity-filter.ts`）：`[unit-check] OK {"design":1,"dimension":4,"gridAxis":3,"dashed":1,"excludedByLayer":0}`（既定除外・個別ON・レイヤー除外すべて PASS）。
- 静的検証・ビルド：`npx next typegen` / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run build`（全67ルート）すべて PASS。
- クリーンルーム・中黒チェック：`DrawingViewExtractorModal.tsx` の `・` **0件**、`ProjectsClient.tsx` の `名称・メンバー変更`・`プロジェクト名・参加メンバー` **0件**、他社登録商標 **0件**。
- ビルド成果物 JS チャンク確認：`extractor-tool-pan` / `extractor-list-new-btn` / `extractor-entity-filter` / `extractor-toggle-3d-labels` / `project-external-code-field` あり、`名称・メンバー変更` / `プロジェクト名・参加メンバー` **0件**。
- GitHub `origin/main` プッシュ（コミット `7e144c7`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `844221a3-39e4-412d-9d7f-497c752eb9a7`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00019-b6n`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/`・`/pricing`・`/faq`・`/login`：`200`
  - 未認証 0バイト HTTP 404：`/projects`・`/clash-check`・`/api/projects`・`/nonexistent-check-t48` すべて `404`（`0 bytes`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`）
- ※認証後画面での外部コード非表示・移動モード左ドラッグ・新規／編集パネル切替・要素フィルタON/OFF・3Dラベル回避の目視操作は Google OAuth が必要かつ Chrome リモートデバッグ未有効のため、本番 `https://fitcad.app` での手動確認対象。

### 変更ファイル一覧
- `src/lib/external-api-guard.ts`
- `src/app/projects/page.tsx`
- `src/app/api/projects/route.ts`
- `src/app/api/projects/[projectId]/route.ts`
- `src/app/projects/ProjectsClient.tsx`
- `src/lib/cad/jww-dxf.ts`
- `src/lib/cad/drawing-views.ts`
- `src/lib/cad/model-25d.ts`
- `src/lib/cad/model-viewer-3d.ts`
- `src/components/ModelViewer3DCanvas.tsx`
- `src/components/DrawingViewExtractorModal.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


---

## 49. 干渉チェック「モデル前配置（展開図UI）」と通り芯 D&D 接続・整合性チェックの実装（2026-12-23）

### 実施概要
1. **データ型拡張と非破壊永続化（`src/lib/cad/drawing-views.ts`・DBマイグレーション不要）**
   - `PreModelSlotId`（`center` / `top` / `bottom` / `left` / `right` / `top_right`）および `PreModelGridConnection` を追加し、`DrawingViewDefinition` の `layoutSlot` / `gridConnections` を `normalizeDrawingViews` で安全に検証・往復保持。
2. **通り芯分離抽出・自動スロット配置・スパン整合性エンジン（`src/lib/cad/premodel-layout.ts` 新規）**
   - `extractPreModelViewGeometry`：寸法線（`dimension`）とテキスト・注記（`annotation`）を常に除外し、設計実線（白／オレンジ）と通り芯（一点鎖線シアン、同一直線フラグメント統合＋`GridAxisEntity.label` または `X1/Y1` 自動採番、明示通り芯0本時は長大基準線フォールバック）へ分離抽出。
   - `autoAssignPreModelSlots`：未割り当てビューを `center`（平面図）→ `top_right`（第2平面／伏図）→ `top` / `bottom` / `left` / `right`（断面／立面図）へ自動配置。
   - `evaluatePreModelAlignment`：同一ペアに2本以上の通り芯が接続された際、通り芯間隔比から **自動表示縮尺比（`autoDisplayScaleRatio`）** と **推奨縮尺分母（`recommendedScaleDenominator`）** を算出し、実寸スパン誤差（`±20mm` かつ `1.5%`）および3本以上接続時の内部比率誤差（`2%`）を判定して `ok`（緑）／`mismatch`（赤・ズレ量 `mm` または `比率不一致`）を返却。
   - `applyRecommendedAlignmentToViews`：ワンクリックで推奨縮尺係数と基準点アンカーをビュー定義へ反映。
3. **展開図 UI と通り芯 D&D / 2クリック接続キャンバス（`src/components/PreModelLayoutCanvas.tsx` 新規）**
   - 6スロット展開レイアウト（中央：平面図、上下左右：断面／立面図、右上：伏図）と各スロットの割り当てドロップダウン、未割り当て時の破線枠＋プレースホルダー表示。
   - **D&D 接続＋2クリック接続併用**：ドラッグ中は他ビューの通り芯候補をハイライト表示しドロップで確定、クリックのみでも始点→終点の2クリック接続が可能（`Esc` でキャンセル、接続線／中央ピルクリックまたは右クリックで個別解除、`接続全解除` 対応）。
   - **自動縮尺補正と不一致可視化**：2本以上接続時は基準ビュー（`center`）との通り芯間隔比に応じて相手ビューの表示サイズを自動調整。整合 OK は緑、不一致は赤線＋ズレ量ピル表示、左上サマリーパネルから **`縮尺を自動補正`** をワンクリック実行可能。
4. **モード切替統合（`DrawingViewExtractorModal.tsx`・`ClashCheckClient.tsx`）**
   - `DrawingViewExtractorModal.tsx` 上部バーに **`切り出し`** / **`モデル前配置`** / **`3Dモデル`** 切替を追加し、編集パネルにも `モデル前配置スロット` 選択欄を追加。
   - `ClashCheckClient.tsx` ツールバーにも **`モデル前配置`**（`clash-mode-premodel`）／ **`3Dモデル`**（`clash-mode-3d`）切替を追加し、対象図面の切替・保存・即座の3Dモデル再合成に対応。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`verify-premodel-layout.ts`）：`[premodel-unit-check] OK`（スロット自動配置・寸法/テキスト除外・1本時 `single`・2本縮尺ズレ `mismatch`（`+6000mm`, `autoDisplayScaleRatio=0.5`, 推奨 `1/50`）・`applyRecommendedAlignmentToViews` 後の `ok`・`normalizeDrawingViews` 往復保持・3本接続時の `比率不一致` 検出すべて PASS）。
- 静的検証・ビルド：`npx next typegen` / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件含む全通過） / `npm run build`（全67ルート）すべて PASS。
- 中黒・クリーンルームチェック：`PreModelLayoutCanvas.tsx` / `DrawingViewExtractorModal.tsx` / `ClashCheckClient.tsx` で `・`・他社登録商標 **0件**。
- ビルド成果物 JS チャンク確認：`extractor-mode-premodel` / `extractor-mode-3d` / `clash-mode-premodel` / `clash-mode-3d` / `premodel-auto-assign-btn` / `モデル前配置` / `3Dモデル` / `自動スロット配置` / `縮尺を自動補正` すべて含有確認。
- GitHub `origin/main` プッシュ（コミット `43f91de`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `88852e18-b39d-46a1-a97a-991df685706b`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00020-q5f`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/`・`/pricing`・`/faq`・`/login`：`200`
  - 未認証 0バイト HTTP 404：`/clash-check`・`/projects`・`/nonexistent-check-t49` すべて `404`（`0 bytes`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`）
- ※認証後画面での `モデル前配置` / `3Dモデル` 切替・通り芯 D&D（および2クリック）接続・2本以上接続時の自動縮尺と赤色ズレ表示の目視操作は Google OAuth が必要かつ Chrome リモートデバッグ未有効のため、本番 `https://fitcad.app` での手動確認対象。

### 変更・新規作成ファイル一覧
- `src/lib/cad/drawing-views.ts`
- `src/lib/cad/premodel-layout.ts`（新規）
- `src/components/PreModelLayoutCanvas.tsx`（新規）
- `src/components/DrawingViewExtractorModal.tsx`
- `src/app/clash-check/ClashCheckClient.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

## 50. 3D化時の非構造記号の自動除外と1クリック同属性切替（半自動フィルタ）の実装（2026-12-23）

### 実施概要
1. **色やハッチングに依存しない非構造要素の自動除外5ルール（`src/lib/cad/drawing-views.ts`・DBマイグレーション不要）**
   - `ExtractedEntityCategory` に `"sheetFrame"` / `"symbolBox"` / `"crossDiag"` を追加し、`DrawingViewEntityFilter` に `includeSheetFrame` / `includeSymbolBoxes` / `includeCrossDiags`（いずれも既定 `false`）および `excludedColors` / `excludedLineStyles` を追加（`normalizeEntityFilter` / `normalizeDrawingViews` で安全に検証・往復保持）。
   - `analyzeNonStructuralEntities`（`CadDocument` 単位で `WeakMap` キャッシュ）に以下の5ルールを実装：
     1. **図面枠（外周フレーム）** (`sheetFrame`)：図面外接矩形に近く用紙サイズ比率（`1.18〜1.68`）の外周矩形枠および外周長辺線分。
     2. **表題欄・凡例（欄外ブロック）** (`sheetFrame`)：縦横2本以上の通り芯交差範囲＋余白の外側にある図形群。
     3. **記号枠と内部仕切り線** (`symbolBox`)：テキストを含む小円・小矩形（`rect` / 4点閉 `polyline` / 直交4 `line` 再構成）・長丸カプセル（半円弧2＋平行線2）およびその内部仕切り線。
     4. **四角内の対角線（×印）** (`crossDiag`)：閉じた直交四角形の対角線と一致する斜め線ペア（外枠自体は構造要素として保持）。
     5. **断面指示記号** (`symbolBox`)：短い英字ラベル（`/^[A-Z](')?$/`）近傍の短い L字線／矢印線ペア。
   - `getEntityEffectiveAttributes`・`LINE_STYLE_LABELS`・`classifyEntityWithContext`・`findNearestEntityAtPoint` をエクスポート。
   - `extractCroppedSegmentsAndCircles` で新3カテゴリおよび属性除外（色・線種・レイヤー）を適用し、`excludedEntityIds: Set<string>` と `counts.sheetFrame` / `symbolBox` / `crossDiag` / `excludedByAttribute` を返却。
2. **フォールバック3D経路とモデル前配置への連携（`src/lib/cad/model-25d.ts`・`src/lib/cad/premodel-layout.ts`）**
   - `model-25d.ts` の非ビュー経路（`build25DScene`）でも主要設計図形が存在する場合は `sheetFrame` / `symbolBox` / `crossDiag` を自動除外。
   - `premodel-layout.ts` の `PreModelSegment` / `PreModelCircle` に `entityId` / `color` / `lineStyle` / `layerId` / `layerName` / `category` / `excluded` を追加し、非構造要素・属性除外要素を `excluded: true` として保持（通り芯フォールバック候補からは除外）。
3. **1クリック同属性切替（半自動フィルタ UI）（`src/components/DrawingViewExtractorModal.tsx`・`src/components/PreModelLayoutCanvas.tsx`）**
   - **`DrawingViewExtractorModal.tsx`**：
     - 除外対象を `displayCadData` で薄グレー（`#334155`）に減光表示し、選択中線分をマゼンタ（`#f472b6`）でハイライト。
     - `移動` モードでの短クリックで `findNearestEntityAtPoint` を呼び出し、**`extractor-attr-popover`** を表示（色スウォッチ/Hex・レイヤー名・線種・カテゴリ＋ **`同じ色を一括除外 / 採用`** (`attr-toggle-color`)・**`同じレイヤーを一括除外 / 採用`** (`attr-toggle-layer`)・**`同じ線種を一括除外 / 採用`** (`attr-toggle-style`)）。
     - `抽出要素フィルタ` に **`図面枠 / 欄外`** (`filter-toggle-sheetFrame`)・**`符号枠 / 記号`** (`filter-toggle-symbolBox`)・**`対角線（×）`** (`filter-toggle-crossDiag`) の既定 OFF チェックボックス（`既定除外` バッジ＋件数）および除外中属性チップ＋ `属性除外をクリア` を追加。
   - **`PreModelLayoutCanvas.tsx`**：
     - `excluded: true` の設計線分を薄グレー破線（`#475569`, opacity `0.22`, `2 3`）で表示し、設計線分／円のクリックで上部にコンパクトな **`premodel-attr-bar`** を開いて同色・同レイヤー・同線種の一括除外／採用を即時切替可能化。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`verify-nonstructural-filter.ts`）：`ALL_NONSTRUCTURAL_FILTER_TESTS_PASSED`（`sheetFrame: 3`, `symbolBox: 11`, `crossDiag: 2`, `design: 5`, `gridAxis: 4`, `dashed: 1`、個別 ON 復元・色/線種/レイヤー属性除外・`findNearestEntityAtPoint`・`extractPreModelViewGeometry` `excluded` 付与・`normalizeDrawingViews` 往復保持すべて PASS）。
- 静的検証・ビルド：`npx next typegen` / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件 22,564図形含む全通過） / `npm run build`（全67ルート）すべて PASS。
- ビルド成果物 JS チャンク確認（`2wj_t0u4tek5w.js`）：`extractor-attr-popover` / `attr-toggle-color` / `attr-toggle-layer` / `attr-toggle-style` / `filter-toggle-sheetFrame` / `filter-toggle-symbolBox` / `filter-toggle-crossDiag` / `premodel-attr-bar` / `同じ色を一括除外` の全9トークン含有を確認。
- GitHub `origin/main` プッシュ（コミット `d334998`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `f686f8e2-aceb-499b-a999-a020600873dd`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00021-npl`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`, `55432 bytes`)・`/pricing` (`200`, `57416 bytes`)・`/faq` (`200`, `30639 bytes`)・`/login` (`200`, `9140 bytes`)
  - 未認証 0バイト HTTP 404：`/clash-check`・`/projects`・`/nonexistent-check-t50` すべて `status=404`, `bytes=0`, `Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`（`set-cookie` / `x-powered-by` 非付与、Google Frontend 付与の `content-type: text/html` は既存リビジョンと同様）
- ※認証後画面での自動除外プレビューおよび1クリック同属性切替ポップオーバーの目視確認は Google OAuth が必要なため、本番 `https://fitcad.app` での確認対象。

### 変更ファイル一覧
- `src/lib/cad/drawing-views.ts`
- `src/lib/cad/model-25d.ts`
- `src/lib/cad/premodel-layout.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `src/components/PreModelLayoutCanvas.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

## 51. 「モデルパーツ」切り出し（拡大クリーンアップ・個別除外）と自由配置キャンバスの実装（2026-12-23）

### 実施概要
1. **データモデル拡張とレイアウトエンジン更新（DBマイグレーション不要）**
   - **`src/lib/cad/drawing-views.ts`**：
     - `CanvasPosition`（`{ x: number; y: number; order?: number }`）を追加し、`DrawingViewDefinition` に `excludedEntityIds?: string[]` および `canvasPosition?: CanvasPosition | null` を追加（`normalizeDrawingViews` で検証・重複排除・往復保持、既存 `layoutSlot` / `gridConnections` / `entityFilter` は後方互換維持）。
     - `ExtractionCategoryCounts` に `excludedManually` を追加、`extractCroppedSegmentsAndCircles` に `excludedEntityIds` オプションを追加して手動除外要素を出力から完全除去。
     - 範囲囲み選択用の `findEntitiesInWorldRect(cadData, rect, cropBounds?)` を追加。
   - **`src/lib/cad/model-25d.ts`**：`build25DScene` 内の `extractCroppedSegmentsAndCircles` 呼び出しに `excludedEntityIds: view.excludedEntityIds` を渡し、手動除外要素を3Dモデルからも除外。
   - **`src/lib/cad/premodel-layout.ts`**：
     - 自由配置キャンバス定数（`PREMODEL_VB_W=1200`, `PREMODEL_VB_H=760`, `PART_PLAN_W/H`, `PART_OTHER_W/H`, `PART_HEADER_H`）とヘルパー（`getPartCardDimensions`, `getLegacySlotCanvasPosition`, `resolvePartCanvasPosition`, `autoArrangePartsOnCanvas`, `computeSnapGuides`）を追加。
     - `extractPreModelViewGeometry` で `excludedEntityIds` に含まれる要素を完全に非表示化。
     - `evaluatePreModelAlignment` の基準ビュー選定を `layoutSlot === "center"` → 中央付近の配置済み `plan` パーツ → 任意の `plan` パーツ の順に更新し、固定スロットなしでも通り芯整合判定・自動縮尺調整が機能するよう対応。
2. **パーツ切り出し：拡大クリーンアップと個別／範囲除外（`src/components/DrawingViewExtractorModal.tsx`）**
   - 用語を **`モデルパーツ`**（`モデルパーツ作成` / `モデルパーツ一覧` / `パーツを切り出す` / `パーツを保存` / `パーツ名`）に統一し、`モデル前配置スロット` プルダウンを廃止して `配置済み` / `未配置` バッジ＋ `配置解除` ボタンに変更。
   - 矩形切り出し完了後に自動で **`拡大クリーンアップ`** モードへ移行し、切り出し領域だけを画面いっぱいにフィット表示。手動除外済み要素は完全非表示、他要素は自動減光表示。
   - `cleanup-toolbar`（`選択 / 範囲除外` / `除外 (N)` / `元に戻す` / `除外一覧から復元 (N)`）を追加し、1クリック選択（`Shift` 追加選択）＋ドラッグ囲み範囲選択、`Delete` / `Backspace` 除外、`Ctrl+Z` Undo、`Esc` 解除、ポップオーバー内の `この要素を個別除外 (Delete)`、および個別／全件の `除外一覧から復元` ドロワーを実装。
3. **モデル前配置：全図面横断の左ペイン「モデルパーツ」一覧と自由配置キャンバス（`src/components/PreModelLayoutCanvas.tsx`・`src/app/clash-check/ClashCheckClient.tsx`）**
   - 従来の固定6スロットを廃止し、**`モデルパーツ` 左ペイン（`premodel-parts-sidebar`）** にモデルセット内の全図面から作成したパーツをミニ SVG サムネイル・`配置済み` / `未配置` バッジ付きカードで横断表示（`パーツを切り出す`・クリックで拡大クリーンアップ編集・クイック配置／解除・HTML5 D&D 対応）。
   - 中央の **`自由配置キャンバス`（`premodel-free-canvas`）** 上へ D&D で任意の位置にドロップ可能、配置後もヘッダードラッグで自由移動（下に2個・横に3個並べる等に対応）。他パーツのエッジ／中心およびキャンバス中央十字ガイドに近づけたときだけ補助スナップガイド線（`premodel-snap-guide`）を表示（強制配置なし）。
   - 背景に薄い十字ガイドと「中央に平面図を置くと分かりやすいです」を表示。`自動整列`（`premodel-auto-arrange-btn`）、`×` / 右クリックによる `未配置` 戻し、`保存`（全図面並列保存）、通り芯の D&D / 2クリック接続・赤色ズレ表示・`縮尺を自動補正`・`premodel-attr-bar` 1クリック同属性切替を維持。
   - `ClashCheckClient.tsx` の `モデル前配置` モードを全幅表示（`対象図面` 絞り込みバー廃止）に変更し、ボタン表記を `パーツを切り出す` / `モデルパーツ (N)` に統一。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`verify-model-parts-canvas.ts`）：`ALL_MODEL_PARTS_CANVAS_TESTS_PASSED`（`findEntitiesInWorldRect` 範囲選択、`excludedEntityIds` 除外と復元、`extractPreModelViewGeometry` 完全除外、`normalizeDrawingViews` 往復保持、旧 `layoutSlot` フォールバック、`autoArrangePartsOnCanvas`、`computeSnapGuides`、`layoutSlot` なし自由配置パーツ間の通り芯ズレ検出・`縮尺を自動補正` すべて PASS）。
- 静的検証・ビルド：`npx next typegen` / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件 22,564図形含む全通過） / `npm run build`（全67ルート）すべて PASS。
  - ※React Compiler ESLint（`react-hooks/preserve-manual-memoization`）による `PreModelLayoutCanvas.tsx` の `useCallback` 依存配列5箇所の指摘を修正後に全通過。
- ビルド成果物 JS チャンク確認（`27_xn0ktve2pi.js`）：`モデルパーツ` / `パーツを切り出す` / `cleanup-toolbar` / `cleanup-tool-select` / `cleanup-exclude-selected-btn` / `cleanup-undo-btn` / `cleanup-restore-panel-btn` / `premodel-parts-sidebar` / `premodel-free-canvas` / `premodel-auto-arrange-btn` / `中央に平面図を置くと分かりやすいです` の全11トークン含有確認。
- 中黒・クリーンルームチェック：UI ラベル・見出し・ボタンで不要な `・` および他社登録商標 **0件**。
- GitHub `origin/main` プッシュ（コミット `25c336d`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `a6a059a4-ea6d-4538-be45-bf9f0ef9b3b9`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00022-j46`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`, `55432 bytes`)・`/pricing` (`200`, `57416 bytes`)・`/faq` (`200`, `30639 bytes`)・`/login` (`200`, `9140 bytes`)
  - 未認証 0バイト HTTP 404：`/clash-check`・`/projects`・`/nonexistent-check-t51` すべて `status=404`, `bytes=0`, `Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`（`set-cookie` / `x-powered-by` 非付与）
- ※認証後画面での拡大クリーンアップ（個別／範囲除外・Undo・復元）および自由配置キャンバス D&D / スナップガイドの操作確認は Google OAuth ログインが必要なため、本番 `https://fitcad.app` での確認対象。

### 変更ファイル一覧
- `src/lib/cad/drawing-views.ts`
- `src/lib/cad/model-25d.ts`
- `src/lib/cad/premodel-layout.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `src/components/PreModelLayoutCanvas.tsx`
- `src/app/clash-check/ClashCheckClient.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

## 52. モデルパーツ編集画面の3ペイン再構成（実線・通り芯2タブ／ハッチング自動除外／寸法・基準点廃止）（2026-12-24）

### 実施概要
1. **ハッチング自動除外・通り芯編集メタデータ拡張（DBマイグレーション不要）**
   - **`src/lib/cad/drawing-views.ts`**：
     - `ExtractedEntityCategory` に `"hatching"`、`DrawingViewEntityFilter` に `includeHatching`（既定 `false`）、`ExtractionCategoryCounts` に `hatching`、`ModelPartStatus`（`"cropping" | "selecting" | "done"`）を追加。
     - `DrawingViewDefinition` に `gridLabels?: Record<string, string>` / `gridExcludedIds?: string[]` / `promotedGridEntityIds?: string[]` / `partStatus?: ModelPartStatus` を追加し、`normalizeDrawingViews` で検証・往復保持。
     - `classifyEntityForExtraction` にハッチングレイヤー判定（`/ハッチ|斜線|網掛|塗り|hatch|pattern|shade|fill/i`）を追加し、`analyzeNonStructuralEntities` に Rule 6（等間隔に並ぶ4本以上の平行斜線群を幾何検出して `hatchingIds` へ登録）を実装。
     - `extractCroppedSegmentsAndCircles` でハッチングを既定除外（`includeHatching: true` で手動復元可）し、`promotedGridEntityIds` で通り芯に昇格した線を設計実線から分離。
   - **`src/lib/cad/model-25d.ts`**：`build25DScene` の非ビューフォールバック経路でも `hatching` を除外し、ビュー経路へ `promotedGridEntityIds` を伝播。
   - **`src/lib/cad/premodel-layout.ts`**：
     - `extractPreModelViewGeometry` で `hatching` を設計実線・通り芯の両方から除外し、`promotedGridEntityIds` / `gridExcludedIds` / `gridLabels` を反映。
     - `ViewPairAlignment` に `inconsistentDrawing: boolean` を追加。3本以上の通り芯接続で内部スパン比率が合わない場合は **`図面不整合（通り芯スパン不一致）`** を返し、2本以上の均一縮尺差は通り芯スパン比から自動算出（`calibrationMode: "scale"`）。
2. **モデルパーツ編集画面の3ペイン再構成（`src/components/DrawingViewExtractorModal.tsx`）**
   - **左ペイン（`extractor-left-parts-pane`, `w-[268px]`）**：`モデルパーツ` 一覧を常設カード形式へ移動（パーツ名、元図面名、種別、区分、作業ステータス `範囲指定中` / `選別中` / `完了`、配置状態、有効な設計実線本数、通り芯本数とラベル概要）。インライン編集を廃止し、**`編集`** ボタンから中央モーダル（`part-meta-edit-modal`）を開いて編集可能に。上部に **`+ パーツを追加`**（`extractor-add-part-btn`）を配置。
   - **中央ペイン（`extractor-center-canvas-pane`）**：**`2点計測`・`基準点指定`・`ステップ1/2/3`・`寸法線フィルタ` を完全撤去**。右ペインのタブ選択に連動し、`設計実線` タブでは設計線のみ鮮明表示、`通り芯` タブでは通り芯とラベルのみシアン鮮明表示し他要素は薄グレー減光表示。1クリック選択／範囲囲み除外（`Delete` / `Backspace`）・`Ctrl+Z` Undo・`除外一覧から復元` ドロワーを完備。
   - **右ペイン（`extractor-right-ops-pane`, `w-[264px]`）**：幅を縮小し **`設計実線`** / **`通り芯`** の2タブに集約。
     - `設計実線` タブ：実線・破線・ハッチング（既定除外）・図面枠・符号枠・対角線の切替、属性除外チップ、レイヤー切替。
     - `通り芯` タブ：候補一覧（縦/横/斜バッジ、ラベル入力、除外ボタン、復元）、キャンバスクリックによる通り芯の採用／除外、`通り芯を確定（パーツ完了）` ボタン。
3. **通り芯スパン自動縮尺＆図面不整合警告（`src/components/PreModelLayoutCanvas.tsx`）**
   - 2本目以降の通り芯接続時に、スパン比が均一な縮尺差であれば自動で `applyRecommendedAlignmentToViews` を適用し、3本目以降で比率不一致が残る場合は赤色警告バナー **`図面不整合（通り芯スパン不一致）`** を明示。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`verify-3pane-hatching-grid.ts`）：`ALL_3PANE_HATCHING_GRID_TESTS_PASSED`（平行斜線6本＋ハッチレイヤー1本＝計7本の自動除外と復元、手動昇格通り芯の分離と `X1A` カスタムラベル適用、`normalizeDrawingViews` 往復保持、2本スパン比による `1/50` 自動算出、3本スパン不一致時の `inconsistentDrawing: true` と `図面不整合（通り芯スパン不一致 最大 +10000mm）` 検出すべて PASS）。
- 静的検証・ビルド：`npx next typegen` / `npm run verify:i18n`（9言語 54キー） / `npx tsc --noEmit` / `npm run lint`（エラー0・警告0） / `npm run verify:jww`（公式サンプル15件 22,564図形含む全通過） / `npm run build`（全67ルート）すべて PASS。
- ビルド成果物 JS チャンク確認（`11ex24hd9k3mt.js`）：`extractor-left-parts-pane` / `extractor-center-canvas-pane` / `extractor-right-ops-pane` / `extractor-tab-design` / `extractor-tab-grid` / `extractor-add-part-btn` / `part-meta-edit-modal` / `filter-toggle-hatching` / `図面不整合（通り芯スパン不一致）` 全9トークン含有確認、`2点計測`・`基準点指定` は抽出モーダルチャンクから完全除去済み。
- 中黒・クリーンルームチェック：UI ラベル・見出し・ボタンで不要な `・` および他社登録商標 **0件**。
- GitHub `origin/main` プッシュ（コミット `88e11a0`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `8effcf71-71fc-43f9-8876-75c1531da6fe`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00023-65l`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`, `55432 bytes`)・`/pricing` (`200`, `57416 bytes`)・`/faq` (`200`, `30639 bytes`)・`/login` (`200`, `9140 bytes`)
  - 未認証 0バイト HTTP 404：`/clash-check`・`/projects`・`/nonexistent-check-t52` すべて `status=404`, `bytes=0`, `Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`（`set-cookie` / `x-powered-by` 非付与）
- ※認証後画面での3ペイン操作・タブ連動ハイライト・メタ編集モーダル・通り芯スパン自動縮尺／不整合警告の目視確認は Google OAuth ログインが必要なため、本番 `https://fitcad.app` での確認対象。

### 変更ファイル一覧
- `src/lib/cad/drawing-views.ts`
- `src/lib/cad/model-25d.ts`
- `src/lib/cad/premodel-layout.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `src/components/PreModelLayoutCanvas.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 53. 除外表示の統一・ポップオーバーのホバープレビュー・文字と数字の3状態トグル実装（2026-12-24）

### 実施概要
1. **除外表示・ポップオーバー・文字と数字トグル（`src/components/DrawingViewExtractorModal.tsx`）**
   - **除外表示の統一（既定完全非表示）**：`個別除外`（`excludedEntityIds`）と同属性の一括除外（色 / レイヤー / 線種 / 自動除外カテゴリ）を `exclusionReasonMap` に統合し、既定ではキャンバス上から非表示化。ツールバーの **`除外済みを薄く表示`** トグル（`toggle-show-excluded`、既定 OFF）を ON にした場合のみ薄いグレー（`rgba(148, 163, 184, 0.22)`）でゴースト表示し、クリック復元を可能に。
   - **暗背景色反転対策**：`resolveEntityDisplayColor`（`src/lib/cad/geometry.ts`）が低輝度6桁 hex カラーを暗背景上で白系（`#f1f5f9`）へ反転するため、ゴースト除外線（`rgba(148, 163, 184, 0.22)`）、`通り芯` タブの非通り芯参照線（`rgba(148, 163, 184, 0.28)`）、`薄く` 表示の文字・数字（`rgba(148, 163, 184, 0.34)`）に `rgba(...)` を採用して確実に減光描画するよう統一。
   - **ポップオーバーの状態明示・ホバープレビュー・文言統一（`extractor-attr-popover`）**：
     - 上部に `popover-entity-status`（`状態：有効` / `状態：除外中（理由：...）`）を表示。
     - `同じ色を除外` / `色を有効に戻す`、`同じレイヤーを除外` / `レイヤーを有効に戻す`、`同じ線種を除外` / `線種を有効に戻す` に文言を統一し、該当件数を併記。
     - 各ボタンへのホバー（`onMouseEnter` / `onMouseLeave`）で、切り出し範囲内の同一属性要素（非表示の除外済み要素を含む）をピンク（`#ec4899`）で事前プレビュー表示。
     - `cleanup-popover-restore-one`（`個別除外を復元`）および `cleanup-popover-exclude-one`（`この要素を個別除外 (Delete)`）を備え、選択確定・閉じ操作時にホバープレビューを解除。
   - **`文字と数字` 3状態トグル（`toggle-text-display-mode`）**：線分と独立した `はっきり` / `薄く`（初期値） / `消す` の3状態トグル（表示形式：`文字と数字：薄く`）をツールバーに追加。`通り芯` タブのラベル表示は鮮明表示を維持。
2. **モデル前配置キャンバスでの状態表示・ホバープレビュー連動（`src/components/PreModelLayoutCanvas.tsx`）**
   - `premodel-attr-bar` に `premodel-attr-status`（`状態：有効` / `状態：除外中（理由：...）`）を追加し、属性切替ボタンの文言を `同じ色を除外` / `色を有効に戻す`、`同じレイヤーを除外` / `レイヤーを有効に戻す`、`同じ線種を除外` / `線種を有効に戻す` に統一。
   - ホバー時に一致する SVG 設計線分および円を `#ec4899`（`strokeWidth: 2.6`, `strokeOpacity: 1`, 実線）で強調プレビュー。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 中黒・クリーンルーム商標チェック（`DrawingViewExtractorModal.tsx`, `PreModelLayoutCanvas.tsx`）：`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win` / `・` **0件**。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（0エラー / 1警告：`DrawingViewExtractorModal.tsx:518:6` `react-hooks/exhaustive-deps`）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564図形同期 OK、拒否0件、巨大円0件）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- ビルド成果物 JS チャンク確認（`.next/static/chunks/*.js`）：`toggle-show-excluded` / `除外済みを薄く表示` / `toggle-text-display-mode` / `文字と数字` / `popover-entity-status` / `同じ色を除外` / `色を有効に戻す` / `同じレイヤーを除外` / `レイヤーを有効に戻す` / `premodel-attr-status` の全10トークン含有確認（`True`）。
- GitHub `origin/main` プッシュ（コミット `9c7e27d`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `966dfc3b-0ba3-4fd5-bbe5-04d82424a91f`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00024-75m`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`, `55432 bytes`)・`/pricing` (`200`, `57416 bytes`)・`/faq` (`200`, `30639 bytes`)・`/login` (`200`, `9140 bytes`)
  - 未認証 0バイト HTTP 404：`/clash-check`・`/projects`・`/nonexistent-check-t53` すべて `status=404`, `bytes=0`, `Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`（`set-cookie` / `x-powered-by` 非付与）
- ※認証後画面での `除外済みを薄く表示`・ポップオーバー状態表示とホバープレビュー・`文字と数字` 3状態トグルの目視確認は Google OAuth ログインが必要なため、本番 `https://fitcad.app` での確認対象。

### 変更ファイル一覧
- `src/components/DrawingViewExtractorModal.tsx`
- `src/components/PreModelLayoutCanvas.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 54. 3階層ナビゲーション化（干渉チェック＝モデル一覧 → モデル作成 → モデルパーツ作成）・3D視覚ルール（赤・青・非直交注記）・ESLint警告解消（2026-12-24）

### 実施概要
1. **ESLint 警告解消（`src/components/DrawingViewExtractorModal.tsx`）**
   - `displayCadData` の `useMemo` 直前に `const sourceCadData = drawing.cadData;` を抽出し、メモ内部・依存配列ともに `sourceCadData` へ統一して `react-hooks/exhaustive-deps` 警告を解消（`npm run lint` **0エラー・0警告** 達成）。
2. **モデル紐づけ図面・集計ヘルパーおよび API 拡張（DB マイグレーション不要）**
   - **`src/lib/model-set-helper.ts`**：`resolveLinkedDrawingIds`（重複除去・有効ID検証・順序保持）、`reconcileExcludedDrawingIds`（解除済み図面の除外リスト自動整理）、`computeModelSetMetrics`（明示ID／フォルダ／プロジェクト連動での図面数・パーツ数・保存済み干渉件数の集計）を追加。
   - **`src/app/api/models/route.ts`**：`GET` で `drawingCount` / `partCount` / `clashCount` / `lastClashCheckedAt` を返却（`drawingViewsJson` 生データはカタログに非露出）。`POST` でも `resolveLinkedDrawingIds` 検証と初期件数返却に対応。
   - **`src/app/api/models/[modelId]/route.ts`**：`PATCH` で `drawingIds` 更新時に `excludedDrawingIdsJson` を自動整合し、`GET` / `PATCH` 双方で `clashCount` / `lastClashCheckedAt` を返却。
3. **3Dモデルの視覚ルール（赤：干渉箇所 / 青：図面補完線 / 黄：非直交注記）**
   - **`src/lib/cad/model-25d.ts`**：
     - 途切れ・欠落線分を自動補完する `generateInterpolatedSegments2D`（同一直線ギャップ `collinear_gap`・コーナー延長 `corner_gap`）を実装し、`isInterpolated: true` / `source: "inferred"` / `INTERPOLATED_LINE_COLOR (#2563eb)` を付与。閉じた直交矩形では誤補完 0 件。
     - 90° / 180°（許容誤差 `±0.75°`）から外れる隣接線分・T字接合角度を検出する `detectNonOrthogonalJunctions2D`（ラベル `角度確認 XX.X°`）を実装。回転した直交構造（例：30°と120°）では誤検出 0 件。
     - `build25DScene` に `nonOrthoAnnotations` および `stats.interpolatedCount` / `stats.nonOrthoCount` を統合。`detectModelClashes`（および `src/lib/cad/clash-worker-client.ts`）では `isInterpolated` 要素を干渉判定対象から除外し、青色補完線による誤干渉を防止。
   - **`src/lib/cad/model-viewer-3d.ts`・`src/components/ModelViewer3DCanvas.tsx`**：
     - 青色補完線を半透明ブルー（`rgba(37, 99, 235, 0.36)`）＋破線ブルーワイヤーフレーム（`#3b82f6`、垂直参照板の補完線も同様）で強調描画。
     - 非直交注記バッジ（`角度確認 89.2°` 等、アンバー色の衝突回避ピル＋引き出し線）と `hitTestNonOrtho3D` クリックフォーカスを追加。`showNonOrthoAnnotations` トグル・`data-interpolated-count` / `data-non-ortho-count` 属性・HUD 件数表示を実装。
4. **3階層ナビゲーション UI（`src/app/clash-check/ClashCheckClient.tsx`）**
   - **階層1（干渉チェック＝モデル一覧トップ）**：ドロップダウン選択を廃止し、左ペイン（`model-list-pane`）にモデル一覧を常設（`カード表示` / `一覧表示` 切替・`+ 新規モデル作成`・図面数 / パーツ数 / 干渉件数表示）。中央は区分 ON/OFF＋凡例（`赤: 干渉箇所` / `青: 図面補完線` / `黄: 非直交注記`）＋3Dビュー、右は `干渉候補`（下部に `角度確認（非直交 N件）` リスト付き）と `空間コメント`。上部に `モデル編集（配置と組立）`・`紐づけ図面を編集`・`非直交注記 (N)` トグルを配置。
   - **階層2（モデル作成・配置と組立）**：専用ヘッダー（`← モデル一覧へ戻る`・`紐づけ図面を編集`・`パーツを作成 / 編集`）と全幅の `PreModelLayoutCanvas`（左に `モデルパーツ` 一覧）。
   - **階層3（モデルパーツ作成）**：`DrawingViewExtractorModal` を開き、保存・終了すると階層2の `モデルパーツ` 一覧およびモデルカード件数へ即時反映。
   - **`新規モデル作成` / `紐づけ図面を編集` モーダル**：モデル名編集・プロジェクト／フォルダ絞込・検索・複数図面チェック選択・（編集時は `3D表示中/非表示中` および `高さと基準点` 調整維持）に対応。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`scripts/verify-model-hierarchy-3d.ts`）：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（紐づけ図面検証・除外リスト整合・集計メトリクス、同一直線ギャップ／コーナー補完、閉矩形誤補完0件、回転直交誤検出0件、`88.5°`/`135.0°`/`176.5°` 非直交検出、青色補完線が誤干渉を起こさず実干渉のみ検出されることをすべて PASS）。
- 中黒・クリーンルーム商標チェック（変更・新規10ファイル）：UI ラベル・見出し・ボタンでの不要な `・` および他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**（コード内コメントのみ5件）。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564図形同期 OK、拒否0件、巨大円0件）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- ビルド成果物 JS チャンク確認（`.next/static/chunks/*.js`）：`model-list-pane` / `カード表示` / `一覧表示` / `新規モデル作成` / `モデル編集（配置と組立）` / `紐づけ図面を編集` / `モデル一覧へ戻る` / `パーツを作成 / 編集` / `toggle-non-ortho-annotations` / `図面補完線` / `角度確認` 全11トークン含有確認（`True`）。
- GitHub `origin/main` プッシュ（コミット `26bba48`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `a128495c-50fd-45b4-b9a2-3ec5bc277bea`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00025-bkb`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`, `55432 bytes`)・`/pricing` (`200`, `57416 bytes`)・`/faq` (`200`, `30639 bytes`)・`/login` (`200`, `9140 bytes`)
  - 未認証 0バイト HTTP 404：`/clash-check`・`/projects`・`/nonexistent-check-t54` すべて `status=404`, `bytes=0`, `Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`（`set-cookie` / `x-powered-by` 非付与）
- ※認証後画面での3階層遷移・モデルカード/一覧切替・紐づけ図面編集・3D赤/青/非直交注記の目視確認は Google OAuth ログインが必要なため、本番 `https://fitcad.app` での確認対象。

### 変更・新規作成ファイル一覧
- `src/components/DrawingViewExtractorModal.tsx`
- `src/lib/model-set-helper.ts`
- `src/app/api/models/route.ts`
- `src/app/api/models/[modelId]/route.ts`
- `src/lib/cad/model-25d.ts`
- `src/lib/cad/clash-worker-client.ts`
- `src/lib/cad/model-viewer-3d.ts`
- `src/components/ModelViewer3DCanvas.tsx`
- `src/app/clash-check/ClashCheckClient.tsx`
- `scripts/verify-model-hierarchy-3d.ts`（新規）
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 55. パーツ基準3D生成ルール徹底・モデルパーツ管理（8ハンドル切り出し＆除外済み3状態）・モデル編集スクロール解消・フルワイド共通ヘッダー・ブラウザ戻る履歴連動（2026-12-24）

### 実施概要
1. **パーツ基準の3D生成ルール徹底と空状態ガイダンス（`src/lib/cad/model-25d.ts`・`src/app/clash-check/ClashCheckClient.tsx`）**
   - 図面生データから直接3Dモデルを起こす旧フォールバック（`entityWeight` 全図面押出）を完全廃止し、`isModelPartPlaced(view)`（自由配置 `canvasPosition` またはレガシー `layoutSlot` 配置済み）を満たす切り出し済み **`モデルパーツ`** のみから 3D 要素・青色補完線・非直交注記バッジ・干渉候補を生成するよう統一（同一 `.jww` シート内から切り出した異区分パーツ同士の干渉も検出できるよう `viewInput.id` を `${drawingId}:${viewId}` に分離）。
   - 配置済みパーツが `0` 件のときは 3D オブジェクト・青色補完線・黄色非直交注記を一切描画せず、右ペインの `干渉候補` / `角度確認（非直交）` も `0` 件表示とし、中央ビューポートに空状態ガイダンスカード（**`「モデル編集」機能で、モデルパーツを図面から切り出してください。`** ＋ **`モデル編集（配置と組立）`** ボタン）を表示。
2. **`モデルパーツ管理` 画面への整理・8ハンドル切り出し・タブ順変更・初期全表示＆`除外済み` 3状態トグル（`src/components/DrawingViewExtractorModal.tsx`）**
   - 左上タイトルを `モデルパーツ編集` から **`モデルパーツ管理`** に変更。
   - 初期表示（パーツ未選択時）は `selectedViewId = null` / `toolMode = "pan"` とし、自動切り出しや自動選択を行わず図面全体の閲覧（パンとズーム）のみに限定。
   - **`+ パーツを追加`** ボタン押下で **`モデルパーツ切り出し`** モードへ遷移し、ドラッグで描いた切り出し矩形を **四隅＋4辺中央の計8ハンドル**（および枠内ドラッグ移動）で微調整したうえで **`切り出しを確定`**（または `Enter` キー）で左ペインの `モデルパーツ` 一覧へ追加・選択状態へ移行。
   - 右操作ペインのタブ順を **`通り芯`（左・切り出し確定直後およびパーツ選択時の初期タブ）→ `設計実線`（右）** に変更。
   - 初期状態ではハッチング等の自動非表示を行わず元図面の全要素を 100% 表示し、従来の2値トグルを **`除外済み：表示`**（初期値・通常明度）／**`除外済み：薄く表示`**（減光表示）／**`除外済み：消す`**（非表示）の3状態トグルに刷新。
3. **モデル編集画面（階層2）のスクロール・左端見切れ解消（`src/app/clash-check/ClashCheckClient.tsx`・`src/components/PreModelLayoutCanvas.tsx`）**
   - 外枠を `h-screen w-full max-w-full overflow-hidden flex flex-col`、キャンバス領域を `flex-1 min-h-0 min-w-0 overflow-hidden` に統一してページ全体の縦横スクロールバーと左端文字見切れ（`モデル一覧へ戻る`・`モデル前配置`・`モデルパーツ` 等）を解消し、スクロールは左パーツ一覧等の内部リスト（`overflow-y-auto`）のみに限定。
4. **全画面共通ヘッダーのフルワイド化・アイコン追加・重複ボタン削除（`src/components/MemberHeader.tsx`・`src/app/projects/ProjectsClient.tsx`）**
   - `MemberHeader.tsx` の `max-w-[1440px] mx-auto` を撤廃して `w-full px-4` フルワイド化し、左端にロゴ＋ナビゲーション、右端（`ml-auto`）にワークスペース切替・ユーザー表示・ログアウトを配置。
   - ロゴ下の `ID: ...` 表示を削除し、`図面管理`（`FolderOpen`）・`契約設定`（`Settings`）にアイコンを追加して全ナビ項目をアイコン付きに統一。
   - `ProjectsClient.tsx` 右上ツールバーから共通ヘッダーと重複していた `干渉チェック`・`マニュアル` ボタンを撤去し、`図面取込`・`図面出力`・`+ 新規図面`（および複数選択時の削除）に整理。
5. **ブラウザ／マウス「戻る」ボタン履歴連動（`src/lib/clash-history-url.ts`・`src/app/clash-check/page.tsx`・`src/app/clash-check/ClashCheckClient.tsx`）**
   - クライアント安全な URL 履歴ヘルパー `src/lib/clash-history-url.ts`（`buildClashCheckHistoryUrl` / `parseClashCheckHistorySearch`）を新設し、階層1（`/clash-check?modelId=xxx`）↔ 階層2（`/clash-check?modelId=xxx&view=layout`）↔ 階層3（`/clash-check?modelId=xxx&view=parts&drawingId=yyy`）の遷移時に `history.pushState` / `replaceState` を同期。
   - `popstate` リスナーおよび SSR `searchParams` 初期復元により、ブラウザ／マウスの「戻る」「進む」で `階層3 → 階層2 → 階層1` と段階的に戻れるほか、リロード時も該当階層をそのまま復元。

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・環境変数追加なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`scripts/verify-model-hierarchy-3d.ts`）：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（パーツ0件時および未配置パーツのみ時の 3D 要素0・青色補完線0・非直交注記0・干渉0 検証、配置済みパーツでの 3D 生成・青色補完線・非直交注記・実干渉のみ検出検証、および History URL 生成・パース往復検証すべて PASS）。
- 中黒・クリーンルーム商標チェック（変更・新規9ファイル）：新規・変更 UI ラベル・見出し・ボタンでの不要な `・` および他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564図形同期 OK、拒否0件、巨大円0件）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- ビルド成果物 JS チャンク確認（`.next/static/chunks/*.js`）：`モデルパーツ管理` / `モデルパーツ切り出し` / `切り出しを確定` / `除外済み：` / `empty-model-parts-guidance` / `モデルパーツを図面から切り出してください` / `fitcadClashNav` 含有確認、および撤去した `projects-clash-check-link` / `projects-manual-link` 非含有確認 PASS。
- GitHub `origin/main` プッシュ（コミット `cc61a93`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `82282164-8c40-4139-8ab2-b544eb8bdd6f`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00026-sqs`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)・`/pricing` (`200`)・`/faq` (`200`)・`/login` (`200`)
  - 未認証 0バイト HTTP 404：`/clash-check`・`/projects`・`/nonexistent-check-t55` すべて `status=404`, `bytes=0`, `Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`（`set-cookie` / `x-powered-by` 非付与）

### 変更・新規作成ファイル一覧
- `src/lib/cad/model-25d.ts`
- `src/lib/clash-history-url.ts`（新規）
- `src/app/clash-check/page.tsx`
- `src/app/clash-check/ClashCheckClient.tsx`
- `src/components/DrawingViewExtractorModal.tsx`
- `src/components/PreModelLayoutCanvas.tsx`
- `src/components/MemberHeader.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 56. 図面一覧フルワイド化・自動除外の廃止（レイヤー切替中心＆薄く表示初期値）・個人設定の文字サイズ5段階対応（2026-12-24）

### 実施概要
1. **図面管理ダッシュボードのフルワイド化（`src/app/projects/ProjectsClient.tsx`）**
   - `<main>` の `mx-auto max-w-7xl` を撤廃して共通ヘッダー（`MemberHeader.tsx`）と同じ `w-full px-4` フルワイドに統一し、左の `プロジェクト / フォルダ` サイドバーをヘッダー左の `FitCAD` ロゴ、右上の `図面取込` / `図面出力` / `+ 新規図面` をヘッダー右端のアカウント系と縦に揃えた。
   - 2カラムを `flex flex-col lg:flex-row items-start gap-4` に変更し、左ペイン幅を `rem` 基準（`w-full lg:w-[18rem] xl:w-[19.5rem] lg:shrink-0`）、右ペインを `flex-1 min-w-0 w-full` として `すべての図面` テーブルを画面幅いっぱいに広げつつ最大文字サイズ時も崩れにくくした。
2. **`モデルパーツ管理` 画面：自動除外判定の廃止と初期値の変更（`src/lib/cad/drawing-views.ts`・`src/lib/cad/premodel-layout.ts`・`src/components/DrawingViewExtractorModal.tsx`）**
   - `DEFAULT_VIEW_ENTITY_FILTER` の自動除外系フラグ（`includeDimensions` / `includeHatching` / `includeSheetFrame` / `includeSymbolBoxes` / `includeCrossDiags`）をすべて `true` に変更。
   - `extractCroppedSegmentsAndCircles` および `extractPreModelViewGeometry` から、種別推定（シアン色・ハッチング層・平行斜線・図面枠・符号枠・対角線・`dimension`）による自動除外処理を廃止し、過去保存データで `include* = false` が残っていても全要素を有効として扱うよう変更（除外は手動の個別除外・レイヤー除外・色除外・線種除外・通り芯タブ管理のみ）。
   - `DrawingViewExtractorModal.tsx` の `exclusionReasonMap` から自動除外分岐を撤去し、未使用となった `analyzeNonStructuralEntities` 参照を整理して `classifyEntityForExtraction` のみに統一。
   - 右ペイン `設計実線` タブから `種別フィルタ（寸法と注記は常時自動除外）` と `既定除外` バッジを削除し、`レイヤー切替` セクションを最上部（1レイヤー以上なら常時表示・行ボタン形式・`有効` / `除外中` バッジ・`すべて有効` ボタン付き）へ整理。
   - `除外済み` 3状態トグルの初期値を **`除外済み：薄く表示`**（`"dim"`、`rgba(148, 163, 184, 0.22)`）に変更し、誤除外の確認や復元をやりやすくした。
3. **個人設定：文字サイズの5段階切替（`src/lib/font-size.ts`・`src/lib/device-settings.ts`・`src/app/api/settings/device/route.ts`・`src/app/globals.css`・`src/app/layout.tsx`・`src/components/AppPreferencesProvider.tsx`・`src/components/MemberHeader.tsx`）**
   - 現在サイズを最小基準とした5段階スケール（`標準: 100%` / `少し大きめ: 108%` / `大きめ: 116%` / `かなり大きめ: 125%` / `最大: 135%`）を `src/lib/font-size.ts` に定義。
   - ルート CSS カスタムプロパティ `--fitcad-font-scale` を `globals.css` の `html { font-size: var(--fitcad-font-scale, 100%); }` に適用し、`layout.tsx` `<head>` の同期初期化スクリプトでリロード時のちらつき（FOUC）を防止。
   - `localStorage`（`fitcad_font_size_percent`）および既存 `User.deviceSettings` JSON カラム（DBマイグレーション不要、`PATCH /api/settings/device` で `fontSizePercent` の単独更新にも対応）へ永続化し、リロード・再ログイン後も維持。
   - `MemberHeader.tsx` 右端のユーザー表示をクリック可能なボタン（`data-testid="account-personal-settings-btn"`）へ変更し、背景暗転・中央表示の **`個人設定` モーダル**（5段階セグメントボタン・即時プレビュー枠・保存済み表示・端末設定への導線）を実装。135% 拡大時にも文字が切れたり重なったりしないようヘッダー折り返し境界（`2xl:flex-nowrap` / `xl:flex-nowrap`）および `rem` ベースの最大幅へ調整。

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・既存 `User.deviceSettings` JSON に `fontSizePercent` を格納・環境変数追加なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`scripts/verify-model-hierarchy-3d.ts`）：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（旧 `include* = false` 指定時でもシアン線・`dimension`・ハッチング層が自動除外されないこと、手動 `excludedLayerIds` では対象レイヤーのみ除外されること、5段階文字サイズ `[100, 108, 116, 125, 135]` および `normalizeUserDeviceSettings` 往復を PASS）。
- クリーンルーム商標・中黒チェック（変更・新規12ファイル）：他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**、差分新規行の中黒（`・`）**0件**。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564図形同期 OK、拒否0件、巨大円0件）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- ビルド成果物 JS チャンク確認（`.next/static/chunks/*.js`）：`account-personal-settings-btn` / `personal-settings-modal` / `少し大きめ` / `かなり大きめ` / `extractor-layer-toggle-list` / `fitcad_font_size_percent` 含有確認、および `src/` 内から廃止文言 `種別フィルタ（寸法と注記は常時自動除外）` / `既定除外` の完全非含有を確認 PASS。
- GitHub `origin/main` プッシュ（コミット `c778971`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `fcb2978b-4600-46c9-9ef9-2cf158c6b1d9`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00027-xms`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`, `55943 bytes`, `fitcad_font_size_percent` 初期化スクリプト含み確認 `True`)・`/pricing` (`200`, `56260 bytes`)・`/faq` (`200`, `31354 bytes`)・`/login` (`200`, `9842 bytes`)
  - 未認証 0バイト HTTP 404：`/projects`・`/clash-check`・`/nonexistent-check-t56` すべて `status=404`, `bytes=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`（`set-cookie` / `x-powered-by` 非付与）

### 変更・新規作成ファイル一覧
- `src/lib/font-size.ts`（新規）
- `src/lib/device-settings.ts`
- `src/app/api/settings/device/route.ts`
- `src/app/globals.css`
- `src/app/layout.tsx`
- `src/components/AppPreferencesProvider.tsx`
- `src/components/MemberHeader.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/lib/cad/drawing-views.ts`
- `src/lib/cad/premodel-layout.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 57. 通り芯の除外描画連動・データソース一本化（X2不整合解消）・モデルパーツ一元管理・属性インライン編集（2026-12-24）

### 実施概要
1. **通り芯データソースの一本化と ID 安定化（`src/lib/cad/premodel-layout.ts`）**
   - `ViewGridLine` に `sourceEntityIds?: string[]` / `excluded?: boolean`、`PreModelViewGeometry` に `allGridLines` を追加し、`gridLines` は `allGridLines.filter((g) => !g.excluded)` の単一ソースから導出。
   - クラスタリング前に `gridExcludedSet.has(ent.id)` でスキップしていた処理を廃止したことで、`grid-v-0`（`X1`）/ `grid-v-1`（`X2`）/ `grid-h-0`（`Y1`）等の ID が除外・復元でズレないよう改善。
   - 統一判定・同期ヘルパー `isGridLineExcluded` / `excludeGridLinesFromView` / `restoreGridLineInView` / `restoreAllGridLinesInView` / `toggleGridEntityInView` を実装し、過去の `jww-ent-*` のみでの除外データも含めて `grid-*` ID と構成エンティティ ID を完全同期。
2. **通り芯の除外色落とし／非表示連動（`src/lib/cad/premodel-layout.ts`・`src/components/DrawingViewExtractorModal.tsx`）**
   - `resolveGridTabEntitySets` を新設し、除外通り芯に紐づく元線分・近傍の丸ラベル（`circle` / `arc`）・寸法線状シアン線・端点近傍ラベルテキスト（`Y1`, `Y2` 等）を特定。
   - `displayCadData` およびキャンバスオーバーレイ（破線＋四角いラベル）の双方を **`除外済み` 3状態トグル** に完全連動：
     - `除外済み：薄く表示`（初期値）→ シアン色を落として低不透明度グレー（`rgba(148, 163, 184, 0.22)`）で描画。
     - `除外済み：消す` → キャンバスから完全に非表示。
     - `除外済み：表示` → 通常色（シアン）で描画。
   - 左ペイン（`通り芯 X本`・ラベル）・右ペイン（`通り芯一覧 X本`・`除外中の通り芯` 復元チップ）・キャンバス描画がすべて `selectedSummary.allGridLines` / `gridLines` の同一ソースを参照し、右ペインで有効な通り芯は必ず件数カウント＆四角いラベル描画される状態へ統一。
3. **`モデルパーツ` のモデル単位一元管理（`src/components/DrawingViewExtractorModal.tsx`・`src/app/clash-check/ClashCheckClient.tsx`）**
   - `DrawingViewExtractorModal` の `key` をモデル単位（`activeModel?.id`）へ安定化し、内部で全図面横断の `viewsByDrawing` および `allModelParts` を一元管理（`onSavedAll` による複数図面の一括保存・件数更新に対応）。
   - 左ペイン `モデルパーツ` 一覧にモデル紐づけ全図面のパーツをまとめて表示し、カードクリックで元図面が異なる場合は中央の元図面と切り出し範囲への自動フィットを連動（サブテキストで元図面名を表示）。
   - 上部ドロップダウン（`data-testid="extractor-source-drawing-select"`）を「切り出し元」切替専用に整理し、図面名後ろの `(0パーツ)` 等の件数表記を削除。
4. **パーツカードの属性インライン編集（`モデルパーツ管理` のみ）（`src/components/DrawingViewExtractorModal.tsx`）**
   - 別モーダル（`part-meta-edit-modal`）を廃止し、左ペインのパーツカード選択時（または `編集` ボタン押下時）にカード内へ `パーツ名`・`図面種別`・`区分` のインライン入力フォーム（`data-testid="part-inline-edit-form-${v.id}"`）を展開。
   - **`確定`** ボタン（または `Enter`）で属性を反映して通常表示へ復帰（階層2 `PreModelLayoutCanvas.tsx` は閲覧・配置・組立専用を維持）。

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・環境変数追加なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`scripts/verify-model-hierarchy-3d.ts`）：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（`X2` 複数エンティティクラスタの除外・復元 ID 安定性、レガシー `jww-ent-y2` のみ除外時の `isGridLineExcluded`・丸ラベル `circle`・テキスト `"Y2"` の `excludedGridEntityIds` / `excludedGridTextIds` 判定、全復元同期を PASS）。
- クリーンルーム商標・中黒チェック（変更4ファイル）：他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**、差分新規行の中黒（`・`）**0件**。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564図形同期 OK、拒否0件、巨大円0件）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- ビルド成果物 JS チャンク確認（`.next/static/chunks/*.js`）：`extractor-source-drawing-select` / `part-inline-edit-form-` / `part-inline-confirm-btn` / `grid-restore-all-btn` / `確定` 含有、および `src/` 内から廃止モーダル `part-meta-edit-modal` 非含有確認 PASS。
- GitHub `origin/main` プッシュ（コミット `9ecc24e`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `89b5ea6b-f5e6-421b-935a-aaf476c8709f`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00028-n5r`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)・`/pricing` (`200`)・`/faq` (`200`)・`/login` (`200`)
  - 未認証 0バイト HTTP 404：`/projects`・`/clash-check`・`/nonexistent-check-t57` すべて `status=404`, `bytes=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`（`set-cookie` / `x-powered-by` 非付与）

### 変更ファイル一覧
- `src/lib/cad/premodel-layout.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `src/app/clash-check/ClashCheckClient.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 58. 通り芯の★マーク・上寄せソート・★以外一括除外・双方向ハイライト・左カード「編集」の再編集化（2026-12-24）

### 実施概要
1. **データ型・永続化・純粋ロジックヘルパー（`src/lib/cad/drawing-views.ts`・`src/lib/cad/premodel-layout.ts`）**
   - `DrawingViewDefinition` に `starredGridIds?: string[]` を追加し、`normalizeDrawingViews` で重複除去・トリム・往復保持に対応（DB マイグレーション不要、`Drawing.drawingViewsJson` に保存）。
   - `ViewGridLine` に `starred?: boolean` を追加し、`extractPreModelViewGeometry` で `starredGridIds` から自動付与。
   - `sortGridLinesWithStarredFirst`（`★` を上部、各グループ内は `vertical` → `horizontal` → `oblique` ＆自然順 `X1`/`X2` ... `Y1`/`Y2` ...）、`toggleStarredGridInView`、`excludeNonStarredGridLinesFromView`（`★` が1本以上ある場合のみ非 `★` を一括除外）、`reopenPartForReediting`（`partStatus` を `"selecting"` へ戻す）を追加。
2. **右ペイン `通り芯一覧`：`★` トグル・上寄せソート・`★ 以外を一括除外`（`src/components/DrawingViewExtractorModal.tsx`）**
   - 各行先頭に **`★` / `☆` トグルボタン**（`data-testid="grid-star-btn-${g.id}"`）を配置し、チェック済み行は薄い黄色系ハイライト＋上寄せソート表示（Undo スナップショットにも `starredGridIds` を追加）。
   - キャンバス上の `★` 通り芯は破線・四角いラベルを黄色強調（`★ ${g.label}`）で表示。
   - ヘッダー付近に **`★ 以外を一括除外`** ボタン（`data-testid="grid-exclude-non-starred-btn"`、`★` が1本以上かつ未チェック行が1本以上のとき有効）を追加し、押下後は `元に戻す` または `除外中の通り芯` から復元可能。
3. **リスト ⇔ キャンバスの双方向ハイライト（`src/components/DrawingViewExtractorModal.tsx`）**
   - **リスト → キャンバス**：右ペイン `通り芯一覧` の行ホバー／クリックで、中央キャンバス上の該当通り芯（破線＋四角いラベル）をハロー＋太線・高輝度で最前面強調。
   - **キャンバス → リスト**：中央キャンバス上で通り芯（またはラベル付近）をクリックすると、`gridRowRefs` を用いて右ペインの該当行へ自動スクロール＋ハイライト表示。
4. **左ペイン・パーツカードの `編集` ボタン再編集化（`src/components/DrawingViewExtractorModal.tsx`）**
   - 左カードの **`編集`** ボタン（`data-testid="extractor-reedit-part-${v.id}"`）を「通り芯と設計実線の再編集」に変更し、`完了` パーツでも **`選別中`** へ復帰＋元図面切替・切り出し範囲フォーカス＋右ペイン **`通り芯`** タブ先頭オープンを実行。
   - パーツ名・図面種別・区分などの属性編集（インライン入力・`確定`）は、別ボタン **`属性編集`**（`data-testid="extractor-edit-part-meta-${v.id}"`）およびタイトル部クリックから開けるよう分離・維持。

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・環境変数追加なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`scripts/verify-model-hierarchy-3d.ts`）：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（`★` 0本時の no-op、`starredGridIds` の `normalizeDrawingViews` 往復、`sortGridLinesWithStarredFirst` 上寄せ＋自然順 `["X2", "Y2", "X1", "Y1"]`、`excludeNonStarredGridLinesFromView` 一括除外＆全復元、`reopenPartForReediting` の `"done"` → `"selecting"` 復帰すべて PASS）。
- クリーンルーム商標・中黒チェック（変更4ファイル）：他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**、差分新規行の中黒（`・`）**0件**。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564図形同期 OK、拒否0件、巨大円0件）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- ビルド成果物 JS チャンク確認（`.next/static/chunks/*.js`）：`grid-exclude-non-starred-btn` / `以外を一括除外` / `grid-star-btn-` / `extractor-reedit-part-` / `属性編集` 全5トークン含有確認 PASS。
- GitHub `origin/main` プッシュ（コミット `0699e61`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `1ded9fdd-dd8c-4269-b14f-d07df0929c15`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00029-jg5`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)・`/pricing` (`200`)・`/faq` (`200`)・`/login` (`200`)
  - 未認証 0バイト HTTP 404：`/projects`・`/clash-check`・`/nonexistent-check-t58` すべて `status=404`, `bytes=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`（`set-cookie` / `x-powered-by` 非付与）

### 変更ファイル一覧
- `src/lib/cad/drawing-views.ts`
- `src/lib/cad/premodel-layout.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 59. 通り芯の選択・★ハイライト ID ズレ修正とポップオーバー内 `★` トグル追加（2026-12-24）

### 実施概要
1. **`gridId` 基準の厳密逆引きとクラスタ上限改善（`src/lib/cad/premodel-layout.ts`）**
   - `findGridLineForEntity(allGridLines, entityId, clickLocalPt)` を新設。`id === entityId` または `sourceEntityIds.includes(entityId)` の一致のみを返し、複数クラスタを共有するポリラインではクリック座標から最短セグメントの通り芯を選択。非通り芯エンティティでは `null` を返して近傍通り芯への誤フォールバックを排除。
   - `toggleGridEntityInView` に `preferredGridId?: string` 引数を追加し、ポップオーバー経由の操作でも確定した `gridId` に対してトグルできるよう統一。
   - 密集図面での25本目以降切り捨てによるズレ防止のため、`mergeOrthogonalFrags` の上限（`isFallback === false` 時）を縦・横 `24 → 120`、斜め `8 → 32` へ拡張。
2. **キャンバス ⇔ 右ペイン紐づけの `gridId` 完全統一（`src/components/DrawingViewExtractorModal.tsx`）**
   - `pickedEntity` に `worldPt` を保持し、`pan` / `cleanup_select` 単クリック時に CAD エンティティ `hit` がある場合は `findGridLineForEntity` のみで `matched` を特定（`|| findNearestGridOnCanvas` 誤フォールバックを削除）。未一致時は `setFocusedGridId(null)` で旧青枠ハイライトをクリア。
   - 右ペイン `通り芯一覧` の行クリック・`★` ボタンクリック時は古いピンク選択（`pickedEntity` / `cleanupSelectedIds`）をクリアして `focusedGridId` と一致させ、`useEffect` で `sortedActiveGridLines` 変化後の該当 `gridId` 行へ自動スクロール。
3. **ポップオーバー内への `★` トグルボタン追加（`src/components/DrawingViewExtractorModal.tsx`）**
   - ポップオーバー見出し付近に該当通り芯のラベルバッジ（`data-testid="popover-grid-label-badge"`、`★` 時は黄色表記）を追加。
   - 有効通り芯選択時、`通り芯から除外` ボタンの直上に **`★ 有効（確認済み）にする` / `★ を解除`** ボタン（`data-testid="popover-grid-star-toggle"`）を追加。押下時は Undo スナップショット記録、`starredGridIds` トグル、`focusedGridId` 同期、ホバー強調・上寄せソート・黄色破線＆`★` ラベルへ即時反映。
   - `通り芯から除外` / `通り芯として採用` ボタン（`data-testid="grid-toggle-promote"`）も `pickedGridLine?.id` を渡すよう一本化。

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・環境変数追加なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`scripts/verify-model-hierarchy-3d.ts`）：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（`X3`/`Y2` を `★` 上寄せソート後に `ent-x2` から `findGridLineForEntity` で逆引きすると正確に `grid-v-1` / `X2` が返り、`★` トグルで `X2` のみが上部へ移動すること、非通り芯 `ent-wall` は `null` となり `X5` 等へ誤マッチしないこと、共有ポリライン `poly-shared` がクリック位置に応じて `X1` / `Y1` を正確に識別することを PASS）。
- クリーンルーム商標・中黒チェック（変更3ファイル）：他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**、差分新規行の中黒（`・`）**0件**。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564図形同期 OK、拒否0件、巨大円0件）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- ビルド成果物 JS チャンク確認（`.next/static/chunks/*.js`）：`popover-grid-star-toggle` / `有効（確認済み）にする` / `★ を解除` / `popover-grid-label-badge` 全4トークン含有確認 PASS。
- GitHub `origin/main` プッシュ（コミット `6c630fd`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `586a6eda-262e-4459-843c-e5428ac466b4`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00030-rdk`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)・`/pricing` (`200`)・`/faq` (`200`)・`/login` (`200`)
  - 未認証 0バイト HTTP 404：`/projects`・`/clash-check`・`/nonexistent-check-t59` すべて `status=404`, `bytes=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`（`set-cookie` / `x-powered-by` 非付与）

### 変更ファイル一覧
- `src/lib/cad/premodel-layout.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 60. 通り芯の近接マージ廃止・候補外からの新規作成・円と斜め線の初期除外（2026-12-24）

### 実施概要
1. **近接平行線の自動マージ廃止（`src/lib/cad/premodel-layout.ts`）**
   - `mergeOrthogonalFrags` の `tolV = Math.max(10, width * 0.015)` / `tolH = Math.max(10, height * 0.015)` を廃止し、同一座標上の断片連結のみを許容する `COINCIDENT_AXIS_TOL = 1.0`（1.0mm）へ変更。
   - 厳格直交判定ヘルパー（`isStrictVerticalDelta` / `isStrictHorizontalDelta`）を導入し、`○X1` と隣の `X5` のように位置が異なる平行線を別々の `ViewGridLine`（固有の `grid-*` ID と `sourceEntityIds`）として独立抽出・保持。
2. **候補外エンティティからの独立した新規通り芯作成（`src/lib/cad/premodel-layout.ts`・`src/components/DrawingViewExtractorModal.tsx`）**
   - `promoteEntityAsNewGridInView` を新設し、手動採用（`promotedGridEntityIds`）したエンティティを自動クラスタへ混ぜず、固定 ID **`grid-p-${ent.id}`** の独立した `ViewGridLine` として追加（既存 `grid-v-*` / `grid-h-*` の ID ズレゼロ、そのまま `★` トグル・ラベル編集・Undo 対応）。
   - ポップアップ（`extractor-attr-popover`）の状態表示を3分岐し、通り芯候補にも除外済みにも入っていない線分では **`状態：候補外（未登録）`** と明示し、**`通り芯として作成（採用）`** ボタン（`data-testid="grid-create-from-entity-btn"`）を配置（`circle` / `arc` は登録不可注記を表示）。
3. **`通り芯` タブでの「円と円弧」「斜め線」の除外設定（初期値 ON）（`src/lib/cad/premodel-layout.ts`・`src/components/DrawingViewExtractorModal.tsx`）**
   - `isObliqueEntityInGridTab` を新設し、`extractPreModelViewGeometry(..., { excludeObliqueGrids })` および `resolveGridTabEntitySets(..., { excludeGridCircles, excludeGridObliques })`（`excludedByRuleEntityIds` 返却追加）を拡張。
   - 右ペイン `通り芯` タブ上部に **`円と円弧を除外`**（`data-testid="grid-toggle-exclude-circles"`）と **`斜め線を除外`**（`data-testid="grid-toggle-exclude-obliques"`）のトグル（ともに初期値 ON）を配置。
   - ON 時は大小問わず **すべての円・円弧** および **斜め線** を通り芯候補から除外し、シアン色を落として `除外済み` 3状態トグル（`薄く表示` / `消す` / `表示`）に合わせて減光または非表示化。OFF 時は通常表示・候補確認へ即時復帰。

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・環境変数追加なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`scripts/verify-model-hierarchy-3d.ts`）：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（`x=1000` 同一座標断片は連結しつつ 80mm 離れた `x=1080` は別々の `gridId` として抽出されること、候補外 `ent-unreg` が `null` → `promoteEntityAsNewGridInView` で独立した `grid-p-ent-unreg` 作成＆`★` 付与できること、大円/小円/円弧/斜め線が既定 ON で全除外され OFF で復帰することを PASS）。
- クリーンルーム商標・中黒チェック（変更3ファイル）：他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**、差分新規行の中黒（`・`）**0件**。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564図形同期 OK、拒否0件、巨大円0件）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- ビルド成果物 JS チャンク確認（`.next/static/chunks/*.js`）：`状態：候補外（未登録）` / `通り芯として作成（採用）` / `grid-toggle-exclude-circles` / `grid-toggle-exclude-obliques` / `円と円弧を除外` / `斜め線を除外` 全6トークン含有確認 PASS。
- GitHub `origin/main` プッシュ（コミット `0eebc96`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `3947a365-da48-4565-b8f3-e111b6c7ca28`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00031-t44`**（`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)・`/pricing` (`200`)・`/faq` (`200`)・`/login` (`200`)
  - 未認証 0バイト HTTP 404：`/projects`・`/clash-check`・`/nonexistent-check-t60` すべて `status=404`, `bytes=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`（`set-cookie` / `x-powered-by` 非付与）

### 変更ファイル一覧
- `src/lib/cad/premodel-layout.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

---

## 61. 通り芯の初回のみ自動設定化・手動作成の除外オーバーライド・初回抽出の絞り込み（2026-12-24）

### 実装内容
1. **自動抽出を初回（新規作成）のみに限定・スナップショット永続化**（`src/lib/cad/drawing-views.ts`, `src/lib/cad/premodel-layout.ts`, `src/components/DrawingViewExtractorModal.tsx`）
   - `DrawingViewDefinition` に `savedGridLines?: SavedGridLineSnapshot[]` を追加し、`normalizeDrawingViews` で `undefined`（未初期化・初回抽出対象）と `[]`（初期化済み 0 件・再抽出禁止）を区別して往復保持。
   - `buildSavedGridLinesSnapshot` / `ensureSavedGridSnapshot` / `shiftSavedGridLinesForCropChange` を実装し、新規切り出し確定時・通り芯編集時（`★` 切替・除外・復元・採用・ラベル編集・`★ 以外を一括除外`・パーツ完了）・パーツ保存時に現在の有効/除外/`★`/ラベル状態をスナップショットとして永続化。
   - `extractPreModelViewGeometry` は `Array.isArray(view.savedGridLines)` の場合に自動抽出を完全にスキップし、再オープン・図面切替・再保存で `G1`〜`G32` 等が勝手に追加されない構造へ変更。`UndoSnapshot` にも `savedGridLines` を含めて元に戻す整合性を維持。
2. **`通り芯として作成（採用）` 時のレイヤー・属性除外オーバーライド**（`src/lib/cad/premodel-layout.ts`, `src/components/DrawingViewExtractorModal.tsx`）
   - `buildPromotedGridLineFromEntity` を追加し、`isPromotedGrid`（手動採用エンティティ）抽出時に `excludedLayerSet` / `excludedColorSet` / `excludedStyleSet` および `cat === "hatching"` によるスキップを撤廃。
   - `DrawingViewExtractorModal.tsx` の `exclusionReasonMap` で `rightTab === "grid" && gridTabEntitySets.activeGridEntityIds.has(ent.id)` を最優先スキップし、除外中レイヤーに属する線分でも採用直後に `状態：有効`（緑）・シアン破線＋四角ラベル・左ペイン件数・右ペイン `通り芯一覧` へ即時反映されるよう修正。
3. **初回（新規読み込み時）の通り芯自動抽出の絞り込み**（`src/lib/cad/premodel-layout.ts`）
   - `fallbackRefFrags`（通常実線からの自動候補化）を撤廃。
   - **線種条件**：`center` / `center2` / `dashdot` / `dashdotdot` / `phantom`（および `gridAxis`）のみを候補とし、実線・破線・点線を除外。
   - **長さ条件**：同一座標連結（`1.0mm`）後に切り出し領域スパン比 `>= 25%`（縦は `height * 0.25`、横は `width * 0.25`、斜めは `min(width, height) * 0.25`）を満たさない短線を除外。
   - **レイヤー・端点ラベル条件**：レイヤー名に `通り` / `芯` / `grid` / `axis` / `center` を含む線、または端点付近に `X1` / `Y1` / `X1通り` 等のラベル文字がある線を優先（端点ラベルは自動付与）。一致候補が 0 件の場合のみ、汎用未命名レイヤーかつスパン比 `>= 55%` の鎖線に限りフォールバック許可。

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・環境変数追加なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`scripts/verify-model-hierarchy-3d.ts`）：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（新規セクション 10：スナップショット不変性・空配列 `[]` 往復・範囲変更シフト・除外中レイヤー上の手動採用オーバーライド＆除外/復元サイクル・初回厳格抽出フィルタ 7 ケース全 PASS）。
- クリーンルーム商標・中黒チェック（変更 4 ファイル）：他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**、差分新規コード行の中黒（`・`）**0件**。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564図形同期 OK、拒否0件、巨大円0件）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- ビルド成果物 JS チャンク確認（`.next/static/chunks/*.js`）：`savedGridLines` / `通り芯として作成（採用）` / `状態：有効` / `promotedGridEntityIds` 全 4 トークン含有確認 PASS。
- GitHub `origin/main` プッシュ（コミット `6effc2a`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `f9e6b455-426a-430d-8547-dc079d3c2b3e`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00032-r8f`**（100% トラフィック、`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)・`/pricing` (`200`)・`/faq` (`200`)・`/login` (`200`)
  - 未認証 0バイト HTTP 404：`/projects`・`/clash-check`・`/nonexistent-check-t61` すべて `status=404`, `bytes=0`, `cl=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`

### 変更ファイル一覧
- `src/lib/cad/drawing-views.ts`
- `src/lib/cad/premodel-layout.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

---

## 62. 通り芯ラベル重複解消・仮番号化・FAQとサービス概要バナー文言修正・ヘッダー見切れ解消（2026-12-24）

### 実装内容
1. **通り芯ラベルの 1 対 1 消費・距離上限・仮番号化・重複警告＆防止**（`src/lib/cad/premodel-layout.ts`, `src/components/DrawingViewExtractorModal.tsx`）
   - `mergeOrthogonalFrags` の端点ラベル紐づけを「グローバル最近接ペアによる 1 対 1 消費」へ刷新し、1 つの文字エンティティ（`Y1` 等）は最も近い 1 本の通り芯にのみ消費されるよう変更。距離上限（`labelTol = min(1200, max(350, min(width, height) * 0.08))`、直交誤差 `perpTol = min(600, labelTol * 0.65)`）を導入し、1,900mm や 4,300mm 離れた平行線への誤紐づけを完全に遮断。
   - `allocateProvisionalGridLabel` / `findDuplicateActiveGridLabels` / `dedupeGridLinesInView` を実装し、未一致または衝突する通り芯（自動抽出時・`buildPromotedGridLineFromEntity`・`promoteEntityAsNewGridInView`・`extractPreModelViewGeometry` すべて）に既存ラベルと衝突しない仮番号（`G1`, `G2`, ...）を連番採番。
   - `DrawingViewExtractorModal.tsx` に以下を追加：
     - 保存済み `savedGridLines` に重複ラベルがある場合の警告バナー（`重複ラベルあり: ...`）およびワンクリック `重複を仮番号へ自動リネーム` ボタン（`★` 付き優先保持、元に戻す対応）。
     - 手動ラベル編集時の空欄・重複バリデーション（`grid-label-error-*` 表示、衝突する名称の確定ブロック）。
     - 未解決のエラーまたは重複ラベルが残っている場合の `パーツを保存`・`通り芯を確定（パーツ完了）`・`選別を完了（パーツ完了）` 実行ブロック。
2. **FAQ ページ（`/faq`）文言修正と公開ヘッダー見切れ解消**（`src/lib/plans.ts`, `src/app/(public)/faq/page.tsx`, `src/components/PublicSiteShell.tsx`, `src/components/AppPreferencesProvider.tsx`）
   - `SELF_SERVICE_SUPPORT_POLICY_TEXT` を `個別サポートは上位契約を除き非対応となっております（FAQおよび自動操作マニュアル、AIガイド対応のみ）。` へ更新。
   - `/faq` のリード文・メタ説明の `法人メンバー管理` を `メンバー管理` へ変更、Q1 回答の固定上限値を `（上限の最新数値は料金プランページをご確認ください）` へ変更、Q2 の質問・回答を `有料プラン（広告非表示や上位容量、メンバー追加オプション等）` / `各有料プランおよびオプションは現在準備中（近日公開）です。` へ更新、末尾 CTA 本文・ボタンから `（10図面 / 10MB）` を削除。
   - `PublicSiteShell.tsx` を `max-w-screen-2xl`・`lg` ブレークポイント切替・`whitespace-nowrap`・`shrink-0` 構成へ調整し、`LanguageThemeControls` にも `shrink-0` / `whitespace-nowrap` を付与して右端 `ログイン / 無料開始` の見切れを解消。
3. **サービス概要トップ（`/`）バナー文言修正**（`src/app/(public)/page.tsx`）
   - 上部バッジ：`個人Google認証 × チーム共有設計`
   - 見出し：`個人の Google アカウントのままメンバーを招待、契約終了時はワンクリックでアクセス停止`
   - 本文：`ワークスペース` / `複数のワークスペース` / `契約者側` へ統一
   - 右ボタン：`よくある質問を見る`

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・環境変数追加なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`scripts/verify-model-hierarchy-3d.ts`）：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（新規セクション 11：1,900mm/4,300mm 離隔平行線および近接平行線での 1 対 1 `Y1` 消費＆`G1`/`G2` 採番、`buildPromotedGridLineFromEntity`/`promoteEntityAsNewGridInView` 衝突回避 `G2`/`G3` 採番、保存済み重複 `Y1`×3 検知＆`★` 優先の自動リネーム `G2`/`G3` 検証を含む全 11 セクション PASS）。
- クリーンルーム商標・中黒チェック（変更 8 ファイル）：他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**、差分新規コード行の中黒（`・`）**0件**。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564図形同期 OK、拒否0件、巨大円0件）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- ビルド成果物 JS チャンク確認（`.next/static/chunks/*.js`）：`重複ラベルあり:` / `重複を仮番号へ自動リネーム` / `grid-duplicate-warning` / `grid-dedupe-btn` / `grid-label-error-` 全 5 トークン含有確認 PASS。
- GitHub `origin/main` プッシュ（コミット `3fcba74`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `4cbd4c0d-d70a-4894-ae29-407872fdc6bd`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00033-xnm`**（100% トラフィック、`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)：新バナー文言 4 件 `OK`、旧文言 2 件 `REMOVED`
  - `/faq` (`200`)：新文言 4 件 `OK`、旧文言 4 件 `REMOVED`
  - `/pricing` (`200`)・`/login` (`200`)
  - 未認証 0バイト HTTP 404：`/projects`・`/clash-check`・`/nonexistent-check-t62` すべて `status=404`, `bytes=0`, `cl=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`

### 変更ファイル一覧
- `src/lib/cad/premodel-layout.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `src/lib/plans.ts`
- `src/app/(public)/faq/page.tsx`
- `src/app/(public)/page.tsx`
- `src/components/PublicSiteShell.tsx`
- `src/components/AppPreferencesProvider.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

---

## 63. 3D軸回転・高さ確定押し出し・接合線端点統一・設計実線コントラスト・スマホ上部ツールバー整理（2026-12-24）

### 実装内容
1. **接合通り芯の軸方向に応じた 3D 回転とラベル同期**（`src/lib/cad/premodel-layout.ts`, `src/lib/cad/model-25d.ts`）
   - `resolveConnectedSectionAxisAndLabel` を追加し、接合された通り芯の方向・ラベルから `orientationAxis`（`Y1-Y2` 等は **`"Y"`＝90° 回転**、`X1-X2` 等は **`"X"`＝0°**）および同期ラベル（`Y1-Y2` 等）を算出。`applyRecommendedAlignmentToViews` でも `sectionAnchor` へ書き戻し。
   - `build25DScene` を 2 パス化（Pass 1: 断面・立面 → Pass 2: 平面）し、`Y1-Y2` 接合断面を基準平面図の `Y1..Y2` 実座標に沿って 90° 回転配置・`floorLabel` / `anchorLabel` を `Y1-Y2 GL=0` / `Y1-Y2 / GL=0` へ同期。
2. **断面/立面未接合領域の勝手な立ち上がり禁止と `角度確認` 警告抑制**（`src/lib/cad/model-25d.ts`, `src/lib/cad/model-viewer-3d.ts`）
   - `Scene25D` に `groundLines?: GroundReferenceLine3D[]` を追加し、`renderScene3D` で `z=0` 平面上にフラット描画。
   - 断面/立面と接合して高さ情報が確定している領域（スパン±300mm）のみ 3D 押し出し（`Box3DPrimitive` / 円柱）を生成し、未確定の平面領域は `z=0` の基準線として維持。
   - 補完青線（`generateInterpolatedSegments2D`）および `角度確認` 警告（`detectNonOrthogonalJunctions2D`）を高さ確定済みの実図面線分（長さ `>= 250mm`）のみに限定し、平面のみ領域での誤警告大量発生を解消。
3. **通り芯接合キャンバスの端点ズレ解消・重なり防止**（`src/lib/cad/premodel-layout.ts`, `src/components/PreModelLayoutCanvas.tsx`）
   - `toSvgPoint` を `svg.getScreenCTM()?.inverse()`（フォールバックも `xMidYMid meet` レターボックス補正付き）へ修正し、リサイズ・アスペクト比変化時のポインター/ピンク破線ズレを解消。
   - `resolveGridBadgeAnchor` / `computeGridConnectionAnchorPoints` / `computeNonOverlappingPillPosition` を実装し、ピンク破線（D&D・2クリック双方）および緑接続線の両端を常に対象ラベルバッジ中心（`x1, y1`）基準＋外周オフセット（10px）へ統一。
   - 同一カードペアの複数接続ピル（`Y1↔Y1`, `Y2↔Y2`）および全通り芯ラベルバッジを障害物矩形として重なり回避配置。
4. **接合カード全種別での設計実線コントラスト統一**（`src/lib/cad/premodel-layout.ts`, `src/components/PreModelLayoutCanvas.tsx`）
   - `extractPreModelViewGeometry` で有効/除外の要素上限予算を分離（`active: 2400 / excluded: 240`、円 `active: 300 / excluded: 80`）し、`基礎伏図` で大量の除外要素により有効設計実線が打ち切られる不具合を解消。
   - `PreModelLayoutCanvas.tsx` で除外線を最背面・薄表示（`0.6px / 0.15`）、有効線を最前面・高コントラスト（`#f8fafc` / `#fde68a`、`1.4px / 0.96`）で全カード共通描画。サムネイルも有効 200 本へ拡張。
5. **スマホ表示での図面ビューア上部ツールバー整理**（`src/app/editor/[drawingId]/CadEditorClient.tsx`）
   - モバイル幅（`< 640px`）のみ、`マニュアル` リンクと重複する `レイヤー` / `パネル` ボタンを `hidden sm:inline-flex` で非表示化。
   - `共有`・`コメント`（件数バッジは右上重ね維持）・`全体表示`・`全画面` / `全画面解除` をモバイル幅でアイコン化（`aria-label`・`title` 補助付き、PC・タブレット幅は維持）。

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・環境変数追加なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`scripts/verify-model-hierarchy-3d.ts`）：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（セクション 3 更新＋新規セクション 12：`Y1-Y2` 90° 回転＆`Y1-Y2 GL=0` 同期、`X1-X2` 0° 同期、未確定領域の非押し出し＆`z=0` 基準線化＆`角度確認` 0 件、端点アンカー統一＆ピル非重複、700 除外線後の有効 50 本全件維持を含む全 12 セクション PASS）。
- クリーンルーム商標・中黒チェック（変更 6 ファイル）：他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**、差分新規コード行の中黒（`・`）**0件**。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564図形同期 OK、拒否0件、巨大円0件）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- ビルド成果物 JS チャンク確認（`.next/static/chunks/*.js`）：`groundLines` / `getScreenCTM` / `QR共有および印刷 PDF DXF JWW出力` 含有確認 PASS。
- GitHub `origin/main` プッシュ（コミット `41a6739`）→ Cloud Build トリガー `fitcad-main-deploy`（ビルド ID `32d648d8-16bb-4004-8984-82add7ab2229`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00034-vff`**（100% トラフィック、`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)・`/faq` (`200`)・`/pricing` (`200`)・`/login` (`200`)
  - 未認証 0バイト HTTP 404：`/projects`・`/clash-check`・`/nonexistent-check-t63` すべて `status=404`, `bytes=0`, `cl=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`

### 変更ファイル一覧
- `src/lib/cad/premodel-layout.ts`
- `src/lib/cad/model-25d.ts`
- `src/lib/cad/model-viewer-3d.ts`
- `src/components/PreModelLayoutCanvas.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

---

## 64. 除外済み線分の表示・薄く表示モード・ポップアップ整合性修正（2026-12-24）

> 注記：同一改修指示文の項目2〜6（3D回転・ラベル同期、不要な立ち上がり抑制、`z=0` 基準線化、接合線端点統一・ピル非重複、カード設計実線コントラスト統一、スマホ上部ツールバー整理）はセクション63（コミット `41a6739` / 本番リビジョン `fitcad-00034-vff`）で実装・検証・デプロイ済み。本セクションは項目1の対応記録。

### 実装内容
1. **表示ドキュメント生成の純粋関数化・レイヤー可視性正規化・描画順3層化**（`src/lib/cad/drawing-views.ts`, `src/components/DrawingViewExtractorModal.tsx`）
   - `buildExtractorDisplayDocument` を追加し、`DrawingViewExtractorModal.tsx` の `displayCadData` 構築を集約。
   - `layers` の `visible` を表示側で `true` に正規化し、元図面で非表示だったレイヤーが `薄く表示` や `表示` 時に黙って消える不具合を解消。
   - `exclusionReasonMap` に含まれる全要素が3状態トグル（`薄く表示`: `EXTRACTOR_DIM_COLOR` で必ず減光描画 / `消す`: 完全非表示 / `表示`: 元色表示）に厳密に従うよう統一。
   - 描画配列を `[除外済み下層 → 参照線/テキスト → 有効最前面]` の3バケットに分離し、同一座標に重複線分があっても除外線が有効線の上に描画されないよう統一。
   - `ExtractorTextDisplayMode`（`"clear" | "dim" | "hide"`）を型分離し、テキスト3状態トグルと完全整合。
2. **元CAD属性参照・有効優先ヒットテスト**（`src/lib/cad/drawing-views.ts`, `src/components/DrawingViewExtractorModal.tsx`）
   - `findNearestEntityAtPoint` に `sourceCadData` / `excludedEntityIds` オプションを追加。
   - 距離判定は `displayCadData`（表示中の要素のみ）、属性解決（色・線種・レイヤー・カテゴリ）は元図面 `sourceCadData` の実エンティティから取得し、減光色 `rgba(148, 163, 184, ...)` がポップアップへ漏れて `同じ色を除外 (0)` になる問題を解消。
   - 同一座標の重複線分では有効要素（最前面描画）を除外要素（下層描画）より優先して選択。
   - 矩形ドラッグ選択および `hide` モード判定も `manualExcludedSet` から `exclusionReasonMap` 基準へ統一。
3. **ポップアップアクション整合性（除外中要素での復元優先・個別除外非表示）**（`src/lib/cad/drawing-views.ts`, `src/components/DrawingViewExtractorModal.tsx`）
   - `resolveDesignPopoverActions` を追加。
   - 除外済み要素（個別除外／レイヤー除外／色除外／線種除外）では `この要素を個別除外 (Delete)` を表示せず、原因に対応する復元ボタン（例：`レイヤーを有効に戻す (N)`）を最上部のプライマリボタンとして表示し、ボタン重複を排除。
   - 描画時にも元エンティティ属性（`getEntityEffectiveAttributes`）から色スウォッチ・カラーコード・`matchColorCount`・トグル引数を解決し、色/線種除外判定を正規化比較に統一。

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・環境変数追加なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証（`scripts/verify-model-hierarchy-3d.ts`）：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（新規セクション13：`dim`/`hide`/`show` 3状態反映と非表示レイヤー正規化、重複線分の描画順と有効優先ヒットテスト、除外済み線分クリック時の元CAD色 `#ffffff` 保持、レイヤー除外時の `toggle_layer` プライマリ化・`exclude_one` 非表示・重複なしを含む全13セクション PASS）。
- クリーンルーム商標・中黒チェック：他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**、UIラベル中黒（`・`）**0件**。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564図形同期 OK、拒否0件、巨大円0件）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- GitHub `origin/main` プッシュ（コミット `6342f59`）→ Cloud Build トリガー `fitcad-main-deploy`（`asia-northeast1`、ビルド ID `b2ed49d8-54f2-475f-9bce-e8f2f9086d85`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00035-ljr`**（100% トラフィック、`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)・`/faq` (`200`)・`/pricing` (`200`)・`/login` (`200`)
  - 未認証 0バイト HTTP 404：`/projects`・`/clash-check`・`/nonexistent-check-t64` すべて `status=404`, `bytes=0`, `cl=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`

### 変更ファイル一覧
- `src/lib/cad/drawing-views.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

---

## 65. 平面図XY両端表示と向き保持・オフセットカーソル近傍UI・DXF読込修正（2026-12-24）

### 実装内容
1. **平面図（伏図）カードの `X` / `Y` ラベル両端表示と接続側（`anchorSide`）保持**（`src/lib/cad/drawing-views.ts`, `src/lib/cad/premodel-layout.ts`, `src/lib/cad/model-25d.ts`, `src/components/PreModelLayoutCanvas.tsx`）
   - `GridAnchorSide`（`"top" | "bottom" | "left" | "right"`）を定義し、`PreModelGridConnection`（`fromAnchorSide` / `toAnchorSide`）および `SectionViewAnchor.anchorSide` に往復正規化対応で保持。
   - `resolveGridBadgeAnchorsForEntry` により平面図カードの `X` 系縦線は `top`/`bottom` 両端、`Y` 系横線は `left`/`right` 両端にラベルバッジを描画・個別操作可能化。
   - `selectBestGridConnectionAnchors` により指定側または相手カードへ近い側の端バッジへ接合線・ピンク破線を接続し、図面本体を横切らないように制御。全バッジをピル障害物に登録。
   - `resolveConnectedSectionAxisAndLabel` / `applyRecommendedAlignmentToViews` / `build25DScene` を連携し、`anchorSide`（例: `Y1-Y2` の `left`/`right`、`X1-X2` の `top`/`bottom`）に応じた 3D 配置位置（`planeX`/`planeY`）と `VerticalPlanePrimitive.anchorSide` へ伝播。
2. **オフセット機能のカーソル近傍オーバーレイ（ダイナミック入力）**（`src/lib/cad/cursor-overlay.ts`, `src/components/CursorDynamicInputOverlay.tsx`, `src/lib/cad/operations.ts`, `src/app/editor/[drawingId]/CadEditorClient.tsx`）
   - 共通座標算出ヘルパー `computeClampedCursorOverlayPosition`（画面右端・下端で左/上へ自動折り返し＋クランプ）と疎結合UI `CursorDynamicInputOverlay` を新設（既存ダイナミック入力HUDにもクランプ適用）。
   - `offsetSourceId` 選択中に、カーソル側へオフセット予定線の破線半透明ゴーストをリアルタイム描画（元図形をまたぐと即反転、距離 0 以下時は非表示ガード）。
   - ポインター近傍の距離入力欄と下部ステータスバー `距離(mm)` / 上部入力欄を双方向同期し、Enter またはクリックで確定。入力中はグローバル単キーショートカットを抑制。
3. **DXF 読み込み不具合の修正（MTEXT制御コード・線種・全レイヤー・レイヤー色）**（`src/lib/cad/jww-dxf.ts`, `src/lib/cad/renderer.ts`, `src/lib/cad/geometry.ts`）
   - `normalizeDxfMtextToPlainText` を追加し、`\pxql;` 等の段落書式、`\f...;` / `\C...;` / `\H...;` 等のインライン制御、`\S...;`、`\L`/`\l`、`{}` を除去し、`\P`→改行 `\n`・`\U+XXXX`・建築記号を正規化。`renderer.ts` / `geometry.ts` を複数行テキスト描画および外接矩形計算に対応。
   - `mapDxfAciToHex`（ACI 1〜255 網羅・ACI 7 は `#ffffff`）および `mapDxfTrueColorToHex`（グループコード `420` 優先）を実装し、`LWPOLYLINE` の色 `"BYLAYER"` 固定バグも解消。
   - `classifyDxfLtypePattern`（コード `49` ダッシュ長解析）および `mapDxfLtypeToLineStyle`（`HIDDEN`, `DASHED`, `CENTER`, `DOT`, `ACAD_ISO*`, `JIS_02` 等）を実装し、`LAYER` テーブルが `LTYPE` より前にある場合も2パス再評価で厳密反映。
   - `LAYER` テーブル全件抽出（上限なし・初期ダミーレイヤー置換・負ACI非表示・フリーズ/ロック・線幅反映）、`BLOCKS` 定義収集と `INSERT` 展開、`POLYLINE`+`VERTEX`..`SEQEND` 読込に対応。

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・環境変数追加なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証：
  - `npx tsx scripts/verify-model-hierarchy-3d.ts`：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（新規セクション14：平面図両端バッジ、`selectBestGridConnectionAnchors` 最短/指定側、`anchorSide` 正規化往復、`build25DScene` 西/東配置、`computeClampedCursorOverlayPosition` 折り返しクランプを含む全14セクション PASS）。
  - `npm run verify:jww`：PASS（新規セクション5 `verify:dxf-rich`：MTEXT改行・制御コード、6レイヤー全件・ACI/TrueColor、`HIDDEN`/`CENTER`/`DOT`/カスタム `LTYPE`、エンティティ個別線種/色、および公式サンプル15件 22,564図形同期 OK）。
- クリーンルーム商標・中黒チェック：他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**、UIラベル中黒（`・`）**0件**。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run build`：PASS（全67ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- GitHub `origin/main` プッシュ（コミット `ee843b8`）→ Cloud Build トリガー `fitcad-main-deploy`（`asia-northeast1`、ビルド ID `2ea4d55e-d60c-4ff0-aedc-05680bc3225d`）全ステップ `SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00036-gvs`**（100% トラフィック、`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)・`/faq` (`200`)・`/pricing` (`200`)・`/login` (`200`)
  - 未認証 0バイト HTTP 404：`/projects`・`/clash-check`・`/nonexistent-check-t65` すべて `status=404`, `bytes=0`, `cl=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`

### 変更ファイル一覧
- `src/lib/cad/drawing-views.ts`
- `src/lib/cad/premodel-layout.ts`
- `src/lib/cad/model-25d.ts`
- `src/components/PreModelLayoutCanvas.tsx`
- `src/lib/cad/cursor-overlay.ts`（新規）
- `src/components/CursorDynamicInputOverlay.tsx`（新規）
- `src/lib/cad/operations.ts`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/lib/cad/jww-dxf.ts`
- `src/lib/cad/renderer.ts`
- `src/lib/cad/geometry.ts`
- `scripts/verify-model-hierarchy-3d.ts`
- `scripts/verify-jww-dxf.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

---

## 66. 特商法表記の修正・Stripe サンドボックス疎通準備（2026-12-24）

### 実装内容
1. **特定商取引法に基づく表記の修正**（`src/lib/legal.ts`）
   - `DEFAULT_LEGAL_NOTICE.paymentMethods` の表記を `銀行振込（法人年額契約のみ / Stripe バーチャル口座）` から **`銀行振込（年額契約のみ）`** へ変更。
   - `normalizeLegalNoticeConfig` にも旧文言の正規化置換を追加し、DB（`SystemConfig.legalNoticeJson`）に旧文言が残っていても本番表示で確実に置換されるよう対応。
2. **Stripe Webhook ルート互換追加と 6 イベント完全対応**（`src/app/api/stripe/webhook/route.ts`, `src/app/api/webhooks/stripe/route.ts`, `src/proxy.ts`）
   - 既存ルート `/api/webhooks/stripe` を互換維持したまま、Stripe サンドボックス登録先 `https://fitcad.app/api/stripe/webhook`（送信先名: `fitcad-webhook-sandbox`）向けの互換ルート `src/app/api/stripe/webhook/route.ts` を追加。
   - `src/proxy.ts` で `/api/stripe/webhook` および `/api/webhooks/stripe` の双方を **`POST` かつ `stripe-signature` ヘッダ必須**（GET や署名なし POST は 0 バイト HTTP 404）に設定。
   - リッスン対象 6 イベント（`checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_succeeded`, `invoice.payment_failed`）＋ `invoice.paid` の全件を処理可能化。
   - `extractInvoiceSubscriptionId` を追加し、Stripe 新 API 仕様の `parent.subscription_details.subscription` フォールバックに対応。
3. **内税（`inclusive` / 税込価格）整合と価格 ID 環境変数名の拡充**（`src/app/api/billing/checkout/route.ts`, `src/lib/stripe.ts`, `src/lib/plans.ts`, `.env.example`）
   - `checkout/route.ts` の `price_data` フォールバック生成時、および `stripe.ts` の `syncCustomStripePriceForTenant` の双方に **`tax_behavior: "inclusive"`**（税込価格前提・二重課税防止）を明示。
   - `checkout/route.ts` 内の不要コメント（`Stripe バーチャル口座`）を整理。
   - `src/lib/plans.ts` および `.env.example` に全有料プラン向けの `price_...` 環境変数キーを整理（実キー値は未収録）。

### Cloud Run / Secret Manager 設定用の環境変数一覧（実値なし）
- **Secret Manager 登録推奨（機密値）**:
  - `STRIPE_SECRET_KEY`（サンドボックス: `sk_test_...` / 本番: `sk_live_...`）
  - `STRIPE_WEBHOOK_SECRET`（`fitcad-webhook-sandbox` の署名シークレット `whsec_...`）
- **Cloud Run 環境変数（またはビルド引数・Secret Manager）**:
  - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`（サンドボックス: `pk_test_...` / 本番: `pk_live_...`）
  - プラン別 Price ID（Stripe ダッシュボード側で `tax_behavior: inclusive` / 日本円税込で作成）:
    - `STRIPE_PRICE_PERSONAL_MINI`
    - `STRIPE_PRICE_PERSONAL_BASIC`
    - `STRIPE_PRICE_PERSONAL_ADFREE`
    - `STRIPE_PRICE_PERSONAL_PRO`
    - `STRIPE_PRICE_PERSONAL_MAX`
    - `STRIPE_PRICE_CORP_MINI_MONTHLY` / `STRIPE_PRICE_CORP_MINI_ANNUAL`
    - `STRIPE_PRICE_CORP_BASIC_MONTHLY` / `STRIPE_PRICE_CORP_BASIC_ANNUAL`
    - `STRIPE_PRICE_CORP_PRO_MONTHLY` / `STRIPE_PRICE_CORP_PRO_ANNUAL`
    - `STRIPE_PRICE_CORP_STANDARD_MONTHLY` / `STRIPE_PRICE_CORP_STANDARD_ANNUAL`
- **設定手順（GCP）**:
  1. Secret Manager に `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` を作成し、サービスアカウント `fitcad-cloudrun@fitcad.iam.gserviceaccount.com` へ `roles/secretmanager.secretAccessor` を付与する。
  2. `cloudbuild-fitcad.yaml` の `--set-secrets` に `STRIPE_SECRET_KEY=STRIPE_SECRET_KEY:latest,STRIPE_WEBHOOK_SECRET=STRIPE_WEBHOOK_SECRET:latest` を追記し、必要な `STRIPE_PRICE_*` を `--set-env-vars` へ設定する（`NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` はビルド引数にも設定）。
  3. 疎通確認後、料金公開切替時に `src/lib/plans.ts` の `PAID_PLANS_COMING_SOON` を制御する。

### DBスキーマ・環境変数実値変更
- なし（DBマイグレーション不要・リポジトリへの実キー値追加なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（`verify:dxf-rich`＋公式サンプル15件 22,564図形同期 OK）
  - `npm run build`：PASS（全68ルート正常ビルド、`/api/stripe/webhook` および `/api/webhooks/stripe` の双方出力確認）
- クリーンルーム商標・中黒・シークレット混入チェック：**すべて 0 件**。
- GitHub `origin/main` プッシュ（コミット `fb84b45`）→ Cloud Build トリガー `fitcad-main-deploy`（`asia-northeast1`、ビルド ID `86f5297d-477d-402c-86c4-b010ca5c0e42`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00037-fqp`**（100% トラフィック、`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)・`/faq` (`200`)・`/pricing` (`200`)・`/login` (`200`)・`/legal` (`200`)
  - **`/legal` 文言検証**：`銀行振込（年額契約のみ）` **あり** / `バーチャル口座` **なし**
  - ステルス 0バイト HTTP 404：`GET /projects`・`GET /clash-check`・`GET /nonexistent-check-t66`・`GET /api/stripe/webhook`・`GET /api/webhooks/stripe`・`POST(署名なし) /api/stripe/webhook` すべて `status=404`, `bytes=0`, `cl=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`

### 変更ファイル一覧
- `src/lib/legal.ts`
- `src/app/api/stripe/webhook/route.ts`（新規）
- `src/app/api/webhooks/stripe/route.ts`
- `src/proxy.ts`
- `src/app/api/billing/checkout/route.ts`
- `src/lib/stripe.ts`
- `src/lib/plans.ts`
- `.env.example`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


---

## 67. 平面図(上階)の分類追加・高さ簡易固定での3D半透明立ち上げ（2026-12-24）

### 実装内容
1. **図面分類 `平面図(上階)`（`upper_plan`）の追加と高さ項目保持**（`src/lib/cad/drawing-views.ts`, `src/components/DrawingViewExtractorModal.tsx`）
   - `DrawingViewKind` に `"upper_plan"` を追加し、表示名を **`平面図(上階)`**（中黒なし、アクセントカラー `#2dd4bf`）として登録。
   - 簡易固定高さ項目として `baseHeightMm`（既定値 `400` mm）および `wallHeightMm`（既定値 `2400` mm）を `DrawingViewDefinition` へ追加し、`normalizeDrawingViews` で永続化・往復保持に対応。
   - `isPlanLikeViewKind` ヘルパーを追加し、`plan` と `upper_plan` で平面系処理を共通化。
   - モデルパーツ属性インライン編集 UI に `開始高さ (mm)` および `立ち上がり高さ (mm)` 入力欄を追加（`upper_plan` 選択時のみ表示）し、カード上に `GL+{base}〜{base+wall}mm` バッジを表示。
2. **モデル前配置キャンバスでの通り芯接続・視覚識別**（`src/lib/cad/premodel-layout.ts`, `src/components/PreModelLayoutCanvas.tsx`）
   - `resolvePlanToPlanAlignment`（`PlanToPlanAlignmentResult`）を追加し、基礎 `平面図` の X / Y 通り芯座標へ `平面図(上階)` を 2点スパン拡縮または 1点平行移動で整合配置するロジックを実装。
   - `PreModelLayoutCanvas` で `isPlan: isPlanLikeViewKind(part.view.kind)` とし、`X` / `Y` 通り芯両端バッジおよび `anchorSide` 接続ロジックを再利用。
   - サイドバーおよびキャンバスカードのヘッダーに `[上階 H:...]` 表示とティール系バッジ・サムネイル色（`#99f6e4`）を適用し、基礎平面図と視覚的に区別。
3. **3D 半透明壁立ち上げと `上階壁を表示` トグル**（`src/lib/cad/model-25d.ts`, `src/lib/cad/model-viewer-3d.ts`, `src/components/ModelViewer3DCanvas.tsx`）
   - `UPPER_PLAN_WALL_COLOR = "#7dd3fc"`、`Box3DPrimitive.isUpperPlanWall`、`Scene25D.stats.upperPlanPrimitiveCount` を追加。
   - `build25DScene` の Pass 1 で `isPlanLikeViewKind` をスキップし、Pass 3 で `upper_plan` の有効線分・円を `resolvePlanToPlanAlignment` で水平整合したうえで、`zMin = baseHeightMm` 〜 `zMax = baseHeightMm + wallHeightMm`（壁厚 `130` mm）の半透明ライトブルー壁として生成。
   - `model-viewer-3d.ts` に `Render3DOptions.showUpperPlanWalls` を追加し、ON 時は半透明面（`alpha = darkCanvas ? 0.22 : 0.28`）＋強調エッジ線で描画、OFF 時は非表示化。
   - `ModelViewer3DCanvas.tsx` に `showUpperPlanWalls` / `onToggleUpperPlanWalls`（既定内部状態 `true`）と **`上階壁を表示`** トグルボタン（`data-testid="toggle-upper-plan-walls-btn"`、`hasUpperPlanWalls` 時のみ表示）を追加。

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・環境変数変更なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証：
  - `npx tsx scripts/verify-model-hierarchy-3d.ts`：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（新規セクション15：`upper_plan` ラベル、既定/任意高さ永続化、両端バッジ、基礎平面図への X / Y オフセット整合、`zMin=500` / `zMax=3100`、`isUpperPlanWall=true`、`UPPER_PLAN_WALL_COLOR`、`stats.upperPlanPrimitiveCount` を含む全15セクション PASS）。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（`verify:jww`, `verify:jww-v803`, `verify:dxf`, `verify:dxf-rich`、公式サンプル15件 22,564要素 OK）
  - `npm run build`：PASS（全68ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- クリーンルーム商標・中黒チェック：`git diff src/` にて他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**、UIラベル中黒（`・`）**0件**。
- GitHub `origin/main` プッシュ（コミット `7cad2a5`）→ Cloud Build トリガー `fitcad-main-deploy`（`asia-northeast1`、ビルド ID `1d7abc31-87d6-4fcd-aad6-546e9c097084`）全4ステップ（`docker-build` / `docker-push-build` / `docker-push-latest` / `cloud-run-deploy`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00038-xh2`**（100% トラフィック、`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)・`/faq` (`200`)・`/pricing` (`200`)・`/login` (`200`)・`/legal` (`200`)
  - ステルス 0バイト HTTP 404：`/projects`・`/clash-check`・`/nonexistent-check-t67` すべて `status=404`, `bytes=0`, `cl=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`, `x-powered-by: null`（注: 応答の `content-type: text/html` を観測）。

### 変更ファイル一覧
- `src/lib/cad/drawing-views.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `src/lib/cad/premodel-layout.ts`
- `src/components/PreModelLayoutCanvas.tsx`
- `src/lib/cad/model-25d.ts`
- `src/lib/cad/model-viewer-3d.ts`
- `src/components/ModelViewer3DCanvas.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


---

## 68. 断面図のGL=0基準線定義・平面図(上階)ラベル整理（2026-12-24）

### 実装内容
1. **断面図 `GL=0` 基準線（Z原点）の既定位置見直しと共通ヘルパー追加**（`src/lib/cad/drawing-views.ts`, `src/lib/cad/premodel-layout.ts`, `src/lib/cad/model-25d.ts`）
   - `DEFAULT_SECTION_GL_Y_RATIO = 0.75`（下端から75%＝上端寄り25%）および共通ヘルパー（`computeDefaultSectionGlY`, `resolveSectionGlY`, `computeSectionGlRatioFromBottom`, `setSectionGlDatumY`, `extractHorizontalEntityY`）を追加。
   - `normalizeDrawingViews` で断面図の `sectionAnchor.y` が未指定の場合に下端（`cropBounds.y`）ではなく `computeDefaultSectionGlY`（上寄り75%）を既定値とするよう改善。
   - `applyRecommendedAlignmentToViews` で平面系判定を `isPlanLikeViewKind` へ統一し、断面図の通り芯整合時に `sectionAnchor.y` を縦通り芯中点 `midY` で上書きせず保持（未設定時は既定75%）するよう修正。
   - `model-25d.ts` の `build25DScene` Pass 1 で `resolveSectionGlY(view)` を使用し、基礎断面で `GL=0` より下の基礎本体をマイナスZとして基礎伏図へ正確に伝播しつつ、`平面図(上階)` は数値パラメータ（`baseHeightMm` / `wallHeightMm`）のみでプラスZ立ち上げを維持。
2. **モデルパーツ管理画面・モデル前配置での `GL=0` 操作UI追加**（`src/components/DrawingViewExtractorModal.tsx`, `src/components/PreModelLayoutCanvas.tsx`）
   - `DrawingViewExtractorModal`（断面図・詳細図のみ表示、平面図・平面図(上階)では非表示）:
     - 2Dキャンバス上にオレンジ破線（`#f97316`）と両端 `GL=0` バッジ（左端に `+` / `-` 方向表示・`↕ GL=0` ドラッグ移動対応）を描画。
     - クリーンアップツールバーに `GL=0 指定` モード（水平線スナップまたは任意Yクリックで設定）、右ペイン上部に **`GL=0 基準線`** パネル（相対位置表示、4プリセット `上端 (100%)` / `上寄り (75%)` / `中央 (50%)` / `下端 (0%)`、`GL基準 Y` 数値入力）、要素ポップオーバーに **`この線を GL=0 基準線に設定`** ボタン（水平線のみ）、左カードに `GL=0 上端から XX%` バッジを追加。
     - Undo / Redo（`sectionAnchor` 保存・復元）、範囲編集時の `GL=0` 保持/再計算、図面種別変更時のアンカークリーンアップに対応。
   - `PreModelLayoutCanvas`:
     - 配置済み断面図・詳細図カード上にオレンジ破線とドラッグハンドル（`↕GL=0`、`handleGlHandlePointerDown`）を追加し、平面図・平面図(上階)カードには一切表示しないよう整理。
3. **`平面図(上階)` の高さ入力ラベル明確化**（`src/components/DrawingViewExtractorModal.tsx`, `src/lib/cad/drawing-views.ts`）
   - `開始高さ (mm)` → **`下端高さ GL基準 (mm)`**
   - `立ち上がり高さ (mm)` → **`壁高さ (mm)`**
   - カード上のバッジ表示 **`GL+{base}〜{base+wall}mm`** はそのまま維持。

### DBスキーマ・環境変数変更
- なし（DBマイグレーション不要・環境変数変更なし）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動。
- 単体検証：
  - `npx tsx scripts/verify-model-hierarchy-3d.ts`：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（新規セクション16：既定75%、`setSectionGlDatumY` による平面図非変更、`applyRecommendedAlignmentToViews` での `sectionAnchor.y` 保持、基礎断面 `GL=0` 上端配置時のマイナスZ `[-1400..0]` ＋ `平面図(上階)` `[400..2800]` 整合・`GL=0` シフト時の追従を含む全16セクション PASS）。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（`verify:jww`, `verify:jww-v803`, `verify:dxf`, `verify:dxf-rich`、公式サンプル15件 22,564要素 OK）
  - `npm run build`：PASS（全68ルート正常ビルド、マニュアル `sig=07f8bb2dff30` 最新）
- クリーンルーム商標・中黒チェック：`git diff src/` にて他社登録商標（`AutoCAD` / `Autodesk` / `Jw_cad` / `jw_win`）**0件**、UIラベル中黒（`・`）**0件**。
- GitHub `origin/main` プッシュ（コミット `d0edf1e`）→ Cloud Build トリガー `fitcad-main-deploy`（`asia-northeast1`、ビルド ID `39d2b4f2-d3e9-4bed-aaad-8b2a8fe92219`）全4ステップ（`docker-build` / `docker-push-build` / `docker-push-latest` / `cloud-run-deploy`）`SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00039-cjk`**（100% トラフィック、`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `/` (`200`)・`/faq` (`200`)・`/pricing` (`200`)・`/login` (`200`)・`/legal` (`200`)
  - ステルス 0バイト HTTP 404：`/projects`・`/clash-check`・`/nonexistent-check-t68` すべて `status=404`, `bytes=0`, `cl=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`, `x-powered-by: null`（注: 応答の `content-type: text/html` を観測）。

### 変更ファイル一覧
- `src/lib/cad/drawing-views.ts`
- `src/lib/cad/premodel-layout.ts`
- `src/lib/cad/model-25d.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `src/components/PreModelLayoutCanvas.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


---

## 69. 料金ページ・特商法・問い合わせ受信/返信・プロジェクト数制限・3D図面シート配置と表示切替（2026-12-24）

### 実装内容
1. **料金ページ（`/pricing`）の改修・レスポンシブ対応**（`src/lib/plans.ts`, `src/app/(public)/pricing/page.tsx`）
   - 初期ユーザー数の直下に **`図面/容量`**（`Trial`: `10図面 / 10MB`、`Mini`: `1,000図面 / 5GB`、`Basic`: `10,000図面 / 50GB`、`Pro`: `50,000図面 / 100GB`）および **`プロジェクト数（作業用除く）`**（`Trial`: `1`、`Mini` / `Basic` / `Pro`: `無制限`）を追加。
   - 「複数現場レビュー管理」を **`タスク管理（現場での絞り込み）`** へ名称変更（`Trial` / `Mini` 対象外、`Basic` / `Pro` 対応を維持）。
   - **PC / タブレット（`hidden md:block`）**: `table-fixed w-full min-w-[720px]` ＋ 5列各20%固定 `<colgroup>` ＋ 左端列 `sticky left-0` 固定。同一テーブル内の **オプション追加費用** 行で `colSpan={2}`（`比較項目`＋`Trial` 結合、`Trialは対象外` 注記）を採用し、`ユーザー追加` / `図面/容量追加` / `干渉モデル利用数追加` の3項目を上下ズレなく表示。
   - **スマホ（`md:hidden`）**: プラン別の縦積みカード表示＋ **`オプション追加費用（Trial対象外）`** カードへ自動切替。
   - 下部リンクバーに「お問い合わせフォーム」リンクを追加。
2. **プロジェクト数制限（`作業用` を除く）**（`src/lib/plans.ts`, `src/app/api/projects/route.ts`, `src/app/projects/ProjectsClient.tsx`）
   - `getMaxNonWorkProjectsForPlan` を追加（`PERSONAL_FREE` / `CORP_FREE`: `1`、有料プラン: `null`［無制限］）。
   - `GET /api/projects` で `nonWorkProjectCount` / `maxNonWorkProjects` を返却し、`POST /api/projects` で上限超過時は HTTP `403`（`code: "PROJECT_LIMIT_REACHED"`）を返却。
   - 新規プロジェクト作成モーダルで上限到達時に警告バナー（「料金ページ」「契約設定」リンク付き）を表示し、作成ボタンを無効化。
3. **特定商取引法に基づく表記（`/legal`）・プライバシー・公開ナビ整理**（`src/app/(public)/legal/page.tsx`, `src/app/(public)/privacy/page.tsx`, `src/components/PublicSiteShell.tsx`, `src/lib/legal.ts`）
   - 販売価格欄から `10図面 10MB` 等の詳細記述を削除し、「各プランの『料金ページ』に表示された価格（税込）に準じます。」（テキストリンク）へ整理。
   - 未有効メールアドレス表示を撤去し、「『お問い合わせフォーム』よりご連絡ください。」（テキストリンク）へ統一（`privacy/page.tsx` も同様、本文内URLパス直書きゼロ）。
   - ヘッダーおよびフッターに「お問い合わせ」リンクを追加、`LEGAL_INFO.businessHours` の中黒を除去。
4. **お問い合わせフォーム & `sysadmin` 問い合わせ管理（受信・履歴・返信）**
   - **DBスキーマ / Migration 17**: `prisma/schema.prisma` および `prisma/migrations/20261224163000_add_contact_inquiries/migration.sql` に `enum InquiryStatus`（`OPEN` / `IN_PROGRESS` / `CLOSED`）、`ContactInquiry`、`ContactInquiryReply`（`onDelete: Cascade`）を追加。ローカル PostgreSQL および本番 Cloud SQL（`fitcad-db`）の双方に **全17マイグレーション適用済**。
   - **メール送信抽象化（`src/lib/mailer.ts`、`.env.example`）**: Resend（`RESEND_API_KEY`）と SendGrid（`SENDGRID_API_KEY`）を環境変数で自動切替。**現在、リポジトリ・Cloud Run 環境にはメール送信プロバイダ未設定**のため、未設定時は安全に `RECORD_ONLY`（DBへ返信履歴のみ保存・UI上へ明示）として動作する。
     - 本番で直接メール送信を有効化する場合は、Secret Manager へ `RESEND_API_KEY`（または `SENDGRID_API_KEY`）を登録し、Cloud Run に `--set-secrets` と `MAIL_FROM`（例: `FitCAD 運営事務局 <no-reply@fitcad.app>`）、必要に応じて `MAIL_PROVIDER` / `MAIL_REPLY_TO` を設定する。
   - **公開ルート**: `src/app/(public)/contact/page.tsx`、`ContactFormClient.tsx`、`POST /api/public/contact`（`zod` 検証＋ハニーポット＋GET等は0バイト404）。
   - **`sysadmin` 管理画面**: `/api/sysadmin/inquiries`、`/[inquiryId]`、`/[inquiryId]/reply` および `SysadminClient.tsx` の **`問い合わせ管理`** タブ（未対応件数バッジ、ステータス絞り込み・更新、検索、2ペイン一覧/詳細、返信スレッド履歴、宛先直接返信フォーム）。
5. **3Dビューの2D図面シートオフセット配置と表示ON/OFF切替**（`src/lib/cad/model-25d.ts`, `src/lib/cad/model-viewer-3d.ts`, `src/components/ModelViewer3DCanvas.tsx`）
   - `build25DScene` Pass 4 でコア建物 `scene.bounds` を保ったまま、断面図シート（`verticalPlanes`）を上下左右の外側へオフセット配置、基礎 `plan` シートを地中側（モデル最下端より下）、`upper_plan` シートを空側（モデル最上端より上）へ配置し、薄い破線ガイド線で本体と接続。
   - `ModelViewer3DCanvas` に **`2D図面シート`** 一括ON/OFFボタンおよび **`図面切替`** ポップオーバー（一括表示、`断面図` / `平面図と伏図` の種別切替、個別パーツごとのON/OFFチェックボックス）を追加。

### DBスキーマ・環境変数変更
- **DBマイグレーション（Migration 17）**: `prisma/migrations/20261224163000_add_contact_inquiries/migration.sql` を追加し、ローカル PostgreSQL および本番 Cloud SQL（`fitcad:asia-northeast1:fitcad-db`）へ `npx prisma migrate deploy` で適用完了。
- **環境変数テンプレート（`.env.example`）**: `MAIL_PROVIDER`, `MAIL_FROM`, `MAIL_REPLY_TO`, `RESEND_API_KEY`, `SENDGRID_API_KEY`（空プレースホルダのみ、実キー未収録）。

### 検証・本番デプロイ結果
- ローカル開発サーバー：指示に従い未起動（なお旧残存プロセス PID `18616` が Windows Prisma DLL をロックしていたため停止後 `prisma generate` を完了）。
- 単体検証：
  - `npx tsx scripts/verify-model-hierarchy-3d.ts`：`ALL_MODEL_HIERARCHY_3D_TESTS_PASSED`（新規セクション17：プラン別非作業用プロジェクト上限、断面シート外側オフセット＆ガイド線、地中/上空平面シート配置＆4隅ガイド線を含む全17セクション PASS）。
- 静的検証・ビルド：
  - `npx next typegen`：PASS
  - `npm run verify:i18n`：PASS（9言語 54キー）
  - `npx tsc --noEmit`：PASS
  - `npm run lint`：PASS（**0エラー・0警告**）
  - `npm run verify:jww`：PASS（公式サンプル15件 22,564要素 OK）
  - `npm run build`：PASS（全71ルート正常ビルド、マニュアル `sig=658bf958e33d`）
- コンプライアンスチェック：他社登録商標 **0件**、UI中黒（`・`）**0件**、公開本文のURLパス直書き **0件**。
- GitHub `origin/main` プッシュ（コミット `67080fb`）→ Cloud Build トリガー `fitcad-main-deploy`（`asia-northeast1`、ビルド ID `443123b2-06cf-4fe1-907a-b007b15bbf37`）全4ステップ `SUCCESS`。
- **本番 Cloud Run リビジョン番号**：**`fitcad-00040-zm6`**（100% トラフィック、`https://fitcad-miasbxdrcq-an.a.run.app` / `https://fitcad.app`）
- **本番 HTTP 確認（`https://fitcad.app`）**：
  - `200`: `/`・`/pricing`・`/legal`・`/faq`・`/login`・`/contact`
  - `/pricing` 内容検証：`図面/容量`・`タスク管理（現場での絞り込み）`・`オプション追加費用`・`table-fixed`・モバイルカードすべて **あり**
  - `/legal` 内容検証：`料金ページ`・`お問い合わせフォーム` **あり** / `10図面 10MB`・`support@fitcad.app` **なし**
  - ステルス 0バイト HTTP 404：`/projects`・`/clash-check`・`GET /api/public/contact`・`/api/sysadmin/inquiries`・`/nonexistent-check-t69` すべて `status=404`, `bytes=0`, `cl=0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`, `x-powered-by: null`（注: 応答の `content-type: text/html` を観測）。

### 変更・新規作成ファイル一覧
- `prisma/schema.prisma`
- `prisma/migrations/20261224163000_add_contact_inquiries/migration.sql`（新規）
- `.env.example`
- `src/lib/plans.ts`
- `src/lib/legal.ts`
- `src/lib/inquiries.ts`（新規）
- `src/lib/mailer.ts`（新規）
- `src/proxy.ts`
- `src/components/PublicSiteShell.tsx`
- `src/app/(public)/pricing/page.tsx`
- `src/app/(public)/legal/page.tsx`
- `src/app/(public)/privacy/page.tsx`
- `src/app/(public)/contact/page.tsx`（新規）
- `src/app/(public)/contact/ContactFormClient.tsx`（新規）
- `src/app/api/public/contact/route.ts`（新規）
- `src/app/api/projects/route.ts`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/api/sysadmin/inquiries/route.ts`（新規）
- `src/app/api/sysadmin/inquiries/[inquiryId]/route.ts`（新規）
- `src/app/api/sysadmin/inquiries/[inquiryId]/reply/route.ts`（新規）
- `src/app/sysadmin/SysadminClient.tsx`
- `src/lib/cad/model-25d.ts`
- `src/lib/cad/model-viewer-3d.ts`
- `src/components/ModelViewer3DCanvas.tsx`
- `src/generated/manual-data.json`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

## 70. passive event listener エラー解消 / JWW操作モード保存修正 / 図面一覧D&Dアップロード / 3D図面シート配置確認（2026-12-24）

### デプロイ情報
- 実装コミット: `513dcff`（`main`）
- Cloud Build: `39bb0547-fc55-4245-a72e-aeb9585b726c`（`asia-northeast1` / `SUCCESS` / `2026-12-24T07:55:36Z` → `08:01:36Z`）
- Cloud Run リビジョン: `fitcad-00041-79v`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション: なし

### 改修内容
1. **`passive event listener` エラーの一括解消**
   - `src/components/DrawingViewExtractorModal.tsx`: React合成イベントの `onWheel={handleWheel}` を廃止し、`useEffect` 内で `canvas.addEventListener("wheel", onWheel, { passive: false })` に置換（`e.cancelable` ガードおよび `removeEventListener` クリーンアップを実装）。
   - `src/app/editor/[drawingId]/CadEditorClient.tsx` / `src/app/v/[token]/PublicQrViewerClient.tsx` / `src/components/ModelViewer3DCanvas.tsx`: 既存の非パッシブ `wheel` / `touchmove` / `gesture*` リスナーの `preventDefault()` に `cancelable` ガードを追加。
   - `git grep -n -E "onWheel|onTouchStart|onTouchMove" src/` にて、React合成 `onWheel` が `src/` 全体で0件であることを確認。

2. **端末設定 `CAD操作モード (JWWスタイル)` の保存不具合修正**
   - 原因: `src/app/device-settings/DeviceSettingsClient.tsx` の `<select>` `onChange` 分岐で `row.key === "operationMode"` が欠落しており、選択変更がサイレントに無視されていた。
   - 修正: `type CadOperationMode` をインポートし、`else if (row.key === "operationMode")` 分岐を追加。
   - `src/components/AppPreferencesProvider.tsx`: `setDeviceSettings` 内でフォールバック state（`operationMode`）も現在端末プロファイル値へ即時同期するよう修正。

3. **図面一覧エリアへのファイルドラッグ＆ドロップアップロード（`/projects`）**
   - `src/app/projects/ProjectsClient.tsx`: `handleImportFile` のアップロード本体を `importDrawingFiles(selectedFiles: File[])` へ抽出し、ファイル選択ダイアログとD&Dで共通化（複数ファイル対応 / 拡張子検証 / 容量上限エラー表示を統一）。
   - 図面一覧コンテナ（0件表示およびテーブル表示の両方を内包）へ `data-testid="drawing-list-dropzone"` を設定し、`fileDragCounterRef` と `window` `dragend`/`blur` リセットにより子要素上のチラつきやオーバーレイ残留を防止。
   - `pointer-events-none` の破線半透明オーバーレイ（`data-testid="drawing-list-drop-overlay"`、`ここに図面ファイルをドロップしてアップロード` / `対応形式: DXF (.dxf) / JWW (.jww)（複数ファイル対応）`）を追加。
   - `isExternalFileDrag` により内部の図面行ドラッグ移動（`application/x-fitcad-drawings`）とOSファイルD&D（`Files`）を分離し、既存機能との競合を防止。

4. **3Dビューの2D図面シート外側オフセット配置と表示切替確認**
   - 既存実装（`src/lib/cad/model-25d.ts` Pass 4 / `src/lib/cad/model-viewer-3d.ts` / `src/components/ModelViewer3DCanvas.tsx`）にて、断面図シートの外側オフセットと破線ガイド線、基礎平面図の地中配置と上階平面図の上空配置および4隅ガイド線、`2D図面シート` 一括切替と `図面切替` ポップオーバー（種別ごと / 個別シートごとON/OFF）が動作していることを確認。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 18 として `operationMode` の連動/個別切替およびJSON往復正規化、非パッシブ `wheel` / `DeviceSettingsClient` / `ProjectsClient` D&D の静的回帰チェックを追加）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 54キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（JWW Ver.600 / Ver.803 / DXF / 参照15ファイル22,564要素）
- `npm run build`: PASS（71/71ページ生成）
- 差分コンプライアンスチェック（`git diff src/`）: 中黒（`・`）追加0件 / 他社登録商標0件
- 本番疎通確認:
  - `https://fitcad.app/` → HTTP `200`（`size=56473`）
  - `https://fitcad.app/nonexistent-stealth-check-70` → HTTP `404`（`size=0`、`Content-Length: 0`、`cache-control: no-store`、`x-robots-tag: noindex, nofollow, noarchive`）

### 変更ファイル
- `src/components/DrawingViewExtractorModal.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/components/ModelViewer3DCanvas.tsx`
- `src/app/device-settings/DeviceSettingsClient.tsx`
- `src/components/AppPreferencesProvider.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

## 71. 3D図面配置の左右上下アンカー判定 / 2D図面シート緑系色統一 / DXF辺基準ヒットテスト修正（2026-12-24）

### デプロイ情報
- 実装コミット: `85a433a`（`main`）
- Cloud Build: `9ec1660b-e97a-4d82-b47c-5dc96f23a555`（`asia-northeast1` / `SUCCESS` / `2026-12-24T08:09:31Z` → `08:14:38Z`）
- Cloud Run リビジョン: `fitcad-00042-hhd`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション: なし

### 改修内容
1. **3Dビューでの断面図オフセット方向のアンカー基準修正**
   - 図面名での左右上下判定は一切行わず、2D関連図（構成図）における基準図面の通り芯アイコン（`fromAnchorSide` / `toAnchorSide`）を3Dオフセット方向へ直接反映。
   - `src/lib/cad/premodel-layout.ts`（`resolveConnectedSectionAxisAndLabel`）:
     - 断面軸が `Y` の場合は `left` / `right`、`X` の場合は `top` / `bottom` の結線側カウントを優先。
     - 旧データで `fromAnchorSide` / `toAnchorSide` が未保存の場合のみ、2D関連図上の基準カード中心と断面カード中心の相対位置からフォールバック判定（`Y` 軸: 右は `right` / 左は `left`、`X` 軸: 上は `top` / 下は `bottom`）。
   - `src/lib/cad/model-25d.ts`:
     - Pass 4 の同側複数断面スタッガ間隔 `slotStepXY` を `450` → `700` に拡大し、同側に複数断面がある場合の重なりを防止。
   - `src/components/PreModelLayoutCanvas.tsx`:
     - `createConnection` 時に `resolveConnectedSectionAxisAndLabel` の `anchorSide` / `orientationAxis` を断面パーツの `sectionAnchor` へ即時同期。

2. **3Dビュー内の2D図面シート色統一（緑系）**
   - `src/lib/cad/model-25d.ts`: `DRAWING_SHEET_2D_COLOR = "#22c55e"` を追加し、断面図（`verticalPlanes`）および基礎伏図・上階平面図シート（`planSheets`）すべてへ統一適用。3Dモデル本体の色分け（対象階: オレンジ系 / 上階: 水色系 `#7dd3fc`）は維持。
   - `src/lib/cad/model-viewer-3d.ts`: `getDrawingSheetPalette(darkCanvas)` を追加し、2D図面シートの枠線・投影線分・ラベル枠・基準点ドット・基準点ラベル文字色を緑系（暗背景 `#22c55e` / `#4ade80`、明背景 `#15803d`）へ統一し、ガイド線（破線）は薄めの同系色（`rgba(74, 222, 128, 0.36)` / `rgba(22, 163, 74, 0.34)`）に統一。
   - `src/components/ModelViewer3DCanvas.tsx`: `2D図面シート` トグルと `図面切替` ポップオーバー内のバッジ（`断面` / `上空` / `地中`）を緑系（`emerald-*`）へ統一。

3. **DXF等の辺（エッジ）基準ヒットテスト修正**
   - `src/lib/cad/geometry.ts`:
     - `entityDistanceToPoint(ent, pt, tolerance)` を新設。閉じた矩形・ポリライン・多角形・雲マーク・ハッチング・円・円弧はすべて辺（線分・円周）からの最短距離のみで判定し、BBox内部・面（fill）のフォールバック判定を廃止（`text` のみ外接矩形判定＋重複線分優先マージン）。
     - `hitTestEntity` を `entityDistanceToPoint <= tolerance` に統一。
     - `pickEntityFromIndex` を修正し、配列順・描画順での打ち切りを廃止して距離最小の候補を優先選択（同距離のみ上位インデックス優先）。
   - `src/lib/cad/drawing-views.ts`（`findNearestEntityAtPoint`）: `polygon` の辺距離判定と `arc` の角度許容を追加し、厳密な距離最小優先（`d < bestDist - 1e-6`）へ修正。
   - `src/components/PreModelLayoutCanvas.tsx`: SVG設計円 `<circle fill="none">` に `pointerEvents="stroke"` を追加。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 19A: アンカー基準の左右上下配置・同側スタッガ・レガシー相対位置フォールバック、19B: 全2Dシート緑統一・本体色維持、19C: 閉じた矩形・ポリライン・円の内側非ヒットと最短距離優先）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 54キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS
- `npm run build`: PASS（71/71ページ生成）
- 差分コンプライアンスチェック（`git diff src/`）: UI中黒（`・`）追加0件 / 他社登録商標0件 / 不要なURLパス直書き0件
- 本番疎通確認:
  - `https://fitcad.app/` → HTTP `200`（`size=56473`）
  - `https://fitcad.app/nonexistent-stealth-check-71` → HTTP `404`（`size=0`、`Content-Length: 0`、`cache-control: no-store`、`x-robots-tag: noindex, nofollow, noarchive`）

### 変更ファイル
- `src/lib/cad/premodel-layout.ts`
- `src/lib/cad/model-25d.ts`
- `src/lib/cad/model-viewer-3d.ts`
- `src/components/ModelViewer3DCanvas.tsx`
- `src/components/PreModelLayoutCanvas.tsx`
- `src/lib/cad/geometry.ts`
- `src/lib/cad/drawing-views.ts`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

## 72. 図面取込 500（OOM）エラー解消 / Cloud Run 1Gi 増強 / FCファビコン追加（2026-12-24）

### デプロイ情報
- 実装コミット: `46a2d44`（`main`）
- Cloud Build: `0ff2b87f-dcd4-4c7e-9400-d568a77aaf5b`（`asia-northeast1` / `SUCCESS`）
- Cloud Run リビジョン: `fitcad-00043-ktj`（トラフィック 100% / `cpu=1;memory=1Gi`）
- 本番URL: `https://fitcad.app`
- DBマイグレーション: なし

### 調査結果（根本原因）
- Cloud Run ログにて、`POST /api/drawings/import` の全500エラー（`08:21:59Z` / `08:22:23Z` / `08:23:43Z` / `08:26:00Z`）が **メモリ上限超過（512 MiB 上限に対して 536〜563 MiB 使用）による OOM** であることを特定。
- 主な要因:
  1. `decodeAutoCp932OrUtf8` が Shift-JIS（CP932）の DXF ファイルに対して UTF-8 デコード文字列を丸ごと生成してから破棄し、二重にメモリを確保していた。
  2. `parseImportedCadBuffer` が `text.split(/\r?\n/)`・全 `pairs` 配列・不要な `HEADER`/`CLASSES`/`OBJECTS`/`HATCH` 等の `Map<number, string[]>` を同時保持していた。
  3. Cloud Run コンテナのメモリ上限が `512Mi` だった。
- `favicon.ico` 404 はアイコンファイル未配置および `src/proxy.ts` でのステルス 404 遮断が原因。

### 改修内容
1. **DXF パーサーの省メモリ化（`src/lib/cad/jww-dxf.ts`）**
   - `isValidUtf8Buffer(buffer)` によるゼロアロケーション UTF-8 バイト列検証を導入し、CP932 DXF の二重デコードを解消。
   - `parseImportedCadBuffer` をカーソルベースの単一パス・ストリーミング走査へ刷新し、全行 `split`・全 `pairs` 配列を廃止。利用コード（`USED_DXF_CODES`）および対応図形（`SUPPORTED_DXF_ENTITY_KINDS`）以外を割り当てなしでスキップし、展開完了後に `blockDefs` / `topEntities` を即時解放。
2. **取込 API 堅牢化・Cloud Run メモリ増強**
   - `src/app/api/drawings/import/route.ts`: 1ファイル 30MB 上限チェック、`parseFileToCadDoc` ヘルパー分離による `Buffer` 早期GC、`formData` 読込例外（400）および想定外例外（500 + `console.error`）のハンドリングを追加。全ファイル失敗/スキップ時は警告付き HTTP 400 を返却し UI に原因を表示。
   - `cloudbuild-fitcad.yaml`: `--memory=512Mi` → `--memory=1Gi` へ引き上げ（`cpu=1` / `min-instances=0` / `max-instances=3` は維持）。
3. **FC ファビコン追加・プロキシ許可**
   - `src/app/icon.svg`: ヘッダー左上の「FC」ロゴ準拠（ブルー角丸スクエア `#2563eb` / 白文字 `FC`）。
   - `src/app/favicon.ico`: 32×32 PNG 内包の正当な ICO バイナリ（243 bytes / マジック `0000010001002020`）。
   - `src/proxy.ts`: `PUBLIC_EXACT_PATHS` に `/favicon.ico` と `/icon.svg` を追加（`/robots.txt`・`/sitemap.xml`・未知パス・未認可APIの0バイト404は維持）。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 20: 大容量ダミー `HATCH`/`OBJECTS` を含むDXFストリーミング解析・空白保持・ICOヘッダ・プロキシ許可・`--memory=1Gi` 検証を追加）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 54キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 参照15ファイル22,564要素）
- `npm run build`: PASS（73/73ページ生成）
- 差分コンプライアンスチェック（`git diff src/`）: 中黒（`・`）追加0件 / 他社登録商標0件
- 本番疎通確認（`fitcad-00043-ktj` / `cpu=1;memory=1Gi`）:
  - `https://fitcad.app/` → HTTP `200`（`57003 bytes`）
  - `https://fitcad.app/favicon.ico` → HTTP `200`（`image/x-icon` / `243 bytes`）
  - `https://fitcad.app/icon.svg` → HTTP `200`（`image/svg+xml` / `374 bytes`）
  - `https://fitcad.app/nonexistent-stealth-check-72` → HTTP `404`（`0 bytes`, `Content-Length: 0`）
  - `POST https://fitcad.app/api/drawings/import`（未認証 / `Content-Length: 0`）→ HTTP `404`（`0 bytes`）

### 変更ファイル
- `src/lib/cad/jww-dxf.ts`
- `src/app/api/drawings/import/route.ts`
- `cloudbuild-fitcad.yaml`
- `src/app/icon.svg`（新規）
- `src/app/favicon.ico`（新規）
- `src/proxy.ts`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`

## 73. 料金ページの準備中プラン「図面/容量」表記を「準備中」へ統一（2026-12-25）

### デプロイ情報
- 実装コミット: `8508c7f`（`main`）
- Cloud Build: `38f2af57-20fa-435f-9b0b-74acadec1d41`（`asia-northeast1` / `SUCCESS` / `2026-12-24T23:48:47Z` → `23:54:29Z`）
- Cloud Run リビジョン: `fitcad-00044-xgh`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション: なし

### 改修内容
- `src/lib/plans.ts`（`PUBLIC_SHOWCASE_PLANS`）:
  - `Trial`: `10図面 / 10MB`（維持）
  - `Mini`: `1,000図面 / 5GB` → `準備中`
  - `Basic`: `10,000図面 / 50GB` → `準備中`
  - `Pro`: `50,000図面 / 100GB` → `準備中`
  - 料金ページ（上部プランカード・下部PC/タブレット比較表・モバイル比較カード）はいずれも `PUBLIC_SHOWCASE_PLANS` を共通参照しているため、全表示箇所へ自動反映。
  - `src/i18n/` および `src/app/` 内に仮数値が残っていないことを確認済み。
  - 他の項目（料金・初期ユーザー数・プロジェクト数・広告表示など）は現行のまま変更なし。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 21: `PUBLIC_SHOWCASE_PLANS` の `drawingsAndStorageLabel` 回帰チェックを追加）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 54キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS
- `npm run build`: PASS（73/73ページ生成）
- 差分コンプライアンスチェック（`git diff src/`）: 中黒（`・`）追加0件 / 他社登録商標0件
- 本番疎通確認:
  - `https://fitcad.app/pricing` → HTTP `200`（`96819 bytes` / `10図面 / 10MB` あり / `1,000図面`・`10,000図面`・`50,000図面`・`5GB`・`50GB`・`100GB` すべて 0件）
  - `https://fitcad.app/nonexistent-stealth-check-73` → HTTP `404`（`0 bytes`）

### 変更ファイル
- `src/lib/plans.ts`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 74. 文字機能のインライン編集・フローティング書式バー実装 ＋ 2D作図・編集機能の全体強化（2026-12-25）

### デプロイ情報
- 実装コミット: `7dd6af6`（`main`）
- Cloud Build: `c2f9bd7a-3588-4d04-ae39-f9e11e9978cc`（`asia-northeast1` / `SUCCESS` / `2026-12-25T03:22:04Z` → `03:27:56Z`）
- Cloud Run リビジョン: `fitcad-00045-xt8`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし

### 改修内容
1. **文字入力バグの根本修正とインライン文字編集・フローティング書式バー（`FloatingTextEditorOverlay.tsx` / `CadEditorClient.tsx` / `types.ts` / `renderer.ts` / `geometry.ts`）**
   - 下部パラメータ欄の通常フォーム入力に誤付与されていた `data-cad-control-input="true"` を撤去し（`dynDistInputRef` / `dynAngleInputRef` / `commandInputRef` および `CursorDynamicInputOverlay` のみ維持）、文字入力中にグローバルキーボードショートカット（英字コマンド・`Backspace`・`Delete`・`F` 等）がキー入力を横取りする不具合を根本解消。
   - 文字ツール選択後のキャンバスクリックでクリック位置にインライン `<textarea>` とフローティング書式バーを展開し、`Enter`（日本語IME変換中を除く、改行は `Shift+Enter`）、`確定` ボタン、または枠外クリックで確定（`Esc` / `×` でキャンセル）。
   - 既存文字のダブルクリック、`F2` キー、または文字選択時の下部バー `文字編集 [F2]` ボタンから同一インライン入力＋書式バーで内容・書式を再編集可能（編集中は旧文字のゴースト重なりを抑止し、確定で `commitDocUpdate` による Undo / Redo 履歴へ反映）。
   - 書式項目として、フォント種類（`ゴシック` / `明朝` / `等幅`）、文字高さ（mm）、文字色（`ByLayer` 連動＋プリセットスウォッチ＋カラーピッカー）、太字（`B`）・斜体（`I`）・下線（`U`）・取消線（`S`）、水平位置揃え（`左` / `中` / `右`）、垂直位置揃え（`上` / `中` / `下`）、回転角度（°）、建築記号クイック挿入（`⌀` / `±` / `㎡` / `FL±0` / `GL`）を実装し、回転・位置揃えを考慮した外接矩形ヒットテストへ対応。
2. **標準的な2D解析幾何による作図・編集サブモードの全体強化（`operations.ts` / `tools-catalog.ts` / `CadToolIcon.tsx` / `CadEditorClient.tsx`）**
   - **円（6方式）**: `中心と半径`、`中心と直径`、`2点直径`、`3点通過`、`2接線と半径`（指定2線分に接する半径R円をクリック象限ヒント付きで解析算出）、`3接線`（指定3線分に接する内接円/傍接円を解析算出）。
   - **円弧（3方式）**: `3点通過`（始点→通過点→終点）、`始点と中心と終点`、`始点と終点と半径`（膨らみ方向リアルタイムプレビュー付き）。
   - **矩形・正多角形**: 矩形に `2点指定` と `回転矩形`（底辺2点＋直交高さ指定で閉じた4頂点ポリライン生成）の切替、正多角形に角数＋`外接` / `内接` 切替を追加。
   - **編集・作図補助**:
     - `オフセット`: 線分・通り芯・矩形・円に加えて **ポリライン** と **円弧** の平行複写に対応。
     - `フィレット` / `面取り [CHA]`: クリック側ヒントを考慮したR付け（R=0で角結び）およびC1/C2指定の直線面取りを実装。
     - `トリム` / `延長 [EX]`: 線分・ポリライン・矩形・円・円弧を境界（事前選択がある場合は選択図形を境界）として不要区間切断および最近傍境界までの端点延長を実装。
     - `ミラー [MI]`: 2点対称軸に対する鏡像複写/反転（`元図形を残す` 切替＋リアルタイム鏡像プレビュー）。
     - `配列複写 [AR]`: `矩形配列`（行数×列数×行ピッチ×列ピッチ）および `円形配列`（中心点クリック×個数×角度×回転連動、リアルタイムプレビュー付き）。
     - `分解 [XP]` / `結合 [J]`: 矩形・ポリライン・正多角形から個別線分への一括分解と、端点一致線分群からポリライン（閉合自動判定付き）への双方向結合。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 22: 円全方式・円弧全方式・回転矩形・内接/外接多角形・ポリラインオフセット・フィレット・面取り・トリム・延長・ミラー・矩形/円形配列・分解/結合往復・書式付き文字BBox＆ヒットテスト・`data-cad-control-input` 件数監査を追加）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 54キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 公式サンプル15件 22,564要素）
- `npm run build`: PASS（全73ルート生成、マニュアル `tools=26` 自動更新）
- 知財クリーンルーム・表記監査: 他社製品名・登録商標 **0件**、UI追加行の中黒（`・`）**0件**
- 本番疎通確認（`fitcad-00045-xt8`）:
  - `https://fitcad.app/` → HTTP `200`（`57003 bytes`）
  - 未認証保護ルート・未定義パス → HTTP `404`（`0 bytes`, `Content-Length: 0`, `x-robots-tag: noindex, nofollow, noarchive`）

### 変更ファイル
- `src/lib/cad/types.ts`
- `src/lib/cad/geometry.ts`
- `src/lib/cad/renderer.ts`
- `src/lib/cad/operations.ts`
- `src/lib/cad/tools-catalog.ts`
- `src/components/CadToolIcon.tsx`
- `src/components/FloatingTextEditorOverlay.tsx`（新規）
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/generated/manual-data.json`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 75. 全デバイス対応：縦・横スクロールバー廃止とカテゴリー別ツールバー刷新（2026-12-27）

### デプロイ情報
- 実装コミット: `a020d14`（`main`）
- Cloud Build: `89da3384-580e-4d96-85e5-48d4cbbbd8ec`（`asia-northeast1` / `SUCCESS` / `2026-12-27T00:23:36Z` → `00:30:19Z`）
- Cloud Run リビジョン: `fitcad-00046-8q9`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし

### 改修内容
1. **カテゴリー別ツールバー刷新（`src/lib/cad/tools-catalog.ts` / `src/components/CadCategoryToolbar.tsx`）**
   - `CAD_TOOLBAR_CATEGORY_GROUPS`（`作図` / `編集` / `注釈`）と `getToolbarCategoryForTool` を追加し、横一列のスクロールバー付きツールバーを **`選択` / `作図`（ドロップダウン7ツール） / `編集`（ドロップダウン12ツール） / `注釈`（ドロップダウン5ツール） / `計測`** のコンパクトな5項目構成へ集約。
   - 各カテゴリーは直前に使用したツールを代表ボタンとして表示し、矢印ボタン（タブレットで選択済みボタンの再タップにも対応）からポップオーバーを開閉して切替可能（`Esc`・枠外クリック自動クローズ、画面端はみ出し回避）。
   - `lg` 以上ではカテゴリー名＋代表ツール名、`md`〜`lg` ではアイコン＋代表ツール名、`sm` 未満ではアイコン中心で表示し、狭い画面幅や最大文字サイズ（`135%`）時のみ `flex-wrap` で自動折り返し。
2. **横スクロールバー廃止と `flex-wrap` 統一**
   - `CadEditorClient.tsx`（メインツールバー・JWWスタイル操作バー・下部ステータスバーおよび各サブパラメータ群）、`PublicQrViewerClient.tsx`（ヘッダー）、`PublicSiteShell.tsx`（モバイル公開ナビゲーション）から `overflow-x-auto` と不要な `whitespace-nowrap` を撤去し、`flex-wrap` による自動折り返しへ統一。
   - `pricing` / `admin` / `device-settings` / `manual` / `settings` / `sysadmin` / `tasks` / `projects` のデータテーブルコンテナのみに `overflow-x-auto` を限定し、すべて控えめな細スクロールバー（`fitcad-table-scroll`）を適用。
3. **縦スクロールバー抑制・`100dvh` / `max-h-[90dvh]` 統一・セーフエリア対応**
   - `CadEditorClient.tsx`・`PublicQrViewerClient.tsx`・`ClashCheckClient.tsx` のルートを **`h-[100dvh]`**（縦フレックス・`overflow-hidden`）へ移行し、ワークスペース・キャンバス領域に **`flex-1 min-h-0 min-w-0`** を適用。上部・下部バーが折り返して高さが増えても中央キャンバスが自動で縮み、ページ全体の縦スクロールやはみ出しを防止。
   - `PublicModelViewerClient.tsx`・`DrawingViewExtractorModal.tsx`・`ProjectsClient.tsx`・`SysadminClient.tsx`・`EditorCommentsAndModals.tsx`・`CadEditorClient.tsx`・`ClashCheckClient.tsx` の各モーダルおよびドロワーを **`max-h-[90dvh]`** と `fitcad-table-scroll` に統一し、下部セーフエリア（`env(safe-area-inset-bottom)`）を併用。
   - `FloatingTextEditorOverlay.tsx` のフローティング書式バーを `ResizeObserver` で実測し、画面端・モバイル幅でもキャンバス領域内に収まるようクランプ表示を強化。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 23: カテゴリー定義の網羅・重複ゼロ確認、`overflow-x-auto` / `h-screen` / `max-h-[92vh]` / `max-h-[88vh]` / `max-h-[90vh]` 静的監査、`ResizeObserver` 実測クランプ確認を追加）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 54キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 公式サンプル15件 22,564要素）
- `npm run build`: PASS（全73ルート生成、マニュアル自動更新）
- `git grep -n "overflow-x-auto" src/`: データテーブル14箇所（全件 `fitcad-table-scroll` 付き）のみ
- 知財クリーンルーム・表記監査: UI追加行の中黒（`・`）**0件**、他社製品名・登録商標 **0件**
- 本番疎通確認（`fitcad-00046-8q9`）:
  - `https://fitcad.app/` → HTTP `200`（`56999 bytes`）
  - `https://fitcad.app/pricing` → HTTP `200`（`104990 bytes`）
  - 未認証保護ルート・未定義パス → HTTP `404`（`0 bytes`, `Content-Length: 0`, `x-robots-tag: noindex, nofollow, noarchive`）

### 変更ファイル
- `src/lib/cad/tools-catalog.ts`
- `src/components/CadCategoryToolbar.tsx`（新規）
- `src/components/FloatingTextEditorOverlay.tsx`
- `src/components/PublicSiteShell.tsx`
- `src/components/DrawingViewExtractorModal.tsx`
- `src/components/EditorCommentsAndModals.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/app/v/model/[token]/PublicModelViewerClient.tsx`
- `src/app/clash-check/ClashCheckClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/sysadmin/SysadminClient.tsx`
- `src/app/admin/AdminClient.tsx`
- `src/app/device-settings/DeviceSettingsClient.tsx`
- `src/app/manual/ManualClient.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/tasks/TasksClient.tsx`
- `src/app/(public)/pricing/page.tsx`
- `src/generated/manual-data.json`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 76. 3Dビューの分類フィルター撤去と左右ペイン幅のスリム化（2026-12-28）

### デプロイ情報
- 実装コミット: `12c2ad4`（`main`）
- Cloud Build: `04518d84-3982-4690-a744-ed733450a7a3`（`asia-northeast1` / `SUCCESS` / `2026-12-28T02:52:34Z` → `02:58:17Z`）
- Cloud Run リビジョン: `fitcad-00047-h7f`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし

### 改修内容
1. **3Dビュー内の分類系フィルター撤去とバー圧縮（`src/app/clash-check/ClashCheckClient.tsx` / `src/components/ModelViewer3DCanvas.tsx`）**
   - 干渉チェック画面中央3Dビュー上部の分類フィルター行（`意匠` / `構造` / `電気` / `機械` / `地中基礎` / `その他`）を撤去し、`ALL_DISCIPLINES` により全区分を常時表示へ統一（`visibleDisciplines` / `toggleDiscipline` を削除）。
   - `ModelViewer3DCanvas.tsx` を縦フレックス構成（`flex flex-col w-full h-full min-h-0 overflow-hidden`）へ整理し、視点切替（`鳥瞰` / `平面` / `正面` / `側面` / `全体`）・`上層階表示`・`2D図面シート`・`図面切替` と凡例（`赤: 干渉箇所` / `青: 図面確認線` / `黄: 非直交注記`）を `shrink-0` の1バー（`model-3d-topbar`、`flex-wrap`、横スクロールバーなし）へ統合。
   - 下部ガイド／統計バーをコンパクト化し、3Dキャンバス本体（`flex-1 min-h-0`）の表示面積を最大化。
   - `sheet-visibility-panel` に `max-w-[calc(100vw-24px)] max-h-[70dvh]` と `fitcad-table-scroll` を付与し、狭い画面でのはみ出しを防止。
2. **左右ペイン幅のスリム化と1クリック開閉トグル（`src/app/clash-check/ClashCheckClient.tsx`）**
   - 中央エリアのレイアウトを `grid lg:grid-cols-12` から `flex flex-col lg:flex-row` へ変更。
   - PC幅で左ペイン（`モデル一覧`：`model-list-pane`）を **`lg:w-[220px] lg:shrink-0`**、右ペイン（`干渉` / `コメント`：`clash-right-pane`）を **`lg:w-[240px] lg:shrink-0`** に固定し、中央3Dビューを `flex-1 min-h-0 min-w-0` で最大化。
   - 上部バーおよび各ペイン見出しに1クリックの開閉トグル（`toggle-left-pane-btn` / `btn-collapse-left-pane` / `toggle-right-pane-btn` / `btn-collapse-right-pane`、初期状態は両方展開）を配置。3D上の干渉箇所・非直交注記・コメントピン選択時は右ペインを自動展開。
   - スリム幅に合わせて余白・文字サイズ・バッジ表記・ボタン配置を最適化（カード折り返し、`なし` / `ピン` / `吹出` 短縮、`grid-cols-2` ステータスフィルタ、`pb-[max(0.5rem,env(safe-area-inset-bottom))]`）。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 24: `ALL_DISCIPLINES`、`lg:w-[220px]`、`lg:w-[240px]`、左右ペイントグル、`model-3d-topbar`、統合ラベル、`overflow-x-auto` / 分類フィルター残存ゼロ確認を追加）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 54キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 公式サンプル15件 22,564要素）
- `npm run build`: PASS（全73ルート生成、マニュアル最新）
- 差分ポリシー監査（`git diff src/`）: 中黒（`・`）**0件**、他社製品名・登録商標 **0件**、生URLパス **0件**
- 本番疎通確認（`fitcad-00047-h7f`）:
  - `https://fitcad.app/` → HTTP `200`（`Content-Length: 56999`）
  - `https://fitcad.app/pricing` → HTTP `200`（`Content-Length: 104990`）
  - `/projects` / `/clash-check` / `/nonexistent-stealth-check-76` → HTTP `404`（`Content-Length: 0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`）

### 変更ファイル
- `src/components/ModelViewer3DCanvas.tsx`
- `src/app/clash-check/ClashCheckClient.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 77. 柱と基礎の3D認識改善 ＋ 地中梁マージ整理 ＋ ペイン開閉ボタン一本化（2026-12-28）

### デプロイ情報
- 実装コミット: `1a6e76c`（`main`）
- Cloud Build: `f699cf61-1971-4aee-8ec6-821f32fadb38`（`asia-northeast1` / `SUCCESS` / `2026-12-28T04:01:39Z` → `04:07:09Z`）
- Cloud Run リビジョン: `fitcad-00048-b2h`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし

### 改修内容
1. **柱と独立基礎の3D認識改善（ハッチング任意）（`src/lib/cad/model-25d.ts` / `src/lib/cad/model-viewer-3d.ts`）**
   - `Box3DPrimitive` に `memberKind?: "column" | "footing" | "beam" | "wall" | "other"` と `hasHatching?: boolean` を追加。
   - `extractColumnAndFootingFootprints2D` を新規実装し、`rect`・閉じた矩形 `polyline`・軸平行4辺構成矩形から柱および独立基礎候補を抽出（主判定: 幾何形状と通り芯交点近傍・寸法比、補助判定: ハッチングエンティティや内部斜線群は任意目印として優先採用）。
   - ハッチングなしの柱や基礎も主判定を満たせば3Dソリッド化し、確認済み柱・基礎の外枠線分と内部斜線は `consumedSegmentIds` で消費して中空帯や不要な斜め壁化を防止。
   - 大基礎に内包された柱型（面積比 2.0 以上）は双方を保持したまま基礎側を段階高さ（下端〜45%）に調整し、`model-viewer-3d.ts` で柱と基礎の不透明度・輪郭線幅を微調整（`alpha = 0.84`, `lineWidth = 1.05`）。
2. **地中梁の統合と重複ソリッド除去（`src/lib/cad/model-25d.ts`）**
   - `mergeAndCleanPlanBeams2D` を新規実装。同一直線上の分割線分マージ（角度差 `<= 2.5°`、法線差 `<= 35mm`、隙間 `<= 60mm`）、構造および地盤区分での平行2本線梁の一本化（間隔 `120〜750mm`、中心線＋実幅化、長い張り出しは保持）、および柱面・直交梁中心線への端部スナップ（`<= 80mm`）で段差と不自然な継手を解消。
   - `deduplicateBoxes3D` を新規実装し、同一図面・同一区分内の重複ソリッドと内包された端面片を除去（内包された柱は保持）。
3. **左右ペインの開閉ボタンを上部のメニューに一本化（`src/app/clash-check/ClashCheckClient.tsx`）**
   - 左ペイン見出し内の `btn-collapse-left-pane` と右ペイン見出し内の `btn-collapse-right-pane` を撤去し、上部ツールバーのトグルボタン（`toggle-left-pane-btn` / `toggle-right-pane-btn`）のみに統一。
   - 右ペインタブを均等2列（`grid-cols-2`）へ整え、スリム幅（`220px` / `240px`）・`h-[100dvh] overflow-hidden`・`flex-1 min-h-0`・横スクロールなしを維持。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 25: ハッチングなし柱3種・ハッチング付き基礎・入れ子基礎と柱・5本分割重複梁の1本化と柱面スナップ・重複ソリッド除去・交差配管との干渉1件および自己干渉0件・ペイン開閉ボタン一本化を追加検証）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 54キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 公式サンプル15件 22,564要素）
- `npm run build`: PASS（全73ルート生成、マニュアル最新）
- 差分ポリシー監査（`git diff src/`）: UI追加行の中黒（`・`）**0件**（内部JSDocコメント2行のみ）、他社製品名・登録商標 **0件**、生URLパス **0件**
- 本番疎通確認（`fitcad-00048-b2h`）:
  - `https://fitcad.app/` → HTTP `200`（`Content-Length: 56999`）
  - `https://fitcad.app/pricing` → HTTP `200`（`Content-Length: 104990`）
  - `/projects` / `/clash-check` / `/nonexistent-stealth-check-77` → HTTP `404`（`Content-Length: 0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`）

### 変更ファイル
- `src/lib/cad/model-25d.ts`
- `src/lib/cad/model-viewer-3d.ts`
- `src/app/clash-check/ClashCheckClient.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 78. モデルパーツ管理の図面別グループ化 ＋ モデル作成時のフラット選択方式（2026-12-29）

### デプロイ情報
- 実装コミット: `9abd32b`（`main`）
- Cloud Build: `e9097322-eaf8-47f5-9098-14c91e5c964e`（`asia-northeast1` / `SUCCESS` / `2026-12-29T03:33:46Z` → `03:39:26Z`）
- Cloud Run リビジョン: `fitcad-00049-g8j`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし（既存 `ModelSet.drawingIdsJson` の V2 形式 `partsByDrawing` により後方互換維持）

### 改修内容
1. **モデルパーツ独立保持と後方互換データ層（`src/lib/cad/model-parts-isolation.ts` 新規 / `src/lib/cad/drawing-views.ts` / `src/lib/cad/model-25d.ts` / `src/lib/model-set-helper.ts` / `src/app/api/models/**`）**
   - `DrawingViewDefinition` に `sourceLibraryPartId` / `createdFromModelId` を追加し、`ModelDrawingInput` に読み取り専用の `libraryViews` を追加。
   - `parseModelSetPartsPayload` / `serializeModelSetPartsPayload` / `cloneLibraryPartForModel` / `buildLibraryTemplateFromPart` / `appendUniqueLibraryTemplates` / `resolveModelDrawingViews` / `groupPartsByDrawing` / `buildNextUniquePartLabel` を実装。
   - 新規モデル作成 API は V2 形式で保存し、ユーザーが明示選択したパーツのみを複製して取り込む（未選択時は `partCount: 0` の白紙モデル）。複製時は新規 ID 採番・`canvasPosition: null`・`gridConnections: []` とし、他モデルへの干渉や自動全配置を防止。
   - 既存モデル（配列形式 `string[]`）は `legacy` モードで従来の配置済みパーツと通り芯接続を100%維持し、他モデルから追加された新規ライブラリテンプレート（`createdFromModelId`）による汚染を防止。
2. **モデルパーツ管理の図面別グループ化と複数切り出し（`src/components/DrawingViewExtractorModal.tsx`）**
   - 左ペイン（`extractor-left-parts-pane`）を `groupPartsByDrawing` による元図面別グループ表示（見出しに図面名・件数・折りたたみトグル・`+ 切り出す` ボタン）へ変更。
   - 同一図面から何度でも追加切り出し可能にし、`buildNextUniquePartLabel` で連番の重複しない初期パーツ名を付与。
   - `onPersistModelParts` 経由でモデル専用 `partsByDrawing` の保存と、新規切り出しパーツのみのライブラリ非破壊登録を両立。
3. **モデル作成画面とモデル編集画面のフラット選択方式（`src/components/PreModelLayoutCanvas.tsx` / `src/app/clash-check/ClashCheckClient.tsx`）**
   - 新規モデル作成モーダルに任意のフラット選択欄（`create-model-parts-picker`、初期状態は全件未チェック）を追加。
   - モデル編集画面（`PreModelLayoutCanvas`）の左サイドバーを、元図面別の採用済みパーツ一覧（`外す` ボタン付き）と、紐づけ図面のパーツ候補から必要分だけをチェックして複製取込できる `premodel-candidate-picker` の2段構成へ更新。
   - モデル編集画面とパーツ管理画面の保存先をモデル専用 API（`PATCH /api/models/[modelId]`）へ統一。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 26: 図面別グループ化・0件グループ維持・連番命名・新規V2モデルの自動全配置ゼロ・複製独立性・既存モデル保護と非汚染・UI静的検査を追加検証）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 54キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告、`PreModelLayoutCanvas.tsx` の未使用 `Crop` インポート除去後に再確認）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 公式サンプル15件 22,564要素）
- `npm run build`: PASS（全73ルート生成、マニュアル最新）
- 差分ポリシー監査（`git diff src/`）: 中黒（`・`）**0件**、他社製品名・登録商標 **0件**、生URLパス **0件**
- 本番疎通確認（`fitcad-00049-g8j`）:
  - `https://fitcad.app/` → HTTP `200`（`Content-Length: 56999`）
  - `https://fitcad.app/pricing` → HTTP `200`（`Content-Length: 104990`）
  - `/projects` / `/clash-check` / `/nonexistent-stealth-check-78` → HTTP `404`（`Content-Length: 0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`）

### 変更ファイル
- `src/lib/cad/model-parts-isolation.ts`（新規）
- `src/lib/cad/drawing-views.ts`
- `src/lib/cad/model-25d.ts`
- `src/lib/model-set-helper.ts`
- `src/app/api/models/route.ts`
- `src/app/api/models/[modelId]/route.ts`
- `src/components/DrawingViewExtractorModal.tsx`
- `src/components/PreModelLayoutCanvas.tsx`
- `src/app/clash-check/ClashCheckClient.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 79. マニュアルの5内部タブ刷新 ＋「干渉チェック」から「3Dモデル」への全体名称統一（2026-12-29）

### デプロイ情報
- 実装コミット: `0d7cb6b`（`main`）
- Cloud Build: `9bfdc19d-e092-4653-95b2-7c1c36c18f36`（`asia-northeast1` / `SUCCESS` / `2026-12-29T05:44:27Z` → `05:49:44Z`）
- Cloud Run リビジョン: `fitcad-00050-5q7`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし

### 改修内容
1. **マニュアル自動生成データと5内部タブ構成への刷新（`scripts/generate-manual.ts` / `src/generated/manual-data.json` / `src/app/manual/ManualClient.tsx` / `src/app/manual/page.tsx`）**
   - 従来の1〜5章アンカー縦長表示を廃止し、選択中タブの内容のみを表示する5内部タブ構成（順番固定・中黒なし）へ刷新：
     1. `CAD機能`（カテゴリー別ツールバー、文字インライン編集と書式バー、動的フレームと表題欄連動、印刷とPDFとQR共有、全26コマンド、エイリアス、共通ショートカット）
     2. `図面管理`（2階層ツリー、一覧ソートと絞り込み、共有リンクと保護ロック、DXF形式とJWW形式入出力、複製運用と所有区分）
     3. `タスク管理`（全図面横断タスク一覧、座標ピン登録とドラッグ移動、進捗ステータスと表示切替、担当者表示とスレッド返信）
     4. `3Dモデル`（モデルパーツ管理の図面別グループ化、通り芯と設計実線の選別、新規モデル作成時のフラット選択と配置組立、3D表示操作と構造認識、干渉チェック実行と空間コメント）
     5. `設定`（契約設定と法人ユーザー管理、表示言語と既定用紙と文字サイズ、クオータと法人3ロール、端末設定と3デバイス連動、線幅表示モード、対応9言語）
   - タブ列を `flex-wrap` 構成とし、`overflow-x-auto` を排除（データテーブルのみ `fitcad-table-scroll` を維持）。
   - 絞り込み検索バーは全5タブ横断検索に対応し、タブ別のヒット件数バッジと横断結果一覧・タブジャンプを提供。
   - `scripts/generate-manual.ts` の `sourceSignature` にスクリプト自身を追加し、`src/generated/manual-data.json` を再生成（`sig=00000aaaec47`, `tabs=5`, `tools=26`, `langs=9`）。
2. **「干渉チェック」→「3Dモデル」への全体名称統一**
   - `src/i18n/dictionaries.ts` に `nav.model3d` を全9言語で追加（`ja: "3Dモデル"` ほか全言語同期）。
   - `src/components/MemberHeader.tsx`（ナビ・プレビュー文言）、`src/app/clash-check/page.tsx`（メタタイトル）、`src/app/clash-check/ClashCheckClient.tsx`（見出し・空状態見出し・QR共有モーダル・更新通知）、`src/app/v/model/[token]/PublicModelViewerClient.tsx`、`src/app/settings/SettingsClient.tsx`、`src/app/sysadmin/SysadminClient.tsx`、`src/app/layout.tsx`、`src/components/PublicSiteShell.tsx`、`src/app/(public)/page.tsx`、`src/app/(public)/faq/page.tsx`、`src/app/(public)/privacy/page.tsx` のメニュー名／画面名／機能名称を「3Dモデル」へ統一。
   - 検査処理そのものを指すラベル（`干渉チェック実行`、`干渉ハイライト`、`干渉 ({clashes.length})`、`今月の干渉チェック`、回数制限FAQ等）および既存URLルート（`/clash-check`、`/api/models/...`）は維持。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 27: マニュアル5タブ順序・ID・各カテゴリ充実度・中黒0件・横断検索・`flex-wrap`／`overflow-x-auto`排除・ヘッダー `nav.model3d` と `/clash-check` ルート維持・`3Dモデル` 見出しと `干渉チェック実行` / `干渉 ({clashes.length})` 維持を検証）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 55キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 公式サンプル15件 22,564要素）
- `npm run build`: PASS（全73ルート生成、マニュアル `sig=00000aaaec47` 最新）
- 差分ポリシー監査（`git diff src/ scripts/generate-manual.ts`）: UI中黒（`・`）追加 **0件**（置換正規表現1行のみ）、他社製品名・登録商標 **0件**、本文中の生URLパス **0件**
- 本番疎通確認（`fitcad-00050-5q7`）:
  - `https://fitcad.app/` → HTTP `200`（`57080` bytes、`3Dモデル` および `ブラウザ完結の高速3Dモデルと干渉チェック` 反映確認済み）
  - `https://fitcad.app/pricing` → HTTP `200`（`104977` bytes）
  - `https://fitcad.app/faq` → HTTP `200`（`32397` bytes）
  - `/projects` / `/clash-check` / `/manual` / `/nonexistent-stealth-check-79` → HTTP `404`（`Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`）

### 変更ファイル
- `scripts/generate-manual.ts`
- `scripts/verify-model-hierarchy-3d.ts`
- `src/generated/manual-data.json`
- `src/app/manual/ManualClient.tsx`
- `src/app/manual/page.tsx`
- `src/i18n/dictionaries.ts`
- `src/components/MemberHeader.tsx`
- `src/app/clash-check/page.tsx`
- `src/app/clash-check/ClashCheckClient.tsx`
- `src/app/v/model/[token]/PublicModelViewerClient.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/sysadmin/SysadminClient.tsx`
- `src/app/layout.tsx`
- `src/components/PublicSiteShell.tsx`
- `src/app/(public)/page.tsx`
- `src/app/(public)/faq/page.tsx`
- `src/app/(public)/privacy/page.tsx`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 80. UI全体のフォントサイズ下限を最低12px（text-xs）に統一（2026-12-29）

### デプロイ情報
- 実装コミット: `425253d`（`main`）
- Cloud Build: `09e21d0b-dc9e-4be6-9f3b-a3f4fe1e28f1`（`asia-northeast1` / `SUCCESS` / `2026-12-29T05:59:08Z` → `06:04:20Z`）
- Cloud Run リビジョン: `fitcad-00051-w6j`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし

### 改修内容
1. **UI全体の `12px` 未満フォント指定を全撤去（`src/` 全27 UIファイル・計503箇所）**
   - `text-[8px]` / `text-[9px]` / `text-[10px]` / `text-[11px]` をすべて **`text-xs`（`0.75rem = 12px`）** へ統一（同一 `className` 内の重複 `text-xs` を整理）。
   - `src/lib/cad/model-viewer-3d.ts` の3Dスクリーン空間ピルラベル（`header` / `anchor`）も `10px` / `9px` から **`12px`** へ引き上げ（高さも `20px` / `18px` へ調整し衝突回避を維持）。
   - 2D CAD キャンバス内の図面実寸テキストおよび DXF / JWW / PDF 出力側の図面文字サイズ（`ent.fontSize` 等）、ならびに5段階文字サイズ切替（`--fitcad-font-scale`: `100%`〜`135%`）は維持。
2. **スリム幅・狭い領域でのレイアウト崩れ防止**
   - `src/app/clash-check/ClashCheckClient.tsx`: 右ペイン（`lg:w-[240px]`）の `干渉 (N)` / `コメント (N)` タブへ `px-1.5 min-w-0 truncate` を追加し、左ペイン（`lg:w-[220px]`）の折り返しと整合。
   - `src/components/ModelViewer3DCanvas.tsx`: 下部操作ガイドバーの行間を `leading-snug` に微調整。
   - `src/components/PreModelLayoutCanvas.tsx`: 左ペイン（`w-[276px]`）見出し `モデルパーツ (N)` へ `min-w-0 truncate` を追加。
   - 全画面の `h-[100dvh] overflow-hidden`・`flex-1 min-h-0`・非テーブル箇所の横スクロールバーなしを維持。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 28: `src/` 全 `.tsx`/`.ts`/`.css` を走査し、`12px` 未満の Tailwind クラス **0件**・`12px` 未満の CSS `font-size` **0件**、`--fitcad-font-scale` および3Dモデル画面の `lg:w-[220px]` / `lg:w-[240px]` / `h-[100dvh]` / `flex-1 min-h-0` 維持を検証）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 55キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 公式サンプル15件 22,564要素）
- `npm run build`: PASS（全73ルート生成、マニュアル `sig=00000aaaec47` 最新）
- 差分ポリシー監査（`git diff src/`）: UI中黒（`・`）追加 **0件**、他社製品名・登録商標 **0件**、本文中の生URLパス **0件**
- 本番疎通確認（`fitcad-00051-w6j`）:
  - `https://fitcad.app/` → HTTP `200`（`57012` bytes）
  - `https://fitcad.app/pricing` → HTTP `200`（`104653` bytes）
  - `https://fitcad.app/faq` → HTTP `200`（`32393` bytes）
  - `/projects` / `/clash-check` / `/manual` / `/nonexistent-stealth-check-80` → HTTP `404`（`Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`）

### 変更ファイル
- `src/app/(public)/contact/ContactFormClient.tsx`
- `src/app/(public)/page.tsx`
- `src/app/(public)/pricing/page.tsx`
- `src/app/admin/AdminClient.tsx`
- `src/app/clash-check/ClashCheckClient.tsx`
- `src/app/device-settings/DeviceSettingsClient.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/app/guest/GuestPortalClient.tsx`
- `src/app/login/LoginClient.tsx`
- `src/app/manual/ManualClient.tsx`
- `src/app/projects/ProjectsClient.tsx`
- `src/app/settings/SettingsClient.tsx`
- `src/app/sysadmin/login/SysadminLoginClient.tsx`
- `src/app/sysadmin/SysadminClient.tsx`
- `src/app/tasks/TasksClient.tsx`
- `src/app/v/[token]/PublicQrViewerClient.tsx`
- `src/app/v/model/[token]/PublicModelViewerClient.tsx`
- `src/components/AdSlot.tsx`
- `src/components/CadCategoryToolbar.tsx`
- `src/components/CursorDynamicInputOverlay.tsx`
- `src/components/DrawingViewExtractorModal.tsx`
- `src/components/EditorCommentsAndModals.tsx`
- `src/components/FloatingTextEditorOverlay.tsx`
- `src/components/MemberHeader.tsx`
- `src/components/ModelViewer3DCanvas.tsx`
- `src/components/PreModelLayoutCanvas.tsx`
- `src/components/PublicSiteShell.tsx`
- `src/lib/cad/model-viewer-3d.ts`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 81. マニュアル文面の全面整理（アピール文と内部動作説明の削除）（2026-12-29）

### デプロイ情報
- 実装コミット: `f5a920d`（`main`）
- Cloud Build: `1bf1d820-0640-4772-b6cf-5ef167854d91`（`asia-northeast1` / `SUCCESS` / `2026-12-29T06:36:21Z` → `06:41:54Z`）
- Cloud Run リビジョン: `fitcad-00052-98s`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし

### 改修内容
1. **マニュアル全5タブ・全26コマンドの文面を事実ベースへ全面書き換え（`scripts/generate-manual.ts` / `src/lib/cad/tools-catalog.ts` / `src/generated/manual-data.json`）**
   - 宣伝・評価表現（「快適」「滑らか」「手早く」「便利」「完備」「最適」「直感的」「横スクロールを抑えた」「見通しよく」「素早く」「ひと目で」「迷わず」「自在に」「的確に」「1画面で行えます」「視認性」等）および内部実装・自動生成の説明（「2層キャンバス分離」「空間インデックス」「自動生成マニュアル」「定義署名」「常に最新の単一版」「Web Worker」「サーバー負荷」「lastTool」「CP932」「AC1009」「Ver.600バイナリ」「16×16レイヤグループ」「多言語辞書キー」等）を全面削除。
   - 全項目を **「操作（どう操作するか）→ 結果（何ができるか）」** の事実のみで構成し、語尾を体言止めまたは「〜します。」へ統一。
   - `guideIdle` に残っていた `即時分解` / `即時結合` も `分解` / `結合` へ簡潔化し、`src/generated/manual-data.json` を再生成（`sig=510c1e7a64c3`, `tabs=5`, `tools=26`, `langs=9`）。
2. **マニュアルヘッダー・表見出しの整理（`src/app/manual/ManualClient.tsx`）**
   - ヘッダーの自動生成バッジ（`editionNote`）および定義署名（`sourceSignature`）入りサブタイトルを削除し、「各画面の操作手順、コマンド、設定項目をカテゴリ別に掲載しています。」へ整理。
   - 表見出しを `操作手順と内容` / `出力内容` / `対応言語（契約設定で切替）` へ簡潔化。
   - 既存の5内部タブ構成、全タブ横断検索、最小 `12px`（`text-xs` 以上）のフォント下限、中黒（`・`）不使用を維持。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 29: `manual-data.json` および `ManualClient.tsx` に対して宣伝・評価・内部実装の禁止語24種 **0件** および中黒（`・`）**0件** を検証）
- `git grep` 全文走査（`src/generated/manual-data.json` / `src/app/manual/ManualClient.tsx`）: 宣伝・評価・内部動作語 **0件**
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 55キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 公式サンプル15件 22,564要素）
- `npm run build`: PASS（全73ルート生成、マニュアル `sig=510c1e7a64c3` 最新）
- 差分ポリシー監査（`git diff src/ scripts/generate-manual.ts`）: UI中黒（`・`）追加 **0件**、他社製品名・登録商標 **0件**、本文中の生URLパス **0件**
- 本番疎通確認（`fitcad-00052-98s`）:
  - `https://fitcad.app/` → HTTP `200`（`57012` bytes）
  - `https://fitcad.app/pricing` → HTTP `200`（`104653` bytes）
  - `https://fitcad.app/faq` → HTTP `200`（`32393` bytes）
  - `/projects` / `/clash-check` / `/manual` / `/nonexistent-stealth-check-81` → HTTP `404`（`Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`）

### 変更ファイル
- `scripts/generate-manual.ts`
- `src/lib/cad/tools-catalog.ts`
- `src/app/manual/ManualClient.tsx`
- `src/generated/manual-data.json`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 82. 右ドラッグによるクロックメニュー式モード切替とガイドライン表示（2026-12-31）

### デプロイ情報
- 実装コミット: `ae53a61`（`main`）
- Cloud Build: `aabbf17d-fd3d-4b87-afe6-a54dd93e906a`（`asia-northeast1` / `SUCCESS` / `2026-12-31T01:41:11Z` → `01:46:18Z`）
- Cloud Run リビジョン: `fitcad-00053-psg`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし

### 改修内容
1. **8方向クロックメニューの幾何判定・クランプモジュール（`src/lib/cad/radial-menu.ts` 新規）**
   - 起動しきい値・中心キャンセル半径を `20px`（`RADIAL_MENU_TRIGGER_PX`）に設定。
   - 時計回りの8方向を定義（中黒なし）：上=`全体表示` (`zoomFit`)、右上=`複写` (`copy`)、右=`移動` (`move`)、右下=`消去` (`delete`)、下=`線分` (`line`)、左下=`計測` (`measure`)、左=`選択` (`select`)、左上=`トリム` (`trim`)。
   - 角度判定 `resolveRadialMenuSelection`（22.5°境界）、画面端ラベル見切れ防止 `computeClampedRadialLabelPositions`、強調セクター扇形 `buildSectorArcPath` を実装。
2. **ガイドライン＆ラベルオーバーレイ（`src/components/CadRadialMenuOverlay.tsx` 新規）**
   - 開始位置を中心とした半透明円形リング、中心キャンセル円（`r=20px`）、8方向の破線区切りガイドライン、アクティブ45°セクター強調、開始点から現在カーソルへのガイドライン線分を描画。
   - 全8方向ラベルおよび中心 `キャンセル` バッジは UI フォント規約どおり **`text-xs`（`12px` 以上）** で描画。
3. **2D CAD エディタ統合（`src/app/editor/[drawingId]/CadEditorClient.tsx`）**
   - キャンバス領域コンテナおよび `<canvas>` でブラウザ標準の `contextmenu` を常時抑止。
   - 右ボタン押下後の移動距離が `20px` 以上でクロックメニューを起動し、離した時点で強調中のモードを実行（`消去` は選択図形または開始点直下の非ロック図形を削除）。
   - 中心 `20px` 未満へ戻して離した場合は切替なしでキャンセル、`20px` 未満の通常右クリックは従来どおりキャンセル・選択復帰（スタイル切替時は読取点取得）を維持。
   - `window` レベルの `mousemove` / `mouseup` リスナーを接続し、キャンバス外で離した場合も確実に確定・クローズ（画面移動パンは従来どおりホイール中ボタンドラッグおよび `Space` + 左ドラッグで競合なし）。
4. **マニュアル更新（`src/lib/cad/tools-catalog.ts` / `scripts/generate-manual.ts` / `src/generated/manual-data.json`）**
   - `CAD機能` タブと共通ショートカット一覧へ右ドラッグメニューの事実ベース説明（「操作 → 結果」、宣伝表現・内部説明・中黒なし）を追記し、再生成（`sig=1e52637e4938`）。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 30: 8方向判定・22.5°境界・20pxキャンセル半径・四隅クランプ・SVG扇形パス・中黒0件・`text-xs` 以上・オーバーレイ／エディタ統合を検証。Section 28 `12px` 未満0件 / Section 29 マニュアル禁止語0件も引き続き PASS）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 55キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 公式サンプル15件 22,564要素）
- `npm run build`: PASS（全73ルート生成、マニュアル `sig=1e52637e4938` 最新）
- 差分ポリシー監査（`git diff src/ scripts/generate-manual.ts`）: UI中黒（`・`）追加 **0件**、他社製品名・登録商標 **0件**、本文中の生URLパス **0件**、`12px` 未満フォント指定 **0件**
- 本番疎通確認（`fitcad-00053-psg`）:
  - `https://fitcad.app/` → HTTP `200`（`57012` bytes）
  - `https://fitcad.app/pricing` → HTTP `200`（`104653` bytes）
  - `https://fitcad.app/faq` → HTTP `200`（`32393` bytes）
  - `/projects` / `/clash-check` / `/manual` / `/nonexistent-stealth-check-82` → HTTP `404`（`Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`）

### 変更・新規作成ファイル
- `src/lib/cad/radial-menu.ts`（新規）
- `src/components/CadRadialMenuOverlay.tsx`（新規）
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/lib/cad/tools-catalog.ts`
- `scripts/generate-manual.ts`
- `src/generated/manual-data.json`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 83. JWモードにおける右ドラッグクロックメニューの最優先化と排他制御（2026-12-31）

### デプロイ情報
- 実装コミット: `ce4d8f9`（`main`）
- Cloud Build: `a99704dd-2f08-487c-89f4-bfff976f0d10`（`asia-northeast1` / `SUCCESS` / `2026-12-31T02:03:40Z` → `02:08:54Z`）
- Cloud Run リビジョン: `fitcad-00054-cld`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし

### 改修内容
1. **右ドラッグ排他ステートマシン（`src/lib/cad/radial-menu.ts`）**
   - `RightDragMenuPhase`（`"idle"` / `"pending"` / `"open"`）と遷移関数（`createIdleRightDragSession` / `isRightDragSessionActive` / `beginRightDragSession` / `updateRightDragSession` / `finishRightDragSession`）を追加。
   - 右ボタン押下直後（`"pending"`）からツール側 `mousemove` を遮断（`shouldBlockToolHandlers: true`）。
   - `20px` 以上移動で `"open"` へ遷移し、一度 `"open"` に入った後は中心付近へ戻っても `"open"` を維持し、解放時は `"cancel"`（`"tap"` へ絶対にフォールバックしない）または `"select"` としてイベントを完全消費（`consumeEvent: true`）。
   - `"pending"` のまま `20px` 未満で離した場合のみ `"tap"` として従来の右クリック処理へフォールバック。
2. **エディタでの最優先キャプチャと完全排他（`src/app/editor/[drawingId]/CadEditorClient.tsx`）**
   - `<canvas>` `onMouseDown` の先頭（スナップ・図形ピック・パン・両ボタンドラッグより前）で `e.button === 2 && (e.buttons & 1) === 0` を最優先捕捉し、既存の進行中ドラッグをクリアして `beginRightDragSession` を開始（`e.preventDefault(); e.stopPropagation();`）。
   - `window` の `mousemove` / `mouseup` / `contextmenu` リスナーを **キャプチャフェーズ（`true`）** で登録し、解放後 `250ms` 以内の `contextmenu` も確実に抑止。
   - `<canvas>` `onMouseMove` / `onMouseUp` の先頭で `isRightDragSessionActive(rightDragMenuRef.current)` 時に即 `return` し、最近接スナップ検索・ホバー更新・ラバーバンド・マーキー・パン等を完全排他。
   - `drawOverlayNow` にて `suppressToolOverlay = isViewMode || rightDragMenuRef.current.phase === "open"` を導入し、メニュー表示中のプレビュー図形・ラバーバンド・スナップマーカー（`activeSnap`）・マーキー・動的入力 HUD を非表示化。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 31: idle/pending/open ステート遷移、`20px` 未満の `"tap"` フォールバック、起動後の `"select"` / 中心戻り `"cancel"` 排他消費、capture-phase リスナー、`beginRightDragSession` の両ボタンドラッグ先行捕捉、`suppressToolOverlay` / `activeSnap` 抑止を検証。Section 28/29/30 も PASS）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 55キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 公式サンプル15件 22,564要素）
- `npm run build`: PASS（全73ルート生成、マニュアル `sig=1e52637e4938` 最新）
- 差分ポリシー監査（`git diff src/`）: UI中黒（`・`）追加 **0件**、他社製品名・登録商標 **0件**、本文中の生URLパス **0件**、`12px` 未満フォント指定 **0件**
- 本番疎通確認（`fitcad-00054-cld`）:
  - `https://fitcad.app/` → HTTP `200`（`57012` bytes）
  - `https://fitcad.app/pricing` → HTTP `200`（`104653` bytes）
  - `https://fitcad.app/faq` → HTTP `200`（`32393` bytes）
  - `/projects` / `/clash-check` / `/manual` / `/nonexistent-stealth-check-83` → HTTP `404`（`Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`）

### 変更ファイル
- `src/lib/cad/radial-menu.ts`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 84. 右ドラッグクロックメニューの押しっぱなし操作安定化（2026-12-31）

### デプロイ情報
- 実装コミット: `de62306`（`main`）
- Cloud Build: `840c2a1b-b7cd-4e2d-94e4-52c4f307fc32`（`asia-northeast1` / `SUCCESS` / `2026-12-31T02:27:23Z` → `02:32:03Z`）
- Cloud Run リビジョン: `fitcad-00055-928`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし

### 改修内容
1. **起動しきい値（`12px`）と中心キャンセル半径（`10px`）の分離（`src/lib/cad/radial-menu.ts`）**
   - `RADIAL_MENU_TRIGGER_PX` を `20` → **`12`** へ変更し、軽い右ドラッグでメニューが開くよう調整。
   - `RADIAL_MENU_CANCEL_RADIUS_PX = 10` を新設し、`resolveRadialMenuSelection` と `finishRightDragSession` の既定キャンセル半径を `10px` に分離。
2. **オーバーレイの完全透過（`src/components/CadRadialMenuOverlay.tsx`）**
   - ルートコンテナ、`<svg>`、全SVG子図形（円形リング、強調セクター、8方向区切り線、中心キャンセル円、カーソル線、端点ドット）へ `pointer-events-none` / `pointerEvents="none"` を明示付与。
   - 8方向ラベルおよび中心 `キャンセル` バッジすべてへ `pointer-events-none` を明示付与（`text-xs` 以上維持）。
3. **終了条件を capture-phase `mouseup` のみに統一（`src/app/editor/[drawingId]/CadEditorClient.tsx`）**
   - `onWindowMouseMove` 内の `(e.buttons & 2) === 0` 早期終了分岐を削除し、押しっぱなし中の途中終了を防止。
   - `onWindowMouseUp`（capture-phase、`e.button === 2`）時のみ `RADIAL_MENU_CANCEL_RADIUS_PX` で確定（`select`）またはキャンセル（`cancel`）を実行。
4. **マニュアル更新（`src/lib/cad/tools-catalog.ts` / `scripts/generate-manual.ts` / `src/generated/manual-data.json`）**
   - しきい値表記を `12px以上` / `10px未満` / `12px未満` へ更新し再生成（`sig=a88587e3085b`）。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 30/31: `12px` 起動 / `10px` キャンセル境界、10.5px 選択維持、9px キャンセル非フォールバック、全要素 `pointer-events-none`、`onWindowMouseMove` の途中終了不在を確認。Section 28/29 も PASS）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 55キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 公式サンプル15件 22,564要素）
- `npm run build`: PASS（全73ルート生成、マニュアル `sig=a88587e3085b` 最新）
- 差分ポリシー監査（`git diff src/ scripts/generate-manual.ts`）: UI中黒（`・`）追加 **0件**、他社製品名・登録商標 **0件**、本文中の生URLパス **0件**、`12px` 未満フォント指定 **0件**
- 本番疎通確認（`fitcad-00055-928`）:
  - `https://fitcad.app/` → HTTP `200`（`57012` bytes）
  - `https://fitcad.app/pricing` → HTTP `200`（`104653` bytes）
  - `https://fitcad.app/faq` → HTTP `200`（`32393` bytes）
  - `/projects` / `/clash-check` / `/manual` / `/nonexistent-stealth-check-84` → HTTP `404`（`Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`）

### 変更ファイル
- `src/lib/cad/radial-menu.ts`
- `src/components/CadRadialMenuOverlay.tsx`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `src/lib/cad/tools-catalog.ts`
- `scripts/generate-manual.ts`
- `src/generated/manual-data.json`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 85. JWモード右ドラッグ最近接・他イベント上書き完全遮断 ＋ 4領域現状監査（2027-01-01）

### デプロイ情報
- 実装コミット: `2f318d3`（`main`）
- Cloud Build: `8820574e-10e1-4273-8cb1-2874d1621d5c`（`asia-northeast1` / `SUCCESS` / `2027-01-01T06:33:06Z` → `06:38:41Z`）
- Cloud Run リビジョン: `fitcad-00056-x4x`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし

### 1. 実装修正内容（最近接スナップ・他イベント上書き完全遮断）
- **`src/lib/cad/radial-menu.ts`**:
  - `RIGHT_DRAG_COOLDOWN_MS = 250` および `isRightDragBlocked(session, lastActionCloseTsMs, nowMs, cooldownMs)` を追加し、`pending` / `open` 中およびメニュー終了直後 `250ms` の間を一括遮断。
- **`src/app/editor/[drawingId]/CadEditorClient.tsx`**:
  - `computeSnappedWorldPoint` 先頭で `isRightDragBlocked` を判定し、ブロック中は `activeSnapRef.current = null` にして `findBestSnapPoint` 自体を実行せず生座標を返却。
  - `<canvas>` `onMouseDown` で右ボタン捕捉時に `activeSnapRef.current = null`・`hoveredCommentIdRef.current = null` を即時クリアし、直後に `scheduleOverlayRender()` を実行して残存スナップマーカーをフレーム0で消去。
  - `window` capture-phase リスナーに `pointerdown` / `pointermove` / `pointerup` / `click` を追加（既存の `mousemove` / `mouseup` / `contextmenu` と合わせて完全排他）。
  - メニュー `open` からの終了時（`select` / `cancel`）に `lastRadialActionCloseTsRef.current = now` を記録し、解放直後の `click` / `pointerup` / `contextmenu` および `handleRightClickTap`（互換入力モードの端点・交点拾い）を完全抑止（通常 `12px` 未満タップはクールダウン対象外で即時応答維持）。
  - `<canvas>` の `onClick` / `onDoubleClick` / `onMouseMove` / `onMouseUp` および `drawOverlayNow` の `suppressToolOverlay` も `isRightDragBlocked` に統一。

### 2. 4領域 現状監査サマリ（コード確認のみ・未実装の大型機能は未変更）
1. **背景画像（下絵）差し込み機能**:
   - **現状**: **未実装**。`prisma/schema.prisma` の `Drawing` モデルや `CadDocument` に背景画像フィールドなし。ただし `src/lib/client-image-compress.ts`（ブラウザ側 `canvas.toBlob` リサイズ＋WebP/JPEG変換ヘルパー、既定 `maxLongEdgePx: 1600`, `quality: 0.82`）が既存で存在。
   - **不足点・追加設計案**: 外部オブジェクトストレージ（Cloudflare R2 等）への署名付き直送＋`Drawing` メタ情報（配置座標・回転・スケール・透過度・前後順・ロック）追加。長辺 `2048px〜4096px` 選択、白黒スキャン図面向けの可逆WebP（または高画質PNGフォールバック）オプション、1図面あたり枚数上限（例: Free 1枚 / Mini 2枚 / Basic 5枚 / Pro 10枚）のガードレール導入。
2. **履歴機能（版管理・復元）**:
   - **現状**: **DB・API層は実装済み、UI導線のみ廃止状態**。`DrawingRevision` テーブル（`@@unique([drawingId, revisionNo])`）、`GET/POST /api/drawings/[drawingId]/revisions`（一覧取得・保護ロック検証・指定リビジョンへの復元切替）、`ShareLink.pinnedRevisionNo`、`DrawingCollaborator.syncedRevisionNo`、`quota.ts` の容量集計は既存。一方、`PATCH /api/drawings/[drawingId]` は `body.saveAsNewRevision` が true のときのみスナップショットを作成し、現在のエディタ「保存」一本化 UI からは版履歴モーダル・復元ボタンが撤去済み（`dictionaries.ts` に `projects.revisions` キーのみ残存）。
   - **拡張方針**: プラン別に保持世代上限（例: Free 最新1〜2世代 / Mini 直近5世代 / Basic 直近20世代 / Pro 直近50世代または無制限）を設定し、`saveAsNewRevision` の保存導線・ワンクリック復元・差分ハイライト表示を段階的に開放。
3. **請求書表示機能**:
   - **現状**: **Stripe Customer Portal 遷移のみ実装済み、アプリ内請求書一覧・独自PDF生成は未実装**。`Tenant` に `stripeCustomerId` / `stripeSubscriptionId` / `stripeStatus` を保持し、`POST /api/billing/portal` 経由で `AdminClient.tsx` / `SettingsClient.tsx` に「カード変更 / 領収書ダウンロード」ボタンあり（`PAID_PLANS_COMING_SOON = true` により現在は非表示）。`src/lib/tenant-contract.ts` に `"card" | "invoice"` 支払い区分定義あり。
   - **境界整理**: カード決済の領収書・請求書は Stripe Invoicing / Customer Portal へ委譲し、法人年額の銀行振込（請求書払い）のみアプリ内または外部請求基盤で適格請求書PDF・入金ステータス管理を分離する構成が最小コスト。
4. **広告表示・Freeプラン枠・Stripe下地**:
   - **現状**: **実装済み（環境変数で表示制御）**。
     - `src/components/AdSlot.tsx` に `EditorWideSideAdColumn`（`min-[1440px]:flex w-[180px]`、サブツールと反対側の外端に自動配置。右サブツール既定時は **左枠** に配置）および `AdSlot`（図面管理下部）あり。
     - `isAdPlanEligible` で `PERSONAL_FREE` / `CORP_FREE` のみ `true`、全有料系（`Mini` / `Basic` / `Pro` 等）は `false`（`null` 返却で余白なし）。`src/lib/plans.ts` に `isAdHidden`・`stripePriceEnvKey` 定義、`/api/billing/{checkout,portal,cancel,seats}`、`/api/stripe/webhook`（互換 `/api/webhooks/stripe`）完備。
   - **差分メモ**: 現在の `EditorWideSideAdColumn` は幅 **`180px`**・`min-[1440px]` のみ表示・`NEXT_PUBLIC_ENABLE_ADS !== "true"` 時でもプレースホルダー枠を表示する実装。仕様に合わせて左固定 `160px` 幅・通常PC幅対応・環境フラグOFF時 `null` 化を検討余地あり。

### 検証結果
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 31: `isRightDragBlocked`、`250ms` クールダウン、`pointerdown`/`pointermove`/`pointerup`/`click`/`contextmenu` capture-phase、`computeSnappedWorldPoint` の `findBestSnapPoint` 前遮断、`mousedown` 先頭での `activeSnapRef` クリアを検証。Section 28/29/30 も PASS）
- `npx next typegen`: PASS
- `npm run verify:i18n`: PASS（全9言語 55キー同期）
- `npx tsc --noEmit`: PASS
- `npm run lint`: PASS（0エラー / 0警告）
- `npm run verify:jww`: PASS（Ver.600 / Ver.803 / DXF / 公式サンプル15件 22,564要素）
- `npm run build`: PASS（全73ルート生成、マニュアル `sig=a88587e3085b` 最新）
- 差分ポリシー監査（`git diff src/`）: UI中黒（`・`）追加 **0件**、他社製品名・登録商標 **0件**、本文中の生URLパス **0件**、`12px` 未満フォント指定 **0件**
- 本番疎通確認（`fitcad-00056-x4x`）:
  - `https://fitcad.app/` → HTTP `200`（`57012` bytes）
  - `https://fitcad.app/pricing` → HTTP `200`（`104653` bytes）
  - `https://fitcad.app/faq` → HTTP `200`（`32393` bytes）
  - `/projects` / `/clash-check` / `/manual` / `/nonexistent-stealth-check-85` → HTTP `404`（`Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`）

### 変更ファイル
- `src/lib/cad/radial-menu.ts`
- `src/app/editor/[drawingId]/CadEditorClient.tsx`
- `scripts/verify-model-hierarchy-3d.ts`
- `..\common\ENVIRONMENT.md`
- `output/result.md`


## 86. 5プラン権限制御・2D/3Dファイル一覧統合・Firebase管理制御・機能比較ページ更新（2027-01-01）

### デプロイ情報
- 実装コミット: `70b6ba2`（`main`）
- Cloud Build: `8bf7de63-1986-4ffe-8274-c34fdf15b47a`（`asia-northeast1` / `SUCCESS` / `2027-01-01T13:08:24Z` → `13:13:11Z`）
- Cloud Run リビジョン: `fitcad-00057-q9j`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし（既存 `Tenant.featureFlags.planControl` JSON 格納によりゼロマイグレーション互換を維持）

### 1. 主な実装内容
1. **5プラン定義とクオータエンジン（`src/lib/plan-entitlements.ts`・`src/lib/plans.ts`・`src/lib/quota.ts`）**:
   - `free`（1名 / 5件 / 合計5件）・`personal`（1名固定 / 30件 / 合計30件）・`basic`（2名 / 100件 / 合計200件）・`team`（10名 / 200件 / 合計2,000件）・`pro`（30名 / 300件 / 合計9,000件）を定義。
   - 合計上限計算式 `(editorSeats + extraQuotaUnits) × perEditorFileLimit` を実装（`viewerSeats` は上限枠を加算しない）。
   - 自社利用テナント（大井建設等）向けの `isUnlimitedOverride`（制限免除）フラグを実装し、`/sysadmin` の上限設定モーダルから切替可能に整備。
   - 2D図面（`Drawing`）と3Dモデル（`ModelSet`）を **1件=1カウント** で合算集計し、`evaluateFileCreationQuota` によりテナント合計枠および `team` 以上の個別クオータ（デフォルト共有・無制限）を超過した作成・取込・複製をブロック。
2. **ファイル一覧の統合（`src/app/projects/ProjectsClient.tsx`・`src/i18n/dictionaries.ts`）**:
   - 全9言語のUI名称を「図面一覧」→「ファイル一覧」へ統一（`verify:i18n` 55キー同期済）。
   - 2D図面と3Dモデルを同一テーブルに表示し、種別バッジ／アイコン（`2D図面` / `3Dモデル`）、絞り込みタブ（`すべて` / `2D図面` / `3Dモデル`）、3Dモデルの単体共有（リンク・QR）と削除操作を追加。
   - 一括エクスポート・単体共有（リンクとQR）・9言語対応は `free` を含む全プラン開放を維持し、フォルダ・プロジェクト管理は `personal` 以上限定（UI表示制御＋API 403ブロック）。
3. **ロール分離・Firebase Auth 管理機能（`src/lib/firebase-admin.ts`・`src/lib/auth-guard.ts`・`src/proxy.ts`・各管理/認証API）**:
   - `editor`（作成・編集・削除）・`viewer`（閲覧・コメント・既存3D操作可／編集・枠加算不可）・`admin`（管理専用：契約・権限・クオータ割当のみ可、**図面・3Dモデル・タスクへのアクセスは proxy/page/API で0バイト HTTP 404 完全遮断**）を徹底。
   - `basic` 以上: 編集ユーザーによるメンバー追加・削除を許可（`src/app/api/settings/members/**`・`SettingsClient.tsx`）。
   - `team` 以上: `firebase-admin` SDK `revokeRefreshTokens`＋DBセッション発行時刻 `iat` 失効判定による **強制ログアウト**、データ保持のままログインを遮断する **一時停止（凍結）**、および **Microsoft（Entra ID）認証**（`/api/auth/microsoft`・`signInWithMicrosoftMinimalScope`）を有効化。
   - `pro` 以上: **監査ログ**（`/api/admin/audit-logs`・`AdminClient.tsx` 監査ログ一覧）を有効化。
4. **公開機能比較ページ（`src/app/(public)/pricing/page.tsx`・`src/app/(public)/page.tsx`）**:
   - 5プラン構成（`Free`＝「無料」、`Personal`/`Basic`/`Team`/`Pro`＝「準備中」、`Pro` 請求書払い＝「準備中（年額一括で対応予定）」）へ更新し、必須比較項目（「メンバー追加と削除」「強制ログアウトと一時停止（凍結）」の別行表記を含む）を全反映。

### 2. 検証結果
- `npx next typegen` / `npm run generate:manual`（`sig=a99abeb0a9b3`） / `npm run verify:i18n`（全9言語 55キー同期）: PASS
- `npx tsc --noEmit` / `npm run lint`（0エラー / 0警告）: PASS
- `npm run verify:jww`: PASS（サンプル15件 22,564要素）
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 17/21更新＋Section 32 5プラン・合算クオータ・個別上限・admin遮断・Free制限・価格比較表検証）
- `npm run build`: PASS（Next.js 16.5.0 Turbopack 全75ページ生成・`firebase-admin` 外部化成功）
- 本番疎通確認（`fitcad-00057-q9j`）:
  - `https://fitcad.app/` → HTTP `200`（`59721` bytes）
  - `https://fitcad.app/pricing` → HTTP `200`（`146219` bytes / 全17キーワード一致確認）
  - `/nonexistent-verify-86`・`/projects`・`/api/admin/audit-logs` → HTTP `404`（`Content-Length: 0`、`cache-control: no-store`、`x-robots-tag: noindex, nofollow, noarchive`）


## 87. モバイル画面（390×844 / 360×800 / 320px）表示崩れ修正（2027-01-01）

### デプロイ情報
- 実装コミット: `c5b90e9`（`main`）
- Cloud Build: `15f5f668-1548-4e5e-99ba-44587ba30962`（`asia-northeast1` / `SUCCESS` / `2027-01-01T13:21:43Z` → `13:26:34Z`）
- Cloud Run リビジョン: `fitcad-00058-xh2`（トラフィック 100%）
- 本番URL: `https://fitcad.app`
- DBマイグレーション / 環境変数追加: なし

### 1. 原因と修正内容一覧
1. **`src/components/AppPreferencesProvider.tsx`（`LanguageThemeControls`）**:
   - 原因: `shrink-0` 固定のため言語切替 `<select>` とテーマ3ボタンが狭幅で横はみ出し。
   - 対応: `flex-wrap min-w-0 max-w-full` へ変更し、`<select>` に `max-w-[9.5rem] sm:max-w-none truncate min-w-0` を設定。
2. **`src/components/PublicSiteShell.tsx`（公開ヘッダー）**:
   - 原因: 上段にロゴ＋サブタイトル＋言語/テーマ切替＋CTAを横並び配置し、`390px` 以下で大きくオーバーフロー。
   - 対応: ルートに `overflow-x-clip`。モバイル時はサブタイトル非表示（`hidden sm:block`）、ログインCTAを短縮表示（`ログイン`）、言語/テーマ切替を下段モバイル領域へ移動（`hidden md:flex` / `md:hidden`）。既存規約（Section 23b：`overflow-x-auto` 禁止）を維持しつつモバイルナビゲーションを `flex-wrap`＋タップ領域 `min-h-[34px]` へ整理。
3. **`src/app/(public)/page.tsx`（トップページ）**:
   - 原因: ヒーローボタンとSVGプレビューヘッダーが狭幅で折り返し崩れ・高さ固定。
   - 対応: `overflow-x-clip` 追加、ヒーローCTAを `w-full sm:w-auto whitespace-nowrap` 縦積み、図面見出しの `truncate` とバッジ `shrink-0`、SVGを `aspect-[420/260]` レスポンシブ化、文言を `Free` プランへ整合。
4. **`src/app/(public)/pricing/page.tsx`（機能比較ページ）**:
   - 原因: モバイル専用の重複 `<dl>` フレックス行で長文値と項目名が縦長に押し潰されていた。
   - 対応: 重複 `<dl>` を撤去し、全ビューポートで先頭列固定（`sticky left-0 z-10`）＋内部横スクロール（`overflow-x-auto fitcad-table-scroll`、`min-w-[680px]`）の統一比較表へ集約。モバイルのみ案内文を追加し、短い値・プラン名へ `whitespace-nowrap` を付与。
5. **`src/components/MemberHeader.tsx`（共通ヘッダー）**:
   - 原因: ナビリンクが3段に折り返され、右側ユーティリティ（ワークスペース切替・ユーザー名・ログアウト）が狭幅で圧迫。
   - 対応: `overflow-x-clip` 追加。モバイル（`< lg`）ではナビゲーションを `order-3 w-full overflow-x-auto whitespace-nowrap` の1行横スクロールバー（`min-h-[36px]`）へ分離し、右側ワークスペース `<select>` 幅を `max-w-[7rem] sm:max-w-[10.5rem]` へ調整、`min-w-0 flex-wrap` で重なりを解消。
6. **`src/app/projects/ProjectsClient.tsx`（ファイル一覧）**:
   - 原因: 統合テーブルや上部種別タブがモバイル幅で圧迫・バッジ折り返し。
   - 対応: `overflow-x-clip` 追加、種別タブ（`すべて`/`2D図面`/`3Dモデル`）をモバイル横スクロール `flex-nowrap sm:flex-wrap overflow-x-auto min-h-[36px]` 化、テーブルへ `min-w-[620px]`・見出し `whitespace-nowrap`・ファイル名列 `min-w-[200px]` とモバイル向けスクロール案内を追加、上部ボタンに `min-h-[36px] whitespace-nowrap` を適用。
7. **`src/app/admin/AdminClient.tsx`（管理画面）**:
   - 原因: メンバー一覧（7列）・招待一覧・監査ログ表が狭幅で1文字折り返し・操作ボタン重なり。
   - 対応: `overflow-x-clip`・余白調整（`p-4 sm:p-6`）、インライン入力 `min-w-0`、メンバー表 `min-w-[820px]`＋先頭列 `sticky left-0 z-10`・全ヘッダー `whitespace-nowrap`・操作ボタン（`強制ログアウト`/`一時停止`/`アクセス停止`）へ `min-h-[32px] whitespace-nowrap`、招待表 `min-w-[600px]`、監査ログ表 `min-w-[620px]` を適用。
8. **`src/app/settings/SettingsClient.tsx`（個人設定）**:
   - 原因: クォータカードやメンバー表が狭幅ではみ出しやすく、ボタンタップ領域が不足。
   - 対応: `overflow-x-clip`、各カード `min-w-0 break-words`（合算ファイル数 `tenantUsedFiles / tenantMaxFiles` 表示へ更新）、メンバー表 `min-w-[540px]`、主要ボタン `w-full sm:w-auto min-h-[40px] whitespace-nowrap` を適用。
9. **`src/app/login/LoginClient.tsx`（ログイン画面）**:
   - 原因: ヘッダーが `flex-wrap` 非対応で狭幅時に言語/テーマとロゴが干渉し得た。
   - 対応: `overflow-x-clip`、ヘッダー `flex-wrap gap-2`、カード余白 `p-5 sm:p-7`、Google/Microsoft認証ボタンへ `min-h-[44px] leading-snug` を適用。

### 2. 検証結果
- `npx next typegen` / `npm run verify:i18n`（全9言語 55キー同期） / `npx tsc --noEmit` / `npm run lint`（0エラー / 0警告） / `npm run verify:jww`: PASS
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 23b 既存規約維持＋Section 33 モバイルレイアウト静的検証追加）
- `npm run build`: PASS（全75ページ生成）
- 差分ポリシー監査（`git diff src/`）: 中黒（`・`）追加 0件、他社商標 0件、`12px` 未満フォント 0件
- 本番 HTTP 疎通・ステルス404確認（`fitcad-00058-xh2`）:
  - `/` (`200`, `62754B`), `/pricing` (`200`, `106006B`), `/login` (`200`, `11076B`)
  - `/nonexistent-verify-87` (`404`, `Content-Length: 0`, `cache-control: no-store`, `x-robots-tag: noindex, nofollow, noarchive`)
- 本番実測検証（独立ヘッドレス Chrome CDP、`https://fitcad.app`）:
  - `/`・`/pricing`・`/login` × `390×844` / `360×800` / `320×568` 全9パターンで **`overflowPx: 0`・`hdrOverflow: 0`・`overlaps: []`・`clippedHeaderItems: []`**
  - `/pricing` 比較表: 全3幅で内部横スクロール有効（`scrollW: 680` / `clientW: 364, 334, 294`）＋先頭列 `position: sticky`（スクロール時 `left: 13px` 固定）を確認
  - ※ログイン必須の `/projects`・`/admin`・`/settings` および `MemberHeader` は上記静的検証（Section 33）およびビルド通過済み（認証済み実ブラウザ確認は未実施）

---

## 88. プランカード文言簡略化・機能比較表用語整理・ファイル一覧のプロジェクト横断検索実装（`2615b79` / `fitcad-00059-fkf`）

- **実施日**: 2027-01-01
- **実装コミット**: `2615b79`
- **Cloud Build**: `b49a92a3-fb60-4f5d-8e65-d82e6a3f385a` (`SUCCESS`)
- **Cloud Run リビジョン**: `fitcad-00059-fkf` (`100%`)

### 1. 主な変更内容
1. **プランカード文言の簡略化（`src/lib/plans.ts` / `src/app/(public)/page.tsx` / `src/app/(public)/pricing/page.tsx`）**:
   - `PublicShowcasePlan` に `cardUsersLabel` / `cardFilesLabel` / `cardUseCaseLabel` / `fileLimitSummaryLabel` を追加（中黒（`・`）なし）。
   - `Free`（1名固定 / 5件まで / 機能確認と単体共有の体験向け）、`Personal`（1名固定 / 30件まで / 個人実務の図面整理とフォルダ管理向け）、`Basic`（2名〜 / 200件まで（1名追加ごと+100件） / 少人数チームでの図面共有向け）、`Team`（10名〜 / 2,000件まで（1名追加ごと+200件） / 組織利用とアカウント統制向け）、`Pro`（30名〜 / 9,000件まで（1名追加ごと+300件） / 大規模運用と監査ログ対応向け）に統一。
   - 月額料金（`Free`＝「無料」、有料プラン＝「準備中」、`Pro` 請求書払い＝「準備中（年額一括で対応予定）」）を維持。
2. **ユーザー種別の説明追加と機能比較表の用語整理（`src/app/(public)/pricing/page.tsx`）**:
   - 比較表直上に `pricing-user-roles` セクションを追加（編集ユーザー / 閲覧ユーザー / 管理専用ユーザー）。
   - `テナント` 表記をすべて排除し、重複していた「ファイル上限（1名あたり）」と「初期テナント合計枠」を単一行 `ファイル上限（2Dと3D合算）` に統合。
   - 2D図面と3Dモデルが `ファイル一覧` に統合され、種別フィルタで絞り込める旨を注記および表内 `〇（種別フィルタ対応）` で明記。
3. **ファイル一覧のプロジェクト横断検索と所属バッジ（`src/lib/file-list-filter.ts` / `src/app/projects/ProjectsClient.tsx`）**:
   - 純粋関数モジュール `src/lib/file-list-filter.ts` を新設し、検索スコープ（`all_projects` / `current_project`）、種別フィルタ（`all` / `drawing` / `model`）、プロジェクト名とフォルダ名を含むキーワード検索、および所属バッジ解決（`resolveFileLocationLabel`）を実装。
   - `/projects` に `全プロジェクト横断` / `現在のプロジェクト内` 切替UI（`file-search-scope-toggle`）を追加し、横断表示や検索時に2D図面と3Dモデルの両行へ所属プロジェクト名（フォルダ名）バッジを表示して同名ファイルを識別可能化。
   - `admin`（管理専用）ロールのゼロバイト HTTP `404` 遮断と既存モバイルレスポンシブ規約を維持。

### 2. 検証結果
- `npx next typegen` / `npm run verify:i18n`（全9言語 55キー同期） / `npx tsc --noEmit` / `npm run lint`（0エラー / 0警告） / `npm run verify:jww`: PASS
- `npx tsx scripts/verify-model-hierarchy-3d.ts`: PASS（Section 34 追加: プランカード文言・`テナント` 排除・ユーザー種別説明・横断検索/所属バッジ単体テスト・`admin` 遮断確認）
- `npm run build`: PASS（全75ページ生成）
- 差分ポリシー監査（`git diff src/` + `src/lib/file-list-filter.ts`）: 中黒（`・`）追加 0件、他社商標 0件、`12px` 未満フォント 0件
- 本番ステルス404確認（`fitcad-00059-fkf`）:
  - `/projects`, `/api/projects`, `/__nonexistent_check__` すべて `status: 404`, `bytes: 0`, `content-length: 0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`, `x-powered-by: null`
- 本番実測検証（独立ヘッドレス Chrome CDP、`https://fitcad.app`）:
  - `/`・`/pricing` × `1280×800` / `390×844` / `360×800` / `320×568` 全8パターンで **`overflowPx <= 0`・`hdrOverflow: 0`・`overlaps: []`・`clippedHeaderItems: []`**
  - `/pricing` DOM 検証: `hasTenantWord: false`、`hasFreeCard..hasProCard: true`、`hasUserRoles: true`、`hasCombinedLimitRow: true`、`hasUnifiedFileListFilter: true`
  - `/pricing` 比較表（モバイル3幅）: 内部横スクロール有効（`scrollW: 680` / `clientW: 364, 334, 294`）＋先頭列 `position: sticky`（`left: 13px` 固定）

---

## 89. 料金表14px刷新・AND上限割当・画像挿入制限・個別値引き・販売会社管理と `/partner` ポータル実装（`807b8bd` / `fitcad-00060-drp`）

- **実施日**: 2027-01-01
- **実装コミット**: `807b8bd`
- **Cloud Build**: `d3eee99b-63b8-4e99-9e99-5162f7c59c19` (`SUCCESS`)
- **Cloud Run リビジョン**: `fitcad-00060-drp` (`100%`)

### 1. 主な変更内容
1. **料金・プラン比較表の改修（`src/lib/plans.ts` / `src/app/(public)/pricing/page.tsx`）**:
   - カウント単位を「件」へ統一し、`クォータ`/`クオータ`/`テナント` を完全排除。「すべて」を「全て」へ統一。
   - 比較表を `14px`（`text-sm`）に統一し、カッコ内補足を改行表示（`subLabel` / `{ main, sub }`）。
   - 行構成を「編集 → 閲覧 → 管理」順に整理（`初期ユーザー数（全て編集ユーザー）` / `編集ユーザー追加` / `閲覧ユーザー追加`（無料表記なし） / `管理ユーザー追加（無料）`）し、`画像挿入` / `ファイル枠の共有` / `個人別上限の割当` / `プロジェクト別上限の割当` / `強制ログアウト/一時停止（凍結）（課金対象外）` を反映。
2. **機能制限・AND上限割当・ワークスペース初期値・画像挿入（`src/lib/plan-entitlements.ts` / `src/lib/quota.ts` / `src/lib/cad/*` / `/editor/[drawingId]` / `/admin` / `/settings`）**:
   - `imageInsertAllowed`（`Free`: 制限、`Personal+`: 許可）を `ImageEntity`（`src/lib/cad/types.ts`、`geometry.ts`、`operations.ts`、`renderer.ts`）と保存API（`/api/drawings/[drawingId]`、`/api/models/[modelId]`）およびエディタUI（`画像挿入` ボタン）に実装。
   - `Basic`: 個人別上限のみ可、`Team`/`Pro`: 個人別上限とプロジェクト別上限の併用可。`evaluateFileCreationQuotaForProject` により「全体上限」「個人別上限」「PJ別上限」のうち最も厳しい上限（AND条件）で新規作成を停止（`drawings` / `import` / `copy` / `batch-transfer` / `models` 全作成系に適用）。
   - ワークスペース設定（`/settings`、`PATCH /api/settings/tenant`）へ個人別・PJ別の初期上限設定を追加し、新規メンバー追加（`settings/members` / `settings/users` / `public/invitations`）および新規PJ作成（`api/projects`）時に自動適用。`/admin` には `admin` ロールでも操作可能な `プロジェクト別ファイル上限管理`（`/api/admin/project-limits`）を追加。
3. **個別値引き機能（`src/lib/tenant-contract.ts` / `/api/sysadmin/tenants/[tenantId]/contract` / `SysadminClient.tsx`）**:
   - 値引き種別（`金額（円）` / `率（%）`）、適用期間（`継続` / `指定ヶ月数` / `期限日指定`）、適用理由メモ、計算順（`定価 − 個別値引き ＝ 売価` → `売価 × 仕切り率` または `仕切り額上書き`）を実装。
4. **販売会社管理機能（`src/lib/partners.ts` / `/api/sysadmin/partners*` / `SysadminPartnersPanel.tsx`）**:
   - `SystemConfig`（`id = "partner_registry_v1"`、スキーママイグレーション不要）で販社情報・仕切り率履歴・顧客紐付けを永続化。
   - `/sysadmin` に `販売会社一覧` タブを追加し、新規登録・承認・停止・解除・仕切り率編集/履歴・顧客紐付け・月次一括請求予定額の集計・請求書発行代行ON/OFFを実装。
5. **非公開販社ポータル `/partner` とクローラー対策（`src/app/partner/*` / `src/app/api/partner/*` / `src/lib/partner-auth.ts` / `src/lib/session.ts` / `src/proxy.ts` / `src/app/robots.ts` / `src/app/sitemap.ts`）**:
   - `robots.txt` に `Disallow: /partner`、`sitemap.xml` から除外、`/partner` 全レスポンスに `X-Robots-Tag: noindex, nofollow, noarchive` および `<meta name="robots" content="noindex, nofollow, nocache"/>` を付与、公開ページからのリンクを一切配置しない。
   - `fitcad_partner_session`（HMAC `"partner:"` ドメイン分離）でサービス本体・システム管理とセッションを完全分離。
   - 申込（Web規約同意必須 → 承認待ち）、承認後ダッシュボード（自社顧客のみスコープ制限、売価・仕入・粗利表示、紹介リンク・QRコード、`?partner=<slug>` 経由の新規登録自動紐付け）、請求書/領収書発行代行ON/OFF（ON時の顧客向け帳票は `/api/partner/invoices/[tenantId]` および `/api/billing/partner-document` ともに「売価」のみ記載し「仕入」「粗利」を構造上除外）。

### 2. 検証結果
- `npx next typegen` / `npm run verify:i18n`（全9言語 55キー同期） / `npx tsc --noEmit` / `npm run lint`（0エラー / 0警告） / `npm run verify:jww` / `npx tsx scripts/verify-model-hierarchy-3d.ts`（Section 35追加、全PASS） / `npm run build`（全86ページ生成）: **すべて PASS**
- 差分ポリシー監査（追跡差分＋新規ファイル）: 中黒（`・`）追加 `0件`、他社商標 `0件`、`12px`未満フォント `0件`
- 本番 HTTP 検証（`fitcad-00060-drp`）:
  - `/robots.txt`: `200`, `Disallow: /partner` 確認
  - `/sitemap.xml`: `200`, `/partner` 不含確認
  - `/partner`: `200`, `X-Robots-Tag: noindex, nofollow, noarchive`, `<meta name="robots" content="noindex, nofollow, nocache"/>` 確認
  - `/api/partner/dashboard`, `/projects`, `/__nonexistent_check__`: すべて `404`, `0 bytes`, `Content-Length: 0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`
- 本番実測検証（独立ヘッドレス Chrome CDP、`https://fitcad.app`）:
  - `/`・`/pricing`・`/partner` × `1280×800` / `390×844` / `360×800` / `320×568` 全12パターンで **`overflowPx <= 0`・`hdrOverflow: 0`・`overlaps: []`・`hasNoPartnerLink: true`**
  - `/pricing` DOM 検証: `tableFontSize: "14px"`、`hasTenantWord: false`、`hasQuotaWord: false`、`hasAllKanji: true`、`hasImageInsert: true`、`hasPerUserLimit: true`、`hasPerProjectLimit: true`、`hasForceLogout: true`
  - `/pricing` 比較表（モバイル3幅）: 内部横スクロール有効（`scrollW: 680` / `clientW: 364, 334, 294`）＋先頭列 `position: sticky`（`left: 13px` 固定）

---

## 90. お問い合わせ転送と専用スレッド隠蔽・`/sysadmin` 6プラン化と表記整理・Pro監査ログ長期保持/出力（`540f3f6` / `fitcad-00061-qvb`）

- **実施日**: 2027-01-01
- **実装コミット**: `540f3f6`
- **Cloud Build**: `a5c13ee6-13a0-44f4-b99e-5ad3de3823ef` (`SUCCESS`)
- **Cloud Run リビジョン**: `fitcad-00061-qvb` (`100%`)
- **DBスキーマ変更**: なし（既存 `SystemConfig` の `inquiry_meta_v1`・`plan_defaults_v2` 行および `Tenant.featureFlags` を利用）

### 1. 主な変更内容
1. **お問い合わせ管理（転送・ループ防止・運営アドレス隠蔽・顧客専用スレッド）**:
   - `src/lib/mailer.ts`: `headers` / `fromOverride` 対応および `isPotentialAutoReplyOrLoop`（送信元一致、`[FitCAD-FORWARD]`、`Auto-Submitted`、`自動応答`、`配信不能` 等）を追加。
   - `src/lib/inquiry-store.ts`: `SystemConfig`（`inquiry_meta_v1`）で内部メモ、専用スレッドトークン（24バイト乱数 `base64url`）、有効期限、転送設定、転送ログ（`SENT` / `FAILED` / `RECORD_ONLY` / `SKIPPED_LOOP`）を保持。
   - `/api/public/contact`: 受信保存後にスレッドトークン発行および自動転送通知（ループ防止ヘッダ付き、DBデータ保持）。
   - `/api/sysadmin/inquiries`・`/api/sysadmin/inquiries/[inquiryId]`・`/api/sysadmin/inquiries/[inquiryId]/reply`: 転送設定、内部メモ、手動転送・転送ログ、返信時のシステム専用送信元からの「返信を記載しました」通知＋専用URLメール（**回答本文および運営側の本来のメールアドレスは非露出**）。
   - `/inquiry/[token]`（`page.tsx` / `InquiryThreadClient.tsx`）および `/api/public/inquiry/[token]`: ログイン不要の顧客向けスレッド（閲覧と追加連絡）。担当者メール・内部メモ・転送ログは構造上除外。無効/期限切れ時はゼロバイト HTTP `404`、`X-Robots-Tag: noindex, nofollow, noarchive` および `robots.txt` の `Disallow: /inquiry/` を適用。
2. **`/sysadmin` 6プラン化と `クォータ`/`クオータ` 表記の完全排除**:
   - `src/lib/sysadmin-plans.ts`・`src/lib/plan-entitlements.ts`・`src/lib/quota.ts`・`src/lib/tenant-contract.ts`・`src/lib/partners.ts`: `Free` / `Personal` / `Basic` / `Team` / `Pro` / `Enterprise` の6区分へ統一（旧名 `Trial`→`Free`、`Mini`→`Personal`、`PERSONAL_MAX`→`Enterprise` を整合マッピング）。`/sysadmin` 全フィルタ・モーダル・第1層規定値（`plan_defaults_v2`）を6区分化。
   - `src/` 配下全ファイル（`SysadminClient.tsx`, `SettingsClient.tsx`, `ProjectsClient.tsx`, `dictionaries.ts`, `privacy/page.tsx`, `plans.ts`）および `scripts/generate-manual.ts`（`manual-data.json` 再生成）から `クォータ` / `クオータ` を完全排除（`3層クォータ規定値` → `利用上限規定値`、`利用クォータ / 干渉回数` → `利用状況 / 干渉回数` 等）。
3. **Pro/Enterprise 監査ログの網羅・保持期間・CSV/JSON 出力**:
   - イベント記録拡充: `AUTH_LOGIN`（`auth/google`）、`AUTH_LOGOUT`（`auth/logout`）、`DRAWING_DELETE`（`drawings/[drawingId]`・`bulk-delete`）、`SHARE_LINK_ISSUE`（`drawings/[drawingId]/share`・`models/[modelId]/share`）を追加（既存の権限・メンバー・強制ログアウト・一時停止と合わせて網羅）。
   - `src/lib/audit-log-export.ts`・`/api/admin/audit-logs`: 保持期間（`Pro`: 365日、`Enterprise`: 1095日）、カテゴリ分類（`FORCE_LOGOUT`/`SUSPEND` を `security` として `auth` より先に判定）、BOM付きUTF-8 CSV出力および JSON出力を実装。
   - `AdminClient.tsx`: 保持期間バッジ、カテゴリ絞り込み、キーワード検索、`CSV出力`/`JSON出力` ボタンを追加。`/pricing` の `監査ログ` 行に `（長期保持とCSV/JSON出力）` を反映。

### 2. 検証結果
- `npx next typegen` / `npm run verify:i18n`（全9言語55キー） / `npx tsc --noEmit` / `npm run lint`（0エラー / 0警告） / `npm run verify:jww` / `npx tsx scripts/verify-model-hierarchy-3d.ts`（Section 36追加・全PASS） / `npm run build`（全86ページ）: **全て PASS**
- ポリシー監査（差分＋新規ファイル）: 中黒（`・`）追加 `0件`、他社商標 `0件`、`12px`未満フォント `0件`、`src/` 内の `クォータ`/`クオータ` `0件`（Section 36f 検証済み）
- 本番 HTTP 検証（`fitcad-00061-qvb`）:
  - `/robots.txt` (`200`, `Disallow: /partner` & `Disallow: /inquiry/`)
  - `/sitemap.xml` (`200`, `/partner` & `/inquiry` 不含)
  - `/inquiry/invalid_token_check_1234567890`, `/api/public/inquiry/invalid_token_check_1234567890`, `/api/partner/dashboard`, `/projects`, `/__nonexistent_check__`: 全て `404`, `0 bytes`, `Content-Length: 0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`
- 本番ヘッドレス Chrome CDP 実測検証（`https://fitcad.app`）:
  - `/`・`/pricing`・`/partner` × `1280×800` / `390×844` / `360×800` / `320×568` 全12パターンで **`overflowPx <= 0`・`hdrOverflow: 0`・`overlaps: []`・`hasNoPartnerLink: true`**
  - `/pricing` DOM: `tableFontSize: "14px"`、`hasTenantWord: false`、`hasQuotaWord: false`、`hasAllKanji: true`、`hasImageInsert: true`、`hasPerUserLimit: true`、`hasPerProjectLimit: true`、`hasForceLogout: true`、`hasAuditExportNote: true`

---

## 91. UI表記・料金比較表整理・モデル共有制御・Basic作成者消費型ルール（`1814a43` / `fitcad-00062-gbs`）

- **実施日**: 2027-01-02
- **実装コミット**: `1814a43`
- **Cloud Build**: `b6bd89c9-6eb5-41e7-9298-3d0afcb20a63` (`SUCCESS`)
- **Cloud Run リビジョン**: `fitcad-00062-gbs` (`100%`)
- **DBスキーマ変更**: なし

### 1. 主な変更内容
1. **ヘッダーとメタデータのタグライン統一**:
   - `src/components/PublicSiteShell.tsx`、`src/app/layout.tsx`、`src/i18n/dictionaries.ts` のタグラインを `建築現場での実務特化 2D CAD` → `建築現場での実務特化CAD` へ更新。
2. **料金比較表（`/pricing` および `src/lib/plans.ts`）の整理**:
   - 比較表のリード文を「`初期ユーザーは全員「編集ユーザー」です。編集ユーザーの人数に応じて、ファイルの保存上限が増えます。`」へ簡素化。
   - `月額料金` の下に `年額料金` 行（`Free`: `—`、有料プラン: `準備中`）を追加し、`請求書払い` を `お支払い方法` に改称。
   - `初期ユーザー数` のサブテキスト削除、`管理ユーザー追加` の見出し側 `無料` 削除（セル側を通常色で `1名まで（無料）` / `無制限（無料）`）、`ファイル上限` サブテキスト削除、`ファイル一覧` → `ファイル管理`（サブ削除）、`単体共有` → `図面共有`（サブ削除）、`強制ログアウト/一時停止（凍結）` のサブ削除、`多言語対応` サブ括弧外しを実施。
   - `モデル共有` 行（`Free`: `—`、`Personal` 以上: `〇`）と `Google認証` 行（全プラン `〇`）を追加し、`Microsoft認証（Entra ID）` は比較表から削除してマニュアル（`settings-auth`）へ集約。
   - 薄灰色のサブ情報から括弧 `()` を完全に除去（`mutedWithParens: []`）。
3. **モデル共有のプラン制御（`Free` 制限 / `Personal` 以上許可）**:
   - `src/lib/plan-entitlements.ts` に `modelShareAllowed` を追加。
   - `src/app/api/models/[modelId]/share/route.ts` で未許可時 `403` ガードを追加し、`ProjectsClient.tsx`（見出しを `3Dモデル共有` へ更新）および `clash-check/page.tsx` / `ClashCheckClient.tsx` のボタンを無効化・エラー通知対応。
4. **`Basic` プランの作成者消費型ファイル枠ルール統一**:
   - `src/lib/quota.ts` の `user_limit` メッセージを「作成者の個人別ファイル上限（全プロジェクトの2D図面と3Dモデル合算）」へ明確化（`Basic` では `resolveProjectAllocatedFileLimit` が常に `null`）。
   - `src/app/api/drawings/[drawingId]/sync/route.ts`、`src/app/api/drawings/import/route.ts`、`src/app/api/sync/push/route.ts` の上限判定を共通ルールへ統一（単位 `枚` → `件`）。
   - `src/app/api/admin/members/route.ts` で同期図面数も個人別使用件数へ合算。
   - `AdminClient.tsx`、`SettingsClient.tsx`、`scripts/generate-manual.ts`（`manual-data.json` 再生成 `sig=4bfe7ec3bfb5`）に作成者消費型ルールおよび認証要件（`Microsoft認証（Entra ID）`）を反映。

### 2. 検証結果
- `npx tsx scripts/generate-manual.ts` / `npx next typegen` / `npm run verify:i18n`（全9言語55キー） / `npx tsc --noEmit` / `npm run lint`（0エラー / 0警告） / `npm run verify:jww` / `npx tsx scripts/verify-model-hierarchy-3d.ts`（Section 37追加・全PASS） / `npm run build`（全86ページ）: **全て PASS**
- ポリシー監査（`git diff` 追加行）: 中黒（`・`）`0件`、`クォータ`/`クオータ` `0件`、他社商標 `0件`、`12px`未満フォント `0件`
- 本番 HTTP 検証（`fitcad-00062-gbs`）:
  - `/` (`200`, `hasNewTagline: true`, `hasOldTagline: false`)、`/pricing` (`200`, `hasNewTagline: true`, `hasOldTagline: false`)
  - `/robots.txt` (`200`, `Disallow: /partner` & `Disallow: /inquiry/`)、`/sitemap.xml` (`200`, `/partner` & `/inquiry` 不含)
  - `/projects`, `/api/partner/dashboard`, `/__nonexistent_check__`: 全て `404`, `0 bytes`, `Content-Length: 0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`
- 本番ヘッドレス Chrome CDP 実測検証（`https://fitcad.app`）:
  - `/` および `/pricing` × `1280×800` / `390×844` / `360×800` / `320×568` 全8パターンで **`overflowPx <= 0`・`hdrOverflow: 0`**
  - `/pricing` DOM（全4幅）: `tableFontSize: "14px"`、`rowCount: 24`、`stickyPos: "sticky"`、`stickyLeft: "0px"`、`hasLeadCopy: true`、`hasAnnualPrice: true`、`hasPaymentMethod: true`、`hasFileMgmt: true`、`hasDrawingShare: true`、`hasModelShare: true`、`hasGoogleAuth: true`、`hasTeamAdminFree: true`、`hasProAdminFree: true`、`hasMicrosoftAuth: false`、`hasEntraId: false`、`hasOldSingleShare: false`、`hasOldNonBillable: false`、`hasQuotaWord: false`、`mutedWithParens: []`
  - モバイル3幅（`390`/`360`/`320`）の比較表内部横スクロール: `scrollW: 680` / `clientW: 364, 334, 294`
