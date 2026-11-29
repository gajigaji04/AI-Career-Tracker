import { z } from "zod";
import { dateString } from "./common";

/** 공고 본문 최대 길이. AI 분석에 본문 전체를 보내므로 Groq 토큰 한도 안에 들어오도록 제한한다. */
export const JOB_POSTING_CONTENT_MAX = 6000;

// 화면에서 링크(href)로 쓰이므로 javascript: 같은 스킴을 막고 http(s) 만 허용한다
const urlSchema = z
  .string()
  .trim()
  .max(2000, "URL 은 2000자 이하로 입력해주세요.")
  .url("올바른 URL 이 아닙니다.")
  .refine((value) => /^https?:\/\//i.test(value), "http 또는 https 주소만 입력할 수 있습니다.");

const companyNameSchema = z.string().trim().min(1, "회사명은 필수입니다.").max(100);
const positionSchema = z.string().trim().min(1, "직무명은 필수입니다.").max(100);
const contentSchema = z
  .string()
  .trim()
  .min(1, "공고 본문은 필수입니다.")
  .max(JOB_POSTING_CONTENT_MAX, `공고 본문은 ${JOB_POSTING_CONTENT_MAX}자 이하로 입력해주세요.`);

export const createJobPostingSchema = z.object({
  companyName: companyNameSchema,
  position: positionSchema,
  url: urlSchema.optional(),
  content: contentSchema,
  deadlineAt: dateString.optional(),
});

export const updateJobPostingSchema = z
  .object({
    companyName: companyNameSchema.optional(),
    position: positionSchema.optional(),
    // null 이면 입력했던 값을 지운다
    url: urlSchema.nullable().optional(),
    content: contentSchema.optional(),
    deadlineAt: dateString.nullable().optional(),
  })
  .strict();

/** GET /job-postings?q=&sort= */
export const jobPostingQuerySchema = z.object({
  // 회사명·직무명·본문(기술 키워드) 부분 일치 검색
  q: z.string().trim().max(100, "검색어는 100자 이하로 입력해주세요.").optional(),
  sort: z.enum(["recent", "deadline"]).default("recent"),
});

export type JobPostingQuery = z.infer<typeof jobPostingQuerySchema>;
