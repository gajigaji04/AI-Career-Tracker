/**
 * 목록 cursor 페이지네이션 공통 처리.
 *
 * 정렬은 항상 "정렬 값 내림차순 → id 내림차순" 으로 고정한다.
 * 정렬 값이 같은 행이 여러 개여도 id 로 순서가 정해지므로 페이지 경계에서 중복·누락이 생기지 않는다.
 * cursor 는 마지막 행의 [정렬 값, id] 를 base64url 로 묶은 문자열이다 (행이 삭제돼도 다음 페이지를 이어서 찾을 수 있음).
 * 정렬 값은 시각("date": 학습·프로젝트·지원·AI 분석 등) 또는 정수("number": 이력서 version) 두 종류다.
 */

export type CursorKind = "date" | "number";

export type DateCursor = {
  /** 마지막으로 받은 행의 정렬 기준 시각 */
  value: Date;
  id: string;
};

export type NumberCursor = {
  /** 마지막으로 받은 행의 정렬 기준 정수 */
  value: number;
  id: string;
};

export type ListCursor = DateCursor | NumberCursor;

export type Page<T> = {
  items: T[];
  /** 다음 페이지 요청에 넘길 값. 마지막 페이지(또는 limit 없이 전체 조회)면 null */
  nextCursor: string | null;
};

const CURSOR_ID_MAX = 100;

export const encodeCursor = (value: Date | number, id: string) =>
  Buffer.from(
    JSON.stringify([value instanceof Date ? value.toISOString() : value, id]),
    "utf8",
  ).toString("base64url");

/** 형식이 맞지 않으면 null */
export function decodeCursor(cursor: string, kind?: "date"): DateCursor | null;
export function decodeCursor(cursor: string, kind: "number"): NumberCursor | null;
export function decodeCursor(cursor: string, kind: CursorKind = "date"): ListCursor | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (!Array.isArray(parsed) || parsed.length !== 2) return null;

    const [rawValue, id] = parsed;
    if (typeof id !== "string") return null;
    if (id.length === 0 || id.length > CURSOR_ID_MAX) return null;

    if (kind === "number") {
      if (typeof rawValue !== "number" || !Number.isSafeInteger(rawValue)) return null;
      return { value: rawValue, id };
    }

    if (typeof rawValue !== "string") return null;
    const value = new Date(rawValue);
    if (Number.isNaN(value.getTime())) return null;

    return { value, id };
  } catch {
    return null;
  }
}

/**
 * limit 이 있으면 limit + 1 개를 조회한 결과를 받아 한 페이지로 자른다 (한 개 더 있으면 다음 페이지가 있음).
 * limit 이 없으면 전체 조회이므로 그대로 돌려준다.
 */
export const toPage = <T extends { id: string }>(
  rows: T[],
  limit: number | undefined,
  sortValue: (row: T) => Date | number,
): Page<T> => {
  if (limit === undefined || rows.length <= limit) {
    return { items: rows, nextCursor: null };
  }

  const items = rows.slice(0, limit);
  // rows.length > limit >= 1 이므로 마지막 행이 반드시 있다
  const last = items[limit - 1] as T;
  return { items, nextCursor: encodeCursor(sortValue(last), last.id) };
};

/** findMany 에 펼쳐 넣을 take. 다음 페이지가 있는지 알기 위해 하나 더 가져온다 (limit 없으면 전체) */
export const takeFor = (limit: number | undefined): { take?: number } =>
  limit === undefined ? {} : { take: limit + 1 };
