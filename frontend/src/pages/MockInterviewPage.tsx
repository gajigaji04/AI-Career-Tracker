import { useState } from "react";
import { Link } from "react-router-dom";
import { useApplication } from "../hooks/useApplication";
import { useAnswerMockInterview, useStartMockInterview } from "../hooks/useAI";
import AiUsageNote from "../components/ai/AiUsageNote";
import Button from "../components/common/Button";
import Card from "../components/common/Card";
import EmptyState from "../components/common/EmptyState";
import Icon from "../components/common/Icon";
import PageHeader from "../components/common/PageHeader";
import PageState from "../components/common/PageState";
import Select from "../components/common/Select";
import Textarea from "../components/common/Textarea";
import type { Application } from "../api/application";
import type { MockInterviewSession } from "../api/ai";
import styles from "./MockInterviewPage.module.css";

const ANSWER_MAX = 3000;

export default function MockInterviewPage() {
  const { data: appData, isLoading, isError, refetch } = useApplication();
  const [applicationId, setApplicationId] = useState("");
  const [session, setSession] = useState<MockInterviewSession | null>(null);
  const [answer, setAnswer] = useState("");

  const startMutation = useStartMockInterview();
  const answerMutation = useAnswerMockInterview();

  const applications: Application[] = appData?.data ?? [];
  const selectedApp = applications.find((app) => app.id === applicationId);
  const turns = session?.turns ?? [];
  const lastTurn = turns[turns.length - 1];
  // 마지막 질문에 아직 답하지 않았고 세션이 진행 중이면 답변을 받는다
  const awaitingAnswer = session?.status === "IN_PROGRESS" && !!lastTurn && lastTurn.answer === null;

  const handleStart = () => {
    if (!applicationId) return;
    startMutation.mutate(applicationId, {
      onSuccess: (res) => {
        setSession(res.data);
        setAnswer("");
      },
    });
  };

  const handleAnswer = () => {
    if (!session || answer.trim() === "") return;
    answerMutation.mutate(
      { id: session.id, answer },
      {
        // 실패하면 setSession 을 건너뛰어 답변 내용이 그대로 남는다
        onSuccess: (res) => {
          setSession(res.data);
          setAnswer("");
        },
      },
    );
  };

  const resetSession = () => {
    setSession(null);
    setAnswer("");
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="모의 면접"
        description="지원 내역을 고르면 AI 면접관이 질문을 하고, 답변마다 피드백과 다음 질문을 줍니다."
      />

      <PageState isLoading={isLoading} isError={isError} onRetry={() => void refetch()}>
        {applications.length === 0 ? (
          <Card>
            <EmptyState
              icon="briefcase"
              title="지원 내역이 필요합니다"
              message="모의 면접은 지원 내역을 기준으로 질문합니다. 먼저 지원 현황에 지원한 회사를 추가하세요."
              action={
                <Link to="/app/applications" className={styles.linkButton}>
                  지원 현황으로 이동
                  <Icon name="chevronRight" size={16} />
                </Link>
              }
            />
          </Card>
        ) : (
          <div className={styles.stack}>
            <Card title="1. 지원 내역 선택">
              <Select
                aria-label="지원 내역 선택"
                placeholder="지원 내역을 선택하세요"
                value={applicationId}
                disabled={!!session}
                onChange={(e) => {
                  setApplicationId(e.target.value);
                  resetSession();
                }}
                options={applications.map((app) => ({
                  value: app.id,
                  label: `${app.companyName} · ${app.position}`,
                }))}
              />
              {selectedApp?.jobPostingId && (
                <p className={styles.hint}>연결된 공고 본문을 반영해 질문합니다.</p>
              )}
              {session && (
                <p className={styles.hint}>
                  진행 중인 면접을 바꾸려면 "새 모의 면접"을 먼저 누르세요. 지금은 이전 세션 목록을 불러오지 않아서 새로고침하면 진행 중인 면접은 화면에서 사라집니다.
                </p>
              )}
            </Card>

            <Card
              title="2. 면접 진행"
              action={
                session && session.status === "COMPLETED" ? null : !session ? (
                  <Button
                    size="sm"
                    icon="sparkles"
                    onClick={handleStart}
                    disabled={!applicationId}
                    loading={startMutation.isPending}
                  >
                    면접 시작
                  </Button>
                ) : null
              }
            >
              {!session && (
                <EmptyState
                  icon="message"
                  title={applicationId ? "면접을 시작하세요" : "지원 내역을 먼저 선택하세요"}
                  message="시작하면 첫 질문이 나옵니다. 질문은 최대 5개이며, 답변 한 건마다 AI 사용 횟수 1회가 차감됩니다."
                />
              )}

              {session && (
                <ol className={styles.turns} aria-label="질문과 답변">
                  {turns.map((turn) => (
                    <li key={turn.id} className={styles.turn}>
                      <p className={styles.turnLabel}>질문 {turn.seq}</p>
                      <p className={styles.question}>{turn.question}</p>
                      {turn.answer !== null && (
                        <div className={styles.answerBox}>
                          <p className={styles.turnLabel}>내 답변</p>
                          <p className={styles.answerText}>{turn.answer}</p>
                        </div>
                      )}
                      {turn.feedback && (
                        <div className={styles.feedbackBox}>
                          <p className={styles.turnLabel}>
                            <Icon name="info" size={14} />
                            피드백
                          </p>
                          <p className={styles.answerText}>{turn.feedback}</p>
                        </div>
                      )}
                    </li>
                  ))}
                </ol>
              )}

              {session && awaitingAnswer && (
                <div className={styles.answerForm}>
                  <Textarea
                    label="답변"
                    rows={6}
                    maxLength={ANSWER_MAX}
                    value={answer}
                    onChange={(e) => setAnswer(e.target.value)}
                    hint={`실제 면접처럼 구체적인 경험으로 답해보세요. ${answer.length}/${ANSWER_MAX}자`}
                  />
                  <div className={styles.actions}>
                    <Button
                      onClick={handleAnswer}
                      loading={answerMutation.isPending}
                      disabled={answer.trim() === ""}
                    >
                      답변 제출
                    </Button>
                  </div>
                </div>
              )}

              {session?.status === "COMPLETED" && (
                <div className={styles.finished}>
                  <p>모의 면접이 끝났습니다. (질문 {turns.length}개)</p>
                  <Button variant="secondary" onClick={resetSession}>
                    새 모의 면접
                  </Button>
                </div>
              )}
            </Card>

            <AiUsageNote features={["MOCK_INTERVIEW"]} />
          </div>
        )}
      </PageState>
    </div>
  );
}
