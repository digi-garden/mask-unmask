# MU-COMP-004 Cloudflare Pages ロールバック訓練計画と証跡

## 位置付けと禁止事項

実施前に通常版とStandalone版の配信先・権限を確認する。本番の切替や実データの投入は禁止する。
通常版の既存配信の読み取り検査には、管理画面で確認した現行版と直前正常版の値を使う。
環境変数 `CURRENT_DEPLOYMENT_ID` と `PREVIOUS_DEPLOYMENT_ID` に各配信のUUID、
`CURRENT_COMMIT` と `PREVIOUS_COMMIT` に対応する40桁のコミットSHAを設定し、
`npm run verify:recovery:candidates` を実行する。対象は通常版の配信URLのみ。
出力は内部保管する。SHAは照合用の入力であり、スクリプトによる配信元の証明には使えない。

## 重要：既存Previewはロールバック対象ではない

Cloudflare Pagesの公式仕様では**成功したProductionデプロイ**のみがRollback先に指定でき、Previewデプロイは指定できない。このため既存のPreview URLsを開くだけではロールバック機能そのものの訓練にならない。

参照：https://developers.cloudflare.com/pages/configuration/rollbacks/

## 推奨：隔離された訓練専用Pagesプロジェクト

本番を変更せず実際のロールバックを操作するには、Cloudflare上で**別のPagesプロジェクト**（例：`mask-unmask-rollback-drill`、名称と作成可否は管理者が決定）を新設する。GitHub上のProductionブランチ設定や本番ドメインは変更しない。訓練専用プロジェクトの `*.pages.dev` URLだけ使用し、カスタムドメインは接続しない。

構築手段は専用のDirect Upload Pagesプロジェクトに対して **既知の2つの異なるコミットのビルド成果物** を順にProductionとしてデプロイする方式を第一候補とする。作業者が管理画面・操作権限・利用制限を確認するまで作成・アップロードは実行しない。Direct UploadとGit連携の設定方式を混同しない。

### 訓練計画（実施後に各項目の証跡を埋める）

1. **開始前**：本番の `https://circle-note.com/mask-unmask/` が正常で、`mask-unmask` のProductionが事前記録と一致することを記録。作業日時・担当・連絡経路・中断条件を明記する。
2. **隔離先の確認**：別のPagesプロジェクト名・公開URL・Production設定・アカウント・権限を確認。本番 `mask-unmask` とは別のプロジェクトであることを二重確認。
3. **訓練用旧版A**：既知の正常なコミットから `npm ci`、`npm run build` で生成した `dist/` を訓練専用プロジェクトのProductionとしてデプロイ。commit SHA・deployment ID・デプロイURL・各検証結果を記録。
4. **訓練用新版B**：別の既知コミットから同様にビルドし、同プロジェクトのProductionへデプロイ。**AとBを区別するビルドファイルのハッシュなどの識別情報**を保存。A/Bは機能・CSP等の基本安全性に問題がない版を選ぶ。
5. **ロールバック実証**：訓練専用プロジェクトで過去の成功した**Production A**のメニューから `Rollback to this deployment` を選び、対象IDを再確認した後に限り実行する。
6. **復旧確認**：訓練専用の本番URLからA固有の静的アセットを取得でき、Bのアセットを誤配信していないことを確認。HTML/JS/CSSのキャッシュの影響・CSP・Mask/Unmask/クリアを架空データで確認。
7. **新版への復帰**：Cloudflare Pagesの仕様上可能な、成功済みの新版BのProductionへのロールバックを行い、同様に成果物IDと基本動作を確認。失敗した場合は実施を中断し原因を記録。
8. **終了時**：既存 `mask-unmask` プロジェクトのProductionコミット・デプロイIDが訓練前から不変であることを確認。訓練用環境の扱い（維持・非公開化・削除）は運用担当が判断する。

## 証跡記録

訓練前後の配信ID、コミット、担当、日時、結果を内部記録に残す。未実施項目はNOT_RUNとする。

### Gate判定上の制約

独立した訓練用プロジェクトでの成功は、**Cloudflare Pages上で手順と操作権限が成立することの証拠**にはなるが、対象本番プロジェクトの設定・権限・CDN・ドメイン・セッション互換性までの本番復旧実証を意味しない。正式判定では「訓練環境でPass、本番の実ロールバックはNOT_RUN」と区別して共通マスターに記録し、本番未実施に伴うリスクを別途判定する。

Cloudflareの公式仕様：https://developers.cloudflare.com/pages/configuration/rollbacks/
