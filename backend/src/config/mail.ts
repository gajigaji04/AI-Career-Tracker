/**
 * 메일 발신 설정. Resend 무료 플랜의 샌드박스 발신 주소(onboarding@resend.dev)는
 * 계정 소유자 본인 주소로만 보낼 수 있어서, 운영에서는 도메인 인증 후 RESEND_FROM_EMAIL 을 꼭 설정해야 한다.
 */
export const SANDBOX_SENDER = "onboarding@resend.dev";
export const DEFAULT_MAIL_FROM = `CareerHub <${SANDBOX_SENDER}>`;

/** 실제 발신 주소. 빈 값이면 기본(샌드박스) 주소 */
export const getMailFrom = (): string => process.env.RESEND_FROM_EMAIL || DEFAULT_MAIL_FROM;

export const isSandboxSender = (from: string): boolean => from.includes(SANDBOX_SENDER);

export const SANDBOX_SENDER_HINT =
  "발신 주소가 샌드박스(onboarding@resend.dev)라 계정 소유자 이메일로만 발송됩니다. Resend 도메인 인증 후 RESEND_FROM_EMAIL 을 설정하세요 (TODO P2-8).";
