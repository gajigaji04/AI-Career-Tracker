import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import JobPostingDetailPage from "../pages/JobPostingDetailPage";
import { ToastProvider } from "../components/common/Toast";
import * as jobPostingApi from "../api/jobPosting";
import type { JobFitAnalysis, JobPosting } from "../api/jobPosting";

vi.mock("../api/jobPosting", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/jobPosting")>();
  return {
    ...actual,
    getJobPosting: vi.fn(),
    getFitAnalyses: vi.fn(),
    analyzeJobFit: vi.fn(),
    createApplicationFromJobPosting: vi.fn(),
    updateJobPosting: vi.fn(),
    deleteJobPosting: vi.fn(),
  };
});

const NOW = new Date("2026-11-29T03:00:00.000Z");

const POSTING: JobPosting = {
  id: "p1",
  companyName: "토스",
  position: "웹 프론트엔드",
  url: "https://toss.im/career/1",
  content: "자격 요건\n- React 2년 이상\n- TypeScript",
  deadlineAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-11-20T00:00:00.000Z",
  updatedAt: "2026-11-20T00:00:00.000Z",
  applicationId: null,
};

const analysis = (overrides: Partial<JobFitAnalysis>): JobFitAnalysis => ({
  id: "a1",
  status: "COMPLETED",
  score: 78,
  matched: ["React 프로젝트 3건"],
  missing: ["Next.js 실무 경험"],
  suggestions: ["Next.js 로 포트폴리오 이전"],
  errorMessage: null,
  createdAt: "2026-11-28T05:00:00.000Z",
  completedAt: "2026-11-28T05:00:20.000Z",
  ...overrides,
});

