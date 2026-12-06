import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import ApplicationsPage from "../pages/ApplicationsPage";
import { ToastProvider } from "../components/common/Toast";
import * as applicationApi from "../api/application";
import type { Application, ApplicationListQuery } from "../api/application";
import { LIST_PAGE_SIZE } from "../hooks/useCursorList";
import { APPLICATION_STATUS_LABEL } from "../constants/application";

vi.mock("../api/application");

const APPLICATIONS: Application[] = [
  { id: "a1", companyName: "네오테크", position: "프론트엔드 개발자", status: "INTERVIEW", memo: "2차 면접 준비", appliedAt: "2026-11-16T00:00:00.000Z", deadlineAt: null, createdAt: "2026-11-20T00:00:00.000Z", updatedAt: "2026-11-20T00:00:00.000Z" },
  { id: "a2", companyName: "블루웨이브", position: "웹 엔지니어", status: "DOCUMENT_PASS", memo: null, appliedAt: "2026-11-19T00:00:00.000Z", deadlineAt: null, createdAt: "2026-11-20T00:00:00.000Z", updatedAt: "2026-11-20T00:00:00.000Z" },
  { id: "a3", companyName: "스텔라소프트", position: "React 개발자", status: "FINAL_PASS", memo: "처우 협의 완료", appliedAt: "2026-10-29T00:00:00.000Z", deadlineAt: null, createdAt: "2026-11-20T00:00:00.000Z", updatedAt: "2026-11-20T00:00:00.000Z" },
];

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>
          <ApplicationsPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const rowCompanies = () =>
  screen
    .getAllByRole("row")
    .slice(1) // 헤더 행 제외
    .map((row) => within(row).getAllByRole("cell")[0]!.textContent);

const STATUS_COUNTS = { APPLIED: 0, DOCUMENT_PASS: 1, INTERVIEW: 1, FINAL_PASS: 1, REJECTED: 0 };

/** 서버처럼 검색어(회사명·포지션·메모, 대소문자 무시)·단계로 걸러서 돌려준다 */
const serveApplications = async (params: ApplicationListQuery = {}) => {
  const q = params.q?.toLowerCase();
  const rows = APPLICATIONS.filter(
    (a) =>
      (!q || [a.companyName, a.position, a.memo ?? ""].some((field) => field.toLowerCase().includes(q))) &&
      (!params.status || a.status === params.status),
  );
  return { success: true as const, data: rows, nextCursor: null };
};

const lastListParams = () => vi.mocked(applicationApi.getApplications).mock.calls.at(-1)?.[0];

