import { useQuery } from "@tanstack/react-query";
import { getPublicJob, getPublicJobs, type PublicJobFilters, type PublicJobListItem } from "../api/publicJob";
import { useCursorList } from "./useCursorList";

export const PUBLIC_JOBS_QUERY_KEY = ["public-job-postings"] as const;

/** 공개 공고 목록·검색 (cursor 더 보기). 필터가 바뀌면 새 목록을 받는다 */
export const usePublicJobList = (filters: PublicJobFilters) =>
  useCursorList<PublicJobListItem, PublicJobFilters>(
    PUBLIC_JOBS_QUERY_KEY,
    (query) => getPublicJobs(query),
    filters,
  );

/** 랜딩 "최신 채용 공고" 용 최신 3건 */
export const useLatestPublicJobs = () =>
  useQuery({
    queryKey: [...PUBLIC_JOBS_QUERY_KEY, "latest"],
    queryFn: () => getPublicJobs({ limit: 3 }),
  });

export const usePublicJob = (id: string) =>
  useQuery({
    queryKey: [...PUBLIC_JOBS_QUERY_KEY, "detail", id],
    queryFn: () => getPublicJob(id),
    enabled: id !== "",
  });
