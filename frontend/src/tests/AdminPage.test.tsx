import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import AdminPage from "../pages/AdminPage";
import RootLayout from "../components/layouts/RootLayout";
import * as adminApi from "../api/admin";
import type { AdminStats } from "../api/admin";
import { useMe } from "../hooks/useMe";

vi.mock("../api/admin");
vi.mock("../api/auth");
vi.mock("../hooks/useMe");

const meAs = (role: "USER" | "ADMIN" | undefined, isLoading = false) =>
  vi.mocked(useMe).mockReturnValue({
    isLoading,
    data: role ? { success: true, data: { name: "운영자", email: "admin@example.com", role } } : undefined,
  } as unknown as ReturnType<typeof useMe>);

const FEATURES = [
  { feature: "COVER_LETTER", label: "자기소개서 생성", total: 5, succeeded: 4, failed: 1, pending: 0 },
  { feature: "INTERVIEW_QUESTIONS", label: "면접 질문 생성", total: 0, succeeded: 0, failed: 0, pending: 0 },
  { feature: "JOB_FIT", label: "공고 적합도 분석", total: 0, succeeded: 0, failed: 0, pending: 0 },
  { feature: "RESUME_ANALYSIS", label: "이력서 분석", total: 0, succeeded: 0, failed: 0, pending: 0 },
  { feature: "MOCK_INTERVIEW", label: "모의 면접", total: 3, succeeded: 2, failed: 0, pending: 1 },
];

const statsFor = (days: number, overrides: Partial<AdminStats> = {}): AdminStats => ({
  period: { days, from: days === 7 ? "2026-12-13" : "2026-11-20", to: "2026-12-19" },
  users: { total: 120, newInPeriod: days === 7 ? 8 : 30, pendingDeletion: 2 },
  aiUsage: {
    total: 8,
    succeeded: 6,
    failed: 1,
    pending: 1,
    promptTokens: 1200,
    completionTokens: 3400,
    byFeature: FEATURES,
  },
  daily: Array.from({ length: days }, (_, i) => ({
    date: `2026-12-${String(19 - days + 1 + i).padStart(2, "0")}`,
    signups: i === days - 1 ? 3 : 0,
    aiCalls: i === days - 1 ? 8 : 0,
    aiFailures: i === days - 1 ? 1 : 0,
  })),
  ...overrides,
});

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <AdminPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AdminPage - 관리자 집계 화면", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(adminApi.getAdminStats).mockImplementation(async (days) => ({
      success: true,
      data: statsFor(Number(days)),
    }));
  });

  it("관리자는 요약 카드·기능별 사용량·날짜별 현황을 본다 (기본 7일)", async () => {
    meAs("ADMIN");
    renderPage();

    expect(await screen.findByText("2026. 12. 13. ~ 2026. 12. 19.")).toBeInTheDocument();
    expect(vi.mocked(adminApi.getAdminStats).mock.calls[0]?.[0]).toBe("7");

    const summary = screen.getByRole("region", { name: "관리자 요약" });
    expect(within(summary).getByText("120")).toBeInTheDocument();
    expect(within(summary).getByText("탈퇴 유예 중 2명 제외")).toBeInTheDocument();
    expect(within(summary).getByText("실패율 13%")).toBeInTheDocument();

    const featureTable = screen.getByRole("table", { name: "기능별 AI 사용량" });
    const coverRow = within(featureTable).getByText("자기소개서 생성").closest("tr") as HTMLElement;
    expect(within(coverRow).getAllByRole("cell").map((c) => c.textContent)).toEqual(["자기소개서 생성", "5", "4", "1", "0"]);
    expect(screen.getByText("토큰 입력 1,200 · 출력 3,400")).toBeInTheDocument();

    // 날짜별 표는 최근 날짜가 위
    const dailyRows = within(screen.getByRole("table", { name: "날짜별 가입·AI 호출·AI 실패" })).getAllByRole("row");
    expect(dailyRows).toHaveLength(1 + 7);
    expect(within(dailyRows[1] as HTMLElement).getAllByRole("cell").map((c) => c.textContent)).toEqual([
      "2026. 12. 19.",
      "3",
      "8",
      "1",
    ]);
  });

  it("기간을 30일로 바꾸면 days=30 으로 다시 요청한다", async () => {
    const user = userEvent.setup();
    meAs("ADMIN");
    renderPage();
    await screen.findByText("2026. 12. 13. ~ 2026. 12. 19.");

    await user.click(screen.getByRole("button", { name: "최근 30일" }));

    expect(await screen.findByText("2026. 11. 20. ~ 2026. 12. 19.")).toBeInTheDocument();
    expect(vi.mocked(adminApi.getAdminStats).mock.calls.map((c) => c[0])).toEqual(["7", "30"]);
  });

  it("일반 사용자는 안내만 보고 집계를 요청하지 않는다", async () => {
    meAs("USER");
    renderPage();

    expect(screen.getByText("관리자만 볼 수 있는 화면입니다")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "대시보드로 이동" })).toHaveAttribute("href", "/app/dashboard");
    expect(screen.queryByRole("group", { name: "집계 기간" })).not.toBeInTheDocument();
    expect(adminApi.getAdminStats).not.toHaveBeenCalled();
  });

  it("서버가 403 이면(권한 회수) 같은 안내를 보여 준다", async () => {
    meAs("ADMIN");
    vi.mocked(adminApi.getAdminStats).mockRejectedValue({ isAxiosError: true, response: { status: 403 } });
    renderPage();

    expect(await screen.findByText("관리자만 볼 수 있는 화면입니다")).toBeInTheDocument();
  });

  it("조회에 실패하면 다시 시도할 수 있다", async () => {
    const user = userEvent.setup();
    meAs("ADMIN");
    vi.mocked(adminApi.getAdminStats).mockRejectedValueOnce(new Error("network"));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "다시 시도" }));

    expect(await screen.findByText("2026. 12. 13. ~ 2026. 12. 19.")).toBeInTheDocument();
  });

  it("기간 안에 AI 사용 기록이 없으면 빈 상태를 보여 준다", async () => {
    meAs("ADMIN");
    const empty = statsFor(7);
    vi.mocked(adminApi.getAdminStats).mockResolvedValue({
      success: true,
      data: {
        ...empty,
        aiUsage: { ...empty.aiUsage, total: 0, succeeded: 0, failed: 0, pending: 0, byFeature: [] },
      },
    });
    renderPage();

    expect(await screen.findByText("기간 안에 AI 사용 기록이 없습니다.")).toBeInTheDocument();
    expect(screen.getByText("실패율 0%")).toBeInTheDocument();
  });
});

describe("사이드바 관리자 메뉴", () => {
  const renderLayout = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/app/dashboard"]}>
          <Routes>
            <Route path="/app" element={<RootLayout />}>
              <Route path="dashboard" element={<p>본문</p>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );

  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("관리자에게만 '관리자' 메뉴가 보인다", () => {
    meAs("ADMIN");
    const { unmount } = renderLayout();
    expect(screen.getByRole("link", { name: "관리자" })).toHaveAttribute("href", "/app/admin");
    unmount();

    meAs("USER");
    renderLayout();
    expect(screen.queryByRole("link", { name: "관리자" })).not.toBeInTheDocument();
  });
});
