import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";

import {
  agreeConsents,
  cancelRestore,
  changePassword,
  deleteAccount,
  getMe,
  getRestoreInfo,
  restoreAccount,
  updateProfile,
} from "../api/auth";
import type { Me } from "../api/auth";
import type { ApiResponse } from "../types/api";
import { getErrorMessage } from "../api/queryClient";
import { useToast } from "../components/common/Toast";

export const ME_QUERY_KEY = ["me"] as const;

export const useMe = () => {
  return useQuery({
    queryKey: ME_QUERY_KEY,
    queryFn: getMe,
    // 세션 확인이 실패한 결과가 있으면 화면이 바뀔 때(앱 → 로그인) 다시 묻지 않는다.
    // 다시 확인이 필요한 때(로그인 성공, 다시 시도)는 invalidate·refetch 로 명시적으로 한다.
    retryOnMount: false,
  });
};

/** 프로필 수정. 성공하면 응답으로 me 캐시를 바로 바꾸고(사이드바 이름 등) 서버 값으로 다시 확인한다 */
export const useUpdateProfile = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: updateProfile,
    onSuccess: (response) => {
      queryClient.setQueryData(ME_QUERY_KEY, response);
      queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
      showToast("프로필을 저장했습니다.");
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "프로필 저장에 실패했습니다. 다시 시도해주세요."), "error");
    },
  });
};

/** 약관·방침 재동의 (D1). 성공하면 me 캐시의 동의 상태를 바로 바꿔 재동의 화면을 닫는다 */
export const useAgreeConsents = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () => agreeConsents(),
    onSuccess: (response) => {
      queryClient.setQueryData<ApiResponse<Me>>(ME_QUERY_KEY, (old) =>
        old ? { ...old, data: { ...old.data, consent: response.data } } : old,
      );
      queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
};

export const useChangePassword = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      showToast("비밀번호를 저장했습니다. 다른 기기에서는 다시 로그인해야 합니다.");
      // 소셜 가입 계정이 처음 설정했으면 hasPassword 가 바뀐다
      queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "비밀번호 저장에 실패했습니다. 다시 시도해주세요."), "error");
    },
  });
};

/**
 * 회원 탈퇴 신청. 성공하면 남은 캐시를 비우고 로그인 화면으로 보내 삭제 예정일을 안내한다
 * (오류 표시는 호출한 화면이 맡는다)
 */
export const useDeleteAccount = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return useMutation({
    mutationFn: deleteAccount,
    onSuccess: (response) => {
      queryClient.clear();
      navigate("/login", {
        replace: true,
        state: { accountDeleted: true, deletionScheduledAt: response.data?.deletionScheduledAt },
      });
    },
  });
};

export const RESTORE_INFO_QUERY_KEY = ["account-restore"] as const;

/** 탈퇴 유예 계정 복구 확인 정보 (복구 확인 쿠키가 없거나 만료면 404 → 오류 화면) */
export const useRestoreInfo = () =>
  useQuery({
    queryKey: RESTORE_INFO_QUERY_KEY,
    queryFn: () => getRestoreInfo(),
    retry: false,
  });

/** 계정 복구 후 로그인. 성공하면 me 를 다시 받아 GuestOnly 가 앱으로 보낸다 (오류 표시는 화면이 맡는다) */
export const useRestoreAccount = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: () => restoreAccount(),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: RESTORE_INFO_QUERY_KEY });
      await queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
      showToast("계정을 복구했습니다. 다시 오신 걸 환영해요.");
    },
  });
};

/** 복구하지 않고 돌아가기: 복구 확인 쿠키를 지우고 로그인 화면으로 (쿠키 삭제가 실패해도 10분 뒤 만료된다) */
export const useCancelRestore = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  return useMutation({
    mutationFn: () => cancelRestore(),
    onSettled: () => {
      queryClient.removeQueries({ queryKey: RESTORE_INFO_QUERY_KEY });
      navigate("/login", { replace: true });
    },
  });
};
