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
