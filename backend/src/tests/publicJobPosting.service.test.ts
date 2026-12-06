import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({ findMany: vi.fn(), findFirst: vi.fn() }));
vi.mock("../prisma/prisma", () => ({
  prisma: { publicJobPosting: { findMany: mocks.findMany, findFirst: mocks.findFirst } },
}));

import { buildPublicJobWhere, getPublicJob, searchPublicJobs } from "../services/publicJobPosting.service";
import { kstDayStart } from "../services/aiUsage.service";
import { encodeCursor } from "../services/pagination";
import { publicJobQuerySchema, type PublicJobQuery } from "../validations/publicJob.validation";

const NOW = new Date("2026-12-06T10:00:00+09:00");
// 쿼리 문자열 입력을 그대로 받는다 (플래그는 "1"/"0")
const base = (overrides: Record<string, unknown> = {}): PublicJobQuery =>
  publicJobQuerySchema.parse(overrides);

const row = (id: string, createdAt: string) => ({
  id,
  companyName: "샘플",
  position: "개발자",
  region: null,
  employmentType: null,
  careerMin: null,
  careerMax: null,
  techStacks: [],
  deadlineAt: null,
  source: "SAMPLE",
  createdAt: new Date(createdAt),
});

describe("publicJobPosting.service: buildPublicJobWhere", () => {
  it("기본 조건은 공개 공고이면서 마감되지 않은 공고(마감일 없음 포함)다", () => {
    const where = buildPublicJobWhere(base(), NOW);
    expect(where).toEqual({
      AND: [
        { isPublished: true },
        { OR: [{ deadlineAt: null }, { deadlineAt: { gte: NOW } }] },
      ],
    });
  });

  it("closed=1 이면 마감 조건을 빼서 마감된 공고도 포함한다", () => {
    const where = buildPublicJobWhere(base({ closed: "1" }), NOW) as { AND: unknown[] };
    expect(where.AND).toEqual([{ isPublished: true }]);
  });

  it("deadlineSoon=1 이면 지금부터 오늘(KST) 시작 + 7일 전까지 마감되는 공고만 본다", () => {
    const where = buildPublicJobWhere(base({ deadlineSoon: "1" }), NOW) as { AND: unknown[] };
    const start = kstDayStart(NOW);
    const until = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
    expect(where.AND).toContainEqual({ deadlineAt: { gte: NOW, lt: until } });
    expect(JSON.stringify(where.AND)).not.toContain('"deadlineAt":null');
  });

  it("키워드는 회사명·직무명·본문을 대소문자 무시 부분 일치로 찾는다", () => {
    const where = buildPublicJobWhere(base({ q: "react" }), NOW) as { AND: unknown[] };
    expect(where.AND).toContainEqual({
      OR: [
        { companyName: { contains: "react", mode: "insensitive" } },
        { position: { contains: "react", mode: "insensitive" } },
        { content: { contains: "react", mode: "insensitive" } },
      ],
    });
  });

  it("지역·고용 형태는 정확히 일치한다", () => {
    const where = buildPublicJobWhere(base({ region: "서울 강남구", employmentType: "CONTRACT" }), NOW) as { AND: unknown[] };
    expect(where.AND).toContainEqual({ region: "서울 강남구" });
    expect(where.AND).toContainEqual({ employmentType: "CONTRACT" });
  });

  it("경력 구간은 공고 범위와 검색 범위가 겹치는 조건으로 만든다 (1-3년)", () => {
    const where = buildPublicJobWhere(base({ career: "1-3" }), NOW) as { AND: unknown[] };
    expect(where.AND).toContainEqual({ careerMin: { not: null, lte: 3 } });
    expect(where.AND).toContainEqual({ OR: [{ careerMax: null }, { careerMax: { gte: 1 } }] });
  });

  it("8+ 는 상한 없이 공고 최소 경력이 8 이하인지만 본다", () => {
    const where = buildPublicJobWhere(base({ career: "8+" }), NOW) as { AND: unknown[] };
    expect(where.AND).toContainEqual({ careerMin: { not: null } });
    expect(where.AND).toContainEqual({ OR: [{ careerMax: null }, { careerMax: { gte: 8 } }] });
  });

  it("기술 스택은 여러 개면 하나라도 일치하면 포함한다 (OR)", () => {
    const where = buildPublicJobWhere(base({ stack: ["React", "Vue"] }), NOW) as { AND: unknown[] };
    expect(where.AND).toContainEqual({
      OR: [{ techStacks: { has: "React" } }, { techStacks: { has: "Vue" } }],
    });
  });
});

