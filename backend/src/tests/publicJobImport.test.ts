import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "fs";
import path from "path";

const mocks = vi.hoisted(() => ({ upsert: vi.fn() }));
vi.mock("../prisma/prisma", () => ({ prisma: { publicJobPosting: { upsert: mocks.upsert } } }));

import { importPublicJobs, publicJobImportRowSchema } from "../services/publicJobImport.service";

const sample = JSON.parse(
  readFileSync(path.join(__dirname, "../data/publicJobs.sample.json"), "utf-8"),
) as Record<string, unknown>[];

const validRow = (overrides: Record<string, unknown> = {}) => ({
  sourceKey: "test-001",
  source: "MANUAL",
  companyName: "테스트회사",
  position: "백엔드 개발자",
  content: "본문",
  ...overrides,
});

describe("샘플 공고 데이터 (data/publicJobs.sample.json)", () => {
  it("10건이고 모두 검증을 통과하며 가상 회사명·SAMPLE 출처다", () => {
    expect(sample).toHaveLength(10);
    sample.forEach((row) => {
      const parsed = publicJobImportRowSchema.safeParse(row);
      expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
      expect(row.source).toBe("SAMPLE");
      expect(String(row.companyName)).toMatch(/^샘플/);
    });
  });

  it("sourceKey 는 서로 달라야 한다", () => {
    const keys = sample.map((row) => row.sourceKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("publicJobImportRowSchema 검증", () => {
  it("올바른 행은 통과한다", () => {
    expect(publicJobImportRowSchema.safeParse(validRow()).success).toBe(true);
  });

  it.each([
    ["sourceKey 대문자", { sourceKey: "Test-001" }],
    ["sourceKey 공백", { sourceKey: "test 001" }],
    ["알 수 없는 출처", { source: "CRAWL" }],
    ["javascript: 주소", { url: "javascript:alert(1)" }],
    ["고용 형태 오류", { employmentType: "FREELANCE" }],
    ["경력 범위 역전", { careerMin: 5, careerMax: 2 }],
    ["경력 50 초과", { careerMax: 51 }],
    ["스택 21개", { techStacks: Array.from({ length: 21 }, (_, i) => `s${i}`) }],
    ["마감일 형식 오류", { deadlineAt: "내일" }],
    ["본문 누락", { content: "   " }],
  ])("%s 는 거부한다", (_label, override) => {
    expect(publicJobImportRowSchema.safeParse(validRow(override)).success).toBe(false);
  });
});

describe("importPublicJobs()", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.upsert.mockResolvedValue({});
  });

  it("검증 통과 행을 sourceKey 기준으로 upsert 하고 저장 건수를 돌려준다", async () => {
    const result = await importPublicJobs([validRow(), validRow({ sourceKey: "test-002", deadlineAt: "2027-01-01T23:59:00+09:00" })]);

    expect(result).toEqual({ saved: 2, errors: [] });
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
    const first = mocks.upsert.mock.calls[0]?.[0] as { where: unknown; create: { sourceKey: string }; update: object };
    expect(first.where).toEqual({ sourceKey: "test-001" });
    expect(first.create.sourceKey).toBe("test-001");
    expect(first.update).not.toHaveProperty("sourceKey");
    expect(mocks.upsert.mock.calls[1]?.[0]?.create.deadlineAt).toBeInstanceOf(Date);
  });

  it("잘못된 행은 건너뛰고 행 번호와 사유를 오류로 보고한다", async () => {
    const result = await importPublicJobs([validRow(), validRow({ sourceKey: "bad key", source: "SAMPLE" }), validRow({ sourceKey: "test-003" })]);

    expect(result.saved).toBe(2);
    expect(result.errors).toEqual([
      expect.objectContaining({ index: 1, sourceKey: "bad key" }),
    ]);
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
  });

  it("같은 파일 안의 중복 sourceKey 는 뒤 행을 건너뛴다", async () => {
    const result = await importPublicJobs([validRow(), validRow({ companyName: "다른회사" })]);

    expect(result.saved).toBe(1);
    expect(result.errors[0]).toMatchObject({ index: 1, sourceKey: "test-001" });
    expect(mocks.upsert).toHaveBeenCalledTimes(1);
  });

  it("객체가 아닌 행도 오류로 보고하고 죽지 않는다", async () => {
    const result = await importPublicJobs([null, "문자열"]);

    expect(result.saved).toBe(0);
    expect(result.errors).toHaveLength(2);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });
});
