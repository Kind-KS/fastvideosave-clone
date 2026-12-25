'use strict';

/**
 * POST /api/resolve — 미디어 링크 확인 프록시 (Vercel Serverless Function)
 *
 * 환경변수
 *   UPSTREAM_RESOLVER_URL : 실제 추출 서버의 https 주소. 비어 있으면 503 not_configured 를 돌려준다.
 *                           요청 본문 그대로 { url, mode } 를 POST 로 넘기고,
 *                           응답 JSON 의 media[] 를 검증·정리해 돌려준다.
 *
 * 요청 본문 (application/json)
 *   { "url": "https://www.instagram.com/reel/ABC123/", "mode": "reels" }
 *
 * 응답
 *   200  { ok: true, configured: true, canonicalUrl, platform?, type?, media: [{ format, label, quality?, url }] }
 *   400  { ok: false, error: "invalid_body" | "invalid_url" | "unsupported_host" | "invalid_mode", message }
 *   405  { ok: false, error: "method_not_allowed" }
 *   413  { ok: false, error: "payload_too_large" }
 *   502  { ok: false, error: "upstream_unreachable" | "upstream_error" }
 *   503  { ok: false, error: "not_configured", configured: false, message }
 *
 * 안전장치
 *   - url 은 https 이고 허용 도메인(인스타그램·스레드·페이스북·fb.watch·X)만 전달한다.
 *   - IP 리터럴·localhost·내부망 이름·자격 증명 포함 주소는 거절한다 (SSRF 방지).
 *   - 업스트림 응답의 media[].url 도 https 공개 주소만 통과시킨다.
 *   - API 키·비밀값은 코드에 넣지 않고 환경변수로만 받는다.
 */

const ALLOWED_HOSTS = ['instagram.com', 'threads.net', 'threads.com', 'facebook.com', 'fb.watch', 'x.com', 'twitter.com'];
const SUPPORTED_MODES = ['reels', 'video', 'photo', 'audio', 'story', 'profile', 'facebook', 'x', 'threads'];
const ALLOWED_MEDIA_FORMATS = ['mp4', 'jpg', 'jpeg', 'png', 'webp', 'mp3', 'm4a'];
const ALLOWED_ORIGIN_EXACT = ['https://fastvideosave-clone-pi.vercel.app', 'https://fastvideosave-clone.vercel.app', 'https://kind-ks.github.io'];
const ALLOWED_ORIGIN_PATTERN = /^https:\/\/fastvideosave-clone[a-z0-9-]*\.vercel\.app$/;
const LOCAL_ORIGIN_PATTERN = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/;
const MAX_BODY_BYTES = 4096;
const MAX_URL_LENGTH = 2048;
const UPSTREAM_TIMEOUT_MS = 8000;
const MAX_MEDIA_ITEMS = 12;

function isAllowedHostname(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!host) return false;
  return ALLOWED_HOSTS.some(function (domain) {
    return host === domain || host.endsWith('.' + domain);
  });
}

/** 공개 https 주소인지 검사한다 (IP 리터럴·내부망 이름·자격 증명·비표준 포트 차단). */
function isSafeHttpsUrl(value) {
  let url;
  try {
    url = new URL(String(value || ''));
  } catch (error) {
    return false;
  }
  if (url.protocol !== 'https:') return false;
  if (url.username || url.password) return false;
  if (url.port && url.port !== '443') return false;
  const host = url.hostname.toLowerCase().replace(/\.$/, '');
  if (!host || host.indexOf('.') === -1) return false;
  // IPv4 / IPv6 리터럴 차단
  if (/^[0-9.]+$/.test(host) || host.charAt(0) === '[' || host.indexOf(':') !== -1) return false;
  // 내부망·로컬 이름 차단
  if (/(^|\.)(localhost|local|internal|lan|home|intranet|arpa)$/.test(host)) return false;
  return true;
}

function setBaseHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Vary', 'Origin');
}

function applyCors(req, res) {
  const origin = req && req.headers ? req.headers.origin : '';
  if (!origin) return;
  const allowed = ALLOWED_ORIGIN_EXACT.indexOf(origin) !== -1
    || ALLOWED_ORIGIN_PATTERN.test(origin)
    || LOCAL_ORIGIN_PATTERN.test(origin);
  if (allowed) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
  }
}

