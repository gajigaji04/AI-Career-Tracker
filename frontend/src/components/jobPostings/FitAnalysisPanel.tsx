import { useState } from "react";
import type { JobFitAnalysis } from "../../api/jobPosting";
import AiUsageNote from "../ai/AiUsageNote";
import Badge from "../common/Badge";
import Button from "../common/Button";
import Card from "../common/Card";
import EmptyState from "../common/EmptyState";
import Icon from "../common/Icon";
import PageState from "../common/PageState";
import Spinner from "../common/Spinner";
import { FIT_STATUS_META, formatDateTime, scoreTone } from "./jobPostingDisplay";
import styles from "./FitAnalysisPanel.module.css";

type FitAnalysisPanelProps = {
  analyses: JobFitAnalysis[];
  isLoading: boolean;
  isError: boolean;
  onRetryLoad: () => void;
  /** 분석 요청이 진행 중 (이 화면에서 보낸 요청) */
  isAnalyzing: boolean;
  onAnalyze: () => void;
};

const INPUT_NOTE = "희망 직무·경력 수준·관심 기술 스택과 최근 프로젝트·학습 기록 5건을 기준으로 분석합니다.";

function ResultList({ title, items, icon, tone }: { title: string; items: string[]; icon: "checkCircle" | "alertCircle" | "sparkles"; tone: "success" | "danger" | "primary" }) {
  return (
    <section className={styles.section} aria-label={title}>
      <h3 className={styles.sectionTitle}>
        <Icon name={icon} size={16} className={styles[`icon_${tone}`]} />
        {title}
        <span className={`${styles.count} num`}>{items.length}</span>
      </h3>
      {items.length > 0 ? (
        <ul className={styles.list}>
          {items.map((item, i) => (
            <li key={`${i}-${item}`}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className={styles.none}>해당 항목이 없습니다.</p>
      )}
    </section>
  );
}

function AnalysisResult({ analysis }: { analysis: JobFitAnalysis }) {
  if (analysis.status === "PENDING") {
    return (
      <div className={styles.status} role="status">
        <Spinner size={20} />
        <div>
          <p className={styles.statusTitle}>분석이 진행 중입니다</p>
          <p className={styles.statusText}>다른 화면에서 요청한 분석입니다. 잠시 후 새로고침해 주세요.</p>
        </div>
      </div>
    );
  }

  if (analysis.status === "FAILED") {
    return (
      <div className={`${styles.status} ${styles.failed}`} role="alert">
        <Icon name="alertCircle" size={20} />
        <div>
          <p className={styles.statusTitle}>분석에 실패했습니다</p>
          <p className={styles.statusText}>{analysis.errorMessage ?? "잠시 후 다시 시도해주세요."}</p>
        </div>
      </div>
    );
  }

  const score = analysis.score ?? 0;
  const tone = scoreTone(score);

  return (
    <div className={styles.result}>
      <div className={styles.scoreBox}>
        <p className={styles.scoreLabel}>적합도</p>
        <p className={`${styles.score} ${styles[`score_${tone}`]} num`} aria-label={`적합도 ${score}점 (100점 만점)`}>
          {score}
          <span className={styles.scoreMax}>/ 100</span>
        </p>
        <div className={styles.meter} aria-hidden="true">
          <span className={`${styles.meterFill} ${styles[`meter_${tone}`]}`} style={{ transform: `scaleX(${score / 100})` }} />
        </div>
      </div>
      <div className={styles.sections}>
        <ResultList title="일치하는 기술·역량" items={analysis.matched} icon="checkCircle" tone="success" />
        <ResultList title="부족한 기술·역량" items={analysis.missing} icon="alertCircle" tone="danger" />
        <ResultList title="보완 제안" items={analysis.suggestions} icon="sparkles" tone="primary" />
      </div>
    </div>
  );
}

export default function FitAnalysisPanel({
  analyses,
  isLoading,
  isError,
  onRetryLoad,
  isAnalyzing,
  onAnalyze,
}: FitAnalysisPanelProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // 새 분석이 끝나면 목록 맨 앞(최신)이 바뀌므로, 선택값이 목록에 없으면 최신을 보여 준다
  const selected = analyses.find((a) => a.id === selectedId) ?? analyses[0];
  const latestPending = analyses[0]?.status === "PENDING";

  const analyzeButton = (
    <Button
      icon={analyses.length > 0 ? "refresh" : "sparkles"}
      size="sm"
      loading={isAnalyzing}
      disabled={latestPending}
      onClick={() => {
        setSelectedId(null);
        onAnalyze();
      }}
    >
      {analyses.length > 0 ? "다시 분석" : "분석하기"}
    </Button>
  );

  return (
    <Card aria-label="AI 적합도 분석" title="AI 적합도 분석" description={INPUT_NOTE} action={analyses.length > 0 && analyzeButton}>
      <AiUsageNote features={["JOB_FIT"]} />
      <PageState
        isLoading={isLoading}
        isError={isError}
        errorMessage="분석 기록을 불러오지 못했습니다."
        onRetry={onRetryLoad}
      >
        {isAnalyzing ? (
          <div className={styles.status} role="status">
            <Spinner size={20} />
            <div>
              <p className={styles.statusTitle}>공고와 내 기록을 비교하는 중입니다</p>
              <p className={styles.statusText}>최대 1분 정도 걸릴 수 있습니다. 이 화면을 벗어나도 결과는 저장됩니다.</p>
            </div>
          </div>
        ) : !selected ? (
          <EmptyState
            compact
            icon="sparkles"
            title="아직 분석한 적이 없습니다"
            message="공고 본문과 내 프로필·프로젝트·학습 기록을 비교해 적합도와 보완할 점을 알려 드립니다."
            action={analyzeButton}
          />
        ) : (
          <>
            <p className={styles.meta}>
              <Badge tone={FIT_STATUS_META[selected.status].tone}>{FIT_STATUS_META[selected.status].label}</Badge>
              <span className="num">{formatDateTime(selected.createdAt)} 요청</span>
            </p>
            <AnalysisResult analysis={selected} />
          </>
        )}

        {analyses.length > 1 && (
          <section className={styles.history} aria-label="분석 기록">
            <h3 className={styles.historyTitle}>분석 기록</h3>
            <ul className={styles.historyList}>
              {analyses.map((analysis) => {
                const isSelected = analysis.id === selected?.id;
                const meta = FIT_STATUS_META[analysis.status];
                return (
                  <li key={analysis.id}>
                    <button
                      type="button"
                      className={`${styles.historyItem} ${isSelected ? styles.historyActive : ""}`}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedId(analysis.id)}
                    >
                      <span className="num">{formatDateTime(analysis.createdAt)}</span>
                      <span className={styles.historyResult}>
                        {analysis.status === "COMPLETED" ? (
                          <span className="num">{analysis.score}점</span>
                        ) : (
                          <Badge tone={meta.tone} dot={false}>
                            {meta.label}
                          </Badge>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
      </PageState>
    </Card>
  );
}
