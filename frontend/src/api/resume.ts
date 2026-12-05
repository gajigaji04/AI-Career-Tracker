import { api } from "./axios";
import type { ApiListResponse, ApiMessage, ApiResponse, ListQuery } from "../types/api";

export type Resume = {
  id: string;
  fileName: string;
  fileUrl: string;
  version: number;
  createdAt: string;
};

export type ResumeAnalysisStatus = "PENDING" | "COMPLETED" | "FAILED";

/** 이력서 AI 분석 (GET·POST /resumes/:id/analyses) */
export type ResumeAnalysis = {
  id: string;
  resumeId: string;
  status: ResumeAnalysisStatus;
  /** 완료 시에만 값이 있다 */
  summary: string | null;
  strengths: string[];
  improvements: string[];
  suggestions: string[];
  /** 실패 사유 (화면에 그대로 보여 준다) */
  errorMessage: string | null;
  /** 기준 공고 (삭제되면 null) */
  jobPostingId: string | null;
  jobPosting: { id: string; companyName: string; position: string } | null;
  createdAt: string;
  completedAt: string | null;
};

/** 이력서 목록 (version 내림차순). limit 을 주면 cursor 페이지네이션 */
export const getResumes = async (params: ListQuery = {}) => {
  const res = await api.get<ApiListResponse<Resume>>("/resumes", { params });
  return res.data;
};

export const uploadResume = async (file: File) => {
  const formData = new FormData();
  formData.append("file", file);
  const res = await api.post<ApiResponse<Resume>>("/resumes", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return res.data;
};

export const deleteResume = async (id: string) => {
  const res = await api.delete<ApiMessage>(`/resumes/${id}`);
  return res.data;
};

/** 이력서 분석 기록 (최신순). limit 을 주면 cursor 페이지네이션 */
export const getResumeAnalyses = async (resumeId: string, params: ListQuery = {}) => {
  const res = await api.get<ApiListResponse<ResumeAnalysis>>(`/resumes/${resumeId}/analyses`, { params });
  return res.data;
};

/** 분석 실행. jobPostingId 를 주면 그 공고 기준으로 분석한다 */
export const analyzeResume = async ({ resumeId, jobPostingId }: { resumeId: string; jobPostingId?: string }) => {
  const res = await api.post<ApiResponse<ResumeAnalysis>>(
    `/resumes/${resumeId}/analyses`,
    jobPostingId ? { jobPostingId } : {},
  );
  return res.data;
};
