import type { ApplicationStatus, InterviewType } from "../api/application";

/** 전형 진행 순서 (파이프라인·필터·차트 공통) */
export const APPLICATION_STATUSES: ApplicationStatus[] = [
  "APPLIED",
  "DOCUMENT_PASS",
  "INTERVIEW",
  "FINAL_PASS",
  "REJECTED",
];

export const APPLICATION_STATUS_LABEL: Record<ApplicationStatus, string> = {
  APPLIED: "지원",
  DOCUMENT_PASS: "서류통과",
  INTERVIEW: "면접",
  FINAL_PASS: "최종합격",
  REJECTED: "불합격",
};

export const INTERVIEW_TYPES: InterviewType[] = ["ONLINE", "OFFLINE", "PHONE", "OTHER"];

export const INTERVIEW_TYPE_LABEL: Record<InterviewType, string> = {
  ONLINE: "온라인",
  OFFLINE: "대면",
  PHONE: "전화",
  OTHER: "기타",
};

/** "2차 면접" */
export const interviewRoundLabel = (round: number) => `${round}차 면접`;

/** 아직 결과가 나오지 않은 단계 */
export const IN_PROGRESS_STATUSES: ApplicationStatus[] = ["APPLIED", "DOCUMENT_PASS", "INTERVIEW"];

export const formatDate = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleDateString("ko-KR", { year: "numeric", month: "2-digit", day: "2-digit" })
    : "-";
