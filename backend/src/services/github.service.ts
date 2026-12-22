import { Prisma } from "@prisma/client";
import { prisma } from "../prisma/prisma";
import { AppError } from "../errors/AppError";
import { logger } from "../config/logger";

/**
 * GitHub 저장소 가져오기 (P5-1).
 *
 * 범위: 프로필에 연결된 GitHub 계정의 **공개 저장소만**. 소셜 로그인 권한(read:user user:email)을 늘리지 않고
 * GitHub 사용자 토큰도 저장하지 않는다. 저장소 목록·내용은 GitHub 공개 API 로 서버에서만 읽는다.
 * - 서버 토큰 GITHUB_API_TOKEN(선택, 권한 없는 토큰이면 충분)이 있으면 요청 한도가 시간당 60 → 5,000 회로 늘어난다.
 *   토큰 값은 Authorization 헤더에만 쓰고 로그·응답에 남기지 않는다.
 * - 가져올 때는 저장소를 GitHub 에서 다시 조회해 주인이 연결된 계정인지(서버에서) 확인한다.
 */
const GITHUB_API = "https://api.github.com";
const TIMEOUT_MS = 8_000;
const MAX_REPOS = 100;
const MAX_TECH_STACK = 10;

type GithubUser = { id: number; login: string };
type GithubRepo = {
  id: number;
  name: string;
  full_name: string;
  description: string | null;
  html_url: string;
  homepage: string | null;
  language: string | null;
  topics?: string[];
  stargazers_count: number;
  fork: boolean;
  archived: boolean;
  private: boolean;
  pushed_at: string | null;
  updated_at: string;
  owner: { id: number; login: string };
};

export type GithubRepoSummary = {
  id: string;
  name: string;
  fullName: string;
  description: string | null;
  htmlUrl: string;
  language: string | null;
  topics: string[];
  stars: number;
  fork: boolean;
  archived: boolean;
  updatedAt: string;
  /** 이미 가져왔으면 그 프로젝트 id */
  importedProjectId: string | null;
};

const githubHeaders = () => {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "careerhub-server",
  };
  const token = process.env.GITHUB_API_TOKEN;
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
};

