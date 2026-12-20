import { Prisma } from "@prisma/client";
import { prisma } from "../prisma/prisma";
import { AppError } from "../errors/AppError";
import { containsInsensitive } from "../validations/listQuery";
import {
  PUBLIC_JOB_LIMIT_DEFAULT,
  type CareerLevel,
  type PublicJobQuery,
} from "../validations/publicJob.validation";
import { toPage, type Page } from "./pagination";
import { kstDayStart } from "./aiUsage.service";

/** 마감 임박 필터: 오늘(한국 시간)부터 7일 안에 마감되는 공고 */
export const DEADLINE_SOON_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export const NOT_FOUND_MESSAGE = "공고를 찾을 수 없습니다.";

/** 경력 구간 (년). max 가 null 이면 상한 없음 */
const CAREER_RANGES: Record<CareerLevel, { min: number; max: number | null }> = {
  entry: { min: 0, max: 0 },
  "1-3": { min: 1, max: 3 },
  "4-7": { min: 4, max: 7 },
  "8+": { min: 8, max: null },
};

/** 목록 응답에는 본문(content)과 내부 키를 넣지 않는다 */
const listSelect = {
  id: true,
  companyName: true,
  position: true,
  region: true,
  employmentType: true,
  careerMin: true,
  careerMax: true,
  techStacks: true,
  deadlineAt: true,
  source: true,
  createdAt: true,
} as const;

const detailSelect = {
  ...listSelect,
  url: true,
  content: true,
  sourceName: true,
  sourceUpdatedAt: true,
  updatedAt: true,
} as const;

/** 검색 조건 → where. 모든 조건은 AND, 기술 스택 안에서만 OR */
export const buildPublicJobWhere = (query: PublicJobQuery, now: Date): Prisma.PublicJobPostingWhereInput => {
  const and: Prisma.PublicJobPostingWhereInput[] = [{ isPublished: true }];

  if (query.q) {
    and.push({
      OR: [
        { companyName: containsInsensitive(query.q) },
        { position: containsInsensitive(query.q) },
        { content: containsInsensitive(query.q) },
      ],
    });
  }
  if (query.region) and.push({ region: query.region });
  if (query.employmentType) and.push({ employmentType: query.employmentType });

  if (query.career) {
    const range = CAREER_RANGES[query.career];
    // 경력 정보가 없는 공고(null)는 경력 조건으로 찾지 않는다
    and.push({ careerMin: { not: null, ...(range.max === null ? {} : { lte: range.max }) } });
    and.push({ OR: [{ careerMax: null }, { careerMax: { gte: range.min } }] });
  }

  if (query.stack && query.stack.length > 0) {
    and.push({ OR: query.stack.map((stack) => ({ techStacks: { has: stack } })) });
  }

  if (query.deadlineSoon) {
    const start = kstDayStart(now);
    and.push({ deadlineAt: { gte: now, lt: new Date(start.getTime() + DEADLINE_SOON_DAYS * DAY_MS) } });
  } else if (!query.closed) {
    // 기본: 마감되지 않은 공고와 마감일이 없는 공고만
    and.push({ OR: [{ deadlineAt: null }, { deadlineAt: { gte: now } }] });
  }

  return { AND: and };
};

/** 정렬: 생성 시각 내림차순 → id 내림차순 고정. cursor 는 마지막 행의 [createdAt, id] */
const withCursor = (
  where: Prisma.PublicJobPostingWhereInput,
  cursor: { value: Date; id: string } | undefined,
): Prisma.PublicJobPostingWhereInput => {
  if (!cursor) return where;
  return {
    AND: [
      where,
      {
        OR: [
          { createdAt: { lt: cursor.value } },
          { createdAt: cursor.value, id: { lt: cursor.id } },
        ],
      },
    ],
  };
};

export type PublicJobListItem = Prisma.PublicJobPostingGetPayload<{ select: typeof listSelect }>;

export const searchPublicJobs = async (
  query: PublicJobQuery,
  now: Date = new Date(),
): Promise<Page<PublicJobListItem>> => {
  const limit = query.limit ?? PUBLIC_JOB_LIMIT_DEFAULT;
  const where = withCursor(buildPublicJobWhere(query, now), query.cursor);

  const rows = await prisma.publicJobPosting.findMany({
    where,
    select: listSelect,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit + 1,
  });

  return toPage(rows, limit, (row) => row.createdAt);
};

export const getPublicJob = async (id: string) => {
  const posting = await prisma.publicJobPosting.findFirst({
    where: { id, isPublished: true },
    select: detailSelect,
  });
  if (!posting) throw new AppError(NOT_FOUND_MESSAGE, 404);
  return posting;
};
