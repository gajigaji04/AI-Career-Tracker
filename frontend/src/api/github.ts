import { api } from "./axios";
import type { ApiResponse } from "../types/api";
import type { Project } from "./project";

/** 연결된 GitHub 계정의 공개 저장소 (서버가 GitHub 공개 API 로 조회, 토큰은 서버에도 저장하지 않는다) */
export type GithubRepo = {
  id: string;
  name: string;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  language: string | null;
  topics: string[];
  stars: number;
  fork: boolean;
  archived: boolean;
  updatedAt: string;
  /** 이미 가져왔으면 그 프로젝트 id */
  importedProjectId: string | null;
};

export type GithubRepoList =
  | { connected: false; login: null; repos: [] }
  | { connected: true; login: string; repos: GithubRepo[] };

export const getGithubRepos = async () => {
  const response = await api.get<ApiResponse<GithubRepoList>>("/github/repos");
  return response.data;
};

/** 저장소를 프로젝트로 가져온다 (서버가 연결된 계정의 공개 저장소인지 다시 확인, 같은 저장소는 409) */
export const importGithubRepo = async (repoId: string) => {
  const response = await api.post<ApiResponse<Project>>(`/github/repos/${encodeURIComponent(repoId)}/import`);
  return response.data;
};
