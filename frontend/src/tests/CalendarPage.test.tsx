import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CalendarPage from "../pages/CalendarPage";
import * as calendarApi from "../api/calendar";
import type { CalendarEvent } from "../api/calendar";
import {
  activityLevel,
  groupEventsByDate,
  summarizeDay,
  yearTotals,
} from "../components/calendar/calendarEvents";

vi.mock("../api/calendar");

// 오늘 = 2026-11-29 (일) 한국 시간
const NOW = new Date("2026-11-29T03:00:00.000Z");

const study = (id: string, date: string, studyTime = 90): CalendarEvent => ({
  type: "STUDY",
  date,
  studyId: id,
  title: `학습 ${id}`,
  category: "Frontend",
  studyTime,
});

const appEvent = (
  type: "APPLIED" | "DEADLINE" | "INTERVIEW",
  id: string,
  date: string,
  companyName = "카카오",
): CalendarEvent => {
  const base = { date, applicationId: id, companyName, position: "프론트엔드 개발자", status: "INTERVIEW" as const };
  return type === "INTERVIEW"
    ? { ...base, type, interviewId: `i-${id}-${date}`, round: 2, interviewType: "OFFLINE", location: "판교 오피스" }
    : { ...base, type };
};

const EVENTS: CalendarEvent[] = [
  appEvent("DEADLINE", "a1", "2026-11-07T00:00:00.000Z", "네이버"),
  study("s1", "2026-11-20T00:00:00.000Z"),
  // 11-20 15:30 UTC = 11-21 00:30 KST → 21일 칸
  appEvent("INTERVIEW", "a2", "2026-11-20T15:30:00.000Z"),
];

function LocationProbe() {
  const location = useLocation();
  return <p data-testid="location">{`${location.pathname}${location.search}`}</p>;
}