function sendJson(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function normalizeMediaItem(rawItem) {
  if (!rawItem || typeof rawItem !== 'object') return null;
  const rawFormat = String(rawItem.format || '').toLowerCase().trim();
  const format = ALLOWED_MEDIA_FORMATS.indexOf(rawFormat) !== -1 ? rawFormat : 'mp4';
  const url = typeof rawItem.url === 'string' ? rawItem.url.trim() : '';
  if (!isSafeHttpsUrl(url)) return null;
  const item = {
    format: format,
    label: String(rawItem.label || ('format' in rawItem ? rawFormat.toUpperCase() + ' 파일' : '파일')).slice(0, 120),
    url: url,
  };
  if (rawItem.quality) item.quality = String(rawItem.quality).slice(0, 40);
  if (typeof rawItem.hasAudio === 'boolean') item.hasAudio = rawItem.hasAudio;
  return item;
}

async function handler(req, res) {
  setBaseHeaders(res);
  applyCors(req, res);

  const method = String((req && req.method) || 'GET').toUpperCase();
  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return;
  }
  if (method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    sendJson(res, 405, { ok: false, error: 'method_not_allowed', message: 'POST 요청만 지원합니다.' });
    return;
  }

  const headers = (req && req.headers) || {};
  const declaredLength = Number(headers['content-length'] || 0);
  if (declaredLength > MAX_BODY_BYTES) {
    sendJson(res, 413, { ok: false, error: 'payload_too_large', message: '요청 본문이 너무 큽니다.' });
    return;
  }

  let body = req ? req.body : null;
  if (typeof body === 'string') {
    if (body.length > MAX_BODY_BYTES) {
      sendJson(res, 413, { ok: false, error: 'payload_too_large', message: '요청 본문이 너무 큽니다.' });
      return;
    }
    try {
      body = JSON.parse(body || '{}');
    } catch (error) {
      body = null;
    }
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    sendJson(res, 400, { ok: false, error: 'invalid_body', message: 'JSON 본문이 필요합니다.' });
    return;
  }
  if (JSON.stringify(body).length > MAX_BODY_BYTES) {
    sendJson(res, 413, { ok: false, error: 'payload_too_large', message: '요청 본문이 너무 큽니다.' });
    return;
  }

  const rawUrl = typeof body.url === 'string' ? body.url.trim() : '';
  const mode = typeof body.mode === 'string' ? body.mode.trim() : 'reels';

  if (!rawUrl || rawUrl.length > MAX_URL_LENGTH) {
    sendJson(res, 400, { ok: false, error: 'invalid_url', message: 'url 값이 없거나 너무 깁니다.' });
    return;
  }
  if (SUPPORTED_MODES.indexOf(mode) === -1) {
    sendJson(res, 400, { ok: false, error: 'invalid_mode', message: '지원하지 않는 mode 입니다.' });
    return;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch (error) {
    sendJson(res, 400, { ok: false, error: 'invalid_url', message: '주소 형식이 올바르지 않습니다.' });
    return;
  }
  if (parsedUrl.protocol !== 'https:') {
    sendJson(res, 400, { ok: false, error: 'invalid_url', message: 'https:// 주소만 전달할 수 있습니다.' });
    return;
  }
  if (parsedUrl.username || parsedUrl.password) {
    sendJson(res, 400, { ok: false, error: 'invalid_url', message: '자격 증명이 포함된 주소는 받을 수 없습니다.' });
    return;
  }
  if (parsedUrl.port && parsedUrl.port !== '443') {
    sendJson(res, 400, { ok: false, error: 'invalid_url', message: '표준 https 포트만 허용합니다.' });
    return;
  }
  if (!isAllowedHostname(parsedUrl.hostname)) {
    sendJson(res, 400, { ok: false, error: 'unsupported_host', message: '지원하지 않는 도메인입니다.' });
    return;
  }

  const upstream = String(process.env.UPSTREAM_RESOLVER_URL || '').trim();
  if (!upstream) {
    sendJson(res, 503, {
      ok: false,
      error: 'not_configured',
      configured: false,
      message: '실시간 미디어 추출 백엔드가 아직 연결되지 않았습니다. Vercel 환경변수 UPSTREAM_RESOLVER_URL을 설정하세요.',
    });
    return;
  }
  if (!isSafeHttpsUrl(upstream)) {
    sendJson(res, 500, {
      ok: false,
      error: 'misconfigured',
      message: 'UPSTREAM_RESOLVER_URL은 공개 https:// 주소여야 합니다.',
    });
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(function () { controller.abort(); }, UPSTREAM_TIMEOUT_MS);
  let upstreamResponse;
  try {
    upstreamResponse = await fetch(upstream, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'FastSave-Resolver-Proxy/1.0',
      },
      body: JSON.stringify({ url: parsedUrl.href, mode: mode }),
      redirect: 'error',
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    sendJson(res, 502, { ok: false, error: 'upstream_unreachable', message: '추출 서버에 연결하지 못했습니다.' });
    return;
  }
  clearTimeout(timer);

  let upstreamData = null;
  if (upstreamResponse.ok) {
    try {
      upstreamData = await upstreamResponse.json();
    } catch (error) {
      upstreamData = null;
    }
  }
  if (!upstreamResponse.ok || !upstreamData || typeof upstreamData !== 'object' || Array.isArray(upstreamData)) {
    sendJson(res, 502, {
      ok: false,
      error: 'upstream_error',
      message: '추출 서버가 올바른 응답을 보내지 않았습니다.',
      upstreamStatus: upstreamResponse.status,
    });
    return;
  }

  const media = (Array.isArray(upstreamData.media) ? upstreamData.media : [])
    .map(normalizeMediaItem)
    .filter(Boolean)
    .slice(0, MAX_MEDIA_ITEMS);

  const result = { ok: true, configured: true, media: media };
  if (typeof upstreamData.platform === 'string') result.platform = upstreamData.platform.slice(0, 20);
  if (typeof upstreamData.type === 'string') result.type = upstreamData.type.slice(0, 20);
  result.canonicalUrl = isSafeHttpsUrl(upstreamData.canonicalUrl) && isAllowedHostname(new URL(upstreamData.canonicalUrl).hostname)
    ? upstreamData.canonicalUrl
    : parsedUrl.href;

  sendJson(res, 200, result);
}

module.exports = handler;
module.exports._internal = {
  ALLOWED_HOSTS: ALLOWED_HOSTS,
  SUPPORTED_MODES: SUPPORTED_MODES,
  isAllowedHostname: isAllowedHostname,
  isSafeHttpsUrl: isSafeHttpsUrl,
  normalizeMediaItem: normalizeMediaItem,
};
