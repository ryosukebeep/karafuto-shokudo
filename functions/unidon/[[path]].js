// Pages Function: /unidon/*
// unidon/ はデザイン作業用のフォルダ（下書き・元写真・開発用ライブラリ）なので
// 公開しない。静的ファイルより先にこの関数が動き、すべて404を返す。
export function onRequest() {
  return new Response('Not Found', {
    status: 404,
    headers: {
      'Content-Type': 'text/plain; charset=UTF-8',
      'X-Robots-Tag': 'noindex',
      'Cache-Control': 'no-store',
    },
  });
}
