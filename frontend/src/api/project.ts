import { api } from "./axios";
import type { ApiMessage, ApiResponse } from "../types/api";

export type Project = {
  id: string;
  title: string;
  description: string;
  techStack: string[];
  githubUrl: string | null;
  deployUrl: string | null;
  createdAt: string;
  updatedAt: string;
};

/** 기술 스택은 쉼표로 구분한 문자열로 보낸다 (서버에서 배열로 변환). URL 의 null 은 기존 값 삭제 */
export type CreateProjectInput = {
  title: string;
  description: string;
  githubUrl?: string | null;
  deployUrl?: string | null;
  techStack: string;
};

export type UpdateProjectInput = Partial<CreateProjectInput>;

export const getProjects = async () => {
  const res = await api.get<ApiResponse<Project[]>>("/projects");
  return res.data;
};

export const createProject = async (data: CreateProjectInput) => {
  const res = await api.post<ApiResponse<Project>>("/projects", data);
  return res.data;
};

export const updateProject = async (id: string, data: UpdateProjectInput) => {
  const res = await api.patch<ApiResponse<Project>>(`/projects/${id}`, data);
  return res.data;
};

export const deleteProject = async (id: string) => {
  const res = await api.delete<ApiMessage>(`/projects/${id}`);
  return res.data;
};
