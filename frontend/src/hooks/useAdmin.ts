import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { getAdminStats } from "../api/admin";
import type { AdminStatsPeriod } from "../api/admin";

export const ADMIN_STATS_QUERY_KEY = ["admin-stats"] as const;

/** 관리자 집계. 관리자가 아니면(enabled false) 요청하지 않는다. 기간을 바꾸는 동안 이전 결과를 유지한다 */
export const useAdminStats = (days: AdminStatsPeriod, { enabled }: { enabled: boolean }) => {
  return useQuery({
    queryKey: [...ADMIN_STATS_QUERY_KEY, days],
    queryFn: () => getAdminStats(days),
    enabled,
    placeholderData: keepPreviousData,
  });
};
