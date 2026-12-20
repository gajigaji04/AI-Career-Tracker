import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useMe } from "../hooks/useMe";
import { getErrorStatus } from "../api/queryClient";
import PageState from "../components/common/PageState";
import ConsentGate from "../components/auth/ConsentGate";
import { getRedirectPath } from "./redirect";
import type { LoginRedirectState } from "./redirect";

const isUnauthenticated = (error: unknown) => {
  const status = getErrorStatus(error);
  return status === 401 || status === 403;
};

/** 로그인이 필요한 화면. 세션이 없으면 로그인 화면으로 보낸다 */
export function RequireAuth() {
  const location = useLocation();
  const { data, isPending, isError, error, refetch } = useMe();

  if (isError && isUnauthenticated(error)) {
    const state: LoginRedirectState = { from: location };
    return <Navigate to="/login" replace state={state} />;
  }

  // 서버·네트워크 오류는 로그아웃 상태가 아니므로 로그인 화면으로 보내지 않고 다시 시도하게 한다
  return (
    <PageState
      isLoading={isPending}
      isError={isError}
      errorMessage="로그인 상태를 확인하지 못했습니다. 잠시 후 다시 시도해주세요."
      onRetry={() => void refetch()}
      fullPage
    >
      {/* 현재 버전 약관·방침에 동의하지 않았으면 앱 대신 재동의 화면 (D1) */}
      {data?.data.consent?.required ? <ConsentGate /> : <Outlet />}
    </PageState>
  );
}

/** 로그인 전용 화면(로그인·회원가입). 이미 로그인했으면 원래 가려던 화면이나 대시보드로 보낸다 */
export function GuestOnly() {
  const location = useLocation();
  const { isPending, isSuccess } = useMe();

  if (isSuccess) {
    const from = (location.state as LoginRedirectState | null)?.from;
    return <Navigate to={getRedirectPath(from)} replace />;
  }

  // 세션 확인이 실패하면(로그아웃 상태·서버 오류 모두) 로그인 화면을 그대로 보여 준다
  return (
    <PageState isLoading={isPending} fullPage>
      <Outlet />
    </PageState>
  );
}
