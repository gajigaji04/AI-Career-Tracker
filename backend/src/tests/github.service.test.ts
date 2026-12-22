import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { Prisma } from "@prisma/client";

vi.mock("../prisma/prisma", () => ({
  prisma: {
    oAuthAccount: { findFirst: vi.fn() },
    project: { findMany: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    $queryRaw: vi.fn(),
    // 트랜잭션 클라이언트로 같은 mock 객체를 넘긴다
    $transaction: vi.fn(),
  },
}));
vi.mock("../config/logger", () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn() } }));

import { prisma } from "../prisma/prisma";
import { logger } from "../config/logger";
import { importGithubRepo, listGithubRepos } from "../services/github.service";

const USER_ID = "user-1";
const GITHUB_ID = "583231";

const repo = (overrides: Record<string, unknown> = {}) => ({
  id: 1296269,
  name: "Hello-World",
  full_name: "octocat/Hello-World",
  description: "My first repository",
  html_url: "https://github.com/octocat/Hello-World",
  homepage: "https://octocat.github.io",
  language: "TypeScript",
  topics: ["react", "typescript"],
  stargazers_count: 10,
  fork: false,
  archived: false,
  private: false,
  pushed_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-11-01T00:00:00Z",
  owner: { id: 583231, login: "octocat" },
  ...overrides,
});

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

/** GitHub API 경로별 응답 */
const routeFetch = (routes: Record<string, () => Response>) =>
  vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    const url = new URL(String(input));
    const key = url.pathname + url.search;
    const handler = routes[key] ?? routes[url.pathname];
    if (!handler) throw new Error(`unexpected GitHub request: ${key}`);
    return handler();
  });

let fetchMock: ReturnType<typeof routeFetch>;

beforeEach(() => {
  vi.resetAllMocks();
  delete process.env.GITHUB_API_TOKEN;
  vi.mocked(prisma.$transaction).mockImplementation(((fn: (tx: typeof prisma) => unknown) => fn(prisma)) as never);
  vi.mocked(prisma.oAuthAccount.findFirst).mockResolvedValue({ providerAccountId: GITHUB_ID } as never);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const stubFetch = (routes: Record<string, () => Response>) => {
  fetchMock = routeFetch(routes);
  vi.stubGlobal("fetch", fetchMock);
};

describe("listGithubRepos", () => {
  it("GitHub 계정이 연결되지 않았으면 GitHub 를 부르지 않고 connected: false", async () => {
    vi.mocked(prisma.oAuthAccount.findFirst).mockResolvedValue(null);
    stubFetch({});

    const result = await listGithubRepos(USER_ID);

    expect(result).toEqual({ connected: false, login: null, repos: [] });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(prisma.oAuthAccount.findFirst).toHaveBeenCalledWith({
      where: { userId: USER_ID, provider: "GITHUB" },
      select: { providerAccountId: true },
    });
  });

  it("계정 ID 로 사용자 이름을 찾아 공개 저장소만 돌려주고, 가져온 저장소를 표시한다", async () => {
    stubFetch({
      "/user/583231": () => json({ id: 583231, login: "octocat" }),
      "/users/octocat/repos?type=owner&sort=updated&per_page=100": () =>
        json([repo(), repo({ id: 2, name: "secret", private: true }), repo({ id: 3, name: "Spoon-Knife", fork: true })]),
    });
    vi.mocked(prisma.project.findMany).mockResolvedValue([{ id: "p-1", githubRepoId: "1296269" }] as never);

    const result = await listGithubRepos(USER_ID);

    expect(result.connected).toBe(true);
    expect(result.login).toBe("octocat");
    expect(result.repos.map((r) => r.id)).toEqual(["1296269", "3"]);
    expect(result.repos[0]).toMatchObject({ fullName: "octocat/Hello-World", importedProjectId: "p-1", updatedAt: "2026-12-01T00:00:00Z" });
    expect(result.repos[1]).toMatchObject({ fork: true, importedProjectId: null });
    expect(prisma.project.findMany).toHaveBeenCalledWith({
      where: { userId: USER_ID, githubRepoId: { in: ["1296269", "3"] } },
      select: { id: true, githubRepoId: true },
    });
  });

  it("서버 토큰이 있으면 Authorization 헤더로만 보내고 로그에 남기지 않는다", async () => {
    process.env.GITHUB_API_TOKEN = "ghp_secret_token_value";
    stubFetch({
      "/user/583231": () => json({ message: "Server Error" }, 500),
    });

    await expect(listGithubRepos(USER_ID)).rejects.toMatchObject({ statusCode: 502 });

    const init = fetchMock.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer ghp_secret_token_value");
    expect(JSON.stringify(vi.mocked(logger.warn).mock.calls)).not.toContain("ghp_secret_token_value");
  });

  it("연결된 GitHub 계정이 GitHub 에 없으면 404", async () => {
    stubFetch({ "/user/583231": () => json({ message: "Not Found" }, 404) });
    await expect(listGithubRepos(USER_ID)).rejects.toMatchObject({ statusCode: 404 });
  });

  it("GitHub 요청 한도 초과는 503", async () => {
    stubFetch({ "/user/583231": () => json({ message: "rate limit" }, 403, { "x-ratelimit-remaining": "0" }) });
    await expect(listGithubRepos(USER_ID)).rejects.toMatchObject({ statusCode: 503 });
  });

  it("GitHub 연결 실패(네트워크·시간 초과)는 502", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new TypeError("fetch failed"))));
    await expect(listGithubRepos(USER_ID)).rejects.toMatchObject({ statusCode: 502 });
  });
});

