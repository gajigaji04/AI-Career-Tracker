/**
 * 날짜는 모두 한국 시간(Asia/Seoul, UTC+9, 서머타임 없음) 기준으로 다룬다.
 * 브라우저 시간대와 관계없이 같은 결과가 나오도록 Date 의 로컬 메서드(getDate 등)는 쓰지 않는다.
 *
 * - DateKey: "YYYY-MM-DD" (한국 날짜). 캘린더 칸·URL·<input type="date"> 값에 쓴다.
 * - 서버 시각(ISO)은 화면에 보일 때만 한국 날짜·시각으로 바꾼다.
 */
export type DateKey = string;

const KST_OFFSET = "+09:00";
const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
export const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"] as const;

const kstParts = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const partsOf = (date: Date | string) => {
  const parts = Object.fromEntries(
    kstParts.formatToParts(new Date(date)).map((p) => [p.type, p.value]),
  ) as Record<string, string>;
  return parts;
};

const pad = (n: number) => String(n).padStart(2, "0");

/** 서버 시각 → 한국 날짜 "YYYY-MM-DD" */
export const toDateKey = (date: Date | string): DateKey => {
  const p = partsOf(date);
  return `${p.year}-${p.month}-${p.day}`;
};

/** 서버 시각 → 한국 시각 "HH:mm" */
export const toTimeLabel = (date: Date | string) => {
  const p = partsOf(date);
  return `${p.hour}:${p.minute}`;
};

/** 서버 시각 → <input type="datetime-local"> 값 "YYYY-MM-DDTHH:mm" (한국 시각) */
export const toDateTimeInputValue = (date: Date | string) => `${toDateKey(date)}T${toTimeLabel(date)}`;

/** <input type="datetime-local"> 값(한국 시각) → 서버로 보낼 ISO 문자열 (시간대 명시) */
export const fromDateTimeInputValue = (value: string) => `${value}:00${KST_OFFSET}`;

export const todayKey = (now: Date = new Date()): DateKey => toDateKey(now);

export const isDateKey = (value: string | null | undefined): value is DateKey => {
  const m = value ? DATE_KEY_RE.exec(value) : null;
  if (!m) return false;
  const [, y, mo, d] = m.map(Number);
  return mo! >= 1 && mo! <= 12 && d! >= 1 && d! <= daysInMonth(y!, mo!);
};

export const parseDateKey = (key: DateKey) => {
  const [y, m, d] = key.split("-").map(Number);
  return { year: y!, month: m!, day: d! };
};

export const makeDateKey = (year: number, month: number, day: number): DateKey =>
  `${year}-${pad(month)}-${pad(day)}`;

/** 날짜 계산은 UTC 자정 기준 Date 로 한다 (시간대 영향 없음) */
const toUtc = (key: DateKey) => {
  const { year, month, day } = parseDateKey(key);
  return Date.UTC(year, month - 1, day);
};
const fromUtc = (ms: number): DateKey => {
  const d = new Date(ms);
  return makeDateKey(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
};

export const daysInMonth = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate();

export const addDays = (key: DateKey, days: number) => fromUtc(toUtc(key) + days * 86_400_000);

/** 두 한국 날짜 사이 일수 (to - from). 같은 날이면 0 */
export const diffDays = (from: DateKey, to: DateKey) => Math.round((toUtc(to) - toUtc(from)) / 86_400_000);

/** 월 이동. 일이 넘치면 그 달 마지막 날로 (1월 31일 + 1개월 = 2월 28/29일) */
export const addMonths = (key: DateKey, months: number) => {
  const { year, month, day } = parseDateKey(key);
  const index = year * 12 + (month - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  return makeDateKey(y, m, Math.min(day, daysInMonth(y, m)));
};

export const addYears = (key: DateKey, years: number) => addMonths(key, years * 12);

/** 0 = 일요일 */
export const weekdayOf = (key: DateKey) => new Date(toUtc(key)).getUTCDay();

/** 한국 날짜의 0시를 서버로 보낼 ISO 문자열로 (조회 기간 경계) */
export const startOfDayIso = (key: DateKey) => new Date(`${key}T00:00:00${KST_OFFSET}`).toISOString();

/** 월간 달력 칸: 일요일 시작, 앞뒤 달 날짜 포함 주 단위 (4~6주) */
export const monthGridKeys = (year: number, month: number): DateKey[][] => {
  const first = makeDateKey(year, month, 1);
  const last = makeDateKey(year, month, daysInMonth(year, month));
  const start = addDays(first, -weekdayOf(first));
  const end = addDays(last, 6 - weekdayOf(last));

  const weeks: DateKey[][] = [];
  for (let day = start; day <= end; day = addDays(day, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(day, i)));
  }
  return weeks;
};

/** "2026. 11. 29." (목록용 짧은 표기) */
export const formatShortDate = (key: DateKey) => {
  const { year, month, day } = parseDateKey(key);
  return `${year}. ${pad(month)}. ${pad(day)}.`;
};

/** 서버 시각 → "2026. 11. 29. 14:05" (한국 시각, 목록용) */
export const formatDateTimeLabel = (date: Date | string) => `${formatShortDate(toDateKey(date))} ${toTimeLabel(date)}`;

/** "2026년 11월 29일 (일)" */
export const formatDateLabel = (key: DateKey) => {
  const { year, month, day } = parseDateKey(key);
  return `${year}년 ${month}월 ${day}일 (${WEEKDAY_LABELS[weekdayOf(key)]})`;
};
