# FastSave — 광고 없는 미디어 링크 도구

`fastvideosave.net`의 화면 구성과 입력 UX를 벤치마킹해 **광고를 모두 걷어내고 새로 만든** 정적 웹앱입니다.
링크를 붙여넣으면 바로 링크를 분석해 플랫폼·콘텐츠 유형·정규 주소를 보여 주고, 추출 백엔드를 연결하면 형식별 저장 버튼(MP4 · JPG · MP3)이 나타납니다.

- **Vercel (프로덕션)**: https://fastvideosave-clone-pi.vercel.app
- **GitHub Pages (미러)**: https://kind-ks.github.io/fastvideosave-clone/
- **저장소**: https://github.com/Kind-KS/fastvideosave-clone
- **라이선스**: [MIT](./LICENSE) · 서드파티 고지: [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md)

> ℹ️ `fastvideosave-clone.vercel.app` 도메인은 다른 Vercel 계정이 이미 쓰고 있어서, 첫 배포 때 Vercel이 **`fastvideosave-clone-pi.vercel.app`**을 배정했습니다. (`api/resolve.js`의 CORS 허용 목록은 두 주소와 `fastvideosave-clone*.vercel.app` 패턴을 모두 받습니다.)

> ⚠️ **비제휴 고지**
> FastSave는 Instagram, Threads, Facebook(이상 Meta Platforms, Inc.), X(트위터, X Corp.)와 제휴하거나 후원받지 않은 독립 프로젝트입니다.
> `fastvideosave.net`은 UI/UX 참고 대상일 뿐이며, 코드·이미지·문구·로고·도메인 이름을 가져오지 않았습니다.
> 모든 상표는 각 소유자의 재산입니다.
>
> 게시물의 저작권은 원작자에게 있습니다. 본인 콘텐츠이거나 원작자의 허락을 받은 경우에만 개인적인 감상·소장 용도로 써 주세요. 상업적 이용·재배포는 원작자에게 따로 허락을 받아야 합니다.

---

## 지금 동작하는 범위

| 항목 | 상태 |
| --- | --- |
| 링크 붙여넣기 자동 제출 · 캡션 속 URL 자동 추출 · 잘못된 링크 빨간 테두리 · 입력창 자동 비우기 | ✅ 동작 |
| 모드 9종 전환(헤더 원형 아이콘 3개 · 모드 탭 · 푸터 도구 링크), 해시 딥링크(`#audio` 등) | ✅ 동작 |
| 플랫폼(Instagram / Threads / Facebook / X) · 유형(Reels / Post / Story / Profile / Video / Photo) · 정규 주소 파싱 | ✅ 동작 |
| 정규 URL 복사 · 원본 게시물 새 탭 열기 · 문제 신고/연동 가이드 모달 · FAQ 아코디언 · 다크 모드 | ✅ 동작 |
| 실제 미디어 파일 추출(저장 버튼) | ⏳ **백엔드 미연결** — 결과 카드에 안내 배지와 연동 방법을 표시 |

