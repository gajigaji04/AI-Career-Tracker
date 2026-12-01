import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import ApplicationDetailPage from "../pages/ApplicationDetailPage";
import { ToastProvider } from "../components/common/Toast";
import * as applicationApi from "../api/application";
import type { Application, Interview, StatusHistory } from "../api/application";

vi.mock("../api/application");

// 지금 = 2026-12-02 12:00 (한국 시간)
const NOW = new Date("2026-12-02T03:00:00.000Z");

const APPLICATION: Application = {
  id: "a1",
  companyName: "네오테크",
  position: "프론트엔드 개발자",
  status: "INTERVIEW",
  memo: "추천 전형",
  appliedAt: "2026-11-16T00:00:00.000Z",
  deadlineAt: "2026-11-20T00:00:00.000Z",
  jobPostingId: null,
  createdAt: "2026-11-16T00:00:00.000Z",
  updatedAt: "2026-11-25T00:00:00.000Z",
};

const HISTORY: StatusHistory[] = [
  { id: "h1", applicationId: "a1", fromStatus: null, toStatus: "APPLIED", memo: null, changedAt: "2026-11-16T00:00:00.000Z" },
  { id: "h2", applicationId: "a1", fromStatus: "APPLIED", toStatus: "INTERVIEW", memo: "1차 면접 안내", changedAt: "2026-11-25T01:30:00.000Z" },
];

const interview = (overrides: Partial<Interview>): Interview => ({
  id: "i1",
  applicationId: "a1",
  round: 1,
  type: "ONLINE",
  scheduledAt: "2026-11-28T05:00:00.000Z",
  location: null,
  memo: null,
  createdAt: "2026-11-25T00:00:00.000Z",
  updatedAt: "2026-11-25T00:00:00.000Z",
  ...overrides,
});

const INTERVIEWS: Interview[] = [
  interview({ id: "i1", round: 1, type: "ONLINE", scheduledAt: "2026-11-28T05:00:00.000Z" }),
  interview({ id: "i2", round: 2, type: "OFFLINE", scheduledAt: "2026-12-05T01:00:00.000Z", location: "판교 오피스", memo: "포트폴리오 지참" }),
];

const ok = <T,>(data: T) => ({ success: true as const, data });

