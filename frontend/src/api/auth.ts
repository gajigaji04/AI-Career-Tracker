import { api } from "./axios";
import type { ExperienceLevel, RegisterRequest } from "../types/auth";
import type { ApiMessage, ApiResponse } from "../types/api";

/** 로그인·회원가입 응답의 사용자 요약 */
export type AuthUser = {
  id: string;
  email: string;
  name: string;
};

/** GET /auth/me */
export type Me = AuthUser & {
  nickname: string;
  jobTitle: string | null;
  experienceLevel: ExperienceLevel | null;
  yearsOfExperience: number | null;
  interestedStack: string[];
  createdAt: string;
};

/** PATCH /auth/me — 보낸 항목만 수정. 선택 항목은 null 로 지운다 */
export type UpdateProfileInput = Partial<{
  name: string;
  nickname: string;
  jobTitle: string | null;
  experienceLevel: ExperienceLevel | null;
  yearsOfExperience: number | null;
  interestedStack: string[];
}>;

export const login = async (email: string, password: string) => {
  const response = await api.post<ApiResponse<{ user: AuthUser }>>("/auth/login", { email, password });
  return response.data;
};

export const register = async (data: RegisterRequest) => {
  const response = await api.post<ApiResponse<AuthUser & { nickname: string }>>("/auth/register", data);
  return response.data;
};

export const forgotPassword = async (email: string) => {
  const response = await api.post<ApiMessage>("/auth/forgot-password", { email });
  return response.data;
};

export const resetPassword = async (token: string, password: string) => {
  const response = await api.post<ApiMessage>("/auth/reset-password", { token, password });
  return response.data;
};

export const logout = async () => {
  await api.post<ApiMessage>("/auth/logout");
};

export const requestFindEmail = async (phone: string) => {
  const response = await api.post<ApiMessage>("/auth/find-email/request", { phone });
  return response.data;
};

export const verifyFindEmail = async (phone: string, code: string) => {
  const response = await api.post<ApiResponse<{ email: string }>>("/auth/find-email/verify", { phone, code });
  return response.data;
};

export const getMe = async () => {
  const response = await api.get<ApiResponse<Me>>("/auth/me");
  return response.data;
};

export const updateProfile = async (data: UpdateProfileInput) => {
  const response = await api.patch<ApiResponse<Me>>("/auth/me", data);
  return response.data;
};
