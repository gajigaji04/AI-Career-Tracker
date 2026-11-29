import type { BadgeTone } from "../common/Badge";
import type { JobFitStatus } from "../../api/jobPosting";
import { diffDays, toDateKey, toTimeLabel, todayKey } from "../../utils/date";
import type { DateKey } from "../../utils/date";

export type DeadlineInfo = { label: string; tone: BadgeTone; dateKey: DateKey };

/**
 * 마감일 표시 (한국 날짜 기준). 오늘 마감은 D-Day, 지난 공고는 "마감".
 * 3일 이내는 위험 색, 7일 이내는 주의 색.
 */
export const deadlineInfo = (deadlineAt: string | null, today: DateKey = todayKey()): DeadlineInfo | null => {
  if (!deadlineAt) return null;
  const dateKey = toDateKey(deadlineAt);
  const days = diffDays(today, dateKey);
  if (days < 0) return { label: "마감", tone: "neutral", dateKey };
  const label = days === 0 ? "D-Day" : `D-${days}`;
  const tone: BadgeTone = days <= 3 ? "danger" : days <= 7 ? "warning" : "neutral";
  return { label, tone, dateKey };
};

/** 적합도 점수 색: 70 이상 좋음, 40 이상 보통, 그 아래 부족 */
export const scoreTone = (score: number): "success" | "warning" | "danger" =>
  score >= 70 ? "success" : score >= 40 ? "warning" : "danger";

export const FIT_STATUS_META: Record<JobFitStatus, { label: string; tone: BadgeTone }> = {
  PENDING: { label: "분석 중", tone: "info" },
  COMPLETED: { label: "완료", tone: "success" },
  FAILED: { label: "실패", tone: "danger" },
};

/** "2026-11-29 14:05" (한국 시각) */
export const formatDateTime = (iso: string) => `${toDateKey(iso)} ${toTimeLabel(iso)}`;
