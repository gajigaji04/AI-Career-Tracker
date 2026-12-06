import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor, renderHook, act } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import ResumePage from "../pages/ResumePage";
import AIPage from "../pages/AIPage";
import { ToastProvider } from "../components/common/Toast";
import { useResumes, useResumeAnalyses } from "../hooks/useResume";
import { LIST_PAGE_SIZE, flattenPages } from "../hooks/useCursorList";
import * as resumeApi from "../api/resume";
import * as aiApi from "../api/ai";
import * as applicationApi from "../api/application";
import * as jobPostingApi from "../api/jobPosting";
import type { Resume, ResumeAnalysis } from "../api/resume";
import type { AiAnalysis } from "../api/ai";
import type { Application } from "../api/application";

vi.mock("../api/resume");
vi.mock("../api/ai");
vi.mock("../api/application");
vi.mock("../api/jobPosting");

// ─── 공통 더미 데이터 ─────────────────────────────────────────────────────────
const createClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } });

const wrapperWith = (client: QueryClient) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };

const resume = (id: string, version: number): Resume => ({
  id,
  fileName: `이력서${version}.pdf`,
  fileUrl: `https://signed/${id}`,
  version,
  createdAt: "2026-11-20T00:00:00.000Z",
});

const analysis = (id: string, overrides: Partial<ResumeAnalysis> = {}): ResumeAnalysis => ({
  id,
  resumeId: "r2",
  status: "COMPLETED",
  summary: `요약 ${id}`,
  strengths: [],
  improvements: [],
  suggestions: [],
  errorMessage: null,
  jobPostingId: null,
  jobPosting: null,
  createdAt: "2026-11-30T05:00:00.000Z",
  completedAt: "2026-11-30T05:00:20.000Z",
  ...overrides,
});

const generated = (id: string, content: string): AiAnalysis => ({
  id,
  type: "COVER_LETTER",
  content,
  applicationId: "a1",
  editedContent: null,
  editedAt: null,
  jobPostingId: null,
  createdAt: "2026-11-30T05:00:00.000Z",
});

const application = (id: string) =>
  ({
    id,
    companyName: `회사${id}`,
    position: "백엔드",
    status: "APPLIED",
    memo: null,
    appliedAt: "2026-11-01",
    deadlineAt: null,
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
  }) as Application;

const page = <T,>(data: T[], nextCursor: string | null) => ({ success: true as const, data, nextCursor });

const never = () => new Promise<never>(() => {});

