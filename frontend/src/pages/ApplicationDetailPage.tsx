import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  useApplicationDetail,
  useCreateInterview,
  useDeleteApplication,
  useDeleteInterview,
  useInterviews,
  useStatusHistory,
  useUpdateApplication,
  useUpdateInterview,
} from "../hooks/useApplication";
import { getErrorStatus } from "../api/queryClient";
import type { Interview, StatusHistory } from "../api/application";
import ApplicationForm from "../components/applications/ApplicationForm";
import InterviewForm from "../components/applications/InterviewForm";
import Badge from "../components/common/Badge";
import Button from "../components/common/Button";
import Card from "../components/common/Card";
import ConfirmDialog from "../components/common/ConfirmDialog";
import EmptyState from "../components/common/EmptyState";
import Icon from "../components/common/Icon";
import Modal from "../components/common/Modal";
import PageHeader from "../components/common/PageHeader";
import PageState from "../components/common/PageState";
import { INTERVIEW_TYPE_LABEL, interviewRoundLabel } from "../constants/application";
import { formatDateLabel, toDateKey, toTimeLabel } from "../utils/date";
import styles from "./ApplicationDetailPage.module.css";

const dateLabel = (iso: string) => formatDateLabel(toDateKey(iso));
const dateTimeLabel = (iso: string) => `${dateLabel(iso)} ${toTimeLabel(iso)}`;

