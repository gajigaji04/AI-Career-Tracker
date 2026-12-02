import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  analyzeJobFit,
  createApplicationFromJobPosting,
  createJobPosting,
  deleteJobPosting,
  getFitAnalyses,
  getJobPosting,
  getJobPostings,
  updateJobPosting,
} from "../api/jobPosting";
import type { JobPostingQuery, UpdateJobPostingInput } from "../api/jobPosting";
import { AI_USAGE_QUERY_KEY } from "./useAI";
import { getErrorMessage } from "../api/queryClient";
import { useToast } from "../components/common/Toast";
import { CALENDAR_QUERY_KEY } from "./useCalendar";

export const JOB_POSTINGS_QUERY_KEY = ["job-postings"] as const;
const fitAnalysesKey = (id: string) => ["job-fit-analyses", id] as const;

/** 공고 목록. 검색어·정렬을 바꾸는 동안 이전 결과를 유지해 화면이 깜빡이지 않게 한다 */
export const useJobPostings = (query: JobPostingQuery) => {
  return useQuery({
    queryKey: [...JOB_POSTINGS_QUERY_KEY, "list", query],
    queryFn: () => getJobPostings(query),
    placeholderData: keepPreviousData,
  });
};

export const useJobPosting = (id: string) => {
  return useQuery({
    queryKey: [...JOB_POSTINGS_QUERY_KEY, "detail", id],
    queryFn: () => getJobPosting(id),
    enabled: !!id,
  });
};

export const useCreateJobPosting = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: createJobPosting,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: JOB_POSTINGS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      showToast("채용 공고를 등록했습니다.");
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "채용 공고 등록에 실패했습니다. 다시 시도해주세요."), "error");
    },
  });
};

export const useUpdateJobPosting = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateJobPostingInput }) => updateJobPosting(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: JOB_POSTINGS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      showToast("채용 공고를 수정했습니다.");
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "채용 공고 수정에 실패했습니다. 다시 시도해주세요."), "error");
    },
  });
};

export const useDeleteJobPosting = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: deleteJobPosting,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: JOB_POSTINGS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      // 연결된 지원 내역의 공고 연결이 해제된다
      queryClient.invalidateQueries({ queryKey: ["applications"] });
      showToast("채용 공고를 삭제했습니다.");
    },
    onError: () => {
      showToast("채용 공고 삭제에 실패했습니다. 다시 시도해주세요.", "error");
    },
  });
};

export const useCreateApplicationFromJobPosting = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: createApplicationFromJobPosting,
    onSettled: () => {
      // 409(이미 있음)여도 목록을 새로 받아 "지원 현황에서 보기" 로 바뀌게 한다
      queryClient.invalidateQueries({ queryKey: JOB_POSTINGS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: ["applications"] });
      queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
    },
    onSuccess: () => {
      showToast("지원 내역을 만들었습니다.");
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "지원 내역을 만들지 못했습니다. 다시 시도해주세요."), "error");
    },
  });
};

export const useFitAnalyses = (id: string) => {
  return useQuery({
    queryKey: fitAnalysesKey(id),
    queryFn: () => getFitAnalyses(id),
    enabled: !!id,
  });
};

export const useAnalyzeJobFit = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: analyzeJobFit,
    // 실패해도 서버에 FAILED 기록이 남으므로 성공·실패 모두 기록을 다시 받는다
    onSettled: (_data, _error, id) => {
      queryClient.invalidateQueries({ queryKey: fitAnalysesKey(id) });
      queryClient.invalidateQueries({ queryKey: [...JOB_POSTINGS_QUERY_KEY, "list"] });
      queryClient.invalidateQueries({ queryKey: AI_USAGE_QUERY_KEY });
    },
    onSuccess: () => {
      showToast("적합도 분석을 마쳤습니다.");
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "적합도 분석에 실패했습니다. 잠시 후 다시 시도해주세요."), "error");
    },
  });
};
