import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getResumes, uploadResume, deleteResume, getResumeAnalyses, analyzeResume } from "../api/resume";
import { getErrorMessage } from "../api/queryClient";
import { useToast } from "../components/common/Toast";
import { AI_USAGE_QUERY_KEY } from "./useAI";

const analysesKey = (resumeId: string) => ["resume-analyses", resumeId] as const;

export const useResumes = () => {
  return useQuery({
    queryKey: ["resumes"],
    queryFn: getResumes,
  });
};

export const useUploadResume = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: uploadResume,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["resumes"] });
      showToast("이력서를 업로드했습니다.");
    },
    // 형식·크기 오류는 서버 메시지("PDF, DOC, DOCX 파일만 ...")를 그대로 보여 준다
    onError: (error) => {
      showToast(getErrorMessage(error, "이력서 업로드에 실패했습니다. 다시 시도해주세요."), "error");
    },
  });
};

export const useDeleteResume = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: deleteResume,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["resumes"] });
      showToast("이력서를 삭제했습니다.");
    },
    onError: () => {
      showToast("이력서 삭제에 실패했습니다. 다시 시도해주세요.", "error");
    },
  });
};

/** 이력서의 AI 분석 기록 (최신순 10건) */
export const useResumeAnalyses = (resumeId: string | undefined) => {
  return useQuery({
    queryKey: analysesKey(resumeId ?? ""),
    queryFn: () => getResumeAnalyses(resumeId!),
    enabled: !!resumeId,
  });
};

export const useAnalyzeResume = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: analyzeResume,
    // 실패해도 서버에 FAILED 기록(사유)이 남으므로 성공·실패 모두 기록을 다시 받는다
    onSettled: (_data, _error, { resumeId }) => {
      queryClient.invalidateQueries({ queryKey: analysesKey(resumeId) });
      queryClient.invalidateQueries({ queryKey: AI_USAGE_QUERY_KEY });
    },
    onSuccess: () => {
      showToast("이력서 분석을 마쳤습니다.");
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "이력서 분석에 실패했습니다. 잠시 후 다시 시도해주세요."), "error");
    },
  });
};
