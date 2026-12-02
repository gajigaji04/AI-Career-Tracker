import { useMutation, useQueryClient } from "@tanstack/react-query";
import { getStudies, createStudy, updateStudy, deleteStudy } from "../api/study";
import type { StudyListQuery } from "../api/study";
import { CALENDAR_QUERY_KEY } from "./useCalendar";
import { useCursorList } from "./useCursorList";
import { useToast } from "../components/common/Toast";

export const STUDIES_QUERY_KEY = ["studies"] as const;

type StudyFilters = Omit<StudyListQuery, "cursor" | "limit">;

/** 학습 기록 목록 (검색·기간 필터, "더 보기" 페이지네이션) */
export const useStudyList = (filters: StudyFilters) => useCursorList(STUDIES_QUERY_KEY, getStudies, filters);

export const useCreateStudy = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: createStudy,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STUDIES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      showToast("학습 기록을 추가했습니다.");
    },
    onError: () => {
      showToast("학습 기록 추가에 실패했습니다. 다시 시도해주세요.", "error");
    },
  });
};

export const useUpdateStudy = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof updateStudy>[1] }) =>
      updateStudy(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STUDIES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      showToast("학습 기록을 수정했습니다.");
    },
    onError: () => {
      showToast("학습 기록 수정에 실패했습니다. 다시 시도해주세요.", "error");
    },
  });
};

export const useDeleteStudy = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: deleteStudy,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: STUDIES_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: CALENDAR_QUERY_KEY });
      showToast("학습 기록을 삭제했습니다.");
    },
    onError: () => {
      showToast("학습 기록 삭제에 실패했습니다. 다시 시도해주세요.", "error");
    },
  });
};
