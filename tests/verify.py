#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""FastSave 로컬 검증.

- 8795: 정적 서버 (config.js 기본값 = 백엔드 미연결)
- 8796: 모의 백엔드 서버 (config.js 의 DOWNLOADER_API_URL 을 '/api/resolve' 로 바꿔 서빙,
        POST /api/resolve 를 가짜 JSON 으로 응답)
Playwright 로 모드 전환·자동 제출·캡션 URL 추출·빨간 오류·XSS·FAQ·모달·복사·테마·반응형을 확인하고
스크린샷을 /workspace/downloads 에 저장한다.
"""
import functools
import http.server
import json
import os
import socketserver
import sys
import threading
import urllib.request

from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOWNLOADS = os.path.join(os.path.dirname(ROOT), "downloads")
os.makedirs(DOWNLOADS, exist_ok=True)

PORT_A = 8795
PORT_B = 8796
BASE_A = f"http://127.0.0.1:{PORT_A}/"
BASE_B = f"http://127.0.0.1:{PORT_B}/"

results = []


def check(name, cond, detail=""):
    ok = bool(cond)
    results.append((ok, name, detail))
    print(("  ✅ " if ok else "  ❌ ") + name + (f"  — {detail}" if detail else ""), flush=True)
    return ok


def section(title):
    print("\n" + title, flush=True)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class ConfiguredHandler(QuietHandler):
    """config.js 를 '/api/resolve' 로 바꿔 주고, POST /api/resolve 를 흉내 낸다."""

    def do_GET(self):
        path = self.path.split("?")[0]
        if path in ("/config.js", "/config.js/"):
            with open(os.path.join(ROOT, "config.js"), encoding="utf-8") as fh:
                text = fh.read()
            text = text.replace("DOWNLOADER_API_URL: ''", "DOWNLOADER_API_URL: '/api/resolve'")
            body = text.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        super().do_GET()

    def do_POST(self):
        path = self.path.split("?")[0]
        if path != "/api/resolve":
            self.send_response(404)
            self.end_headers()
            return
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b"{}"
        try:
            body = json.loads(raw.decode("utf-8") or "{}")
        except Exception:  # noqa: BLE001
            body = {}
        self.server.requests.append(body)
        url = str(body.get("url") or "")
        low = url.lower()
        if "notconf" in low:
            status, payload = 503, {
                "ok": False,
                "error": "not_configured",
                "configured": False,
                "message": "테스트용: UPSTREAM_RESOLVER_URL 미설정",
            }
        elif "fail" in low:
            status, payload = 502, {
                "ok": False,
                "error": "upstream_error",
                "message": "테스트용 추출 서버 오류",
            }
        else:
            status, payload = 200, {
                "ok": True,
                "configured": True,
                "platform": "instagram",
                "type": "reels",
                "canonicalUrl": url,
                "media": [
                    {"format": "mp4", "label": "MP4 · 원본 화질", "quality": "HD",
                     "url": "https://cdn.example.com/media/video.mp4"},
                    {"format": "jpg", "label": "JPG · 커버 이미지",
                     "url": "https://cdn.example.com/media/cover.jpg"},
                    {"format": "mp4", "label": "위험한 주소", "url": "javascript:alert(1)"},
                ],
            }
        out = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)


def serve(handler_cls, port):
    handler = functools.partial(handler_cls, directory=ROOT)
    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", port), handler)
    httpd.daemon_threads = True
    if not hasattr(httpd, "requests"):
        httpd.requests = []
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


PASTE_JS = """(text) => {
  const input = document.getElementById('url-input');
  input.focus();
  const dt = new DataTransfer();
  dt.setData('text/plain', text);
  const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: dt });
  input.dispatchEvent(ev);
  return true;
}"""


def paste(page, text):
    page.evaluate(PASTE_JS, text)


def clear_with_tab(page, mode="reels"):
    """같은 모드 탭을 다시 눌러 결과·오류를 비운다."""
    page.locator(f'.mode-tab[data-mode="{mode}"]').click()
    page.wait_for_function("document.querySelectorAll('#result-card').length === 0")


def clean_text(page, selector):
    return " ".join(page.locator(selector).inner_text().split())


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


def main():
    httpd_a = serve(QuietHandler, PORT_A)
    httpd_b = serve(ConfiguredHandler, PORT_B)

    # ── 정적 확인 ─────────────────────────────────────────────────────────
    section("[0] 정적 서버 확인")
    for rel in ("index.html", "styles.css", "app.js", "config.js", "api/resolve.js",
                "favicon.svg", "README.md", "LICENSE", "THIRD-PARTY-NOTICES.md", "vercel.json"):
        path = os.path.join(ROOT, rel)
        check(f"파일 존재: {rel}", os.path.isfile(path) and os.path.getsize(path) > 0)

    with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as fh:
        html = fh.read()
    check("index.html: iframe 없음", "<iframe" not in html.lower())
    check("index.html: 광고 스크립트 없음", "googlesyndication" not in html and "adsbygoogle" not in html and "doubleclick" not in html)
    check("index.html: Pretendard CDN 연결", "cdn.jsdelivr.net" in html and "pretendard" in html.lower())

    with open(os.path.join(ROOT, "api/resolve.js"), encoding="utf-8") as fh:
        api_src = fh.read()
    check("api/resolve.js: UPSTREAM_RESOLVER_URL 환경변수 사용", "process.env.UPSTREAM_RESOLVER_URL" in api_src)
    check("api/resolve.js: 503 not_configured 반환", "'not_configured'" in api_src and "503" in api_src)
    check("api/resolve.js: 비밀값 하드코딩 없음", "sk-" not in api_src and "Bearer " not in api_src)

    try:
        with urllib.request.urlopen(BASE_A, timeout=10) as resp:
            check("HTTP 200 (index)", resp.status == 200, f"status={resp.status}")
            check("Content-Type html", "text/html" in resp.headers.get("Content-Type", ""))
    except Exception as exc:  # noqa: BLE001
        check("HTTP 200 (index)", False, str(exc))

    with sync_playwright() as p:
        browser = p.chromium.launch(**launch_kwargs())

        # ── 데스크톱 (미연결 상태) ────────────────────────────────────────
        section("[1] 페이지 로드·기본 상태 (1280×800)")
        ctx = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1,
                                  locale="ko-KR")
        ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE_A)
        page = ctx.new_page()
        errors_a, page_errors_a, dialogs = [], [], []
        page.on("console", lambda m: errors_a.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors_a.append(str(e)))

        def on_dialog(d):
            dialogs.append(d.message)
            try:
                d.dismiss()
            except Exception:  # noqa: BLE001
                pass

        page.on("dialog", on_dialog)

        page.goto(BASE_A, wait_until="networkidle")
        page.wait_for_selector("#url-input", timeout=10000)

        check("문서 제목", page.title() == "인스타그램 릴스 다운로드 — FastSave", page.title())
        check("h1 (기본 릴스 모드)", page.inner_text("#hero-title") == "인스타그램 릴스 다운로드", page.inner_text("#hero-title"))
        bg = page.evaluate("getComputedStyle(document.body).backgroundColor")
        check("배경 #f8fafc", bg == "rgb(248, 250, 252)", bg)
        txt = page.evaluate("getComputedStyle(document.body).color")
        check("본문 텍스트 #0f172a", txt == "rgb(15, 23, 42)", txt)
        check("브랜드명 FastSave", page.inner_text(".brand-name") == "FastSave", page.inner_text(".brand-name"))
        check("브랜드에 도메인명 사칭 없음",
              "fastvideosave.net" not in page.locator(".site-header").inner_text().lower())

        tool_btns = page.locator(".header-tools .tool-btn")
        check("헤더 원형 툴 버튼 3개", tool_btns.count() == 3, str(tool_btns.count()))
        labels = [tool_btns.nth(i).get_attribute("aria-label") for i in range(tool_btns.count())]
        check("툴 버튼: 영상/Audio/Photo", all(x in " ".join(labels) for x in ["Video", "Audio", "Photo"]), str(labels))
        radius = tool_btns.first.evaluate("el => getComputedStyle(el).borderRadius")
        check("툴 버튼 원형(999px)", radius == "999px", radius)
        ring_colors = [tool_btns.nth(i).evaluate("el => getComputedStyle(el).borderColor") for i in range(3)]
        check("툴 버튼 컬러 링 서로 다름", len(set(ring_colors)) == 3, str(ring_colors))

        check("모드 탭 9개", page.locator(".mode-tab").count() == 9, str(page.locator(".mode-tab").count()))
        check("기본 placeholder", page.get_attribute("#url-input", "placeholder") == "릴스 링크를 붙여넣으세요...")
        paste_text = " ".join(page.locator("#paste-btn").inner_text().split())
        check("붙여넣기 버튼 라벨", "붙여넣기" in paste_text and "자동제출" in paste_text, paste_text)
        check("붙여넣기 버튼 aria-label", page.get_attribute("#paste-btn", "aria-label") == "붙여넣기 · 자동제출")
        pb_bg = page.evaluate("getComputedStyle(document.getElementById('paste-btn')).backgroundColor")
        check("강조 버튼 청록 #0891b2", pb_bg == "rgb(8, 145, 178)", pb_bg)
        font = page.evaluate("getComputedStyle(document.body).fontFamily")
        check("본문 서체 Pretendard 지정", "Pretendard" in font, font[:60])

        ad_count = page.evaluate("document.querySelectorAll('iframe, ins.adsbygoogle, [id*=\"google_ads\"], script[src*=\"doubleclick\"], script[src*=\"googlesyndication\"]').length")
        check("광고 요소 0개 (iframe·adsense 없음)", ad_count == 0, str(ad_count))
        scripts = page.evaluate("Array.from(document.querySelectorAll('script[src]')).map(s => s.src)")
        check("스크립트는 자체 파일만 (config.js·app.js)",
              all(s.startswith(BASE_A) and (s.endswith("/config.js") or s.endswith("/app.js")) for s in scripts), str(scripts))
        check("결과 영역 초기 비어 있음", page.locator("#result-card").count() == 0)

        # ── 헤더 아이콘 탭 ───────────────────────────────────────────────
        section("[2] 헤더 원형 아이콘 모드 전환 (Video / Audio / Photo)")
        page.locator('.header-tools .tool-btn[data-mode="video"]').click()
        check("Video → 제목", page.inner_text("#hero-title") == "영상 다운로드", page.inner_text("#hero-title"))
        check("Video → hash #video", page.evaluate("location.hash") == "#video", page.evaluate("location.hash"))
        check("Video → 활성 표시",
              "is-active" in page.get_attribute('.header-tools .tool-btn[data-mode="video"]', "class")
              and page.get_attribute('.header-tools .tool-btn[data-mode="video"]', "aria-pressed") == "true")
        check("Video → placeholder", page.get_attribute("#url-input", "placeholder") == "영상 링크를 붙여넣으세요...")

        page.locator('.header-tools .tool-btn[data-mode="audio"]').click()
        check("Audio → 제목", page.inner_text("#hero-title") == "오디오(MP3) 추출", page.inner_text("#hero-title"))
        check("Audio → 활성 표시",
              "is-active" in page.get_attribute('.header-tools .tool-btn[data-mode="audio"]', "class"))

        page.locator('.header-tools .tool-btn[data-mode="photo"]').click()
        check("Photo → 제목", page.inner_text("#hero-title") == "사진 다운로드", page.inner_text("#hero-title"))
        check("Photo → 활성 표시",
              "is-active" in page.get_attribute('.header-tools .tool-btn[data-mode="photo"]', "class"))
        check("이전 툴 버튼 비활성",
              "is-active" not in page.get_attribute('.header-tools .tool-btn[data-mode="audio"]', "class"))

        # ── 모드 탭 9종 ──────────────────────────────────────────────────
        section("[3] 모드 탭 9종 전환")
        expect_titles = {
            "reels": "인스타그램 릴스 다운로드",
            "video": "영상 다운로드",
            "photo": "사진 다운로드",
            "audio": "오디오(MP3) 추출",
            "story": "스토리 다운로드",
            "profile": "프로필 다운로드",
            "facebook": "페이스북 영상 다운로드",
            "x": "X(트위터) 영상 다운로드",
            "threads": "스레드 미디어 다운로드",
        }
        for mode_id, expected_title in expect_titles.items():
            page.locator(f'.mode-tab[data-mode="{mode_id}"]').click()
            title_now = page.inner_text("#hero-title")
            check(f"탭 {mode_id} → '{expected_title}'", title_now == expected_title, title_now)
            check(f"탭 {mode_id} → aria-pressed·hash",
                  page.get_attribute(f'.mode-tab[data-mode="{mode_id}"]', "aria-pressed") == "true"
                  and page.evaluate("location.hash") == "#" + mode_id)
        page.locator('.mode-tab[data-mode="story"]').click()
        check("문서 제목도 모드에 맞게 변경", page.title() == "스토리 다운로드 — FastSave", page.title())

        # ── 푸터 도구 링크 → 즉시 전환 ───────────────────────────────────
        section("[4] 푸터 도구 링크 클릭 → 모드 즉시 전환 + 맨 위로")
        page.locator('.site-footer .footer-link[data-mode="audio"]').click()
        page.wait_for_function("document.getElementById('hero-title').textContent === '오디오(MP3) 추출'")
        check("푸터 '오디오(MP3) 추출' → 제목 전환", page.inner_text("#hero-title") == "오디오(MP3) 추출")
        check("푸터 클릭 → 맨 위로 스크롤", page.evaluate("window.scrollY") == 0, str(page.evaluate("window.scrollY")))
        check("푸터 클릭 → hash #audio", page.evaluate("location.hash") == "#audio")
        page.locator('.mode-tab[data-mode="reels"]').click()
        page.wait_for_function("document.getElementById('hero-title').textContent === '인스타그램 릴스 다운로드'")
        check("릴스 탭 복귀", page.inner_text("#hero-title") == "인스타그램 릴스 다운로드")

        # ── 자동 제출: 캡션 + 인스타 릴스 URL ──────────────────────────────
        section("[5] 캡션 섞인 텍스트 붙여넣기 → URL 자동 추출 + 자동 제출 (Instagram Reels)")
        paste(page, "오늘 본 릴스 https://www.instagram.com/reel/ABC123/?igsh=xyz 너무 웃김")
        page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        check("결과 카드 표시", page.locator("#result-card").count() == 1)
        check("플랫폼 = Instagram", clean_text(page, "#result-card .platform-badge") == "Instagram",
              clean_text(page, "#result-card .platform-badge"))
        check("콘텐츠 유형 = Reels", clean_text(page, "#result-card .type-badge") == "Reels",
              clean_text(page, "#result-card .type-badge"))
        canonical = page.inner_text("#result-card .canonical-url")
        check("정규 URL 추출 (쿼리 제거)", canonical == "https://www.instagram.com/reel/ABC123/", canonical)
        check("선택 포맷 MP4", clean_text(page, "#result-card .fmt-chip.is-active") == "MP4",
              clean_text(page, "#result-card .fmt-chip.is-active"))
        notice_title = clean_text(page, "#result-card .notice-title")
        check("백엔드 미연결 안내 배지", "실시간 미디어 추출 백엔드가 아직 연결되지 않았습니다" in notice_title, notice_title)
        check("미연결 안내 설명 문구", "추출 서버" in clean_text(page, "#result-card .notice-desc"))
        check("입력창 자동 비우기", page.input_value("#url-input") == "", repr(page.input_value("#url-input")))
        check("입력창 빨간 테두리 아님",
              "is-invalid" not in page.get_attribute("#input-shell", "class")
              and page.get_attribute("#url-input", "aria-invalid") == "false")

        copy_btn = page.locator('#result-card [data-action="copy"]')
        open_link = page.locator('#result-card [data-action="open"]')
        guide_btn = page.locator('#result-card [data-action="guide"]')
        check("① 정규 URL 복사 버튼", copy_btn.count() == 1 and "정규 URL 복사" in copy_btn.inner_text())
        check("② 원본 게시물 새 탭 열기 링크", open_link.count() == 1, str(open_link.count()))
        check("② href = 정규 URL", open_link.get_attribute("href") == canonical, str(open_link.get_attribute("href")))
        check("② target=_blank", open_link.get_attribute("target") == "_blank")
        rel_attr = open_link.get_attribute("rel") or ""
        check("② rel=noopener noreferrer", "noopener" in rel_attr and "noreferrer" in rel_attr, rel_attr)
        check("③ 연동 방법 보기 버튼", guide_btn.count() == 1 and "연동 방법 보기" in guide_btn.inner_text())
        check("결과 카드 footnote 포맷 표기", "MP4" in clean_text(page, "#result-card .result-footnote"),
              clean_text(page, "#result-card .result-footnote"))

        # ── 정규 URL 복사 ────────────────────────────────────────────────
        section("[6] 정규 URL 복사 버튼")
        copy_btn.click()
        page.wait_for_selector("#toast.is-show", timeout=3000)
        check("토스트 문구", page.inner_text("#toast") == "정규 URL을 복사했어요", page.inner_text("#toast"))
        clip = page.evaluate("navigator.clipboard.readText()")
        check("클립보드에 정규 URL", clip == "https://www.instagram.com/reel/ABC123/", clip)

        # ── 연동 방법 보기 모달 ───────────────────────────────────────────
        section("[7] 결과 카드 '연동 방법 보기' 모달")
        guide_btn.click()
        page.wait_for_selector("#modal-backdrop:not([hidden])", timeout=3000)
        modal_text = page.inner_text("#modal-backdrop")
        check("모달 열림 · 제목", "문제 신고 · 연동 가이드" in modal_text)
        check("모달: UPSTREAM_RESOLVER_URL 안내", "UPSTREAM_RESOLVER_URL" in modal_text)
        check("모달: /api/resolve 스펙", "/api/resolve" in modal_text and "not_configured" in modal_text)
        check("모달: guide 섹션으로 스크롤",
              page.evaluate("document.querySelector('.modal-body').scrollTop") > 0,
              str(page.evaluate("document.querySelector('.modal-body').scrollTop")))
        readme_link = page.locator('#modal-guide a[href*="README"], #modal-guide a[href*="#api"]').first
        check("모달: README 스펙 링크", readme_link.get_attribute("href") == "https://github.com/Kind-KS/fastvideosave-clone#api",
              str(readme_link.get_attribute("href")))
        rel_m = readme_link.get_attribute("rel") or ""
        check("모달: 외부 링크 rel=noopener noreferrer", "noopener" in rel_m and "noreferrer" in rel_m, rel_m)
        page.keyboard.press("Escape")
        page.wait_for_selector("#modal-backdrop[hidden]", state="attached", timeout=3000)
        check("Escape 로 모달 닫힘", page.locator("#modal-backdrop").is_hidden())

        # ── 다른 플랫폼·모드별 포맷 ─────────────────────────────────────────
        section("[8] 플랫폼별 파싱 + 모드별 선택 포맷 (X / Facebook / Threads / Story / Profile / Post)")

        clear_with_tab(page, "reels")
        page.locator('.mode-tab[data-mode="audio"]').click()
        paste(page, "X 영상 https://x.com/someuser/status/1234567890/video/1?s=20 이거 봐")
        page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        check("X: 플랫폼 X", clean_text(page, "#result-card .platform-badge") == "X", clean_text(page, "#result-card .platform-badge"))
        check("X: 유형 Video (/video/1)", clean_text(page, "#result-card .type-badge") == "Video", clean_text(page, "#result-card .type-badge"))
        check("X: 정규 URL", page.inner_text("#result-card .canonical-url") == "https://x.com/someuser/status/1234567890",
              page.inner_text("#result-card .canonical-url"))
        check("오디오 모드 → 선택 포맷 MP3", clean_text(page, "#result-card .fmt-chip.is-active") == "MP3",
              clean_text(page, "#result-card .fmt-chip.is-active"))

        page.locator('.mode-tab[data-mode="photo"]').click()
        paste(page, "페이스북 https://www.facebook.com/watch/?v=1234567890 좀 봐")
        page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        check("Facebook: 플랫폼 Facebook", clean_text(page, "#result-card .platform-badge") == "Facebook", clean_text(page, "#result-card .platform-badge"))
        check("Facebook: 유형 Video", clean_text(page, "#result-card .type-badge") == "Video", clean_text(page, "#result-card .type-badge"))
        check("Facebook: 정규 URL", page.inner_text("#result-card .canonical-url") == "https://www.facebook.com/watch/?v=1234567890",
              page.inner_text("#result-card .canonical-url"))
        check("사진 모드 → 선택 포맷 JPG", clean_text(page, "#result-card .fmt-chip.is-active") == "JPG",
              clean_text(page, "#result-card .fmt-chip.is-active"))

        page.locator('.mode-tab[data-mode="threads"]').click()
        paste(page, "스레드에서 봤어요 https://www.threads.net/@daily.dev/post/ABC123?xmt=abc")
        page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        check("Threads: 플랫폼 Threads", clean_text(page, "#result-card .platform-badge") == "Threads", clean_text(page, "#result-card .platform-badge"))
        check("Threads: 유형 Post", clean_text(page, "#result-card .type-badge") == "Post", clean_text(page, "#result-card .type-badge"))
        check("Threads: 정규 URL", page.inner_text("#result-card .canonical-url") == "https://www.threads.net/@daily.dev/post/ABC123",
              page.inner_text("#result-card .canonical-url"))

        page.locator('.mode-tab[data-mode="story"]').click()
        paste(page, "https://www.instagram.com/stories/creator.name/1234567890123456789/?igsh=xx")
        page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        check("Story: 유형 Story", clean_text(page, "#result-card .type-badge") == "Story", clean_text(page, "#result-card .type-badge"))
        check("Story: 정규 URL", page.inner_text("#result-card .canonical-url") == "https://www.instagram.com/stories/creator.name/1234567890123456789/",
              page.inner_text("#result-card .canonical-url"))

        page.locator('.mode-tab[data-mode="profile"]').click()
        paste(page, "https://www.instagram.com/creator.name/")
        page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        check("Profile: 유형 Profile", clean_text(page, "#result-card .type-badge") == "Profile", clean_text(page, "#result-card .type-badge"))
        check("Profile: 정규 URL", page.inner_text("#result-card .canonical-url") == "https://www.instagram.com/creator.name/",
              page.inner_text("#result-card .canonical-url"))

        page.locator('.mode-tab[data-mode="facebook"]').click()
        paste(page, "https://fb.watch/abc123/ 짧은 링크")
        page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        check("fb.watch: 플랫폼 Facebook", clean_text(page, "#result-card .platform-badge") == "Facebook")
        check("fb.watch: 정규 URL", page.inner_text("#result-card .canonical-url") == "https://fb.watch/abc123/",
              page.inner_text("#result-card .canonical-url"))

        page.locator('.mode-tab[data-mode="video"]').click()
        paste(page, "https://www.instagram.com/p/POSTCODE1/?utm_source=ig_web")
        page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        check("IG 게시물: 유형 Post", clean_text(page, "#result-card .type-badge") == "Post", clean_text(page, "#result-card .type-badge"))
        check("IG 게시물: 정규 URL", page.inner_text("#result-card .canonical-url") == "https://www.instagram.com/p/POSTCODE1/",
              page.inner_text("#result-card .canonical-url"))

        # ── 실제 Ctrl+V 자동 제출 ─────────────────────────────────────────
        section("[9] 실제 키보드 Ctrl+V 붙여넣기 → 자동 제출")
        page.locator('.mode-tab[data-mode="reels"]').click()
        page.evaluate("navigator.clipboard.writeText('https://www.instagram.com/reel/CLIPROOM1/?igsh=zz 캡션')")
        page.locator("#url-input").focus()
        page.keyboard.press("Control+V")
        try:
            page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=4000)
            check("Ctrl+V → 자동 제출 결과 카드", True)
            check("Ctrl+V → 정규 URL",
                  page.inner_text("#result-card .canonical-url") == "https://www.instagram.com/reel/CLIPROOM1/",
                  page.inner_text("#result-card .canonical-url"))
            check("Ctrl+V → 입력창 비움", page.input_value("#url-input") == "")
        except Exception as exc:  # noqa: BLE001
            check("Ctrl+V → 자동 제출 결과 카드", False, str(exc)[:120])
            check("Ctrl+V → 정규 URL", False, "결과 카드 없음")
            check("Ctrl+V → 입력창 비움", False, "결과 카드 없음")

        # ── 잘못된 입력 → 빨간 테두리 + 에러 ───────────────────────────────
        section("[10] 잘못된 입력 → 빨간 테두리 + 에러 문구 + 요청 차단")
        clear_with_tab(page, "reels")
        paste(page, "이건 그냥 글자예요 링크 아님")
        page.wait_for_selector("#input-error:not([hidden])", timeout=3000)
        err = page.inner_text("#input-error")
        check("빨간 테두리 클래스 is-invalid", "is-invalid" in page.get_attribute("#input-shell", "class"))
        page.wait_for_timeout(260)  # border-color 전환(0.15s) 끝난 뒤 색을 읽는다
        border = page.evaluate("getComputedStyle(document.getElementById('input-shell')).borderColor")
        check("테두리 색 빨강 (#dc2626)", border == "rgb(220, 38, 38)", border)
        check("에러 문구 표시", "링크를 찾지 못했어요" in err, err)
        check("aria-invalid=true", page.get_attribute("#url-input", "aria-invalid") == "true")
        check("요청 차단: 결과 카드 없음", page.locator("#result-card").count() == 0)
        check("입력값은 유지", page.input_value("#url-input") == "이건 그냥 글자예요 링크 아님")

        page.fill("#url-input", "a")
        check("다시 입력하면 에러 해제",
              page.locator("#input-error").is_hidden()
              and "is-invalid" not in page.get_attribute("#input-shell", "class"))

        paste(page, "javascript:alert(1)")
        page.wait_for_selector("#input-error:not([hidden])", timeout=3000)
        check("javascript: → 차단", "is-invalid" in page.get_attribute("#input-shell", "class")
              and page.locator("#result-card").count() == 0)
        check("javascript: → 대화상자 없음", len(dialogs) == 0, str(dialogs))

        page.fill("#url-input", "")
        paste(page, "https://evil.example.com/reel/ABC123/")
        page.wait_for_selector("#input-error:not([hidden])", timeout=3000)
        err = page.inner_text("#input-error")
        check("허용 외 도메인 → 에러", "지원하지 않는 주소" in err, err)
        check("허용 외 도메인 → 카드 없음", page.locator("#result-card").count() == 0)

        page.fill("#url-input", "")
        paste(page, "https://www.instagram.com/explore/tags/seoul/")
        page.wait_for_selector("#input-error:not([hidden])", timeout=3000)
        err = page.inner_text("#input-error")
        check("지원 도메인·미지원 경로 → 에러", "게시물·릴스·스토리·프로필 주소가 아니에요" in err, err)

        # ── XSS 페이로드 ─────────────────────────────────────────────────
        section("[11] XSS 페이로드 차단")
        page.fill("#url-input", "")
        xss_caption = '<script>window.__xss=1</script> <img src=x onerror="window.__xss=2"> https://www.instagram.com/reel/XSSCODE9/ <script>alert(window.__xss)</script>'
        paste(page, xss_caption)
        page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        check("XSS 캡션에서도 정규 URL만 추출",
              page.inner_text("#result-card .canonical-url") == "https://www.instagram.com/reel/XSSCODE9/",
              page.inner_text("#result-card .canonical-url"))
        check("window.__xss 미실행", page.evaluate("typeof window.__xss") == "undefined", str(page.evaluate("typeof window.__xss")))
        card_html = page.inner_html("#result-card")
        check("카드 innerHTML에 <script> 없음", "<script" not in card_html.lower())
        check("카드 innerHTML에 onerror 속성 없음", "onerror" not in card_html.lower())
        check("XSS 대화상자 없음", len(dialogs) == 0, str(dialogs))

        clear_with_tab(page, "reels")
        paste(page, "https://www.instagram.com/reel/<script>alert(1)</script>/")
        page.wait_for_selector("#input-error:not([hidden])", timeout=3000)
        check("경로 속 <script> → 링크 거절", page.locator("#result-card").count() == 0
              and "is-invalid" in page.get_attribute("#input-shell", "class"))
        check("경로 XSS 대화상자 없음", len(dialogs) == 0, str(dialogs))

        page.fill("#url-input", "")
        paste(page, 'https://x.com/someuser/status/1234567890/" onclick="alert(1)')
        page.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        check("따옴표 주입 → 정규 URL만",
              page.inner_text("#result-card .canonical-url") == "https://x.com/someuser/status/1234567890",
              page.inner_text("#result-card .canonical-url"))
        card_html = page.inner_html("#result-card")
        check("카드에 onclick 속성 없음", "onclick" not in card_html.lower())
        href = page.locator('#result-card [data-action="open"]').get_attribute("href")
        check("열기 링크는 https 정규 URL", href == "https://x.com/someuser/status/1234567890", str(href))
        check("주입 대화상자 없음", len(dialogs) == 0, str(dialogs))

        # ── FAQ 아코디언 ──────────────────────────────────────────────────
        section("[12] FAQ 아코디언 열기/닫기")
        q1 = page.locator("#faq-q1")
        a1 = page.locator("#faq-a1")
        check("FAQ 초기 닫힘", q1.get_attribute("aria-expanded") == "false" and a1.is_hidden())
        q1.click()
        check("FAQ 열기", q1.get_attribute("aria-expanded") == "true" and a1.is_visible())
        check("FAQ 답변 문구", "무료예요" in a1.inner_text(), a1.inner_text()[:40])
        q1.click()
        check("FAQ 닫기", q1.get_attribute("aria-expanded") == "false" and a1.is_hidden())
        page.locator("#faq-q2").click()
        check("FAQ 2번 열기", page.locator("#faq-q2").get_attribute("aria-expanded") == "true" and page.locator("#faq-a2").is_visible())
        page.locator("#faq-q3").click()
        check("FAQ 아코디언: 다른 항목은 닫힘",
              page.locator("#faq-q2").get_attribute("aria-expanded") == "false" and page.locator("#faq-a2").is_hidden()
              and page.locator("#faq-q3").get_attribute("aria-expanded") == "true")
        page.locator("#faq-q3").click()
        check("FAQ 모두 닫힘", page.locator("#faq-a3").is_hidden())

        # ── 모달 (문제 신고 · 연동 가이드) ─────────────────────────────────
        section("[13] 문제 신고 · 연동 가이드 모달")
        page.evaluate("window.scrollTo(0, 0)")
        page.locator("#report-link").click()
        page.wait_for_selector("#modal-backdrop:not([hidden])", timeout=3000)
        check("모달 열림 + 포커스 이동", page.locator("#modal-close").evaluate("el => document.activeElement === el"))
        mt = page.inner_text("#modal-backdrop")
        check("모달: 문제 신고 섹션", "문제 신고" in mt and "개인정보는 절대 적지 마세요" in mt)
        issues_href = page.locator('#modal-report a').get_attribute("href")
        check("모달: GitHub Issues 링크", issues_href == "https://github.com/Kind-KS/fastvideosave-clone/issues/new", str(issues_href))
        check("모달: body 스크롤 잠금", "modal-open" in page.get_attribute("body", "class"))
        page.locator("#modal-close").click()
        check("닫기 버튼 → 모달 닫힘", page.locator("#modal-backdrop").is_hidden())
        page.locator("#report-link").click()
        page.wait_for_selector("#modal-backdrop:not([hidden])", timeout=3000)
        page.mouse.click(5, 5)
        check("배경 클릭 → 모달 닫힘", page.locator("#modal-backdrop").is_hidden())
        page.locator("#report-link").click()
        page.wait_for_selector("#modal-backdrop:not([hidden])", timeout=3000)
        page.keyboard.press("Escape")
        check("Escape → 모달 닫힘", page.locator("#modal-backdrop").is_hidden())

        # ── 권리·라이선스·푸터 고지 ───────────────────────────────────────
        section("[14] 권리·라이선스·비제휴 표기")
        footer_text = page.inner_text(".site-footer")
        check("푸터: 비제휴 고지", "제휴하거나 후원받지 않은" in footer_text)
        check("푸터: UI 참고·무복제 고지", "fastvideosave.net" in footer_text and "가져오지 않았어요" in footer_text)
        check("푸터: MIT 라이선스 표기", "MIT" in footer_text)
        check("푸터: Pretendard OFL 표기", "Pretendard" in footer_text and "OFL" in footer_text)
        rights_text = page.inner_text("#rights")
        check("권리 안내 섹션", "저작권은 원작자" in rights_text and "상업적 이용" in rights_text)
        check("푸터 도구 링크 9개", page.locator(".site-footer .footer-link[data-mode]").count() == 9,
              str(page.locator(".site-footer .footer-link[data-mode]").count()))
        anchors = page.evaluate("Array.from(document.querySelectorAll('a[target=\"_blank\"]')).map(a => ({href: a.getAttribute('href') || '', rel: a.getAttribute('rel') || ''}))")
        check("새 탭 링크 전부 rel=noopener noreferrer",
              all("noopener" in x["rel"] and "noreferrer" in x["rel"] for x in anchors), str(len(anchors)))
        check("새 탭 링크 전부 https",
              all(x["href"].startswith("https://") for x in anchors), str([x["href"] for x in anchors if not x["href"].startswith("https://")]))

        # ── 알 수 없는 해시 → 기본 릴스 ───────────────────────────────────
        section("[15] 해시 라우팅")
        page.goto(BASE_A + "#nope", wait_until="networkidle")
        check("알 수 없는 해시 → 릴스 모드", page.inner_text("#hero-title") == "인스타그램 릴스 다운로드",
              page.inner_text("#hero-title"))
        page.goto(BASE_A + "#x", wait_until="networkidle")
        check("#x 딥링크 → X 모드", page.inner_text("#hero-title") == "X(트위터) 영상 다운로드", page.inner_text("#hero-title"))
        check("#x 딥링크 → 탭 활성", page.get_attribute('.mode-tab[data-mode="x"]', "aria-pressed") == "true")

        # ── 콘솔 에러 ─────────────────────────────────────────────────────
        section("[16] 콘솔 에러·페이지 예외")
        check("콘솔 에러 0건", len(errors_a) == 0, "; ".join(errors_a[:3]))
        check("페이지 예외 0건", len(page_errors_a) == 0, "; ".join(page_errors_a[:3]))

        # 결과 카드 모양 확인용 (재사용)
        page.goto(BASE_A, wait_until="networkidle")
        ctx.close()

        # ── 스크린샷: 데스크톱 ─────────────────────────────────────────────
        section("[17] 스크린샷 저장 (데스크톱 1280×800 · 모바일 390×844)")
        ctx_d = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1, locale="ko-KR")
        ctx_d.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE_A)
        pg_d = ctx_d.new_page()
        pg_d.goto(BASE_A, wait_until="networkidle")
        pg_d.wait_for_timeout(400)
        check("데스크톱 가로 넘침 없음", pg_d.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
              str(pg_d.evaluate("document.documentElement.scrollWidth")))
        shot_desktop = os.path.join(DOWNLOADS, "fastvideosave_clone_desktop.png")
        pg_d.screenshot(path=shot_desktop)
        shot_desktop_full = os.path.join(DOWNLOADS, "fastvideosave_clone_desktop_full.png")
        pg_d.screenshot(path=shot_desktop_full, full_page=True)
        check("데스크톱 스크린샷 저장", os.path.isfile(shot_desktop) and os.path.getsize(shot_desktop) > 10000, shot_desktop)

        paste(pg_d, "오늘 본 릴스 https://www.instagram.com/reel/ABC123/?igsh=xyz 너무 웃김")
        pg_d.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        pg_d.wait_for_timeout(400)
        shot_result = os.path.join(DOWNLOADS, "fastvideosave_clone_result.png")
        pg_d.screenshot(path=shot_result)
        check("결과 카드 스크린샷 저장", os.path.isfile(shot_result) and os.path.getsize(shot_result) > 10000, shot_result)
        ctx_d.close()

        # ── 스크린샷: 모바일 ────────────────────────────────────────────────
        ctx_m = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2,
                                    is_mobile=True, has_touch=True, locale="ko-KR")
        ctx_m.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE_A)
        pg_m = ctx_m.new_page()
        errs_m = []
        pg_m.on("console", lambda m: errs_m.append(m.text) if m.type == "error" else None)
        pg_m.on("pageerror", lambda e: errs_m.append("pageerror: " + str(e)))
        pg_m.goto(BASE_A, wait_until="networkidle")
        pg_m.wait_for_timeout(400)
        check("모바일 가로 넘침 없음", pg_m.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
              f"{pg_m.evaluate('document.documentElement.scrollWidth')} / {pg_m.evaluate('window.innerWidth')}")
        check("모바일 h1 28px", pg_m.evaluate("getComputedStyle(document.getElementById('hero-title')).fontSize") == "28px",
              pg_m.evaluate("getComputedStyle(document.getElementById('hero-title')).fontSize"))
        check("모바일 붙여넣기 버튼 축약 라벨", " ".join(pg_m.locator("#paste-btn").inner_text().split()) == "붙여넣기",
              " ".join(pg_m.locator("#paste-btn").inner_text().split()))
        check("모바일 툴 버튼 3개 보임", pg_m.locator(".header-tools .tool-btn").count() == 3
              and pg_m.locator(".header-tools .tool-btn").first.is_visible())
        check("모바일 결과 카드 없음(깨끗한 상태)", pg_m.locator("#result-card").count() == 0)
        shot_mobile = os.path.join(DOWNLOADS, "fastvideosave_clone_mobile.png")
        pg_m.screenshot(path=shot_mobile)
        shot_mobile_full = os.path.join(DOWNLOADS, "fastvideosave_clone_mobile_full.png")
        pg_m.screenshot(path=shot_mobile_full, full_page=True)
        check("모바일 스크린샷 저장", os.path.isfile(shot_mobile) and os.path.getsize(shot_mobile) > 10000, shot_mobile)

        paste(pg_m, "오늘 본 릴스 https://www.instagram.com/reel/ABC123/?igsh=xyz 너무 웃김")
        pg_m.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        pg_m.wait_for_timeout(300)
        check("모바일: 결과 카드 후 가로 넘침 없음",
              pg_m.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"),
              str(pg_m.evaluate("document.documentElement.scrollWidth")))
        shot_mobile_result = os.path.join(DOWNLOADS, "fastvideosave_clone_mobile_result.png")
        pg_m.screenshot(path=shot_mobile_result)
        check("모바일 콘솔 에러 0건", len(errs_m) == 0, "; ".join(errs_m[:3]))
        ctx_m.close()

        # ── 다크 모드 ─────────────────────────────────────────────────────
        section("[18] 다크 모드 대응")
        ctx_k = browser.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1,
                                    locale="ko-KR", color_scheme="dark")
        pg_k = ctx_k.new_page()
        pg_k.goto(BASE_A, wait_until="networkidle")
        bg_dark = pg_k.evaluate("getComputedStyle(document.body).backgroundColor")
        check("시스템 다크 모드 → 어두운 배경", bg_dark == "rgb(11, 18, 32)", bg_dark)
        h1_dark = pg_k.evaluate("getComputedStyle(document.getElementById('hero-title')).color")
        check("다크 모드 → 밝은 텍스트", h1_dark == "rgb(226, 232, 240)", h1_dark)
        shot_dark = os.path.join(DOWNLOADS, "fastvideosave_clone_dark.png")
        pg_k.screenshot(path=shot_dark)
        pg_k.locator("#theme-toggle").click()
        pg_k.wait_for_function("document.documentElement.getAttribute('data-theme') === 'light'")
        bg_light = pg_k.evaluate("getComputedStyle(document.body).backgroundColor")
        check("테마 토글 → 라이트 모드", bg_light == "rgb(248, 250, 252)", bg_light)
        check("테마 토글 → 저장", pg_k.evaluate("localStorage.getItem('fastsave-theme')") == "light")
        check("테마 토글 버튼 라벨", pg_k.inner_text("#theme-toggle") == "다크 모드로 보기", pg_k.inner_text("#theme-toggle"))
        ctx_k.close()

        # ── 연결된 백엔드 (모의 서버 B) ────────────────────────────────────
        section("[19] 백엔드 연결 상태 (모의 /api/resolve)")
        ctx_b = browser.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=1, locale="ko-KR")
        ctx_b.grant_permissions(["clipboard-read", "clipboard-write"], origin=BASE_B)
        pg_b = ctx_b.new_page()
        errs_b, pg_errs_b = [], []
        pg_b.on("console", lambda m: errs_b.append(m.text) if m.type == "error" else None)
        pg_b.on("pageerror", lambda e: pg_errs_b.append(str(e)))
        pg_b.goto(BASE_B, wait_until="networkidle")
        check("모의 설정 적용: DOWNLOADER_API_URL=/api/resolve",
              pg_b.evaluate("window.FASTSAVE_CONFIG.DOWNLOADER_API_URL") == "/api/resolve",
              str(pg_b.evaluate("window.FASTSAVE_CONFIG.DOWNLOADER_API_URL")))

        paste(pg_b, "릴스 https://www.instagram.com/reel/READY123/?igsh=x 캡션")
        pg_b.wait_for_selector('#result-card[data-state="ready"]', timeout=6000)
        check("연결 상태: 결과 카드 ready", True)
        check("연결 상태: 안내 문구", "저장할 파일을 찾았어요" in clean_text(pg_b, "#result-card .notice-title"),
              clean_text(pg_b, "#result-card .notice-title"))
        items = pg_b.locator("#result-card .media-item")
        check("media 목록: 위험한 javascript: URL 제외 → 2건", items.count() == 2, str(items.count()))
        first_link = pg_b.locator('#result-card .media-item a').first
        check("저장 링크 href https", first_link.get_attribute("href") == "https://cdn.example.com/media/video.mp4",
              str(first_link.get_attribute("href")))
        check("저장 링크 target=_blank", first_link.get_attribute("target") == "_blank")
        rel_b = first_link.get_attribute("rel") or ""
        check("저장 링크 rel=noopener noreferrer", "noopener" in rel_b and "noreferrer" in rel_b, rel_b)
        check("저장 링크 라벨", "저장" in first_link.inner_text())
        check("연결 상태: 입력창 비움", pg_b.input_value("#url-input") == "")
        check("모의 서버가 요청 수신", len(httpd_b.requests) >= 1, str(len(httpd_b.requests)))
        if httpd_b.requests:
            last_req = httpd_b.requests[-1]
            check("요청 본문: 정규 URL + mode",
                  last_req.get("url") == "https://www.instagram.com/reel/READY123/" and last_req.get("mode") == "reels",
                  str(last_req))

        # 503 not_configured 매핑
        req_before = len(httpd_b.requests)
        paste(pg_b, "https://www.instagram.com/reel/NOTCONF1/")
        pg_b.wait_for_selector('#result-card[data-state="not-configured"]', timeout=6000)
        check("503 not_configured → 미연결 카드", "실시간 미디어 추출 백엔드가 아직 연결되지 않았습니다" in clean_text(pg_b, "#result-card .notice-title"))
        check("503 요청 수신", len(httpd_b.requests) == req_before + 1, str(len(httpd_b.requests)))

        # 502 upstream_error → 오류 카드 + 다시 시도 + 입력값 유지
        pg_b.fill("#url-input", "")
        paste(pg_b, "https://www.instagram.com/reel/FAILME12/")
        pg_b.wait_for_selector('#result-card[data-state="error"]', timeout=6000)
        check("502 → 오류 카드", "파일을 꺼내 오지 못했어요" in clean_text(pg_b, "#result-card .notice-title"))
        check("502 → 입력값 유지", "FAILME12" in pg_b.input_value("#url-input"), pg_b.input_value("#url-input"))
        req_before = len(httpd_b.requests)
        pg_b.locator('#result-card [data-action="retry"]').click()
        pg_b.wait_for_function(f"document.querySelectorAll('#result-card').length === 1")
        pg_b.wait_for_selector('#result-card[data-state="error"]', timeout=6000)
        check("다시 시도 → 요청 재전송", len(httpd_b.requests) == req_before + 1, str(len(httpd_b.requests)))

        non_net_b = [e for e in errs_b if "Failed to load resource" not in e]
        check("모의 백엔드: 네트워크 로그 외 콘솔 에러 0건", len(non_net_b) == 0, "; ".join(non_net_b[:3]))
        check("모의 백엔드: 페이지 예외 0건", len(pg_errs_b) == 0, "; ".join(pg_errs_b[:3]))
        ctx_b.close()

        browser.close()

    httpd_a.shutdown()
    httpd_b.shutdown()

    passed = sum(1 for ok, _, _ in results if ok)
    total = len(results)
    print("\n" + "=" * 60)
    print(f"검증 결과: {passed}/{total} 통과")
    failed = [(n, d) for ok, n, d in results if not ok]
    if failed:
        print("실패 항목:")
        for n, d in failed:
            print(f"  - {n}" + (f" ({d})" if d else ""))
    return 0 if not failed else 1


if __name__ == "__main__":
    sys.exit(main())
