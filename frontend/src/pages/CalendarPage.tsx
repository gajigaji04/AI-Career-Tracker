import { useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useCalendarEvents } from "../hooks/useCalendar";
import Button from "../components/common/Button";
import PageHeader from "../components/common/PageHeader";
import PageState from "../components/common/PageState";
import SegmentedControl from "../components/common/SegmentedControl";
import MonthView from "../components/calendar/MonthView";
import DayView from "../components/calendar/DayView";
import YearView, { ActivityLegend } from "../components/calendar/YearView";
import { EVENT_META, EVENT_TYPE_ORDER, groupEventsByDate, yearTotals } from "../components/calendar/calendarEvents";
import { formatMinutes } from "../utils/format";
import {
  addDays,
  addMonths,
  addYears,
  formatDateLabel,
  isDateKey,
  makeDateKey,
  monthGridKeys,
  parseDateKey,
  startOfDayIso,
  todayKey,
} from "../utils/date";
import type { DateKey } from "../utils/date";
import styles from "./CalendarPage.module.css";

type CalendarView = "year" | "month" | "day";

const VIEW_OPTIONS: { value: CalendarView; label: string }[] = [
  { value: "year", label: "연간" },
  { value: "month", label: "월간" },
  { value: "day", label: "일간" },
];

const STEP_LABEL: Record<CalendarView, { prev: string; next: string; today: string }> = {
  year: { prev: "이전 연도", next: "다음 연도", today: "올해" },
  month: { prev: "이전 달", next: "다음 달", today: "이번 달" },
  day: { prev: "이전 날", next: "다음 날", today: "오늘" },
};

const parseView = (value: string | null): CalendarView =>
  value === "year" || value === "day" ? value : "month";

/** 보기별 조회 기간 [from, to) (한국 날짜). 월간은 달력에 보이는 앞뒤 달 날짜까지 */
const rangeOf = (view: CalendarView, date: DateKey): [DateKey, DateKey] => {
  const { year, month } = parseDateKey(date);
  if (view === "day") return [date, addDays(date, 1)];
  if (view === "year") return [makeDateKey(year, 1, 1), makeDateKey(year + 1, 1, 1)];
  const weeks = monthGridKeys(year, month);
  return [weeks[0]![0]!, addDays(weeks.at(-1)!.at(-1)!, 1)];
};

const move = (view: CalendarView, date: DateKey, step: number) =>
  view === "day" ? addDays(date, step) : view === "month" ? addMonths(date, step) : addYears(date, step);

const titleOf = (view: CalendarView, date: DateKey) => {
  const { year, month } = parseDateKey(date);
  if (view === "year") return `${year}년`;
  if (view === "month") return `${year}년 ${month}월`;
  return formatDateLabel(date);
};

export default function CalendarPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const today = todayKey();
  const view = parseView(searchParams.get("view"));
  const dateParam = searchParams.get("date");
  const date = isDateKey(dateParam) ? dateParam : today;

  const [fromKey, toKey] = rangeOf(view, date);
  const { data, isPending, isError, isPlaceholderData, isFetching, refetch } = useCalendarEvents(
    startOfDayIso(fromKey),
    startOfDayIso(toKey),
  );
  const events = useMemo(() => data?.data ?? [], [data]);
  const eventsByDate = useMemo(() => groupEventsByDate(events), [events]);

  // 보던 위치를 URL 에 남겨 새로고침·뒤로 가기에도 유지한다
  const go = (nextView: CalendarView, nextDate: DateKey, replace = false) =>
    setSearchParams({ view: nextView, date: nextDate }, { replace });

  const labels = STEP_LABEL[view];
  const isEmpty = !isPending && !isError && events.length === 0;
  const { year } = parseDateKey(date);
  const totals = view === "year" ? yearTotals(eventsByDate, year) : null;

  return (
    <div className={styles.page}>
      <PageHeader
        title="캘린더"
        description="지원일·공고 마감일·면접 일정과 학습 기록을 날짜별로 확인하세요."
      />

      <div className={styles.toolbar}>
        <div className={styles.nav}>
          <Button
            variant="secondary"
            size="sm"
            icon="chevronLeft"
            aria-label={labels.prev}
            onClick={() => go(view, move(view, date, -1))}
          />
          <Button variant="secondary" size="sm" onClick={() => go(view, today)}>
            {labels.today}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            icon="chevronRight"
            aria-label={labels.next}
            onClick={() => go(view, move(view, date, 1))}
          />
          <h2 className={`${styles.title} num`} aria-live="polite">
            {titleOf(view, date)}
          </h2>
        </div>
        <SegmentedControl
          label="보기 전환"
          options={VIEW_OPTIONS}
          value={view}
          onChange={(nextView) => go(nextView, date)}
        />
      </div>

      <div className={styles.legendRow}>
        {view === "year" ? (
          <ActivityLegend />
        ) : (
          <ul className={styles.legend} aria-label="일정 종류">
            {EVENT_TYPE_ORDER.map((type) => (
              <li key={type} className={styles.legendItem}>
                <span className={`${styles.legendDot} ${styles[EVENT_META[type].tone]}`} aria-hidden="true" />
                {EVENT_META[type].label}
              </li>
            ))}
          </ul>
        )}
        {totals && (
          <p className={styles.totals}>
            학습 <strong className="num">{formatMinutes(totals.studyMinutes)}</strong> · 활동한 날{" "}
            <strong className="num">{totals.activeDays}일</strong> · 지원 일정{" "}
            <strong className="num">{totals.applicationEvents}개</strong>
          </p>
        )}
      </div>

      <PageState
        isLoading={isPending}
        isError={isError}
        errorMessage="일정을 불러오지 못했습니다. 잠시 후 다시 시도해주세요."
        onRetry={() => void refetch()}
      >
        <div
          className={`${styles.body} ${isPlaceholderData && isFetching ? styles.stale : ""}`}
          aria-busy={isFetching}
        >
          {view === "month" && (
            <MonthView
              selected={date}
              today={today}
              eventsByDate={eventsByDate}
              onSelect={(next) => go("month", next, true)}
              onOpenDay={(next) => go("day", next)}
            />
          )}
          {view === "day" && <DayView events={eventsByDate.get(date) ?? []} />}
          {view === "year" && (
            <YearView
              year={year}
              today={today}
              eventsByDate={eventsByDate}
              onOpenMonth={(next) => go("month", next)}
              onOpenDay={(next) => go("day", next)}
            />
          )}
          {isEmpty && view !== "day" && (
            <p className={styles.emptyNote}>
              이 기간에는 일정이 없습니다. 지원 내역에 마감일·면접일을 입력하거나 학습 기록을 추가해 보세요.
            </p>
          )}
        </div>
      </PageState>
    </div>
  );
}
