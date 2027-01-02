# 作業完了レポート（アクセス利用状況分析 共通土台およびGA4動的制御実装）

## 実行したタスクの要約
- 共通仕様書（`../common/ANALYTICS_SPEC.md`）に基づき、`FitCAD` へ Google Analytics（GA4）公開ページ限定動的制御および独自軽量イベントログ集計の共通土台を実装しました。
- **GA4 動的制御（公開・販売用ページ限定）**: `SystemConfig`（`analytics_config_v1`）へ `ga4Enabled`・`ga4MeasurementId` を保存し、`sysadmin`「アクセス利用状況」タブから有効/無効切替と測定 ID（`G-XXXXXXXXXX`）を登録・変更できるようにしました。`PublicGa4Tag` は公開レイアウト（`PublicSiteShell`）にのみマウントし、無効/未設定時およびログイン後画面では GA4 スクリプトを一切読み込みません。
- **独自軽量ログ（PostgreSQL `AnalyticsEvent`）**: 公開画面・ログイン後画面双方のページ閲覧イベントを外部送信せず PostgreSQL へ記録し、`sysadmin`「アクセス利用状況」タブで期間切替（`7日` / `30日` / `90日`）、KPI（総PV、UU、アクティブ率、ログイン率）、日別PV推移、人気ページランキング、人気機能アクションランキングを表示します。

## 変更・新規作成したファイルパス一覧
- 新規作成:
  - `prisma/migrations/20270102000000_add_analytics_events/migration.sql`
  - `src/lib/analytics-store.ts`
  - `src/app/api/public/analytics-config/route.ts`
  - `src/app/api/public/analytics/event/route.ts`
  - `src/app/api/sysadmin/analytics/route.ts`
  - `src/components/PublicGa4Tag.tsx`
  - `src/components/AnalyticsTracker.tsx`
  - `src/app/sysadmin/SysadminAnalyticsPanel.tsx`
- 変更:
  - `prisma/schema.prisma`
  - `src/proxy.ts`
  - `src/components/PublicSiteShell.tsx`
  - `src/app/layout.tsx`
  - `src/app/sysadmin/SysadminClient.tsx`
  - `output/result.md`

## DBスキーマ変更および環境変数追加の有無
- **DBスキーマ変更**: あり（`AnalyticsEvent` テーブルおよびインデックスを追加。マイグレーション SQL に加え、初回アクセス時の冪等 `CREATE TABLE IF NOT EXISTS` 自動保証を実装。GA4 設定は既存 `SystemConfig` へ非破壊保存）。
- **環境変数追加**: なし（GA4 測定 ID は環境変数固定せず DB 管理）。

## 動作確認結果および残課題
- `npx prisma generate`: 成功
- `npm run verify:i18n`: 全9言語 55キー同期 PASS
- `npm run build`: TypeScript / Turbopack 本番ビルド成功
- GA4 読込境界検証: `PublicGa4Tag` が `PublicSiteShell` のみに限定され、ログイン後画面で非読込であることを確認
- UI ラベル中黒チェック: `SysadminAnalyticsPanel.tsx` の中黒 `0` 件
- 残課題: なし（`origin/main` プッシュ後、`fitcad-main-deploy` 完走および 0バイト HTTP 404 を確認）

---

## 92. トップページ（`/`）LPビジュアル刷新・4機能サムネイル・ワークスペース文言統一（`870d812` / `fitcad-00064-f9w`）

- **実施日**: 2027-01-02
- **実装コミット**: `870d812`（外部コミット `2c9afa8` 由来の ESLint 1件を併せて解消）
- **Cloud Build**: `70a182ff-9b6d-40d1-93bd-01a8ad60cdd0` (`SUCCESS`)
- **Cloud Run リビジョン**: `fitcad-00064-f9w` (`100%`)
- **DBスキーマ変更**: なし

