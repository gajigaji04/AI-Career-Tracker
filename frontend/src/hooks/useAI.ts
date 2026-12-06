import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  deleteAiAnalysis,
  generateCoverLetter,
  generateInterviewQuestions,
  getAiAnalyses,
  getAiUsage,
  updateAiAnalysis,
} from "../api/ai";
import { getErrorMessage } from "../api/queryClient";
import { useToast } from "../components/common/Toast";
import { useCursorList } from "./useCursorList";

/** 기능별 사용량 조회 키. 생성 요청이 끝나면(성공·실패 모두) 다시 받는다 */
export const AI_USAGE_QUERY_KEY = ["ai-usage"] as const;

export const useAiUsage = () => {
  return useQuery({
    queryKey: AI_USAGE_QUERY_KEY,
    queryFn: () => getAiUsage(),
  });
};

/** 지원 내역의 AI 생성 기록 ("더 보기" 페이지네이션). 생성 성공 시 ["ai-analyses", id] 를 무효화한다 */
export const useAiAnalyses = (applicationId: string) =>
  useCursorList(["ai-analyses", applicationId], (query) => getAiAnalyses(applicationId, query), {}, {
    enabled: !!applicationId,
  });

export const useGenerateCoverLetter = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: generateCoverLetter,
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: AI_USAGE_QUERY_KEY });
    },
    onSuccess: (_data, applicationId) => {
      queryClient.invalidateQueries({ queryKey: ["ai-analyses", applicationId] });
      showToast("자기소개서 초안을 생성했습니다.");
    },
    onError: (error) => {
      showToast(
        getErrorMessage(error, "자기소개서 생성에 실패했습니다. 잠시 후 다시 시도해주세요."),
        "error",
      );
    },
  });
};

export const useGenerateInterviewQuestions = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: generateInterviewQuestions,
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: AI_USAGE_QUERY_KEY });
    },
    onSuccess: (_data, applicationId) => {
      queryClient.invalidateQueries({ queryKey: ["ai-analyses", applicationId] });
      showToast("예상 면접 질문을 생성했습니다.");
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "면접 질문 생성에 실패했습니다. 잠시 후 다시 시도해주세요."), "error");
    },
  });
};

/** AI 결과 편집본 저장·취소. 같은 지원의 기록 목록을 새로 받는다 */
export const useUpdateAiAnalysis = (applicationId: string) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: ({ id, editedContent }: { id: string; editedContent: string | null }) =>
      updateAiAnalysis(id, editedContent),
    onSuccess: (_data, { editedContent }) => {
      queryClient.invalidateQueries({ queryKey: ["ai-analyses", applicationId] });
      showToast(editedContent === null ? "편집을 취소했습니다." : "편집 내용을 저장했습니다.");
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "저장하지 못했습니다. 다시 시도해주세요."), "error");
    },
  });
};

/** AI 결과 삭제. 사용 횟수는 줄지 않는다 (외부 호출이 없던 기록) */
export const useDeleteAiAnalysis = (applicationId: string) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (id: string) => deleteAiAnalysis(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["ai-analyses", applicationId] });
      showToast("AI 결과를 삭제했습니다.");
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "삭제하지 못했습니다. 다시 시도해주세요."), "error");
    },
  });
};
