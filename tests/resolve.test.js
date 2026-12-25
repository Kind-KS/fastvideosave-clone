'use strict';

/* api/resolve.js 단위 검증 (Node 18+ / 외부 네트워크 없이 fetch 를 가짜로 바꿔 실행) */

const path = require('path');
const handler = require(path.join(__dirname, '..', 'api', 'resolve.js'));
const { isAllowedHostname, isSafeHttpsUrl } = handler._internal;

let passed = 0;
let failed = 0;

function test(name, cond, detail) {
  if (cond) {
    passed += 1;
    console.log('  ✅ ' + name);
  } else {
    failed += 1;
    console.log('  ❌ ' + name + (detail ? '  — ' + detail : ''));
  }
}

function makeRes() {
  return {
    statusCode: 200,
    headers: {},
    body: '',
    setHeader(key, value) { this.headers[String(key).toLowerCase()] = value; },
    end(chunk) { if (chunk) this.body += chunk; },
  };
}

async function invoke(options) {
  const req = {
    method: options.method || 'POST',
    headers: options.headers || {},
    body: options.body,
  };
  const res = makeRes();
  await handler(req, res);
  let json = null;
  try { json = res.body ? JSON.parse(res.body) : null; } catch (error) { json = null; }
  return { status: res.statusCode, headers: res.headers, body: res.body, json };
}

const GOOD_URL = 'https://www.instagram.com/reel/ABC123/';
const UPSTREAM = 'https://resolver.example.com/api/resolve';

