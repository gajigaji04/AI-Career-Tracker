import { QueryClient } from "@tanstack/react-query";
import { isAxiosError } from "axios";

const MAX_QUERY_RETRIES = 2;

/** 오류 응답의 HTTP 상태 코드. 네트워크 오류처럼 응답이 없으면 undefined */
export const getErrorStatus = (error: unknown) =>
  isAxiosError(error) ? error.response?.status : undefined;

/** 오류 응답 본문의 message (error.middleware.ts). 없으면 fallback */
export const getErrorMessage = (error: unknown, fallback: string) => {
  const message: unknown = isAxiosError(error) ? error.response?.data?.message : undefined;
  return typeof message === "string" && message ? message : fallback;
};

/**
 * 조회 재시도 기준.
 * - 4xx(인증·권한·없음·검증 오류, 요청 제한)는 다시 보내도 결과가 같으므로 재시도하지 않는다.
 * - 네트워크 오류·5xx 만 최대 2회 재시도한다.
 */
export const shouldRetryQuery = (failureCount: number, error: unknown) => {
  const status = getErrorStatus(error);
  if (status !== undefined && status < 500) return false;
  return failureCount < MAX_QUERY_RETRIES;
};

export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetryQuery },
      // 생성·수정·삭제는 중복 반영될 수 있으므로 자동 재시도하지 않는다
      mutations: { retry: false },
    },
  });

/** 앱 전체에서 쓰는 단일 인스턴스 (로그인·로그아웃 시 캐시 정리에 사용) */
export const queryClient = createQueryClient();
