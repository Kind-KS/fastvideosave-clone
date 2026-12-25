#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""실서버 검증: python3 tests/verify_live.py <base_url>

Vercel 프로덕션(https://fastvideosave-clone-pi.vercel.app)과
GitHub Pages 미러(https://kind-ks.github.io/fastvideosave-clone/)에서
핵심 흐름을 Playwright 로 다시 확인한다.
"""
import json
import os
import sys
import urllib.request

from playwright.sync_api import sync_playwright

BASE = (sys.argv[1] if len(sys.argv) > 1 else "https://fastvideosave-clone-pi.vercel.app").rstrip("/") + "/"
HOST = BASE.split("//", 1)[1].split("/", 1)[0]
IS_VERCEL = HOST.endswith(".vercel.app") and "kind-ks.github.io" not in BASE

results = []


def check(name, cond, detail=""):
    ok = bool(cond)
    results.append((ok, name, detail))
    print(("  ✅ " if ok else "  ❌ ") + name + (f"  — {detail}" if detail else ""), flush=True)
    return ok


PASTE_JS = """(text) => {
  const input = document.getElementById('url-input');
  input.focus();
  const dt = new DataTransfer();
  dt.setData('text/plain', text);
  input.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt }));
  return true;
}"""


def launch_kwargs():
    env = dict(os.environ)
    deps = ":".join([
        "/workspace/.chromedeps/root/usr/lib/x86_64-linux-gnu",
        "/workspace/.chromedeps/usr/lib/x86_64-linux-gnu",
        "/workspace/.chromedeps/root/lib/x86_64-linux-gnu",
        "/workspace/.chromedeps/lib/x86_64-linux-gnu",
        "/workspace/.tools/root/usr/lib/x86_64-linux-gnu",
    ])
    env["LD_LIBRARY_PATH"] = deps + ":" + env.get("LD_LIBRARY_PATH", "")
    chrome = "/workspace/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome"
    kw = {"headless": True, "env": env}
    if os.path.exists(chrome):
        kw["executable_path"] = chrome
    return kw


def http_get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "FastSaveVerify/1.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        return resp.status, dict(resp.headers.items()), resp.read().decode("utf-8", "replace")


def main():
    print(f"실서버 검증 대상: {BASE}\n", flush=True)

    print("[1] HTTP 응답", flush=True)
    status, headers, html = http_get(BASE)
    headers_l = {k.lower(): v for k, v in headers.items()}
    check("GET / → 200", status == 200, f"status={status}")
    check("제목 FastSave", "<title>인스타그램 릴스 다운로드 — FastSave</title>" in html)
    check("본문 길이 (전체 HTML)", len(html) > 20000, str(len(html)))
    for asset in ("styles.css", "app.js", "config.js", "favicon.svg"):
        try:
            st, _, _ = http_get(BASE + asset)
        except Exception as exc:  # noqa: BLE001
            st = str(exc)
        check(f"GET /{asset} → 200", st == 200, str(st))
    if IS_VERCEL:
        check("보안 헤더 CSP", "default-src 'self'" in headers_l.get("content-security-policy", ""))
        check("X-Frame-Options DENY", headers_l.get("x-frame-options") == "DENY", str(headers_l.get("x-frame-options")))
        check("X-Content-Type-Options nosniff", headers_l.get("x-content-type-options") == "nosniff")
        # POST /api/resolve → 503 not_configured
        req = urllib.request.Request(
            BASE + "api/resolve",
            data=json.dumps({"url": "https://www.instagram.com/reel/ABC123/", "mode": "reels"}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            urllib.request.urlopen(req, timeout=20)
            api_status, api_body = 200, ""
        except urllib.error.HTTPError as err:  # noqa: F821
            api_status, api_body = err.code, err.read().decode("utf-8", "replace")
        try:
            api_json = json.loads(api_body)
        except Exception:  # noqa: BLE001
            api_json = {}
        check("POST /api/resolve → 503 not_configured", api_status == 503 and api_json.get("error") == "not_configured",
              f"status={api_status} body={api_body[:80]}")
        # 허용 외 도메인 → 400
        req2 = urllib.request.Request(
            BASE + "api/resolve",
            data=json.dumps({"url": "https://evil.example.com/reel/ABC123/", "mode": "reels"}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            urllib.request.urlopen(req2, timeout=20)
            bad_status, bad_body = 200, ""
        except Exception as err:  # noqa: BLE001
            bad_status = getattr(err, "code", 0)
            bad_body = getattr(err, "read", lambda: b"")().decode("utf-8", "replace")
        check("POST /api/resolve 허용 외 도메인 → 400", bad_status == 400 and "unsupported_host" in bad_body,
              f"status={bad_status} body={bad_body[:60]}")

    with sync_playwright() as p:
        browser = p.chromium.launch(**launch_kwargs())
        ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR")
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE.rstrip("/"))
        page = ctx.new_page()
        errors, page_errors, dialogs = [], [], []
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))

        def on_dialog(d):
            dialogs.append(d.message)
            try:
                d.dismiss()
            except Exception:  # noqa: BLE001
                pass

        page.on("dialog", on_dialog)
        page.goto(BASE, wait_until="networkidle")
        page.wait_for_selector("#url-input", timeout=15000)

        print("\n[2] 실서버 화면 · 모드 전환", flush=True)
        check("h1 릴스", page.inner_text("#hero-title") == "인스타그램 릴스 다운로드", page.inner_text("#hero-title"))
        check("툴 버튼 3개", page.locator(".header-tools .tool-btn").count() == 3)
        check("모드 탭 9개", page.locator(".mode-tab").count() == 9)
        page.locator('.header-tools .tool-btn[data-mode="audio"]').click()
        check("Audio 버튼 → 오디오(MP3) 추출", page.inner_text("#hero-title") == "오디오(MP3) 추출")
        page.locator('.mode-tab[data-mode="reels"]').click()
        page.wait_for_function("document.getElementById('hero-title').textContent === '인스타그램 릴스 다운로드'")

        print("\n[3] 붙여넣기 → 자동 추출 → 자동 제출", flush=True)
        page.evaluate(PASTE_JS, "오늘 본 릴스 https://www.instagram.com/reel/ABC123/?igsh=xyz 너무 웃김")
        page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=8000)
        check("결과 카드 표시", page.locator("#result-card").count() == 1)
        check("플랫폼 Instagram", " ".join(page.locator("#result-card .platform-badge").inner_text().split()) == "Instagram")
        check("유형 Reels", " ".join(page.locator("#result-card .type-badge").inner_text().split()) == "Reels")
        check("정규 URL", page.inner_text("#result-card .canonical-url") == "https://www.instagram.com/reel/ABC123/",
              page.inner_text("#result-card .canonical-url"))
        check("미연결 안내", "실시간 미디어 추출 백엔드가 아직 연결되지 않았습니다" in page.inner_text("#result-card .notice-title"))
        check("입력창 비움", page.input_value("#url-input") == "")
        href = page.locator('#result-card [data-action="open"]').get_attribute("href")
        rel = page.locator('#result-card [data-action="open"]').get_attribute("rel") or ""
        check("원본 열기 링크", href == "https://www.instagram.com/reel/ABC123/" and "noopener" in rel and "noreferrer" in rel)

        print("\n[4] 복사 · FAQ · 모달", flush=True)
        page.locator('#result-card [data-action="copy"]').click()
        page.wait_for_selector("#toast.is-show", timeout=3000)
        check("복사 토스트", "정규 URL을 복사했어요" in page.inner_text("#toast"), page.inner_text("#toast"))
        check("클립보드 내용", page.evaluate("navigator.clipboard.readText()") == "https://www.instagram.com/reel/ABC123/")

        page.locator("#faq-q1").click()
        check("FAQ 열기", page.locator("#faq-q1").get_attribute("aria-expanded") == "true" and page.locator("#faq-a1").is_visible())
        page.locator("#faq-q1").click()
        check("FAQ 닫기", page.locator("#faq-q1").get_attribute("aria-expanded") == "false" and page.locator("#faq-a1").is_hidden())

        page.locator("#report-link").click()
        page.wait_for_selector("#modal-backdrop:not([hidden])", timeout=3000)
        check("모달 열림", "UPSTREAM_RESOLVER_URL" in page.inner_text("#modal-backdrop"))
        page.keyboard.press("Escape")
        check("Escape → 모달 닫힘", page.locator("#modal-backdrop").is_hidden())

        print("\n[5] 잘못된 입력 · XSS", flush=True)
        page.locator('.mode-tab[data-mode="reels"]').click()
        page.evaluate(PASTE_JS, "이건 링크 아님")
        page.wait_for_selector("#input-error:not([hidden])", timeout=3000)
        check("빨간 테두리", "is-invalid" in page.get_attribute("#input-shell", "class"))
        check("에러 문구", "링크를 찾지 못했어요" in page.inner_text("#input-error"))
        page.fill("#url-input", "")
        page.evaluate(PASTE_JS, '<script>window.__xss=1</script> https://www.instagram.com/reel/XSSCODE9/ <img src=x onerror="window.__xss=2">')
        page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=8000)
        check("XSS 미실행", page.evaluate("typeof window.__xss") == "undefined")
        check("대화상자 없음", len(dialogs) == 0, str(dialogs))
        check("XSS 카드에 script 없음", "<script" not in page.inner_html("#result-card").lower())

        print("\n[6] 콘솔 에러 · 모바일", flush=True)
        check("콘솔 에러 0건", len(errors) == 0, "; ".join(errors[:3]))
        check("페이지 예외 0건", len(page_errors) == 0, "; ".join(page_errors[:3]))
        ctx.close()

        mctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                   is_mobile=True, has_touch=True, locale="ko-KR")
        mp = mctx.new_page()
        merrs = []
        mp.on("console", lambda m: merrs.append(m.text) if m.type == "error" else None)
        mp.goto(BASE, wait_until="networkidle")
        mp.wait_for_timeout(300)
        check("모바일 가로 넘침 없음", mp.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
              str(mp.evaluate("document.documentElement.scrollWidth")))
        mp.evaluate(PASTE_JS, "릴스 https://www.threads.net/@daily.dev/post/ABC123?xmt=abc")
        mp.wait_for_selector('#result-card[data-state="not-configured"]', timeout=8000)
        check("모바일 Threads 파싱",
              " ".join(mp.locator("#result-card .platform-badge").inner_text().split()) == "Threads"
              and mp.inner_text("#result-card .canonical-url") == "https://www.threads.net/@daily.dev/post/ABC123")
        check("모바일 결과 카드 후 넘침 없음", mp.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"))
        check("모바일 콘솔 에러 0건", len(merrs) == 0, "; ".join(merrs[:3]))
        mctx.close()
        browser.close()

    passed = sum(1 for ok, _, _ in results if ok)
    total = len(results)
    print("\n" + "=" * 60)
    print(f"실서버 검증 결과 ({BASE}): {passed}/{total} 통과")
    failed = [(n, d) for ok, n, d in results if not ok]
    for n, d in failed:
        print(f"  - {n}" + (f" ({d})" if d else ""))
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
