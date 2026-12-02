import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { createProject, getProjects, getProjectTechStacks, updateProject, deleteProject } from "../api/project";
import type { ProjectListQuery } from "../api/project";
import { useCursorList } from "./useCursorList";
import { useToast } from "../components/common/Toast";

export const PROJECTS_QUERY_KEY = ["projects"] as const;

type ProjectFilters = Omit<ProjectListQuery, "cursor" | "limit">;

/** 프로젝트 목록 (검색·기술 스택 필터, "더 보기" 페이지네이션) */
export const useProjectList = (filters: ProjectFilters) => useCursorList(PROJECTS_QUERY_KEY, getProjects, filters);

/** 기술 스택 필터 선택지. 프로젝트를 바꾸면 ["projects"] 무효화로 같이 갱신된다 */
export const useProjectTechStacks = () => {
  return useQuery({
    queryKey: [...PROJECTS_QUERY_KEY, "tech-stacks"],
    queryFn: () => getProjectTechStacks(),
  });
};

export const useCreateProject = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: createProject,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PROJECTS_QUERY_KEY });
      showToast("프로젝트를 추가했습니다.");
    },
    onError: () => {
      showToast("프로젝트 추가에 실패했습니다. 다시 시도해주세요.", "error");
    },
  });
};

export const useUpdateProject = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof updateProject>[1] }) =>
      updateProject(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PROJECTS_QUERY_KEY });
      showToast("프로젝트를 수정했습니다.");
    },
    onError: () => {
      showToast("프로젝트 수정에 실패했습니다. 다시 시도해주세요.", "error");
    },
  });
};

export const useDeleteProject = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: deleteProject,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: PROJECTS_QUERY_KEY });
      showToast("프로젝트를 삭제했습니다.");
    },
    onError: () => {
      showToast("프로젝트 삭제에 실패했습니다. 다시 시도해주세요.", "error");
    },
  });
};
