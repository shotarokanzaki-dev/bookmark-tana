# ブクマ棚

カテゴリ（キーワード＋noteのハッシュタグ）を決めておくと、毎朝その分野の記事とポッドキャストが届く。
読んだら閉じる。気になったものだけ棚に置く。

- 記事：はてなブックマークのキーワード検索RSS、noteのハッシュタグRSS
- ポッドキャスト：iTunes Search API（キー不要）で探し、配った回だけ Spotify Web API でエピソードURLを引いて開く（見つからなければ Spotify の検索リンク）
- 外部APIの従量課金なし、数字（いいね数など）は出さない
- 好みの学習：スワイプ（右＝合う／左＝合わない）から、言葉・出どころの点数と、日本語埋め込み（Cloudflare Workers AI の plamo-embedding-1b、無料枠内）による「意味の近さ」で並べる。海外（日本語でない）記事は配らない

## 構成

| | |
|---|---|
| アプリ | Next.js 15（App Router）／ Vercel |
| DB・認証 | Supabase（東京）— メールのログインリンク、Google |
| 収集 | `/api/cron/collect` を Vercel Cron が毎日 19:00 UTC（4:00 JST）に実行 |

収集は**フィード単位**で全ユーザー共通に1回だけ取り、URLで重複を除いてからユーザーごとのカテゴリへ振り分ける。
配信時刻（5〜8時）は表示の切り替えだけで、時刻前に開くと前日分が見える。未読は翌日には消える。

```
lib/sources/feeds.ts   取得元のURL組み立てとパーサー（はてブRDF / note RSS / iTunes JSON）
lib/select.ts          カテゴリごとに配る記事を選ぶ純粋関数（既読・除外語・ミュート・1サイト2本まで）
lib/collect.ts         収集ジョブ本体（service role で実行）
app/actions.ts         画面からのサーバーアクション
supabase/migrations/   スキーマとRLS
```

## 開発

```bash
cp .env.example .env.local   # SUPABASE_SERVICE_ROLE_KEY と CRON_SECRET を埋める
npm install
npm run dev
npm test                     # パーサーと選定ロジックのテスト
```

収集を手で動かす：

```bash
curl -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/cron/collect
```

## デプロイ前にやること

1. Vercel にこのリポジトリをつなぎ、`.env.example` の5つを環境変数に入れる（`NEXT_PUBLIC_SITE_URL` は本番URL）
2. Supabase → Authentication → URL Configuration
   - Site URL：本番URL
   - Redirect URLs：`https://<本番>/auth/callback`、`http://localhost:3000/auth/callback`
3. Supabase → Authentication → Providers → Google を有効化（Google Cloud で OAuth クライアントを作り、承認済みリダイレクトURIに `https://vrmnwuibrzbhejjfflft.supabase.co/auth/v1/callback`）
4. （任意）Spotify Developer でアプリを作り、`SPOTIFY_CLIENT_ID` / `SPOTIFY_CLIENT_SECRET` を入れる。2026年2月以降、開発者モードは持ち主の Spotify Premium が必須・個人の非商用向け
5. Supabase のメール送信は既定だと1時間あたりの上限が小さいので、公開前に独自SMTP（Resendなど）を設定
6. 利用規約・プライバシーポリシーの運営者名と連絡先を確定

## 未確認のこと

サンドボックスから外部サイトに出られなかったため、取得元はフィクスチャでテストしている。デプロイ後に一度収集を走らせ、`feeds.last_error` を確認する。

- iTunes の `entity=podcastEpisode` 検索が日本語キーワードで十分ヒットするか
- note のハッシュタグRSSのURL形式
- はてブ検索RSSの `sort=recent&users=3` の効き方