const axiosError = (status: number, message: string) =>
  new AxiosError(message, String(status), undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { success: false, message },
  });

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={["/app/job-postings/p1"]}>
          <Routes>
            <Route path="/app/job-postings/:id" element={<JobPostingDetailPage />} />
            <Route path="/app/job-postings" element={<p>공고 목록 화면</p>} />
            <Route path="/app/applications/:id" element={<p>지원 내역 상세 화면</p>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const panel = () => screen.getByRole("region", { name: "AI 적합도 분석" });

describe("JobPostingDetailPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(NOW);
    vi.mocked(jobPostingApi.getJobPosting).mockResolvedValue({ success: true, data: POSTING });
    vi.mocked(jobPostingApi.getFitAnalyses).mockResolvedValue({ success: true, data: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("공고 본문(줄바꿈 유지)·마감일·원본 링크를 보여 준다", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { name: "토스 · 웹 프론트엔드" })).toBeInTheDocument();
    expect(screen.getByText(/마감 2026년 12월 1일/)).toBeInTheDocument();
    expect(screen.getByText("D-2")).toBeInTheDocument();
    expect(screen.getByText(/React 2년 이상/).textContent).toContain("\n- TypeScript");

    const link = screen.getByRole("link", { name: /원본 공고/ });
    expect(link).toHaveAttribute("href", "https://toss.im/career/1");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("분석 기록이 없으면 안내를 보여 주고, 분석 중에는 진행 상태 → 완료되면 점수·일치·부족·제안을 보여 준다", async () => {
    const user = userEvent.setup();
    let finish: (value: { success: true; data: JobFitAnalysis }) => void = () => {};
    vi.mocked(jobPostingApi.analyzeJobFit).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderPage();

    expect(await screen.findByText("아직 분석한 적이 없습니다")).toBeInTheDocument();
    await user.click(within(panel()).getByRole("button", { name: "분석하기" }));

    expect(await within(panel()).findByText("공고와 내 기록을 비교하는 중입니다")).toBeInTheDocument();
    expect(vi.mocked(jobPostingApi.analyzeJobFit).mock.calls[0]?.[0]).toBe("p1");

    vi.mocked(jobPostingApi.getFitAnalyses).mockResolvedValue({ success: true, data: [analysis({})] });
    finish({ success: true, data: analysis({}) });

    expect(await within(panel()).findByLabelText("적합도 78점 (100점 만점)")).toBeInTheDocument();
    expect(within(panel()).getByRole("region", { name: "일치하는 기술·역량" })).toHaveTextContent("React 프로젝트 3건");
    expect(within(panel()).getByRole("region", { name: "부족한 기술·역량" })).toHaveTextContent("Next.js 실무 경험");
    expect(within(panel()).getByRole("region", { name: "보완 제안" })).toHaveTextContent("Next.js 로 포트폴리오 이전");
    expect(within(panel()).getByText("완료")).toBeInTheDocument();
  });

  it("분석이 실패하면 서버 메시지를 알리고 실패 기록을 보여 준다", async () => {
    const user = userEvent.setup();
    vi.mocked(jobPostingApi.analyzeJobFit).mockRejectedValue(axiosError(502, "AI 응답 생성에 실패했습니다."));
    renderPage();
    await screen.findByText("아직 분석한 적이 없습니다");

    vi.mocked(jobPostingApi.getFitAnalyses).mockResolvedValue({
      success: true,
      data: [analysis({ status: "FAILED", score: null, matched: [], missing: [], suggestions: [], errorMessage: "AI 응답 생성에 실패했습니다." })],
    });
    await user.click(within(panel()).getByRole("button", { name: "분석하기" }));

    const alert = await within(panel()).findByRole("alert");
    expect(alert).toHaveTextContent("분석에 실패했습니다");
    expect(alert).toHaveTextContent("AI 응답 생성에 실패했습니다.");
    expect(within(panel()).getByRole("button", { name: "다시 분석" })).toBeEnabled();
  });

  it("최신 기록이 진행 중이면 진행 상태를 보이고 다시 분석을 막는다", async () => {
    vi.mocked(jobPostingApi.getFitAnalyses).mockResolvedValue({
      success: true,
      data: [analysis({ id: "a2", status: "PENDING", score: null, completedAt: null })],
    });
    renderPage();

    expect(await screen.findByText("분석이 진행 중입니다")).toBeInTheDocument();
    expect(within(panel()).getByRole("button", { name: "다시 분석" })).toBeDisabled();
  });

  it("이전 분석 기록을 골라서 볼 수 있다", async () => {
    const user = userEvent.setup();
    vi.mocked(jobPostingApi.getFitAnalyses).mockResolvedValue({
      success: true,
      data: [
        analysis({ id: "new", score: 78, createdAt: "2026-11-28T05:00:00.000Z" }),
        analysis({ id: "old", score: 41, createdAt: "2026-11-20T05:00:00.000Z" }),
      ],
    });
    renderPage();
    await screen.findByLabelText("적합도 78점 (100점 만점)");

    const history = screen.getByRole("region", { name: "분석 기록" });
    await user.click(within(history).getByRole("button", { name: /2026-11-20 14:00/ }));

    expect(screen.getByLabelText("적합도 41점 (100점 만점)")).toBeInTheDocument();
    expect(within(history).getByRole("button", { name: /2026-11-20 14:00/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("지원 내역 만들기를 누르면 공고로 지원 내역을 만들고, 이미 있으면 그 지원 내역으로 안내한다", async () => {
    const user = userEvent.setup();
    vi.mocked(jobPostingApi.createApplicationFromJobPosting).mockResolvedValue({ success: true, data: {} as never });
    renderPage();
    await screen.findByRole("heading", { name: "토스 · 웹 프론트엔드" });

    vi.mocked(jobPostingApi.getJobPosting).mockResolvedValue({
      success: true,
      data: { ...POSTING, applicationId: "app-1" },
    });
    await user.click(screen.getByRole("button", { name: "지원 내역 만들기" }));

    expect(vi.mocked(jobPostingApi.createApplicationFromJobPosting).mock.calls[0]?.[0]).toBe("p1");
    await user.click(await screen.findByRole("button", { name: "지원 내역 보기" }));
    expect(screen.getByText("지원 내역 상세 화면")).toBeInTheDocument();
  });

  it("삭제를 확인하면 공고를 지우고 목록으로 돌아간다", async () => {
    const user = userEvent.setup();
    vi.mocked(jobPostingApi.deleteJobPosting).mockResolvedValue({ success: true });
    renderPage();
    await screen.findByRole("heading", { name: "토스 · 웹 프론트엔드" });

    await user.click(screen.getByRole("button", { name: "삭제" }));
    await user.click(within(screen.getByRole("dialog", { name: "채용 공고 삭제" })).getByRole("button", { name: "삭제" }));

    expect(await screen.findByText("공고 목록 화면")).toBeInTheDocument();
    expect(vi.mocked(jobPostingApi.deleteJobPosting).mock.calls[0]?.[0]).toBe("p1");
  });

  it("없거나 남의 공고(404)면 안내와 목록으로 가는 버튼을 보여 준다", async () => {
    const user = userEvent.setup();
    vi.mocked(jobPostingApi.getJobPosting).mockRejectedValue(axiosError(404, "채용 공고를 찾을 수 없습니다."));
    renderPage();

    expect(await screen.findByText("공고를 찾을 수 없습니다")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "공고 목록으로" }));
    expect(screen.getByText("공고 목록 화면")).toBeInTheDocument();
  });

  it("서버 오류면 다시 시도할 수 있다", async () => {
    const user = userEvent.setup();
    vi.mocked(jobPostingApi.getJobPosting).mockRejectedValueOnce(axiosError(500, "error"));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "다시 시도" }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "토스 · 웹 프론트엔드" })).toBeInTheDocument());
  });
});