const notFound = () =>
  new AxiosError("Not Found", "ERR_BAD_REQUEST", undefined, undefined, {
    status: 404,
    statusText: "Not Found",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { success: false, message: "지원 내역을 찾을 수 없습니다." },
  });

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={["/app/applications/a1"]}>
          <Routes>
            <Route path="/app/applications/:id" element={<ApplicationDetailPage />} />
            <Route path="/app/applications" element={<p>지원 현황 화면</p>} />
            <Route path="/app/job-postings/:id" element={<p>공고 상세 화면</p>} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe("ApplicationDetailPage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(NOW);
    vi.mocked(applicationApi.getApplication).mockResolvedValue(ok(APPLICATION));
    vi.mocked(applicationApi.getStatusHistory).mockResolvedValue(ok(HISTORY));
    vi.mocked(applicationApi.getInterviews).mockResolvedValue(ok(INTERVIEWS));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("지원 정보·단계 변경 기록·면접 일정을 한국 시간으로 보여 준다", async () => {
    renderPage();

    expect(await screen.findByRole("heading", { name: "네오테크 · 프론트엔드 개발자" })).toBeInTheDocument();
    expect(screen.getByText("추천 전형")).toBeInTheDocument();

    // 기록: 시작 → 변경 (메모·한국 시각)
    const timeline = await screen.findByText("1차 면접 안내");
    expect(timeline).toBeInTheDocument();
    expect(screen.getByText("시작")).toBeInTheDocument();
    expect(screen.getByText("2026년 11월 25일 (수) 10:30")).toBeInTheDocument();

    // 면접: 차수·유형·장소·메모, 지난 일정 표시
    expect(await screen.findByText("1차 면접")).toBeInTheDocument();
    expect(screen.getByText("2차 면접")).toBeInTheDocument();
    expect(screen.getByText("대면")).toBeInTheDocument();
    expect(screen.getByText("판교 오피스")).toBeInTheDocument();
    expect(screen.getByText("포트폴리오 지참")).toBeInTheDocument();
    expect(screen.getByText("2026년 12월 5일 (토) 10:00")).toBeInTheDocument();
    expect(screen.getAllByText("지난 일정")).toHaveLength(1);
  });

  it("면접 일정이 없으면 빈 상태를 보여 준다", async () => {
    vi.mocked(applicationApi.getInterviews).mockResolvedValue(ok([]));
    renderPage();

    expect(await screen.findByText("등록된 면접 일정이 없습니다")).toBeInTheDocument();
  });

  it("면접 일정 조회에 실패하면 다시 시도할 수 있다", async () => {
    const user = userEvent.setup();
    vi.mocked(applicationApi.getInterviews)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(ok(INTERVIEWS));
    renderPage();

    expect(await screen.findByText("면접 일정을 불러오지 못했습니다.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "다시 시도" }));

    expect(await screen.findByText("1차 면접")).toBeInTheDocument();
  });

  it("없거나 남의 지원 내역이면 찾을 수 없다고 안내한다", async () => {
    vi.mocked(applicationApi.getApplication).mockRejectedValue(notFound());
    renderPage();

    expect(await screen.findByText("지원 내역을 찾을 수 없습니다")).toBeInTheDocument();
  });

  it("면접 추가: 다음 차수를 미리 채우고, 한국 시각에 시간대를 붙여 보낸다", async () => {
    const user = userEvent.setup();
    vi.mocked(applicationApi.createInterview).mockResolvedValue(ok(interview({ id: "i3", round: 3 })));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "면접 추가" }));
    const dialog = screen.getByRole("dialog", { name: "면접 일정 추가" });
    expect(within(dialog).getByLabelText("면접 차수")).toHaveValue(3);

    await user.selectOptions(within(dialog).getByLabelText("면접 유형"), "PHONE");
    await user.type(within(dialog).getByLabelText("면접 일시"), "2026-12-12T15:00");
    await user.type(within(dialog).getByLabelText(/장소/), "전화");
    await user.click(within(dialog).getByRole("button", { name: "추가" }));

    await waitFor(() =>
      expect(applicationApi.createInterview).toHaveBeenCalledWith("a1", {
        round: 3,
        type: "PHONE",
        scheduledAt: "2026-12-12T15:00:00+09:00",
        location: "전화",
        memo: null,
      }),
    );
    expect(await screen.findByText("면접 일정을 추가했습니다.")).toBeInTheDocument();
  });

  it("면접 추가: 일시를 비우면 요청하지 않고 안내한다", async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole("button", { name: "면접 추가" }));
    const dialog = screen.getByRole("dialog", { name: "면접 일정 추가" });
    await user.click(within(dialog).getByRole("button", { name: "추가" }));

    expect(await within(dialog).findByText("면접 일시를 입력해주세요.")).toBeInTheDocument();
    expect(applicationApi.createInterview).not.toHaveBeenCalled();
  });

  it("면접 수정: 저장된 값을 채우고, 지운 장소는 null 로 보낸다", async () => {
    const user = userEvent.setup();
    vi.mocked(applicationApi.updateInterview).mockResolvedValue(ok(INTERVIEWS[1]!));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "2차 면접 수정" }));
    const dialog = screen.getByRole("dialog", { name: "면접 일정 수정" });
    expect(within(dialog).getByLabelText("면접 일시")).toHaveValue("2026-12-05T10:00");

    await user.clear(within(dialog).getByLabelText(/장소/));
    await user.click(within(dialog).getByRole("button", { name: "저장" }));

    await waitFor(() =>
      expect(applicationApi.updateInterview).toHaveBeenCalledWith("a1", "i2", {
        round: 2,
        type: "OFFLINE",
        scheduledAt: "2026-12-05T10:00:00+09:00",
        location: null,
        memo: "포트폴리오 지참",
      }),
    );
  });

  it("면접 삭제는 확인창에서 한 번 더 확인한다", async () => {
    const user = userEvent.setup();
    vi.mocked(applicationApi.deleteInterview).mockResolvedValue({ success: true, message: "삭제 완료" });
    renderPage();

    await user.click(await screen.findByRole("button", { name: "1차 면접 삭제" }));
    expect(applicationApi.deleteInterview).not.toHaveBeenCalled();

    const dialog = screen.getByRole("dialog", { name: "면접 일정 삭제" });
    await user.click(within(dialog).getByRole("button", { name: "삭제" }));

    await waitFor(() => expect(applicationApi.deleteInterview).toHaveBeenCalledWith("a1", "i1"));
  });

  it("지원 내역 수정에서 단계를 바꾸면 단계 메모와 함께 보내고 기록을 다시 불러온다", async () => {
    const user = userEvent.setup();
    vi.mocked(applicationApi.updateApplication).mockResolvedValue(ok({ ...APPLICATION, status: "FINAL_PASS" }));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "수정" }));
    const dialog = screen.getByRole("dialog", { name: "지원 내역 수정" });
    await user.selectOptions(within(dialog).getByLabelText("전형 단계"), "FINAL_PASS");
    await user.type(within(dialog).getByLabelText(/단계 변경 메모/), "최종 합격 연락");
    await user.click(within(dialog).getByRole("button", { name: "저장" }));

    await waitFor(() =>
      expect(applicationApi.updateApplication).toHaveBeenCalledWith(
        "a1",
        expect.objectContaining({ status: "FINAL_PASS", statusMemo: "최종 합격 연락" }),
      ),
    );
    await waitFor(() => expect(applicationApi.getStatusHistory).toHaveBeenCalledTimes(2));
  });

  it("지원 내역을 삭제하면 지원 현황으로 돌아간다", async () => {
    const user = userEvent.setup();
    vi.mocked(applicationApi.deleteApplication).mockResolvedValue({ success: true, message: "삭제 완료" });
    renderPage();

    await user.click(await screen.findByRole("button", { name: "삭제" }));
    const dialog = screen.getByRole("dialog", { name: "지원 내역 삭제" });
    expect(within(dialog).getByText(/면접 일정·단계 변경 기록·AI 기록도 함께 삭제/)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "삭제" }));

    expect(await screen.findByText("지원 현황 화면")).toBeInTheDocument();
  });

  it("공고에서 만든 지원 내역이면 원본 공고로 이동할 수 있다", async () => {
    const user = userEvent.setup();
    vi.mocked(applicationApi.getApplication).mockResolvedValue(ok({ ...APPLICATION, jobPostingId: "p1" }));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "원본 공고" }));

    expect(screen.getByText("공고 상세 화면")).toBeInTheDocument();
  });
});
