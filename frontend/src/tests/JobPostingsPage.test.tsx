import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import JobPostingsPage from "../pages/JobPostingsPage";
import { ToastProvider } from "../components/common/Toast";
import * as jobPostingApi from "../api/jobPosting";
import type { JobPostingListItem } from "../api/jobPosting";
import { deadlineInfo } from "../components/jobPostings/jobPostingDisplay";

vi.mock("../api/jobPosting", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/jobPosting")>();
  return {
    ...actual,
    getJobPostings: vi.fn(),
    getJobPosting: vi.fn(),
    createJobPosting: vi.fn(),
    updateJobPosting: vi.fn(),
    deleteJobPosting: vi.fn(),
  };
});

// 오늘 = 2026-11-29 (일) 한국 시간
const NOW = new Date("2026-11-29T03:00:00.000Z");

const posting = (overrides: Partial<JobPostingListItem>): JobPostingListItem => ({
  id: "p1",
  companyName: "토스",
  position: "웹 프론트엔드",
  url: null,
  deadlineAt: null,
  createdAt: "2026-11-20T00:00:00.000Z",
  updatedAt: "2026-11-20T00:00:00.000Z",
  applicationId: null,
  latestAnalysis: null,
  ...overrides,
});

const POSTINGS: JobPostingListItem[] = [
  posting({
    id: "p1",
    deadlineAt: "2026-12-01T00:00:00.000Z",
    latestAnalysis: { id: "a1", status: "COMPLETED", score: 82, createdAt: "2026-11-28T00:00:00.000Z" },
  }),
  posting({
    id: "p2",
    companyName: "당근",
    position: "백엔드 엔지니어",
    applicationId: "app-1",
    latestAnalysis: { id: "a2", status: "FAILED", score: null, createdAt: "2026-11-28T00:00:00.000Z" },
  }),
];

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={["/app/job-postings"]}>
          <Routes>
            <Route path="/app/job-postings" element={<JobPostingsPage />} />
            <Route path="/app/job-postings/:id" element={<p>공고 상세 화면</p>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const rows = () => screen.getAllByRole("row").slice(1);
const lastQuery = () => vi.mocked(jobPostingApi.getJobPostings).mock.calls.at(-1)?.[0];

describe("JobPostingsPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(NOW);
    vi.mocked(jobPostingApi.getJobPostings).mockResolvedValue({ success: true, data: POSTINGS });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("공고를 마감일(D-day)·적합도·지원 여부와 함께 보여 주고, 회사명을 누르면 상세로 간다", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("토스");

    expect(lastQuery()).toEqual({ q: undefined, sort: "recent" });
    const [first, second] = rows();
    expect(within(first!).getByText("2026-12-01")).toBeInTheDocument();
    expect(within(first!).getByText("D-2")).toBeInTheDocument();
    expect(within(first!).getByText("82점")).toBeInTheDocument();
    expect(within(second!).getByText("실패")).toBeInTheDocument();
    expect(within(second!).getByText("지원함")).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: /토스/ }));
    expect(screen.getByText("공고 상세 화면")).toBeInTheDocument();
  });

  it("검색어는 입력이 멈춘 뒤 서버 검색으로, 정렬은 마감 임박순으로 바꿔 조회한다", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("토스");

    await user.type(screen.getByLabelText("채용 공고 검색"), "react");
    await waitFor(() => expect(lastQuery()).toEqual({ q: "react", sort: "recent" }));
    // 글자마다 요청하지 않는다
    expect(vi.mocked(jobPostingApi.getJobPostings).mock.calls.some(([q]) => q.q === "re")).toBe(false);

    await user.click(screen.getByRole("button", { name: "마감 임박순" }));
    await waitFor(() => expect(lastQuery()).toEqual({ q: "react", sort: "deadline" }));
  });

  it("검색 결과가 없으면 안내와 검색어 지우기 버튼을 보여 준다", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("토스");

    vi.mocked(jobPostingApi.getJobPostings).mockResolvedValue({ success: true, data: [] });
    await user.type(screen.getByLabelText("채용 공고 검색"), "없는회사");

    expect(await screen.findByText("검색 결과가 없습니다")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "검색어 지우기" }));
    expect(screen.getByLabelText("채용 공고 검색")).toHaveValue("");
  });

  it("등록한 공고가 없으면 첫 등록 안내를 보여 준다", async () => {
    vi.mocked(jobPostingApi.getJobPostings).mockResolvedValue({ success: true, data: [] });
    renderPage();

    expect(await screen.findByText("아직 등록한 공고가 없습니다")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "첫 공고 등록" })).toBeInTheDocument();
  });

  it("불러오기에 실패하면 다시 시도할 수 있다", async () => {
    const user = userEvent.setup();
    vi.mocked(jobPostingApi.getJobPostings).mockRejectedValueOnce(new Error("network"));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("토스")).toBeInTheDocument();
  });

  it("등록: 필수값·URL 형식을 검사하고, 비운 선택값은 보내지 않는다", async () => {
    const user = userEvent.setup();
    vi.mocked(jobPostingApi.createJobPosting).mockResolvedValue({ success: true, data: {} as never });
    renderPage();
    await screen.findByText("토스");

    await user.click(screen.getByRole("button", { name: "공고 등록" }));
    const dialog = screen.getByRole("dialog", { name: "채용 공고 등록" });
    await user.click(within(dialog).getByRole("button", { name: "등록" }));

    expect(within(dialog).getByText("회사명을 입력해주세요.")).toBeInTheDocument();
    expect(within(dialog).getByText("공고 본문을 입력해주세요.")).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText("회사명"), "카카오");
    await user.type(within(dialog).getByLabelText("직무명"), "프론트엔드");
    await user.type(within(dialog).getByLabelText(/공고 URL/), "javascript:alert(1)");
    await user.type(within(dialog).getByLabelText("공고 본문"), "React 경험 2년");
    expect(within(dialog).getByText(/11 \/ 6,000자/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "등록" }));

    expect(within(dialog).getByText(/http:\/\/ 또는 https:\/\//)).toBeInTheDocument();
    expect(jobPostingApi.createJobPosting).not.toHaveBeenCalled();

    await user.clear(within(dialog).getByLabelText(/공고 URL/));
    await user.click(within(dialog).getByRole("button", { name: "등록" }));

    await waitFor(() => expect(jobPostingApi.createJobPosting).toHaveBeenCalledTimes(1));
    const sent = vi.mocked(jobPostingApi.createJobPosting).mock.calls[0]![0];
    expect(sent).toEqual({ companyName: "카카오", position: "프론트엔드", content: "React 경험 2년" });
    expect(sent).not.toHaveProperty("url", null);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("수정: 상세를 받아 폼을 채우고, 비운 URL·마감일은 null 로 보낸다", async () => {
    const user = userEvent.setup();
    vi.mocked(jobPostingApi.getJobPosting).mockResolvedValue({
      success: true,
      data: {
        ...POSTINGS[0]!,
        url: "https://toss.im/career/1",
        content: "기존 본문",
      },
    });
    vi.mocked(jobPostingApi.updateJobPosting).mockResolvedValue({ success: true, data: {} as never });
    renderPage();
    await screen.findByText("토스");

    await user.click(screen.getByRole("button", { name: "토스 웹 프론트엔드 수정" }));
    const dialog = await screen.findByRole("dialog", { name: "채용 공고 수정" });
    expect(within(dialog).getByLabelText("공고 본문")).toHaveValue("기존 본문");
    expect(within(dialog).getByLabelText(/마감일/)).toHaveValue("2026-12-01");

    await user.clear(within(dialog).getByLabelText(/공고 URL/));
    await user.clear(within(dialog).getByLabelText(/마감일/));
    await user.click(within(dialog).getByRole("button", { name: "저장" }));

    await waitFor(() =>
      expect(vi.mocked(jobPostingApi.updateJobPosting).mock.calls[0]).toEqual([
        "p1",
        { companyName: "토스", position: "웹 프론트엔드", url: null, deadlineAt: null, content: "기존 본문" },
      ]),
    );
  });

  it("삭제는 확인창에서 한 번 더 묻고, 확인하면 삭제 API 를 호출한다", async () => {
    const user = userEvent.setup();
    vi.mocked(jobPostingApi.deleteJobPosting).mockResolvedValue({ success: true });
    renderPage();
    await screen.findByText("토스");

    await user.click(screen.getByRole("button", { name: "당근 백엔드 엔지니어 삭제" }));
    const dialog = screen.getByRole("dialog", { name: "채용 공고 삭제" });
    expect(within(dialog).getByText(/지원 내역은 남습니다/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "취소" }));
    expect(jobPostingApi.deleteJobPosting).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "당근 백엔드 엔지니어 삭제" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "삭제" }));

    await waitFor(() => expect(vi.mocked(jobPostingApi.deleteJobPosting).mock.calls[0]?.[0]).toBe("p2"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("deadlineInfo", () => {
  it.each([
    [null, null],
    ["2026-11-29T00:00:00.000Z", { label: "D-Day", tone: "danger" }],
    ["2026-12-02T00:00:00.000Z", { label: "D-3", tone: "danger" }],
    ["2026-12-06T00:00:00.000Z", { label: "D-7", tone: "warning" }],
    ["2026-12-20T00:00:00.000Z", { label: "D-21", tone: "neutral" }],
    ["2026-11-28T00:00:00.000Z", { label: "마감", tone: "neutral" }],
  ])("%s → %o (오늘 2026-11-29)", (deadlineAt, expected) => {
    const result = deadlineInfo(deadlineAt, "2026-11-29");
    if (expected === null) expect(result).toBeNull();
    else expect(result).toMatchObject(expected);
  });
});
