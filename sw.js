/* 패스스루 서비스 워커
 * 홈 화면 바로가기(설치) 조건만 채우고, 요청은 절대 가로채지 않습니다.
 * respondWith를 하지 않으므로 모든 요청은 브라우저가 네트워크 그대로 처리합니다.
 * → GitHub Pages에 올린 수정이 캐시 때문에 늦게 보이는 일이 없습니다. */
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // GET이 아니면 그대로 브라우저에 맡긴다.
  if (event.request.method !== 'GET') return;
  // respondWith를 호출하지 않는다 → 네트워크 패스스루(캐시 저장·재사용 없음).
  return;
});
