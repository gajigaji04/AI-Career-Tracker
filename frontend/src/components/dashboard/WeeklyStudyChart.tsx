import { parseDateKey, weekdayOf, WEEKDAY_LABELS } from "../../utils/date";
import styles from "./WeeklyStudyChart.module.css";

type WeeklyStudyChartProps = {
  days: { date: string; minutes: number }[];
};

/**
 * 최근 7일 학습 시간 (세로 막대). 막대 위에 분을 함께 써서 색 없이도 읽힌다.
 * 차트 라이브러리 없이 CSS 로 그린다.
 */
export default function WeeklyStudyChart({ days }: WeeklyStudyChartProps) {
  const max = Math.max(...days.map((d) => d.minutes), 1);

  return (
    <ol className={styles.chart} aria-label="최근 7일 학습 시간">
      {days.map((d) => {
        const { month, day } = parseDateKey(d.date);
        return (
          <li key={d.date} className={styles.day} title={`${month}/${day} ${d.minutes}분`}>
            <span className={`${styles.minutes} num`}>{d.minutes > 0 ? `${d.minutes}분` : "-"}</span>
            <span className={styles.track} aria-hidden="true">
              <span className={styles.bar} style={{ transform: `scaleY(${d.minutes / max})` }} />
            </span>
            <span className={styles.axis}>
              {WEEKDAY_LABELS[weekdayOf(d.date)]}
              <span className={`${styles.date} num`}>
                {month}/{day}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