/** GitHub 공개 API GET. 404 는 null, 한도 초과는 503, 그 밖의 실패는 502 */
const githubGet = async <T>(path: string): Promise<T | null> => {
  let response: Response;
  try {
    response = await fetch(`${GITHUB_API}${path}`, { headers: githubHeaders(), signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    logger.warn({ err: error instanceof Error ? error.message : String(error), path }, "github request failed");
    throw new AppError("GitHub 에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.", 502);
  }

  if (response.status === 404) return null;
  const rateLimited =
    response.status === 429 || (response.status === 403 && response.headers.get("x-ratelimit-remaining") === "0");
  if (rateLimited) {
    throw new AppError("GitHub 요청 한도를 넘었습니다. 잠시 후 다시 시도해주세요.", 503);
  }
  if (!response.ok) {
    logger.warn({ status: response.status, path }, "github request error");
    throw new AppError("GitHub 에서 정보를 가져오지 못했습니다. 잠시 후 다시 시도해주세요.", 502);
  }
  return (await response.json()) as T;
};

const findLinkedGithubAccount = (userId: string) =>
  prisma.oAuthAccount.findFirst({
    where: { userId, provider: "GITHUB" },
    select: { providerAccountId: true },
  });

const toSummary = (repo: GithubRepo, importedProjectId: string | null): GithubRepoSummary => ({
  id: String(repo.id),
  name: repo.name,
  fullName: repo.full_name,
  description: repo.description,
  htmlUrl: repo.html_url,
  language: repo.language,
  topics: repo.topics ?? [],
  stars: repo.stargazers_count,
  fork: repo.fork,
  archived: repo.archived,
  updatedAt: repo.pushed_at ?? repo.updated_at,
  importedProjectId,
});

/**
 * 연결된 GitHub 계정의 공개 저장소 (최근 업데이트순, 최대 100개). 연결된 GitHub 계정이 없으면 connected: false.
 * GitHub 계정 ID 로 현재 사용자 이름을 찾은 뒤 조회한다 (사용자 이름은 바뀔 수 있어 ID 를 기준으로 한다).
 */
export const listGithubRepos = async (userId: string) => {
  const account = await findLinkedGithubAccount(userId);
  if (!account) return { connected: false as const, login: null, repos: [] as GithubRepoSummary[] };

  const user = await githubGet<GithubUser>(`/user/${encodeURIComponent(account.providerAccountId)}`);
  if (!user) throw new AppError("연결된 GitHub 계정을 GitHub 에서 찾을 수 없습니다.", 404);

  const repos =
    (await githubGet<GithubRepo[]>(
      `/users/${encodeURIComponent(user.login)}/repos?type=owner&sort=updated&per_page=${MAX_REPOS}`,
    )) ?? [];
  const publicRepos = repos.filter((repo) => !repo.private);

  const imported = await prisma.project.findMany({
    where: { userId, githubRepoId: { in: publicRepos.map((repo) => String(repo.id)) } },
    select: { id: true, githubRepoId: true },
  });
  const importedByRepo = new Map(imported.map((p) => [p.githubRepoId, p.id]));

  return {
    connected: true as const,
    login: user.login,
    repos: publicRepos.map((repo) => toSummary(repo, importedByRepo.get(String(repo.id)) ?? null)),
  };
};

const toHttpUrl = (value: string | null) => {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
};

/** 언어(코드 양 순) + 토픽으로 기술 스택을 만든다 (중복 제거, 최대 10개) */
const buildTechStack = (languages: Record<string, number> | null, topics: string[]) => {
  const byBytes = Object.entries(languages ?? {})
    .sort((a, b) => b[1] - a[1])
    .map(([name]) => name);
  const seen = new Set<string>();
  const stack: string[] = [];
  for (const name of [...byBytes, ...topics]) {
    const key = name.toLowerCase();
    if (!name.trim() || seen.has(key)) continue;
    seen.add(key);
    stack.push(name);
    if (stack.length >= MAX_TECH_STACK) break;
  }
  return stack;
};

/**
 * 저장소 하나를 내 프로젝트로 가져온다.
 * - 연결된 GitHub 계정이 없으면 403, 저장소가 없으면 404, 연결된 계정의 공개 저장소가 아니면 403
 * - 같은 저장소는 한 번만 (사용자 행을 잠근 뒤 확인, 이미 있으면 409. 유니크 제약도 함께 막는다)
 * GitHub 호출은 트랜잭션 밖에서 먼저 끝낸다 (잠금을 쥔 채 외부 요청을 기다리지 않게).
 */
export const importGithubRepo = async (userId: string, repoId: string) => {
  const account = await findLinkedGithubAccount(userId);
  if (!account) throw new AppError("GitHub 계정을 먼저 연결해주세요. (프로필 → 소셜 로그인)", 403);

  const repo = await githubGet<GithubRepo>(`/repositories/${encodeURIComponent(repoId)}`);
  if (!repo) throw new AppError("GitHub 저장소를 찾을 수 없습니다.", 404);
  if (repo.private || String(repo.owner.id) !== account.providerAccountId) {
    throw new AppError("연결된 GitHub 계정의 공개 저장소만 가져올 수 있습니다.", 403);
  }

  const languages = await githubGet<Record<string, number>>(
    `/repos/${encodeURIComponent(repo.owner.login)}/${encodeURIComponent(repo.name)}/languages`,
  );
  const githubRepoId = String(repo.id);

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
      const existing = await tx.project.findFirst({ where: { userId, githubRepoId }, select: { id: true } });
      if (existing) throw new AppError("이미 가져온 저장소입니다.", 409);

      return tx.project.create({
        data: {
          title: repo.name,
          description: repo.description?.trim() || `${repo.full_name} 저장소에서 가져온 프로젝트입니다.`,
          githubUrl: repo.html_url,
          deployUrl: toHttpUrl(repo.homepage),
          techStack: buildTechStack(languages, repo.topics ?? []),
          githubRepoId,
          userId,
        },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError("이미 가져온 저장소입니다.", 409);
    }
    throw error;
  }
};
