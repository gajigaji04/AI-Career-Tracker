import { prisma } from "../prisma/prisma";
import { AppError } from "../errors/AppError";
import type { Prisma } from "@prisma/client";
import type { CreateInterviewDto, UpdateInterviewDto } from "../validations/application.validation";
import { getApplicationById } from "./application.service";

const NOT_FOUND_MESSAGE = "면접 일정을 찾을 수 없습니다.";

/** 내 지원 내역의 면접인지 확인 (지원 내역·면접 어느 쪽이든 남의 것이면 404) */
const findOwnedInterview = async (applicationId: string, interviewId: string, userId: string) => {
  const interview = await prisma.interview.findFirst({
    where: { id: interviewId, applicationId, application: { userId } },
  });
  if (!interview) throw new AppError(NOT_FOUND_MESSAGE, 404);
  return interview;
};

/** 면접 일정 목록 (일시순) */
export const getInterviews = async (applicationId: string, userId: string) => {
  await getApplicationById(applicationId, userId);

  return prisma.interview.findMany({
    where: { applicationId },
    orderBy: [{ scheduledAt: "asc" }, { round: "asc" }],
  });
};

export const createInterview = async (applicationId: string, userId: string, data: CreateInterviewDto) => {
  await getApplicationById(applicationId, userId);

  return prisma.interview.create({
    data: {
      applicationId,
      round: data.round,
      type: data.type,
      scheduledAt: new Date(data.scheduledAt),
      location: data.location ?? null,
      memo: data.memo ?? null,
    },
  });
};

export const updateInterview = async (
  applicationId: string,
  interviewId: string,
  userId: string,
  data: UpdateInterviewDto,
) => {
  await findOwnedInterview(applicationId, interviewId, userId);

  // 허용 필드만 골라서 전달 (applicationId 등 변경 차단)
  const updateData: Prisma.InterviewUpdateInput = {};
  if (data.round !== undefined) updateData.round = data.round;
  if (data.type !== undefined) updateData.type = data.type;
  if (data.scheduledAt !== undefined) updateData.scheduledAt = new Date(data.scheduledAt);
  if (data.location !== undefined) updateData.location = data.location;
  if (data.memo !== undefined) updateData.memo = data.memo;

  return prisma.interview.update({ where: { id: interviewId }, data: updateData });
};

export const deleteInterview = async (applicationId: string, interviewId: string, userId: string) => {
  await findOwnedInterview(applicationId, interviewId, userId);

  await prisma.interview.delete({ where: { id: interviewId } });
};
