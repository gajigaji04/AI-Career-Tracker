import { api } from "./axios";
import type { ApiResponse } from "../types/api";

/** GET /dashboard: 기록 종류별 개수 */
export type DashboardStats = {
  studies: number;
  projects: number;
  applications: number;
};

export const getDashboard = async () => {
  const response = await api.get<ApiResponse<DashboardStats>>("/dashboard");
  return response.data;
};
