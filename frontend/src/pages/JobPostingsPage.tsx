import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  useCreateJobPosting,
  useDeleteJobPosting,
  useJobPostings,
  useUpdateJobPosting,
} from "../hooks/useJobPosting";
import JobPostingForm from "../components/jobPostings/JobPostingForm";
import { FIT_STATUS_META, deadlineInfo } from "../components/jobPostings/jobPostingDisplay";
import Badge from "../components/common/Badge";
import Button from "../components/common/Button";
import Card from "../components/common/Card";
import ConfirmDialog from "../components/common/ConfirmDialog";
import EmptyState from "../components/common/EmptyState";
import Input from "../components/common/Input";
import Modal from "../components/common/Modal";
import PageHeader from "../components/common/PageHeader";
import PageState from "../components/common/PageState";
import SegmentedControl from "../components/common/SegmentedControl";
import Table from "../components/common/Table";
import { useToast } from "../components/common/Toast";
import { getJobPosting } from "../api/jobPosting";
import type { JobPosting, JobPostingListItem, JobPostingSort } from "../api/jobPosting";
import styles from "./JobPostingsPage.module.css";

const SEARCH_DEBOUNCE_MS = 300;

const SORT_OPTIONS: { value: JobPostingSort; label: string }[] = [
  { value: "recent", label: "등록순" },
  { value: "deadline", label: "마감 임박순" },
];

function FitCell({ posting }: { posting: JobPostingListItem }) {
  const analysis = posting.latestAnalysis;
  if (!analysis) return <span className={styles.muted}>-</span>;
  if (analysis.status === "COMPLETED") return <span className={`${styles.score} num`}>{analysis.score}점</span>;
  const meta = FIT_STATUS_META[analysis.status];
  return <Badge tone={meta.tone}>{meta.label}</Badge>;
}

