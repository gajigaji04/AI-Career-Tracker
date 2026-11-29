/**
 * 백엔드 공통 응답 형태.
 * - 데이터 응답: `{ success: true, data }` (목록·생성·수정·조회)
 * - 메시지 응답: `{ success, message? }` (삭제·로그아웃·비밀번호 재설정 등)
 * - 오류 응답(4xx·5xx)은 axios 가 예외로 던지므로 성공 타입에 넣지 않는다.
 */
export type ApiResponse<T> = {
  success: true;
  data: T;
};

export type ApiMessage = {
  success: boolean;
  message?: string;
};

/** 오류 응답 본문 (error.middleware.ts) */
export type ApiErrorBody = {
  success: false;
  message: string;
};
