import { z } from "zod";

const PHONE_REGEX = /^01[0-9]{8,9}$/;

const EXPERIENCE_LEVELS = [
  "STUDENT",
  "JOB_SEEKER",
  "NEW_DEVELOPER",
  "JUNIOR_DEVELOPER",
  "EXPERIENCED_DEVELOPER",
] as const;

export const PROFILE_STACK_MAX = 20;

/** 동의 체크: true 만 허용 (빠지거나 false 면 400) */
const requiredAgreement = (message: string) => z.literal(true, { error: message });

export const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1),
  nickname: z.string().min(1),
  phone: z.string().regex(PHONE_REGEX, "휴대폰 번호 형식이 올바르지 않습니다.").optional(),

  jobTitle: z.string().optional(),
  experienceLevel: z.enum(EXPERIENCE_LEVELS).optional(),
  yearsOfExperience: z.number().int().min(0).max(60).optional(),
  interestedStack: z.array(z.string()).optional(),

  // 약관·개인정보처리방침 필수 동의 (현재 버전으로 기록)
  agreeTerms: requiredAgreement("이용약관에 동의해주세요."),
  agreePrivacy: requiredAgreement("개인정보처리방침에 동의해주세요."),
});

/** 기존 사용자의 현재 버전 재동의 */
export const consentSchema = z
  .object({
    agreeTerms: requiredAgreement("이용약관에 동의해주세요."),
    agreePrivacy: requiredAgreement("개인정보처리방침에 동의해주세요."),
  })
  .strict();

// 비밀번호 길이 규칙은 가입 시에만 적용 (규칙 변경 전 가입자도 로그인 가능하도록 min(1))
export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

export const resetPasswordSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8),
});

// PATCH /auth/me/password — 새 비밀번호 규칙은 가입과 같다 (8자 이상).
// 현재 비밀번호는 비밀번호가 있는 계정만 필요하다 (소셜 가입 계정은 처음 설정할 때 생략, 서비스에서 확인)
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "현재 비밀번호를 입력해주세요.").optional(),
    newPassword: z.string().min(8, "새 비밀번호는 8자 이상이어야 합니다."),
  })
  .strict()
  .refine((body) => body.currentPassword !== body.newPassword, {
    message: "새 비밀번호가 현재 비밀번호와 같습니다.",
    path: ["newPassword"],
  });

// DELETE /auth/me — 본인 재확인: 비밀번호, 비밀번호가 없는 소셜 가입 계정은 가입 이메일 (서비스에서 계정에 맞는 값을 확인)
export const deleteAccountSchema = z
  .object({
    password: z.string().min(1, "비밀번호를 입력해주세요.").optional(),
    email: z.string().trim().min(1, "가입한 이메일을 입력해주세요.").optional(),
  })
  .strict()
  .refine((body) => body.password !== undefined || body.email !== undefined, {
    message: "비밀번호 또는 가입한 이메일을 입력해주세요.",
    path: ["password"],
  });

// POST /auth/oauth/complete — 소셜 가입 완료 (이메일은 제공자가 확인한 값을 서버가 보관하므로 받지 않는다)
export const oauthCompleteSchema = z
  .object({
    name: z.string().trim().min(1, "이름을 입력해주세요.").max(50, "이름은 50자 이하로 입력해주세요."),
    nickname: z
      .string()
      .trim()
      .min(1, "닉네임을 입력해주세요.")
      .max(30, "닉네임은 30자 이하로 입력해주세요."),
    agreeTerms: requiredAgreement("이용약관에 동의해주세요."),
    agreePrivacy: requiredAgreement("개인정보처리방침에 동의해주세요."),
  })
  .strict();

export const findEmailRequestSchema = z.object({
  phone: z.string().regex(PHONE_REGEX, "휴대폰 번호 형식이 올바르지 않습니다."),
});

export const findEmailVerifySchema = z.object({
  phone: z.string().regex(PHONE_REGEX, "휴대폰 번호 형식이 올바르지 않습니다."),
  code: z.string().length(6),
});

/**
 * PATCH /auth/me — 프로필 수정. 보낸 항목만 바꾸고, 선택 항목은 null 로 지울 수 있다.
 * 이메일·전화번호·비밀번호는 별도 인증이 필요하므로 받지 않는다 (strict: 모르는 키가 있으면 400).
 */
export const updateProfileSchema = z
  .object({
    name: z.string().trim().min(1, "이름을 입력해주세요.").max(50, "이름은 50자 이하로 입력해주세요."),
    nickname: z
      .string()
      .trim()
      .min(1, "닉네임을 입력해주세요.")
      .max(30, "닉네임은 30자 이하로 입력해주세요."),
    // 빈 문자열은 입력을 지운 것으로 보고 null 로 저장
    jobTitle: z
      .string()
      .trim()
      .max(100, "희망 직무는 100자 이하로 입력해주세요.")
      .transform((value) => value || null)
      .nullable(),
    experienceLevel: z.enum(EXPERIENCE_LEVELS).nullable(),
    yearsOfExperience: z
      .number()
      .int("경력 연수는 정수로 입력해주세요.")
      .min(0, "경력 연수는 0 이상이어야 합니다.")
      .max(60, "경력 연수는 60 이하로 입력해주세요.")
      .nullable(),
    // 대소문자만 다른 중복은 처음 입력한 것만 남긴다
    interestedStack: z
      .array(z.string().trim().min(1, "빈 기술 스택은 넣을 수 없습니다.").max(30, "기술 스택은 30자 이하로 입력해주세요."))
      .max(PROFILE_STACK_MAX, `관심 기술 스택은 ${PROFILE_STACK_MAX}개까지 입력할 수 있습니다.`)
      .transform((stacks) =>
        stacks.filter(
          (stack, index) => stacks.findIndex((other) => other.toLowerCase() === stack.toLowerCase()) === index,
        ),
      ),
    // 마감일·면접 D-1 리마인더 수신 여부 (opt-in, 기본 꺼짐)
    reminderEnabled: z.boolean(),
  })
  .partial()
  .strict()
  .refine((body) => Object.keys(body).length > 0, "수정할 항목이 없습니다.");

export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;
