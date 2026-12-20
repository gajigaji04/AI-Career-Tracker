import { prisma } from "../prisma/prisma";
import { AppError } from "../errors/AppError";

/**
 * 내 데이터 내보내기 (JSON). 본인 행만 사용자 관계로 한 번에 읽는다.
 * 빼는 값: 비밀번호 해시, 인증번호·재설정 토큰, 토큰 버전 (인증용 내부 값),
 * 이력서 저장 경로(fileUrl, 내부 저장소 키). 이력서 원본 파일은 포함하지 않는다 (이력서 화면에서 내려받기).
 * 리마인더 발송 기록(ReminderDispatch)은 중복 발송 방지용 내부 기록이라 뺀다.
 */
export const EXPORT_FORMAT_VERSION = 1;

const exportSelect = {
  id: true,
  email: true,
  name: true,
  nickname: true,
  phone: true,
  jobTitle: true,
  experienceLevel: true,
  yearsOfExperience: true,
  interestedStack: true,
  reminderEnabled: true,
  createdAt: true,
  updatedAt: true,
  consents: { select: { type: true, version: true, agreedAt: true }, orderBy: { agreedAt: "asc" } },
  // 소셜 로그인 연결 (제공자 쪽 고유 ID 는 내부 대조용이라 뺀다)
  oauthAccounts: { select: { provider: true, email: true, createdAt: true }, orderBy: { createdAt: "asc" } },
  studies: { orderBy: { studyDate: "asc" } },
  projects: { orderBy: { createdAt: "asc" } },
  applications: {
    orderBy: { createdAt: "asc" },
    include: {
      statusHistories: { orderBy: { changedAt: "asc" } },
      interviews: { orderBy: { scheduledAt: "asc" } },
    },
  },
  jobPostings: { orderBy: { createdAt: "asc" } },
  jobFitAnalyses: { orderBy: { createdAt: "asc" } },
  resumes: {
    orderBy: { version: "asc" },
    select: { id: true, fileName: true, version: true, createdAt: true },
  },
  resumeAnalyses: { orderBy: { createdAt: "asc" } },
  aiAnalyses: {
    orderBy: { createdAt: "asc" },
    include: { revisions: { orderBy: { createdAt: "asc" }, select: { content: true, createdAt: true } } },
  },
  mockInterviewSessions: {
    orderBy: { createdAt: "asc" },
    include: { turns: { orderBy: { seq: "asc" } } },
  },
  aiUsages: {
    orderBy: { createdAt: "asc" },
    select: { feature: true, status: true, promptTokens: true, completionTokens: true, createdAt: true, completedAt: true },
  },
} as const;

export const exportUserData = async (userId: string, now: Date = new Date()) => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: exportSelect });
  if (!user) throw new AppError("사용자를 찾을 수 없습니다.", 404);

  const {
    consents,
    oauthAccounts,
    studies,
    projects,
    applications,
    jobPostings,
    jobFitAnalyses,
    resumes,
    resumeAnalyses,
    aiAnalyses,
    mockInterviewSessions,
    aiUsages,
    ...profile
  } = user;

  return {
    format: "careerhub-export",
    formatVersion: EXPORT_FORMAT_VERSION,
    exportedAt: now.toISOString(),
    profile,
    consents,
    oauthAccounts,
    studies,
    projects,
    applications,
    jobPostings,
    jobFitAnalyses,
    resumes,
    resumeAnalyses,
    aiAnalyses,
    mockInterviewSessions,
    aiUsages,
  };
};
