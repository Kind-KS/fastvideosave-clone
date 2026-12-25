/* FastSave 런타임 설정
 *
 * DOWNLOADER_API_URL
 *   - 비워 두면(기본값) 실시간 추출 백엔드가 연결되지 않은 상태로 동작한다.
 *     링크 분석(플랫폼·콘텐츠 유형·정규 주소) 결과 카드와 연동 안내만 보여 주고,
 *     네트워크 요청은 보내지 않는다.
 *   - 같은 도메인의 Vercel Serverless Function을 붙이려면 '/api/resolve'로 바꾼다.
 *     (Vercel 환경변수 UPSTREAM_RESOLVER_URL도 함께 설정해야 한다.)
 *   - 다른 서버의 추출 API를 쓰려면 그 전체 주소를 적는다.
 *     예: 'https://resolver.example.com/api/resolve'
 */
window.FASTSAVE_CONFIG = {
  DOWNLOADER_API_URL: ''
};