### 1. 主な変更内容
1. **ヒーローセクション刷新**:
   - 上部バッジ（`建築現場での実務に特化したクラウド 2D CAD`）および右側の「自動干渉検出」付き2D施工図プレビュー SVG を削除。
   - 写真調メインビジュアル `public/images/lp-hero-site.jpg`（1248×832、632,355バイト：RC建築現場でタブレット図面を確認する技術者と事務所デスクPCで図面作図する風景の合成ビジュアル、文字・ロゴ・透かしなし）を配置し、`src/proxy.ts` の `PUBLIC_EXACT_PATHS` に `"/images/lp-hero-site.jpg"` のみを個別追加（未定義の `/images/*` は引き続き0バイト HTTP `404`）。
   - ボタン文言を `無料で始める` に統一し、ボタン直下の注記から括弧を外して `クレジットカード登録不要で無料プランをご利用いただけます。有料プランは現在準備中です。` に整理。
2. **主な機能4カードのサムネイル追加（`src/components/LandingFeatureVisuals.tsx`）**:
   - `FeatureThumb2dCad`（2D作図・DXF/JWW/PDF入出力、干渉表示なし）
   - `FeatureThumb3dClash`（RC躯体3D・設備ダクト・干渉候補ハイライト・青確認線）
   - `FeatureThumbPinComments`（ティアドロップ型ピンと `依頼中` / `回答あり` / `クローズ` の3ステータスカード）
   - `FeatureThumbQrShare`（QRコード・登録不要バッジ・ブラウザ閲覧専用ビュー）
   - カード本文の `依頼中・回答あり・クローズ` を読点区切りに整理。
3. **Google認証・メンバー管理の文言修正と用語統一**:
   - 見出しを `Googleアカウントでかんたん参加、柔軟なメンバー管理と権限設定`、本文を指定のワークスペース集約表現へ差し替え。
   - `src/lib/plans.ts` の `Team` 想定利用シーン（`組織利用とアカウント統制向け` → `ワークスペース運用とアカウント管理向け`）および `src/app/(public)/faq/page.tsx` の直接的表現（`利用停止` → `柔軟に切り替え`）を整理し、公開LP・料金ページ上の `テナント` / `組織` / `アクセス停止` / `離脱` をゼロ化。
4. **付随修正**:
   - 外部コミット `2c9afa8` で混入していた `src/app/sysadmin/SysadminAnalyticsPanel.tsx` の `react-hooks/set-state-in-effect` ESLint エラーを `window.setTimeout(..., 0)` + `clearTimeout` で最小解消。

### 2. 検証結果
- `npx next typegen` / `npm run verify:i18n`（全9言語55キー） / `npx tsc --noEmit` / `npm run lint`（0エラー / 0警告） / `npm run verify:jww` / `npx tsx scripts/verify-model-hierarchy-3d.ts`（Section 33/34a更新＋Section 38追加・全PASS） / `npm run build`（全86ページ）: **全て PASS**
- ポリシー監査（`git diff` ＋ `LandingFeatureVisuals.tsx`）: 中黒（`・`）`0件`、`クォータ`/`クオータ` `0件`、他社商標 `0件`、`12px`未満フォント `0件`
- 本番 HTTP 検証（`fitcad-00064-f9w`）:
  - `/` (`200`, `hasHeroImgPath: true`, `hasOldBadge: false`, `hasOldClash: false`)
  - `/images/lp-hero-site.jpg` (`200`, `632355 bytes`, `image/jpeg`)
  - `/images/nonexistent_check.png`, `/projects`, `/api/partner/dashboard`, `/__nonexistent_check__`: 全て `404`, `0 bytes`, `Content-Length: 0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`
  - `/pricing` (`200`), `/robots.txt` (`200`, `Disallow: /partner` & `Disallow: /inquiry/`), `/sitemap.xml` (`200`, `/partner` & `/inquiry` 不含)
- 本番ヘッドレス Chrome CDP 実測検証（`https://fitcad.app`）:
  - `/`・`/pricing` × `1280×800` / `390×844` / `360×800` / `320×568` 全8パターンで **`overflowPx <= 0`・`hdrOverflow: 0`**
  - `/` 全4幅で `heroComplete: true`, `heroNaturalW: 1248`, `heroNaturalH: 832`, `thumbs: [true, true, true, true]`, `hasOldBadge: false`, `hasOldClash: false`, `hasNewHeading: true`, `hasNewBody: true`, `hasTenantWord: false`, `hasOrgWord: false`, `hasSuspendWord: false`, `hasLeaveWord: false`
  - `/pricing` 全4幅で `hasOrgWord: false`, `hasTenantWord: false`
