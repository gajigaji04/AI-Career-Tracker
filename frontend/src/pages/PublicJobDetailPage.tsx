import { Link, useParams } from "react-router-dom";
import Badge from "../components/common/Badge";
import Card from "../components/common/Card";
import EmptyState from "../components/common/EmptyState";
import Icon from "../components/common/Icon";
import PageState from "../components/common/PageState";
import type { PublicJobDetail } from "../api/publicJob";
import { EMPLOYMENT_LABEL, careerText, deadlineLabel } from "../constants/publicJob";
import { usePublicJob } from "../hooks/usePublicJobs";
import { formatDateLabel, toDateKey } from "../utils/date";
import styles from "./PublicJobDetailPage.module.css";

/** axios 오류 객체에서 HTTP 상태 코드만 꺼낸다 */
const statusOf = (error: unknown): number | undefined =>
  (error as { response?: { status?: number } } | null)?.response?.status;

export default function PublicJobDetailPage() {
  const { id = "" } = useParams();
  const query = usePublicJob(id);
  const notFound = query.isError && statusOf(query.error) === 404;

  return (
    <div className={styles.page}>
      <Link to="/jobs" className={styles.back}>
        ← 채용 공고 목록
      </Link>

      <PageState
        isLoading={query.isLoading}
        isError={query.isError && !notFound}
        onRetry={() => void query.refetch()}
      >
        {notFound || !query.data ? (
          <Card>
            <EmptyState
              icon="search"
              title="공고를 찾을 수 없습니다"
              message="삭제되었거나 공개가 중단된 공고입니다."
              action={
                <Link to="/jobs" className={styles.link}>
                  다른 공고 찾아보기
                </Link>
              }
            />
          </Card>
        ) : (
          <JobDetail job={query.data.data} />
        )}
      </PageState>
    </div>
  );
}

function JobDetail({ job }: { job: PublicJobDetail }) {
  const isSample = job.source === "SAMPLE";
  const deadline = deadlineLabel(job.deadlineAt);
  const closed = deadline === "마감";

  return (
    <Card as="article" padding="md">
      <div className={styles.article}>
        {isSample && (
          <p className={styles.sampleNotice} role="note">
            <Icon name="info" size={16} />
            샘플 데이터입니다. 가상의 회사이며 실제 기업의 채용 공고가 아닙니다.
          </p>
        )}

        <header className={styles.header}>
          <p className={styles.company}>{job.companyName}</p>
          <h1 className={styles.title}>{job.position}</h1>
          <div className={styles.badges}>
            <Badge tone={closed ? "neutral" : "primary"}>{deadline}</Badge>
            {job.employmentType && <Badge tone="info">{EMPLOYMENT_LABEL[job.employmentType]}</Badge>}
          </div>
        </header>

        <dl className={styles.facts}>
          <div>
            <dt>지역</dt>
            <dd>{job.region ?? "미정"}</dd>
          </div>
          <div>
            <dt>경력</dt>
            <dd>{careerText(job.careerMin, job.careerMax)}</dd>
          </div>
          <div>
            <dt>마감일</dt>
            <dd>{job.deadlineAt ? formatDateLabel(toDateKey(job.deadlineAt)) : "상시 채용"}</dd>
          </div>
          {job.sourceName && (
            <div>
              <dt>출처</dt>
              <dd>{job.sourceName}</dd>
            </div>
          )}
        </dl>

        {job.techStacks.length > 0 && (
          <div className={styles.stacks} aria-label="기술 스택">
            {job.techStacks.map((stack) => (
              <span key={stack} className={styles.stack}>
                {stack}
              </span>
            ))}
          </div>
        )}

        <section className={styles.section} aria-labelledby="job-content-title">
          <h2 id="job-content-title" className={styles.sectionTitle}>
            공고 내용
          </h2>
          <p className={styles.content}>{job.content}</p>
        </section>

        {job.url && (
          <a href={job.url} target="_blank" rel="noopener noreferrer" className={styles.external}>
            원문 보기
            <Icon name="externalLink" size={16} />
          </a>
        )}
      </div>
    </Card>
  );
}
