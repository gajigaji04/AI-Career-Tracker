import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { generateCoverLetter, generateInterviewQuestions, getAiAnalyses, getAiUsage } from "../api/ai";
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
