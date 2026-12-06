import { prisma } from "../prisma/prisma";

// AI 프롬프트에 넣을 사용자·외부 데이터를 만드는 공통 함수 (자기소개서·면접 질문·공고 적합도 분석에서 사용)

export const EXPERIENCE_LABELS: Record<string, string> = {
  STUDENT: "학생",
  JOB_SEEKER: "취업 준비생",
  NEW_DEVELOPER: "신입 개발자",
  JUNIOR_DEVELOPER: "주니어 개발자",
  EXPERIENCED_DEVELOPER: "경력 개발자",
};

// 프롬프트에서 데이터 영역을 구분하는 태그. 입력 안에 같은 태그가 있으면 영역을 벗어날 수 있으므로 지운다.
const DELIMITER_TAG = /<\s*\/?\s*(job_posting|candidate|application|resume|transcript)\b[^>]*>/gi;
// 줄바꿈·탭을 제외한 제어 문자
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/** 프롬프트에 넣을 외부·사용자 입력 정리: 제어 문자·구분 태그 제거, 길이 제한 */
export const sanitizeForPrompt = (value: string, maxLength: number) =>
  value
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_CHARS, "")
    .replace(DELIMITER_TAG, "")
    .trim()
    .slice(0, maxLength);

/**
 * 지원자 정보 블록 (`<candidate>` 태그 안에 넣을 내용).
 * 프로필(희망 직무·경력·관심 스택)과 최근 프로젝트·학습 기록 5건씩. 비어 있는 항목은 "미입력"/"없음" 으로 채운다.
 */
export const buildCandidateBlock = async (userId: string, options: { includeName?: boolean } = {}) => {
  const [user, projects, studies] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, jobTitle: true, experienceLevel: true, yearsOfExperience: true, interestedStack: true },
    }),
    prisma.project.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { title: true, description: true, techStack: true },
    }),
    prisma.study.findMany({
      where: { userId },
      orderBy: { studyDate: "desc" },
      take: 5,
      select: { title: true, category: true },
    }),
  ]);

  const clean = (value: string, max = 300) => sanitizeForPrompt(value, max);
  const experience = user?.experienceLevel ? EXPERIENCE_LABELS[user.experienceLevel] : null;
  const stacks = (user?.interestedStack ?? []).map((s) => clean(s, 50)).filter(Boolean);

  const lines = [
    ...(options.includeName ? [`이름: ${user?.name ? clean(user.name, 50) || "지원자" : "지원자"}`] : []),
    `희망 직무: ${user?.jobTitle ? clean(user.jobTitle, 100) || "미입력" : "미입력"}`,
    `경력 수준: ${experience ?? "미입력"}${
      user?.yearsOfExperience != null ? ` (${user.yearsOfExperience}년)` : ""
    }`,
    `관심 기술 스택: ${stacks.length ? stacks.join(", ") : "미입력"}`,
    "",
    "프로젝트:",
    ...(projects.length
      ? projects.map(
          (p) =>
            `- ${clean(p.title, 100)}: ${clean(p.description)} (기술 스택: ${
              p.techStack.map((s) => clean(s, 50)).join(", ") || "없음"
            })`,
        )
      : ["- 등록된 프로젝트 없음"]),
    "",
    "최근 학습 기록:",
    ...(studies.length
      ? studies.map((s) => `- ${clean(s.title, 100)} (${clean(s.category, 50)})`)
      : ["- 등록된 학습 기록 없음"]),
  ];

  return lines.join("\n");
};
