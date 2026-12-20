import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import DashboardPage from "../pages/DashboardPage";
import * as dashboardApi from "../api/dashboard";
import * as applicationApi from "../api/application";

vi.mock("../api/dashboard");
vi.mock("../api/application");
vi.mock("../hooks/useMe", () => ({ useMe: () => ({ data: { data: { name: "지원자" } } }) }));

// 2026-11-30 ~ 2026-12-06 (오늘 포함 7일). 합계 75분
const DAYS = [
  { date: "2026-11-30", minutes: 0 },
  { date: "2026-12-01", minutes: 30 },
  { date: "2026-12-02", minutes: 0 },
  { date: "2026-12-03", minutes: 0 },
  { date: "2026-12-04", minutes: 0 },
  { date: "2026-12-05", minutes: 45 },
  { date: "2026-12-06", minutes: 0 },
];

const DASHBOARD = {
  success: true,
  data: {
    studies: 4,
    projects: 2,
    applications: 15,
    weeklyStudy: { from: "2026-11-30", to: "2026-12-06", totalMinutes: 75, days: DAYS },
    // 현재 단계 기준: 서류 통과 이상 = 2+3+1 = 6, 면접 이상 = 3+1 = 4
    funnel: { applied: 15, documentPass: 6, interview: 4, finalPass: 1, rejected: 4 },
  },
};

const STATUS_COUNTS = { APPLIED: 5, DOCUMENT_PASS: 2, INTERVIEW: 3, FINAL_PASS: 1, REJECTED: 4 };

const RECENT = [
  {
    id: "a1",
    companyName: "네오테크",
    position: "프론트엔드 개발자",
    status: "INTERVIEW",
    memo: null,
    appliedAt: "2026-11-16T00:00:00.000Z",
    deadlineAt: null,
    createdAt: "2026-11-20T00:00:00.000Z",
    updatedAt: "2026-11-20T00:00:00.000Z",
  },
];

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <DashboardPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

/** 퍼널 차트 영역 (탈락 안내 문구가 들어 있는 블록). "지원" 라벨은 단계 분포 차트와 겹치므로 여기서 찾는다 */
const funnelChart = () => screen.getByText(/탈락 4건/).parentElement as HTMLElement;
/** 퍼널 단계 줄 (라벨 옆 건수) */
const funnelRow = (label: string) => within(funnelChart()).getByText(label).parentElement as HTMLElement;

describe("DashboardPage - 서버 집계 표시", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue(DASHBOARD as never);
    vi.mocked(applicationApi.getApplicationStatusCounts).mockResolvedValue({ success: true, data: STATUS_COUNTS });
    vi.mocked(applicationApi.getApplications).mockResolvedValue({ success: true, data: RECENT, nextCursor: null } as never);
  });

  it("주간 학습 합계·날짜별 시간과 지원 퍼널을 서버 값으로 보여준다", async () => {
    renderPage();

    // 인사말은 로딩과 무관하게 바로 보이므로, 데이터가 도착했다는 표시를 기다린다
    expect(await screen.findByText("합계 75분")).toBeInTheDocument();
    expect(screen.getByText(/지원자님/)).toBeInTheDocument();
    expect(screen.getByText("30분")).toBeInTheDocument();
    expect(screen.getByText("45분")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "최근 7일 학습 시간" }).children).toHaveLength(7);

    expect(funnelRow("지원")).toHaveTextContent("15건");
    expect(funnelRow("서류 통과 이상")).toHaveTextContent("6건");
    expect(funnelRow("면접 이상")).toHaveTextContent("4건");
    expect(funnelRow("최종 합격")).toHaveTextContent("1건");
    expect(screen.getByText(/탈락 4건/)).toBeInTheDocument();
  });

  it("전체 지원 목록을 받지 않고 최근 5건만 요청한다", async () => {
    renderPage();
    await screen.findByText("네오테크");

    const calls = vi.mocked(applicationApi.getApplications).mock.calls;
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every(([params]) => params?.limit === 5)).toBe(true);
  });

  it("최근 지원 목록에 받은 항목을 보여준다", async () => {
    renderPage();

    const table = await screen.findByRole("table", { name: "최근 지원 내역" });
    expect(within(table).getByText("네오테크")).toBeInTheDocument();
  });

  it("이번 주 학습 기록이 없으면 빈 상태를 보여준다", async () => {
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue({
      success: true,
      data: {
        ...DASHBOARD.data,
        weeklyStudy: { ...DASHBOARD.data.weeklyStudy, totalMinutes: 0, days: DAYS.map((d) => ({ ...d, minutes: 0 })) },
      },
    } as never);
    renderPage();

    expect(await screen.findByText("이번 주 학습 기록이 없습니다. 학습 기록을 남기면 날짜별 시간이 표시됩니다.")).toBeInTheDocument();
  });

  it("지원 내역이 없으면 퍼널은 빈 상태를 보여준다", async () => {
    vi.mocked(dashboardApi.getDashboard).mockResolvedValue({
      success: true,
      data: {
        ...DASHBOARD.data,
        applications: 0,
        funnel: { applied: 0, documentPass: 0, interview: 0, finalPass: 0, rejected: 0 },
      },
    } as never);
    vi.mocked(applicationApi.getApplicationStatusCounts).mockResolvedValue({
      success: true,
      data: { APPLIED: 0, DOCUMENT_PASS: 0, INTERVIEW: 0, FINAL_PASS: 0, REJECTED: 0 },
    });
    vi.mocked(applicationApi.getApplications).mockResolvedValue({ success: true, data: [], nextCursor: null } as never);
    renderPage();

    expect(await screen.findByText("지원 내역을 기록하면 지원부터 최종 합격까지의 퍼널이 표시됩니다.")).toBeInTheDocument();
  });

  it("요약 조회가 실패하면 오류를 보여주고 다시 시도하면 다시 요청한다", async () => {
    const user = userEvent.setup();
    vi.mocked(dashboardApi.getDashboard).mockRejectedValueOnce(new Error("server down"));
    renderPage();

    expect(await screen.findByText("데이터를 불러오지 못했습니다")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "다시 시도" }));

    await waitFor(() => expect(dashboardApi.getDashboard).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("합계 75분")).toBeInTheDocument();
  });
});
