import type { CalendarEvent } from "../../api/calendar";
import { WEEKDAY_LABELS, makeDateKey, monthGridKeys, parseDateKey } from "../../utils/date";
import type { DateKey } from "../../utils/date";
import { activityLevel, describeActivity, summarizeDay } from "./calendarEvents";
import styles from "./YearView.module.css";

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const LEVEL_CLASS = [styles.level0, styles.level1, styles.level2, styles.level3, styles.level4];

type YearViewProps = {
  year: number;
  today: DateKey;
  eventsByDate: Map<DateKey, CalendarEvent[]>;
  onOpenMonth: (date: DateKey) => void;
  onOpenDay: (date: DateKey) => void;
};

/**
 * 12개월 활동량 (날짜별 학습 시간·지원 일정 수를 색 농도로).
 * 키보드는 달 이름 버튼으로 월간 보기에 들어가서 날짜를 고른다 (365칸을 모두 Tab 순서에 넣지 않음).
 */
export default function YearView({ year, today, eventsByDate, onOpenMonth, onOpenDay }: YearViewProps) {
  return (
    <div className={styles.months}>
      {MONTHS.map((month) => (
        <section key={month} className={styles.month} aria-label={`${month}월`}>
          <button
            type="button"
            className={styles.monthTitle}
            onClick={() => onOpenMonth(makeDateKey(year, month, 1))}
          >
            {month}월
          </button>
          <div className={styles.weekdays} aria-hidden="true">
            {WEEKDAY_LABELS.map((label) => (
              <span key={label}>{label}</span>
            ))}
          </div>
          <div className={styles.days}>
            {monthGridKeys(year, month)
              .flat()
              .map((date) => {
                const { month: cellMonth, day } = parseDateKey(date);
                if (cellMonth !== month) return <span key={date} className={styles.blank} />;

                const activity = summarizeDay(eventsByDate.get(date));
                const level = activityLevel(activity);
                return (
                  <button
                    key={date}
                    type="button"
                    tabIndex={-1}
                    className={`${styles.day} ${LEVEL_CLASS[level]} ${date === today ? styles.today : ""}`}
                    aria-label={`${month}월 ${day}일: ${describeActivity(activity)}`}
                    title={`${month}월 ${day}일 · ${describeActivity(activity)}`}
                    data-level={level}
                    onClick={() => onOpenDay(date)}
                  />
                );
              })}
          </div>
        </section>
      ))}
    </div>
  );
}

/** 색 농도 범례 */
export function ActivityLegend() {
  return (
    <span className={styles.legend}>
      적음
      {LEVEL_CLASS.map((className, level) => (
        <span key={level} className={`${styles.legendSwatch} ${className}`} aria-hidden="true" />
      ))}
      많음
    </span>
  );
}
