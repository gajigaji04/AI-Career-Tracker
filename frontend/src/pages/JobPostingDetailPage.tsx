import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  useAnalyzeJobFit,
  useCreateApplicationFromJobPosting,
  useDeleteJobPosting,
  useFitAnalyses,
  useJobPosting,
  useUpdateJobPosting,
} from "../hooks/useJobPosting";
import { getErrorStatus } from "../api/queryClient";
import JobPostingForm from "../components/jobPostings/JobPostingForm";
import FitAnalysisPanel from "../components/jobPostings/FitAnalysisPanel";
import { deadlineInfo } from "../components/jobPostings/jobPostingDisplay";
import Badge from "../components/common/Badge";
import Button from "../components/common/Button";
import Card from "../components/common/Card";
import ConfirmDialog from "../components/common/ConfirmDialog";
import EmptyState from "../components/common/EmptyState";
import Icon from "../components/common/Icon";
import Modal from "../components/common/Modal";
import PageHeader from "../components/common/PageHeader";
import PageState from "../components/common/PageState";
import { formatDateLabel } from "../utils/date";
import styles from "./JobPostingDetailPage.module.css";

export default function JobPostingDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();

  const postingQuery = useJobPosting(id);
  const analysesQuery = useFitAnalyses(id);
  const updateJobPosting = useUpdateJobPosting();
  const deleteJobPosting = useDeleteJobPosting();
  const createApplication = useCreateApplicationFromJobPosting();
  const analyzeJobFit = useAnalyzeJobFit();

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);

  const posting = postingQuery.data?.data;
  const isNotFound = getErrorStatus(postingQuery.error) === 404;

  if (isNotFound) {
    return (
      <div className={styles.page}>
        <Card>
          <EmptyState
            icon="search"
            title="공고를 찾을 수 없습니다"
            message="삭제되었거나 접근할 수 없는 공고입니다."
            action={
              <Button variant="secondary" onClick={() => navigate("/app/job-postings")}>
                공고 목록으로
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const deadline = posting ? deadlineInfo(posting.deadlineAt) : null;

  return (
    <div className={styles.page}>
      <Link to="/app/job-postings" className={styles.back}>
        <Icon name="chevronLeft" size={16} />
        채용 공고
      </Link>

      <PageState
        isLoading={postingQuery.isLoading}
        isError={postingQuery.isError}
        errorMessage="공고를 불러오지 못했습니다."
        onRetry={() => void postingQuery.refetch()}
      >
        {posting && (
          <>
            <PageHeader
              title={`${posting.companyName} · ${posting.position}`}
              description={
                <span className={styles.headerMeta}>
                  {deadline ? (
                    <>
                      <span className="num">마감 {formatDateLabel(deadline.dateKey)}</span>
                      <Badge tone={deadline.tone} dot={false}>
                        {deadline.label}
                      </Badge>
                    </>
                  ) : (
                    <span>마감일 없음</span>
                  )}
                </span>
              }
              actions={
                <div className={styles.actions}>
                  {posting.applicationId ? (
                    <Button
                      variant="secondary"
                      icon="briefcase"
                      onClick={() => navigate(`/app/applications/${posting.applicationId}`)}
                    >
                      지원 내역 보기
                    </Button>
                  ) : (
                    <Button
                      icon="briefcase"
                      loading={createApplication.isPending}
                      onClick={() => createApplication.mutate(posting.id)}
                    >
                      지원 내역 만들기
                    </Button>
                  )}
                  <Button variant="secondary" icon="edit" onClick={() => setIsEditOpen(true)}>
                    수정
                  </Button>
                  <Button variant="ghost" icon="trash" className={styles.deleteBtn} onClick={() => setIsDeleteOpen(true)}>
                    삭제
                  </Button>
                </div>
              }
            />

            <div className={styles.layout}>
              <FitAnalysisPanel
                analyses={analysesQuery.data?.data ?? []}
                isLoading={analysesQuery.isLoading}
                isError={analysesQuery.isError}
                onRetryLoad={() => void analysesQuery.refetch()}
                isAnalyzing={analyzeJobFit.isPending}
                onAnalyze={() => analyzeJobFit.mutate(posting.id)}
              />

              <Card
                title="공고 본문"
                action={
                  posting.url && (
                    <a href={posting.url} target="_blank" rel="noopener noreferrer" className={styles.externalLink}>
                      원본 공고
                      <Icon name="externalLink" size={14} />
                    </a>
                  )
                }
              >
                <p className={styles.content}>{posting.content}</p>
              </Card>
            </div>
          </>
        )}
      </PageState>

      <Modal isOpen={isEditOpen} onClose={() => setIsEditOpen(false)} title="채용 공고 수정">
        {posting && (
          <JobPostingForm
            initialData={posting}
            submitting={updateJobPosting.isPending}
            onSubmit={(formData) =>
              updateJobPosting.mutate({ id: posting.id, data: formData }, { onSuccess: () => setIsEditOpen(false) })
            }
            onCancel={() => setIsEditOpen(false)}
          />
        )}
      </Modal>

      <ConfirmDialog
        isOpen={isDeleteOpen}
        title="채용 공고 삭제"
        message={
          posting && (
            <>
              <strong>
                {posting.companyName} · {posting.position}
              </strong>{" "}
              공고를 삭제할까요? AI 적합도 분석 기록도 함께 삭제됩니다. 이 공고로 만든 지원 내역은 남습니다.
            </>
          )
        }
        loading={deleteJobPosting.isPending}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={() => {
          if (!posting) return;
          deleteJobPosting.mutate(posting.id, {
            onSuccess: () => navigate("/app/job-postings", { replace: true }),
            onSettled: () => setIsDeleteOpen(false),
          });
        }}
      />
    </div>
  );
}
