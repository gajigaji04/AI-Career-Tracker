import Card from "../common/Card";
import EmptyState from "../common/EmptyState";
import styles from "./JobBoardSection.module.css";

/**
 * 최신·인기 채용 공고 영역. 공개 공고 데이터가 아직 없어서 빈 상태로만 보여 준다.
 * 가짜 공고나 임의의 통계는 넣지 않는다 (Phase 4 에서 공개 공고 데이터와 함께 채운다).
 */
export default function JobBoardSection() {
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
          <Card title="최신 채용 공고">
            <EmptyState
              icon="briefcase"
              message="아직 등록된 공개 공고가 없습니다. 공고 데이터가 준비되면 이곳에 표시됩니다."
              compact
            />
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
