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
  /** 마감일·면접 D-1 리마인더 수신 (기본 꺼짐) */
  reminderEnabled: boolean;
  createdAt: string;
};

/** PATCH /auth/me — 보낸 항목만 수정. 선택 항목은 null 로 지운다 */
export type UpdateProfileInput = Partial<{
  name: string;
  nickname: string;
  reminderEnabled: boolean;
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

export type ChangePasswordInput = {
  currentPassword: string;
  newPassword: string;
};

/** 성공하면 서버가 이 기기에 새 토큰 쿠키를 다시 발급한다 (다른 기기는 로그아웃) */
export const changePassword = async (data: ChangePasswordInput) => {
  const response = await api.patch<ApiMessage>("/auth/me/password", data);
  return response.data;
};

/** 회원 탈퇴. 성공하면 서버가 토큰 쿠키를 지운다 */
export const deleteAccount = async (password: string) => {
  const response = await api.delete<ApiMessage>("/auth/me", { data: { password } });
  return response.data;
};