function StatusTimeline({ history }: { history: StatusHistory[] }) {
  return (
    <ol className={styles.timeline}>
      {history.map((item) => (
        <li key={item.id} className={styles.timelineItem}>
          <span className={styles.timelineDot} aria-hidden="true" />
          <div className={styles.timelineBody}>
            <div className={styles.timelineStatus}>
              {item.fromStatus ? (
                <>
                  <Badge status={item.fromStatus} dot={false} />
                  <Icon name="chevronRight" size={14} className={styles.timelineArrow} />
                  <Badge status={item.toStatus} />
                </>
              ) : (
                <>
                  <Badge status={item.toStatus} />
                  <span className={styles.timelineStart}>시작</span>
                </>
              )}
            </div>
            <time className={`${styles.timelineDate} num`} dateTime={item.changedAt}>
              {dateTimeLabel(item.changedAt)}
            </time>
            {item.memo && <p className={styles.timelineMemo}>{item.memo}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export default function ApplicationDetailPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();

  const applicationQuery = useApplicationDetail(id);
  const historyQuery = useStatusHistory(id);
  const interviewsQuery = useInterviews(id);
  const updateApplication = useUpdateApplication();
  const deleteApplication = useDeleteApplication();
  const createInterview = useCreateInterview(id);
  const updateInterview = useUpdateInterview(id);
  const deleteInterview = useDeleteInterview(id);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isInterviewAddOpen, setIsInterviewAddOpen] = useState(false);
  const [editingInterview, setEditingInterview] = useState<Interview | null>(null);
  const [deletingInterview, setDeletingInterview] = useState<Interview | null>(null);
  // "지난 일정" 판단 기준 시각 (화면을 연 시점)
  const [now] = useState(() => Date.now());

  const application = applicationQuery.data?.data;
  const history = historyQuery.data?.data ?? [];
  const interviews = interviewsQuery.data?.data ?? [];
  const nextRound = interviews.reduce((max, interview) => Math.max(max, interview.round), 0) + 1;

  if (getErrorStatus(applicationQuery.error) === 404) {
    return (
      <div className={styles.page}>
        <Card>
          <EmptyState
            icon="search"
            title="지원 내역을 찾을 수 없습니다"
            message="삭제되었거나 접근할 수 없는 지원 내역입니다."
            action={
              <Button variant="secondary" onClick={() => navigate("/app/applications")}>
                지원 현황으로
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <Link to="/app/applications" className={styles.back}>
        <Icon name="chevronLeft" size={16} />
        지원 현황
      </Link>

      <PageState
        isLoading={applicationQuery.isLoading}
        isError={applicationQuery.isError}
        errorMessage="지원 내역을 불러오지 못했습니다."
        onRetry={() => void applicationQuery.refetch()}
      >
        {application && (
          <>
            <PageHeader
              title={`${application.companyName} · ${application.position}`}
              description={
                <span className={styles.headerMeta}>
                  <Badge status={application.status} />
                  <span className="num">지원일 {dateLabel(application.appliedAt)}</span>
                </span>
              }
              actions={
                <div className={styles.actions}>
                  {application.jobPostingId && (
                    <Button
                      variant="secondary"
                      icon="clipboard"
                      onClick={() => navigate(`/app/job-postings/${application.jobPostingId}`)}
                    >
                      원본 공고
                    </Button>
                  )}
                  <Button variant="secondary" icon="edit" onClick={() => setIsEditOpen(true)}>
                    수정
                  </Button>
                  <Button
                    variant="ghost"
                    icon="trash"
                    className={styles.deleteBtn}
                    onClick={() => setIsDeleteOpen(true)}
                  >
                    삭제
                  </Button>
                </div>
              }
            />

            <div className={styles.layout}>
              <div className={styles.main}>
                <Card
                  title="면접 일정"
                  description="면접을 여러 차수로 등록하면 캘린더에 모두 표시됩니다."
                  action={
                    <Button size="sm" icon="plus" onClick={() => setIsInterviewAddOpen(true)}>
                      면접 추가
                    </Button>
                  }
                >
                  <PageState
                    isLoading={interviewsQuery.isLoading}
                    isError={interviewsQuery.isError}
                    errorMessage="면접 일정을 불러오지 못했습니다."
                    onRetry={() => void interviewsQuery.refetch()}
                  >
                    {interviews.length === 0 ? (
                      <EmptyState
                        compact
                        icon="calendar"
                        title="등록된 면접 일정이 없습니다"
                        message="면접 안내를 받으면 차수별로 추가해 보세요."
                      />
                    ) : (
                      <ul className={styles.interviewList}>
                        {interviews.map((interview) => {
                          const isPast = new Date(interview.scheduledAt).getTime() < now;
                          const label = interviewRoundLabel(interview.round);
                          return (
                            <li key={interview.id} className={styles.interview}>
                              <div className={styles.interviewMain}>
                                <div className={styles.interviewTitle}>
                                  <strong>{label}</strong>
                                  <Badge tone="neutral" dot={false}>
                                    {INTERVIEW_TYPE_LABEL[interview.type]}
                                  </Badge>
                                  {isPast && (
                                    <Badge tone="neutral" dot={false}>
                                      지난 일정
                                    </Badge>
                                  )}
                                </div>
                                <p className={`${styles.interviewDate} num`}>
                                  <Icon name="clock" size={14} />
                                  <time dateTime={interview.scheduledAt}>{dateTimeLabel(interview.scheduledAt)}</time>
                                </p>
                                {interview.location && <p className={styles.interviewMeta}>{interview.location}</p>}
                                {interview.memo && <p className={styles.interviewMemo}>{interview.memo}</p>}
                              </div>
                              <div className={styles.interviewActions}>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  icon="edit"
                                  aria-label={`${label} 수정`}
                                  title="수정"
                                  onClick={() => setEditingInterview(interview)}
                                />
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  icon="trash"
                                  aria-label={`${label} 삭제`}
                                  title="삭제"
                                  className={styles.deleteBtn}
                                  onClick={() => setDeletingInterview(interview)}
                                />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </PageState>
                </Card>

                <Card title="단계 변경 기록">
                  <PageState
                    isLoading={historyQuery.isLoading}
                    isError={historyQuery.isError}
                    errorMessage="단계 변경 기록을 불러오지 못했습니다."
                    onRetry={() => void historyQuery.refetch()}
                  >
                    {history.length === 0 ? (
                      <EmptyState compact icon="list" title="단계 변경 기록이 없습니다" />
                    ) : (
                      <StatusTimeline history={history} />
                    )}
                  </PageState>
                </Card>
              </div>

              <Card title="지원 정보" className={styles.side}>
                <dl className={styles.infoList}>
                  <div>
                    <dt>지원일</dt>
                    <dd className="num">{dateLabel(application.appliedAt)}</dd>
                  </div>
                  <div>
                    <dt>공고 마감일</dt>
                    <dd className="num">{application.deadlineAt ? dateLabel(application.deadlineAt) : "-"}</dd>
                  </div>
                  <div>
                    <dt>메모</dt>
                    <dd className={styles.memo}>{application.memo || "-"}</dd>
                  </div>
                </dl>
              </Card>
            </div>
          </>
        )}
      </PageState>

      <Modal isOpen={isEditOpen} onClose={() => setIsEditOpen(false)} title="지원 내역 수정">
        {application && (
          <ApplicationForm
            initialData={{
              companyName: application.companyName,
              position: application.position,
              status: application.status,
              deadlineAt: application.deadlineAt,
              memo: application.memo ?? undefined,
            }}
            onSubmit={(formData) =>
              updateApplication.mutate(
                { id: application.id, data: formData },
                { onSuccess: () => setIsEditOpen(false) },
              )
            }
            onCancel={() => setIsEditOpen(false)}
          />
        )}
      </Modal>

      <ConfirmDialog
        isOpen={isDeleteOpen}
        title="지원 내역 삭제"
        message={
          application && (
            <>
              <strong>
                {application.companyName} · {application.position}
              </strong>{" "}
              지원 내역을 삭제할까요? 면접 일정·단계 변경 기록·AI 기록도 함께 삭제됩니다.
            </>
          )
        }
        loading={deleteApplication.isPending}
        onClose={() => setIsDeleteOpen(false)}
        onConfirm={() => {
          if (!application) return;
          deleteApplication.mutate(application.id, {
            onSuccess: () => navigate("/app/applications", { replace: true }),
            onSettled: () => setIsDeleteOpen(false),
          });
        }}
      />

      <Modal isOpen={isInterviewAddOpen} onClose={() => setIsInterviewAddOpen(false)} title="면접 일정 추가">
        <InterviewForm
          defaultRound={nextRound}
          submitting={createInterview.isPending}
          onSubmit={(data) => createInterview.mutate(data, { onSuccess: () => setIsInterviewAddOpen(false) })}
          onCancel={() => setIsInterviewAddOpen(false)}
        />
      </Modal>

      <Modal isOpen={!!editingInterview} onClose={() => setEditingInterview(null)} title="면접 일정 수정">
        {editingInterview && (
          <InterviewForm
            initialData={editingInterview}
            submitting={updateInterview.isPending}
            onSubmit={(data) =>
              updateInterview.mutate(
                { interviewId: editingInterview.id, data },
                { onSuccess: () => setEditingInterview(null) },
              )
            }
            onCancel={() => setEditingInterview(null)}
          />
        )}
      </Modal>

      <ConfirmDialog
        isOpen={!!deletingInterview}
        title="면접 일정 삭제"
        message={
          deletingInterview && (
            <>
              <strong>{interviewRoundLabel(deletingInterview.round)}</strong> ({dateTimeLabel(deletingInterview.scheduledAt)})
              일정을 삭제할까요?
            </>
          )
        }
        loading={deleteInterview.isPending}
        onClose={() => setDeletingInterview(null)}
        onConfirm={() => {
          if (!deletingInterview) return;
          deleteInterview.mutate(deletingInterview.id, { onSettled: () => setDeletingInterview(null) });
        }}
      />
    </div>
  );
}
