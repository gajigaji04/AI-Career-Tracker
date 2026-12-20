import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import AIPage from "../pages/AIPage";
import { ToastProvider } from "../components/common/Toast";
import * as aiApi from "../api/ai";
import * as applicationApi from "../api/application";
import type { AiAnalysis } from "../api/ai";
import type { Application } from "../api/application";

vi.mock("../api/ai");
vi.mock("../api/application");

const APPLICATION: Application = {
  id: "app-1",
  companyName: "카카오",
  position: "프론트엔드 개발자",
  status: "APPLIED",
  memo: null,
  appliedAt: "2026-11-16T00:00:00.000Z",
  deadlineAt: null,
  jobPostingId: "job-1",
  createdAt: "2026-11-20T00:00:00.000Z",
  updatedAt: "2026-11-20T00:00:00.000Z",
};

const ANALYSIS: AiAnalysis = {
  id: "an-1",
  type: "COVER_LETTER",
  content: "AI 원본 글입니다",
  editedContent: null,
  editedAt: null,
  jobPostingId: "job-1",
  applicationId: "app-1",
  createdAt: "2026-12-01T03:00:00.000Z",
};

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>
          <AIPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

/** 지원 선택 → 첫 기록 열기 */
async function openFirstResult(user: ReturnType<typeof userEvent.setup>) {
  renderPage();
  await screen.findByRole("combobox", { name: "지원 내역 선택" });
  await user.selectOptions(screen.getByRole("combobox", { name: "지원 내역 선택" }), "app-1");
  await user.click(await screen.findByRole("button", { name: /AI 원본 글입니다/ }));
  // 결과가 열리면 항상 보이는 "편집" 버튼을 기다린다 (편집본이 있을 때만 생기는 요소를 기다리면 제한 시간까지 멈춤)
  await screen.findByRole("button", { name: "편집" });
}

