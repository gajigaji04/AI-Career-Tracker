import { useMemo } from "react";
import { useAiAnalysisRevisions } from "../../hooks/useAI";
import { flattenPages } from "../../hooks/useCursorList";
import type { AiAnalysisRevision } from "../../api/ai";
import { formatDateTimeLabel } from "../../utils/date";
import Badge from "../common/Badge";
import Button from "../common/Button";
import EmptyState from "../common/EmptyState";
import LoadMore from "../common/LoadMore";
import PageState from "../common/PageState";
import styles from "./AiRevisionList.module.css";

type AiRevisionListProps = {
  analysisId: string;
  /** 지금 편집본 (없으면 null). 같은 내용인 가장 최근 이력에 "현재" 표시 */
  currentContent: string | null;
  onRestore: (revision: AiAnalysisRevision) => void;
};

/** AI 결과 편집 이력 목록 (편집 이력 창 안에서 쓴다) */
export default function AiRevisionList({ analysisId, currentContent, onRestore }: AiRevisionListProps) {
  const revisions = useAiAnalysisRevisions(analysisId, true);
  const items = useMemo(() => flattenPages(revisions.data), [revisions.data]);
  const currentId = currentContent === null ? null : items.find((item) => item.content === currentContent)?.id;

  return (
    <PageState
      isLoading={revisions.isLoading}
      isError={revisions.isError && !revisions.isFetchNextPageError}
      onRetry={() => void revisions.refetch()}
    >
      {items.length === 0 ? (
        <EmptyState
          icon="edit"
          title="아직 편집 이력이 없습니다"
          message="편집 내용을 저장하면 저장할 때마다 여기에 버전이 남습니다 (최근 20개)."
        />
      ) : (
        <>
          <p className={styles.hint}>최근 20개까지 남습니다. 되돌린 내용도 새 버전으로 남아서 다시 되돌릴 수 있습니다.</p>
          <ol className={styles.list} aria-label="편집 이력">
            {items.map((item) => {
              const isCurrent = item.id === currentId;
              return (
                <li key={item.id} className={styles.item}>
                  <div className={styles.itemHeader}>
                    <span className={`${styles.time} num`}>{formatDateTimeLabel(item.createdAt)}</span>
                    {isCurrent && <Badge tone="primary">현재 편집본</Badge>}
                    <Button
                      size="sm"
                      variant="secondary"
                      className={styles.restore}
                      disabled={isCurrent}
                      onClick={() => onRestore(item)}
                    >
                      이 버전으로 되돌리기
                    </Button>
                  </div>
                  <p className={styles.preview}>{item.content}</p>
                </li>
              );
            })}
          </ol>
          <LoadMore
            hasNextPage={revisions.hasNextPage}
            isFetchingNextPage={revisions.isFetchingNextPage}
            isError={revisions.isFetchNextPageError}
            onLoadMore={() => void revisions.fetchNextPage()}
          />
        </>
      )}
    </PageState>
  );
}
