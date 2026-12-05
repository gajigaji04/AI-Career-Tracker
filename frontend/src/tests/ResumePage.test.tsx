import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import ResumePage from "../pages/ResumePage";
import { ToastProvider } from "../components/common/Toast";
import * as resumeApi from "../api/resume";
import * as jobPostingApi from "../api/jobPosting";
import type { Resume, ResumeAnalysis } from "../api/resume";

vi.mock("../api/resume");
vi.mock("../api/jobPosting");

const RESUMES: Resume[] = [
  { id: "r2", fileName: "이력서_최종.pdf", fileUrl: "https://signed/r2", version: 2, createdAt: "2026-11-20T00:00:00.000Z" },
  { id: "r1", fileName: "이력서.docx", fileUrl: "https://signed/r1", version: 1, createdAt: "2026-11-01T00:00:00.000Z" },
];

const analysis = (overrides: Partial<ResumeAnalysis>): ResumeAnalysis => ({
  id: "a1",
  resumeId: "r2",
  status: "COMPLETED",
  summary: "성과가 수치로 잘 드러난 이력서입니다.",
  strengths: ["주문 API 응답 시간 40% 단축 성과"],
  improvements: ["대용량 트래픽 경험 근거 부족"],
  suggestions: ["트래픽 규모(TPS)를 프로젝트 설명에 추가하세요."],
  errorMessage: null,
  jobPostingId: null,
  jobPosting: null,
  createdAt: "2026-11-30T05:00:00.000Z",
  completedAt: "2026-11-30T05:00:20.000Z",
  ...overrides,
});

const ok = <T,>(data: T) => ({ success: true as const, data, nextCursor: null });

const unprocessable = (message: string) =>
  new AxiosError("Unprocessable", "ERR_BAD_REQUEST", undefined, undefined, {
    status: 422,
    statusText: "Unprocessable Entity",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { success: false, message },
  });

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>
          <ResumePage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const panel = () => screen.getByRole("region", { name: "AI 이력서 분석" });