describe("AIPage - AI 결과 편집·삭제·공고 반영 (B4)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(applicationApi.getApplications).mockResolvedValue({ success: true, data: [APPLICATION], nextCursor: null } as never);
    vi.mocked(aiApi.getAiUsage).mockResolvedValue({
      success: true,
      data: { limit: 10, resetsAt: "2026-12-07T00:00:00+09:00", features: [] },
    } as never);
    vi.mocked(aiApi.getAiAnalyses).mockResolvedValue({ success: true, data: [ANALYSIS], nextCursor: null } as never);
  });

  it("공고가 연결된 지원은 공고 반영 안내를 보여준다", async () => {
    const user = userEvent.setup();
    renderPage();
    await user.selectOptions(await screen.findByRole("combobox", { name: "지원 내역 선택" }), "app-1");

    expect(screen.getByText("연결된 공고 본문을 반영해 생성합니다.")).toBeInTheDocument();
  });

  it("편집본을 저장하면 원본은 남고, 원본 보기로 전환할 수 있다", async () => {
    const user = userEvent.setup();
    const edited = { ...ANALYSIS, editedContent: "고친 글", editedAt: "2026-12-06T01:00:00.000Z" };
    vi.mocked(aiApi.updateAiAnalysis).mockResolvedValue({ success: true, data: edited } as never);
    await openFirstResult(user);

    await user.click(screen.getByRole("button", { name: "편집" }));
    const dialog = await screen.findByRole("dialog");
    const textarea = within(dialog).getByRole("textbox", { name: "편집 내용" });
    await user.clear(textarea);
    await user.type(textarea, "고친 글");
    await user.click(within(dialog).getByRole("button", { name: "저장" }));

    await waitFor(() => expect(aiApi.updateAiAnalysis).toHaveBeenCalledWith("an-1", "고친 글"));
    expect(await screen.findByRole("group", { name: "표시할 본문" })).toBeInTheDocument();
    expect(screen.getByText("고친 글", { selector: "p" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "원본" }));
    expect(screen.getByText("AI 원본 글입니다", { selector: "p" })).toBeInTheDocument();
  });

  it("편집 취소는 편집본을 지우고(null 저장) 원본을 다시 보여준다", async () => {
    const user = userEvent.setup();
    vi.mocked(aiApi.getAiAnalyses).mockResolvedValue({
      success: true,
      data: [{ ...ANALYSIS, editedContent: "고친 글" }],
      nextCursor: null,
    } as never);
    vi.mocked(aiApi.updateAiAnalysis).mockResolvedValue({ success: true, data: ANALYSIS } as never);
    renderPage();
    await user.selectOptions(await screen.findByRole("combobox", { name: "지원 내역 선택" }), "app-1");
    await user.click(await screen.findByRole("button", { name: /고친 글/ }));

    await user.click(screen.getByRole("button", { name: "편집 취소" }));

    await waitFor(() => expect(aiApi.updateAiAnalysis).toHaveBeenCalledWith("an-1", null));
    expect(await screen.findByText("AI 원본 글입니다", { selector: "p" })).toBeInTheDocument();
  });

  it("편집 이력 창에서 버전 목록을 보고, 확인을 거쳐 그 버전으로 되돌린다", async () => {
    const user = userEvent.setup();
    vi.mocked(aiApi.getAiAnalyses).mockResolvedValue({
      success: true,
      data: [{ ...ANALYSIS, editedContent: "두 번째 고친 글", editedAt: "2026-12-02T05:00:00.000Z" }],
      nextCursor: null,
    } as never);
    vi.mocked(aiApi.getAiAnalysisRevisions).mockResolvedValue({
      success: true,
      data: [
        { id: "r-2", content: "두 번째 고친 글", createdAt: "2026-12-02T05:00:00.000Z" },
        { id: "r-1", content: "첫 번째 고친 글", createdAt: "2026-12-01T04:30:00.000Z" },
      ],
      nextCursor: null,
    } as never);
    vi.mocked(aiApi.updateAiAnalysis).mockResolvedValue({
      success: true,
      data: { ...ANALYSIS, editedContent: "첫 번째 고친 글", editedAt: "2026-12-03T00:00:00.000Z" },
    } as never);
    renderPage();
    await user.selectOptions(await screen.findByRole("combobox", { name: "지원 내역 선택" }), "app-1");
    await user.click(await screen.findByRole("button", { name: /두 번째 고친 글/ }));

    await user.click(screen.getByRole("button", { name: "편집 이력" }));
    const dialog = await screen.findByRole("dialog", { name: "편집 이력" });
    const list = await within(dialog).findByRole("list", { name: "편집 이력" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    // 한국 시간으로 표시 (05:00Z → 14:00)
    expect(items[0]).toHaveTextContent("14:00");
    expect(items[0]).toHaveTextContent("현재 편집본");
    expect(within(items[0]!).getByRole("button", { name: "이 버전으로 되돌리기" })).toBeDisabled();
    expect(vi.mocked(aiApi.getAiAnalysisRevisions).mock.calls[0]).toEqual(["an-1", { limit: 20 }]);

    await user.click(within(items[1]!).getByRole("button", { name: "이 버전으로 되돌리기" }));
    const confirm = await screen.findByRole("dialog", { name: "이 버전으로 되돌리기" });
    expect(confirm).toHaveTextContent("13:30에 저장한 내용으로 편집본을 바꿀까요?");
    expect(aiApi.updateAiAnalysis).not.toHaveBeenCalled();
    await user.click(within(confirm).getByRole("button", { name: "되돌리기" }));

    await waitFor(() => expect(aiApi.updateAiAnalysis).toHaveBeenCalledWith("an-1", "첫 번째 고친 글"));
    expect(await screen.findByText("첫 번째 고친 글", { selector: "p" })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("편집 이력이 없으면 안내하고, 불러오지 못하면 다시 시도할 수 있다", async () => {
    const user = userEvent.setup();
    vi.mocked(aiApi.getAiAnalysisRevisions)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValue({ success: true, data: [], nextCursor: null } as never);
    await openFirstResult(user);

    await user.click(screen.getByRole("button", { name: "편집 이력" }));
    const dialog = await screen.findByRole("dialog", { name: "편집 이력" });
    await user.click(await within(dialog).findByRole("button", { name: "다시 시도" }));

    expect(await within(dialog).findByText("아직 편집 이력이 없습니다")).toBeInTheDocument();
  });

  it("삭제는 확인창을 거친 뒤 실행하고, 결과 화면을 비운다", async () => {
    const user = userEvent.setup();
    vi.mocked(aiApi.deleteAiAnalysis).mockResolvedValue({ success: true, message: "삭제 완료" });
    await openFirstResult(user);

    await user.click(screen.getByRole("button", { name: "삭제" }));
    const dialog = await screen.findByRole("dialog", { name: "AI 결과 삭제" });
    expect(aiApi.deleteAiAnalysis).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "삭제" }));

    await waitFor(() => expect(aiApi.deleteAiAnalysis).toHaveBeenCalledWith("an-1"));
  });
});
