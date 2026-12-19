import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  completeOAuthSignup,
  getOAuthAccounts,
  getOAuthProviders,
  getPendingOAuthSignup,
  unlinkOAuthAccount,
} from "../api/oauth";
import { getErrorMessage } from "../api/queryClient";
import { useToast } from "../components/common/Toast";
import { ME_QUERY_KEY } from "./useMe";

export const OAUTH_ACCOUNTS_QUERY_KEY = ["oauth-accounts"] as const;

/** 켜진 소셜 로그인 제공자 (실패하면 버튼만 숨긴다) */
export const useOAuthProviders = () =>
  useQuery({
    queryKey: ["oauth-providers"],
    queryFn: () => getOAuthProviders(),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

export const usePendingOAuthSignup = () =>
  useQuery({
    queryKey: ["oauth-pending"],
    queryFn: () => getPendingOAuthSignup(),
    retry: false,
  });

/** 소셜 가입 완료. 성공하면 me 를 다시 받아 라우트 가드가 앱으로 보내게 한다 */
export const useCompleteOAuthSignup = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: completeOAuthSignup,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
    },
  });
};

export const useOAuthAccounts = () =>
  useQuery({
    queryKey: OAUTH_ACCOUNTS_QUERY_KEY,
    queryFn: () => getOAuthAccounts(),
  });

export const useUnlinkOAuthAccount = () => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  return useMutation({
    mutationFn: unlinkOAuthAccount,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: OAUTH_ACCOUNTS_QUERY_KEY });
      showToast("소셜 로그인 연결을 해제했습니다.");
    },
    onError: (error) => {
      showToast(getErrorMessage(error, "연결 해제에 실패했습니다. 다시 시도해주세요."), "error");
    },
  });
};