describe("importGithubRepo", () => {
  const okRoutes = {
    "/repositories/1296269": () => json(repo()),
    "/repos/octocat/Hello-World/languages": () => json({ CSS: 100, TypeScript: 5000, JavaScript: 300 }),
  };

  it("연결된 계정의 공개 저장소를 사용자 행을 잠근 뒤 프로젝트로 만든다", async () => {
    stubFetch(okRoutes);
    vi.mocked(prisma.project.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.project.create).mockResolvedValue({ id: "p-new" } as never);

    const project = await importGithubRepo(USER_ID, "1296269");

    expect(project).toEqual({ id: "p-new" });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    const lockSql = (vi.mocked(prisma.$queryRaw).mock.calls[0]![0] as unknown as string[]).join("?");
    expect(lockSql).toContain('FROM "User"');
    expect(lockSql).toContain("FOR UPDATE");
    expect(prisma.project.findFirst).toHaveBeenCalledWith({
      where: { userId: USER_ID, githubRepoId: "1296269" },
      select: { id: true },
    });
    expect(prisma.project.create).toHaveBeenCalledWith({
      data: {
        title: "Hello-World",
        description: "My first repository",
        githubUrl: "https://github.com/octocat/Hello-World",
        deployUrl: "https://octocat.github.io/",
        // 언어는 코드 양 순, 토픽은 뒤에 (대소문자 무시 중복 제거)
        techStack: ["TypeScript", "JavaScript", "CSS", "react"],
        githubRepoId: "1296269",
        userId: USER_ID,
      },
    });
  });

  it("설명이 없으면 안내 문구, homepage 가 http(s) 가 아니면 배포 주소를 비운다", async () => {
    stubFetch({
      "/repositories/1296269": () => json(repo({ description: "  ", homepage: "javascript:alert(1)", topics: [] })),
      "/repos/octocat/Hello-World/languages": () => json({}),
    });
    vi.mocked(prisma.project.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.project.create).mockResolvedValue({ id: "p-new" } as never);

    await importGithubRepo(USER_ID, "1296269");

    expect(vi.mocked(prisma.project.create).mock.calls[0]![0].data).toMatchObject({
      description: "octocat/Hello-World 저장소에서 가져온 프로젝트입니다.",
      deployUrl: null,
      techStack: [],
    });
  });

  it("GitHub 계정이 연결되지 않았으면 403 (GitHub 를 부르지 않는다)", async () => {
    vi.mocked(prisma.oAuthAccount.findFirst).mockResolvedValue(null);
    stubFetch({});
    await expect(importGithubRepo(USER_ID, "1296269")).rejects.toMatchObject({ statusCode: 403 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("다른 사람의 저장소는 403 (주인 ID 를 서버에서 확인)", async () => {
    stubFetch({ "/repositories/1296269": () => json(repo({ owner: { id: 999, login: "someone" } })) });
    await expect(importGithubRepo(USER_ID, "1296269")).rejects.toMatchObject({ statusCode: 403 });
    expect(prisma.project.create).not.toHaveBeenCalled();
  });

  it("비공개 저장소는 403", async () => {
    stubFetch({ "/repositories/1296269": () => json(repo({ private: true })) });
    await expect(importGithubRepo(USER_ID, "1296269")).rejects.toMatchObject({ statusCode: 403 });
  });

  it("없는 저장소는 404", async () => {
    stubFetch({ "/repositories/1296269": () => json({ message: "Not Found" }, 404) });
    await expect(importGithubRepo(USER_ID, "1296269")).rejects.toMatchObject({ statusCode: 404 });
  });

  it("이미 가져온 저장소는 409 (잠금 뒤 확인)", async () => {
    stubFetch(okRoutes);
    vi.mocked(prisma.project.findFirst).mockResolvedValue({ id: "p-old" } as never);
    await expect(importGithubRepo(USER_ID, "1296269")).rejects.toMatchObject({ statusCode: 409 });
    expect(prisma.project.create).not.toHaveBeenCalled();
  });

  it("유니크 제약 충돌(P2002)도 409 로 바꾼다", async () => {
    stubFetch(okRoutes);
    vi.mocked(prisma.project.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.project.create).mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", { code: "P2002", clientVersion: "test" }),
    );
    await expect(importGithubRepo(USER_ID, "1296269")).rejects.toMatchObject({ statusCode: 409 });
  });
});
