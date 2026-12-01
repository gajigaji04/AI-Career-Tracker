import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { getMe, updateProfile } from "../api/auth";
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
