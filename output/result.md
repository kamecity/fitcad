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

---

## 93. 上部メニュー整理・工程メモ新設・共有管理（`Team`以上）新設（`81080b2` / `fitcad-00065-2mx`）

- **実施日**: 2027-01-02
- **実装コミット**: `81080b2`（29ファイル、`+4,073 / -26`）
- **Cloud Build**: `475f58f5-532f-461c-9bbf-c35cd6843e6b` (`SUCCESS`)
- **Cloud Run リビジョン**: `fitcad-00065-2mx` (`100%`)
- **DBスキーマ変更**: なし（工程メモは既存 `SystemConfig` の `schedule_memos_v1` 行に保持）

### 1. 主な変更内容
1. **上部メニューの整理（`src/components/MemberHeader.tsx`、`src/app/api/workspaces/route.ts`、`src/i18n/dictionaries.ts`）**:
   - 上部ナビゲーションから `3Dモデル`（`/clash-check`）を削除し、ファイル一覧（`/projects`）の `新規モデル` ボタン・各モデル行から開く導線へ統一。
   - 上部ナビゲーションに `共有管理`（`/shares`、`nav.shares` 全9言語56キー同期）を追加（`shareManagementAllowed`＝`Team` 以上で表示）。
2. **「工程メモ」機能の新設**:
   - `src/lib/schedule-memos.ts`: UTC基準の安全な日付演算（`diffDaysInclusive` / `moveBarByDays` / `resizeBarByDays` / `computeBarGeometry` / `sanitizeScheduleRows` / `isScheduleShareValid` / `sanitizeScheduleForPublicView`）、5色バー定義、ゼロマイグレーション永続化（`schedule_memos_v1`）。依存線・クリティカルパス・出来高・マスター変換は一切含まない軽量設計。
   - API: `src/app/api/schedules/route.ts`、`src/app/api/schedules/[scheduleId]/route.ts`、`src/app/api/schedules/[scheduleId]/share/route.ts`、`src/app/api/public/schedule-share/[token]/route.ts`。
   - UI: `src/components/ScheduleGanttEditor.tsx`（左ペイン固定幅・横スクロールなし［作業内容・着手日・完了日・色・上下移動・削除］、右ペイン横スクロールタイムライン［Pointer Events 統一、空白マス新規配置、バー中央ドラッグ移動、広めヒット領域の左右端リサイズハンドル、バー上 `touch-action: none` とバー外 `touch-action: pan-x pan-y` 分離］、モバイル縦積み対応）、`src/app/schedules/[scheduleId]/`（工事名称インライン編集、作成者自動設定、全体期間、全体メモ欄、QR共有モーダル）、`src/app/v/schedule/[token]/`（ログイン不要・閲覧専用ビュー）。
   - `/projects` 統合: `src/lib/file-list-filter.ts`（`filterSchedulesByScopeAndQuery`、`schedule` タブ）、`src/app/api/projects/route.ts`、`ProjectsClient.tsx`（`新規工程メモ`、`新規モデル`、`工程メモ` タブ・一覧行・共有QRモーダル）。