describe("publicJobPosting.service: searchPublicJobs", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.findMany.mockResolvedValue([]);
  });

  it("limit 을 생략하면 20건, 정렬은 createdAt desc → id desc 로 조회한다", async () => {
    await searchPublicJobs(base(), NOW);
    const args = mocks.findMany.mock.calls[0]?.[0];
    expect(args.take).toBe(21);
    expect(args.orderBy).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
    expect(args.select).not.toHaveProperty("content");
  });

  it("limit+1 건이 오면 limit 건만 돌려주고 nextCursor 를 만든다", async () => {
    mocks.findMany.mockResolvedValue([
      row("b", "2026-12-05T00:00:00Z"),
      row("a", "2026-12-04T00:00:00Z"),
      row("z", "2026-12-03T00:00:00Z"),
    ]);
    const page = await searchPublicJobs(base({ limit: 2 }), NOW);
    expect(page.items.map((item) => item.id)).toEqual(["b", "a"]);
    expect(page.nextCursor).not.toBeNull();
    expect(mocks.findMany.mock.calls[0]?.[0].take).toBe(3);
  });

  it("마지막 페이지면 nextCursor 는 null", async () => {
    mocks.findMany.mockResolvedValue([row("a", "2026-12-04T00:00:00Z")]);
    const page = await searchPublicJobs(base({ limit: 2 }), NOW);
    expect(page.nextCursor).toBeNull();
  });

  it("cursor 가 있으면 (createdAt, id) 경계 조건을 where 에 더한다", async () => {
    const cursor = encodeCursor(new Date("2026-12-04T00:00:00Z"), "a");
    await searchPublicJobs(base({ cursor }), NOW);
    const where = mocks.findMany.mock.calls[0]?.[0].where;
    expect(where.AND[1]).toEqual({
      OR: [
        { createdAt: { lt: new Date("2026-12-04T00:00:00Z") } },
        { createdAt: new Date("2026-12-04T00:00:00Z"), id: { lt: "a" } },
      ],
    });
  });
});

describe("publicJobPosting.service: getPublicJob", () => {
  beforeEach(() => vi.clearAllMocks());

  it("공개된 공고만 조회하고 없으면 404 를 던진다", async () => {
    mocks.findFirst.mockResolvedValue(null);
    await expect(getPublicJob("missing")).rejects.toMatchObject({ statusCode: 404 });
    expect(mocks.findFirst.mock.calls[0]?.[0].where).toEqual({ id: "missing", isPublished: true });
  });
});

describe("publicJobQuerySchema", () => {
  it.each([
    ["limit 0", { limit: "0" }],
    ["limit 51", { limit: "51" }],
    ["closed 2", { closed: "2" }],
    ["알 수 없는 고용 형태", { employmentType: "FREELANCE" }],
    ["알 수 없는 경력", { career: "99" }],
    ["스택 11개", { stack: Array.from({ length: 11 }, (_, i) => `s${i}`) }],
  ])("%s 는 400 대상이다", (_label, query) => {
    expect(publicJobQuerySchema.safeParse(query).success).toBe(false);
  });

  it("limit 50 은 허용하고, 스택 단일 값은 배열로 바꾸며 빈 값은 버린다", () => {
    const parsed = publicJobQuerySchema.parse({ limit: "50", stack: [" React ", "  "] });
    expect(parsed.limit).toBe(50);
    expect(parsed.stack).toEqual(["React"]);
    expect(publicJobQuerySchema.parse({ stack: "Go" }).stack).toEqual(["Go"]);
  });
});
