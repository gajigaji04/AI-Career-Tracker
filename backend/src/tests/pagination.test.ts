import { describe, it, expect } from "vitest";
import { decodeCursor, encodeCursor, takeFor, toPage } from "../services/pagination";
import { LIST_LIMIT_MAX, pageListQuerySchema, resumeListQuerySchema } from "../validations/listQuery";
import { studyListQuerySchema } from "../validations/study.validation";
import { projectListQuerySchema } from "../validations/project.validation";
import { applicationListQuerySchema } from "../validations/application.validation";

describe("cursor 인코딩", () => {
  it("encode → decode 하면 정렬 시각과 id 가 그대로 돌아온다", () => {
    const value = new Date("2026-12-01T09:30:00.123Z");
    const cursor = encodeCursor(value, "id-1");

    expect(cursor).toMatch(/^[A-Za-z0-9_-]+$/); // URL 에 그대로 넣을 수 있는 base64url
    expect(decodeCursor(cursor)).toEqual({ value, id: "id-1" });
  });

  it.each([
    ["base64 가 아닌 문자열", "not a cursor!!"],
    ["JSON 이 아님", Buffer.from("hello").toString("base64url")],
    ["배열이 아님", Buffer.from(JSON.stringify({ v: "2026-12-01", id: "a" })).toString("base64url")],
    ["날짜가 아님", Buffer.from(JSON.stringify(["yesterday", "a"])).toString("base64url")],
    ["id 가 빈 값", Buffer.from(JSON.stringify(["2026-12-01T00:00:00.000Z", ""])).toString("base64url")],
    ["id 가 문자열이 아님", Buffer.from(JSON.stringify(["2026-12-01T00:00:00.000Z", 1])).toString("base64url")],
  ])("%s 이면 null", (_, cursor) => {
    expect(decodeCursor(cursor)).toBeNull();
  });
});

describe("toPage / takeFor", () => {
  const rows = [
    { id: "c", at: new Date("2026-12-03") },
    { id: "b", at: new Date("2026-12-02") },
    { id: "a", at: new Date("2026-12-01") },
  ];

  it("limit 이 없으면 전체, nextCursor null", () => {
    expect(toPage(rows, undefined, (r) => r.at)).toEqual({ items: rows, nextCursor: null });
    expect(takeFor(undefined)).toEqual({});
  });

  it("limit 개수와 정확히 같으면 마지막 페이지", () => {
    expect(toPage(rows, 3, (r) => r.at).nextCursor).toBeNull();
  });

  it("limit 보다 많으면 잘라서 마지막 항목 기준 cursor", () => {
    const page = toPage(rows, 2, (r) => r.at);
    expect(page.items.map((r) => r.id)).toEqual(["c", "b"]);
    expect(decodeCursor(page.nextCursor!)).toEqual({ value: new Date("2026-12-02"), id: "b" });
    expect(takeFor(2)).toEqual({ take: 3 });
  });
});

describe("목록 쿼리 검증", () => {
  it("limit 은 문자열 쿼리를 숫자로 바꾸고 1~최대값만 허용한다", () => {
    expect(studyListQuerySchema.parse({ limit: "20" }).limit).toBe(20);
    expect(studyListQuerySchema.safeParse({ limit: "0" }).success).toBe(false);
    expect(studyListQuerySchema.safeParse({ limit: String(LIST_LIMIT_MAX + 1) }).success).toBe(false);
    expect(studyListQuerySchema.safeParse({ limit: "1.5" }).success).toBe(false);
    expect(studyListQuerySchema.safeParse({ limit: "abc" }).success).toBe(false);
  });

  it("cursor 는 해석해서 넘기고, 잘못된 cursor 는 실패한다", () => {
    const cursor = encodeCursor(new Date("2026-12-01T00:00:00.000Z"), "id-1");
    expect(projectListQuerySchema.parse({ cursor }).cursor).toEqual({
      value: new Date("2026-12-01T00:00:00.000Z"),
      id: "id-1",
    });

    const result = projectListQuerySchema.safeParse({ cursor: "broken" });
    expect(result.success).toBe(false);
    expect(result.error?.flatten().fieldErrors.cursor).toEqual(["잘못된 cursor 입니다."]);
  });

  it("검색어는 앞뒤 공백을 지우고, 빈 검색어는 검색하지 않는다", () => {
    expect(applicationListQuerySchema.parse({ q: "  카카오 " }).q).toBe("카카오");
    expect(applicationListQuerySchema.parse({ q: "   " }).q).toBeUndefined();
    expect(applicationListQuerySchema.safeParse({ q: "a".repeat(101) }).success).toBe(false);
  });

  it("같은 쿼리를 여러 번 보내면(배열) 400 대상이다", () => {
    expect(applicationListQuerySchema.safeParse({ q: ["a", "b"] }).success).toBe(false);
  });

  it("지원 단계는 정해진 값만 허용한다", () => {
    expect(applicationListQuerySchema.parse({ status: "INTERVIEW" }).status).toBe("INTERVIEW");
    expect(applicationListQuerySchema.safeParse({ status: "DONE" }).success).toBe(false);
  });

  it("학습 기간은 YYYY-MM-DD 이고 끝 날짜가 시작보다 앞이면 실패한다", () => {
    expect(studyListQuerySchema.safeParse({ from: "2026-11-01", to: "2026-11-01" }).success).toBe(true);
    expect(studyListQuerySchema.safeParse({ from: "2026-11-02", to: "2026-11-01" }).success).toBe(false);
    expect(studyListQuerySchema.safeParse({ from: "2026-11-01T00:00:00Z" }).success).toBe(false);
    expect(studyListQuerySchema.safeParse({ to: "2026-13-01" }).success).toBe(false);
  });
});

describe("숫자(version) cursor", () => {
  it("encode → decode(number) 하면 정수 값과 id 가 그대로 돌아온다", () => {
    expect(decodeCursor(encodeCursor(3, "resume-v3"), "number")).toEqual({ value: 3, id: "resume-v3" });
  });

  it("종류가 다른 cursor 와 정수가 아닌 값은 거부한다", () => {
    expect(decodeCursor(encodeCursor(3, "resume-v3"))).toBeNull();
    expect(decodeCursor(encodeCursor(new Date("2026-12-01T00:00:00.000Z"), "id-1"), "number")).toBeNull();
    expect(decodeCursor(encodeCursor(1.5, "x"), "number")).toBeNull();
  });

  it("이력서 목록은 숫자 cursor 만, 시각 정렬 목록은 날짜 cursor 만 받는다", () => {
    const numberCursor = encodeCursor(2, "resume-v2");
    expect(resumeListQuerySchema.parse({ cursor: numberCursor }).cursor).toEqual({ value: 2, id: "resume-v2" });
    expect(pageListQuerySchema.safeParse({ cursor: numberCursor }).success).toBe(false);

    const dateCursor = encodeCursor(new Date("2026-12-01T00:00:00.000Z"), "id-1");
    expect(resumeListQuerySchema.safeParse({ cursor: dateCursor }).success).toBe(false);
  });
});
