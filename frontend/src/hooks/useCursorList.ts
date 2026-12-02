import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";
import type { ApiListResponse, ListQuery } from "../types/api";

/** 목록 화면에서 한 번에 받는 개수 */
export const LIST_PAGE_SIZE = 20;

/**
 * cursor 페이지네이션 목록 (학습·프로젝트·지원 내역 공용).
 * - 첫 페이지는 cursor 없이, "더 보기" 때는 이전 응답의 nextCursor 로 요청한다.
 * - 검색어·필터를 바꾸는 동안 이전 결과를 유지해 화면이 깜빡이지 않게 한다.
 * - 쿼리 키는 [...baseKey, "list", filters] 라서 baseKey 로 무효화하면 같이 갱신된다.
 */
export const useCursorList = <T, F extends object>(
  baseKey: QueryKey,
  fetchPage: (query: F & ListQuery) => Promise<ApiListResponse<T>>,
  filters: F,
) => {
  return useInfiniteQuery({
    queryKey: [...baseKey, "list", filters],
    queryFn: ({ pageParam }) =>
      fetchPage({ ...filters, limit: LIST_PAGE_SIZE, ...(pageParam ? { cursor: pageParam } : {}) }),
    initialPageParam: "",
    getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
    placeholderData: keepPreviousData,
  });
};

/** 받은 페이지들을 한 목록으로 */
export const flattenPages = <T>(data: { pages: ApiListResponse<T>[] } | undefined): T[] =>
  data?.pages.flatMap((page) => page.data) ?? [];
