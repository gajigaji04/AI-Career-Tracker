import { describe, it, expect, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { AxiosError } from "axios";
import type { InternalAxiosRequestConfig } from "axios";
import { createQueryClient, getErrorStatus, shouldRetryQuery } from "../api/queryClient";

const httpError = (status: number) => {
  const config = { headers: {} } as InternalAxiosRequestConfig;
  return new AxiosError("error", String(status), config, null, {
    data: {},
    status,
    statusText: "",
    headers: {},
    config,
  });
};

const networkError = () => new AxiosError("Network Error", "ERR_NETWORK");

describe("getErrorStatus", () => {
  it("axios 오류의 HTTP 상태 코드를 꺼내고, 응답이 없거나 axios 오류가 아니면 undefined", () => {
    expect(getErrorStatus(httpError(404))).toBe(404);
    expect(getErrorStatus(networkError())).toBeUndefined();
    expect(getErrorStatus(new Error("x"))).toBeUndefined();
  });
});

describe("shouldRetryQuery", () => {
  it.each([400, 401, 403, 404, 409, 422, 429])("%i 응답은 재시도하지 않는다", (status) => {
    expect(shouldRetryQuery(0, httpError(status))).toBe(false);
  });

  it.each([500, 502, 503])("%i 응답은 2회까지 재시도한다", (status) => {
    expect(shouldRetryQuery(0, httpError(status))).toBe(true);
    expect(shouldRetryQuery(1, httpError(status))).toBe(true);
    expect(shouldRetryQuery(2, httpError(status))).toBe(false);
  });

  it("네트워크 오류·알 수 없는 오류도 2회까지 재시도한다", () => {
    expect(shouldRetryQuery(0, networkError())).toBe(true);
    expect(shouldRetryQuery(2, networkError())).toBe(false);
    expect(shouldRetryQuery(1, new Error("x"))).toBe(true);
  });
});

describe("createQueryClient", () => {
  it("조회는 재시도 정책을, 변경 요청은 재시도 없음을 기본값으로 쓴다", () => {
    const client = createQueryClient();
    const { queries, mutations } = client.getDefaultOptions();

    expect(queries?.retry).toBe(shouldRetryQuery);
    expect(mutations?.retry).toBe(false);
  });

  it.each([
    [401, 1],
    [500, 3],
  ])("useQuery 에서 %i 응답이면 총 %i 번 요청한다", async (status, expectedCalls) => {
    const client = createQueryClient();
    client.setDefaultOptions({
      ...client.getDefaultOptions(),
      queries: { ...client.getDefaultOptions().queries, retryDelay: 0 },
    });
    const queryFn = vi.fn(() => Promise.reject(httpError(status)));
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );

    const { result } = renderHook(() => useQuery({ queryKey: ["q", status], queryFn }), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(queryFn).toHaveBeenCalledTimes(expectedCalls);
  });
});
