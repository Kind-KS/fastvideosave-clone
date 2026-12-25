/* FastSave — 광고 없는 미디어 링크 도구
 * 자동 제출 · 캡션 속 URL 추출 · 모드 전환 · 결과 카드 · 연동 가이드 모달
 */
(function () {
  'use strict';

  // ── 모드 정의 ────────────────────────────────────────────────────────────
  const MODES = {
    reels: {
      name: '릴스',
      title: '인스타그램 릴스 다운로드',
      desc: '인스타그램 릴스 링크를 붙여넣으면 원본 화질 그대로 저장할 수 있어요. 앱 설치도 로그인도 필요 없어요.',
      placeholder: '릴스 링크를 붙여넣으세요...',
      format: 'MP4',
    },
    video: {
      name: '영상',
      title: '영상 다운로드',
      desc: '인스타그램·페이스북·X·스레드의 영상 링크를 MP4로 저장하는 모드예요. 원본 화질을 그대로 받아요.',
      placeholder: '영상 링크를 붙여넣으세요...',
      format: 'MP4',
    },
    photo: {
      name: '사진',
      title: '사진 다운로드',
      desc: '게시물 사진을 원본 해상도 JPG로 저장하는 모드예요.',
      placeholder: '사진 링크를 붙여넣으세요...',
      format: 'JPG',
    },
    audio: {
      name: '오디오',
      title: '오디오(MP3) 추출',
      desc: '릴스나 영상에 담긴 소리만 뽑아 MP3로 저장하는 모드예요. 영상 전체를 받지 않아도 돼요.',
      placeholder: '오디오를 추출할 링크를 붙여넣으세요...',
      format: 'MP3',
    },
    story: {
      name: '스토리',
      title: '스토리 다운로드',
      desc: '공개 계정의 인스타그램 스토리 링크를 넣어 내려받는 모드예요. 스토리는 올린 지 24시간이 지나면 사라져요.',
      placeholder: '스토리 링크를 붙여넣으세요...',
      format: 'MP4',
    },
    profile: {
      name: '프로필',
      title: '프로필 다운로드',
      desc: '공개 프로필 주소를 넣으면 그 계정의 사진과 릴스를 모아서 확인하는 모드예요.',
      placeholder: '프로필 링크를 붙여넣으세요...',
      format: 'JPG',
    },
    facebook: {
      name: '페이스북',
      title: '페이스북 영상 다운로드',
      desc: '페이스북 영상과 릴스 링크를 HD MP4로 저장하는 모드예요.',
      placeholder: '페이스북 링크를 붙여넣으세요...',
      format: 'MP4',
    },
    x: {
      name: 'X(트위터)',
      title: 'X(트위터) 영상 다운로드',
      desc: 'X(트위터) 게시물에 붙은 영상과 GIF를 MP4로 저장하는 모드예요.',
      placeholder: 'X(트위터) 링크를 붙여넣으세요...',
      format: 'MP4',
    },
    threads: {
      name: '스레드',
      title: '스레드 미디어 다운로드',
      desc: '스레드 게시물의 영상과 사진을 저장하는 모드예요. 게시물 주소를 그대로 넣으면 돼요.',
      placeholder: '스레드 링크를 붙여넣으세요...',
      format: 'MP4',
    },
  };

  const MODE_IDS = ['reels', 'video', 'photo', 'audio', 'story', 'profile', 'facebook', 'x', 'threads'];
  const FORMATS = ['MP4', 'JPG', 'MP3'];

  const PLATFORMS = {
    instagram: { label: 'Instagram', color: '#e1306c' },
    threads: { label: 'Threads', color: '#111827' },
    facebook: { label: 'Facebook', color: '#1877f2' },
    x: { label: 'X', color: '#0f172a' },
  };

  const TYPE_LABELS = {
    reels: 'Reels',
    post: 'Post',
    story: 'Story',
    profile: 'Profile',
    video: 'Video',
    photo: 'Photo',
  };

  const ALLOWED_INPUT_HOSTS = ['instagram.com', 'threads.net', 'threads.com', 'facebook.com', 'fb.watch', 'x.com', 'twitter.com'];
  const ALLOWED_LINK_HOSTS = ALLOWED_INPUT_HOSTS.concat(['github.com']);

  const ERROR_NO_URL = '링크를 찾지 못했어요. https://로 시작하는 인스타그램·스레드·페이스북·X 주소를 넣어 주세요.';
  const ERROR_UNSUPPORTED_HOST = '아직 지원하지 않는 주소예요. 인스타그램·스레드·페이스북·X 링크만 확인할 수 있어요.';
  const ERROR_UNSUPPORTED_PATH = '게시물·릴스·스토리·프로필 주소가 아니에요. 게시물에서 공유 → 링크 복사로 받은 주소를 넣어 주세요.';
  const ERROR_EMPTY_CLIPBOARD = '클립보드에 링크가 없어요. 링크를 복사한 뒤 다시 눌러 주세요.';
  const HINT_CLIPBOARD_BLOCKED = '브라우저가 클립보드 읽기를 막고 있어요. 입력창을 길게 눌러 직접 붙여넣어 주세요.';
  const HINT_CLIPBOARD_UNSUPPORTED = '이 브라우저에서는 클립보드 읽기를 지원하지 않아요. 입력창을 길게 눌러 직접 붙여넣어 주세요.';

  // ── DOM ──────────────────────────────────────────────────────────────────
  const doc = document;
  const heroTitle = doc.getElementById('hero-title');
  const heroDesc = doc.getElementById('hero-desc');
  const urlForm = doc.getElementById('url-form');
  const inputShell = doc.getElementById('input-shell');
  const urlInput = doc.getElementById('url-input');
  const inputError = doc.getElementById('input-error');
  const pasteHint = doc.getElementById('paste-hint');
  const reportLink = doc.getElementById('report-link');
  const resultArea = doc.getElementById('result-area');
  const modeTabs = Array.prototype.slice.call(doc.querySelectorAll('.mode-tab'));
  const headerToolBtns = Array.prototype.slice.call(doc.querySelectorAll('.header-tools .tool-btn'));
  const footerTools = Array.prototype.slice.call(doc.querySelectorAll('.footer-col .footer-link[data-mode]'));
  const modalBackdrop = doc.getElementById('modal-backdrop');
  const modalDialog = modalBackdrop.querySelector('.modal');
  const modalClose = doc.getElementById('modal-close');
  const modalGuide = doc.getElementById('modal-guide');
  const toast = doc.getElementById('toast');
  const themeToggle = doc.getElementById('theme-toggle');
  const footerReport = doc.getElementById('footer-report');

  const ICONS = {
    info: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4M12 8h.01"></path></svg>',
    warn: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 9v4M12 17h.01"></path><path d="M10.3 3.9L2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"></path></svg>',
    check: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M8 12.5l2.5 2.5L16 9.5"></path></svg>',
    copy: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>',
    external: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3h7v7M10 14L21 3M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"></path></svg>',
  };

  // ── 상태 ────────────────────────────────────────────────────────────────
  let currentMode = 'reels';
  let requestSeq = 0;
  let activeResult = null;
  let toastTimer = null;
  let lastFocused = null;

  // ── 유틸 ────────────────────────────────────────────────────────────────
  function el(tag, attrs) {
    const node = doc.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        const value = attrs[key];
        if (value === null || value === undefined || value === false) return;
        if (key === 'class') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'dataset') Object.assign(node.dataset, value);
        else node.setAttribute(key, value === true ? '' : String(value));
      });
    }
    for (let i = 2; i < arguments.length; i += 1) {
      appendChild(node, arguments[i]);
    }
    return node;
  }

  function appendChild(parent, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) {
      child.forEach(function (item) { appendChild(parent, item); });
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(doc.createTextNode(String(child)));
    }
  }

  function iconSpan(kind, className) {
    const span = doc.createElement('span');
    span.className = className || 'notice-icon';
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = ICONS[kind]; // 정적 상수 SVG만 사용 (사용자 입력 없음)
    return span;
  }

  function normalizeHost(hostname) {
    return String(hostname || '').toLowerCase().replace(/\.$/, '');
  }

  function stripSubdomain(hostname) {
    return normalizeHost(hostname).replace(/^(www|m|mobile|web)\./, '');
  }

  function hostInList(hostname, list) {
    const host = normalizeHost(hostname);
    return list.some(function (domain) { return host === domain || host.endsWith('.' + domain); });
  }

  // ── URL 추출 & 파싱 ────────────────────────────────────────────────────

  /** 캡션·메시지에 섞인 텍스트에서 첫 번째 http(s) URL만 뽑는다. */
  function extractUrl(text) {
    if (typeof text !== 'string') return null;
    const match = text.match(/https?:\/\/[^\s<>"'\u0000-\u001f]+/i);
    if (!match) return null;
    const candidate = match[0].replace(/[)\].,;!?~'"”’》〉]+$/u, '');
    return candidate || null;
  }

  function parseMediaUrl(raw) {
    let url;
    try {
      url = new URL(raw);
    } catch (error) {
      return null;
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.username || url.password) return null;
    if (url.port && url.port !== '80' && url.port !== '443') return null;

    const base = stripSubdomain(url.hostname);
    const segs = url.pathname.split('/').filter(Boolean);
    if (!segs.length) return null;

    const isCode = function (s) { return typeof s === 'string' && /^[A-Za-z0-9_-]{2,64}$/.test(s); };
    const isUser = function (s) { return typeof s === 'string' && /^[A-Za-z0-9._]{1,40}$/.test(s); };
    const isId = function (s) { return typeof s === 'string' && /^[0-9]{2,25}$/.test(s); };

    // ── Instagram ──
    if (base === 'instagram.com') {
      const reserved = new Set(['accounts', 'about', 'developer', 'legal', 'explore', 'directory', 'reels', 'reel', 'stories', 'p', 'tv', 'emails', 'challenge', 'invites', 's', 'direct', 'ar', 'graphql', 'api', 'web', 'oembed', 'press', 'help', 'blog', 'careers', 'business']);

      if (segs[0] === 'reel' || segs[0] === 'reels') {
        if (segs[0] === 'reels' && segs[1] === 'audio') return null;
        if (!isCode(segs[1])) return null;
        return { platform: 'instagram', type: 'reels', canonicalUrl: 'https://www.instagram.com/reel/' + segs[1] + '/' };
      }
      if (segs[0] === 'p' && isCode(segs[1])) {
        return { platform: 'instagram', type: 'post', canonicalUrl: 'https://www.instagram.com/p/' + segs[1] + '/' };
      }
      if (segs[0] === 'tv' && isCode(segs[1])) {
        return { platform: 'instagram', type: 'video', canonicalUrl: 'https://www.instagram.com/tv/' + segs[1] + '/' };
      }
      if (segs[0] === 'stories') {
        const user = String(segs[1] || '').replace(/^@/, '');
        if (!isUser(user) || reserved.has(user.toLowerCase())) return null;
        if (!isId(segs[2])) return null;
        return { platform: 'instagram', type: 'story', canonicalUrl: 'https://www.instagram.com/stories/' + user + '/' + segs[2] + '/' };
      }
      const igUser = String(segs[0]).replace(/^@/, '');
      if (isUser(igUser) && !reserved.has(igUser.toLowerCase())) {
        const isProfileTail = segs.length === 1 || (segs.length === 2 && ['reels', 'p', 'tagged', 'channel'].indexOf(segs[1]) !== -1);
        if (isProfileTail) {
          return { platform: 'instagram', type: 'profile', canonicalUrl: 'https://www.instagram.com/' + igUser + '/' };
        }
      }
      return null;
    }

    // ── Threads ──
    if (base === 'threads.net' || base === 'threads.com') {
      const tHost = base === 'threads.com' ? 'www.threads.com' : 'www.threads.net';
      if (segs[0] === 't' && isCode(segs[1])) {
        return { platform: 'threads', type: 'post', canonicalUrl: 'https://' + tHost + '/t/' + segs[1] };
      }
      if (segs[0] === 'share' && isCode(segs[1])) {
        return { platform: 'threads', type: 'post', canonicalUrl: 'https://' + tHost + '/share/' + segs[1] };
      }
      if (segs[0].charAt(0) === '@') {
        const tUser = segs[0].slice(1);
        if (!isUser(tUser)) return null;
        if (segs[1] === 'post' && isCode(segs[2])) {
          return { platform: 'threads', type: 'post', canonicalUrl: 'https://' + tHost + '/@' + tUser + '/post/' + segs[2] };
        }
        if (segs.length === 1) {
          return { platform: 'threads', type: 'profile', canonicalUrl: 'https://' + tHost + '/@' + tUser };
        }
      }
      return null;
    }

    // ── Facebook ──
    if (base === 'fb.watch') {
      if (isCode(segs[0]) && segs.length <= 2) {
        return { platform: 'facebook', type: 'video', canonicalUrl: 'https://fb.watch/' + segs[0] + '/' };
      }
      return null;
    }
    if (base === 'facebook.com') {
      const reservedFb = new Set(['watch', 'reel', 'reels', 'share', 'photo', 'photo.php', 'permalink.php', 'login', 'groups', 'events', 'marketplace', 'feed', 'profile.php', 'pages', 'stories', 'story.php', 'video', 'videos', 'business', 'help', 'privacy', 'policies', 'settings', 'notifications', 'messages', 'friends', 'home.php', 'bookmarks', 'saved', 'memories', 'fundraisers', 'gaming', 'live', 'games', 'jobs', 'offers']);

      if (segs[0] === 'watch') {
        const v = url.searchParams.get('v');
        if (isCode(v)) return { platform: 'facebook', type: 'video', canonicalUrl: 'https://www.facebook.com/watch/?v=' + v };
        return null;
      }
      if (segs[0] === 'reel' && isCode(segs[1])) {
        return { platform: 'facebook', type: 'reels', canonicalUrl: 'https://www.facebook.com/reel/' + segs[1] + '/' };
      }
      if (segs[0] === 'share' && segs[1]) {
        const rest = segs.slice(1).join('/');
        if (!/^[A-Za-z0-9._/-]{2,120}$/.test(rest)) return null;
        return {
          platform: 'facebook',
          type: segs[1] === 'r' ? 'reels' : 'video',
          canonicalUrl: 'https://www.facebook.com/share/' + rest + '/',
        };
      }
      if (segs[0] === 'photo.php' || segs[0] === 'photo') {
        const fbid = url.searchParams.get('fbid');
        if (!isCode(fbid)) return null;
        return { platform: 'facebook', type: 'photo', canonicalUrl: 'https://www.facebook.com/photo.php?fbid=' + fbid };
      }
      if (segs[0] === 'profile.php') {
        const id = url.searchParams.get('id');
        if (!isCode(id)) return null;
        return { platform: 'facebook', type: 'profile', canonicalUrl: 'https://www.facebook.com/profile.php?id=' + id };
      }
      if (segs[0] === 'permalink.php' && isCode(url.searchParams.get('story_fbid'))) {
        return { platform: 'facebook', type: 'post', canonicalUrl: 'https://www.facebook.com/permalink.php?story_fbid=' + url.searchParams.get('story_fbid') };
      }
      const page = segs[0];
      if (isUser(page) && !reservedFb.has(page.toLowerCase())) {
        if (segs[1] === 'videos' && isCode(segs[2])) {
          return { platform: 'facebook', type: 'video', canonicalUrl: 'https://www.facebook.com/' + page + '/videos/' + segs[2] + '/' };
        }
        if (segs[1] === 'posts' && isCode(segs[2])) {
          return { platform: 'facebook', type: 'post', canonicalUrl: 'https://www.facebook.com/' + page + '/posts/' + segs[2] + '/' };
        }
        if (segs[1] === 'photos' && isCode(segs[2])) {
          return { platform: 'facebook', type: 'photo', canonicalUrl: 'https://www.facebook.com/' + page + '/photos/' + segs[2] + '/' };
        }
        if (segs.length === 1 || (segs.length === 2 && segs[1] === 'about')) {
          return { platform: 'facebook', type: 'profile', canonicalUrl: 'https://www.facebook.com/' + page + '/' };
        }
      }
      return null;
    }

    // ── X (Twitter) ──
    if (base === 'x.com' || base === 'twitter.com') {
      const reservedX = new Set(['home', 'explore', 'search', 'i', 'intent', 'share', 'hashtag', 'settings', 'notifications', 'messages', 'login', 'signup', 'tos', 'privacy', 'compose', 'bookmarks', 'lists', 'communities', 'jobs', 'download', 'account', 'following', 'followers']);
      const statusType = function () { return segs[3] === 'video' ? 'video' : 'post'; };

      if (segs[0] === 'i' && segs[1] === 'status' && isId(segs[2])) {
        return { platform: 'x', type: statusType(), canonicalUrl: 'https://x.com/i/status/' + segs[2] };
      }
      const xUser = segs[0];
      if (isUser(xUser) && !reservedX.has(xUser.toLowerCase())) {
        if (segs[1] === 'status' && isId(segs[2])) {
          return { platform: 'x', type: statusType(), canonicalUrl: 'https://x.com/' + xUser + '/status/' + segs[2] };
        }
        if (segs.length === 1) {
          return { platform: 'x', type: 'profile', canonicalUrl: 'https://x.com/' + xUser };
        }
      }
      return null;
    }

    return null;
  }

  function describeParseFailure(extractedUrl) {
    let url;
    try {
      url = new URL(extractedUrl);
    } catch (error) {
      return ERROR_NO_URL;
    }
    if (!hostInList(url.hostname, ALLOWED_INPUT_HOSTS)) return ERROR_UNSUPPORTED_HOST;
    return ERROR_UNSUPPORTED_PATH;
  }

  /** 외부 링크(새 탭으로 여는 주소)는 https + 허용 도메인만 허용한다. */
  function isAllowedExternalUrl(value) {
    let url;
    try {
      url = new URL(value);
    } catch (error) {
      return false;
    }
    if (url.protocol !== 'https:') return false;
    if (url.username || url.password) return false;
    return hostInList(url.hostname, ALLOWED_LINK_HOSTS);
  }

  /** 미디어 파일 주소는 https 공개 주소만 허용한다. */
  function isSafeMediaUrl(value) {
    let url;
    try {
      url = new URL(value);
    } catch (error) {
      return false;
    }
    if (url.protocol !== 'https:') return false;
    if (url.username || url.password) return false;
    return true;
  }

  function setSafeHref(anchor, url) {
    if (isAllowedExternalUrl(url)) {
      anchor.setAttribute('href', url);
      anchor.setAttribute('target', '_blank');
      anchor.setAttribute('rel', 'noopener noreferrer');
      anchor.removeAttribute('aria-disabled');
      anchor.classList.remove('is-disabled');
    } else {
      anchor.removeAttribute('href');
      anchor.setAttribute('aria-disabled', 'true');
      anchor.classList.add('is-disabled');
    }
  }

  // ── 입력 오류/힌트 표시 ─────────────────────────────────────────────────
  function showError(message) {
    inputShell.classList.add('is-invalid');
    urlInput.setAttribute('aria-invalid', 'true');
    inputError.textContent = message;
    inputError.hidden = false;
  }

  function clearError() {
    inputShell.classList.remove('is-invalid');
    urlInput.setAttribute('aria-invalid', 'false');
    inputError.textContent = '';
    inputError.hidden = true;
  }

  function showHint(message) {
    pasteHint.textContent = message;
    pasteHint.hidden = false;
  }

  function hideHint() {
    pasteHint.textContent = '';
    pasteHint.hidden = true;
  }

  function clearResult() {
    activeResult = null;
    resultArea.replaceChildren();
  }

  // ── 클립보드 ────────────────────────────────────────────────────────────
  async function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (error) {
        // 권한 거부 등 → 아래 대체 경로 시도
      }
    }
    try {
      const helper = doc.createElement('textarea');
      helper.value = text;
      helper.setAttribute('readonly', '');
      helper.style.position = 'fixed';
      helper.style.top = '-1000px';
      helper.style.opacity = '0';
      doc.body.appendChild(helper);
      helper.select();
      const ok = doc.execCommand('copy');
      helper.remove();
      return ok;
    } catch (error) {
      return false;
    }
  }

  function showToast(message) {
    toast.textContent = message;
    toast.hidden = false;
    window.requestAnimationFrame(function () { toast.classList.add('is-show'); });
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      toast.classList.remove('is-show');
      toast.hidden = true;
    }, 2400);
  }

  // ── 백엔드 연동 ─────────────────────────────────────────────────────────
  function resolveEndpoint(rawValue) {
    const raw = String(rawValue || '').trim();
    // DOWNLOADER_API_URL이 비어 있으면 요청을 보내지 않고 '백엔드 미연결' 상태로 처리한다.
    if (!raw) return null;
    if (/\/api\/resolve\/?$/i.test(raw)) return raw;
    return raw.replace(/\/+$/, '') + '/api/resolve';
  }

  async function resolveMedia(parsed, mode) {
    const config = window.FASTSAVE_CONFIG || {};
    const endpoint = resolveEndpoint(config.DOWNLOADER_API_URL);
    if (!endpoint) return { ok: false, reason: 'not_configured' };

    const controller = new AbortController();
    const timer = window.setTimeout(function () { controller.abort(); }, 15000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ url: parsed.canonicalUrl, mode: mode }),
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
      });
      const contentType = response.headers.get('content-type') || '';
      if (contentType.toLowerCase().indexOf('application/json') === -1) {
        return { ok: false, reason: 'not_configured' };
      }
      let data = null;
      try { data = await response.json(); } catch (error) { data = null; }
      if (response.status === 503 && data && data.error === 'not_configured') {
        return { ok: false, reason: 'not_configured', message: data.message || '' };
      }
      if (!response.ok || !data) {
        return {
          ok: false,
          reason: (data && typeof data.error === 'string') ? data.error : 'http_' + response.status,
          message: (data && typeof data.message === 'string') ? data.message : '',
        };
      }
      if (data.ok === false) {
        return { ok: false, reason: String(data.error || 'upstream_error'), message: String(data.message || '') };
      }
      return {
        ok: true,
        media: Array.isArray(data.media) ? data.media : [],
        platform: data.platform,
        type: data.type,
        canonicalUrl: data.canonicalUrl,
      };
    } catch (error) {
      return { ok: false, reason: 'unreachable' };
    } finally {
      window.clearTimeout(timer);
    }
  }

  // ── 결과 카드 ───────────────────────────────────────────────────────────
  function buildResultHead(parsed, mode) {
    const platform = PLATFORMS[parsed.platform] || { label: parsed.platform, color: '#64748b' };
    const dot = el('span', { class: 'platform-dot', 'aria-hidden': 'true' });
    dot.style.setProperty('--dot', platform.color);

    const head = el('div', { class: 'result-head' },
      el('span', { class: 'platform-badge' }, dot, el('span', { text: platform.label })),
      el('span', { class: 'type-badge', dataset: { contentType: parsed.type }, text: TYPE_LABELS[parsed.type] || parsed.type })
    );

    const activeFormat = (MODES[mode] || MODES.reels).format;
    const fmtRow = el('div', { class: 'fmt-row' }, el('span', { class: 'fmt-label', text: '선택 포맷' }));
    FORMATS.forEach(function (fmt) {
      fmtRow.appendChild(el('span', {
        class: 'fmt-chip' + (fmt === activeFormat ? ' is-active' : ''),
        dataset: { format: fmt },
        'aria-current': fmt === activeFormat ? 'true' : null,
        text: fmt,
      }));
    });
    head.appendChild(fmtRow);
    return head;
  }

  function buildUrlRow(canonicalUrl) {
    return el('div', { class: 'url-row' },
      el('span', { class: 'url-label', text: '정규 주소' }),
      el('code', { class: 'canonical-url', text: canonicalUrl })
    );
  }

  function renderLoading(parsed, mode) {
    resultArea.replaceChildren(
      el('div', { class: 'result-card', id: 'result-card', dataset: { state: 'loading' } },
        buildResultHead(parsed, mode),
        buildUrlRow(parsed.canonicalUrl),
        el('div', { class: 'loading-row', role: 'status' },
          el('span', { class: 'spinner', 'aria-hidden': 'true' }),
          el('span', { text: '링크를 확인하는 중…' })
        )
      )
    );
  }

  function renderNotConfigured(parsed, mode) {
    const copyBtn = el('button', { class: 'btn btn-primary', type: 'button', dataset: { action: 'copy' } },
      iconSpan('copy', 'btn-icon'), el('span', { text: '정규 URL 복사' }));
    const openLink = el('a', { class: 'btn btn-secondary', dataset: { action: 'open' } },
      el('span', { text: '원본 게시물 새 탭 열기' }), iconSpan('external', 'btn-icon'));
    setSafeHref(openLink, parsed.canonicalUrl);
    const guideBtn = el('button', { class: 'btn btn-ghost', type: 'button', dataset: { action: 'guide' } },
      el('span', { text: '연동 방법 보기' }));

    const modeInfo = MODES[mode] || MODES.reels;
    resultArea.replaceChildren(
      el('div', { class: 'result-card', id: 'result-card', dataset: { state: 'not-configured' } },
        buildResultHead(parsed, mode),
        buildUrlRow(parsed.canonicalUrl),
        el('div', { class: 'notice', role: 'status' },
          iconSpan('info'),
          el('div', null,
            el('div', { class: 'notice-title', text: '실시간 미디어 추출 백엔드가 아직 연결되지 않았습니다' }),
            el('p', { class: 'notice-desc', text: '링크는 확인했어요. 위에 플랫폼과 정규 주소를 정리해 뒀고, 추출 서버가 연결되면 여기에 형식별 저장 버튼이 표시돼요.' })
          )
        ),
        el('div', { class: 'result-actions' }, copyBtn, openLink, guideBtn),
        el('p', { class: 'result-footnote', text: '요청 형식 ' + modeInfo.format + ' · ' + modeInfo.name + ' 모드' })
      )
    );
  }

  function renderMediaResult(parsed, mode, outcome) {
    const items = [];
    outcome.media.forEach(function (rawItem) {
      if (!rawItem || typeof rawItem !== 'object') return;
      const format = String(rawItem.format || (MODES[mode] || MODES.reels).format).toUpperCase().slice(0, 8);
      const label = String(rawItem.label || '파일').slice(0, 120);
      const quality = rawItem.quality ? ' · ' + String(rawItem.quality).slice(0, 40) : '';
      const mediaUrl = typeof rawItem.url === 'string' ? rawItem.url : '';
      if (!isSafeMediaUrl(mediaUrl)) return; // https 공개 주소가 아니면 저장 버튼을 만들지 않는다
      const row = el('div', { class: 'media-item' },
        el('span', { class: 'media-format', text: format }),
        el('span', { class: 'media-label', text: label + quality })
      );
      row.appendChild(el('a', {
        class: 'btn btn-primary btn-sm',
        href: mediaUrl,
        target: '_blank',
        rel: 'noopener noreferrer',
        dataset: { action: 'download' },
      }, el('span', { text: '저장' })));
      items.push(row);
    });

    if (items.length === 0) {
      renderResolveError(parsed, mode, { reason: 'empty', message: '저장할 수 있는 파일 주소를 찾지 못했어요. 다른 링크로 다시 시도해 주세요.' });
      return false;
    }

    const copyBtn = el('button', { class: 'btn btn-secondary', type: 'button', dataset: { action: 'copy' } },
      iconSpan('copy', 'btn-icon'), el('span', { text: '정규 URL 복사' }));
    const guideBtn = el('button', { class: 'btn btn-ghost', type: 'button', dataset: { action: 'guide' } },
      el('span', { text: '연동 가이드' }));

    resultArea.replaceChildren(
      el('div', { class: 'result-card', id: 'result-card', dataset: { state: 'ready' } },
        buildResultHead(parsed, mode),
        buildUrlRow(parsed.canonicalUrl),
        el('div', { class: 'notice is-ok', role: 'status' },
          iconSpan('check'),
          el('div', null,
            el('div', { class: 'notice-title', text: '저장할 파일을 찾았어요' }),
            el('p', { class: 'notice-desc', text: '아래 버튼을 누르면 새 탭에서 파일이 열리고 다운로드가 시작돼요.' })
          )
        ),
        el('div', { class: 'media-list' }, items),
        el('div', { class: 'result-actions' }, copyBtn, guideBtn)
      )
    );
    return true;
  }

  function renderResolveError(parsed, mode, outcome) {
    const message = (outcome && outcome.message)
      ? outcome.message
      : '추출 서버가 응답하지 않았어요. 잠시 뒤 다시 시도해 주세요.';
    resultArea.replaceChildren(
      el('div', { class: 'result-card', id: 'result-card', dataset: { state: 'error' } },
        buildResultHead(parsed, mode),
        buildUrlRow(parsed.canonicalUrl),
        el('div', { class: 'notice', role: 'alert' },
          iconSpan('warn'),
          el('div', null,
            el('div', { class: 'notice-title', text: '파일을 꺼내 오지 못했어요' }),
            el('p', { class: 'notice-desc', text: message })
          )
        ),
        el('div', { class: 'result-actions' },
          el('button', { class: 'btn btn-primary', type: 'button', dataset: { action: 'retry' } }, el('span', { text: '다시 시도' })),
          el('button', { class: 'btn btn-ghost', type: 'button', dataset: { action: 'guide' } }, el('span', { text: '연동 방법 보기' }))
        )
      )
    );
  }

  // ── 제출 흐름 ───────────────────────────────────────────────────────────
  function handleCandidate(text) {
    hideHint();
    const extracted = extractUrl(text);
    if (!extracted) {
      showError(ERROR_NO_URL);
      return;
    }
    const parsed = parseMediaUrl(extracted);
    if (!parsed) {
      showError(describeParseFailure(extracted));
      return;
    }
    clearError();
    submitParsed(parsed);
  }

  async function submitParsed(parsed) {
    const seq = (requestSeq += 1);
    const mode = currentMode;
    activeResult = { parsed: parsed, mode: mode, outcome: null };
    renderLoading(parsed, mode);

    const outcome = await resolveMedia(parsed, mode);
    if (seq !== requestSeq) return; // 그 사이 모드가 바뀌거나 새 링크가 들어옴
    activeResult = { parsed: parsed, mode: mode, outcome: outcome };

    if (outcome.ok && Array.isArray(outcome.media) && outcome.media.length > 0) {
      const rendered = renderMediaResult(parsed, mode, outcome);
      if (!rendered) return; // 안전한 파일 주소가 하나도 없으면 오류 카드 + 입력값 유지
    } else if (outcome.ok) {
      renderResolveError(parsed, mode, { reason: 'empty', message: '파일을 찾지 못했어요. 다른 링크로 다시 시도해 주세요.' });
      return; // 실패 시 입력값 유지
    } else if (outcome.reason === 'not_configured' || outcome.reason === 'unreachable') {
      renderNotConfigured(parsed, mode);
    } else {
      renderResolveError(parsed, mode, outcome);
      return;
    }

    // 성공 · 준비 완료 → 입력창 자동 비우기
    urlInput.value = '';
    clearError();
  }

  async function pasteFromClipboard() {
    if (!navigator.clipboard || typeof navigator.clipboard.readText !== 'function') {
      showHint(HINT_CLIPBOARD_UNSUPPORTED);
      urlInput.focus();
      return;
    }
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        showError(ERROR_EMPTY_CLIPBOARD);
        urlInput.focus();
        return;
      }
      urlInput.value = text;
      handleCandidate(text);
    } catch (error) {
      showHint(HINT_CLIPBOARD_BLOCKED);
      urlInput.focus();
    }
  }

  // ── 모드 전환 ───────────────────────────────────────────────────────────
  function readModeFromHash() {
    const hash = String(location.hash || '').replace(/^#/, '');
    return Object.prototype.hasOwnProperty.call(MODES, hash) ? hash : null;
  }

  function applyMode(modeId, options) {
    const opts = options || {};
    const nextId = Object.prototype.hasOwnProperty.call(MODES, modeId) ? modeId : 'reels';
    currentMode = nextId;
    const modeInfo = MODES[nextId];

    heroTitle.textContent = modeInfo.title;
    heroDesc.textContent = modeInfo.desc;
    urlInput.placeholder = modeInfo.placeholder;
    doc.title = modeInfo.title + ' — FastSave';

    headerToolBtns.forEach(function (btn) {
      const active = btn.dataset.mode === nextId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    modeTabs.forEach(function (btn) {
      const active = btn.dataset.mode === nextId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });

    // 모드를 바꾸면 이전 결과·오류는 지운다.
    requestSeq += 1;
    clearResult();
    clearError();
    hideHint();

    if (opts.updateHash !== false) {
      const targetHash = '#' + nextId;
      if (location.hash !== targetHash) {
        try {
          history.pushState({ mode: nextId }, '', targetHash);
        } catch (error) {
          location.hash = nextId;
        }
      }
    }
    if (opts.scrollTop) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }

  // ── 모달 ────────────────────────────────────────────────────────────────
  function openModal(sectionId) {
    lastFocused = doc.activeElement;
    modalBackdrop.hidden = false;
    doc.body.classList.add('modal-open');
    if (sectionId) {
      const section = doc.getElementById(sectionId);
      if (section) {
        window.requestAnimationFrame(function () { section.scrollIntoView({ block: 'start' }); });
      }
    }
    modalClose.focus();
  }

  function closeModal() {
    if (modalBackdrop.hidden) return;
    modalBackdrop.hidden = true;
    doc.body.classList.remove('modal-open');
    if (lastFocused && typeof lastFocused.focus === 'function') {
      lastFocused.focus();
    }
    lastFocused = null;
  }

  // ── FAQ 아코디언 ────────────────────────────────────────────────────────
  function toggleFaq(button) {
    const expanded = button.getAttribute('aria-expanded') === 'true';
    const panelId = button.getAttribute('aria-controls');
    const panel = panelId ? doc.getElementById(panelId) : null;
    const willOpen = !expanded;

    // 하나만 열리는 아코디언
    doc.querySelectorAll('.faq-q').forEach(function (other) {
      if (other === button) return;
      other.setAttribute('aria-expanded', 'false');
      const otherPanel = doc.getElementById(other.getAttribute('aria-controls'));
      if (otherPanel) otherPanel.hidden = true;
    });

    button.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
    if (panel) panel.hidden = !willOpen;
  }

  // ── 테마 ────────────────────────────────────────────────────────────────
  function effectiveTheme() {
    const attr = doc.documentElement.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') return attr;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function updateThemeToggle() {
    if (!themeToggle) return;
    const isDark = effectiveTheme() === 'dark';
    themeToggle.textContent = isDark ? '라이트 모드로 보기' : '다크 모드로 보기';
    themeToggle.setAttribute('aria-pressed', isDark ? 'true' : 'false');
  }

  function initTheme() {
    let saved = null;
    try { saved = window.localStorage.getItem('fastsave-theme'); } catch (error) { saved = null; }
    if (saved === 'dark' || saved === 'light') {
      doc.documentElement.setAttribute('data-theme', saved);
    }
    updateThemeToggle();
    if (window.matchMedia) {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = function () { updateThemeToggle(); };
      if (typeof media.addEventListener === 'function') media.addEventListener('change', onChange);
      else if (typeof media.addListener === 'function') media.addListener(onChange);
    }
  }

  // ── 이벤트 연결 ─────────────────────────────────────────────────────────
  function bindEvents() {
    // 자동 제출: 붙여넣는 순간 URL 추출 → 검증 → 조회
    urlInput.addEventListener('paste', function (event) {
      const clipboardData = event.clipboardData || window.clipboardData;
      if (!clipboardData) {
        window.setTimeout(function () {
          const value = urlInput.value;
          if (value && value.trim()) handleCandidate(value);
        }, 0);
        return;
      }
      const text = clipboardData.getData('text/plain') || clipboardData.getData('text') || '';
      event.preventDefault();
      hideHint();
      urlInput.value = text;
      if (!text.trim()) {
        showError(ERROR_NO_URL);
        return;
      }
      handleCandidate(text);
    });

    urlInput.addEventListener('input', function () {
      if (inputShell.classList.contains('is-invalid')) clearError();
      hideHint();
    });

    urlForm.addEventListener('submit', function (event) {
      event.preventDefault();
      hideHint();
      const value = urlInput.value;
      if (value && value.trim()) {
        handleCandidate(value);
        return;
      }
      pasteFromClipboard();
    });

    // 모드 전환 (헤더 아이콘 · 모드 탭 · 푸터 도구 · 브랜드)
    doc.addEventListener('click', function (event) {
      const trigger = event.target.closest ? event.target.closest('[data-mode]') : null;
      if (!trigger) return;
      event.preventDefault();
      const modeId = trigger.dataset.mode;
      const fromFooter = !!trigger.closest('.site-footer');
      const fromBrand = trigger.classList.contains('brand');
      applyMode(modeId, { updateHash: true, scrollTop: fromFooter || fromBrand });
    });

    window.addEventListener('popstate', function () {
      const modeId = readModeFromHash() || 'reels';
      if (modeId !== currentMode) applyMode(modeId, { updateHash: false });
    });

    window.addEventListener('hashchange', function () {
      const modeId = readModeFromHash();
      if (modeId && modeId !== currentMode) applyMode(modeId, { updateHash: false });
    });

    // 결과 카드 버튼
    resultArea.addEventListener('click', function (event) {
      const target = event.target.closest ? event.target.closest('[data-action]') : null;
      if (!target) return;
      const action = target.dataset.action;
      if (action === 'copy') {
        handleCopy();
      } else if (action === 'guide') {
        openModal('modal-guide');
      } else if (action === 'retry') {
        if (activeResult && activeResult.parsed) submitParsed(activeResult.parsed);
      }
    });

    // 문제 신고 · 연동 가이드 모달
    if (reportLink) reportLink.addEventListener('click', function () { openModal('modal-report'); });
    if (footerReport) footerReport.addEventListener('click', function () { openModal('modal-guide'); });
    if (modalClose) modalClose.addEventListener('click', closeModal);
    if (modalBackdrop) {
      modalBackdrop.addEventListener('click', function (event) {
        if (event.target === modalBackdrop) closeModal();
      });
    }
    doc.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && !modalBackdrop.hidden) {
        closeModal();
        return;
      }
      if (event.key === 'Escape' && inputShell.classList.contains('is-invalid')) {
        clearError();
      }
    });

    // FAQ 아코디언
    doc.querySelectorAll('.faq-q').forEach(function (button) {
      button.addEventListener('click', function () { toggleFaq(button); });
    });

    // 테마 전환
    if (themeToggle) {
      themeToggle.addEventListener('click', function () {
        const next = effectiveTheme() === 'dark' ? 'light' : 'dark';
        doc.documentElement.setAttribute('data-theme', next);
        try { window.localStorage.setItem('fastsave-theme', next); } catch (error) { /* 저장 불가 환경 */ }
        updateThemeToggle();
      });
    }
  }

  async function handleCopy() {
    if (!activeResult || !activeResult.parsed) return;
    const ok = await copyText(activeResult.parsed.canonicalUrl);
    if (ok) showToast('정규 URL을 복사했어요');
    else showToast('복사하지 못했어요. 주소를 길게 눌러 직접 복사해 주세요.');
  }

  // ── 초기화 ──────────────────────────────────────────────────────────────
  function init() {
    bindEvents();
    initTheme();
    const initial = readModeFromHash() || 'reels';
    applyMode(initial, { updateHash: false });
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