describe("ResumePage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(resumeApi.getResumes).mockResolvedValue(ok(RESUMES));
    vi.mocked(resumeApi.getResumeAnalyses).mockResolvedValue(ok([]));
    vi.mocked(jobPostingApi.getJobPostings).mockResolvedValue(
      ok([
        {
          id: "p1",
          companyName: "카카오",
          position: "백엔드 개발자",
          url: null,
          deadlineAt: null,
          createdAt: "2026-11-20T00:00:00.000Z",
          updatedAt: "2026-11-20T00:00:00.000Z",
          applicationId: null,
          latestAnalysis: null,
        },
      ]),
    );
  });

  it("이력서 목록 조회에 실패하면 다시 시도할 수 있다", async () => {
    const user = userEvent.setup();
    vi.mocked(resumeApi.getResumes).mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(ok(RESUMES));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "다시 시도" }));

    expect(await screen.findByText("이력서_최종.pdf")).toBeInTheDocument();
  });

  it("이력서가 없으면 빈 상태만 보이고 분석 패널은 없다", async () => {
    vi.mocked(resumeApi.getResumes).mockResolvedValue(ok([]));
    renderPage();

    expect(await screen.findByText("업로드된 이력서가 없습니다")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "AI 이력서 분석" })).not.toBeInTheDocument();
  });

  it("분석 패널은 최신 버전을 기본으로 고르고, 그 버전의 분석 기록을 불러온다", async () => {
    renderPage();

    expect(await within(await screen.findByRole("region", { name: "AI 이력서 분석" })).findByText(
      "이 버전은 아직 분석한 적이 없습니다",
    )).toBeInTheDocument();
    expect(within(panel()).getByLabelText("분석할 이력서")).toHaveValue("r2");
    expect(resumeApi.getResumeAnalyses).toHaveBeenCalledWith("r2", { limit: 20 });
  });

  it("완료된 분석은 총평·강점·보완점·추천 수정 사항을 보여 준다", async () => {
    vi.mocked(resumeApi.getResumeAnalyses).mockResolvedValue(
      ok([analysis({ jobPostingId: "p1", jobPosting: { id: "p1", companyName: "카카오", position: "백엔드 개발자" } })]),
    );
    renderPage();

    const region = await screen.findByRole("region", { name: "AI 이력서 분석" });
    expect(await within(region).findByText("성과가 수치로 잘 드러난 이력서입니다.")).toBeInTheDocument();
    expect(within(region).getByRole("region", { name: "강점" })).toHaveTextContent("주문 API 응답 시간 40% 단축 성과");
    expect(within(region).getByRole("region", { name: "보완이 필요한 부분" })).toHaveTextContent("대용량 트래픽");
    expect(within(region).getByRole("region", { name: "추천 수정 사항" })).toHaveTextContent("TPS");
    expect(within(region).getByText("카카오 · 백엔드 개발자 기준")).toBeInTheDocument();
  });

  it("실패한 분석은 저장된 사유를 보여 준다", async () => {
    vi.mocked(resumeApi.getResumeAnalyses).mockResolvedValue(
      ok([analysis({ status: "FAILED", summary: null, strengths: [], improvements: [], suggestions: [], errorMessage: "DOC(구 Word) 형식은 분석할 수 없습니다." })]),
    );
    renderPage();

    const region = await screen.findByRole("region", { name: "AI 이력서 분석" });
    expect(await within(region).findByRole("alert")).toHaveTextContent("DOC(구 Word) 형식은 분석할 수 없습니다.");
  });

  it("진행 중인 분석이 있으면 분석하기를 막는다", async () => {
    vi.mocked(resumeApi.getResumeAnalyses).mockResolvedValue(ok([analysis({ status: "PENDING", summary: null })]));
    renderPage();

    const region = await screen.findByRole("region", { name: "AI 이력서 분석" });
    expect(await within(region).findByText("분석이 진행 중입니다")).toBeInTheDocument();
    expect(within(region).getByRole("button", { name: "분석하기" })).toBeDisabled();
  });

  it("버전·기준 공고를 골라 분석하고, 끝나면 기록을 다시 불러온다", async () => {
    const user = userEvent.setup();
    vi.mocked(resumeApi.analyzeResume).mockResolvedValue(ok(analysis({ resumeId: "r1" })));
    renderPage();

    const region = await screen.findByRole("region", { name: "AI 이력서 분석" });
    await user.selectOptions(within(region).getByLabelText("분석할 이력서"), "r1");
    await waitFor(() => expect(within(region).getByRole("option", { name: "카카오 · 백엔드 개발자" })).toBeInTheDocument());
    await user.selectOptions(within(region).getByLabelText("기준 공고"), "p1");
    await user.click(within(region).getByRole("button", { name: "분석하기" }));

    await waitFor(() =>
      expect(resumeApi.analyzeResume).toHaveBeenCalledWith(
        { resumeId: "r1", jobPostingId: "p1" },
        expect.anything(),
      ),
    );
    expect(await screen.findByText("이력서 분석을 마쳤습니다.")).toBeInTheDocument();
    // 처음 조회 + 분석 후 다시 조회
    await waitFor(() =>
      expect(vi.mocked(resumeApi.getResumeAnalyses).mock.calls.filter(([id]) => id === "r1")).toHaveLength(2),
    );
  });

  it("공고를 고르지 않으면 일반 기준으로 분석한다", async () => {
    const user = userEvent.setup();
    vi.mocked(resumeApi.analyzeResume).mockResolvedValue(ok(analysis({})));
    renderPage();

    const region = await screen.findByRole("region", { name: "AI 이력서 분석" });
    await user.click(await within(region).findByRole("button", { name: "분석하기" }));

    await waitFor(() => expect(resumeApi.analyzeResume).toHaveBeenCalledWith({ resumeId: "r2" }, expect.anything()));
  });

  it("텍스트를 뽑을 수 없는 파일이면 서버 사유를 오류 토스트로 보여 준다", async () => {
    const user = userEvent.setup();
    vi.mocked(resumeApi.analyzeResume).mockRejectedValue(
      unprocessable("이력서에서 텍스트를 찾지 못했습니다. 스캔한 이미지 PDF 는 분석할 수 없으니 텍스트가 있는 PDF 또는 DOCX 로 올려 주세요."),
    );
    renderPage();

    const region = await screen.findByRole("region", { name: "AI 이력서 분석" });
    await user.click(await within(region).findByRole("button", { name: "분석하기" }));

    expect(await screen.findByText(/이력서에서 텍스트를 찾지 못했습니다/)).toBeInTheDocument();
  });

  it("업로드일은 한국 날짜로 보여 준다", async () => {
    renderPage();

    const row = (await screen.findByText("이력서_최종.pdf")).closest("tr")!;
    expect(within(row).getByText("2026년 11월 20일 (금)")).toBeInTheDocument();
  });

  it("업로드가 형식 오류로 거부되면 서버 메시지를 오류 토스트로 보여 준다", async () => {
    const user = userEvent.setup();
    vi.mocked(resumeApi.uploadResume).mockRejectedValue(
      new AxiosError("Bad Request", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 400,
        statusText: "Bad Request",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { success: false, message: "PDF, DOC, DOCX 파일만 업로드할 수 있습니다." },
      }),
    );
    const { container } = renderPage();
    await screen.findByText("이력서_최종.pdf");

    const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(input, new File(["x"], "이력서.pdf", { type: "application/pdf" }));

    expect(await screen.findByText("PDF, DOC, DOCX 파일만 업로드할 수 있습니다.")).toBeInTheDocument();
  });
});
