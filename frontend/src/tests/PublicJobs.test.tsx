import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import PublicJobsPage from "../pages/PublicJobsPage";
import PublicJobDetailPage from "../pages/PublicJobDetailPage";
import { buildPublicJobSearchParams, getPublicJob, getPublicJobs, type PublicJobDetail, type PublicJobListItem } from "../api/publicJob";

vi.mock("../api/publicJob", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/publicJob")>()),
  getPublicJobs: vi.fn(),
  getPublicJob: vi.fn(),
}));

const SAMPLE_JOB: PublicJobListItem = {
  id: "job-1",
  companyName: "샘플소프트 A",
  position: "백엔드 개발자",
  region: "서울 강남구",
  employmentType: "FULL_TIME",
  careerMin: 1,
  careerMax: 3,
  techStacks: ["Java", "Spring"],
  deadlineAt: null,
  source: "SAMPLE",
  createdAt: "2026-12-01T00:00:00.000Z",
};

const DETAIL: PublicJobDetail = {
  ...SAMPLE_JOB,
  url: "https://example.com/jobs/1",
  content: "주문 API 개발\n코드 리뷰",
  sourceName: "샘플 데이터 (가상 회사)",
  sourceUpdatedAt: null,
  updatedAt: "2026-12-01T00:00:00.000Z",
};

const page = (data: PublicJobListItem[]) => ({ success: true as const, data, nextCursor: null });

function renderAt(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/jobs" element={<PublicJobsPage />} />
          <Route path="/jobs/:id" element={<PublicJobDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getPublicJobs).mockResolvedValue(page([SAMPLE_JOB]));
});

describe("공개 채용 공고 목록 (Phase 4)", () => {
  it("URL 의 검색 조건을 API 요청에 넣고, cursor 는 요청에만 쓴다", async () => {
    renderAt("/jobs?region=서울%20강남구&stack=Java&stack=Spring&closed=1");

    expect(await screen.findByText("백엔드 개발자")).toBeInTheDocument();
    const arg = vi.mocked(getPublicJobs).mock.calls[0]?.[0];
    expect(arg).toMatchObject({ region: "서울 강남구", stack: ["Java", "Spring"], closed: true, limit: 20 });
    expect(arg?.cursor).toBeUndefined();
  });

  it("샘플 공고에는 샘플 표시가 붙는다", async () => {
    renderAt("/jobs");
    const link = await screen.findByRole("link", { name: /백엔드 개발자/ });
    expect(within(link).getByText("샘플")).toBeInTheDocument();
    expect(link).toHaveAttribute("href", "/jobs/job-1");
  });

  it("아무 공고도 없고 필터도 없으면 기록 없음 문구를 보여 준다", async () => {
    vi.mocked(getPublicJobs).mockResolvedValue(page([]));
    renderAt("/jobs");

    expect(await screen.findByText("아직 등록된 공개 공고가 없습니다")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "필터 초기화" })).not.toBeInTheDocument();
  });

  it("필터를 걸어 결과가 없으면 '조건에 맞는 공고 없음'과 필터 초기화를 보여 주고, 초기화하면 조건을 비운다", async () => {
    const user = userEvent.setup();
    vi.mocked(getPublicJobs).mockResolvedValue(page([]));
    renderAt("/jobs?career=8%2B");

    expect(await screen.findByText("조건에 맞는 공고가 없습니다")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "필터 초기화" })[0]!);

    await waitFor(() => {
      const last = vi.mocked(getPublicJobs).mock.calls.at(-1)?.[0];
      expect(last?.career).toBeUndefined();
    });
  });

  it("첫 페이지 오류는 오류 화면을 보여 주고 다시 시도하면 다시 요청한다", async () => {
    const user = userEvent.setup();
    vi.mocked(getPublicJobs).mockRejectedValueOnce(new Error("network"));
    renderAt("/jobs");

    expect(await screen.findByText("데이터를 불러오지 못했습니다")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(await screen.findByText("백엔드 개발자")).toBeInTheDocument();
    expect(vi.mocked(getPublicJobs).mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("기술 스택 칩을 누르면 aria-pressed 가 바뀐다", async () => {
    const user = userEvent.setup();
    renderAt("/jobs");
    const chip = await screen.findByRole("button", { name: "React" });

    expect(chip).toHaveAttribute("aria-pressed", "false");
    await user.click(chip);
    expect(chip).toHaveAttribute("aria-pressed", "true");
  });
});

describe("공개 채용 공고 상세 (Phase 4)", () => {
  it("샘플 공고임을 알리고, 원문 링크는 새 탭에서 안전한 rel 로 연다", async () => {
    vi.mocked(getPublicJob).mockResolvedValue({ success: true, data: DETAIL });
    renderAt("/jobs/job-1");

    expect(await screen.findByRole("heading", { name: "백엔드 개발자" })).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent("샘플 데이터입니다");
    const external = screen.getByRole("link", { name: /원문 보기/ });
    expect(external).toHaveAttribute("href", "https://example.com/jobs/1");
    expect(external).toHaveAttribute("target", "_blank");
    expect(external).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("없거나 공개되지 않은 공고는 404 안내를 보여 준다", async () => {
    vi.mocked(getPublicJob).mockRejectedValue({ response: { status: 404 } });
    renderAt("/jobs/missing");

    expect(await screen.findByText("공고를 찾을 수 없습니다")).toBeInTheDocument();
  });
});

describe("buildPublicJobSearchParams", () => {
  it("기술 스택은 반복 파라미터로 만들고, 플래그는 1 로 쓴다", () => {
    const params = buildPublicJobSearchParams({ stack: ["Java", "React"], closed: true, deadlineSoon: false });
    expect(params.getAll("stack")).toEqual(["Java", "React"]);
    expect(params.get("closed")).toBe("1");
    expect(params.has("deadlineSoon")).toBe(false);
  });
});
