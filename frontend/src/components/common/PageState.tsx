import Spinner from "./Spinner";
import Icon from "./Icon";
import Button from "./Button";
import styles from "./PageState.module.css";

type PageStateProps = {
  isLoading: boolean;
  isError?: boolean;
  errorMessage?: string;
  /** 주면 오류 화면에 "다시 시도" 버튼이 나온다 (예: query.refetch) */
  onRetry?: () => void;
  /** 레이아웃 밖(라우트 가드 등)에서 화면 전체 높이 가운데에 표시 */
  fullPage?: boolean;
  children: React.ReactNode;
};

export default function PageState({
  isLoading,
  isError,
  errorMessage,
  onRetry,
  fullPage = false,
  children,
}: PageStateProps) {
  const stateClass = `${styles.state} ${fullPage ? styles.fullPage : ""}`;

  if (isLoading) {
    return (
      <div className={stateClass} aria-live="polite">
        <Spinner size={22} />
        <span className={styles.loadingText}>불러오는 중...</span>
      </div>
    );
  }

  if (isError) {
    return (
      <div className={`${stateClass} ${styles.error}`} role="alert">
        <span className={styles.errorIcon}>
          <Icon name="alertCircle" size={20} />
        </span>
        <p className={styles.errorTitle}>데이터를 불러오지 못했습니다</p>
        <p className={styles.errorText}>
          {errorMessage ?? "잠시 후 다시 시도해주세요."}
        </p>
        {onRetry && (
          <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
            다시 시도
          </Button>
        )}
      </div>
    );
  }

  return <>{children}</>;
}
