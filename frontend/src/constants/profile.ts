import type { ExperienceLevel } from "../types/auth";

/** 회원가입·프로필 수정 화면에서 쓰는 커리어 정보 선택지 */

export const EXPERIENCE_LEVELS: { value: ExperienceLevel; label: string }[] = [
  { value: "STUDENT", label: "학생" },
  { value: "JOB_SEEKER", label: "취준생" },
  { value: "NEW_DEVELOPER", label: "신입 개발자" },
  { value: "JUNIOR_DEVELOPER", label: "주니어 개발자" },
  { value: "EXPERIENCED_DEVELOPER", label: "경력 개발자" },
];

/** 경력 연차 입력칸을 보여 주는 경력 수준 */
export const YEARS_INPUT_LEVELS: ExperienceLevel[] = ["JUNIOR_DEVELOPER", "EXPERIENCED_DEVELOPER"];

/** 관심 기술 스택 최대 개수 (서버 updateProfileSchema 와 같은 값) */
export const PROFILE_STACK_MAX = 20;

export const JOB_TITLE_OPTIONS = [
  "프론트엔드 개발자",
  "백엔드 개발자",
  "풀스택 개발자",
  "모바일 개발자 (iOS)",
  "모바일 개발자 (Android)",
  "데이터 엔지니어",
  "데이터 사이언티스트",
  "머신러닝/AI 엔지니어",
  "DevOps 엔지니어",
  "인프라/시스템 엔지니어",
  "QA 엔지니어",
  "보안 엔지니어",
  "게임 개발자",
  "임베디드 개발자",
  "프로덕트 매니저",
  "UI/UX 디자이너",
];

export const STACK_OPTIONS = [
  // Frontend
  "React", "Vue", "Angular", "Svelte", "Next.js", "Nuxt.js", "TypeScript", "JavaScript",
  // Backend
  "Node.js", "Express", "NestJS", "Spring", "Spring Boot", "Django", "FastAPI", "Flask",
  "Ruby on Rails", "Laravel", "ASP.NET",
  // Languages
  "Java", "Python", "Go", "Rust", "Kotlin", "Swift", "C++", "C#", "PHP", "Ruby",
  // Database
  "MySQL", "PostgreSQL", "MongoDB", "Redis", "Elasticsearch",
  // DevOps/Infra
  "Docker", "Kubernetes", "AWS", "GCP", "Azure", "Terraform", "GitHub Actions", "Jenkins",
  // Mobile
  "React Native", "Flutter", "Android", "iOS",
];
