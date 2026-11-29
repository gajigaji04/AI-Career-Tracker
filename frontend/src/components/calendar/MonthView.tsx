import { useEffect, useRef } from "react";
import type { KeyboardEvent } from "react";
import type { CalendarEvent } from "../../api/calendar";
import {
  WEEKDAY_LABELS,
  addDays,
  monthGridKeys,
  parseDateKey,
  weekdayOf,
} from "../../utils/date";
import type { DateKey } from "../../utils/date";
import { EVENT_META, eventKey, eventTitle } from "./calendarEvents";
import styles from "./MonthView.module.css";

const MAX_VISIBLE_EVENTS = 3;

/** 방향키로 이동할 날짜 수 */
const KEY_STEPS: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};

type MonthViewProps = {
  /** 보고 있는 달의 아무 날짜. 이 날짜가 키보드 포커스 위치가 된다 */
  selected: DateKey;
  today: DateKey;
  eventsByDate: Map<DateKey, CalendarEvent[]>;
  /** 방향키로 날짜 이동 (달이 바뀌면 달력도 넘어간다) */
  onSelect: (date: DateKey) => void;
  /** 날짜를 누르면 그날 일정 보기 */
  onOpenDay: (date: DateKey) => void;
};

export default function MonthView({ selected, today, eventsByDate, onSelect, onOpenDay }: MonthViewProps) {
  const { year, month } = parseDateKey(selected);
  const weeks = monthGridKeys(year, month);
  const gridRef = useRef<HTMLTableElement>(null);
  const focusAfterMove = useRef(false);

  // 방향키로 옮긴 경우에만 새 날짜로 포커스를 옮긴다 (처음 열 때는 포커스를 뺏지 않음)
  useEffect(() => {
    if (!focusAfterMove.current) return;
    focusAfterMove.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${selected}"]`)?.focus();
  }, [selected]);

  const handleKeyDown = (e: KeyboardEvent<HTMLButtonElement>, date: DateKey) => {
    const step = KEY_STEPS[e.key];
    if (step === undefined) return;
    e.preventDefault();
    focusAfterMove.current = true;
    onSelect(addDays(date, step));
  };

  return (
    <table ref={gridRef} className={styles.grid} role="grid" aria-label={`${year}년 ${month}월`}>
      <thead>
        <tr>
          {WEEKDAY_LABELS.map((label, i) => (
            <th
              key={label}
              scope="col"
              className={`${styles.weekday} ${i === 0 ? styles.sunday : ""} ${i === 6 ? styles.saturday : ""}`}
            >
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week) => (
          <tr key={week[0]}>
            {week.map((date) => {
              const { month: cellMonth, day } = parseDateKey(date);
              const events = eventsByDate.get(date) ?? [];
              const isOutside = cellMonth !== month;
              const isToday = date === today;
              const weekday = weekdayOf(date);
              const label = `${cellMonth}월 ${day}일 ${WEEKDAY_LABELS[weekday]}요일${
                isToday ? " (오늘)" : ""
              }, ${events.length > 0 ? `일정 ${events.length}개` : "일정 없음"}`;

              return (
                <td key={date} role="gridcell" className={styles.cell}>
                  <button
                    type="button"
                    data-date={date}
                    className={[
                      styles.day,
                      isOutside ? styles.outside : "",
                      date === selected ? styles.selected : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    tabIndex={date === selected ? 0 : -1}
                    aria-label={label}
                    aria-current={isToday ? "date" : undefined}
                    onClick={() => onOpenDay(date)}
                    onKeyDown={(e) => handleKeyDown(e, date)}
                  >
                    <span
                      className={[
                        styles.dayNumber,
                        "num",
                        isToday ? styles.today : "",
                        weekday === 0 ? styles.sunday : "",
                        weekday === 6 ? styles.saturday : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      aria-hidden="true"
                    >
                      {day}
                    </span>
                    {events.length > 0 && (
                      <span className={styles.events} aria-hidden="true">
                        {events.slice(0, MAX_VISIBLE_EVENTS).map((event) => (
                          <span
                            key={eventKey(event)}
                            className={`${styles.event} ${styles[EVENT_META[event.type].tone]}`}
                          >
                            <span className={styles.eventType}>{EVENT_META[event.type].label}</span>
                            <span className={styles.eventTitle}>{eventTitle(event)}</span>
                          </span>
                        ))}
                        {events.length > MAX_VISIBLE_EVENTS && (
                          <span className={styles.more}>+{events.length - MAX_VISIBLE_EVENTS}개</span>
                        )}
                      </span>
                    )}
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
