import { api } from "./axios";
import type { ApiMessage, ApiResponse } from "../types/api";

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

export const getStudies = async () => {
  const res = await api.get<ApiResponse<Study[]>>("/studies");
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
