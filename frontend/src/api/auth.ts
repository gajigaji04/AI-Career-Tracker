import { api } from "./axios";
import type { ExperienceLevel, RegisterRequest } from "../types/auth";
import type { ApiMessage, ApiResponse } from "../types/api";

/** 로그인·회원가입 응답의 사용자 요약 */
export type AuthUser = {
  id: string;
  email: string;
  name: string;
};

export type ConsentItem = {
  currentVersion: string;
  /** 현재 버전에 동의한 시각. 동의하지 않았으면 null */
  agreedAt: string | null;
};

/** 현재 버전 약관·방침 동의 상태. required 면 재동의 화면을 보여 준다 */
export type ConsentStatus = {
  required: boolean;
  terms: ConsentItem;
  privacy: ConsentItem;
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
  /** ADMIN 이면 관리자 메뉴를 보여 준다 (권한 확인은 서버가 한다) */
  role: "USER" | "ADMIN";
  /** 비밀번호 설정 여부. 소셜 로그인으로만 가입했으면 false (비밀번호 설정·이메일로 탈퇴 확인) */
  hasPassword: boolean;
  createdAt: string;
  /** GET /auth/me 에만 있다 (PATCH 응답에는 없음 → 없으면 재동의를 묻지 않는다) */
  consent?: ConsentStatus;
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

/**
 * 로그인 응답. 탈퇴 유예 중인 계정이면 로그인 쿠키 대신 복구 확인 쿠키(10분)를 받고
 * restoreRequired 로 알려 준다 → 복구 확인 화면(/account/restore)으로 보낸다
 */
export type LoginResult = { user: AuthUser } | { restoreRequired: true; deletionScheduledAt: string };

export const login = async (email: string, password: string) => {
  const response = await api.post<ApiResponse<LoginResult>>("/auth/login", { email, password });
  return response.data;
};

/** 복구 확인 화면 정보 (복구 확인 쿠키가 없거나 만료면 404) */
export type RestoreInfo = { email: string; deletionScheduledAt: string };

export const getRestoreInfo = async () => {
  const response = await api.get<ApiResponse<RestoreInfo>>("/auth/restore");
  return response.data;
};

/** 탈퇴 유예 중인 계정 복구 후 로그인 (서버가 로그인 쿠키를 발급한다) */
export const restoreAccount = async () => {
  const response = await api.post<ApiResponse<{ user: AuthUser }>>("/auth/restore");
  return response.data;
};

/** 복구하지 않고 돌아가기: 복구 확인 쿠키만 지운다 */
export const cancelRestore = async () => {
  await api.delete<ApiMessage>("/auth/restore");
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

/** 현재 버전 약관·방침 재동의 */
export const agreeConsents = async () => {
  const response = await api.post<ApiResponse<ConsentStatus>>("/auth/me/consents", {
    agreeTerms: true,
    agreePrivacy: true,
  });
  return response.data;
};

/** Content-Disposition 의 filename 을 꺼낸다. 없으면 기본 이름 */
const fileNameFrom = (disposition: string | undefined) =>
  disposition?.match(/filename="([^"]+)"/)?.[1] ?? "careerhub-export.json";

/** 내 데이터 내보내기 (JSON 파일) */
export const exportMyData = async () => {
  const response = await api.get<Blob>("/auth/me/export", { responseType: "blob" });
  const disposition = response.headers["content-disposition"] as string | undefined;
  return { blob: response.data, fileName: fileNameFrom(disposition) };
};

export const updateProfile = async (data: UpdateProfileInput) => {
  const response = await api.patch<ApiResponse<Me>>("/auth/me", data);
  return response.data;
};

export type ChangePasswordInput = {
  /** 비밀번호가 없는 소셜 가입 계정은 보내지 않는다 (처음 설정) */
  currentPassword?: string;
  newPassword: string;
};

/** 성공하면 서버가 이 기기에 새 토큰 쿠키를 다시 발급한다 (다른 기기는 로그아웃) */
export const changePassword = async (data: ChangePasswordInput) => {
  const response = await api.patch<ApiMessage>("/auth/me/password", data);
  return response.data;
};

/** 탈퇴 본인 확인: 비밀번호, 비밀번호가 없는 소셜 가입 계정은 가입 이메일 */
export type DeleteAccountInput = { password: string } | { email: string };

/**
 * 회원 탈퇴 신청. 계정은 30일 유예 뒤 삭제되고(그 전에 로그인하면 복구), 서버가 토큰 쿠키를 지운다.
 * 응답의 deletionScheduledAt 은 삭제 예정 시각
 */
export const deleteAccount = async (confirm: DeleteAccountInput) => {
  const response = await api.delete<ApiMessage & { data: { deletionScheduledAt: string } }>("/auth/me", {
    data: confirm,
  });
  return response.data;
};
