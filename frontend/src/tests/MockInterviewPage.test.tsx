import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import MockInterviewPage from "../pages/MockInterviewPage";
import { ToastProvider } from "../components/common/Toast";
import * as aiApi from "../api/ai";
import * as applicationApi from "../api/application";
import type { MockInterviewSession } from "../api/ai";
import type { Application } from "../api/application";

vi.mock("../api/ai");
vi.mock("../api/application");

const APPLICATION: Application = {
  id: "app-1",
  companyName: "카카오",
  position: "백엔드 개발자",
  status: "APPLIED",
  memo: null,
  appliedAt: "2026-11-16T00:00:00.000Z",
  deadlineAt: null,
  jobPostingId: null,
  createdAt: "2026-11-20T00:00:00.000Z",
  updatedAt: "2026-11-20T00:00:00.000Z",
};

const turn = (
  seq: number,
  question: string,
  answer: string | null = null,
  feedback: string | null = null,
  score: number | null = null,
) => ({
  id: `t-${seq}`,
  seq,
  question,
  answer,
  feedback,
  score,
  createdAt: "2026-12-06T03:00:00.000Z",
});

const session = (
  turns: ReturnType<typeof turn>[],
  status: "IN_PROGRESS" | "COMPLETED" = "IN_PROGRESS",
  score: number | null = null,
): MockInterviewSession => ({
  id: "s-1",
  status,
  score,
  userId: "user-1",
  applicationId: "app-1",
  turns,
  createdAt: "2026-12-06T03:00:00.000Z",
  updatedAt: "2026-12-06T03:00:00.000Z",
});

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>
          <MockInterviewPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

async function selectApp(user: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole("combobox", { name: "지원 내역 선택" });
  await user.selectOptions(screen.getByRole("combobox", { name: "지원 내역 선택" }), "app-1");
}

