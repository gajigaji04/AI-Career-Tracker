import { api } from "./axios";
import type { ApiListResponse, ApiResponse, ListQuery } from "../types/api";

export type PublicJobEmploymentType = "FULL_TIME" | "CONTRACT" | "INTERN" | "PART_TIME" | "OTHER";
/** 경력 구간: entry(신입), 1-3, 4-7, 8+ */
export type PublicJobCareer = "entry" | "1-3" | "4-7" | "8+";
export type PublicJobSource = "SAMPLE" | "MANUAL";

/** GET /public-job-postings 항목 (본문 제외) */
export type PublicJobListItem = {
  id: string;
  companyName: string;
  position: string;
  region: string | null;
  employmentType: PublicJobEmploymentType | null;
  careerMin: number | null;
  careerMax: number | null;
  techStacks: string[];
  deadlineAt: string | null;
  source: PublicJobSource;
  createdAt: string;
};

/** GET /public-job-postings/:id (본문·원문 주소 포함) */
export type PublicJobDetail = PublicJobListItem & {
  url: string | null;
  content: string;
  sourceName: string | null;
  sourceUpdatedAt: string | null;
  updatedAt: string;
};

/** 화면의 검색·필터 상태. URL 쿼리와 1:1 로 대응한다 (cursor 는 URL 에 두지 않는다) */
export type PublicJobFilters = {
  q?: string;
  region?: string;
  employmentType?: PublicJobEmploymentType;
  career?: PublicJobCareer;
  stack?: string[];
  closed?: boolean;
  deadlineSoon?: boolean;
};

export type PublicJobQuery = PublicJobFilters & ListQuery;

/**
 * 쿼리 문자열을 만든다. 기술 스택은 ?stack=A&stack=B 형태로 반복한다 (axios 기본 직렬화는 stack[] 이라 쓰지 않는다).
 */
export const buildPublicJobSearchParams = (query: PublicJobQuery): URLSearchParams => {
  const params = new URLSearchParams();
  if (query.cursor) params.set("cursor", query.cursor);
  if (query.limit) params.set("limit", String(query.limit));
  if (query.q) params.set("q", query.q);
  if (query.region) params.set("region", query.region);
  if (query.employmentType) params.set("employmentType", query.employmentType);
  if (query.career) params.set("career", query.career);
  for (const stack of query.stack ?? []) params.append("stack", stack);
  if (query.closed) params.set("closed", "1");
  if (query.deadlineSoon) params.set("deadlineSoon", "1");
  return params;
};

export const getPublicJobs = async (query: PublicJobQuery = {}) => {
  const res = await api.get<ApiListResponse<PublicJobListItem>>(
    `/public-job-postings?${buildPublicJobSearchParams(query).toString()}`,
  );
  return res.data;
};

export const getPublicJob = async (id: string) => {
  const res = await api.get<ApiResponse<PublicJobDetail>>(`/public-job-postings/${encodeURIComponent(id)}`);
  return res.data;
};