function renderResumePage() {
  return render(
    <QueryClientProvider client={createClient()}>
      <ToastProvider>
        <MemoryRouter>
          <ResumePage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

function renderAiPage() {
  return render(
    <QueryClientProvider client={createClient()}>
      <ToastProvider>
        <MemoryRouter>
          <AIPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(jobPostingApi.getJobPostings).mockResolvedValue(page([], null) as never);
  vi.mocked(resumeApi.getResumeAnalyses).mockResolvedValue(page([], null));
});

// ─── 훅 계약 ─────────────────────────────────────────────────────────────────
describe("cursor 목록 훅 (B1-3)", () => {
  it("이력서 목록: 첫 페이지는 limit 만, 다음 페이지는 nextCursor 를 넘기고 같은 id 는 한 번만 보인다", async () => {
    vi.mocked(resumeApi.getResumes)
      .mockResolvedValueOnce(page([resume("r3", 3), resume("r2", 2)], "c1"))
      .mockResolvedValueOnce(page([resume("r2", 2), resume("r1", 1)], null));

    const { result } = renderHook(() => useResumes(), { wrapper: wrapperWith(createClient()) });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(resumeApi.getResumes).mock.calls[0]).toEqual([{ limit: LIST_PAGE_SIZE }]);
    expect(result.current.hasNextPage).toBe(true);

    await act(() => result.current.fetchNextPage());

    expect(vi.mocked(resumeApi.getResumes).mock.calls[1]).toEqual([{ limit: LIST_PAGE_SIZE, cursor: "c1" }]);
    await waitFor(() =>
      expect(flattenPages(result.current.data).map((r) => r.id)).toEqual(["r3", "r2", "r1"]),
    );
    expect(result.current.hasNextPage).toBe(false);
  });

  it("이력서 분석: resumeId 가 없으면 요청하지 않고, 있으면 limit 을 명시해서 요청한다", async () => {
    vi.mocked(resumeApi.getResumeAnalyses).mockResolvedValue(page([], null));

    const { result, rerender } = renderHook(({ id }) => useResumeAnalyses(id), {
      wrapper: wrapperWith(createClient()),
      initialProps: { id: undefined as string | undefined },
    });

    expect(result.current.fetchStatus).toBe("idle");
    expect(resumeApi.getResumeAnalyses).not.toHaveBeenCalled();

    rerender({ id: "r1" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(resumeApi.getResumeAnalyses).mock.calls[0]).toEqual(["r1", { limit: LIST_PAGE_SIZE }]);
  });

  it("flattenPages: 같은 id 가 여러 페이지에 있으면 처음 것만 남긴다", () => {
    const data = {
      pages: [page([resume("a", 1), resume("b", 2)], "c"), page([resume("b", 2), resume("c", 3)], null)],
    };
    expect(flattenPages(data).map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(flattenPages(undefined)).toEqual([]);
  });
});

// ─── 이력서 화면 ─────────────────────────────────────────────────────────────
describe("ResumePage 목록 페이지네이션", () => {
  it("더 보기로 다음 페이지를 이어 붙이고, 마지막 페이지에서는 버튼을 숨긴다", async () => {
    vi.mocked(resumeApi.getResumes)
      .mockResolvedValueOnce(page([resume("r3", 3), resume("r2", 2)], "c1"))
      .mockResolvedValueOnce(page([resume("r1", 1)], null));

    renderResumePage();

    expect(await screen.findByText("이력서3.pdf")).toBeInTheDocument();
    expect(screen.getByText("총 2개 버전 이상")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "더 보기" }));

    expect(await screen.findByText("이력서1.pdf")).toBeInTheDocument();
    expect(vi.mocked(resumeApi.getResumes).mock.calls[1]).toEqual([{ limit: LIST_PAGE_SIZE, cursor: "c1" }]);
    expect(screen.getByText("총 3개 버전")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "더 보기" })).not.toBeInTheDocument();
  });

  it("다음 페이지 요청이 실패하면 받은 목록은 남기고, 다시 시도로 이어 받는다", async () => {
    vi.mocked(resumeApi.getResumes)
      .mockResolvedValueOnce(page([resume("r3", 3), resume("r2", 2)], "c1"))
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(page([resume("r1", 1)], null));

    renderResumePage();
    expect(await screen.findByText("이력서3.pdf")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "더 보기" }));

    expect(await screen.findByText("다음 목록을 불러오지 못했습니다.")).toBeInTheDocument();
    expect(screen.getByText("이력서3.pdf")).toBeInTheDocument();
    expect(screen.queryByText("데이터를 불러오지 못했습니다")).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(await screen.findByText("이력서1.pdf")).toBeInTheDocument();
    expect(screen.getByText("이력서3.pdf")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "더 보기" })).not.toBeInTheDocument();
  });

  it("첫 페이지 오류는 화면 오류 상태로 보여 주고 다시 시도할 수 있다", async () => {
    vi.mocked(resumeApi.getResumes)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(page([resume("r1", 1)], null));

    renderResumePage();

    expect(await screen.findByText("데이터를 불러오지 못했습니다")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(await screen.findByText("이력서1.pdf")).toBeInTheDocument();
  });

  it("이력서가 없으면 빈 목록 안내를 보여 준다", async () => {
    vi.mocked(resumeApi.getResumes).mockResolvedValue(page([], null));

    renderResumePage();

    expect(await screen.findByText("업로드된 이력서가 없습니다")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "더 보기" })).not.toBeInTheDocument();
  });
});