function renderCalendar(path = "/app/calendar") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route
            path="/app/calendar"
            element={
              <>
                <CalendarPage />
                <LocationProbe />
              </>
            }
          />
          <Route path="/app/applications/:id" element={<p>지원 내역 상세 화면</p>} />
          <Route path="/app/studies" element={<p>학습 기록 화면</p>} />
          <Route path="/app/job-postings/:id" element={<p>채용 공고 상세 화면</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

const lastRange = () => vi.mocked(calendarApi.getCalendarEvents).mock.calls.at(-1);
/** 보고 있는 기간 제목 (일간 보기의 카드 제목 "일정 N개" 와 구분) */
const title = () => screen.getByRole("heading", { level: 2, name: /년/ });
const dayCell = (name: RegExp) => screen.getByRole("button", { name });

describe("CalendarPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(NOW);
    vi.mocked(calendarApi.getCalendarEvents).mockResolvedValue({ success: true, data: EVENTS });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("기본은 이번 달 월간 보기이고, 달력에 보이는 앞뒤 날짜까지 한국 시간 기준으로 조회한다", async () => {
    renderCalendar();

    expect(await screen.findByRole("grid", { name: "2026년 11월" })).toBeInTheDocument();
    expect(title()).toHaveTextContent("2026년 11월");
    // 11/1(일) ~ 12/5(토) → [10-31T15:00Z, 12-05T15:00Z)
    expect(lastRange()).toEqual(["2026-10-31T15:00:00.000Z", "2026-12-05T15:00:00.000Z"]);
    expect(dayCell(/^11월 29일 일요일 \(오늘\)/)).toHaveAttribute("aria-current", "date");
  });

  it("일정을 한국 날짜 칸에 표시한다 (UTC 로는 전날인 면접이 다음 날 칸에)", async () => {
    renderCalendar();
    await screen.findByRole("grid");

    expect(dayCell(/^11월 7일 .*일정 1개/)).toHaveTextContent("마감네이버");
    expect(dayCell(/^11월 20일 .*일정 1개/)).toHaveTextContent("학습학습 s1");
    expect(dayCell(/^11월 21일 .*일정 1개/)).toHaveTextContent("면접카카오");
    expect(dayCell(/^11월 22일 .*일정 없음/)).toBeInTheDocument();
  });

  it("하루 일정이 3개를 넘으면 3개만 보이고 나머지는 개수로", async () => {
    vi.mocked(calendarApi.getCalendarEvents).mockResolvedValue({
      success: true,
      data: ["s1", "s2", "s3", "s4", "s5"].map((id) => study(id, "2026-11-10T00:00:00.000Z")),
    });
    renderCalendar();
    await screen.findByRole("grid");

    const cell = dayCell(/^11월 10일 .*일정 5개/);
    expect(cell).toHaveTextContent("학습 s3");
    expect(cell).not.toHaveTextContent("학습 s4");
    expect(cell).toHaveTextContent("+2개");
  });

  it("이전·다음·이번 달로 이동하면 제목·조회 기간·URL 이 바뀐다", async () => {
    const user = userEvent.setup();
    renderCalendar();
    await screen.findByRole("grid");

    await user.click(screen.getByRole("button", { name: "다음 달" }));
    expect(title()).toHaveTextContent("2026년 12월");
    expect(screen.getByTestId("location")).toHaveTextContent("view=month&date=2026-12-29");
    await waitFor(() =>
      expect(lastRange()).toEqual(["2026-11-28T15:00:00.000Z", "2027-01-02T15:00:00.000Z"]),
    );

    await user.click(screen.getByRole("button", { name: "이전 달" }));
    await user.click(screen.getByRole("button", { name: "이전 달" }));
    expect(title()).toHaveTextContent("2026년 10월");

    await user.click(screen.getByRole("button", { name: "이번 달" }));
    expect(title()).toHaveTextContent("2026년 11월");
  });

  it("방향키로 날짜를 옮기고, 달을 넘어가면 달력도 넘어간다", async () => {
    const user = userEvent.setup();
    renderCalendar("/app/calendar?view=month&date=2026-11-29");
    await screen.findByRole("grid");

    // 선택된 날짜만 Tab 순서에 들어간다 (나머지 칸은 방향키로 이동)
    const start = dayCell(/^11월 29일/);
    expect(start).toHaveAttribute("tabindex", "0");
    expect(dayCell(/^11월 28일/)).toHaveAttribute("tabindex", "-1");
    start.focus();

    await user.keyboard("{ArrowRight}");
    expect(dayCell(/^11월 30일/)).toHaveFocus();

    await user.keyboard("{ArrowDown}");
    expect(title()).toHaveTextContent("2026년 12월");
    expect(dayCell(/^12월 7일/)).toHaveFocus();
  });

  it("날짜를 누르면 그날 일정 목록(일간)으로 가고, 항목에서 해당 화면으로 이동한다", async () => {
    const user = userEvent.setup();
    renderCalendar();
    await screen.findByRole("grid");

    await user.click(dayCell(/^11월 21일/));

    expect(title()).toHaveTextContent("2026년 11월 21일 (토)");
    expect(screen.getByTestId("location")).toHaveTextContent("view=day&date=2026-11-21");
    expect(lastRange()).toEqual(["2026-11-20T15:00:00.000Z", "2026-11-21T15:00:00.000Z"]);

    const item = within(screen.getByRole("list", { name: "일정 목록" })).getByRole("listitem");
    expect(within(item).getByText("00:30")).toBeInTheDocument(); // 면접 시각 (한국 시간)
    expect(within(item).getByText("카카오")).toBeInTheDocument();
    expect(within(item).getByText("면접")).toBeInTheDocument();
    // 면접 차수·유형·장소
    expect(within(item).getByText("프론트엔드 개발자 · 2차 면접 · 대면 · 판교 오피스")).toBeInTheDocument();

    await user.click(within(item).getByRole("link", { name: /카카오 면접/ }));
    expect(screen.getByText("지원 내역 상세 화면")).toBeInTheDocument();
  });

  it("일간: 채용 공고 마감은 '공고 마감' 으로 보이고 공고 상세로 이동한다", async () => {
    const user = userEvent.setup();
    vi.mocked(calendarApi.getCalendarEvents).mockResolvedValue({
      success: true,
      data: [
        {
          type: "JOB_POSTING_DEADLINE",
          date: "2026-11-25T00:00:00.000Z",
          jobPostingId: "p1",
          companyName: "토스",
          position: "웹 프론트엔드",
        },
      ],
    });
    renderCalendar("/app/calendar?view=day&date=2026-11-25");

    const item = within(await screen.findByRole("list", { name: "일정 목록" })).getByRole("listitem");
    expect(within(item).getByText("공고 마감")).toBeInTheDocument();
    expect(within(item).getByText("웹 프론트엔드")).toBeInTheDocument();

    await user.click(within(item).getByRole("link", { name: "토스 공고 마감 — 채용 공고에서 보기" }));
    expect(screen.getByText("채용 공고 상세 화면")).toBeInTheDocument();
  });

  it("일간: 일정이 없으면 빈 상태를 보여 준다", async () => {
    renderCalendar("/app/calendar?view=day&date=2026-11-22");

    expect(await screen.findByText("이날은 일정이 없습니다")).toBeInTheDocument();
  });

  it("연간: 1년치를 조회하고 날짜별 활동량을 색 농도로, 달 이름으로 월간 이동", async () => {
    const user = userEvent.setup();
    renderCalendar("/app/calendar?view=year&date=2026-11-29");

    expect(await screen.findByRole("region", { name: "11월" })).toBeInTheDocument();
    expect(title()).toHaveTextContent("2026년");
    expect(lastRange()).toEqual(["2025-12-31T15:00:00.000Z", "2026-12-31T15:00:00.000Z"]);

    expect(screen.getByRole("button", { name: "11월 20일: 학습 1시간 30분" })).toHaveAttribute(
      "data-level",
      "2",
    );
    expect(screen.getByRole("button", { name: "11월 21일: 지원 일정 1개" })).toHaveAttribute(
      "data-level",
      "2",
    );
    expect(screen.getByRole("button", { name: "11월 22일: 기록 없음" })).toHaveAttribute("data-level", "0");
    expect(screen.getByText(/활동한 날/)).toHaveTextContent("학습 1시간 30분 · 활동한 날 3일 · 지원 일정 2개");

    await user.click(screen.getByRole("button", { name: "3월" }));
    expect(title()).toHaveTextContent("2026년 3월");
  });

  it("보기 전환 버튼으로 연·월·일을 바꾼다", async () => {
    const user = userEvent.setup();
    renderCalendar("/app/calendar?view=month&date=2026-11-15");
    await screen.findByRole("grid");

    await user.click(screen.getByRole("button", { name: "일간" }));
    expect(title()).toHaveTextContent("2026년 11월 15일 (일)");

    await user.click(screen.getByRole("button", { name: "연간" }));
    expect(title()).toHaveTextContent("2026년");
    expect(screen.getByRole("button", { name: "연간" })).toHaveAttribute("aria-pressed", "true");
  });

  it("URL 의 보기·날짜가 잘못되면 이번 달 월간 보기로", async () => {
    renderCalendar("/app/calendar?view=week&date=2026-02-30");

    expect(await screen.findByRole("grid", { name: "2026년 11월" })).toBeInTheDocument();
  });

  it("일정이 하나도 없으면 안내를 보여 준다", async () => {
    vi.mocked(calendarApi.getCalendarEvents).mockResolvedValue({ success: true, data: [] });
    renderCalendar();

    expect(await screen.findByText(/이 기간에는 일정이 없습니다/)).toBeInTheDocument();
  });

  it("불러오기에 실패하면 다시 시도할 수 있다", async () => {
    const user = userEvent.setup();
    vi.mocked(calendarApi.getCalendarEvents).mockRejectedValueOnce(new Error("500"));
    renderCalendar();

    expect(await screen.findByText(/일정을 불러오지 못했습니다/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(await screen.findByRole("grid")).toBeInTheDocument();
  });
});

describe("calendarEvents", () => {
  it("한국 날짜로 묶고, 하루 안에서는 마감 → 면접 → 지원 → 학습 순", () => {
    const grouped = groupEventsByDate([
      study("s1", "2026-11-10T00:00:00.000Z"),
      appEvent("APPLIED", "a1", "2026-11-10T00:00:00.000Z"),
      appEvent("INTERVIEW", "a2", "2026-11-10T06:00:00.000Z"),
      appEvent("INTERVIEW", "a3", "2026-11-10T01:00:00.000Z"),
      appEvent("DEADLINE", "a4", "2026-11-10T00:00:00.000Z"),
    ]);

    expect(grouped.get("2026-11-10")!.map((e) => `${e.type}`)).toEqual([
      "DEADLINE",
      "INTERVIEW",
      "INTERVIEW",
      "APPLIED",
      "STUDY",
    ]);
    // 같은 종류는 시각순
    const interviews = grouped.get("2026-11-10")!.filter((e) => e.type === "INTERVIEW");
    expect(interviews.map((e) => e.date)).toEqual(["2026-11-10T01:00:00.000Z", "2026-11-10T06:00:00.000Z"]);
  });

  it.each([
    [{ studyMinutes: 0, applicationEvents: 0 }, 0],
    [{ studyMinutes: 30, applicationEvents: 0 }, 1],
    [{ studyMinutes: 90, applicationEvents: 0 }, 2],
    [{ studyMinutes: 0, applicationEvents: 2 }, 3],
    [{ studyMinutes: 200, applicationEvents: 1 }, 4],
  ])("활동량 %o → 단계 %i", (activity, level) => {
    expect(activityLevel(activity)).toBe(level);
  });

  it("하루·연간 합계", () => {
    expect(summarizeDay()).toEqual({ studyMinutes: 0, applicationEvents: 0 });

    const grouped = groupEventsByDate([
      study("s1", "2026-03-01T00:00:00.000Z", 60),
      study("s2", "2026-03-01T00:00:00.000Z", 30),
      appEvent("APPLIED", "a1", "2026-05-01T00:00:00.000Z"),
      study("s3", "2027-01-01T00:00:00.000Z", 45), // 다른 해
    ]);
    expect(yearTotals(grouped, 2026)).toEqual({ studyMinutes: 90, applicationEvents: 1, activeDays: 2 });
  });
});
