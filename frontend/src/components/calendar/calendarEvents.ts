import type { CalendarEvent, CalendarEventType } from "../../api/calendar";
import type { BadgeTone } from "../common/Badge";
import { formatMinutes } from "../../utils/format";
import { toDateKey, toTimeLabel } from "../../utils/date";
import type { DateKey } from "../../utils/date";

/** 일정 종류별 표시 이름·색 (색은 모듈 CSS 의 tone 클래스와 Badge tone 에 같이 쓴다) */
export const EVENT_META: Record<
  CalendarEventType,
  { label: string; tone: "study" | "applied" | "deadline" | "interview"; badge: BadgeTone }
> = {
  APPLIED: { label: "지원", tone: "applied", badge: "primary" },
  DEADLINE: { label: "마감", tone: "deadline", badge: "danger" },
  INTERVIEW: { label: "면접", tone: "interview", badge: "warning" },
  STUDY: { label: "학습", tone: "study", badge: "info" },
};

export const EVENT_TYPE_ORDER: CalendarEventType[] = ["DEADLINE", "INTERVIEW", "APPLIED", "STUDY"];

export const eventTitle = (event: CalendarEvent) =>
  event.type === "STUDY" ? event.title : event.companyName;

export const eventDetail = (event: CalendarEvent) =>
  event.type === "STUDY" ? `${event.category} · ${formatMinutes(event.studyTime)}` : event.position;

/** 시각이 의미 있는 일정(면접)만 시각을 보여 준다. 나머지는 날짜 단위 */
export const eventTimeLabel = (event: CalendarEvent) =>
  event.type === "INTERVIEW" ? toTimeLabel(event.date) : null;

export const eventLink = (event: CalendarEvent) =>
  event.type === "STUDY" ? "/app/studies" : "/app/applications";

export const eventKey = (event: CalendarEvent) =>
  `${event.type}:${event.type === "STUDY" ? event.studyId : event.applicationId}`;

/** 한국 날짜별로 묶는다. 같은 날 안에서는 마감 → 면접(시각순) → 지원 → 학습 */
export const groupEventsByDate = (events: CalendarEvent[]) => {
  const byDate = new Map<DateKey, CalendarEvent[]>();
  for (const event of events) {
    const key = toDateKey(event.date);
    const list = byDate.get(key) ?? [];
    list.push(event);
    byDate.set(key, list);
  }
  for (const list of byDate.values()) {
    list.sort(
      (a, b) =>
        EVENT_TYPE_ORDER.indexOf(a.type) - EVENT_TYPE_ORDER.indexOf(b.type) ||
        a.date.localeCompare(b.date),
    );
  }
  return byDate;
};

export type DayActivity = { studyMinutes: number; applicationEvents: number };

export const summarizeDay = (events: CalendarEvent[] = []): DayActivity =>
  events.reduce<DayActivity>(
    (acc, event) =>
      event.type === "STUDY"
        ? { ...acc, studyMinutes: acc.studyMinutes + event.studyTime }
        : { ...acc, applicationEvents: acc.applicationEvents + 1 },
    { studyMinutes: 0, applicationEvents: 0 },
  );

/**
 * 연간 보기 색 농도 (0~4). 학습 1시간 ≈ 지원 일정 1개로 본다.
 * 0: 없음 · 1: 1시간 미만 · 2: 2시간 미만 · 3: 4시간 미만 · 4: 그 이상
 */
export const activityLevel = ({ studyMinutes, applicationEvents }: DayActivity) => {
  const score = studyMinutes + applicationEvents * 60;
  if (score <= 0) return 0;
  if (score < 60) return 1;
  if (score < 120) return 2;
  if (score < 240) return 3;
  return 4;
};

/** 연간 합계 (해당 연도 날짜만) */
export const yearTotals = (eventsByDate: Map<DateKey, CalendarEvent[]>, year: number) => {
  let studyMinutes = 0;
  let applicationEvents = 0;
  let activeDays = 0;
  for (const [date, events] of eventsByDate) {
    if (!date.startsWith(`${year}-`)) continue;
    const day = summarizeDay(events);
    studyMinutes += day.studyMinutes;
    applicationEvents += day.applicationEvents;
    if (day.studyMinutes > 0 || day.applicationEvents > 0) activeDays += 1;
  }
  return { studyMinutes, applicationEvents, activeDays };
};

export const describeActivity =({ studyMinutes, applicationEvents }: DayActivity) => {
  const parts: string[] = [];
  if (studyMinutes > 0) parts.push(`학습 ${formatMinutes(studyMinutes)}`);
  if (applicationEvents > 0) parts.push(`지원 일정 ${applicationEvents}개`);
  return parts.length > 0 ? parts.join(", ") : "기록 없음";
};