(async function main() {
  console.log('\n[1] 헬퍼: 허용 도메인·https 안전 검사');
  test('isAllowedHostname instagram.com', isAllowedHostname('www.instagram.com') && isAllowedHostname('instagram.com'));
  test('isAllowedHostname threads.net / threads.com', isAllowedHostname('www.threads.net') && isAllowedHostname('threads.com'));
  test('isAllowedHostname facebook.com / fb.watch', isAllowedHostname('m.facebook.com') && isAllowedHostname('fb.watch'));
  test('isAllowedHostname x.com / twitter.com', isAllowedHostname('x.com') && isAllowedHostname('mobile.twitter.com'));
  test('isAllowedHostname 거절: evilinstagram.com', !isAllowedHostname('evilinstagram.com'));
  test('isAllowedHostname 거절: github.com', !isAllowedHostname('github.com'));
  test('isSafeHttpsUrl 공개 https', isSafeHttpsUrl('https://resolver.example.com/api'));
  test('isSafeHttpsUrl 거절: http', !isSafeHttpsUrl('http://resolver.example.com/api'));
  test('isSafeHttpsUrl 거절: IPv4 리터럴', !isSafeHttpsUrl('https://127.0.0.1/resolve'));
  test('isSafeHttpsUrl 거절: IPv6 리터럴', !isSafeHttpsUrl('https://[::1]/resolve'));
  test('isSafeHttpsUrl 거절: localhost', !isSafeHttpsUrl('https://localhost/resolve'));
  test('isSafeHttpsUrl 거절: .internal', !isSafeHttpsUrl('https://metadata.internal/x'));
  test('isSafeHttpsUrl 거절: 자격 증명', !isSafeHttpsUrl('https://user:pass@resolver.example.com/x'));
  test('isSafeHttpsUrl 거절: 비표준 포트', !isSafeHttpsUrl('https://resolver.example.com:8443/x'));
  test('isSafeHttpsUrl 허용: 443 포트', isSafeHttpsUrl('https://resolver.example.com:443/x'));

  console.log('\n[2] 메서드·CORS');
  let r = await invoke({ method: 'GET', headers: {} });
  test('GET → 405', r.status === 405 && r.json && r.json.error === 'method_not_allowed');
  test('405 Allow 헤더', r.headers.allow === 'POST, OPTIONS');

  r = await invoke({ method: 'OPTIONS', headers: { origin: 'https://fastvideosave-clone.vercel.app' } });
  test('OPTIONS → 204 + ACAO', r.status === 204 && r.headers['access-control-allow-origin'] === 'https://fastvideosave-clone.vercel.app');
  r = await invoke({ method: 'OPTIONS', headers: { origin: 'https://kind-ks.github.io' } });
  test('OPTIONS github.io → ACAO', r.status === 204 && r.headers['access-control-allow-origin'] === 'https://kind-ks.github.io');
  r = await invoke({ method: 'OPTIONS', headers: { origin: 'https://evil.example.com' } });
  test('모르는 Origin → ACAO 없음', r.status === 204 && !r.headers['access-control-allow-origin']);

  console.log('\n[3] 입력 검증');
  r = await invoke({ method: 'POST', body: null });
  test('본문 없음 → 400 invalid_body', r.status === 400 && r.json.error === 'invalid_body');
  r = await invoke({ method: 'POST', body: 'not-json{' });
  test('JSON 아님 → 400 invalid_body', r.status === 400 && r.json.error === 'invalid_body');
  r = await invoke({ method: 'POST', body: {} });
  test('url 없음 → 400 invalid_url', r.status === 400 && r.json.error === 'invalid_url');
  r = await invoke({ method: 'POST', body: { url: 'http://www.instagram.com/reel/ABC123/' } });
  test('http URL → 400 invalid_url', r.status === 400 && r.json.error === 'invalid_url');
  r = await invoke({ method: 'POST', body: { url: 'https://evil.example.com/reel/ABC123/' } });
  test('허용 외 도메인 → 400 unsupported_host', r.status === 400 && r.json.error === 'unsupported_host');
  r = await invoke({ method: 'POST', body: { url: 'https://127.0.0.1/reel/ABC123/' } });
  test('IP 리터럴 도메인 → 400', r.status === 400);
  r = await invoke({ method: 'POST', body: { url: 'https://user:pass@www.instagram.com/reel/ABC123/' } });
  test('자격 증명 포함 URL → 400 invalid_url', r.status === 400 && r.json.error === 'invalid_url');
  r = await invoke({ method: 'POST', body: { url: 'https://www.instagram.com:8443/reel/ABC123/' } });
  test('비표준 포트 URL → 400 invalid_url', r.status === 400 && r.json.error === 'invalid_url');
  r = await invoke({ method: 'POST', body: { url: GOOD_URL, mode: 'unknown' } });
  test('모르는 mode → 400 invalid_mode', r.status === 400 && r.json.error === 'invalid_mode');
  r = await invoke({ method: 'POST', headers: { 'content-length': '99999' }, body: { url: GOOD_URL } });
  test('본문 크기 초과 → 413', r.status === 413 && r.json.error === 'payload_too_large');

  console.log('\n[4] UPSTREAM_RESOLVER_URL 미설정 / 잘못된 설정');
  const savedEnv = process.env.UPSTREAM_RESOLVER_URL;
  delete process.env.UPSTREAM_RESOLVER_URL;
  r = await invoke({ method: 'POST', body: { url: GOOD_URL, mode: 'reels' } });
  test('미설정 → 503 not_configured', r.status === 503 && r.json.error === 'not_configured' && r.json.configured === false);

  process.env.UPSTREAM_RESOLVER_URL = 'http://resolver.example.com/api';
  r = await invoke({ method: 'POST', body: { url: GOOD_URL } });
  test('http 업스트림 → 500 misconfigured', r.status === 500 && r.json.error === 'misconfigured');

  process.env.UPSTREAM_RESOLVER_URL = 'https://127.0.0.1/api';
  r = await invoke({ method: 'POST', body: { url: GOOD_URL } });
  test('IP 업스트림 → 500 misconfigured', r.status === 500 && r.json.error === 'misconfigured');

  console.log('\n[5] 업스트림 프록시 (가짜 fetch)');
  process.env.UPSTREAM_RESOLVER_URL = UPSTREAM;
  const realFetch = globalThis.fetch;
  let captured = null;

  globalThis.fetch = async function (url, init) {
    captured = { url, init, body: JSON.parse(init.body) };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        platform: 'instagram',
        type: 'reels',
        canonicalUrl: 'https://www.instagram.com/reel/ABC123/',
        media: [
          { format: 'MP4', label: 'MP4 · 원본 화질', quality: 'HD', url: 'https://cdn.example.com/v.mp4' },
          { format: 'mp3', label: 'MP3 오디오', url: 'https://cdn.example.com/a.mp3' },
          { format: 'mp4', label: '위험', url: 'javascript:alert(1)' },
          { format: 'mp4', label: '위험2', url: 'http://cdn.example.com/x.mp4' },
          { format: 'mp4', label: '위험3', url: 'https://127.0.0.1/x.mp4' },
        ],
      }),
    };
  };

  r = await invoke({ method: 'POST', headers: { 'content-type': 'application/json' }, body: { url: GOOD_URL, mode: 'reels' } });
  test('연결됨 → 200 ok', r.status === 200 && r.json.ok === true && r.json.configured === true);
  test('업스트림 주소·메서드·본문 전달', captured && captured.url === UPSTREAM && captured.init.method === 'POST'
    && captured.body.url === GOOD_URL && captured.body.mode === 'reels');
  test('리스폰스 헤더 no-store', r.headers['cache-control'] === 'no-store');
  test('media 정리: https 공개 주소 2건만', Array.isArray(r.json.media) && r.json.media.length === 2, JSON.stringify(r.json.media));
  test('media 형식 소문자 정규화', r.json.media && r.json.media[0].format === 'mp4' && r.json.media[1].format === 'mp3');
  test('platform / type / canonicalUrl 유지', r.json.platform === 'instagram' && r.json.type === 'reels'
    && r.json.canonicalUrl === 'https://www.instagram.com/reel/ABC123/');

  globalThis.fetch = async function () {
    return { ok: true, status: 200, json: async () => ({ ok: true, canonicalUrl: 'https://evil.example.com/x', media: [] }) };
  };
  r = await invoke({ method: 'POST', body: { url: GOOD_URL } });
  test('허용 외 canonicalUrl → 요청 URL로 대체', r.status === 200 && r.json.canonicalUrl === GOOD_URL, r.json && r.json.canonicalUrl);

  globalThis.fetch = async function () { throw new Error('network down'); };
  r = await invoke({ method: 'POST', body: { url: GOOD_URL } });
  test('업스트림 연결 실패 → 502 upstream_unreachable', r.status === 502 && r.json.error === 'upstream_unreachable');

  globalThis.fetch = async function () {
    return { ok: false, status: 500, json: async () => ({}) };
  };
  r = await invoke({ method: 'POST', body: { url: GOOD_URL } });
  test('업스트림 500 → 502 upstream_error', r.status === 502 && r.json.error === 'upstream_error' && r.json.upstreamStatus === 500);

  globalThis.fetch = async function () {
    return { ok: true, status: 200, json: async () => { throw new Error('bad json'); } };
  };
  r = await invoke({ method: 'POST', body: { url: GOOD_URL } });
  test('업스트림 JSON 아님 → 502 upstream_error', r.status === 502 && r.json.error === 'upstream_error');

  globalThis.fetch = async function () {
    return { ok: true, status: 200, json: async () => ({ ok: true, media: new Array(30).fill({ format: 'mp4', label: 'x', url: 'https://cdn.example.com/x.mp4' }) }) };
  };
  r = await invoke({ method: 'POST', body: { url: GOOD_URL } });
  test('media 최대 12건 제한', r.status === 200 && r.json.media.length === 12, r.json && String(r.json.media.length));

  globalThis.fetch = realFetch;
  if (savedEnv === undefined) delete process.env.UPSTREAM_RESOLVER_URL;
  else process.env.UPSTREAM_RESOLVER_URL = savedEnv;

  console.log('\n' + '='.repeat(60));
  console.log(`resolve.test.js 결과: ${passed}/${passed + failed} 통과`);
  process.exit(failed === 0 ? 0 : 1);
})().catch(function (error) {
  console.error(error);
  process.exit(1);
});
