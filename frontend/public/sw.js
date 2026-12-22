/*
 * CareerHub 서비스 워커 (PWA: 홈 화면 설치 + 정적 리소스 오프라인 캐시)
 *
 * 캐시 정책
 * - /api·/api-docs: 가로채지 않는다. 사용자별 응답·인증 쿠키가 오가는 요청은 Cache Storage 에 절대 넣지 않는다
 *   (소셜 로그인 시작·콜백도 /api/auth/oauth/... 로 가는 페이지 이동이라 여기서 함께 빠진다).
 * - 다른 Origin 요청·GET 이 아닌 요청: 가로채지 않는다.
 * - 페이지 이동(navigate): 항상 네트워크 먼저. 받은 앱 셸(index.html, 사용자 정보 없음)을 저장해 두고
 *   네트워크가 끊겼을 때만 저장본을 쓴다. 온라인이면 매번 최신 index.html → 최신 해시 파일을 받는다.
 * - /assets/*: 파일 이름에 내용 해시가 붙어 바뀌지 않으므로 캐시 먼저 (없으면 받아서 저장, 최대 MAX_ASSETS 개).
 * - manifest·아이콘·favicon: 저장본을 바로 쓰고 뒤에서 새로 받는다.
 *
 * 캐시 동작을 바꾸면 VERSION 을 올린다 (이전 버전 캐시는 activate 때 지운다).
 */
const VERSION = "v1";
const CACHE_PREFIX = "careerhub-";
const SHELL_CACHE = `${CACHE_PREFIX}shell-${VERSION}`;
const ASSET_CACHE = `${CACHE_PREFIX}assets-${VERSION}`;
const SHELL_URL = "/index.html";
const STATIC_FILES = [
  "/manifest.webmanifest",
  "/favicon.svg",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
];
const MAX_ASSETS = 80;
// 저장한 파일을 찾을 때 Vary 헤더는 보지 않는다. 해시 파일·셸은 요청 헤더(Origin 등)와 무관하게 내용이 같고,
// 서버가 Vary: Origin·Accept-Encoding 을 붙이면 crossorigin 스크립트 요청과 저장 때 요청이 달라 오프라인에서 못 찾는다
const MATCH_OPTIONS = { ignoreVary: true };

const isSameOrigin = (url) => url.origin === self.location.origin;
const isBypassed = (url) =>
  url.pathname === "/api" || url.pathname.startsWith("/api/") || url.pathname.startsWith("/api-docs");
const isHashedAsset = (url) => isSameOrigin(url) && url.pathname.startsWith("/assets/");
const isCacheable = (response) => response.ok && response.type === "basic" && !response.redirected;

/** 앱 셸이 쓰는 /assets/* 주소 (설치 때 함께 저장해 첫 방문 직후에도 오프라인으로 열리게 한다) */
const assetUrlsInHtml = (html) => {
  const urls = new Set();
  for (const match of html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) urls.add(match[1]);
  return [...urls];
};

const trimAssets = async () => {
  const cache = await caches.open(ASSET_CACHE);
  const keys = await cache.keys();
  // keys() 는 넣은 순서라 앞쪽(오래된 것)부터 지운다
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((key) => cache.delete(key)));
};

const cacheAssets = async (urls) => {
  const targets = urls.map((u) => new URL(u, self.location.origin)).filter(isHashedAsset);
  if (targets.length === 0) return;
  const cache = await caches.open(ASSET_CACHE);
  await Promise.all(
    targets.map(async (url) => {
      if (await cache.match(url.href, MATCH_OPTIONS)) return;
      try {
        const response = await fetch(url.href);
        if (isCacheable(response)) await cache.put(url.href, response);
      } catch {
        // 오프라인 등으로 못 받으면 다음 요청 때 다시 받는다
      }
    }),
  );
  await trimAssets();
};

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL_CACHE);
      const response = await fetch(SHELL_URL, { cache: "no-cache" });
      if (isCacheable(response)) {
        await shell.put(SHELL_URL, response.clone());
        await cacheAssets(assetUrlsInHtml(await response.text()));
      }
      await shell.addAll(STATIC_FILES);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== SHELL_CACHE && key !== ASSET_CACHE)
          .map((key) => caches.delete(key)),
      );
      await self.clients.claim();
    })(),
  );
});

/** 페이지 이동: 네트워크 먼저, 실패하면 저장한 앱 셸 */
const networkFirstShell = async (request) => {
  try {
    const response = await fetch(request);
    const type = response.headers.get("content-type") ?? "";
    if (isCacheable(response) && type.includes("text/html")) {
      const shell = await caches.open(SHELL_CACHE);
      await shell.put(SHELL_URL, response.clone());
    }
    return response;
  } catch (error) {
    const cached = await caches.match(SHELL_URL, { ...MATCH_OPTIONS, cacheName: SHELL_CACHE });
    if (cached) return cached;
    throw error;
  }
};

const cacheFirstAsset = async (request) => {
  const cache = await caches.open(ASSET_CACHE);
  const cached = await cache.match(request, MATCH_OPTIONS);
  if (cached) return cached;
  const response = await fetch(request);
  if (isCacheable(response)) {
    await cache.put(request, response.clone());
    await trimAssets();
  }
  return response;
};

const staleWhileRevalidate = async (request) => {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(request, MATCH_OPTIONS);
  const refresh = fetch(request)
    .then(async (response) => {
      if (isCacheable(response)) await cache.put(request, response.clone());
      return response;
    })
    .catch(() => undefined);
  return cached ?? (await refresh) ?? Response.error();
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (!isSameOrigin(url) || isBypassed(url)) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirstShell(request));
  } else if (isHashedAsset(url)) {
    event.respondWith(cacheFirstAsset(request));
  } else if (STATIC_FILES.includes(url.pathname)) {
    event.respondWith(staleWhileRevalidate(request));
  }
});

// 서비스 워커가 페이지를 맡기 전에 이미 받은 /assets/* (지연 로딩 화면 조각 등)를 알려 주면 저장한다
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "CACHE_ASSETS" || !Array.isArray(data.urls)) return;
  const urls = data.urls.filter((u) => typeof u === "string").slice(0, MAX_ASSETS);
  event.waitUntil(cacheAssets(urls));
});
