import { prisma } from "../prisma/prisma";
import { AppError } from "../errors/AppError";
import type { Prisma } from "@prisma/client";
import { takeFor, toPage } from "./pagination";
import { containsInsensitive } from "../validations/listQuery";
import type { StudyListQuery } from "../validations/study.validation";

const DAY_MS = 24 * 60 * 60 * 1000;

interface CreateStudyDto {
  title: string;
  content: string;
  category: string;
  studyTime: number;
  studyDate: string;
}

export const createStudy = async (userId: string, data: CreateStudyDto) => {
  return prisma.study.create({
    data: {
      title: data.title,
      content: data.content,
      category: data.category,
      studyTime: data.studyTime,
      studyDate: new Date(data.studyDate),
      userId,
    },
  });
};

/**
 * 학습 기록 목록: 학습 날짜 최신순 → id 순. 검색(제목·내용·카테고리, 대소문자 무시)·기간 필터·cursor 페이지네이션.
 * limit 이 없으면 조건에 맞는 전체를 돌려준다.
 */
export const getStudies = async (userId: string, query: StudyListQuery = {}) => {
  const conditions: Prisma.StudyWhereInput[] = [];

  if (query.q) {
    const contains = containsInsensitive(query.q);
    conditions.push({ OR: [{ title: contains }, { content: contains }, { category: contains }] });
  }

  // 학습 날짜는 날짜만 저장(UTC 0시)하므로 끝 날짜는 다음 날 0시 미만으로 포함시킨다
  if (query.from || query.to) {
    const studyDate: Prisma.DateTimeFilter = {};
    if (query.from) studyDate.gte = new Date(query.from);
    if (query.to) studyDate.lt = new Date(Date.parse(query.to) + DAY_MS);
    conditions.push({ studyDate });
  }

  if (query.cursor) {
    const { value, id } = query.cursor;
    conditions.push({ OR: [{ studyDate: { lt: value } }, { studyDate: value, id: { lt: id } }] });
  }

  const rows = await prisma.study.findMany({
    where: { userId, AND: conditions },
    orderBy: [{ studyDate: "desc" }, { id: "desc" }],
    ...takeFor(query.limit),
  });

  return toPage(rows, query.limit, (row) => row.studyDate);
};

export const getStudyById = async (id: string, userId: string) => {
  const study = await prisma.study.findFirst({
    where: {
      id,
      userId,
    },
  });

  if (!study) {
    throw new AppError("학습 기록을 찾을 수 없습니다.", 404);
  }

  return study;
};

export const updateStudy = async (
  id: string,
  userId: string,
  data: {
    title?: string;
    content?: string;
    category?: string;
    studyTime?: number;
    studyDate?: string;
  },
) => {
  await getStudyById(id, userId);

  // 요청 객체를 그대로 넘기지 않고 허용 필드만 골라서 전달 (userId 등 변경 차단)
  const updateData: Prisma.StudyUpdateInput = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (data.content !== undefined) updateData.content = data.content;
  if (data.category !== undefined) updateData.category = data.category;
  if (data.studyTime !== undefined) updateData.studyTime = data.studyTime;
  if (data.studyDate !== undefined) updateData.studyDate = new Date(data.studyDate);

  return prisma.study.update({
    where: {
      id,
    },
    data: updateData,
  });
};

export const deleteStudy = async (id: string, userId: string) => {
  await getStudyById(id, userId);

  await prisma.study.delete({
    where: {
      id,
    },
  });

  return;
};
