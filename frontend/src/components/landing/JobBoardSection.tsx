import { Link } from "react-router-dom";
import Button from "../common/Button";
import Card from "../common/Card";
import EmptyState from "../common/EmptyState";
import type { PublicJobListItem } from "../../api/publicJob";
import { EMPLOYMENT_LABEL, careerText, deadlineLabel } from "../../constants/publicJob";
import styles from "./JobBoardSection.module.css";

type JobBoardSectionProps = {
  /** 최신 공개 공고 (최대 3건). 비어 있으면 빈 상태 */
  latest: PublicJobListItem[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
};

/**
 * 최신·인기 채용 공고 영역.
 * 최신 공고는 실제 공개 공고 데이터이고, 인기 공고는 집계 기능이 없어서 빈 상태로 둔다 (가짜 통계 금지).
 */
export default function JobBoardSection({ latest, isLoading, isError, onRetry }: JobBoardSectionProps) {
  return (
    <section className={styles.section} aria-labelledby="job-board-title">
      <div className={styles.inner}>
        <div className={styles.heading}>
          <h2 id="job-board-title" className={styles.title}>
            채용 공고
          </h2>
          <p className={styles.subtitle}>최신 공고와 많이 찾는 공고를 한눈에 확인할 수 있습니다.</p>
        </div>

        <div className={styles.grid}>
          <Card
            title="최신 채용 공고"
            action={
              latest.length > 0 ? (
                <Link to="/jobs" className={styles.more}>
                  전체 보기
                </Link>
              ) : null
            }
          >
            {isLoading && <p className={styles.loading}>불러오는 중...</p>}
            {!isLoading && isError && (
              <EmptyState
                icon="alertCircle"
                message="공고를 불러오지 못했습니다."
                compact
                action={
                  <Button variant="secondary" size="sm" icon="refresh" onClick={onRetry}>
                    다시 시도
                  </Button>
                }
              />
            )}
            {!isLoading && !isError && latest.length === 0 && (
              <EmptyState
                icon="briefcase"
                message="아직 등록된 공개 공고가 없습니다. 공고 데이터가 준비되면 이곳에 표시됩니다."
                compact
              />
            )}
            {!isLoading && !isError && latest.length > 0 && (
              <ul className={styles.list}>
                {latest.map((job) => (
                  <li key={job.id}>
                    <Link to={`/jobs/${job.id}`} className={styles.item}>
                      <span className={styles.itemTitle}>{job.position}</span>
                      <span className={styles.itemMeta}>
                        {job.companyName}
                        {job.source === "SAMPLE" ? " (샘플)" : ""} ·{" "}
                        {[job.region, job.employmentType ? EMPLOYMENT_LABEL[job.employmentType] : null, careerText(job.careerMin, job.careerMax)]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                      <span className={styles.deadline}>{deadlineLabel(job.deadlineAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="인기 채용 공고">
            <EmptyState
              icon="chart"
              message="조회와 저장 기록이 쌓이면 인기 공고를 보여 드립니다. 지금은 집계된 데이터가 없습니다."
              compact
            />
          </Card>
        </div>
      </div>
    </section>
  );
}
