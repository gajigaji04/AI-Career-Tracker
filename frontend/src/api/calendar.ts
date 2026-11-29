import { api } from "./axios";
import type { ApiResponse } from "../types/api";
import type { ApplicationStatus } from "./application";

export type CalendarStudyEvent = {
  type: "STUDY";
  date: string;
  studyId: string;
  title: string;
  category: string;
  /** 분 */
  studyTime: number;
};

/** 지원 내역에서 나오는 일정: 지원일·공고 마감일·면접 일시 */
export type CalendarApplicationEvent = {
  type: "APPLIED" | "DEADLINE" | "INTERVIEW";
  date: string;
  applicationId: string;
  companyName: string;
  position: string;
  status: ApplicationStatus;
};

export type CalendarEvent = CalendarStudyEvent | CalendarApplicationEvent;
export type CalendarEventType = CalendarEvent["type"];

/** 기간 [from, to) 의 일정. from·to 는 ISO 문자열 */
export const getCalendarEvents = async (from: string, to: string) => {
  const res = await api.get<ApiResponse<CalendarEvent[]>>("/calendar", { params: { from, to } });
  return res.data;
};
