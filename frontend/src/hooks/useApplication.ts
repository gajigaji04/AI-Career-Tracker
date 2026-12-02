import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getApplications,
  getApplicationStatusCounts,
  getApplication,
  createApplication,
  updateApplication,
  deleteApplication,
  getStatusHistory,
  getInterviews,
  createInterview,
  updateInterview,
  deleteInterview,
} from "../api/application";
import type { ApplicationListQuery, InterviewInput } from "../api/application";
import { getErrorMessage } from "../api/queryClient";
import { CALENDAR_QUERY_KEY } from "./useCalendar";
import { useCursorList } from "./useCursorList";
import { useToast } from "../components/common/Toast";

export const APPLICATIONS_QUERY_KEY = ["applications"] as const;
const historyKey = (id: string) => ["application-history", id] as const;
const interviewsKey = (id: string) => ["application-interviews", id] as const;

/** 지원 내역 전체 (대시보드 집계·AI 화면 선택 목록). 목록 화면은 useApplicationList */
export const useApplication = () => {
  return useQuery({
    queryKey: APPLICATIONS_QUERY_KEY,
    // queryFn 에 함수를 그대로 넘기면 React Query 의 context 가 조회 조건으로 들어가므로 감싼다
    queryFn: () => getApplications(),
  });
};

type ApplicationFilters = Omit<ApplicationListQuery, "cursor" | "limit">;

/** 지원 내역 목록 화면 (검색·단계 필터, "더 보기" 페이지네이션) */
export const useApplicationList = (filters: ApplicationFilters) =>
  useCursorList(APPLICATIONS_QUERY_KEY, getApplications, filters);

/** 단계별 지원 내역 수. 지원 내역을 바꾸면 ["applications"] 무효화로 같이 갱신된다 */
export const useApplicationStatusCounts = () => {
  return useQuery({
    queryKey: [...APPLICATIONS_QUERY_KEY, "status-counts"],
    queryFn: () => getApplicationStatusCounts(),
  });
};

/** 지원 내역 상세 (목록 키 아래에 두어 목록이 무효화될 때 같이 갱신) */
export const useApplicationDetail = (id: string) => {
  return useQuery({
    queryKey: [...APPLICATIONS_QUERY_KEY, "detail", id],
    queryFn: () => getApplication(id),
    enabled: !!id,
  });
};

export const useStatusHistory = (id: string) => {
  return useQuery({
    queryKey: historyKey(id),
    queryFn: () => getStatusHistory(id),
    enabled: !!id,
  });
};

export const useInterviews = (applicationId: string) => {
  return useQuery({
    queryKey: interviewsKey(applicationId),
    queryFn: () => getInterviews(applicationId),
    enabled: !!applicationId,
  });
};

export const useCreateApplication = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: createApplication,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      showToast("지원 내역을 추가했습니다.");
    },
    onError: () => {
      showToast("지원 내역 추가에 실패했습니다. 다시 시도해주세요.", "error");
    },
  });
};

export const useUpdateApplication = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof updateApplication>[1] }) =>
      updateApplication(id, data),
    onSuccess: (_response, { id }) => {
      queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: historyKey(id) });
      queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      showToast("지원 내역을 수정했습니다.");
    },
    onError: () => {
      showToast("지원 내역 수정에 실패했습니다. 다시 시도해주세요.", "error");
    },
  });
};

export const useDeleteApplication = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: deleteApplication,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: APPLICATIONS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      showToast("지원 내역을 삭제했습니다.");
    },
    onError: () => {
      showToast("지원 내역 삭제에 실패했습니다. 다시 시도해주세요.", "error");
    },
  });
};

/** 면접 일정 추가·수정·삭제. 성공하면 면접 목록과 캘린더를 다시 불러온다 */
const useInterviewMutation = <TVariables>(
  applicationId: string,
  mutationFn: (variables: TVariables) => Promise<unknown>,
  messages: { success: string; error: string },
) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: interviewsKey(applicationId) });
      queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      showToast(messages.success);
    },
    onError: (error) => {
      showToast(getErrorMessage(error, messages.error), "error");
    },
  });
};

export const useCreateInterview = (applicationId: string) =>
  useInterviewMutation(applicationId, (data: InterviewInput) => createInterview(applicationId, data), {
    success: "면접 일정을 추가했습니다.",
    error: "면접 일정 추가에 실패했습니다. 다시 시도해주세요.",
  });

export const useUpdateInterview = (applicationId: string) =>
  useInterviewMutation(
    applicationId,
    ({ interviewId, data }: { interviewId: string; data: Partial<InterviewInput> }) =>
      updateInterview(applicationId, interviewId, data),
    { success: "면접 일정을 수정했습니다.", error: "면접 일정 수정에 실패했습니다. 다시 시도해주세요." },
  );

export const useDeleteInterview = (applicationId: string) =>
  useInterviewMutation(applicationId, (interviewId: string) => deleteInterview(applicationId, interviewId), {
    success: "면접 일정을 삭제했습니다.",
    error: "면접 일정 삭제에 실패했습니다. 다시 시도해주세요.",
  });
