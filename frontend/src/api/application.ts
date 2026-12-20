import { api } from "./axios";
import type { ApiListResponse, ApiMessage, ApiResponse, ListQuery } from "../types/api";

export type ApplicationStatus = "APPLIED" | "DOCUMENT_PASS" | "INTERVIEW" | "FINAL_PASS" | "REJECTED";

/** 지원 내역 (GET /applications 응답 항목) */
export type Application = {
  id: string;
  companyName: string;
  position: string;
  status: ApplicationStatus;
  memo: string | null;
  appliedAt: string;
  /** 공고 마감일 */
  deadlineAt: string | null;
  /** 채용 공고에서 만든 지원 내역이면 원본 공고 ID */
  jobPostingId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type CreateApplicationInput = {
  companyName: string;
  position: string;
  status: ApplicationStatus;
  appliedAt?: string;
  /** "YYYY-MM-DD" */
  deadlineAt?: string;
  memo?: string;
};

/** 서버 수정 스키마가 strict 라 지원일(appliedAt)은 보낼 수 없다. 날짜를 null 로 보내면 지운다 */
export type UpdateApplicationInput = Partial<Omit<CreateApplicationInput, "appliedAt" | "deadlineAt">> & {
  deadlineAt?: string | null;
  /** 단계가 바뀔 때 변경 기록에 남길 메모 */
  statusMemo?: string;
};

/** 단계 변경 기록. 첫 행은 생성 시 최초 단계(fromStatus = null) */
export type StatusHistory = {
  id: string;
  applicationId: string;
  fromStatus: ApplicationStatus | null;
  toStatus: ApplicationStatus;
  memo: string | null;
  changedAt: string;
};

export type InterviewType = "ONLINE" | "OFFLINE" | "PHONE" | "OTHER";

export type Interview = {
  id: string;
  applicationId: string;
  round: number;
  type: InterviewType;
  scheduledAt: string;
  location: string | null;
  memo: string | null;
  createdAt: string;
  updatedAt: string;
};

export type InterviewInput = {
  round: number;
  type: InterviewType;
  /** 시간대를 포함한 ISO 문자열 */
  scheduledAt: string;
  location?: string | null;
  memo?: string | null;
};

export type ApplicationListQuery = ListQuery & {
  status?: ApplicationStatus;
};

/**
 * 지원일 최신순. q 는 회사명·직무·메모 검색.
 * 인자 없이 부르면 전체 목록 (대시보드·AI 화면)
 */
export const getApplications = async (params: ApplicationListQuery = {}) => {
  const res = await api.get<ApiListResponse<Application>>("/applications", { params });
  return res.data;
};

/** 단계별 지원 내역 수 (검색·필터와 무관한 전체 기준) */
export const getApplicationStatusCounts = async () => {
  const res = await api.get<ApiResponse<Record<ApplicationStatus, number>>>("/applications/status-counts");
  return res.data;
};

export const getApplication = async (id: string) => {
  const res = await api.get<ApiResponse<Application>>(`/applications/${id}`);
  return res.data;
};

export const createApplication = async (data: CreateApplicationInput) => {
  const res = await api.post<ApiResponse<Application>>("/applications", data);
  return res.data;
};

export const updateApplication = async (id: string, data: UpdateApplicationInput) => {
  const res = await api.patch<ApiResponse<Application>>(`/applications/${id}`, data);
  return res.data;
};

export const deleteApplication = async (id: string) => {
  const res = await api.delete<ApiMessage>(`/applications/${id}`);
  return res.data;
};

export const getStatusHistory = async (id: string) => {
  const res = await api.get<ApiResponse<StatusHistory[]>>(`/applications/${id}/history`);
  return res.data;
};

export const getInterviews = async (applicationId: string) => {
  const res = await api.get<ApiResponse<Interview[]>>(`/applications/${applicationId}/interviews`);
  return res.data;
};

export const createInterview = async (applicationId: string, data: InterviewInput) => {
  const res = await api.post<ApiResponse<Interview>>(`/applications/${applicationId}/interviews`, data);
  return res.data;
};

export const updateInterview = async (applicationId: string, interviewId: string, data: Partial<InterviewInput>) => {
  const res = await api.patch<ApiResponse<Interview>>(
    `/applications/${applicationId}/interviews/${interviewId}`,
    data,
  );
  return res.data;
};

export const deleteInterview = async (applicationId: string, interviewId: string) => {
  const res = await api.delete<ApiMessage>(`/applications/${applicationId}/interviews/${interviewId}`);
  return res.data;
};
