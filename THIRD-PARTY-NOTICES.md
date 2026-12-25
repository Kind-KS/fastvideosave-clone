# 서드파티 고지 (THIRD-PARTY NOTICES)

FastSave의 코드는 루트의 `LICENSE`(MIT)를 따른다. 이 문서는 저장소에 포함하거나 외부에서 불러오는 제3자 저작물과 상표를 정리한 것이다.

## 서체

| 이름 | 저작권자 | 라이선스 | 불러오는 곳 |
| --- | --- | --- | --- |
| Pretendard (Pretendard Variable, dynamic subset) | Copyright (c) 2021 Kil Hyung-jin, with Reserved Font Name Pretendard | SIL Open Font License 1.1 | `https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css` |

- 저장소: https://github.com/orioncactus/pretendard
- 라이선스 원문: https://github.com/orioncactus/pretendard/blob/main/LICENSE
- 서체 파일은 저장소에 포함하지 않고 jsDelivr CDN에서 불러온다. CDN이 막히면 시스템 산세리프 서체로 대체된다.

## 상표와 플랫폼 이름

- Instagram, Threads, Facebook은 Meta Platforms, Inc.의 상표다. X(트위터)는 X Corp.의 상표다.
- FastSave는 위 회사들과 제휴하거나 후원받지 않은 독립 프로젝트다. 플랫폼 이름은 지원하는 링크 형식을 설명하기 위해서만 쓴다.
- 위 회사의 로고·아이콘 이미지를 복제해 쓰지 않았다. 화면의 아이콘은 이 저장소에서 직접 그린 단순한 선 아이콘(SVG)이다.

## UI/UX 참고

- 화면 구성(헤더 + 원형 도구 아이콘 3개, 입력창 하나, 자동 제출, 캡션 속 URL 추출)은 `fastvideosave.net`의 공개 화면을 벤치마킹해 새로 구현했다.
- `fastvideosave.net`의 코드, 이미지, 문구, 로고, 도메인 이름을 가져오지 않았다. 브랜드명은 `FastSave`를 쓰고, 푸터에 비제휴·참고 사실을 밝힌다.

## 라이브러리

- 외부 JavaScript 라이브러리·프레임워크를 쓰지 않는다. `index.html`, `styles.css`, `app.js`, `config.js`, `api/resolve.js` 모두 이 저장소의 순수 코드다.
- 광고·분석·추적 스크립트를 넣지 않는다.
