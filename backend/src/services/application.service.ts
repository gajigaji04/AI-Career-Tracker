import { prisma } from "../prisma/prisma";
import { AppError } from "../errors/AppError";
import type { Prisma } from "@prisma/client";
import type { ApplicationListQuery, UpdateApplicationDto } from "../validations/application.validation";
import { takeFor, toPage } from "./pagination";
import { containsInsensitive } from "../validations/listQuery";

type ApplicationStatus = "APPLIED" | "DOCUMENT_PASS" | "INTERVIEW" | "FINAL_PASS" | "REJECTED";

interface CreateApplicationDto {
  companyName: string;
  position: string;
  status: ApplicationStatus;
  appliedAt?: string;
  deadlineAt?: string;
  memo?: string;
}

const NOT_FOUND_MESSAGE = "지원 내역을 찾을 수 없습니다.";

/** 선택 날짜 필드: 값이 있으면 Date, null 이면 지움 */
const toOptionalDate = (value: string | null) => (value === null ? null : new Date(value));

/**
 * 트랜잭션 안에서 내 지원 내역 행을 잠그고 현재 단계를 돌려준다 (없거나 남의 것이면 404).
 * 같은 지원 내역의 단계를 동시에 바꿔도 변경 기록의 "이전 단계"가 어긋나지 않게 한다.
 */
export const lockOwnedApplication = async (tx: Prisma.TransactionClient, id: string, userId: string) => {
  const rows = await tx.$queryRaw<{ id: string; status: ApplicationStatus }[]>`
    SELECT "id", "status"::text AS "status" FROM "Application" WHERE "id" = ${id} AND "userId" = ${userId} FOR UPDATE
  `;
  const row = rows[0];
  if (!row) throw new AppError(NOT_FOUND_MESSAGE, 404);
  return row;
};

/** 지원 내역 생성. 최초 단계를 변경 기록의 첫 행(fromStatus = null)으로 함께 남긴다 */
export const createApplication = async (
  userId: string,
  data: CreateApplicationDto,
) => {
  return prisma.application.create({
    data: {
      companyName: data.companyName,
      position: data.position,
      status: data.status,
      appliedAt: data.appliedAt ? new Date(data.appliedAt) : new Date(),
      deadlineAt: data.deadlineAt ? new Date(data.deadlineAt) : null,
      memo: data.memo ?? null,
      userId,
      statusHistories: { create: { fromStatus: null, toStatus: data.status } },
    },
  });
};

/**
 * 지원 내역 목록: 지원일 최신순 → id 순. 검색(회사명·직무·메모, 대소문자 무시)·단계 필터·cursor 페이지네이션.
 * limit 이 없으면 조건에 맞는 전체를 돌려준다 (대시보드·AI 화면은 전체 목록을 쓴다).
 */
export const getApplications = async (userId: string, query: ApplicationListQuery = {}) => {
  const conditions: Prisma.ApplicationWhereInput[] = [];

  if (query.q) {
    const contains = containsInsensitive(query.q);
    conditions.push({ OR: [{ companyName: contains }, { position: contains }, { memo: contains }] });
  }

  if (query.status) {
    conditions.push({ status: query.status });
  }

  if (query.cursor) {
    const { value, id } = query.cursor;
    conditions.push({ OR: [{ appliedAt: { lt: value } }, { appliedAt: value, id: { lt: id } }] });
  }

  const rows = await prisma.application.findMany({
    where: { userId, AND: conditions },
    orderBy: [{ appliedAt: "desc" }, { id: "desc" }],
    ...takeFor(query.limit),
  });

  return toPage(rows, query.limit, (row) => row.appliedAt);
};

/** 단계별 지원 내역 수 (검색·필터와 무관한 전체 기준). 지원 현황 화면의 단계 버튼 건수용 */
export const getStatusCounts = async (userId: string) => {
  const groups = await prisma.application.groupBy({
    by: ["status"],
    where: { userId },
    _count: { _all: true },
  });

  const counts: Record<ApplicationStatus, number> = {
    APPLIED: 0,
    DOCUMENT_PASS: 0,
    INTERVIEW: 0,
    FINAL_PASS: 0,
    REJECTED: 0,
  };
  for (const group of groups) counts[group.status] = group._count._all;
  return counts;
};

export const getApplicationById = async (id: string, userId: string) => {
  const application = await prisma.application.findFirst({
    where: { id, userId },
  });

  if (!application) {
    throw new AppError(NOT_FOUND_MESSAGE, 404);
  }

  return application;
};

/**
 * 지원 내역 수정. 단계가 실제로 바뀌면 같은 트랜잭션에서 변경 기록을 남긴다 (같은 단계면 기록하지 않음).
 */
export const updateApplication = async (
  id: string,
  userId: string,
  data: UpdateApplicationDto,
) => {
  // 요청 객체를 그대로 넘기지 않고 허용 필드만 골라서 전달 (userId 등 변경 차단)
  const updateData: Prisma.ApplicationUpdateInput = {};
  if (data.companyName !== undefined) updateData.companyName = data.companyName;
  if (data.position !== undefined) updateData.position = data.position;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.deadlineAt !== undefined) updateData.deadlineAt = toOptionalDate(data.deadlineAt);
  if (data.memo !== undefined) updateData.memo = data.memo;

  return prisma.$transaction(async (tx) => {
    const current = await lockOwnedApplication(tx, id, userId);

    if (data.status !== undefined && data.status !== current.status) {
      await tx.applicationStatusHistory.create({
        data: {
          applicationId: id,
          fromStatus: current.status,
          toStatus: data.status,
          memo: data.statusMemo || null,
        },
      });
    }

    return tx.application.update({
      where: { id },
      data: updateData,
    });
  });
};

export const deleteApplication = async (id: string, userId: string) => {
  await getApplicationById(id, userId);

  await prisma.application.delete({
    where: { id },
  });
};

/** 단계 변경 기록 (오래된 순) */
export const getStatusHistory = async (id: string, userId: string) => {
  await getApplicationById(id, userId);

  return prisma.applicationStatusHistory.findMany({
    where: { applicationId: id },
    orderBy: [{ changedAt: "asc" }, { id: "asc" }],
  });
};
