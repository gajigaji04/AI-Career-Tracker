import { Link } from "react-router-dom";

import { getErrorMessage } from "../api/queryClient";
import { useCancelRestore, useRestoreAccount, useRestoreInfo } from "../hooks/useMe";
import { formatDateLabel, toDateKey } from "../utils/date";
import AuthLayout from "../components/layouts/AuthLayout";
import PageState from "../components/common/PageState";
import Button from "../components/common/Button";
import Icon from "../components/common/Icon";
import loginStyles from "./LoginPage.module.css";
import styles from "./AccountRestorePage.module.css";

/**
 * 탈퇴 유예 계정 복구 확인 (/account/restore). 로그인·소셜 로그인에서 탈퇴 신청한 계정으로 확인되면
 * 서버가 복구 확인 쿠키(10분)를 심고 이 화면으로 보낸다. 복구하면 me 가 갱신돼 GuestOnly 가 앱으로 보낸다.
 */
export default function AccountRestorePage() {
  const infoQuery = useRestoreInfo();
  const restore = useRestoreAccount();
  const cancel = useCancelRestore();
  const info = infoQuery.data?.data;
  const isBusy = restore.isPending || cancel.isPending;

  return (
    <AuthLayout>
      <div className={loginStyles.card}>
        <div className={loginStyles.header}>
          <h1 className={loginStyles.title}>계정 복구</h1>
          <p className={loginStyles.subtitle}>탈퇴를 신청한 계정입니다.</p>
        </div>

        <PageState
          isLoading={infoQuery.isPending}
          isError={infoQuery.isError}
          errorMessage="복구 요청이 없거나 만료되었습니다. 다시 로그인해주세요."
        >
          {info && (
            <div className={loginStyles.form}>
              <dl className={styles.summary}>
                <div>
                  <dt>이메일</dt>
                  <dd>{info.email}</dd>
                </div>
                <div>
                  <dt>삭제 예정일</dt>
                  <dd className="num">{formatDateLabel(toDateKey(info.deletionScheduledAt))}</dd>
                </div>
              </dl>

              <p className={styles.description}>
                복구하면 탈퇴 신청이 취소되고 기존 데이터를 그대로 이용할 수 있습니다. 복구하지 않으면 삭제
                예정일에 계정과 모든 데이터가 삭제됩니다. 탈퇴 때 지운 휴대폰 번호는 복구되지 않습니다.
              </p>

              {restore.isError && (
                <p className={loginStyles.error} role="alert">
                  <Icon name="alertCircle" size={16} />
                  {getErrorMessage(restore.error, "계정을 복구하지 못했습니다. 다시 로그인해주세요.")}
                </p>
              )}

              <Button
                fullWidth
                loading={restore.isPending}
                disabled={isBusy}
                className={loginStyles.submit}
                onClick={() => restore.mutate()}
              >
                계정 복구하고 로그인
              </Button>
              <Button variant="secondary" fullWidth disabled={isBusy} onClick={() => cancel.mutate()}>
                복구하지 않기
              </Button>
            </div>
          )}
        </PageState>

        <p className={loginStyles.footer}>
          <Link to="/login" className={loginStyles.link}>
            로그인 화면으로
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
