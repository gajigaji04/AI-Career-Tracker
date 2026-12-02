import Button from "./Button";
import styles from "./LoadMore.module.css";

type LoadMoreProps = {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  /** 다음 페이지 요청이 실패했는지 (첫 페이지 오류는 PageState 가 보여준다) */
  isError: boolean;
  onLoadMore: () => void;
};

/** 목록 아래 "더 보기" 버튼. 다음 페이지가 없으면 아무것도 그리지 않는다 */
export default function LoadMore({ hasNextPage, isFetchingNextPage, isError, onLoadMore }: LoadMoreProps) {
  if (!hasNextPage) return null;

  return (
    <div className={styles.loadMore}>
      {isError && !isFetchingNextPage && (
        <p className={styles.error} role="alert">
          다음 목록을 불러오지 못했습니다.
        </p>
      )}
      <Button
        variant="secondary"
        icon={isError ? "refresh" : undefined}
        loading={isFetchingNextPage}
        onClick={onLoadMore}
      >
        {isError ? "다시 시도" : "더 보기"}
      </Button>
    </div>
  );
}
