import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  answerMockInterview,
  getMockInterview,
  getMockInterviews,
  startMockInterview,
  deleteAiAnalysis,
  generateCoverLetter,
  generateInterviewQuestions,
  getAiAnalyses,
  getAiAnalysisRevisions,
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

/** AI 결과 편집 이력 키. 편집 저장·취소가 성공하면 무효화한다 */
export const aiRevisionsKey = (analysisId: string) => ["ai-analysis-revisions", analysisId] as const;

/** AI 결과 편집 이력 ("더 보기" 페이지네이션). 창을 열었을 때만 받는다 */
export const useAiAnalysisRevisions = (analysisId: string, enabled: boolean) =>
  useCursorList(aiRevisionsKey(analysisId), (query) => getAiAnalysisRevisions(analysisId, query), {}, {
    enabled: enabled && !!analysisId,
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
    onSuccess: (_data, { id, editedContent }) => {
      queryClient.invalidateQueries({ queryKey: ["ai-analyses", applicationId] });
      queryClient.invalidateQueries({ queryKey: aiRevisionsKey(id) });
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

/** 모의 면접 세션 목록 키. 시작·답변이 성공하면 무효화한다 (상태·질문 수가 바뀜) */
export const MOCK_INTERVIEWS_QUERY_KEY = ["mock-interviews"] as const;

/** 내 모의 면접 세션 목록 ("더 보기" 페이지네이션) */
export const useMockInterviews = () =>
  useCursorList(MOCK_INTERVIEWS_QUERY_KEY, (query) => getMockInterviews(query), {});

/** 지난 세션 열기 (질문·답변·피드백 전체를 받는다) */
export const useOpenMockInterview = () => {
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (id: string) => getMockInterview(id),
    onError: (error) => {
      showToast(getErrorMessage(error, "모의 면접을 불러오지 못했습니다. 다시 시도해주세요."), "error");
    },
  });
};

/** 모의 면접 시작 (첫 질문). 성공·실패 모두 사용량을 다시 받는다 */
export const useStartMockInterview = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: (applicationId: string) => startMockInterview(applicationId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: MOCK_INTERVIEWS_QUERY_KEY });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: AI_USAGE_QUERY_KEY });
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "모의 면접을 시작하지 못했습니다. 잠시 후 다시 시도해주세요."), "error");
    },
  });
};

/** 모의 면접 답변 제출 (피드백·다음 질문). 실패하면 화면의 답변 내용은 그대로 남는다 */
export const useAnswerMockInterview = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: ({ id, answer }: { id: string; answer: string }) => answerMockInterview(id, answer),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: MOCK_INTERVIEWS_QUERY_KEY });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: AI_USAGE_QUERY_KEY });
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "답변을 저장하지 못했습니다. 잠시 후 다시 시도해주세요."), "error");
    },
  });
};
