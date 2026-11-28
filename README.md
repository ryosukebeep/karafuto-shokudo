# 樺太食堂 ウェブサイト

北海道稚内市ノシャップ岬の海鮮丼専門店「樺太食堂」の公式ウェブサイトです。

## ページ

- [公式サイト](index.html)

## 技術スタック

- HTML5
- CSS3 (Glassmorphism, Gradient, Animations)
- JavaScript (Vanilla)
- SVG Animations
- Twitter Widgets API

## デプロイ

Cloudflare Pagesで公開しています（`functions/` と `_headers` はCloudflare Pages用）。

### 環境変数（Cloudflare Pages > 設定 > 変数とシークレット）

秘密情報はリポジトリに書かず、ここに置きます。本番とプレビューの両方に設定してください。

| 名前 | 用途 |
|---|---|
| `TURNSTILE_SECRET` | Turnstileのシークレットキー（お問い合わせ） |
| `GOOGLE_FORM_URL` | 転送先Googleフォームの `.../formResponse` URL |
| `GOOGLE_FORM_ENTRIES` | （任意）フォームの項目ID。`{"name":"entry.…","email":"entry.…","tel":"entry.…","message":"entry.…"}` |
| `ALLOWED_HOSTNAMES` | （任意）Turnstileを許可するホスト名（カンマ区切り） |
| `MICROCMS_SERVICE` | microCMSのサービスドメイン（お知らせ） |
| `MICROCMS_API_KEY` | microCMSのAPIキー（GET権限のみのもの） |

`unidon/` はデザイン作業用のフォルダで、`functions/unidon/[[path]].js` により公開時は404になります。

## ライセンス

© 2026 樺太食堂 All Rights Reserved.
