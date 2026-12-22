import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useApplication } from "../hooks/useApplication";
import {
  useAiAnalyses,
  useDeleteAiAnalysis,
  useGenerateCoverLetter,
  useGenerateInterviewQuestions,
  useUpdateAiAnalysis,
} from "../hooks/useAI";
import { flattenPages } from "../hooks/useCursorList";
import AiUsageNote from "../components/ai/AiUsageNote";
import AiRevisionList from "../components/ai/AiRevisionList";
import Badge from "../components/common/Badge";
import Button from "../components/common/Button";
import Card from "../components/common/Card";
import ConfirmDialog from "../components/common/ConfirmDialog";
import EmptyState from "../components/common/EmptyState";
import LoadMore from "../components/common/LoadMore";
import Icon from "../components/common/Icon";
import Modal from "../components/common/Modal";
import type { IconName } from "../components/common/Icon";
import PageHeader from "../components/common/PageHeader";
import PageState from "../components/common/PageState";
import Select from "../components/common/Select";
import Textarea from "../components/common/Textarea";
import Spinner from "../components/common/Spinner";
import { useToast } from "../components/common/Toast";
import { formatDate } from "../constants/application";
import { formatDateTimeLabel } from "../utils/date";
import type { Application } from "../api/application";
import type { AiAnalysis, AiAnalysisRevision, AiAnalysisType } from "../api/ai";
import styles from "./AIPage.module.css";

const TYPE_META: Record<AiAnalysisType, { label: string; icon: IconName; description: string }> = {
  COVER_LETTER: {
    label: "자소서 초안",
    icon: "fileText",
    description: "지원 회사·포지션과 내 학습·프로젝트 기록을 바탕으로 초안을 작성합니다.",
  },
  INTERVIEW_QUESTIONS: {
    label: "면접 질문",
    icon: "message",
    description: "포지션과 내 프로젝트·학습 기록을 바탕으로 예상 질문을 뽑습니다.",
  },
};

