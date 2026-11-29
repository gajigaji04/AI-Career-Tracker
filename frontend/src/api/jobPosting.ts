import { api } from "./axios";
import type { ApiMessage, ApiResponse } from "../types/api";
import type { Application } from "./application";

/** 서버 검증과 같은 공고 본문 최대 길이 */
export const JOB_POSTING_CONTENT_MAX = 6000;

export type JobPostingSort = "recent" | "deadline";
export type JobFitStatus = "PENDING" | "COMPLETED" | "FAILED";

/** 목록 항목에 붙는 최신 분석 요약 */
export type JobFitSummary = {
  id: string;
  status: JobFitStatus;
  score: number | null;
  createdAt: string;
};

/** GET /job-postings 항목 (본문 제외) */
export type JobPostingListItem = {
  id: string;
  companyName: string;
  position: string;
  url: string | null;
  deadlineAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** 이 공고로 만든 지원 내역 */
  applicationId: string | null;
  latestAnalysis: JobFitSummary | null;
};

/** GET /job-postings/:id (본문 포함) */
export type JobPosting = Omit<JobPostingListItem, "latestAnalysis"> & {
  content: string;
};

export type JobFitAnalysis = {
  id: string;
  status: JobFitStatus;
  /** 0~100, 완료 시에만 */
  score: number | null;
  matched: string[];
  missing: string[];
  suggestions: string[];
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
};

export type CreateJobPostingInput = {
  companyName: string;
  position: string;
  url?: string;
  content: string;
  /** "YYYY-MM-DD" */
  deadlineAt?: string;
};

/** 수정은 strict. URL·마감일을 null 로 보내면 지운다 */
export type UpdateJobPostingInput = Partial<Omit<CreateJobPostingInput, "url" | "deadlineAt">> & {
  url?: string | null;
  deadlineAt?: string | null;
};

export type JobPostingQuery = {
  q?: string;
  sort: JobPostingSort;
};

export const getJobPostings = async ({ q, sort }: JobPostingQuery) => {
  // 빈 검색어는 보내지 않는다
  const params = q ? { q, sort } : { sort };
  const res = await api.get<ApiResponse<JobPostingListItem[]>>("/job-postings", { params });
  return res.data;
};

export const getJobPosting = async (id: string) => {
  const res = await api.get<ApiResponse<JobPosting>>(`/job-postings/${id}`);
  return res.data;
};

export const createJobPosting = async (data: CreateJobPostingInput) => {
  const res = await api.post<ApiResponse<JobPosting>>("/job-postings", data);
  return res.data;
};

export const updateJobPosting = async (id: string, data: UpdateJobPostingInput) => {
  const res = await api.patch<ApiResponse<JobPosting>>(`/job-postings/${id}`, data);
  return res.data;
};

export const deleteJobPosting = async (id: string) => {
  const res = await api.delete<ApiMessage>(`/job-postings/${id}`);
  return res.data;
};

/** 공고의 회사명·직무명·마감일로 지원 내역을 만들고 공고와 연결한다 */
export const createApplicationFromJobPosting = async (id: string) => {
  const res = await api.post<ApiResponse<Application>>(`/job-postings/${id}/applications`);
  return res.data;
};

/** AI 적합도 분석 실행. 요청 안에서 분석을 끝내므로 응답까지 최대 1분 가까이 걸릴 수 있다 */
export const analyzeJobFit = async (id: string) => {
  const res = await api.post<ApiResponse<JobFitAnalysis>>(`/job-postings/${id}/fit-analyses`);
  return res.data;
};

/** 분석 기록 (최신순 최대 10건) */
export const getFitAnalyses = async (id: string) => {
  const res = await api.get<ApiResponse<JobFitAnalysis[]>>(`/job-postings/${id}/fit-analyses`);
  return res.data;
};
