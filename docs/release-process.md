# Mask & Unmask リリース判定・復旧運用手順

## 目的と判断基準

本書はMask & Unmask固有の配布・検証・障害時の復旧手順を記録するものです。リリース可否の判定基準は、digi-garden共通規約 v1.1（`digi-garden/brand-assets`）の `templates/release/product-release-checklist.md` を**唯一のマスターチェックリスト**として使用します。本書のチェック項目でGate Aの要件を代替・緩和しません。

本プロダクトは公開Web版であり、README記載の公開URLは `https://circle-note.com/mask-unmask/` です。現在のホスティングはCloudflare Pages（プロジェクト `mask-unmask`、GitHub `main` をProductionへ自動配信）と確認済みです。過去成功Productionの動作とロールバック操作メニューの表示は確認していますが、**実際の本番ロールバックおよび公開停止・遮断の権限と実効性は未検証**です。直前正常版のID・画面設定・適用権限を運用担当が必ず再確認し、未確認のまま公開操作・ロールバック操作を実施しないでください。詳細は `docs/incident-recovery-cloudflare-pages.md` に記録します。

## CIの証跡と配布物の保管

通常のPRとmain更新では、検証済みの通常版とStandalone版の全ファイルのSHA-256をCIのJob Summaryに記録します。PRでは一時的なマージコミットを検証する場合があります。公開時は確定したmainのSHAと、そのSHAで成功した実行のURLを記録してください。通常CIでは配布物をアップロードしません。

Playwrightのテストが失敗した場合だけ、生成済みの1280pxレイアウト画像と再試行時のトレースを3日間保存します。画像は失敗箇所を示すとは限りません。テストには架空の入力だけを使います。資料が未生成の場合や保存に失敗した場合も、E2Eの失敗判定は維持します。

公開前に運用担当が確定したmainのクリーンな作業コピーで、CIと同じNode.jsを使い、次を順に実行します（LinuxまたはWSL）。

~~~bash
set -euo pipefail
npm ci
npm run build:standalone
npm run audit:distribution
npm run scan:dist:secrets
find dist dist-standalone -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum > SHA256SUMS
sha256sum -c SHA256SUMS
~~~

Job Summaryの一覧とファイル名・件数・ハッシュを照合し、不一致や欠落があれば公開を止めて原因を確認します。両出力ディレクトリとSHA256SUMS、対応SHA、CIのURLをリポジトリ外のアクセス制限された保管先にまとめ、別媒体のコピーでも同じ階層から sha256sum -c SHA256SUMS を実行します。保管と照合が完了してから公開を判断し、公開後に配信先ごとのデプロイIDを追記します。

## 通常リリース（実行順）

Cloudflare Pagesの運用設定は、マージ前に対象プロジェクトの管理画面で再確認します。リポジトリで定義する既存本番向けビルドは `npm run build`、出力は `dist/` です。独立検証用の構成は `npm run build:standalone` と `dist-standalone/` を使用します。Productionブランチと自動配信、ビルドコマンドと出力先、Node.jsバージョン、Preview対象ブランチを画面で照合します。`Deployments` の現行ProductionのコミットSHA・デプロイID・URLと、切り戻し候補の成功済みProductionのSHA・IDをリリース記録に残します。Previewは本番の切り戻し先に指定できません。

依存更新のStacked PRは、承認後に親PRを先に反映し、子PRのBaseとファイル差分を確認します。親PRをsquashした場合はコミットSHAが変わるため、ファイル差分を照合し、親PRの変更が再導入されないことを確認します。子PRの最終Baseに対するCIが成功したことを確認してから、次の公開判断に進みます。

