import { api } from "./axios";
import type { ApiResponse } from "../types/api";

export type AdminStatsPeriod = "7" | "30";

export type AdminFeatureUsage = {
  feature: string;
  label: string;
  total: number;
  succeeded: number;
  failed: number;
  pending: number;
};

/** GET /admin/stats: 전체 사용자 기준 집계 (개인 정보 없음). 기간은 한국 시간 오늘 포함 최근 N일 */
export type AdminStats = {
  period: { days: number; from: string; to: string };
  /** total 은 탈퇴 유예 중인 계정 제외, pendingDeletion 은 유예 중인 계정 수 */
  users: { total: number; newInPeriod: number; pendingDeletion: number };
  aiUsage: {
    total: number;
    succeeded: number;
    failed: number;
    pending: number;
    promptTokens: number;
    completionTokens: number;
    byFeature: AdminFeatureUsage[];
  };
  daily: { date: string; signups: number; aiCalls: number; aiFailures: number }[];
};

export const getAdminStats = async (days: AdminStatsPeriod) => {
  const response = await api.get<ApiResponse<AdminStats>>("/admin/stats", { params: { days } });
  return response.data;
};
