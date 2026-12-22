// @vitest-environment node
import { describe, it, expect, beforeEach, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";

/**
 * public/sw.js 캐시 정책 테스트. 실제 파일을 가짜 서비스 워커 전역(self·caches·fetch)에서 실행한다.
 * 핵심: API·다른 Origin·GET 이 아닌 요청은 가로채지 않고 Cache Storage 에 넣지 않는다.
 */
const ORIGIN = "https://careerhub.test";
const SW_SOURCE = readFileSync(path.resolve(__dirname, "../../public/sw.js"), "utf8");

type Listener = (event: unknown) => void;

class FakeCache {
  store = new Map<string, Response>();
  private key(req: RequestInfo | URL) {
    return typeof req === "string" ? new URL(req, ORIGIN).href : req instanceof URL ? req.href : req.url;
  }
  /** 실제 Cache API 처럼 Vary 헤더가 있는 응답은 ignoreVary 없이는 (요청 헤더가 다르다고 보고) 찾지 못하게 한다 */
  async match(req: RequestInfo | URL, opts?: { ignoreVary?: boolean }) {
    const hit = this.store.get(this.key(req));
    if (hit?.headers.has("vary") && !opts?.ignoreVary) return undefined;
    return hit?.clone();
  }
  async put(req: RequestInfo | URL, res: Response) {
    this.store.set(this.key(req), res);
  }
  async delete(req: RequestInfo | URL) {
    return this.store.delete(this.key(req));
  }
  async keys() {
    return [...this.store.keys()].map((url) => new Request(url));
  }
  async addAll(urls: string[]) {
    for (const url of urls) this.store.set(new URL(url, ORIGIN).href, new Response(`static ${url}`));
  }
}

/** fetch 응답 (Response.url·type 은 생성자로 못 정해서 덮어쓴다) */
const makeResponse = (body: string, { status = 200, contentType = "text/plain", type = "basic", vary = "" } = {}) => {
  const res = new Response(body, { status, headers: { "content-type": contentType, ...(vary ? { vary } : {}) } });
  Object.defineProperty(res, "type", { value: type });
  return res;
};

function loadServiceWorker(fetchImpl: (input: RequestInfo | URL) => Promise<Response>) {
  const listeners = new Map<string, Listener>();
  const cacheMap = new Map<string, FakeCache>();
  const caches = {
    open: async (name: string) => {
      if (!cacheMap.has(name)) cacheMap.set(name, new FakeCache());
      return cacheMap.get(name)!;
    },
    keys: async () => [...cacheMap.keys()],
    delete: async (name: string) => cacheMap.delete(name),
    match: async (req: RequestInfo | URL, opts?: { cacheName?: string; ignoreVary?: boolean }) => {
      const names = opts?.cacheName ? [opts.cacheName] : [...cacheMap.keys()];
      for (const name of names) {
        const hit = await cacheMap.get(name)?.match(req, opts);
        if (hit) return hit;
      }
      return undefined;
    },
  };
  const self = {
    location: new URL(`${ORIGIN}/sw.js`),
    addEventListener: (type: string, fn: Listener) => listeners.set(type, fn),
    skipWaiting: vi.fn(async () => undefined),
    clients: { claim: vi.fn(async () => undefined) },
  };
  const fetchMock = vi.fn(fetchImpl);
  vm.runInNewContext(SW_SOURCE, { self, caches, fetch: fetchMock, URL, Request, Response, Promise, Set, Math, Array });

  /** fetch 이벤트를 보내고 respondWith 로 넘긴 응답(없으면 undefined)을 돌려준다 */
  const dispatchFetch = async (url: string, init: RequestInit & { mode?: RequestMode } = {}) => {
    const request = new Request(new URL(url, ORIGIN).href, { method: init.method ?? "GET" });
    Object.defineProperty(request, "mode", { value: init.mode ?? "cors" });
    let responded: Promise<Response> | undefined;
    listeners.get("fetch")!({ request, respondWith: (p: Promise<Response>) => (responded = p) });
    return responded ? await responded : undefined;
  };
  const dispatchExtendable = async (type: string, extra: object = {}) => {
    let pending: Promise<unknown> = Promise.resolve();
    listeners.get(type)!({ ...extra, waitUntil: (p: Promise<unknown>) => (pending = p) });
    await pending;
  };
  const allCachedUrls = () => [...cacheMap.values()].flatMap((c) => [...c.store.keys()]);
  return { dispatchFetch, dispatchExtendable, cacheMap, allCachedUrls, fetchMock };
}

const INDEX_HTML =
  '<!doctype html><html><head><script type="module" src="/assets/index-abc.js"></script>' +
  '<link rel="stylesheet" href="/assets/index-abc.css"></head><body><div id="root"></div></body></html>';

const onlineFetch = async (input: RequestInfo | URL) => {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, ORIGIN);
  if (url.pathname === "/index.html" || !url.pathname.includes(".")) return makeResponse(INDEX_HTML, { contentType: "text/html" });
  if (url.pathname.startsWith("/api/")) return makeResponse('{"secret":"user-data"}', { contentType: "application/json" });
  // 정적 파일 서버가 붙이는 Vary 헤더 (vite preview 는 Origin, nginx gzip 은 Accept-Encoding)
  return makeResponse(`file ${url.pathname}`, { vary: "Origin" });
};

