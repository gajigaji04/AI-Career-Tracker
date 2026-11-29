import { api } from "./axios";
import type { ApiResponse } from "../types/api";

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

export const getAiAnalyses = async (applicationId: string) => {
  const res = await api.get<ApiResponse<AiAnalysis[]>>(`/ai/analyses/${applicationId}`);
  return res.data;
};
