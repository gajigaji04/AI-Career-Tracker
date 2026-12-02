import { useMemo, useState } from "react";
import {
  useStudyList,
  useCreateStudy,
  useUpdateStudy,
  useDeleteStudy,
} from "../hooks/useStudies";
import { flattenPages } from "../hooks/useCursorList";
import { useDebouncedValue } from "../hooks/useDebouncedValue";
import StudyForm from "../components/studies/StudyForm";
import StudyCard from "../components/studies/StudyCard";
import Modal from "../components/common/Modal";
import Button from "../components/common/Button";
import Card from "../components/common/Card";
import ConfirmDialog from "../components/common/ConfirmDialog";
import EmptyState from "../components/common/EmptyState";
import Input from "../components/common/Input";
import LoadMore from "../components/common/LoadMore";
import PageHeader from "../components/common/PageHeader";
import PageState from "../components/common/PageState";
import SegmentedControl from "../components/common/SegmentedControl";
import { STUDY_PERIOD_OPTIONS, studyPeriodRange } from "../constants/study";
import type { StudyPeriod } from "../constants/study";
import type { Study } from "../api/study";
import styles from "./StudiesPage.module.css";

export default function StudiesPage() {
  const [search, setSearch] = useState("");
  const [period, setPeriod] = useState<StudyPeriod>("all");
  const q = useDebouncedValue(search.trim());

  // 기간은 고를 때의 한국 날짜 기준으로 계산한다
  const filters = useMemo(() => ({ ...(q ? { q } : {}), ...studyPeriodRange(period) }), [q, period]);
  const list = useStudyList(filters);
  const createStudy = useCreateStudy();
  const updateStudy = useUpdateStudy();
  const deleteStudy = useDeleteStudy();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingStudy, setEditingStudy] = useState<Study | null>(null);
  const [deletingStudy, setDeletingStudy] = useState<Study | null>(null);

  const studies: Study[] = useMemo(() => flattenPages(list.data), [list.data]);
  const isFiltering = q !== "" || period !== "all";
  const hasAnyStudy = studies.length > 0 || isFiltering || search !== "";

  const resetFilters = () => {
    setSearch("");
    setPeriod("all");
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="학습 기록"
        description="공부한 내용을 기록하면 AI 도우미가 자소서·면접 준비에 활용합니다."
        actions={
          <Button icon="plus" onClick={() => setIsAddOpen(true)}>
            학습 기록 추가
          </Button>
        }
      />

      <PageState
        isLoading={list.isLoading}
        isError={list.isError && !list.isFetchNextPageError}
        onRetry={() => void list.refetch()}
      >
        {!hasAnyStudy ? (
          <Card>
            <EmptyState
              icon="book"
              title="아직 학습 기록이 없습니다"
              message="오늘 공부한 내용을 짧게라도 남겨보세요."
              action={
                <Button icon="plus" onClick={() => setIsAddOpen(true)}>
                  첫 기록 추가
                </Button>
              }
            />
          </Card>
        ) : (
          <>
            <div className={styles.toolbar}>
              <div className={styles.search}>
                <Input
                  type="search"
                  icon="search"
                  placeholder="제목, 내용, 카테고리 검색"
                  aria-label="학습 기록 검색"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className={styles.toolbarRight}>
                <span className={`${styles.resultCount} num`} aria-live="polite">
                  {studies.length}건{list.hasNextPage ? " 이상" : ""}
                </span>
                <SegmentedControl label="학습 기간" value={period} onChange={setPeriod} options={STUDY_PERIOD_OPTIONS} />
              </div>
            </div>

            {studies.length === 0 ? (
              <Card>
                <EmptyState
                  compact
                  icon="search"
                  title="조건에 맞는 학습 기록이 없습니다"
                  message="검색어나 기간을 바꿔보세요."
                  action={
                    <Button variant="secondary" size="sm" onClick={resetFilters}>
                      필터 초기화
                    </Button>
                  }
                />
              </Card>
            ) : (
              <div className={styles.grid}>
                {studies.map((study) => (
                  <StudyCard
                    key={study.id}
                    study={study}
                    onEdit={setEditingStudy}
                    onDelete={(id) => setDeletingStudy(studies.find((s) => s.id === id) ?? null)}
                  />
                ))}
              </div>
            )}

            <LoadMore
              hasNextPage={list.hasNextPage}
              isFetchingNextPage={list.isFetchingNextPage}
              isError={list.isFetchNextPageError}
              onLoadMore={() => void list.fetchNextPage()}
            />
          </>
        )}
      </PageState>

      <Modal isOpen={isAddOpen} onClose={() => setIsAddOpen(false)} title="학습 기록 추가">
        <StudyForm
          onSubmit={(formData) => {
            createStudy.mutate(
              formData,
              { onSuccess: () => setIsAddOpen(false) },
            );
          }}
          onCancel={() => setIsAddOpen(false)}
        />
      </Modal>

      <ConfirmDialog
        isOpen={!!deletingStudy}
        title="학습 기록 삭제"
        message={
          deletingStudy && (
            <>
              <strong>{deletingStudy.title}</strong> 기록을 삭제할까요?
            </>
          )
        }
        loading={deleteStudy.isPending}
        onClose={() => setDeletingStudy(null)}
        onConfirm={() => {
          if (!deletingStudy) return;
          deleteStudy.mutate(deletingStudy.id, { onSettled: () => setDeletingStudy(null) });
        }}
      />

      <Modal
        isOpen={!!editingStudy}
        onClose={() => setEditingStudy(null)}
        title="학습 기록 수정"
      >
        {editingStudy && (
          <StudyForm
            initialData={editingStudy}
            onSubmit={(formData) => {
              updateStudy.mutate(
                { id: editingStudy.id, data: formData },
                { onSuccess: () => setEditingStudy(null) },
              );
            }}
            onCancel={() => setEditingStudy(null)}
          />
        )}
      </Modal>
    </div>
  );
}