3. **「共有管理」機能の新設（対象プラン: `Team` 以上）**:
   - `src/lib/plan-entitlements.ts`: `shareManagementAllowed`（`Free`/`Personal`/`Basic`: `false`、`Team`/`Pro`/`Enterprise` および無制限オーバーライド: `true`）。
   - `src/lib/share-management.ts`、`src/app/api/shares/route.ts`、`src/app/api/shares/[resourceType]/[id]/route.ts`、`src/app/shares/`（`page.tsx` / `SharesClient.tsx`）: 2D図面・3Dモデル・工程メモの全共有リンク横断一覧、種別/公開ステータス（有効・期限切れ・無効）/キーワード絞り込み、ワンクリック公開停止・再有効化、有効期限変更、コメント権限切替。
   - 監査ログ連携: `SHARE_REVOKE`、`SHARE_EXPIRY_UPDATE`、`SHARE_PERMISSION_UPDATE`、`SHARE_UPDATE` を既存監査ログへ記録。
   - 料金表（`src/lib/plans.ts`、`src/app/(public)/pricing/page.tsx`）に `共有管理` 行（`Free`/`Personal`/`Basic`: `—`、`Team`/`Pro`: `〇`）を追加。
   - ステルス制御（`src/proxy.ts`、`src/app/robots.ts`）: `/shares`・`/api/shares*`（未認可および非対象プラン）、`/schedules/*`・`/api/schedules*`（未認可および `admin` 専用）、`/v/schedule/[token]`・`/api/public/schedule-share/[token]`（無効・期限切れ・停止済み）を0バイト HTTP `404` で遮断。
   - マニュアル（`scripts/generate-manual.ts`、`src/generated/manual-data.json` `sig=940d8a5420a9`）に `工程メモの作成と共有` と `共有管理（Team以上）` を追記。

### 2. 検証結果
- `npx tsx scripts/generate-manual.ts` / `npx next typegen` / `npm run verify:i18n`（全9言語56キー） / `npx tsc --noEmit` / `npm run lint`（0エラー / 0警告） / `npm run verify:jww` / `npx tsx scripts/verify-model-hierarchy-3d.ts`（Section 27更新＋Section 39追加・全PASS） / `npm run build`（全89ページ）: **全て PASS**
- ポリシー監査（`git diff` ＋ 新規15ファイル）: UI中黒（`・`）`0件`、`クォータ`/`クオータ` `0件`、他社商標 `0件`、`12px`未満フォント `0件`
- 本番 HTTP 検証（`fitcad-00065-2mx`）:
  - `/` (`200`), `/pricing` (`200`), `/robots.txt` (`200`, `Disallow: /shares` & `Disallow: /schedules/`), `/sitemap.xml` (`200`, `/shares` & `/schedules` 不含)
  - `/shares`, `/api/shares`, `/schedules/sch_nonexistent_check`, `/api/schedules`, `/v/schedule/invalid_token_check_123456`, `/api/public/schedule-share/invalid_token_check_123456`, `/projects`, `/__nonexistent_check__`: 全て `404`, `0 bytes`, `Content-Length: 0`, `x-robots-tag: noindex, nofollow, noarchive`, `cache-control: no-store`, `set-cookie: null`
- 本番ヘッドレス Chrome CDP 実測検証（`https://fitcad.app/pricing`）:
  - `1280×800` / `390×844` / `360×800` / `320×568` 全4幅で `overflowPx <= 0`、`hdrOverflow: 0`、`tableFontSize: "14px"`、`shareRowCells: ["共有管理", "—", "—", "—", "〇", "〇"]`

---

## 94. `/pricing` 比較表カテゴリ整理・`Microsoft認証` 復帰・暗号化行追加・表現整理（`a14d88d` / `fitcad-00066-4hp`）

- **実施日**: 2027-01-02
- **実装コミット**: `a14d88d`（2ファイル、`+307 / -179`）
- **Cloud Build**: `dd76f31c-f24e-44af-8588-98187b1feb32` (`SUCCESS`)
- **Cloud Run リビジョン**: `fitcad-00066-4hp` (`100%`)
- **DBスキーマ変更**: なし

### 1. Microsoft認証の現状確認（切り分け結果）
- ログイン画面・認証API・認証基盤すべてに実装が残っていることを確認（削除コミットは存在しない）:
  - `src/app/login/LoginClient.tsx`: `handleMicrosoftLogin` および `login-microsoft-btn`（「Microsoftアカウントでログイン（チーム以上）」）
  - `src/app/api/auth/microsoft/route.ts`: `POST /api/auth/microsoft`（`verifyFirebaseIdToken` ＋ `microsoftAuthAllowed`＝`Team`以上チェック ＋ 監査ログ）
  - `src/lib/firebase-client.ts`: `signInWithMicrosoftMinimalScope()`（`OAuthProvider("microsoft.com")`）
  - `src/lib/plan-entitlements.ts`: `microsoftAuthAllowed`（`Team`/`Pro`/`Enterprise`: `true`、`Free`/`Personal`/`Basic`: `false`）