describe("ApplicationsPage - 검색·필터·보기 전환", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    vi.mocked(applicationApi.getApplications).mockImplementation(serveApplications);
    vi.mocked(applicationApi.getApplicationStatusCounts).mockResolvedValue({ success: true, data: STATUS_COUNTS });
  });

  it("첫 화면은 조건 없이 한 페이지(limit)만 요청하고, 단계 버튼에는 서버가 센 전체 건수를 보여준다", async () => {
    renderPage();
    await screen.findByText("네오테크");

    expect(lastListParams()).toEqual({ limit: LIST_PAGE_SIZE });
    const filters = screen.getByRole("group", { name: "전형 단계 필터" });
    expect(within(filters).getByRole("button", { name: /^전체/ })).toHaveTextContent("3");
    expect(within(filters).getByRole("button", { name: /^면접/ })).toHaveTextContent("1");
    expect(within(filters).getByRole("button", { name: /^지원/ })).toHaveTextContent("0");
  });

  it("검색어는 입력이 멈춘 뒤 서버로 보내고, 결과만 보여준다", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("네오테크");

    await user.type(screen.getByLabelText("지원 내역 검색"), "  react ");

    await waitFor(() => expect(rowCompanies()).toEqual(["스텔라소프트"]));
    expect(lastListParams()).toEqual({ q: "react", limit: LIST_PAGE_SIZE });
    // 글자마다 요청하지 않는다 (첫 조회 + 검색 1번)
    expect(vi.mocked(applicationApi.getApplications).mock.calls).toHaveLength(2);
    expect(screen.getByText("1건")).toBeInTheDocument();
  });

  it("단계 필터를 누르면 그 단계로 조회하고, 다시 누르면 전체로 돌아간다", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("네오테크");

    const filters = screen.getByRole("group", { name: "전형 단계 필터" });
    const interview = within(filters).getByRole("button", { name: /^면접/ });

    await user.click(interview);
    expect(interview).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(rowCompanies()).toEqual(["네오테크"]));
    expect(lastListParams()).toEqual({ status: "INTERVIEW", limit: LIST_PAGE_SIZE });

    await user.click(interview);
    await waitFor(() => expect(rowCompanies()).toHaveLength(3));
  });

  it("결과가 없으면 안내와 필터 초기화 버튼을 보여주고, 초기화하면 전체 목록으로 돌아간다", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("네오테크");

    await user.type(screen.getByLabelText("지원 내역 검색"), "없는회사");
    expect(await screen.findByText("조건에 맞는 지원 내역이 없습니다")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "필터 초기화" }));
    await waitFor(() => expect(rowCompanies()).toHaveLength(3));
    expect(screen.getByLabelText("지원 내역 검색")).toHaveValue("");
  });

  it("다음 페이지가 있으면 더 보기로 이어서 받아 아래에 붙인다", async () => {
    const user = userEvent.setup();
    vi.mocked(applicationApi.getApplications)
      .mockResolvedValueOnce({ success: true, data: APPLICATIONS.slice(0, 2), nextCursor: "cursor-2" })
      .mockResolvedValueOnce({ success: true, data: APPLICATIONS.slice(2), nextCursor: null });
    renderPage();
    await screen.findByText("네오테크");
    expect(screen.getByText("2건 이상")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "더 보기" }));

    await waitFor(() => expect(rowCompanies()).toEqual(["네오테크", "블루웨이브", "스텔라소프트"]));
    expect(lastListParams()).toEqual({ limit: LIST_PAGE_SIZE, cursor: "cursor-2" });
    expect(screen.queryByRole("button", { name: "더 보기" })).not.toBeInTheDocument();
  });

  it("다음 페이지를 못 받으면 받은 목록은 두고 다시 시도 버튼을 보여준다", async () => {
    const user = userEvent.setup();
    vi.mocked(applicationApi.getApplications)
      .mockResolvedValueOnce({ success: true, data: APPLICATIONS.slice(0, 2), nextCursor: "cursor-2" })
      .mockRejectedValueOnce(new Error("network"));
    renderPage();
    await screen.findByText("네오테크");

    await user.click(screen.getByRole("button", { name: "더 보기" }));

    expect(await screen.findByText("다음 목록을 불러오지 못했습니다.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
    expect(rowCompanies()).toEqual(["네오테크", "블루웨이브"]);
  });

  it("첫 조회가 실패하면 오류 화면과 다시 시도 버튼을 보여준다", async () => {
    vi.mocked(applicationApi.getApplications).mockRejectedValue(new Error("network"));
    renderPage();

    expect(await screen.findByText("데이터를 불러오지 못했습니다")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeInTheDocument();
  });

  it("칸반 보기로 바꾸면 단계별 열이 보이고, 선택한 보기를 브라우저에 기억한다", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("네오테크");

    await user.click(screen.getByRole("button", { name: "칸반" }));

    expect(screen.getByRole("button", { name: "칸반" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    const interviewColumn = screen.getByRole("region", { name: "면접 단계" });
    expect(within(interviewColumn).getByText("네오테크")).toBeInTheDocument();
    expect(localStorage.getItem("careerhub.applications.view")).toBe("board");
  });

  it("지원 내역이 없으면 첫 지원 추가 안내를 보여준다", async () => {
    vi.mocked(applicationApi.getApplications).mockResolvedValue({ success: true, data: [], nextCursor: null });
    renderPage();

    expect(await screen.findByText("아직 지원 내역이 없습니다")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "첫 지원 추가" })).toBeInTheDocument();
  });
});

describe("ApplicationsPage - 삭제 확인", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    vi.mocked(applicationApi.getApplications).mockResolvedValue({ success: true, data: APPLICATIONS, nextCursor: null });
    vi.mocked(applicationApi.getApplicationStatusCounts).mockResolvedValue({ success: true, data: STATUS_COUNTS });
    vi.mocked(applicationApi.deleteApplication).mockResolvedValue({ success: true });
  });

  it("삭제 버튼을 누르면 확인창만 열리고, 취소하면 API를 호출하지 않는다", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("네오테크");

    await user.click(screen.getByRole("button", { name: "네오테크 프론트엔드 개발자 삭제" }));

    const dialog = screen.getByRole("dialog", { name: "지원 내역 삭제" });
    expect(within(dialog).getByText(/네오테크 · 프론트엔드 개발자/)).toBeInTheDocument();

    await user.click(within(dialog).getByRole("button", { name: "취소" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(applicationApi.deleteApplication).not.toHaveBeenCalled();
  });

  it("확인창에서 삭제를 누르면 해당 지원 내역 삭제 API를 호출하고 창을 닫는다", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("네오테크");

    await user.click(screen.getByRole("button", { name: "블루웨이브 웹 엔지니어 삭제" }));
    const dialog = screen.getByRole("dialog", { name: "지원 내역 삭제" });
    await user.click(within(dialog).getByRole("button", { name: "삭제" }));

    await waitFor(() => expect(applicationApi.deleteApplication).toHaveBeenCalledTimes(1));
    expect(vi.mocked(applicationApi.deleteApplication).mock.calls[0]![0]).toBe("a2");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("ApplicationsPage - 칸반 단계 이동", () => {
  const label = (status: keyof typeof APPLICATION_STATUS_LABEL) => APPLICATION_STATUS_LABEL[status];
  const NEO = "네오테크 프론트엔드 개발자";

  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    localStorage.setItem("careerhub.applications.view", "board");
    vi.mocked(applicationApi.getApplications).mockImplementation(serveApplications);
    vi.mocked(applicationApi.getApplicationStatusCounts).mockResolvedValue({ success: true, data: STATUS_COUNTS });
    vi.mocked(applicationApi.updateApplication).mockResolvedValue({} as never);
  });

  it("카드 메뉴에서 단계를 고르면 그 단계로 PATCH 1회 (현재 단계는 메뉴에 없다)", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("네오테크");

    await user.click(screen.getByRole("button", { name: `${NEO} 단계 이동` }));
    expect(screen.queryByRole("button", { name: `${NEO} ${label("INTERVIEW")} 단계로 이동` })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: `${NEO} ${label("FINAL_PASS")} 단계로 이동` }));

    await waitFor(() => expect(applicationApi.updateApplication).toHaveBeenCalledTimes(1));
    expect(applicationApi.updateApplication).toHaveBeenCalledWith("a1", { status: "FINAL_PASS" });
  });

  it("카드를 다른 열로 드롭하면 그 단계로 PATCH 1회", async () => {
    renderPage();
    await screen.findByText("네오테크");

    const finalColumn = screen.getByRole("region", { name: `${label("FINAL_PASS")} 단계` });
    fireEvent.drop(finalColumn, { dataTransfer: { getData: () => "a1" } });

    await waitFor(() => expect(applicationApi.updateApplication).toHaveBeenCalledTimes(1));
    expect(applicationApi.updateApplication).toHaveBeenCalledWith("a1", { status: "FINAL_PASS" });
  });

  it("같은 열에 드롭하면 요청하지 않는다", async () => {
    renderPage();
    await screen.findByText("네오테크");

    const interviewColumn = screen.getByRole("region", { name: `${label("INTERVIEW")} 단계` });
    fireEvent.drop(interviewColumn, { dataTransfer: { getData: () => "a1" } });

    expect(applicationApi.updateApplication).not.toHaveBeenCalled();
  });

  it("이동이 실패하면 토스트를 보여주고 카드는 원래 열에 그대로 둔다", async () => {
    vi.mocked(applicationApi.updateApplication).mockRejectedValue(new Error("server down"));
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("네오테크");

    await user.click(screen.getByRole("button", { name: `${NEO} 단계 이동` }));
    await user.click(screen.getByRole("button", { name: `${NEO} ${label("FINAL_PASS")} 단계로 이동` }));

    expect(await screen.findByText("지원 내역 수정에 실패했습니다. 다시 시도해주세요.")).toBeInTheDocument();
    const interviewColumn = screen.getByRole("region", { name: `${label("INTERVIEW")} 단계` });
    expect(within(interviewColumn).getByText("네오테크")).toBeInTheDocument();
  });
});
