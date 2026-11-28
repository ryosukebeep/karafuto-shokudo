// Pages Function: /api/contact
// お問い合わせフォームの中継エンドポイント。
// クライアント側の対策（ハニーポット・JSトークン・3秒タイマー・レート制限）は
// すべてJavaScriptのため、ボットには効かない。ここでサーバー側の検証
// （ハニーポット再チェック + 入力チェック + Turnstile）を行い、
// 通過したリクエストのみをGoogleフォームへ転送する。
//
// GoogleフォームのURLは公開リポジトリに書くとTurnstileを迂回して直接
// 送信されてしまうため、Cloudflareの環境変数に置く。
//
// 必要な環境変数（Cloudflare Pages > 設定 > 変数とシークレット）:
//   TURNSTILE_SECRET     Turnstileのシークレットキー
//   GOOGLE_FORM_URL      https://docs.google.com/forms/d/e/<ID>/formResponse
//   GOOGLE_FORM_ENTRIES  （任意）項目IDのJSON。例:
//     {"name":"entry.111","email":"entry.222","tel":"entry.333","message":"entry.444"}
//     未設定時は下の DEFAULT_ENTRIES を使う。フォームを作り直した場合は設定する。
//   ALLOWED_HOSTNAMES    （任意）Turnstileを許可するホスト名をカンマ区切りで。
//     未設定時は unidon.jp / www.unidon.jp / *.pages.dev を許可。

const TURNSTILE_VERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';

const DEFAULT_ENTRIES = {
  name: 'entry.2050710173',
  email: 'entry.1725009351',
  tel: 'entry.68019424',
  message: 'entry.1523612294',
};

// 項目ごとの最大文字数と必須かどうか
const FIELDS = {
  name: { max: 100, required: true },
  email: { max: 254, required: true },
  tel: { max: 30, required: false },
  message: { max: 5000, required: true },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TEL_RE = /^[0-9+\-() 　－ー]*$/;

function errorResponse(message, status) {
  const html = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="robots" content="noindex">
<title>送信エラー｜樺太食堂</title>
<style>
  body { font-family: sans-serif; text-align: center; padding: 4rem 1.5rem; color: #333; }
  a { color: #b8860b; }
</style>
</head>
<body>
  <p>${message}</p>
  <p>お急ぎの場合はお電話（<a href="tel:0162-24-3451">0162-24-3451</a>）でもご連絡いただけます。</p>
  <p><a href="/#contact">トップへ戻る</a></p>
</body>
</html>`;
  return new Response(html, {
    status: status || 400,
    headers: {
      'Content-Type': 'text/html; charset=UTF-8',
      'Cache-Control': 'no-store',
    },
  });
}

const MSG_RETRY = '送信に失敗しました。お手数ですが、もう一度お試しください。';
const MSG_INPUT = '入力内容に誤りがあります。お名前・メールアドレス・お問い合わせ内容をご確認のうえ、もう一度お試しください。';

function redirectToThankYou() {
  return new Response(null, {
    status: 303,
    headers: { Location: '/thank-you.html', 'Cache-Control': 'no-store' },
  });
}

function getEntries(env) {
  if (!env.GOOGLE_FORM_ENTRIES) return DEFAULT_ENTRIES;
  try {
    const parsed = JSON.parse(env.GOOGLE_FORM_ENTRIES);
    for (const key of Object.keys(FIELDS)) {
      if (typeof parsed[key] !== 'string' || !/^entry\.\d+$/.test(parsed[key])) {
        throw new Error('invalid entry for ' + key);
      }
    }
    return parsed;
  } catch (err) {
    console.error('GOOGLE_FORM_ENTRIES is invalid:', err);
    return null;
  }
}

function isAllowedHostname(hostname, env) {
  if (!hostname) return false;
  if (env.ALLOWED_HOSTNAMES) {
    return env.ALLOWED_HOSTNAMES.split(',')
      .map((h) => h.trim())
      .filter(Boolean)
      .includes(hostname);
  }
  return (
    hostname === 'unidon.jp' ||
    hostname === 'www.unidon.jp' ||
    hostname.endsWith('.pages.dev')
  );
}

// 入力値を取り出して検証する。不正なら null を返す。
function readFields(form) {
  const values = {};
  for (const [key, rule] of Object.entries(FIELDS)) {
    const raw = form.get(key);
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (rule.required && !value) return null;
    if (value.length > rule.max) return null;
    values[key] = value;
  }
  if (!EMAIL_RE.test(values.email)) return null;
  if (values.tel && !TEL_RE.test(values.tel)) return null;
  return values;
}

export async function onRequestPost(context) {
  const { request, env } = context;

  if (!env.TURNSTILE_SECRET || !env.GOOGLE_FORM_URL) {
    console.error('TURNSTILE_SECRET / GOOGLE_FORM_URL is not configured');
    return errorResponse(MSG_RETRY, 500);
  }
  if (!/^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/formResponse$/.test(env.GOOGLE_FORM_URL)) {
    console.error('GOOGLE_FORM_URL has an invalid format');
    return errorResponse(MSG_RETRY, 500);
  }
  const entries = getEntries(env);
  if (!entries) return errorResponse(MSG_RETRY, 500);

  // 極端に大きいリクエストは読まずに断る（約64KB）
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length > 65536) return errorResponse(MSG_INPUT, 413);

  let form;
  try {
    form = await request.formData();
  } catch (err) {
    return errorResponse(MSG_RETRY, 400);
  }

  // ハニーポット判定（ボットに気づかせないよう成功を装って終了）
  if (form.get('_honey') || form.get('_website') || form.get('_contact')) {
    return redirectToThankYou();
  }

  const values = readFields(form);
  if (!values) return errorResponse(MSG_INPUT, 400);

  // Turnstile検証
  const token = form.get('cf-turnstile-response');
  if (typeof token !== 'string' || !token || token.length > 2048) {
    return errorResponse(MSG_RETRY, 400);
  }
  const ip = request.headers.get('CF-Connecting-IP');
  const verifyBody = new URLSearchParams();
  verifyBody.set('secret', env.TURNSTILE_SECRET);
  verifyBody.set('response', token);
  if (ip) verifyBody.set('remoteip', ip);

  let verifyJson;
  try {
    const verifyRes = await fetch(TURNSTILE_VERIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: verifyBody.toString(),
    });
    verifyJson = await verifyRes.json();
  } catch (err) {
    console.error('turnstile verify error:', err);
    return errorResponse(MSG_RETRY, 502);
  }

  if (!verifyJson || !verifyJson.success) {
    return errorResponse(MSG_RETRY, 400);
  }
  // 他サイトで取得したトークンの使い回しを防ぐ
  if (!isAllowedHostname(verifyJson.hostname, env)) {
    console.error('turnstile hostname not allowed:', verifyJson.hostname);
    return errorResponse(MSG_RETRY, 400);
  }

  // Googleフォームへ転送
  const forwardBody = new URLSearchParams();
  for (const key of Object.keys(FIELDS)) {
    forwardBody.set(entries[key], values[key]);
  }

  try {
    const res = await fetch(env.GOOGLE_FORM_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: forwardBody.toString(),
      redirect: 'manual',
    });
    // Googleフォームは成功時200（またはリダイレクト）を返す
    if (res.status >= 400) {
      console.error('google form responded with', res.status);
      return errorResponse(MSG_RETRY, 502);
    }
  } catch (err) {
    console.error('google form forward error:', err);
    return errorResponse(MSG_RETRY, 502);
  }

  return redirectToThankYou();
}
