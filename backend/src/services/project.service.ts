import { prisma } from "../prisma/prisma";
import { AppError } from "../errors/AppError";
import type { Prisma } from "@prisma/client";
import { takeFor, toPage } from "./pagination";
import { containsInsensitive } from "../validations/listQuery";
import type { ProjectListQuery } from "../validations/project.validation";

interface CreateProjectDto {
  title: string;
  description: string;
  githubUrl?: string | null;
  deployUrl?: string | null;
  techStack: string;
}

export const createProject = async (userId: string, data: CreateProjectDto) => {
  return prisma.project.create({
    data: {
      title: data.title,
      description: data.description,
      githubUrl: data.githubUrl ?? null,
      deployUrl: data.deployUrl ?? null,
      techStack: data.techStack.split(",").map((s) => s.trim()),
      userId,
    },
  });
};

/**
 * 프로젝트 목록: 등록일 최신순 → id 순. 검색(제목·설명, 대소문자 무시)·기술 스택 필터·cursor 페이지네이션.
 * limit 이 없으면 조건에 맞는 전체를 돌려준다.
 */
export const getProjects = async (userId: string, query: ProjectListQuery = {}) => {
  const conditions: Prisma.ProjectWhereInput[] = [];

  if (query.q) {
    const contains = containsInsensitive(query.q);
    conditions.push({ OR: [{ title: contains }, { description: contains }] });
  }

  if (query.techStack) {
    conditions.push({ techStack: { has: query.techStack } });
  }

  if (query.cursor) {
    const { value, id } = query.cursor;
    conditions.push({ OR: [{ createdAt: { lt: value } }, { createdAt: value, id: { lt: id } }] });
  }

  const rows = await prisma.project.findMany({
    where: { userId, AND: conditions },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...takeFor(query.limit),
  });

  return toPage(rows, query.limit, (row) => row.createdAt);
};

/** 내 프로젝트에 쓰인 기술 스택 (중복·빈 값 제외, 가나다·알파벳순). 목록 필터 선택지용 */
export const getProjectTechStacks = async (userId: string) => {
  const rows = await prisma.project.findMany({
    where: { userId },
    select: { techStack: true },
  });

  const stacks = new Set<string>();
  for (const row of rows) {
    for (const stack of row.techStack) {
      const trimmed = stack.trim();
      if (trimmed) stacks.add(trimmed);
    }
  }

  return [...stacks].sort((a, b) => a.localeCompare(b, "ko", { sensitivity: "base" }));
};

export const getProjectById = async (id: string, userId: string) => {
  const project = await prisma.project.findFirst({
    where: { id, userId },
  });

  if (!project) {
    throw new AppError("프로젝트를 찾을 수 없습니다.", 404);
  }

  return project;
};

export const updateProject = async (
  id: string,
  userId: string,
  data: {
    title?: string;
    description?: string;
    githubUrl?: string | null;
    deployUrl?: string | null;
    techStack?: string;
  },
) => {
  await getProjectById(id, userId);

  const updateData: {
    title?: string;
    description?: string;
    githubUrl?: string | null;
    deployUrl?: string | null;
    techStack?: string[];
  } = {};

  if (data.title !== undefined) updateData.title = data.title;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.githubUrl !== undefined) updateData.githubUrl = data.githubUrl;
  if (data.deployUrl !== undefined) updateData.deployUrl = data.deployUrl;
  if (data.techStack !== undefined)
    updateData.techStack = data.techStack.split(",").map((s) => s.trim());

  return prisma.project.update({
    where: { id },
    data: updateData,
  });
};

export const deleteProject = async (id: string, userId: string) => {
  await getProjectById(id, userId);

  await prisma.project.delete({
    where: { id },
  });
};
