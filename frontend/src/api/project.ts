import { api } from "./axios";
import type { ApiListResponse, ApiMessage, ApiResponse, ListQuery } from "../types/api";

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

/** techStack 은 정확히 일치하는 스택 하나 */
export type ProjectListQuery = ListQuery & {
  techStack?: string;
};

/** 등록일 최신순. q 는 제목·설명 검색 */
export const getProjects = async (params: ProjectListQuery = {}) => {
  const res = await api.get<ApiListResponse<Project>>("/projects", { params });
  return res.data;
};

/** 내 프로젝트에 쓰인 기술 스택 (필터 선택지) */
export const getProjectTechStacks = async () => {
  const res = await api.get<ApiResponse<string[]>>("/projects/tech-stacks");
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
