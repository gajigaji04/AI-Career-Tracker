import { api } from "./axios";
import type { ApiResponse } from "../types/api";
import type { ApplicationStatus, InterviewType } from "./application";

export type CalendarStudyEvent = {
  type: "STUDY";
  date: string;
  studyId: string;
  title: string;
  category: string;
  /** 분 */
  studyTime: number;
};

/** 지원 내역에서 나오는 일정: 지원일·공고 마감일 */
export type CalendarApplicationEvent = {
  type: "APPLIED" | "DEADLINE";
  date: string;
  applicationId: string;
  companyName: string;
  position: string;
  status: ApplicationStatus;
};

/** 면접 일정 (지원 내역 하나에 여러 건) */
export type CalendarInterviewEvent = Omit<CalendarApplicationEvent, "type"> & {
  type: "INTERVIEW";
  interviewId: string;
  round: number;
  interviewType: InterviewType;
  location: string | null;
};

/** 채용 공고 마감일 (지원 내역이 연결되지 않은 공고만. 연결되면 지원 내역의 DEADLINE 으로 나온다) */
export type CalendarJobPostingEvent = {
  type: "JOB_POSTING_DEADLINE";
  date: string;
  jobPostingId: string;
  companyName: string;
  position: string;
};

export type CalendarEvent =
  | CalendarStudyEvent
  | CalendarApplicationEvent
  | CalendarInterviewEvent
  | CalendarJobPostingEvent;
export type CalendarEventType = CalendarEvent["type"];

/** 기간 [from, to) 의 일정. from·to 는 ISO 문자열 */
export const getCalendarEvents = async (from: string, to: string) => {
  const res = await api.get<ApiResponse<CalendarEvent[]>>("/calendar", { params: { from, to } });
  return res.data;
};
