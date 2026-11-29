import { api } from "./axios";
import type { ApiMessage, ApiResponse } from "../types/api";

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
  /** 면접 일시 */
  interviewAt: string | null;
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
  /** 시간대를 포함한 ISO 문자열 */
  interviewAt?: string;
  memo?: string;
};

/** 서버 수정 스키마가 strict 라 지원일(appliedAt)은 보낼 수 없다. 날짜를 null 로 보내면 지운다 */
export type UpdateApplicationInput = Partial<
  Omit<CreateApplicationInput, "appliedAt" | "deadlineAt" | "interviewAt">
> & {
  deadlineAt?: string | null;
  interviewAt?: string | null;
};

export const getApplications = async () => {
  const res = await api.get<ApiResponse<Application[]>>("/applications");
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
