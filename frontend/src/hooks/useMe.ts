import { useQuery } from "@tanstack/react-query";

import { getMe } from "../api/auth";

export const ME_QUERY_KEY = ["me"] as const;

export const useMe = () => {
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: getMe,
    // 세션 확인이 실패한 결과가 있으면 화면이 바뀔 때(앱 → 로그인) 다시 묻지 않는다.
    // 다시 확인이 필요한 때(로그인 성공, 다시 시도)는 invalidate·refetch 로 명시적으로 한다.
    retryOnMount: false,
  });
};
