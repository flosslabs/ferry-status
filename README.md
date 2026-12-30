# ferry-status — 離島フェリー運航状況

沖縄の離島航路の運航状況を、各運航会社・自治体の公式発表から自動取得して一覧表示する静的サイト（GitHub Pages 向け）。

設計の詳細は `docs/design.md`、ソース調査は `docs/source-survey.md`。

## 構成

```
scraper/   TypeScript スクレイパ（ソース別アダプタ + 自由文パーサ + vitest 試験）
web/       vanilla TS + Vite の静的サイト（ja / en）
data/      scraper が生成する routes.json / state.json / history.jsonl（コミット対象）
.github/   scrape.yml（定時4回） / watch.yml（毎時・監視モード） / _deploy.yml（Pages デプロイ）
docs/      設計メモ・ソース調査ログ
```

## 開発

Node 22 + pnpm（corepack）。`npm` が無い環境では `corepack pnpm` コマンドを使用。

```bash
corepack pnpm install
corepack pnpm test          # scraper の vitest（フィクスチャ試験）
corepack pnpm typecheck     # tsc --noEmit（全体）
corepack pnpm scrape:local  # 実サイトから取得して data/ に生成（コミットなし）
corepack pnpm build         # web をビルド（dist/ に data/routes.json を同梱）
corepack pnpm -C web run dev  # ローカルプレビュー（../data を読む）
```

## GitHub Pages での公開手順

### 1. GitHub で空のリポジトリを作る

- github.com → New repository → 名前 `ferry-status` → **Public**（private は Pages が有料プラン必要）→ README 等は**何も追加しない**（空で作る）

### 2. ferry-status の中身をリポジトリのルートとして push する

開発リポジトリ（この親）から切り出す。シンプルなのはコピー方式:

```bash
# 新しい作業用ディレクトリへコピー（.git を持たない中身だけ）
cp -r /home/dev01/work/dev/ferry-status /tmp/ferry-status-release
cd /tmp/ferry-status-release
git init -b main
git add .
git commit -m "ferry-status initial release"
git remote add origin git@github.com:<あなたのユーザー名>/ferry-status.git
git push -u origin main
```

`node_modules/` と `web/dist/` は `.gitignore` 済みなので入らない。
履歴ごと持っていきたい場合は `git subtree split -P ferry-status -b release` で作ったブランチを clone して push する方法もある。

### 3. Pages のソースを「GitHub Actions」にする

リポジトリ → **Settings → Pages → Build and deployment → Source: GitHub Actions**

### 4. 最初のデプロイを手動で走らせる

リポジトリ → **Actions** → `scrape-scheduled` → **Run workflow**（workflow_dispatch）

- 初回のみ「Workflows aren't being run on this forked repository」等の確認が出たら有効化する
- ワークフローは ①スクレイプ ②データ取得 ③Pages デプロイ の順に進む
- 成功したら **Settings → Pages** のURL（`https://<ユーザー名>.github.io/ferry-status/`）で公開される

### 5. 以後の自動運用

| 動作 | タイミング |
|---|---|
| 定時スクレイプ | JST 06:30 / 09:00 / 13:00 / 17:00（cron は数分遅延しうる） |
| 監視モード | 異常検出日の 08:00〜21:00 に毎時。アイドル時は数秒で終了 |
| デプロイ | スクレイプが走るたび（最新の確認時刻が反映される） |
| データのコミット | 状態に意味のある変化があった時のみ（時刻だけの変化はコミットしない） |

### 運用メモ

- **60日ルール**: リポジトリに活動がないとスケジュール実行が無効化される。平常時に変化が少ない場合は、たまに手動 Run workflow すれば良い（データ変化コミットも活動になる）
- カスタムドメインは Settings → Pages → Custom domain（任意）
- Actions の実行履歴・エラーは Actions タブで確認できる。パーサがサイト改変で壊れたら該当ソースだけ「情報なし」表示に落ちるので、Alerts ではなく定期的にサイトを見て確認するのが確実

## 取得スケジュール（JST）

| 時刻 | 内容 |
|---|---|
| 06:30 / 09:00 / 13:00 / 17:00 | 定時取得（cron 4回） |
| 異常検出時 | その日 08:00〜21:00 は毎時再取得（監視モード） |
| 翌日予報がある翌朝 | 07:00 / 08:00 に追加取得（予報確定監視） |

## ソース追加の手順

1. robots.txt を確認し、`docs/source-survey.md` に記録
2. ページ構造を調査し、`scraper/src/catalog.ts` にソース定義を追加
3. アダプタ（`scraper/src/sources/`）を実装し、実ページのフィクスチャを `scraper/test/fixtures/` に保存して試験を書く
4. 構造化ページなら記号パーサ（normalize.ts）、自由文なら notice.ts の仕組みを利用

## 免責

本サイトは公開情報の自動取得結果です。遅れ・誤りがある可能性があるため、乗船前は必ず各公式サイトでご確認ください。