export default function JobPostingsPage() {
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<JobPostingSort>("recent");

  // 서버 검색이라 입력이 멈춘 뒤에 요청한다
  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, isLoading, isError, refetch } = useJobPostings({ q: q || undefined, sort });
  const createJobPosting = useCreateJobPosting();
  const updateJobPosting = useUpdateJobPosting();
  const deleteJobPosting = useDeleteJobPosting();
  const { showToast } = useToast();

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editing, setEditing] = useState<JobPosting | null>(null);
  const [loadingEditId, setLoadingEditId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<JobPostingListItem | null>(null);

  const postings = useMemo(() => data?.data ?? [], [data]);
  const isSearching = q !== "";
  // 검색 없이 비어 있으면 첫 등록 안내, 검색 결과가 비면 검색 안내
  const hasNoPostings = !isSearching && postings.length === 0;

  // 목록에는 본문이 없으므로 수정 창을 열 때 상세를 받아 온다
  const openEdit = async (posting: JobPostingListItem) => {
    setLoadingEditId(posting.id);
    try {
      const res = await getJobPosting(posting.id);
      setEditing(res.data);
    } catch {
      showToast("공고 내용을 불러오지 못했습니다. 다시 시도해주세요.", "error");
    } finally {
      setLoadingEditId(null);
    }
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="채용 공고"
        description="관심 있는 공고를 모아 마감일을 챙기고, 내 기록과 얼마나 맞는지 AI 로 확인하세요."
        actions={
          <Button icon="plus" onClick={() => setIsAddOpen(true)}>
            공고 등록
          </Button>
        }
      />

      <PageState isLoading={isLoading} isError={isError} onRetry={() => void refetch()}>
        {hasNoPostings ? (
          <Card>
            <EmptyState
              icon="clipboard"
              title="아직 등록한 공고가 없습니다"
              message="관심 있는 공고의 본문을 붙여 넣으면 마감일을 캘린더에서 보고 AI 적합도 분석을 받을 수 있습니다."
              action={
                <Button icon="plus" onClick={() => setIsAddOpen(true)}>
                  첫 공고 등록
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
                  placeholder="회사명, 직무명, 기술 키워드 검색"
                  aria-label="채용 공고 검색"
                  maxLength={100}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className={styles.toolbarRight}>
                <span className={`${styles.resultCount} num`} aria-live="polite">
                  {postings.length}건
                </span>
                <SegmentedControl label="정렬" value={sort} onChange={setSort} options={SORT_OPTIONS} />
              </div>
            </div>

            {postings.length === 0 ? (
              <Card>
                <EmptyState
                  compact
                  icon="search"
                  title="검색 결과가 없습니다"
                  message="회사명·직무명이나 공고 본문에 들어 있는 기술 키워드로 검색해 보세요."
                  action={
                    <Button variant="secondary" size="sm" onClick={() => setSearch("")}>
                      검색어 지우기
                    </Button>
                  }
                />
              </Card>
            ) : (
              <Card padding="none">
                <Table caption="채용 공고 목록">
                  <thead>
                    <tr>
                      <th scope="col">회사 · 직무</th>
                      <th scope="col">마감일</th>
                      <th scope="col">적합도</th>
                      <th scope="col">지원</th>
                      <th scope="col" className={styles.actionCol}>
                        <span className="sr-only">관리</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {postings.map((posting) => {
                      const deadline = deadlineInfo(posting.deadlineAt);
                      return (
                        <tr key={posting.id}>
                          <td>
                            <Link to={`/app/job-postings/${posting.id}`} className={styles.titleLink}>
                              <span className={styles.company}>{posting.companyName}</span>
                              <span className={styles.position}>{posting.position}</span>
                            </Link>
                          </td>
                          <td>
                            {deadline ? (
                              <span className={styles.deadline}>
                                <span className="num">{deadline.dateKey}</span>
                                <Badge tone={deadline.tone} dot={false}>
                                  {deadline.label}
                                </Badge>
                              </span>
                            ) : (
                              <span className={styles.muted}>-</span>
                            )}
                          </td>
                          <td>
                            <FitCell posting={posting} />
                          </td>
                          <td>
                            {posting.applicationId ? (
                              <Badge tone="primary">지원함</Badge>
                            ) : (
                              <span className={styles.muted}>-</span>
                            )}
                          </td>
                          <td className={styles.actionCol}>
                            <div className={styles.rowActions}>
                              <Button
                                variant="ghost"
                                size="sm"
                                icon="edit"
                                aria-label={`${posting.companyName} ${posting.position} 수정`}
                                title="수정"
                                loading={loadingEditId === posting.id}
                                onClick={() => void openEdit(posting)}
                              />
                              <Button
                                variant="ghost"
                                size="sm"
                                icon="trash"
                                aria-label={`${posting.companyName} ${posting.position} 삭제`}
                                title="삭제"
                                className={styles.deleteBtn}
                                onClick={() => setDeleting(posting)}
                              />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </Table>
              </Card>
            )}
          </>
        )}
      </PageState>

      <Modal isOpen={isAddOpen} onClose={() => setIsAddOpen(false)} title="채용 공고 등록">
        <JobPostingForm
          submitting={createJobPosting.isPending}
          onSubmit={(formData) =>
            createJobPosting.mutate(
              {
                ...formData,
                url: formData.url ?? undefined,
                deadlineAt: formData.deadlineAt ?? undefined,
              },
              { onSuccess: () => setIsAddOpen(false) },
            )
          }
          onCancel={() => setIsAddOpen(false)}
        />
      </Modal>

      <Modal isOpen={!!editing} onClose={() => setEditing(null)} title="채용 공고 수정">
        {editing && (
          <JobPostingForm
            initialData={editing}
            submitting={updateJobPosting.isPending}
            onSubmit={(formData) =>
              updateJobPosting.mutate({ id: editing.id, data: formData }, { onSuccess: () => setEditing(null) })
            }
            onCancel={() => setEditing(null)}
          />
        )}
      </Modal>

      <ConfirmDialog
        isOpen={!!deleting}
        title="채용 공고 삭제"
        message={
          deleting && (
            <>
              <strong>
                {deleting.companyName} · {deleting.position}
              </strong>{" "}
              공고를 삭제할까요? AI 적합도 분석 기록도 함께 삭제됩니다. 이 공고로 만든 지원 내역은 남습니다.
            </>
          )
        }
        loading={deleteJobPosting.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return;
          deleteJobPosting.mutate(deleting.id, { onSettled: () => setDeleting(null) });
        }}
      />
    </div>
  );
}
