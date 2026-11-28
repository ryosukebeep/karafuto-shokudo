// Pages Function: /api/news
// microCMSのお知らせを中継するエンドポイント。
// APIキーをブラウザに渡さないよう、キーはCloudflareの環境変数
// （MICROCMS_SERVICE / MICROCMS_API_KEY）に置き、ここからだけ使う。
// 取得する内容は固定（最新5件）で、クエリはブラウザから受け取らない。

function json(body, status, extraHeaders) {
  return new Response(JSON.stringify(body), {
    status,
    headers: Object.assign(
      { 'Content-Type': 'application/json; charset=UTF-8' },
      extraHeaders || {}
    ),
  });
}

export async function onRequestGet(context) {
  const { env } = context;

  if (!env.MICROCMS_SERVICE || !env.MICROCMS_API_KEY) {
    console.error('MICROCMS_SERVICE / MICROCMS_API_KEY is not configured');
    return json({ error: 'not_configured' }, 500, { 'Cache-Control': 'no-store' });
  }

  // サービスドメインは英数字とハイフンのみ許可（URLの差し替えを防ぐ）
  if (!/^[a-z0-9-]+$/i.test(env.MICROCMS_SERVICE)) {
    console.error('MICROCMS_SERVICE has an invalid format');
    return json({ error: 'not_configured' }, 500, { 'Cache-Control': 'no-store' });
  }

  const url =
    'https://' + env.MICROCMS_SERVICE + '.microcms.io/api/v1/news' +
    '?limit=5&orders=-date';

  try {
    const res = await fetch(url, {
      headers: { 'X-MICROCMS-API-KEY': env.MICROCMS_API_KEY },
    });
    if (!res.ok) {
      console.error('microCMS responded with', res.status);
      return json({ error: 'upstream_error' }, 502, { 'Cache-Control': 'no-store' });
    }
    const data = await res.json();
    const contents = Array.isArray(data.contents) ? data.contents : [];
    return json({ contents }, 200, {
      // 短時間キャッシュしてmicroCMSへのリクエスト数を抑える
      'Cache-Control': 'public, max-age=60',
    });
  } catch (err) {
    console.error('news function error:', err);
    return json({ error: 'upstream_error' }, 502, { 'Cache-Control': 'no-store' });
  }
}