1. **変更凍結と識別**：対象PR、mainのコミットSHA、製品バージョン、ソースとビルド成果物の対応、デプロイ先のアカウント・プロジェクト・環境を記録する。未マージのPRを公開済みと誤記しない。
2. **Gate A判定**：共通マスターチェックリストの全項目を `PASS / FAIL / N/A / NOT_RUN` で評価し、証跡URLを残す。未知の重大リスクやGate A FAILがあれば公開しない。
3. **事前テスト**：対象SHAのCI（type-check、unit、perf、build、Playwright E2E）を確認する。CSP/HTTPヘッダー、プライバシー、法務ページ、OSS表示、プライベート脆弱性報告導線を検証する。
4. **バックアップ・切り戻し準備**：直前に**正常稼働が確認済み**のデプロイID、日時、成果物、対応SHA、切り戻し担当者と権限を記録する。ホスティングのデプロイ履歴・再デプロイ／ロールバック機能を実際に確認する。機能がない場合は再配布可能な旧成果物と操作手順を確保する。
5. **公開操作**：運用担当が承認された経路で対象成果物をデプロイし、公開実施時刻、デプロイID、操作者を記録する。本書やCIの存在だけでは自動公開を許可しない。
6. **公開後検証**：デプロイが反映されたことを識別したうえで `npm run verify:production`（該当スクリプトを含む変更がマージ済みの場合）を実行し、DevToolsで架空データによるMask/Unmask・クリア・通信確認、直接URLアクセス、法務リンク、レスポンスCSPを検証する。
7. **最終判定記録**：共通マスターの最終判定、未対応課題、例外、追加対応と公開後確認の結果を `docs/release-record-template.md` を複製した**リリース単位の証跡**へ記録する。記録ファイルには秘密情報や実際の機密入力データを入れない。

## 依存関係の更新とリリース作業の自動化

依存関係の更新PRは Dependabot（`.github/dependabot.yml`）、バージョン番号・CHANGELOG・タグ・GitHub Release は release-please（`.github/workflows/release-please.yml`、`release-please-config.json`、`.release-please-manifest.json`）で作成します。どちらも本書の「通常リリース」の判定・記録の手順を置き換えるものではありません。

- **Dependabot**：毎週月曜 08:30（日本時間）に、マイナー・パッチの更新をまとめたPR（配信用 `deps:`、開発用 `chore(deps-dev):`、GitHub Actions `ci(deps):`）と、メジャー更新の個別PRを作成します。セキュリティ更新は設定画面の Dependabot security updates により随時作成されます。自動マージは使用しません。
- **バージョンの上げ方**：`feat:` はマイナー、`fix:` と `deps:` はパッチを上げます。`chore:`、`ci:`、`docs:`、`test:`、`style:`、`build:`、`refactor:` だけではリリースPRは作成されません。tailwindcss は devDependencies ですが生成CSSとして配信されるため、tailwindcss を含む開発用の更新PRは、squash マージ時にタイトルを `deps:` に変更します。
- **リリースPR**：main へのマージのたびに release-please が `chore: release vX.Y.Z` のPRを作成・更新します。マージすると package.json、package-lock.json、CHANGELOG.md が更新され、タグ `vX.Y.Z` と GitHub Release が作成されます。main へのマージで本番に自動配信されるため、依存関係の更新PRをマージした後は、本番のバージョン表記と配信物の対応がずれないよう、リリースPRも早めにマージします。
- **OSSライセンスページ**：配信物に含まれるライブラリ（`scripts/copy-runtime-licenses.mjs` と同じ基準）または `licenses/` が前回のタグから変わった場合、リリースPRに「OSSライセンスページの追加が必要です」というコメントが付きます。その場合は、公式サイトに `/licenses/mask-unmask/vX.Y.Z/` を追加してからリリースPRをマージします。ただし、自前のデータのパッケージ `@digi-garden/circlenote-tools`（CircleNote のツール一覧）は、版が変わっただけではページの追加を求めません（コメントに参考として載ります）。加わったときと外れたときは、ほかのライブラリと同じく追加が必要です。
- **リリース用の GitHub App**：release-please は、CircleNote のツールで共通の GitHub App `digi-garden-release-bot` の短い期限のトークンで動かします。GITHUB_TOKEN で作ったリリースPRでは CI が人の承認待ちになり、ルールセットの必須チェック（`ci`・`secrets`）が付かないためです。
  - リポジトリの変数 `RELEASE_APP_CLIENT_ID`（App の Client ID）と Secret `RELEASE_APP_PRIVATE_KEY`（このリポジトリ用に作った秘密鍵）があれば、App のトークンで動きます。トークンの対象はこのリポジトリだけで、権限は contents・issues・pull-requests の書き込みだけです。
  - 変数があるのに Secret がないときは、エラーで止まります（GITHUB_TOKEN には切り替えません）。
  - 変数がないときは、GITHUB_TOKEN で動きます（リリースPRの CI は承認待ちになります。PR の画面の **Approve workflows to run** で動かせます）。
  - 秘密鍵は手元に控えを置きません。漏れたおそれがあるとき・年に1回の見直しでは、App の設定画面の **Credentials** → **Key pairs** で新しい鍵を作って Secret を登録し直し、古い鍵を削除します。手順は雛形の `docs/new-tool-setup.md` 3章と同じです。
  - このリポジトリ用の鍵の指紋（秘密情報ではありません。Key pairs の一覧と見比べて、どの鍵がこのリポジトリ用かを見分けます）：

    | 作った日 | 指紋 |
    | :--- | :--- |
    | 2026-12-17 | `SHA256:brI+y9bwIDEbFaF97777WuO0BBEx/uNiJQkBib1WbPE=` |
