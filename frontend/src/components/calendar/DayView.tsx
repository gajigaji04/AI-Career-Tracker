import { Link } from "react-router-dom";
import type { CalendarEvent } from "../../api/calendar";
import Badge from "../common/Badge";
import Card from "../common/Card";
import EmptyState from "../common/EmptyState";
import Icon from "../common/Icon";
import { formatMinutes } from "../../utils/format";
import {
  EVENT_META,
  eventDetail,
  eventKey,
  eventLink,
  eventTimeLabel,
  eventTitle,
  summarizeDay,
} from "./calendarEvents";
import styles from "./DayView.module.css";

type DayViewProps = {
  events: CalendarEvent[];
};

export default function DayView({ events }: DayViewProps) {
  if (events.length === 0) {
    return (
      <Card>
        <EmptyState
          icon="calendar"
          title="이날은 일정이 없습니다"
          message="지원 내역에 마감일·면접일을 입력하거나 학습 기록을 추가하면 여기에 표시됩니다."
        />
      </Card>
    );
  }

  const { studyMinutes, applicationEvents } = summarizeDay(events);

  return (
    <Card
      padding="none"
      title={`일정 ${events.length}개`}
      description={[
        applicationEvents > 0 ? `지원 일정 ${applicationEvents}개` : null,
        studyMinutes > 0 ? `학습 ${formatMinutes(studyMinutes)}` : null,
      ]
        .filter(Boolean)
        .join(" · ")}
    >
      <ul className={styles.list} aria-label="일정 목록">
        {events.map((event) => {
          const meta = EVENT_META[event.type];
          const time = eventTimeLabel(event);
          return (
            <li key={eventKey(event)} className={styles.item}>
              <span className={`${styles.time} num`}>{time ?? "종일"}</span>
              <div className={styles.body}>
                <div className={styles.titleRow}>
                  <Badge tone={meta.badge}>{meta.label}</Badge>
                  <span className={styles.title}>{eventTitle(event)}</span>
                </div>
                <p className={styles.detail}>{eventDetail(event)}</p>
              </div>
              <Link
                to={eventLink(event)}
                className={styles.link}
                aria-label={`${eventTitle(event)} ${meta.label} — ${
                  event.type === "STUDY" ? "학습 기록" : "지원 현황"
                }에서 보기`}
              >
                {event.type === "STUDY" ? "학습 기록" : "지원 현황"}
                <Icon name="chevronRight" size={14} />
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
