import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useStudyList } from "../hooks/useStudies";
import { LIST_PAGE_SIZE, flattenPages } from "../hooks/useCursorList";
import * as studyApi from "../api/study";
import type { Study } from "../api/study";

vi.mock("../api/study");

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

const study = (id: string): Study => ({
  id,
  title: `공부 ${id}`,
  content: "내용",
  category: "TypeScript",
  studyTime: 60,
  studyDate: "2026-11-20T00:00:00.000Z",
  createdAt: "2026-11-20T00:00:00.000Z",
});

describe("useStudyList (cursor 목록)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("첫 페이지는 필터 + limit 으로, 다음 페이지는 이전 응답의 nextCursor 로 요청하고 이어 붙인다", async () => {
    vi.mocked(studyApi.getStudies)
      .mockResolvedValueOnce({ success: true, data: [study("3"), study("2")], nextCursor: "cursor-2" })
      .mockResolvedValueOnce({ success: true, data: [study("1")], nextCursor: null });

    const { result } = renderHook(() => useStudyList({ q: "ts", from: "2026-11-01" }), {
      wrapper: createWrapper(),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(studyApi.getStudies).mock.calls[0]).toEqual([
      { q: "ts", from: "2026-11-01", limit: LIST_PAGE_SIZE },
    ]);
    expect(result.current.hasNextPage).toBe(true);

    await act(() => result.current.fetchNextPage());

    expect(vi.mocked(studyApi.getStudies).mock.calls[1]).toEqual([
      { q: "ts", from: "2026-11-01", limit: LIST_PAGE_SIZE, cursor: "cursor-2" },
    ]);
    await waitFor(() => expect(flattenPages(result.current.data).map((s) => s.id)).toEqual(["3", "2", "1"]));
    expect(result.current.hasNextPage).toBe(false);
  });

  it("필터를 바꾸면 처음부터 다시 요청하고, 그동안 이전 결과를 유지한다", async () => {
    let resolveSecond: (value: Awaited<ReturnType<typeof studyApi.getStudies>>) => void = () => {};
    vi.mocked(studyApi.getStudies)
      .mockResolvedValueOnce({ success: true, data: [study("1")], nextCursor: null })
      .mockImplementationOnce(() => new Promise((resolve) => (resolveSecond = resolve)));

    const { result, rerender } = renderHook(({ q }) => useStudyList({ q }), {
      wrapper: createWrapper(),
      initialProps: { q: "a" },
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    rerender({ q: "b" });

    await waitFor(() => expect(studyApi.getStudies).toHaveBeenCalledTimes(2));
    expect(vi.mocked(studyApi.getStudies).mock.calls[1]).toEqual([{ q: "b", limit: LIST_PAGE_SIZE }]);
    expect(result.current.isPlaceholderData).toBe(true);
    expect(flattenPages(result.current.data).map((s) => s.id)).toEqual(["1"]);

    act(() => resolveSecond({ success: true, data: [study("9")], nextCursor: null }));
    await waitFor(() => expect(flattenPages(result.current.data).map((s) => s.id)).toEqual(["9"]));
  });

  it("API 실패 시 isError가 true가 된다", async () => {
    vi.mocked(studyApi.getStudies).mockRejectedValue(new Error("network error"));

    const { result } = renderHook(() => useStudyList({}), { wrapper: createWrapper() });

    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});
