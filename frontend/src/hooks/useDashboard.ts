import { useQuery } from "@tanstack/react-query";

import { getDashboard } from "../api/dashboard";
import { getApplications } from "../api/application";
import { APPLICATIONS_QUERY_KEY } from "./useApplication";

export const useDashboard = () => {
  return useQuery({
    queryKey: ["dashboard"],

    queryFn: getDashboard,
  });
};

/** 대시보드 "최근 지원" 5건. 전체 목록 대신 limit 으로 받는다 (지원 목록 키 아래라 목록 변경 시 같이 갱신) */
export const RECENT_APPLICATIONS_LIMIT = 5;

export const useRecentApplications = () => {
  return useQuery({
    queryKey: [...APPLICATIONS_QUERY_KEY, "recent"],
    queryFn: () => getApplications({ limit: RECENT_APPLICATIONS_LIMIT }),
  });
};
