import { useMemo, useState } from "react";
import type { Resume, ResumeAnalysis } from "../../api/resume";
import { useAnalyzeResume, useResumeAnalyses } from "../../hooks/useResume";
import { useJobPostings } from "../../hooks/useJobPosting";
import { flattenPages } from "../../hooks/useCursorList";
import AiUsageNote from "../ai/AiUsageNote";
import Badge from "../common/Badge";
import Button from "../common/Button";
import Card from "../common/Card";
import EmptyState from "../common/EmptyState";
import LoadMore from "../common/LoadMore";
import Icon from "../common/Icon";
import PageState from "../common/PageState";
import Select from "../common/Select";
import Spinner from "../common/Spinner";
// 공고 적합도 패널과 같은 상태 표시·결과 목록 스타일을 쓴다 (점수 영역만 없음)
import { FIT_STATUS_META, formatDateTime } from "../jobPostings/jobPostingDisplay";
import fitStyles from "../jobPostings/FitAnalysisPanel.module.css";
import styles from "./ResumeAnalysisPanel.module.css";

type ResumeAnalysisPanelProps = {
  /** 버전 내림차순 (첫 항목이 최신) */
  resumes: Resume[];
};

const GENERAL = "";

function ResultList({
  title,
  items,
  icon,
  tone,
}: {
  title: string;
  items: string[];
  icon: "checkCircle" | "alertCircle" | "sparkles";
  tone: "success" | "danger" | "primary";
}) {
  return (
    <section className={fitStyles.section} aria-label={title}>
      <h3 className={fitStyles.sectionTitle}>
        <Icon name={icon} size={16} className={fitStyles[`icon_${tone}`]} />
        {title}
        <span className={`${fitStyles.count} num`}>{items.length}</span>
      </h3>
      {items.length > 0 ? (
        <ul className={fitStyles.list}>
          {items.map((item, i) => (
            <li key={`${i}-${item}`}>{item}</li>
          ))}
        </ul>
      ) : (
        <p className={fitStyles.none}>해당 항목이 없습니다.</p>
      )}
    </section>
  );
}

function AnalysisResult({ analysis }: { analysis: ResumeAnalysis }) {
  if (analysis.status === "PENDING") {
    return (
      <div className={fitStyles.status} role="status">
        <Spinner size={20} />
        <div>
          <p className={fitStyles.statusTitle}>분석이 진행 중입니다</p>
          <p className={fitStyles.statusText}>다른 화면에서 요청한 분석입니다. 잠시 후 새로고침해 주세요.</p>
        </div>
      </div>
    );
  }

  if (analysis.status === "FAILED") {
    return (
      <div className={`${fitStyles.status} ${fitStyles.failed}`} role="alert">
        <Icon name="alertCircle" size={20} />
        <div>
          <p className={fitStyles.statusTitle}>분석에 실패했습니다</p>
          <p className={fitStyles.statusText}>{analysis.errorMessage ?? "잠시 후 다시 시도해주세요."}</p>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.result}>
      {analysis.summary && <p className={styles.summary}>{analysis.summary}</p>}
      <div className={fitStyles.sections}>
        <ResultList title="강점" items={analysis.strengths} icon="checkCircle" tone="success" />
        <ResultList title="보완이 필요한 부분" items={analysis.improvements} icon="alertCircle" tone="danger" />
        <ResultList title="추천 수정 사항" items={analysis.suggestions} icon="sparkles" tone="primary" />
      </div>
    </div>
  );
}

// 기준 공고를 나중에 지우면 연결이 끊겨(null) 공고 없이 분석한 것과 구분할 수 없으므로 "기준 공고 없음" 으로 표시
const basisLabel = (analysis: ResumeAnalysis) =>
  analysis.jobPosting
    ? `${analysis.jobPosting.companyName} · ${analysis.jobPosting.position} 기준`
    : "기준 공고 없음";

