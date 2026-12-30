# 設計メモ — 離島フェリー運航状況（ferry-status）

## 全体像

GitHub Pages（静的ホスティング）で動く離島フェリー運航状況アグリゲータ。
取得は GitHub Actions が担い、サイトは生成済み JSON を読むだけ。サーバ不要。

```
運営サイト群 → GitHub Actions（定時4回 + 監視モード）→ data/*.json（コミット）
                                              → web（vanilla TS + Vite）→ GitHub Pages
```

## 取得スケジュール（決定事項）

| トリガ | cron (UTC) | JST | 動作 |
|---|---|---|---|
| scrape.yml | `30 21 * * *` | 06:30 | 常にフル取得 |
| scrape.yml | `0 0 * * *` | 09:00 | 常にフル取得 |
| scrape.yml | `0 4 * * *` | 13:00 | 常にフル取得 |
| scrape.yml | `0 8 * * *` | 17:00 | 常にフル取得 |
| watch.yml | `0 * * * *` | 毎時 | 監視モード時のみ実行 |

- 監視モード: 定時取得で「通常運航以外」を1路線でも検出 → その日の JST 08:00〜21:00 は毎時再取得。全路線通常が2回連続で通常モードへ復帰
- 予報確定監視: 明日以降の非通常予報が残っているソースは翌朝 07:00 / 08:00 にも再取得（伊江村「明日の朝6時30分頃判断」対策）
- 日替わり: JST 04:00 を「船の1日」の境界とし、強制リセット
- watch 実行は state.json を読んで早期終了するため、通常時の実行コストはほぼゼロ
- cron は正時から数分遅延しうるため、06:30 系は 30 分オフセット

## デプロイとコミットの分離

- スクレイプが走った場合（`ran=true`）は**毎回 Pages へデプロイ**する。最新の確認時刻（checkedAt）は Artifact 経由で deploy ジョブへ渡す（コミット有無に依存しない）
- **コミットは意味のある変化のみ**: `scripts/commit-data.mjs` が generatedAt / checkedAt / lastRunAt 等の時刻系フィールドを除いて構造比較し、時刻だけの変化ならコミットしない（コミット爆発の防止）
- history.jsonl は状態変化時にのみ追記されるため、変化した時だけコミット対象になる
- ローカルで commit スクリプトを実行するとドライランになる（git 操作なし）

## 地域グルーピング（計画・未実装）

現在の region は `yaeyama` / `main` の2つ。将来は下記のように細分化する方針（ユーザー決定待ち含む）。
対応は `catalog.ts` の `region` を書き換えるだけ。UI は `REGION_ORDER` に無い region を後ろに付けるので段階的追加が可能。

| 予定 region | 含まれる航路（現在判明分） |
|---|---|
| 本島北部 | 伊江島、水納島、伊平屋島、伊是名島 |
| 本島中部 | 津堅島、伊計島、浜比嘉島 |
| 本島南部（離島） | 久高島、コマカ島 |
| 慶良間諸島 | 渡嘉敷、座間味、阿嘉・慶留間 |
| 久米島・渡名喜 | 久米島、渡名喜 |
| 粟国・大東 | 粟国島、北大東島、南大東島 |
| 宮古諸島 | 大神島、多良間島 |
| 八重山諸島 | 竹富、小浜、黒島、西表、鳩間、波照間、与那国 |

## 状態モデル

`operating / partial / caution / suspended / maintenance / noservice / unknown`

- 便単位の記号（◯△✕）→ normalize.ts で正規化 → aggregateStatus で路線状態を集約
  - 全便同じ → その値 / 通常+欠航混在 → partial / 欠航のみ → suspended
- 路線状態の決定優先度: 便マーク > メニュー/コンテナクラス（inferred=true で補完） > unknown
- **自由文パーサ（notice.ts）**: 「欠航」という語を含んでも「予想されます」等の限定詞があれば suspended ではなく caution（誤った欠航表示より「おそれ」表示が安全）
  - 確度: high=明示日付+明確な語 / medium=推論 / low=判定不能（status を出さず原文のみ）
  - 判定不能な文は statusRaw として原文のまま表示（多言語でも翻訳しない）
- 無発表推論（伊江村）: 負のキーワードが無ければ operating（inferred=true、UIに「推定」タグ）

## forecast（翌日・先行情報）

- 概要文・※行から「明日 / 明示日付 / 日付範囲」の文を抽出し、航路名エイリアスで紐付け
- 航路名で紐付かない文（貨客船名のみの運休など）は誤帰属を避けるため無視する ← 既知の制限
- decisionHint（「朝6時30分頃判断」）と announcedAt（「（2026/12/31 am6:25)」）を抽出
- 履歴: 状態変化のみ history.jsonl に追記（差分コミットを最小化）

## 多言語（ja / en）

- ステータスコード → i18n 辞書で表示文言を切替（機械翻訳なし・誤訳リスク回避）
- 原文（statusRaw / note）は日本語のまま併記
- 切替: `?lang=` → localStorage → navigator.language

## マナー・法務

- robots.txt 確認済み（docs/source-survey.md）。取得は定時+監視モードのみ、各URL1リクエスト/実行
- UA: `ferry-status-scraper/0.1 (...)`
- JSON には状態テキストの最小限のみ保存。UI には必ず公式サイトへのリンクと免責を表示

## 既知の制限・リスク

- 安栄/YKF の概要文で船名のみの運休（ぱいかじ・フェリーはてるま２）は航路 forecast に入らない
- GitHub Pages CDN は最大10分キャッシュ → UI にデータ生成時刻を明示、10分毎の自動再取得
- GitHub Actions の cron は数分遅延しうる
- 村営サイトの改変でパーサが壊れる可能性 → フィクスチャ試験で検知し、壊れたら unknown + 公式リンク表示にフォールバック
- 60日無活動でスケジュールワークフローが無効化される → データ差分コミットが活動になるが、長期平常時は keepalive を検討

## 開発運用

- pnpm（corepack）+ vitest + tsx。テストは実ページのフィクスチャに対するパース試験
- ローカル: `pnpm scrape:local`（data/ 生成のみ、コミットなし）
- CI: scrape.yml / watch.yml がスクレイプ→データ取得→Pages デプロイ（ran=true の場合）。コミットは意味のある変化時のみ（scripts/commit-data.mjs）
  - GITHUB_TOKEN の push は他ワークフローを起動しないため、再利用ワークフローを直接呼ぶ設計
- 初回デプロイには Settings → Pages → Source: GitHub Actions の設定が必要（README 参照）