실시간 추출 백엔드는 `api/resolve.js`(Vercel Serverless Function)에 템플릿으로 들어 있습니다. Vercel 환경변수 `UPSTREAM_RESOLVER_URL`을 설정하고 `config.js`의 `DOWNLOADER_API_URL`을 `/api/resolve`로 바꾸면 바로 연결됩니다. → [API (백엔드 연동)](#api)

---

## 화면과 동작

### 모드 9종

| 모드 | 해시 | 제목 | 기본 포맷 |
| --- | --- | --- | --- |
| 릴스 | `#reels` (기본) | 인스타그램 릴스 다운로드 | MP4 |
| 영상 | `#video` | 영상 다운로드 | MP4 |
| 사진 | `#photo` | 사진 다운로드 | JPG |
| 오디오 | `#audio` | 오디오(MP3) 추출 | MP3 |
| 스토리 | `#story` | 스토리 다운로드 | MP4 |
| 프로필 | `#profile` | 프로필 다운로드 | JPG |
| 페이스북 | `#facebook` | 페이스북 영상 다운로드 | MP4 |
| X | `#x` | X(트위터) 영상 다운로드 | MP4 |
| 스레드 | `#threads` | 스레드 미디어 다운로드 | MP4 |

- 헤더 오른쪽의 원형 아이콘 버튼 3개(영상 · 오디오 · 사진)와 모드 탭, 푸터 도구 링크가 모두 같은 모드 상태를 공유합니다. 푸터 링크를 누르면 맨 위로 올라가면서 모드가 바뀝니다.
- 모드를 바꾸면 이전 결과 카드와 오류 표시는 지워집니다.

### 자동 제출 (Auto-submit)

1. 입력창에 링크를 **붙여넣는(paste) 순간** `paste` 이벤트에서 링크를 뽑아 검증하고 바로 조회를 시작합니다. 버튼을 한 번 더 누를 필요가 없습니다.
2. 캡션이나 메시지를 통째로 붙여넣어도 **첫 번째 `https://…` 주소만** 골라냅니다.
   예: `오늘 본 릴스 https://www.instagram.com/reel/ABC123/?igsh=xyz 너무 웃김` → `https://www.instagram.com/reel/ABC123/`
3. 주소가 아니거나 지원하지 않는 링크면 입력창이 빨간 테두리(`#dc2626`)로 바뀌고 에러 문구를 띄우며 **요청을 보내지 않습니다**.
4. 결과 카드가 뜨면(연결 상태든 미연결 상태든) **입력창을 자동으로 비웁니다**.
5. `붙여넣기 · 자동제출` 버튼은 클립보드 API(`navigator.clipboard.readText()`)로 읽어 같은 흐름을 탑니다. 브라우저가 클립보드를 막으면 직접 붙여넣으라는 안내만 보여 줍니다.

### 결과 카드

- 항상 표시: 플랫폼 배지, 콘텐츠 유형 배지, 선택 포맷 칩(MP4 / JPG / MP3 중 현재 모드), 정규 주소.
- `DOWNLOADER_API_URL`이 비어 있으면 **"실시간 미디어 추출 백엔드가 아직 연결되지 않았습니다"** 안내 배지와 함께 ① **정규 URL 복사** ② **원본 게시물 새 탭 열기** ③ **연동 방법 보기** 버튼을 보여 줍니다.
- 백엔드가 연결되어 `media[]`가 오면 파일별 **저장** 버튼을 표시합니다(`https` 공개 주소만 허용).

### 정규 주소 규칙(예)

| 입력 | 플랫폼 · 유형 | 정규 주소 |
| --- | --- | --- |
| `https://www.instagram.com/reel/ABC123/?igsh=xyz` | Instagram · Reels | `https://www.instagram.com/reel/ABC123/` |
| `https://www.instagram.com/p/POSTCODE1/` | Instagram · Post | `https://www.instagram.com/p/POSTCODE1/` |
| `https://www.instagram.com/stories/creator.name/1234567890123456789/` | Instagram · Story | 같은 주소 |
| `https://www.instagram.com/creator.name/` | Instagram · Profile | `https://www.instagram.com/creator.name/` |
| `https://www.threads.net/@daily.dev/post/ABC123?xmt=abc` | Threads · Post | `https://www.threads.net/@daily.dev/post/ABC123` |
| `https://www.facebook.com/watch/?v=1234567890` | Facebook · Video | 같은 주소 |
| `https://fb.watch/abc123/` | Facebook · Video | `https://fb.watch/abc123/` |
| `https://x.com/someuser/status/1234567890/video/1?s=20` | X · Video | `https://x.com/someuser/status/1234567890` |

지원 도메인: `instagram.com`, `threads.net`, `threads.com`, `facebook.com`, `fb.watch`, `x.com`, `twitter.com` (하위 도메인 포함).

---

## 파일 구조

```
index.html            화면 (헤더 · 히어로 · 입력창 · 결과 카드 마운트 · 안내 섹션 · FAQ · 푸터 · 모달)
styles.css            디자인 토큰(#f8fafc · #0f172a · #0891b2 · #e5e7eb) · 반응형(1280×800 / 390×844) · 다크 모드
app.js                모드 전환 · 자동 제출 · URL 추출/파싱 · 결과 카드 · 복사 · 모달 · FAQ · 테마
config.js             런타임 설정 (DOWNLOADER_API_URL)
api/resolve.js        Vercel Serverless Function — 추출 서버 프록시 스텁 (SSRF·허용 도메인·CORS 검증)
vercel.json           헤더(CSP · X-Frame-Options · nosniff · Referrer-Policy) · API no-store
favicon.svg           자체 제작 로고 아이콘
robots.txt
LICENSE               MIT
THIRD-PARTY-NOTICES.md  Pretendard(OFL 1.1) · 상표 · UI 참고 고지
tests/verify.py       Playwright 검증 (로컬 정적 서버 + 모의 백엔드)
tests/resolve.test.js api/resolve.js 단위 검증 (Node, 가짜 fetch)
```

외부 JavaScript 프레임워크·추적 스크립트·광고 스크립트는 없습니다. 서체 Pretendard만 jsDelivr CDN에서 불러오고(`@v1.3.9`), CDN이 막히면 시스템 산세리프로 대체됩니다.

---

<a id="api"></a>
## API (백엔드 연동)

실시간 추출을 붙이려면 아래 두 가지를 설정합니다.

1. **Vercel 환경변수**: `UPSTREAM_RESOLVER_URL` = 추출 서버의 공개 `https://` 주소
2. **`config.js`**: `DOWNLOADER_API_URL` = `'/api/resolve'` (또는 다른 추출 API의 전체 주소)

`api/resolve.js`는 `UPSTREAM_RESOLVER_URL`이 비어 있으면 안전하게 `503` + `not_configured` JSON만 돌려줍니다.

### 요청

```http
POST /api/resolve
Content-Type: application/json

{ "url": "https://www.instagram.com/reel/ABC123/", "mode": "reels" }
```

- `mode` ∈ `reels · video · photo · audio · story · profile · facebook · x · threads`
- 본문 최대 4096바이트, `url` 최대 2048자
- `OPTIONS`(CORS 프리플라이트) → `204`, 허용 Origin(`https://fastvideosave-clone-pi.vercel.app`, `https://fastvideosave-clone.vercel.app`, `https://kind-ks.github.io`, `https://fastvideosave-clone*.vercel.app`, 로컬호스트)에만 CORS 헤더

### 응답

**200 — 연결 상태** (추출 서버가 돌려준 `media[]`를 검증·정리해 전달)

```json
{
  "ok": true,
  "configured": true,
  "platform": "instagram",
  "type": "reels",
  "canonicalUrl": "https://www.instagram.com/reel/ABC123/",
  "media": [
    { "format": "mp4", "label": "MP4 · 원본 화질", "quality": "HD", "url": "https://cdn.example.com/v.mp4" },
    { "format": "mp3", "label": "MP3 오디오", "url": "https://cdn.example.com/a.mp3" }
  ]
}
```

**503 — 미설정** (`UPSTREAM_RESOLVER_URL` 없음)

```json
{ "ok": false, "error": "not_configured", "configured": false, "message": "실시간 미디어 추출 백엔드가 아직 연결되지 않았습니다. …" }
```

**그 밖의 오류**

| 상태 | `error` | 의미 |
| --- | --- | --- |
| 400 | `invalid_body` · `invalid_url` · `unsupported_host` · `invalid_mode` | 요청 형식·도메인·모드 검증 실패 |
| 405 | `method_not_allowed` | `POST`·`OPTIONS` 외 |
| 413 | `payload_too_large` | 본문 4096바이트 초과 |
| 500 | `misconfigured` | `UPSTREAM_RESOLVER_URL`이 공개 https 주소가 아님 |
| 502 | `upstream_unreachable` · `upstream_error` | 추출 서버 연결 실패(8초 타임아웃) 또는 잘못된 응답 |

### 업스트림 추출 서버 계약

`api/resolve.js`는 `UPSTREAM_RESOLVER_URL`로 `POST` 요청을 보냅니다.

```json
{ "url": "https://www.instagram.com/reel/ABC123/", "mode": "reels" }
```

추출 서버는 아래 형태의 JSON을 200으로 돌려주면 됩니다.

```json
{
  "ok": true,
  "platform": "instagram",
  "type": "reels",
  "canonicalUrl": "https://www.instagram.com/reel/ABC123/",
  "media": [
    { "format": "mp4", "label": "MP4 · 원본 화질", "quality": "HD", "url": "https://…/file.mp4" }
  ]
}
```

- `media[].format` ∈ `mp4 · jpg · jpeg · png · webp · mp3 · m4a` (그 밖의 값은 `mp4`로 정규화)
- `media[].url`은 https 공개 주소만 통과합니다. `javascript:` · `http:` · IP 리터럴 · localhost는 버려집니다.
- `media`는 최대 12건, `url`은 `https` 공개 주소만 받습니다.

### 보안 장치

- **허용 도메인**: 요청 `url`의 호스트가 `instagram.com · threads.net · threads.com · facebook.com · fb.watch · x.com · twitter.com`(하위 도메인 포함)일 때만 업스트림으로 전달합니다.
- **SSRF 방지**: `http` · 자격 증명 포함 주소 · IP 리터럴(IPv4/IPv6) · `localhost/local/internal/lan` 이름 · 비표준 포트를 거절합니다. 업스트림 호출은 `redirect: 'error'`로 리다이렉트를 따라가지 않습니다. (DNS가 사설 IP로 풀리는 DNS 리바인딩까지 막는 건 호스팅 방화벽·프록시 단계의 일이라는 점을 한계로 남겨 둡니다.)
- **CORS**: 위 허용 Origin에만 `Access-Control-Allow-Origin`을 붙입니다.
- **비밀값**: 코드에 API 키·토큰을 넣지 않았습니다. 추출 서버 인증이 필요하면 Vercel 환경변수에만 두고 `api/resolve.js`에서 `Authorization` 헤더로 붙이면 됩니다.
- **캐시**: API 응답은 `Cache-Control: no-store`.

### 프론트 연동 코드

`app.js`의 `resolveMedia(parsed, mode)`가 `POST { url, mode }`를 보내고 응답을 결과 카드로 그립니다.
`config.js`의 `DOWNLOADER_API_URL`이 비어 있으면 요청 자체를 보내지 않고 미연결 결과 카드를 즉시 표시합니다.

---

## 보안 · 품질

- **XSS 방지**: 동적으로 들어온 값(정규 주소, 라벨, 에러 문구)은 전부 `textContent`로만 넣습니다. 카드·배지·링크는 `document.createElement`로 만들고 `innerHTML`은 정적 상수 아이콘 SVG에만 씁니다.
- **외부 링크 허용 목록**: 새 탭으로 여는 링크는 `https://`이면서 `instagram.com · threads.net · threads.com · facebook.com · fb.watch · x.com · twitter.com · github.com`(하위 도메인 포함)일 때만 `href`를 붙이고, 항상 `target="_blank"` + `rel="noopener noreferrer"`를 답니다. 그 밖의 주소는 링크를 만들지 않습니다.
- **CSP**: `default-src 'self'` 기준. 스크립트는 자체 파일(`config.js`, `app.js`)만, 스타일은 자체 CSS + jsDelivr Pretendard, 연결은 자체·https만 허용. Vercel `vercel.json`에는 `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`를 더했습니다.
- **광고 0개**: iframe·광고 스크립트·추적 픽셀이 없습니다.
- **반응형·다크 모드**: 데스크톱 1280×800과 모바일 390×844에서 가로 넘침이 없습니다. `prefers-color-scheme`을 따르고, 푸터의 테마 버튼으로 직접 바꿀 수 있습니다(로컬 저장).
- **접근성**: 입력창 `label`, 에러 `role="alert"`, 결과 영역 `aria-live="polite"`, FAQ `aria-expanded/aria-controls`, 모달 `role="dialog" aria-modal="true"` + Escape·배경 클릭·포커스 복귀.

---

## 로컬 실행

```bash
python3 -m http.server 8787 --directory .
# http://127.0.0.1:8787/
```

정적 서버에서는 `POST /api/resolve`가 없으므로 `config.js`가 비어 있는 기본 상태(미연결)로 동작합니다. Vercel에 올리면 같은 도메인의 `api/resolve.js`가 함께 배포됩니다.

## 테스트

```bash
python3 tests/verify.py                                # Playwright: 200개 항목 (데스크톱·모바일·다크·모의 백엔드)
node tests/resolve.test.js                             # api/resolve.js 단위 검증 44개
```

- `tests/verify.py`는 8795(정적, 미연결)와 8796(모의 `/api/resolve` 포함) 서버를 띄워 확인합니다.
- 스크린샷은 `/workspace/downloads/fastvideosave_clone_desktop.png`(1280×800), `fastvideosave_clone_mobile.png`(390×844) 등으로 저장됩니다.
- 검증 항목: 모드 9종 전환 · 헤더 아이콘 3종 · 푸터 도구 링크 · 캡션 포함 URL 자동 추출·자동 제출(인스타 릴스 / 스레드 / X / 페이스북 / 스토리 / 프로필 / 게시물) · 실제 키보드 Ctrl+V · 잘못된 입력 빨간 테두리 · XSS 페이로드 차단(`<script>`, `javascript:alert(1)`, 속성 주입) · FAQ 아코디언 · 모달 · 정규 URL 복사 · 테마 · 반응형 · 콘솔 에러 0건.

## 배포

- **Vercel Hobby**: GitHub 저장소 `Kind-KS/fastvideosave-clone`을 Import하면 정적 파일과 `api/resolve.js`가 함께 배포됩니다. 프로덕션 주소는 **https://fastvideosave-clone-pi.vercel.app**이고, `main`에 푸시하면 자동 재배포됩니다. 환경변수 `UPSTREAM_RESOLVER_URL`은 선택입니다.
- **GitHub Pages**: `main` 브랜치 루트를 그대로 올립니다(`https://kind-ks.github.io/fastvideosave-clone/`). GitHub Pages는 Serverless Function을 실행하지 못하므로 항상 "미연결" 상태로 동작합니다.

## 라이선스

- 코드: MIT ([LICENSE](./LICENSE))
- 서체: Pretendard — SIL Open Font License 1.1 ([THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md))
- UI/UX 참고: `fastvideosave.net` (코드·이미지·상표 무복제)
