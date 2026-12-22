import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getGithubRepos, importGithubRepo } from "../api/github";
import { getErrorMessage } from "../api/queryClient";
import { useToast } from "../components/common/Toast";
import { PROJECTS_QUERY_KEY } from "./useProject";

export const GITHUB_REPOS_QUERY_KEY = ["github-repos"] as const;

/** 저장소 목록. 가져오기 창이 열려 있을 때만 요청한다 (GitHub 공개 API 한도를 아끼기 위해) */
export const useGithubRepos = (enabled: boolean) =>
  useQuery({
    queryKey: GITHUB_REPOS_QUERY_KEY,
    queryFn: () => getGithubRepos(),
    enabled,
    // 같은 창을 다시 열 때 바로 보여 주고, 1분이 지나면 새로 묻는다
    staleTime: 60_000,
  });

export const useImportGithubRepo = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (repoId: string) => importGithubRepo(repoId),
    onSuccess: () => {
      showToast("저장소를 프로젝트로 가져왔습니다.");
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "저장소를 가져오지 못했습니다. 다시 시도해주세요."), "error");
    },
    // 실패(이미 가져옴 409 등)여도 목록의 "가져옴" 표시를 서버 상태로 맞춘다
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: PROJECTS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: GITHUB_REPOS_QUERY_KEY });
    },
  });
};
