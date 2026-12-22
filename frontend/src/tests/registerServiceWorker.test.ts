import { describe, it, expect, vi } from "vitest";
import { registerServiceWorker } from "../pwa/registerServiceWorker";

/** registerServiceWorker 에 넘길 최소한의 window (jsdom 에는 serviceWorker 가 없다) */
function fakeWindow({ withServiceWorker = true, readyState = "complete" } = {}) {
  const postMessage = vi.fn();
  const register = vi.fn(async () => ({}));
  const listeners = new Map<string, () => void>();
  const win = {
    navigator: withServiceWorker
      ? { serviceWorker: { register, ready: Promise.resolve({ active: { postMessage } }) } }
      : {},
    location: { href: "https://careerhub.test/app/dashboard", origin: "https://careerhub.test" },
    document: { readyState },
    performance: {
      getEntriesByType: () => [
        { name: "https://careerhub.test/assets/index-abc.js" },
        { name: "https://careerhub.test/assets/AIPage-xyz.js" },
        { name: "https://careerhub.test/api/auth/me" },
        { name: "https://fonts.example.com/assets/font.woff2" },
      ],
    },
    addEventListener: (type: string, fn: () => void) => listeners.set(type, fn),
  };
  return { win: win as unknown as Window, register, postMessage, listeners };
}

describe("registerServiceWorker (PWA)", () => {
  it("서비스 워커를 지원하지 않으면 아무것도 하지 않는다", () => {
    const { win, listeners } = fakeWindow({ withServiceWorker: false });
    expect(() => registerServiceWorker(win)).not.toThrow();
    expect(listeners.size).toBe(0);
  });

  it("/sw.js 를 등록하고, 이미 받은 같은 Origin 의 /assets 파일만 저장하라고 알린다", async () => {
    const { win, register, postMessage } = fakeWindow();
    registerServiceWorker(win);

    await vi.waitFor(() => expect(postMessage).toHaveBeenCalled());
    expect(register).toHaveBeenCalledWith("/sw.js");
    expect(postMessage).toHaveBeenCalledWith({
      type: "CACHE_ASSETS",
      urls: ["/assets/index-abc.js", "/assets/AIPage-xyz.js"],
    });
  });

  it("페이지 로드가 끝나기 전이면 load 이벤트 뒤에 등록한다", async () => {
    const { win, register, listeners } = fakeWindow({ readyState: "loading" });
    registerServiceWorker(win);
    expect(register).not.toHaveBeenCalled();

    listeners.get("load")!();
    await vi.waitFor(() => expect(register).toHaveBeenCalledWith("/sw.js"));
  });

  it("등록에 실패해도 오류를 밖으로 던지지 않는다", async () => {
    const { win, register, postMessage } = fakeWindow();
    register.mockRejectedValueOnce(new Error("SecurityError"));
    registerServiceWorker(win);
    await vi.waitFor(() => expect(register).toHaveBeenCalled());
    expect(postMessage).not.toHaveBeenCalled();
  });
});