describe("서비스 워커 (public/sw.js) 캐시 정책", () => {
  let sw: ReturnType<typeof loadServiceWorker>;

  beforeEach(async () => {
    sw = loadServiceWorker(onlineFetch);
    await sw.dispatchExtendable("install");
    await sw.dispatchExtendable("activate");
  });

  it("설치 때 앱 셸과 셸이 쓰는 /assets 파일, 아이콘을 저장한다", () => {
    const cached = sw.allCachedUrls();
    expect(cached).toContain(`${ORIGIN}/index.html`);
    expect(cached).toContain(`${ORIGIN}/assets/index-abc.js`);
    expect(cached).toContain(`${ORIGIN}/assets/index-abc.css`);
    expect(cached).toContain(`${ORIGIN}/manifest.webmanifest`);
  });

  it("API 요청은 가로채지 않고 캐시에 넣지 않는다", async () => {
    expect(await sw.dispatchFetch("/api/auth/me")).toBeUndefined();
    expect(await sw.dispatchFetch("/api/applications?limit=20")).toBeUndefined();
    expect(await sw.dispatchFetch("/api-docs/")).toBeUndefined();
    expect(sw.allCachedUrls().some((url) => url.includes("/api"))).toBe(false);
  });

  it("소셜 로그인 시작·콜백(/api 로 가는 페이지 이동)도 가로채지 않는다", async () => {
    expect(await sw.dispatchFetch("/api/auth/oauth/github", { mode: "navigate" })).toBeUndefined();
    expect(await sw.dispatchFetch("/api/auth/oauth/github/callback?code=x&state=y", { mode: "navigate" })).toBeUndefined();
  });

  it("GET 이 아닌 요청과 다른 Origin 요청은 가로채지 않는다", async () => {
    expect(await sw.dispatchFetch("/assets/index-abc.js", { method: "POST" })).toBeUndefined();
    expect(await sw.dispatchFetch("https://api.github.com/users/x/repos")).toBeUndefined();
    expect(await sw.dispatchFetch("http://localhost:3000/auth/me")).toBeUndefined();
  });

  it("페이지 이동은 온라인이면 네트워크 응답을 쓰고, 오프라인이면 저장한 앱 셸을 쓴다", async () => {
    const online = await sw.dispatchFetch("/app/dashboard", { mode: "navigate" });
    expect(await online!.text()).toBe(INDEX_HTML);

    sw.fetchMock.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    const offline = await sw.dispatchFetch("/app/applications", { mode: "navigate" });
    expect(await offline!.text()).toBe(INDEX_HTML);
  });

  it("온라인 페이지 이동은 새 index.html 로 저장본을 바꾼다 (새 배포 반영)", async () => {
    const NEW_HTML = INDEX_HTML.replaceAll("index-abc", "index-new");
    sw.fetchMock.mockImplementation(async () => makeResponse(NEW_HTML, { contentType: "text/html" }));
    await sw.dispatchFetch("/", { mode: "navigate" });

    sw.fetchMock.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    const offline = await sw.dispatchFetch("/login", { mode: "navigate" });
    expect(await offline!.text()).toBe(NEW_HTML);
  });

  it("오류 응답(5xx)·리다이렉트는 앱 셸로 저장하지 않는다", async () => {
    sw.fetchMock.mockImplementation(async () => makeResponse("bad gateway", { status: 502, contentType: "text/html" }));
    const res = await sw.dispatchFetch("/app/dashboard", { mode: "navigate" });
    expect(res!.status).toBe(502);

    sw.fetchMock.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    const offline = await sw.dispatchFetch("/app/dashboard", { mode: "navigate" });
    expect(await offline!.text()).toBe(INDEX_HTML);
  });

  it("/assets 파일은 저장본이 있으면 네트워크 없이 돌려주고, 없으면 받아서 저장한다", async () => {
    sw.fetchMock.mockClear();
    const hit = await sw.dispatchFetch("/assets/index-abc.js");
    expect(await hit!.text()).toBe("file /assets/index-abc.js");
    expect(sw.fetchMock).not.toHaveBeenCalled();

    await sw.dispatchFetch("/assets/AIPage-xyz.js");
    expect(sw.allCachedUrls()).toContain(`${ORIGIN}/assets/AIPage-xyz.js`);
  });

  it("서버가 Vary 헤더를 붙여도 오프라인에서 저장한 셸·/assets 파일을 찾는다", async () => {
    sw.fetchMock.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });
    const asset = await sw.dispatchFetch("/assets/index-abc.js");
    expect(await asset!.text()).toBe("file /assets/index-abc.js");
    const icon = await sw.dispatchFetch("/icons/icon-192.png");
    expect(icon!.ok).toBe(true);
  });

  it("페이지가 알려 준 주소 중 같은 Origin 의 /assets 파일만 저장한다", async () => {
    await sw.dispatchExtendable("message", {
      data: { type: "CACHE_ASSETS", urls: ["/assets/Lazy-1.js", "/api/auth/me", "https://evil.test/assets/x.js", 42] },
    });
    const cached = sw.allCachedUrls();
    expect(cached).toContain(`${ORIGIN}/assets/Lazy-1.js`);
    expect(cached.some((url) => url.includes("/api/") || url.includes("evil.test"))).toBe(false);
  });

  it("다른 버전의 careerhub 캐시는 activate 때 지운다", async () => {
    sw.cacheMap.set("careerhub-shell-v0", new FakeCache());
    sw.cacheMap.set("other-app-cache", new FakeCache());
    await sw.dispatchExtendable("activate");
    expect(sw.cacheMap.has("careerhub-shell-v0")).toBe(false);
    expect(sw.cacheMap.has("other-app-cache")).toBe(true);
  });
});
