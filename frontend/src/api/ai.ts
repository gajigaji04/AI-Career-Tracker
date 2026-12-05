import { api } from "./axios";
import type { ApiListResponse, ApiResponse, ListQuery } from "../types/api";

export type AiAnalysisType = "COVER_LETTER" | "INTERVIEW_QUESTIONS";

export type AiAnalysis = {
  id: string;
  type: AiAnalysisType;
  content: string;
  applicationId: string;
  createdAt: string;
};

export const generateCoverLetter = async (applicationId: string) => {
  const res = await api.post<ApiResponse<AiAnalysis>>("/ai/cover-letter", { applicationId });
  return res.data;
};

export const generateInterviewQuestions = async (applicationId: string) => {
  const res = await api.post<ApiResponse<AiAnalysis>>("/ai/interview-questions", { applicationId });
  return res.data;
};

/** AI 기능 종류 (서버 AiFeature enum) */
export type AiFeature = "COVER_LETTER" | "INTERVIEW_QUESTIONS" | "JOB_FIT" | "RESUME_ANALYSIS";

export type AiUsage = {
  /** 기능별 하루 한도 */
  limit: number;
  /** 다음 초기화 시각 (한국 시간 자정, ISO) */
  resetsAt: string;
  features: { feature: AiFeature; used: number; remaining: number }[];
};

/** 오늘의 기능별 AI 사용량 (GET /ai/usage) */
export const getAiUsage = async () => {
  const res = await api.get<ApiResponse<AiUsage>>("/ai/usage");
  return res.data;
};

/** 지원 내역의 AI 생성 기록 (최신순). limit 을 주면 cursor 페이지네이션 */
export const getAiAnalyses = async (applicationId: string, params: ListQuery = {}) => {
  const res = await api.get<ApiListResponse<AiAnalysis>>(`/ai/analyses/${applicationId}`, { params });
  return res.data;
};