describe("MockInterviewPage (B6)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(applicationApi.getApplications).mockResolvedValue({ success: true, data: [APPLICATION], nextCursor: null } as never);
    vi.mocked(aiApi.getMockInterviews).mockResolvedValue({ success: true, data: [], nextCursor: null } as never);
    vi.mocked(aiApi.getAiUsage).mockResolvedValue({
      success: true,
      data: { limit: 10, resetsAt: "2026-12-07T00:00:00+09:00", features: [{ feature: "MOCK_INTERVIEW", used: 0, remaining: 10 }] },
    } as never);
  });

  it("지난 세션 목록을 limit 과 함께 받고, 진행 중인 세션을 열어 이어서 답할 수 있다", async () => {
    vi.mocked(aiApi.getMockInterviews).mockResolvedValue({
      success: true,
      data: [
        {
          id: "s-1",
          status: "IN_PROGRESS",
          score: null,
          applicationId: "app-1",
          application: { companyName: "카카오", position: "백엔드 개발자" },
          questionCount: 2,
          createdAt: "2026-12-06T03:00:00.000Z",
          updatedAt: "2026-12-06T03:00:00.000Z",
        },
      ],
      nextCursor: null,
    } as never);
    vi.mocked(aiApi.getMockInterview).mockResolvedValue({
      success: true,
      data: session([turn(1, "자기소개 해주세요.", "저는...", "좋아요."), turn(2, "가장 어려웠던 장애는?")]),
    } as never);
    const user = userEvent.setup();
    renderPage();

    const list = await screen.findByRole("list", { name: "지난 모의 면접 목록" });
    expect(list).toHaveTextContent("카카오 · 백엔드 개발자");
    expect(list).toHaveTextContent("진행 중");
    expect(list).toHaveTextContent("질문 2/5");
    expect(vi.mocked(aiApi.getMockInterviews).mock.calls[0]![0]).toEqual({ limit: 20 });

    await user.click(screen.getByRole("button", { name: "이어하기" }));

    expect(await screen.findByText("가장 어려웠던 장애는?")).toBeInTheDocument();
    expect(vi.mocked(aiApi.getMockInterview)).toHaveBeenCalledWith("s-1");
    expect(screen.getByRole("combobox", { name: "지원 내역 선택" })).toHaveValue("app-1");
    expect(screen.getByLabelText("답변")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "보는 중" })).toBeDisabled();
  });

  it("세션 목록이 비어 있으면 안내하고, 목록 조회가 실패하면 다시 시도할 수 있다", async () => {
    vi.mocked(aiApi.getMockInterviews).mockRejectedValueOnce(new Error("network"));
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "다시 시도" }));

    expect(await screen.findByText("아직 진행한 모의 면접이 없습니다")).toBeInTheDocument();
  });

  it("지원 내역이 없으면 지원 현황으로 안내한다", async () => {
    vi.mocked(applicationApi.getApplications).mockResolvedValue({ success: true, data: [], nextCursor: null } as never);
    renderPage();

    expect(await screen.findByText("지원 내역이 필요합니다")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /지원 현황으로 이동/ })).toBeInTheDocument();
  });

  it("지원 내역을 고르기 전에는 면접을 시작할 수 없다", async () => {
    renderPage();
    await screen.findByRole("combobox", { name: "지원 내역 선택" });

    expect(screen.getByRole("button", { name: "면접 시작" })).toBeDisabled();
  });

  it("시작하면 첫 질문을 보여주고, 답변을 보내면 피드백과 다음 질문을 붙인다", async () => {
    const user = userEvent.setup();
    vi.mocked(aiApi.startMockInterview).mockResolvedValue({ success: true, data: session([turn(1, "자기소개 해주세요.")]) } as never);
    vi.mocked(aiApi.answerMockInterview).mockResolvedValue({
      success: true,
      data: session([turn(1, "자기소개 해주세요.", "백엔드 개발자입니다.", "구체적입니다."), turn(2, "프로젝트 경험은요?")]),
    } as never);
    renderPage();
    await selectApp(user);

    await user.click(screen.getByRole("button", { name: "면접 시작" }));
    expect(await screen.findByText("자기소개 해주세요.")).toBeInTheDocument();
    expect(aiApi.startMockInterview).toHaveBeenCalledWith("app-1");

    await user.type(screen.getByRole("textbox", { name: "답변" }), "백엔드 개발자입니다.");
    await user.click(screen.getByRole("button", { name: "답변 제출" }));

    expect(await screen.findByText("구체적입니다.")).toBeInTheDocument();
    expect(screen.getByText("프로젝트 경험은요?")).toBeInTheDocument();
    expect(aiApi.answerMockInterview).toHaveBeenCalledWith("s-1", "백엔드 개발자입니다.");
  });

  it("마지막 질문에 답하면 세션이 끝났다고 보여주고 새 면접을 시작할 수 있다", async () => {
    const user = userEvent.setup();
    vi.mocked(aiApi.startMockInterview).mockResolvedValue({ success: true, data: session([turn(1, "마지막 질문")]) } as never);
    vi.mocked(aiApi.answerMockInterview).mockResolvedValue({
      success: true,
      data: session([turn(1, "마지막 질문", "답변", "잘했습니다.")], "COMPLETED"),
    } as never);
    renderPage();
    await selectApp(user);
    await user.click(screen.getByRole("button", { name: "면접 시작" }));
    await user.type(await screen.findByRole("textbox", { name: "답변" }), "답변");
    await user.click(screen.getByRole("button", { name: "답변 제출" }));

    expect(await screen.findByText("모의 면접이 끝났습니다. (질문 1개)")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "답변" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "새 모의 면접" }));
    expect(screen.getByRole("button", { name: "면접 시작" })).toBeInTheDocument();
  });

  it("답변마다 점수 배지를, 끝난 세션은 종합 점수를 보여 준다 (점수 없는 예전 답변은 배지 없음)", async () => {
    const user = userEvent.setup();
    vi.mocked(aiApi.startMockInterview).mockResolvedValue({ success: true, data: session([turn(1, "질문 하나")]) } as never);
    vi.mocked(aiApi.answerMockInterview).mockResolvedValue({
      success: true,
      data: session(
        [turn(1, "질문 하나", "답변", "예전 피드백"), turn(2, "질문 둘", "답변", "구체적입니다.", 84)],
        "COMPLETED",
        84,
      ),
    } as never);
    renderPage();
    await selectApp(user);
    await user.click(screen.getByRole("button", { name: "면접 시작" }));
    await user.type(await screen.findByRole("textbox", { name: "답변" }), "답변");
    await user.click(screen.getByRole("button", { name: "답변 제출" }));

    expect(await screen.findByText("질문 2 점수")).toBeInTheDocument();
    expect(screen.queryByText("질문 1 점수")).not.toBeInTheDocument();
    expect(screen.getByText("모의 면접이 끝났습니다. (질문 2개)", { exact: false })).toHaveTextContent("모의 면접이 끝났습니다. (질문 2개) 종합 점수 84점");
    expect(screen.getAllByText("84점")).toHaveLength(2);
  });

  it("지난 모의 면접 목록에 끝난 세션의 종합 점수를 보여 준다", async () => {
    vi.mocked(aiApi.getMockInterviews).mockResolvedValue({
      success: true,
      data: [
        {
          id: "s-2",
          status: "COMPLETED",
          score: 55,
          applicationId: "app-1",
          application: { companyName: "카카오", position: "백엔드 개발자" },
          questionCount: 5,
          createdAt: "2026-12-06T03:00:00.000Z",
          updatedAt: "2026-12-06T03:00:00.000Z",
        },
      ],
      nextCursor: null,
    } as never);
    renderPage();

    const list = await screen.findByRole("list", { name: "지난 모의 면접 목록" });
    expect(list).toHaveTextContent("종합 점수 55점");
  });

  it("답변 저장이 실패하면 입력한 답변을 지우지 않는다", async () => {
    const user = userEvent.setup();
    vi.mocked(aiApi.startMockInterview).mockResolvedValue({ success: true, data: session([turn(1, "질문 하나")]) } as never);
    vi.mocked(aiApi.answerMockInterview).mockRejectedValue(
      Object.assign(new Error("network"), { isAxiosError: true, response: { status: 502, data: { message: "AI 응답 생성에 실패했습니다." } } }),
    );
    renderPage();
    await selectApp(user);
    await user.click(screen.getByRole("button", { name: "면접 시작" }));
    const textbox = await screen.findByRole("textbox", { name: "답변" });
    await user.type(textbox, "내 답변 내용");
    await user.click(screen.getByRole("button", { name: "답변 제출" }));

    await waitFor(() => expect(aiApi.answerMockInterview).toHaveBeenCalled());
    expect(screen.getByRole("textbox", { name: "답변" })).toHaveValue("내 답변 내용");
  });
});
