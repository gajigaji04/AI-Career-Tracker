/**
 * 서비스 워커 등록 (PWA). 운영 빌드에서만 main.tsx 가 부른다 (개발 서버의 HMR 파일을 캐시하지 않게).
 * 캐시 정책은 public/sw.js 주석 참고 — API 응답은 캐시하지 않는다.
 */
export function registerServiceWorker(win: Window = window) {
  const container = win.navigator.serviceWorker;
  if (!container) return;

  const register = async () => {
    try {
      await container.register("/sw.js");
      const registration = await container.ready;
      // 서비스 워커가 맡기 전에 받은 화면 조각(/assets/*)도 오프라인용으로 저장하게 알려 준다
      const urls = win.performance
        .getEntriesByType("resource")
        .map((entry) => entry.name)
        .filter((name) => {
          const url = new URL(name, win.location.href);
          return url.origin === win.location.origin && url.pathname.startsWith("/assets/");
        })
        .map((name) => new URL(name).pathname);
      registration.active?.postMessage({ type: "CACHE_ASSETS", urls });
    } catch {
      // 등록에 실패해도 앱은 그대로 동작한다 (오프라인 캐시만 없음)
    }
  };

  // 첫 화면 리소스 다운로드와 겹치지 않게 load 뒤에 등록한다
  if (win.document.readyState === "complete") void register();
  else win.addEventListener("load", () => void register(), { once: true });
}