// ─── 이력서 분석 기록 ─────────────────────────────────────────────────────────
describe("AI 이력서 분석 기록 페이지네이션", () => {
  it("분석 기록은 더 보기로 이어 받고, 마지막 페이지에서 버튼을 숨긴다", async () => {
    vi.mocked(resumeApi.getResumes).mockResolvedValue(page([resume("r2", 2)], null));
    vi.mocked(resumeApi.getResumeAnalyses)
      .mockResolvedValueOnce(page([analysis("a3"), analysis("a2")], "ac1"))
      .mockResolvedValueOnce(page([analysis("a1")], null));

    renderResumePage();

    const panel = await screen.findByRole("region", { name: "AI 이력서 분석" });
    await userEvent.click(await within(panel).findByRole("button", { name: "더 보기" }));

    expect(vi.mocked(resumeApi.getResumeAnalyses).mock.calls[1]).toEqual(["r2", { limit: LIST_PAGE_SIZE, cursor: "ac1" }]);
    const history = await within(panel).findByRole("region", { name: "분석 기록" });
    await waitFor(() => expect(within(history).getAllByRole("button")).toHaveLength(3));
    expect(within(panel).queryByRole("button", { name: "더 보기" })).not.toBeInTheDocument();
  });

  it("이력서를 바꾸는 동안 이전 이력서의 분석 기록을 보여 주지 않는다", async () => {
    vi.mocked(resumeApi.getResumes).mockResolvedValue(page([resume("r2", 2), resume("r1", 1)], null));
    vi.mocked(resumeApi.getResumeAnalyses).mockImplementation(((resumeId: string) =>
      resumeId === "r2" ? Promise.resolve(page([analysis("a-r2")], null)) : never()) as never);

    renderResumePage();

    expect(await screen.findByText("요약 a-r2")).toBeInTheDocument();

    await userEvent.selectOptions(within(screen.getByRole("region", { name: "AI 이력서 분석" })).getByLabelText("분석할 이력서"), "r1");

    await waitFor(() => expect(screen.queryByText("요약 a-r2")).not.toBeInTheDocument());
    expect(screen.getByText("불러오는 중...")).toBeInTheDocument();
  });
});

// ─── AI 생성 기록 (지원별) ─────────────────────────────────────────────────────
describe("AIPage 생성 기록 페이지네이션", () => {
  beforeEach(() => {
    vi.mocked(applicationApi.getApplications).mockResolvedValue(page([application("a1"), application("a2")], null) as never);
    vi.mocked(aiApi.getAiUsage).mockResolvedValue({
      success: true,
      data: { limit: 10, resetsAt: "2026-12-07T00:00:00+09:00", features: [] },
    });
  });

  it("지원을 고르면 기록을 더 보기로 이어 받고, 다른 지원으로 바꾸면 이전 기록을 보여 주지 않는다", async () => {
    vi.mocked(aiApi.getAiAnalyses).mockImplementation(((appId: string, query?: { cursor?: string }) => {
      if (appId === "a1") {
        return Promise.resolve(
          query?.cursor
            ? page([generated("g0", "자소서 a1-0")], null)
            : page([generated("g1", "자소서 a1-1")], "gc1"),
        );
      }
      return never();
    }) as never);

    renderAiPage();

    await userEvent.selectOptions(await screen.findByRole("combobox", { name: "지원 내역 선택" }), "a1");
    expect(await screen.findByText("자소서 a1-1")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "더 보기" }));
    expect(await screen.findByText("자소서 a1-0")).toBeInTheDocument();
    expect(vi.mocked(aiApi.getAiAnalyses).mock.calls[1]).toEqual(["a1", { limit: LIST_PAGE_SIZE, cursor: "gc1" }]);

    await userEvent.selectOptions(screen.getByRole("combobox", { name: "지원 내역 선택" }), "a2");

    await waitFor(() => expect(screen.queryByText("자소서 a1-0")).not.toBeInTheDocument());
    expect(screen.queryByText("자소서 a1-1")).not.toBeInTheDocument();
  });

  it("기록 첫 페이지 오류는 안내와 다시 시도 버튼을 보여 준다", async () => {
    vi.mocked(aiApi.getAiAnalyses)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(page([generated("g1", "자소서 복구됨")], null));

    renderAiPage();

    await userEvent.selectOptions(await screen.findByRole("combobox", { name: "지원 내역 선택" }), "a1");
    expect(await screen.findByText("생성 기록을 불러오지 못했습니다.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByText("자소서 복구됨")).toBeInTheDocument();
  });
});
