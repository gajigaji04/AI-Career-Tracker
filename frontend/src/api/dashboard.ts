import { api } from "./axios";
import type { ApiResponse } from "../types/api";

/** GET /dashboard 의 주간 학습 (최근 7일, 한국 시간 오늘 포함) */
export type WeeklyStudy = {
  /** "YYYY-MM-DD" */
  from: string;
  /** "YYYY-MM-DD" */
  to: string;
  totalMinutes: number;
  days: { date: string; minutes: number }[];
};

/** 현재 단계 기준 누적 퍼널. rejected 는 탈락 건수 (퍼널 단계에는 넣지 않음) */
export type Funnel = {
  applied: number;
  documentPass: number;
  interview: number;
  finalPass: number;
  rejected: number;
};

/** GET /dashboard: 기록 종류별 개수 + 주간 학습 + 지원 퍼널 */
export type DashboardStats = {
  studies: number;
  projects: number;
  applications: number;
  weeklyStudy: WeeklyStudy;
  funnel: Funnel;
};

export const getDashboard = async () => {
  const response = await api.get<ApiResponse<DashboardStats>>("/dashboard");
  return response.data;
};
