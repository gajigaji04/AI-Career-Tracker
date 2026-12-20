import type { Prisma } from "@prisma/client";
import { prisma } from "../prisma/prisma";
import { AppError } from "../errors/AppError";
import type { JobPostingQuery } from "../validations/jobPosting.validation";

interface CreateJobPostingDto {
  companyName: string;
  position: string;
  url?: string;
  content: string;
  deadlineAt?: string;
}

interface UpdateJobPostingDto {
  companyName?: string;
  position?: string;
  /** null 이면 지운다 */
  url?: string | null;
  content?: string;
  deadlineAt?: string | null;
}

const NOT_FOUND_MESSAGE = "채용 공고를 찾을 수 없습니다.";
const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** 한국 시간 기준 오늘 0시 (UTC Date) */
const startOfTodayKst = (now: Date) =>
  new Date(Math.floor((now.getTime() + KST_OFFSET_MS) / DAY_MS) * DAY_MS - KST_OFFSET_MS);

// 목록에서는 본문(최대 6000자)을 빼고, 연결된 지원 내역과 최신 분석 결과 요약만 함께 내려준다
const listSelect = {
  id: true,
  companyName: true,
  position: true,
  url: true,
  deadlineAt: true,
  createdAt: true,
  updatedAt: true,
  applications: { select: { id: true }, take: 1 },
  fitAnalyses: {
    select: { id: true, status: true, score: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 1,
  },
} satisfies Prisma.JobPostingSelect;

type JobPostingListRow = Prisma.JobPostingGetPayload<{ select: typeof listSelect }>;

const toListItem = ({ applications, fitAnalyses, ...posting }: JobPostingListRow) => ({
  ...posting,
  applicationId: applications[0]?.id ?? null,
  latestAnalysis: fitAnalyses[0] ?? null,
});

/**
 * 마감 임박순: 마감 전 공고(마감일 빠른 순) → 마감일 없는 공고 → 마감 지난 공고(최근 마감 순).
 * 마감일은 한국 시간 날짜 기준이라 오늘 마감인 공고는 "마감 전"에 넣는다.
 * 단순 오름차순이면 이미 지난 공고가 맨 위에 오므로 애플리케이션에서 정렬한다 (사용자별 공고 수가 적어 부담 없음).
 */
const sortByDeadline = <T extends { deadlineAt: Date | null; createdAt: Date }>(rows: T[], now: Date) => {
  const today = startOfTodayKst(now).getTime();
  const group = (row: T) => {
    if (!row.deadlineAt) return 1;
    return row.deadlineAt.getTime() >= today ? 0 : 2;
  };

  return [...rows].sort((a, b) => {
    const diff = group(a) - group(b);
    if (diff !== 0) return diff;
    if (a.deadlineAt && b.deadlineAt) {
      const ad = a.deadlineAt.getTime();
      const bd = b.deadlineAt.getTime();
      if (ad !== bd) return group(a) === 0 ? ad - bd : bd - ad;
    }
    return b.createdAt.getTime() - a.createdAt.getTime();
  });
};

export const createJobPosting = async (userId: string, data: CreateJobPostingDto) => {
  return prisma.jobPosting.create({
    data: {
      companyName: data.companyName,
      position: data.position,
      url: data.url ?? null,
      content: data.content,
      deadlineAt: data.deadlineAt ? new Date(data.deadlineAt) : null,
      userId,
    },
  });
};

export const getJobPostings = async (userId: string, query: JobPostingQuery) => {
  const where: Prisma.JobPostingWhereInput = { userId };
  if (query.q) {
    const contains = { contains: query.q, mode: "insensitive" as const };
    where.OR = [{ companyName: contains }, { position: contains }, { content: contains }];
  }

  const rows = await prisma.jobPosting.findMany({
    where,
    select: listSelect,
    orderBy: { createdAt: "desc" },
  });

  const sorted = query.sort === "deadline" ? sortByDeadline(rows, new Date()) : rows;
  return sorted.map(toListItem);
};

export const getJobPostingById = async (id: string, userId: string) => {
  const posting = await prisma.jobPosting.findFirst({
    where: { id, userId },
    include: { applications: { select: { id: true }, take: 1 } },
  });

  if (!posting) throw new AppError(NOT_FOUND_MESSAGE, 404);

  const { applications, ...rest } = posting;
  return { ...rest, applicationId: applications[0]?.id ?? null };
};

/** 소유권 확인용. 없거나 남의 공고면 404 */
export const findOwnedJobPosting = async (id: string, userId: string) => {
  const posting = await prisma.jobPosting.findFirst({ where: { id, userId } });
  if (!posting) throw new AppError(NOT_FOUND_MESSAGE, 404);
  return posting;
};

export const updateJobPosting = async (id: string, userId: string, data: UpdateJobPostingDto) => {
  await findOwnedJobPosting(id, userId);

  // 허용 필드만 골라서 전달 (userId 등 변경 차단)
  const updateData: Prisma.JobPostingUpdateInput = {};
  if (data.companyName !== undefined) updateData.companyName = data.companyName;
  if (data.position !== undefined) updateData.position = data.position;
  if (data.url !== undefined) updateData.url = data.url;
  if (data.content !== undefined) updateData.content = data.content;
  if (data.deadlineAt !== undefined) {
    updateData.deadlineAt = data.deadlineAt === null ? null : new Date(data.deadlineAt);
  }

  return prisma.jobPosting.update({ where: { id }, data: updateData });
};

/** 공고 삭제. 연결된 지원 내역은 남고(연결만 해제), 적합도 분석 결과는 함께 삭제된다 */
export const deleteJobPosting = async (id: string, userId: string) => {
  await findOwnedJobPosting(id, userId);
  await prisma.jobPosting.delete({ where: { id } });
};

/**
 * 트랜잭션 안에서 공고 행을 잠근다 (같은 공고에 대한 동시 요청을 한 줄로 세우기 위함).
 * 본인 공고가 아니거나 없으면 404.
 */
export const lockOwnedJobPosting = async (tx: Prisma.TransactionClient, id: string, userId: string) => {
  const rows = await tx.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "JobPosting" WHERE "id" = ${id} AND "userId" = ${userId} FOR UPDATE
  `;
  if (rows.length === 0) throw new AppError(NOT_FOUND_MESSAGE, 404);
};

/**
 * 공고로 지원 내역을 만든다. 회사명·직무명·마감일을 복사하고 원본 공고와 연결한다.
 * 공고 하나에 지원 내역은 하나만 허용 (이미 있으면 409). 동시 요청은 행 잠금으로 막는다.
 */
export const createApplicationFromJobPosting = async (id: string, userId: string) => {
  return prisma.$transaction(async (tx) => {
    await lockOwnedJobPosting(tx, id, userId);

    const existing = await tx.application.findFirst({
      where: { jobPostingId: id, userId },
      select: { id: true },
    });
    if (existing) throw new AppError("이미 이 공고로 만든 지원 내역이 있습니다.", 409);

    const posting = await tx.jobPosting.findUniqueOrThrow({ where: { id } });

    return tx.application.create({
      data: {
        companyName: posting.companyName,
        position: posting.position,
        status: "APPLIED",
        appliedAt: new Date(),
        deadlineAt: posting.deadlineAt,
        memo: null,
        jobPostingId: posting.id,
        userId,
        statusHistories: { create: { fromStatus: null, toStatus: "APPLIED" } },
      },
    });
  });
};
