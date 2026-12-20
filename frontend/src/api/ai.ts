import { api } from "./axios";
import type { ApiListResponse, ApiResponse, ListQuery } from "../types/api";

export type AiAnalysisType = "COVER_LETTER" | "INTERVIEW_QUESTIONS";

export type AiAnalysis = {
  id: string;
  type: AiAnalysisType;
  /** AI 원본 (수정하지 않음) */
  content: string;
  /** 사용자 편집본. 없으면 null → 원본을 보여준다 */
  editedContent: string | null;
  editedAt: string | null;
  /** 생성할 때 반영한 공고 (지원에 공고가 연결된 경우) */
  jobPostingId: string | null;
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
export type AiFeature = "COVER_LETTER" | "INTERVIEW_QUESTIONS" | "JOB_FIT" | "RESUME_ANALYSIS" | "MOCK_INTERVIEW";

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

/** 편집본 저장. null 이면 편집을 지우고 원본으로 되돌린다 */
export const updateAiAnalysis = async (id: string, editedContent: string | null) => {
  const res = await api.patch<ApiResponse<AiAnalysis>>(`/ai/analyses/${id}`, { editedContent });
  return res.data;
};

/** AI 결과 편집 이력 한 건 (편집본을 저장할 때마다 남음, 결과당 최근 20건) */
export type AiAnalysisRevision = {
  id: string;
  content: string;
  createdAt: string;
};

/** AI 결과 편집 이력 (최신순, cursor 페이지) */
export const getAiAnalysisRevisions = async (id: string, params: ListQuery = {}) => {
  const res = await api.get<ApiListResponse<AiAnalysisRevision>>(`/ai/analyses/${id}/revisions`, { params });
  return res.data;
};

export const deleteAiAnalysis = async (id: string) => {
  const res = await api.delete<{ success: boolean; message: string }>(`/ai/analyses/${id}`);
  return res.data;
};

/** 지원 내역의 AI 생성 기록 (최신순). limit 을 주면 cursor 페이지네이션 */
export const getAiAnalyses = async (applicationId: string, params: ListQuery = {}) => {
  const res = await api.get<ApiListResponse<AiAnalysis>>(`/ai/analyses/${applicationId}`, { params });
  return res.data;
};

/** 모의 면접 턴: 질문 한 개와 그 답변·피드백. answer 는 답변 전에는 null */
export type MockInterviewTurn = {
  id: string;
  seq: number;
  question: string;
  answer: string | null;
  feedback: string | null;
  /** 답변 점수 0~100 (피드백과 함께 저장). 답변 전·점수 도입 전 답변은 null */
  score: number | null;
  createdAt: string;
};

export type MockInterviewSession = {
  id: string;
  status: "IN_PROGRESS" | "COMPLETED";
  /** 종합 점수 0~100 (끝난 세션의 문항 평균). 진행 중·점수 도입 전 세션은 null */
  score: number | null;
  userId: string;
  applicationId: string;
  turns: MockInterviewTurn[];
  createdAt: string;
  updatedAt: string;
};

/** 모의 면접 시작: 첫 질문을 만든다 (AI 한도 1회) */
export const startMockInterview = async (applicationId: string) => {
  const res = await api.post<ApiResponse<MockInterviewSession>>("/ai/mock-interviews", { applicationId });
  return res.data;
};

/** 세션 목록 항목: 턴 본문 없이 지원 회사·포지션과 질문 수, 종합 점수 */
export type MockInterviewListItem = {
  id: string;
  status: MockInterviewSession["status"];
  score: number | null;
  applicationId: string;
  application: { companyName: string; position: string };
  questionCount: number;
  createdAt: string;
  updatedAt: string;
};

/** 내 모의 면접 세션 목록 (최근 시작 순, cursor 페이지) */
export const getMockInterviews = async (params: ListQuery = {}) => {
  const res = await api.get<ApiListResponse<MockInterviewListItem>>("/ai/mock-interviews", { params });
  return res.data;
};

export const getMockInterview = async (id: string) => {
  const res = await api.get<ApiResponse<MockInterviewSession>>(`/ai/mock-interviews/${id}`);
  return res.data;
};

/** 마지막 질문에 답변 → 피드백과 다음 질문 (AI 한도 1회). 마지막 질문이면 세션이 끝난다 */
export const answerMockInterview = async (id: string, answer: string) => {
  const res = await api.post<ApiResponse<MockInterviewSession>>(`/ai/mock-interviews/${id}/answers`, { answer });
  return res.data;
};