/** 이력서 AI 분석: 버전·기준 공고를 골라 실행하고, 그 버전의 분석 기록을 본다 */
export default function ResumeAnalysisPanel({ resumes }: ResumeAnalysisPanelProps) {
  const [resumeId, setResumeId] = useState<string>("");
  const [postingId, setPostingId] = useState<string>(GENERAL);
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<string | null>(null);

  // 고른 버전이 삭제됐거나 아직 안 골랐으면 최신 버전
  const resume = resumes.find((r) => r.id === resumeId) ?? resumes[0];
  const analysesQuery = useResumeAnalyses(resume?.id);
  const postingsQuery = useJobPostings({ sort: "recent" });
  const analyze = useAnalyzeResume();

  // 다른 이력서로 바꾸는 동안 이전 이력서의 기록이 잠깐 보이지 않도록 placeholder 는 비워서 본다
  const analyses = useMemo(
    () => (analysesQuery.isPlaceholderData ? [] : flattenPages(analysesQuery.data)),
    [analysesQuery.data, analysesQuery.isPlaceholderData],
  );
  // 새 분석이 끝나면 목록 맨 앞(최신)이 바뀌므로, 선택값이 목록에 없으면 최신을 보여 준다
  const selected = analyses.find((a) => a.id === selectedAnalysisId) ?? analyses[0];
  const latestPending = analyses[0]?.status === "PENDING";
  const isAnalyzing = analyze.isPending;

  const resumeOptions = resumes.map((r, i) => ({
    value: r.id,
    label: `v${r.version} ${r.fileName}${i === 0 ? " (최신)" : ""}`,
  }));
  const postingOptions = [
    { value: GENERAL, label: "공고 없이 일반 기준" },
    ...(postingsQuery.data?.data ?? []).map((p) => ({ value: p.id, label: `${p.companyName} · ${p.position}` })),
  ];

  return (
    <Card
      aria-label="AI 이력서 분석"
      title="AI 이력서 분석"
      description="이력서 파일(PDF·DOCX)의 내용을 읽어 강점·보완점·수정 제안을 알려 드립니다. 공고를 고르면 그 공고의 요구사항을 기준으로 봅니다."
      className={styles.panel}
    >
      <div className={styles.controls}>
        <Select
          label="분석할 이력서"
          options={resumeOptions}
          value={resume?.id ?? ""}
          onChange={(e) => {
            setResumeId(e.target.value);
            setSelectedAnalysisId(null);
          }}
        />
        <Select
          label="기준 공고"
          options={postingOptions}
          value={postingId}
          onChange={(e) => setPostingId(e.target.value)}
        />
        <Button
          icon="sparkles"
          className={styles.analyzeBtn}
          loading={isAnalyzing}
          disabled={!resume || latestPending}
          onClick={() => {
            if (!resume) return;
            setSelectedAnalysisId(null);
            analyze.mutate({ resumeId: resume.id, ...(postingId ? { jobPostingId: postingId } : {}) });
          }}
        >
          분석하기
        </Button>
      </div>
      <p className={styles.note}>
        DOC(구 Word) 파일과 스캔한 이미지 PDF 는 텍스트를 읽을 수 없어 분석할 수 없습니다.
      </p>
      <AiUsageNote features={["RESUME_ANALYSIS"]} />

      <PageState
        isLoading={analysesQuery.isLoading || analysesQuery.isPlaceholderData}
        isError={analysesQuery.isError && !analysesQuery.isFetchNextPageError}
        errorMessage="분석 기록을 불러오지 못했습니다."
        onRetry={() => void analysesQuery.refetch()}
      >
        {isAnalyzing ? (
          <div className={fitStyles.status} role="status">
            <Spinner size={20} />
            <div>
              <p className={fitStyles.statusTitle}>이력서를 읽고 분석하는 중입니다</p>
              <p className={fitStyles.statusText}>최대 1분 정도 걸릴 수 있습니다. 이 화면을 벗어나도 결과는 저장됩니다.</p>
            </div>
          </div>
        ) : !selected ? (
          <EmptyState
            compact
            icon="sparkles"
            title="이 버전은 아직 분석한 적이 없습니다"
            message="분석하기를 누르면 결과가 여기에 표시되고 기록으로 남습니다."
          />
        ) : (
          <>
            <p className={fitStyles.meta}>
              <Badge tone={FIT_STATUS_META[selected.status].tone}>{FIT_STATUS_META[selected.status].label}</Badge>
              <span className="num">{formatDateTime(selected.createdAt)} 요청</span>
              <span className={styles.basis}>{basisLabel(selected)}</span>
            </p>
            <AnalysisResult analysis={selected} />
          </>
        )}

        {analyses.length > 1 && (
          <section className={fitStyles.history} aria-label="분석 기록">
            <h3 className={fitStyles.historyTitle}>분석 기록</h3>
            <ul className={fitStyles.historyList}>
              {analyses.map((analysis) => {
                const isSelected = analysis.id === selected?.id;
                const meta = FIT_STATUS_META[analysis.status];
                return (
                  <li key={analysis.id}>
                    <button
                      type="button"
                      className={`${fitStyles.historyItem} ${isSelected ? fitStyles.historyActive : ""}`}
                      aria-pressed={isSelected}
                      onClick={() => setSelectedAnalysisId(analysis.id)}
                    >
                      <span className="num">{formatDateTime(analysis.createdAt)}</span>
                      <span className={fitStyles.historyResult}>
                        <span className={styles.historyBasis}>{basisLabel(analysis)}</span>
                        <Badge tone={meta.tone} dot={false}>
                          {meta.label}
                        </Badge>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <LoadMore
              hasNextPage={analysesQuery.hasNextPage}
              isFetchingNextPage={analysesQuery.isFetchingNextPage}
              isError={analysesQuery.isFetchNextPageError}
              onLoadMore={() => void analysesQuery.fetchNextPage()}
            />
          </section>
        )}
      </PageState>
    </Card>
  );
}
