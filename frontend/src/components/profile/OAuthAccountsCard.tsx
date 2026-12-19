import { useCallback, useState } from "react";

import { OAUTH_PROVIDER_KEYS, OAUTH_PROVIDER_LABELS, toProviderKey } from "../../api/oauth";
import type { OAuthProviderKey } from "../../api/oauth";
import { useOAuthAccounts, useUnlinkOAuthAccount } from "../../hooks/useOAuth";
import { formatDateLabel, toDateKey } from "../../utils/date";
import Card from "../common/Card";
import Badge from "../common/Badge";
import Button from "../common/Button";
import ConfirmDialog from "../common/ConfirmDialog";
import PageState from "../common/PageState";
import styles from "./AccountCards.module.css";

type OAuthAccountsCardProps = {
  /** false 면 소셜 가입 계정: 마지막 연결은 해제할 수 없다 (서버도 400 으로 막는다) */
  hasPassword: boolean;
};

/**
 * 연결된 소셜 로그인 목록과 해제. 새 연결은 소셜 로그인 화면에서 같은 이메일로 로그인하면
 * 자동으로 붙으므로(제공자가 확인한 이메일만) 여기서는 목록과 해제만 둔다.
 */
export default function OAuthAccountsCard({ hasPassword }: OAuthAccountsCardProps) {
  const accountsQuery = useOAuthAccounts();
  const unlink = useUnlinkOAuthAccount();
  const [target, setTarget] = useState<OAuthProviderKey | null>(null);
  const close = useCallback(() => setTarget(null), []);

  const accounts = accountsQuery.data?.data ?? [];
  const linked = new Map(accounts.map((account) => [toProviderKey(account.provider), account]));
  const isLastLoginMethod = !hasPassword && accounts.length <= 1;

  return (
    <Card
      title="소셜 로그인"
      description="연결된 서비스로 로그인할 수 있습니다. 가입 이메일과 같은 확인된 이메일로 소셜 로그인하면 자동으로 연결됩니다."
    >
      <PageState
        isLoading={accountsQuery.isPending}
        isError={accountsQuery.isError}
        onRetry={() => void accountsQuery.refetch()}
      >
        <ul className={styles.providerList}>
          {OAUTH_PROVIDER_KEYS.map((provider) => {
            const account = linked.get(provider);
            const label = OAUTH_PROVIDER_LABELS[provider];
            return (
              <li key={provider} className={styles.providerItem}>
                <div className={styles.providerInfo}>
                  <span className={styles.providerName}>{label}</span>
                  {account ? (
                    <span className={styles.providerMeta}>
                      {account.email ?? "이메일 없음"} ·{" "}
                      <span className="num">{formatDateLabel(toDateKey(account.createdAt))}</span> 연결
                    </span>
                  ) : (
                    <span className={styles.providerMeta}>연결되지 않음</span>
                  )}
                </div>
                {account ? (
                  <div className={styles.providerActions}>
                    <Badge tone="success">연결됨</Badge>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={isLastLoginMethod}
                      aria-label={`${label} 연결 해제`}
                      onClick={() => setTarget(provider)}
                    >
                      해제
                    </Button>
                  </div>
                ) : (
                  <Badge tone="neutral" dot={false}>
                    미연결
                  </Badge>
                )}
              </li>
            );
          })}
        </ul>
        {isLastLoginMethod && accounts.length === 1 && (
          <p className={styles.note}>
            비밀번호가 없는 계정은 마지막 소셜 로그인 연결을 해제할 수 없습니다. 아래에서 비밀번호를 먼저 설정해주세요.
          </p>
        )}
      </PageState>

      <ConfirmDialog
        isOpen={target !== null}
        title="소셜 로그인 연결 해제"
        message={target ? `${OAUTH_PROVIDER_LABELS[target]} 로그인 연결을 해제할까요? 다시 로그인하면 다시 연결됩니다.` : ""}
        confirmLabel="해제"
        loading={unlink.isPending}
        onClose={close}
        onConfirm={() => {
          if (target) unlink.mutate(target, { onSettled: close });
        }}
      />
    </Card>
  );
}