export default function AIPage() {
  const { data: appData, isLoading: isLoadingApps, isError: isAppsError, refetch } = useApplication();
  const [selectedAppId, setSelectedAppId] = useState("");
  const [activeResult, setActiveResult] = useState<AiAnalysis | null>(null);
  // 결과 본문: 편집본을 기본으로 보고, "원본" 으로 바꾸면 AI 원본을 본다
  const [showOriginal, setShowOriginal] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  // 되돌릴 이력 버전 (확인 창을 띄우는 동안)
  const [restoreTarget, setRestoreTarget] = useState<AiAnalysisRevision | null>(null);
  const { showToast } = useToast();

  const history = useAiAnalyses(selectedAppId);
  const updateAnalysis = useUpdateAiAnalysis(selectedAppId);
  const deleteAnalysis = useDeleteAiAnalysis(selectedAppId);
  const generateCoverLetter = useGenerateCoverLetter();
  const generateInterviewQuestions = useGenerateInterviewQuestions();

  const applications: Application[] = appData?.data ?? [];
  // 지원 내역을 바꾸는 동안 이전 지원의 기록이 잠깐 보이지 않도록 placeholder 는 비워서 본다
  const analyses: AiAnalysis[] = useMemo(
    () => (history.isPlaceholderData ? [] : flattenPages(history.data)),
    [history.data, history.isPlaceholderData],
  );
  const selectedApp = applications.find((a) => a.id === selectedAppId);

  const isGenerating = generateCoverLetter.isPending || generateInterviewQuestions.isPending;
  const pendingType: AiAnalysisType | null = generateCoverLetter.isPending
    ? "COVER_LETTER"
    : generateInterviewQuestions.isPending
      ? "INTERVIEW_QUESTIONS"
      : null;

  const handleGenerate = (type: "cover-letter" | "interview-questions") => {
    if (!selectedAppId) return;
    const mutation = type === "cover-letter" ? generateCoverLetter : generateInterviewQuestions;
    mutation.mutate(selectedAppId, {
      onSuccess: (res) => setActiveResult(res.data),
    });
  };

  const textOf = (item: AiAnalysis) => (showOriginal ? item.content : item.editedContent ?? item.content);

  const openEditor = () => {
    if (!activeResult) return;
    setDraft(textOf(activeResult));
    setIsEditing(true);
  };

  const saveEdit = () => {
    if (!activeResult || draft.trim() === "") return;
    updateAnalysis.mutate(
      { id: activeResult.id, editedContent: draft },
      {
        onSuccess: (res) => {
          setActiveResult(res.data);
          setShowOriginal(false);
          setIsEditing(false);
        },
      },
    );
  };

  const revertEdit = () => {
    if (!activeResult) return;
    updateAnalysis.mutate(
      { id: activeResult.id, editedContent: null },
      {
        onSuccess: (res) => {
          setActiveResult(res.data);
          setShowOriginal(false);
        },
      },
    );
  };

  const confirmRestore = () => {
    if (!activeResult || !restoreTarget) return;
    updateAnalysis.mutate(
      { id: activeResult.id, editedContent: restoreTarget.content },
      {
        onSuccess: (res) => {
          setActiveResult(res.data);
          setShowOriginal(false);
        },
        onSettled: () => setRestoreTarget(null),
      },
    );
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(
      () => showToast("클립보드에 복사했습니다."),
      () => showToast("복사하지 못했습니다. 직접 선택해 복사해주세요.", "error"),
    );
  };

  const renderResult = () => {
    if (isGenerating && pendingType) {
      return (
        <Card>
          <div className={styles.generating} aria-live="polite">
            <Spinner size={24} />
            <p className={styles.generatingTitle}>AI가 {TYPE_META[pendingType].label}을(를) 생성 중입니다</p>
            <p className={styles.generatingHint}>창을 닫지 말고 잠시만 기다려주세요.</p>
          </div>
        </Card>
      );
    }

    if (activeResult) {
      const meta = TYPE_META[activeResult.type];
      return (
        <Card
          title={
            <span className={styles.resultTitle}>
              <Icon name={meta.icon} size={18} />
              {meta.label}
            </span>
          }
          description={
            selectedApp
              ? `${selectedApp.companyName} · ${selectedApp.position} · ${formatDate(activeResult.createdAt)}`
              : formatDate(activeResult.createdAt)
          }
          action={
            <div className={styles.resultActions}>
              <Button variant="secondary" size="sm" icon="copy" onClick={() => copyToClipboard(textOf(activeResult))}>
                복사
              </Button>
              <Button variant="ghost" size="sm" icon="edit" onClick={openEditor}>
                편집
              </Button>
              {activeResult.editedContent && (
                <Button variant="ghost" size="sm" onClick={revertEdit} loading={updateAnalysis.isPending}>
                  편집 취소
                </Button>
              )}
              <Button variant="ghost" size="sm" icon="clock" onClick={() => setIsHistoryOpen(true)}>
                편집 이력
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon="trash"
                className={styles.deleteBtn}
                onClick={() => setIsDeleting(true)}
              >
                삭제
              </Button>
            </div>
          }
        >
          {activeResult.editedContent && (
            <div className={styles.segment} role="group" aria-label="표시할 본문">
              <button type="button" aria-pressed={!showOriginal} onClick={() => setShowOriginal(false)}>
                편집본
              </button>
              <button type="button" aria-pressed={showOriginal} onClick={() => setShowOriginal(true)}>
                원본
              </button>
            </div>
          )}
          <p className={styles.resultContent}>{textOf(activeResult)}</p>
          <p className={styles.disclaimer}>
            <Icon name="info" size={14} />
            AI가 만든 초안입니다. 사실과 다른 내용이 없는지 확인한 뒤 내 경험에 맞게 다듬어 사용하세요.
          </p>
        </Card>
      );
    }

    return (
      <Card>
        <EmptyState
          icon="sparkles"
          title={selectedAppId ? "생성할 항목을 선택하세요" : "지원 내역을 먼저 선택하세요"}
          message={
            selectedAppId
              ? "왼쪽에서 자소서 초안 또는 면접 질문을 생성하거나, 이전 생성 기록을 열어보세요."
              : "선택한 지원 내역을 바탕으로 자소서 초안과 예상 면접 질문을 만들어 드립니다."
          }
        />
      </Card>
    );
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="AI 도우미"
        description="지원 내역을 선택하면 자소서 초안과 예상 면접 질문을 AI가 생성해드립니다."
      />

      <PageState isLoading={isLoadingApps} isError={isAppsError} onRetry={() => void refetch()}>
        {applications.length === 0 ? (
          <Card>
            <EmptyState
              icon="briefcase"
              title="지원 내역이 필요합니다"
              message="AI 도우미는 지원 내역을 기준으로 동작합니다. 먼저 지원 현황에 지원한 회사를 추가하세요."
              action={
                <Link to="/app/applications" className={styles.linkButton}>
                  지원 현황으로 이동
                  <Icon name="chevronRight" size={16} />
                </Link>
              }
            />
          </Card>
        ) : (
          <div className={styles.layout}>
            <div className={styles.side}>
              <Card title="1. 지원 내역 선택">
                <Select
                  aria-label="지원 내역 선택"
                  placeholder="지원 내역을 선택하세요"
                  value={selectedAppId}
                  onChange={(e) => {
                    setSelectedAppId(e.target.value);
                    setActiveResult(null);
                  }}
                  options={applications.map((app) => ({
                    value: app.id,
                    label: `${app.companyName} · ${app.position}`,
                  }))}
                />
                {selectedApp && (
                  <div className={styles.selectedMeta}>
                    <Badge status={selectedApp.status} />
                    <span className="num">
                      지원일 {formatDate(selectedApp.appliedAt ?? selectedApp.createdAt)}
                    </span>
                  </div>
                )}
                {selectedApp?.jobPostingId && (
                  <p className={styles.postingNote}>연결된 공고 본문을 반영해 생성합니다.</p>
                )}
              </Card>

              <Card title="2. 생성하기">
                <div className={styles.actions}>
                  {(
                    [
                      ["COVER_LETTER", "cover-letter"],
                      ["INTERVIEW_QUESTIONS", "interview-questions"],
                    ] as const
                  ).map(([type, endpoint]) => (
                    <button
                      key={type}
                      type="button"
                      className={styles.actionTile}
                      onClick={() => handleGenerate(endpoint)}
                      disabled={!selectedAppId || isGenerating}
                    >
                      <span className={styles.actionIcon}>
                        {pendingType === type ? (
                          <Spinner size={16} tone="current" />
                        ) : (
                          <Icon name={TYPE_META[type].icon} size={18} />
                        )}
                      </span>
                      <span className={styles.actionText}>
                        <span className={styles.actionLabel}>
                          {type === "COVER_LETTER" ? "자소서 초안 생성" : "면접 질문 예측"}
                        </span>
                        <span className={styles.actionDesc}>{TYPE_META[type].description}</span>
                      </span>
                    </button>
                  ))}
                </div>
                <AiUsageNote features={["COVER_LETTER", "INTERVIEW_QUESTIONS"]} />
              </Card>

              {selectedAppId && (
                <Card title="이전 생성 기록" padding="none">
                  {history.isLoading || history.isPlaceholderData ? (
                    <div className={styles.historyLoading}>
                      <Spinner size={16} />
                    </div>
                  ) : history.isError && !history.isFetchNextPageError ? (
                    <div className={styles.historyEmpty} role="alert">
                      <p>생성 기록을 불러오지 못했습니다.</p>
                      <Button variant="secondary" size="sm" icon="refresh" onClick={() => void history.refetch()}>
                        다시 시도
                      </Button>
                    </div>
                  ) : analyses.length > 0 ? (
                    <>
                    <ul className={styles.history}>
                      {analyses.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            className={`${styles.historyItem} ${
                              activeResult?.id === item.id ? styles.historyActive : ""
                            }`}
                            aria-current={activeResult?.id === item.id ? "true" : undefined}
                            onClick={() => {
                              setActiveResult(item);
                              setShowOriginal(false);
                            }}
                          >
                            <span className={styles.historyMeta}>
                              <Icon name={TYPE_META[item.type].icon} size={14} />
                              <span className={styles.historyType}>{TYPE_META[item.type].label}</span>
                              <span className={`${styles.historyDate} num`}>
                                {formatDate(item.createdAt)}
                              </span>
                              {item.editedContent && <span className={styles.editedTag}>편집됨</span>}
                            </span>
                            <span className={styles.historyPreview}>{item.editedContent ?? item.content}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <LoadMore
                      hasNextPage={history.hasNextPage}
                      isFetchingNextPage={history.isFetchingNextPage}
                      isError={history.isFetchNextPageError}
                      onLoadMore={() => void history.fetchNextPage()}
                    />
                    </>
                  ) : (
                    <p className={styles.historyEmpty}>아직 생성된 기록이 없습니다.</p>
                  )}
                </Card>
              )}
            </div>

            <div className={styles.main}>{renderResult()}</div>
          </div>
        )}
      </PageState>

      <Modal isOpen={isEditing} onClose={() => setIsEditing(false)} title="결과 편집">
        <Textarea
          label="편집 내용"
          rows={14}
          maxLength={10000}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          hint="AI 원본은 그대로 남고, 여기서 고친 내용은 편집본으로 따로 저장됩니다."
        />
        <div className={styles.modalActions}>
          <Button variant="secondary" onClick={() => setIsEditing(false)}>
            취소
          </Button>
          <Button onClick={saveEdit} loading={updateAnalysis.isPending} disabled={draft.trim() === ""}>
            저장
          </Button>
        </div>
      </Modal>

      <Modal isOpen={isHistoryOpen && !!activeResult} onClose={() => setIsHistoryOpen(false)} title="편집 이력">
        {activeResult && (
          <AiRevisionList
            analysisId={activeResult.id}
            currentContent={activeResult.editedContent}
            onRestore={(revision) => {
              setIsHistoryOpen(false);
              setRestoreTarget(revision);
            }}
          />
        )}
      </Modal>

      <ConfirmDialog
        isOpen={!!restoreTarget}
        title="이 버전으로 되돌리기"
        message={
          restoreTarget
            ? `${formatDateTimeLabel(restoreTarget.createdAt)}에 저장한 내용으로 편집본을 바꿀까요? 지금 내용도 이력(또는 AI 원본)에 남아 있어 다시 되돌릴 수 있습니다.`
            : ""
        }
        confirmLabel="되돌리기"
        loading={updateAnalysis.isPending}
        onClose={() => setRestoreTarget(null)}
        onConfirm={confirmRestore}
      />

      <ConfirmDialog
        isOpen={isDeleting}
        title="AI 결과 삭제"
        message="이 생성 기록을 삭제할까요? 삭제한 기록은 되돌릴 수 없습니다. 오늘 사용 횟수는 줄지 않습니다."
        loading={deleteAnalysis.isPending}
        onClose={() => setIsDeleting(false)}
        onConfirm={() => {
          if (!activeResult) return;
          deleteAnalysis.mutate(activeResult.id, {
            onSuccess: () => setActiveResult(null),
            onSettled: () => setIsDeleting(false),
          });
        }}
      />
    </div>
  );
}
