import type { Funnel } from "../../api/dashboard";
import styles from "./FunnelChart.module.css";

type FunnelChartProps = {
  funnel: Funnel;
};

const STAGES: { key: keyof Omit<Funnel, "rejected">; label: string }[] = [
  { key: "applied", label: "지원" },
  { key: "documentPass", label: "서류 통과 이상" },
  { key: "interview", label: "면접 이상" },
  { key: "finalPass", label: "최종 합격" },
];

/**
 * 지원 퍼널 (가로 막대). 지원 전체를 100%로 두고 각 단계 건수와 비율을 쓴다.
 * 단계 수는 현재 단계 기준 누적이라 이전 단계 건수는 이후 단계 건수 이상이다.
 */
export default function FunnelChart({ funnel }: FunnelChartProps) {
  const base = Math.max(funnel.applied, 1);

  return (
    <div className={styles.chart}>
      <dl className={styles.rows}>
        {STAGES.map((stage) => {
          const count = funnel[stage.key];
          const percent = funnel.applied > 0 ? Math.round((count / funnel.applied) * 100) : 0;
          return (
            <div key={stage.key} className={styles.row}>
              <dt className={styles.label}>{stage.label}</dt>
              <dd className={styles.barCell}>
                <span className={styles.track} aria-hidden="true">
                  <span className={styles.bar} style={{ transform: `scaleX(${count / base})` }} />
                </span>
                <span className={`${styles.count} num`}>
                  {count}건 <span className={styles.percent}>({percent}%)</span>
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
      <p className={styles.footnote}>
        탈락 {funnel.rejected}건은 지원 단계에만 포함되고, 다음 단계 수에는 넣지 않습니다.
      </p>
    </div>
  );
}
