# 全プロジェクト共通ルールの遵守（最優先）

- タスク開始前に必ず共通仕様の正本である `..\common\AGENTS.md` および `..\common\ENVIRONMENT.md` を読み込み、そこに記載された全プロジェクト共通ルール（進捗率の常時表示、0バイト空応答 HTTP 404 絶対ルール、ローカルビルド確認から `git add`、`git commit`、`git push` までの完走）、共通開発設計ルール、および `..\common\ENVIRONMENT.md` 最新化ルールを遵守すること。
- すべての応答（中間報告および完了報告を含む）の1行目に `[進捗: XX%] 現在のフェーズ` を簡潔に表示すること（例：`[進捗: 40%] ビルド確認中`）。
- 制限エリアへの未認可アクセスおよび未定義パスは、`src/proxy.ts` と `src/lib/stealth-404.ts` の `createStealth404Response()` によりボディ完全空（0 バイト、`Content-Length: 0`、`x-robots-tag: noindex, nofollow, noarchive`、`cache-control: no-store` のみ、`content-type` / `set-cookie` / `x-powered-by` 非付与）の HTTP 404 に統一し、HTML や JSON の 404 を一切返さないこと。
- UIラベルや複合名詞に不要な中黒（・）を使用しないこと（並列の語句を並べる場合のみ可）。

# FitCAD 知財（IP）クリーンルーム開発ポリシー（厳守）

将来の商用販売を前提とし、本リポジトリのすべての機能実装・UI設計・コメント記述・マニュアル自動生成（`scripts/generate-manual.ts` / `/manual`）において以下のクリーンルーム開発ポリシーを厳守すること。

1. **独自コードおよび独自アルゴリズムの徹底**：他社商用CADやOSSのソースコード、ヘルプ文面を一切流用せず、一般的な仕様（振る舞い）のみをもとに独自実装すること。
2. **UIおよびアイコンの完全オリジナル化**：画面意匠やアイコン絵柄は他社製品をトレースせず、汎用アイコンセット（`lucide-react` 等）または自社オリジナルの軽量SVGで統一すること。
3. **他社登録商標の完全排除**：UIラベル、機能モード名、ツールチップ、エラー文言、コード内コメント、自動生成マニュアル（`/manual`）、公開LPに他社登録商標（「AutoCAD」「Autodesk」「Jw_cad」等）を含めないこと。外部互換の表記が必要な場合は「JWW形式」「DXF形式」といった一般的なファイルフォーマット名に留めること。
4. **一般化された業界標準操作概念のみの採用**：業界で広く標準化されている2D CAD操作概念（窓選択／交差選択、オブジェクトスナップ、直交ロック、ダイナミック入力、基本ショートカットおよび短いコマンドエイリアス等）のみを採用すること。

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