- **CI**：`.github/workflows/ci.yml` のジョブ `ci`（型チェック・単体テスト・ビルド）と `secrets`（gitleaks で全履歴の秘密情報を検査）を、ルールセットで必須にします。`e2e` は必須にしません。テスト用のダミーの値を gitleaks が検出したときは、本物でないことを確かめてから、理由を添えて `.gitleaksignore` に登録します。

## 障害・公開停止・切り戻し

- **判断トリガー**：機密情報が外部送信される疑い、復元データの破損、CSP欠落、重大法令表示の欠陥、主要動線停止など。重大な安全性問題はGate Aの公開停止条件として扱う。
- **初動**：公開後の確認を中断し、事象・影響・発生日時・最新正常版を記録する。必要に応じホスティング管理画面等の**実在が確認された**公開停止機能を使う。稼働中の問題に対してデプロイ操作を試行錯誤しない。
- **切り戻し**：事前記録した旧正常デプロイを、ホストがサポートするロールバック／再デプロイ機能で選択する。旧版が事故の原因を含む場合は戻さず公開停止等を検討する。実施者と対象IDをダブルチェックする。
- **復旧検証**：対象URLが旧正常版に戻ったことを、デプロイ識別情報・ブラウザ動作・本番ヘッダー・主要動線で確認する。キャッシュやCDNの旧新混在も確認する。
- **事後対応**：原因、影響範囲、検出方法、実施操作、復旧までの時間、再発防止策、ユーザー通知・GitHub Advisoryの要否を記録する。

**注意**：Mask & Unmaskは`sessionStorage`に入力や置換マップを一時保持します。Webアセットの切り戻しは利用者のブラウザ内データを復元しません。古いJSと新しい保存形式の互換性、およびブラウザセッションの残存をテストしてください。利用者の機密入力をサーバーへ回収して「復元」する運用は禁止します。

## 定期訓練と変更時の確認

- デプロイ経路・ホスト設定・DNS・キャッシュ戦略・ストレージ形式が変わるたび、実際の切り戻し経路と権限を再確認する。
- 本番切り戻し訓練が不適切な場合はステージング等の安全な環境で実施し、**本番切り戻し未検証**と明記する。手順書を書いたことを復旧能力の実証として扱わない。
- 緊急修正時も共通規約のGate A判断を省略せず、未実施テストの理由・影響・残余リスクを記録する。