- 先の料金表整理（コミット `1814a43`）で `/pricing` の表示行のみ外れていたため、料金表の「認証、セキュリティ」カテゴリに `Microsoft認証` 行のみ復帰させた（`Entra ID` 等の技術説明はマニュアル側を維持）。

### 2. 比較表のカテゴリ整理と文言修正（`src/app/(public)/pricing/page.tsx`）
- カテゴリ見出し行（`colSpan={6}`＋モバイル横スクロール時の左端 `sticky` ラベル）で以下5グループへ整理（中黒を一切使用せず読点区切り）:
  1. **料金、ユーザー数、ファイル上限**（既存の月額料金・年額料金・お支払い方法・初期/追加ユーザー数・ファイル上限・共有/割当・追加オプションを保持）
  2. **作図、設計、共有**（`2D施工図CAD`［`DXF / JWW / PDF入出力`］、`3Dモデルと干渉チェック`、`工程メモ`［`簡易スケジュール`］、`ピン留めコメント`、`QR図面共有`、`モデル共有`、`画像挿入`、`一括エクスポート`）
  3. **ワークスペース、運用管理**（`フォルダとプロジェクト管理`、`共有管理`［`一覧、公開停止、アクセス制御`／`Team`以上`〇`］、`メンバー管理`［`追加、引き継ぎ`／旧「メンバー追加と削除」から改称］、`セッション管理、一時停止`［旧「強制ログアウト/一時停止（凍結）」から改称］）
  4. **認証、セキュリティ**（`Google認証`、`Microsoft認証`［復帰／`Team`以上`〇`］、`通信暗号化`［新規・全`〇`］、`保存データ暗号化`［新規・全`〇`］、`監査ログ`）
  5. **基本仕様、サポート**（`多言語対応`［`9言語`］、`広告表示`、`サポート体制`）
- ユーザー種別カード上の `編集ユーザー` 説明文も「作成、編集、管理が可能」へ整理し、`/pricing` 上から `Entra` / `強制ログアウト` / `凍結` / `削除` をゼロ化。

### 3. 検証結果
- `npx next typegen` / `npm run verify:i18n`（全9言語56キー） / `npx tsc --noEmit` / `npm run lint`（0エラー / 0警告） / `npm run verify:jww` / `npx tsx scripts/verify-model-hierarchy-3d.ts`（Section 32d/34b/37b更新＋Section 40追加・全PASS） / `npm run build`（全89ページ）: **全て PASS**
- ポリシー監査（`git diff`）: UI中黒（`・`）`0件`、`クォータ`/`クオータ` `0件`、他社商標 `0件`、`12px`未満フォント `0件`
- 本番 HTTP 検証（`fitcad-00066-4hp`）: `/pricing` (`200`), `/` (`200`), `/__nonexistent_check__` (`404`, `0 bytes`, `noindex, nofollow, noarchive`, `no-store`)
- 本番ヘッドレス Chrome CDP 実測検証（`https://fitcad.app/pricing`）:
  - `1280×800` / `768×1024` / `390×844` / `360×800` / `320×568` 全5幅で `overflowPx <= 0`、`hdrOverflow: 0`、`tableFontSize: "14px"`
  - `hasEntra: false`, `hasForceLogout: false`, `hasFreeze: false`, `hasDelete: false`, `hasMiddleDot: false`, `hasQuota: false`, `hasMemberManage: true`, `hasSessionSuspend: true`
  - `msCells: ["Microsoft認証","—","—","—","〇","〇"]`、`transitCells: ["通信暗号化","〇","〇","〇","〇","〇"]`、`storageCells: ["保存データ暗号化","〇","〇","〇","〇","〇"]`、`shareCells: ["共有管理一覧、公開停止、アクセス制御","—","—","—","〇","〇"]`
