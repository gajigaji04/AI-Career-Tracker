import type { PublicJobCareer, PublicJobEmploymentType } from "../api/publicJob";
import { diffDays, todayKey, toDateKey } from "../utils/date";

export const EMPLOYMENT_LABEL: Record<PublicJobEmploymentType, string> = {
  FULL_TIME: "정규직",
  CONTRACT: "계약직",
  INTERN: "인턴",
  PART_TIME: "파트타임",
  OTHER: "기타",
};

export const CAREER_LABEL: Record<PublicJobCareer, string> = {
  entry: "신입",
  "1-3": "1~3년",
  "4-7": "4~7년",
  "8+": "8년 이상",
};

/** 기술 스택 필터 칩. 샘플 데이터에 나오는 주요 스택만 둔다 */
export const PUBLIC_JOB_STACK_FILTERS = ["Java", "Spring", "React", "TypeScript", "Python", "Node.js", "AWS", "Docker"];

export const isEmploymentType = (value: string | null): value is PublicJobEmploymentType =>
  value !== null && Object.prototype.hasOwnProperty.call(EMPLOYMENT_LABEL, value);

export const isCareer = (value: string | null): value is PublicJobCareer =>
  value !== null && Object.prototype.hasOwnProperty.call(CAREER_LABEL, value);

/** 경력 범위 문구. 둘 다 없으면 "경력 무관" */
export const careerText = (min: number | null, max: number | null): string => {
  if (min === null && max === null) return "경력 무관";
  if (min === 0 && max === 0) return "신입";
  if (max === null) return `${min}년 이상`;
  if (min === null) return `${max}년 이하`;
  return `${min}~${max}년`;
};

/** 마감 표시: 마감일이 없으면 상시, 지났으면 마감, 아니면 D-n */
export const deadlineLabel = (deadlineAt: string | null): string => {
  if (!deadlineAt) return "상시 채용";
  const days = diffDays(todayKey(), toDateKey(deadlineAt));
  if (days < 0) return "마감";
  if (days === 0) return "오늘 마감";
  return `D-${days}`;
};
