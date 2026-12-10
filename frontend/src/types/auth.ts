export interface LoginRequest {
  email: string;
  password: string;
}

export type ExperienceLevel =
  | "STUDENT"
  | "JOB_SEEKER"
  | "NEW_DEVELOPER"
  | "JUNIOR_DEVELOPER"
  | "EXPERIENCED_DEVELOPER";

export interface RegisterRequest {
  email: string;
  password: string;
  name: string;
  nickname: string;
  phone?: string;
  jobTitle?: string;
  experienceLevel?: ExperienceLevel;
  yearsOfExperience?: number;
  interestedStack?: string[];
  /** 필수 동의 (D1). 체크하지 않으면 가입 요청을 보내지 않는다 */
  agreeTerms: true;
  agreePrivacy: true;
}
