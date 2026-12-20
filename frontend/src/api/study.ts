import { api } from "./axios";
import type { ApiListResponse, ApiMessage, ApiResponse, ListQuery } from "../types/api";

export type Study = {
  id: string;
  title: string;
  content: string;
  category: string;
  /** 분 단위 */
  studyTime: number;
  studyDate: string;
  createdAt: string;
};

export type CreateStudyInput = {
  title: string;
  content: string;
  category: string;
  studyTime: number;
  studyDate: string;
};

export type UpdateStudyInput = Partial<CreateStudyInput>;

/** 학습 날짜 범위 (YYYY-MM-DD, 양 끝 포함) */
export type StudyListQuery = ListQuery & {
  from?: string;
  to?: string;
};

/** 학습 날짜 최신순. q 는 제목·내용·카테고리 검색 */
export const getStudies = async (params: StudyListQuery = {}) => {
  const res = await api.get<ApiListResponse<Study>>("/studies", { params });
  return res.data;
};

export const createStudy = async (data: CreateStudyInput) => {
  const res = await api.post<ApiResponse<Study>>("/studies", data);
  return res.data;
};

export const updateStudy = async (id: string, data: UpdateStudyInput) => {
  const res = await api.patch<ApiResponse<Study>>(`/studies/${id}`, data);
  return res.data;
};

export const deleteStudy = async (id: string) => {
  const res = await api.delete<ApiMessage>(`/studies/${id}`);
  return res.data;
};
