import { describe, it, expect, afterEach, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import OfflineBanner from "../components/common/OfflineBanner";

const setOnline = (value: boolean) => {
  vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(value);
  act(() => {
    window.dispatchEvent(new Event(value ? "online" : "offline"));
  });
};

const renderBanner = () => {
  const queryClient = new QueryClient();
  const refetchSpy = vi.spyOn(queryClient, "refetchQueries").mockResolvedValue();
  render(
    <QueryClientProvider client={queryClient}>
      <OfflineBanner />
    </QueryClientProvider>,
  );
  return { refetchSpy };
};

describe("OfflineBanner (PWA 오프라인 안내)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("온라인이면 아무것도 보이지 않는다", () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(true);
    renderBanner();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("연결이 끊기면 안내하고, 다시 연결되면 숨긴 뒤 화면의 오래된 쿼리를 다시 불러온다", () => {
    vi.spyOn(window.navigator, "onLine", "get").mockReturnValue(true);
    const { refetchSpy } = renderBanner();

    setOnline(false);
    expect(screen.getByRole("status")).toHaveTextContent("오프라인 상태입니다. 연결되면 자동으로 다시 불러옵니다.");
    expect(refetchSpy).not.toHaveBeenCalled();

    setOnline(true);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(refetchSpy).toHaveBeenCalledWith({ type: "active", stale: true });
  });
});
