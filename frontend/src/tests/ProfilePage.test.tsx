import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import ProfilePage from "../pages/ProfilePage";
import { ToastProvider } from "../components/common/Toast";
import * as authApi from "../api/auth";
import type { Me } from "../api/auth";

vi.mock("../api/auth");

const ME: Me = {
  id: "u1",
  email: "demo@example.com",
  name: "김지원",
  nickname: "지원",
  jobTitle: "백엔드 개발자",
  experienceLevel: "JUNIOR_DEVELOPER",
  yearsOfExperience: 2,
  interestedStack: ["Node.js", "Docker"],
  createdAt: "2026-11-01T03:00:00.000Z",
};

const ok = (data: Me) => ({ success: true as const, data });

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>
          <ProfilePage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

const saveButton = () => screen.getByRole("button", { name: "저장" });

describe("ProfilePage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("불러오는 동안 로딩 상태를 보여 준다", () => {
    vi.mocked(authApi.getMe).mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(screen.getByText("불러오는 중...")).toBeInTheDocument();
  });

  it("조회에 실패하면 오류와 다시 시도 버튼을 보여 주고, 다시 시도하면 다시 요청한다", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getMe).mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(ok(ME));
    renderPage();

    await user.click(await screen.findByRole("button", { name: "다시 시도" }));

    expect(await screen.findByDisplayValue("김지원")).toBeInTheDocument();
    expect(authApi.getMe).toHaveBeenCalledTimes(2);
  });

  it("저장된 프로필로 폼을 채우고, 바꾸기 전에는 저장 버튼이 비활성이다", async () => {
    vi.mocked(authApi.getMe).mockResolvedValue(ok(ME));
    renderPage();

    expect(await screen.findByDisplayValue("김지원")).toBeInTheDocument();
    expect(screen.getByText("demo@example.com")).toBeInTheDocument();
    expect(screen.getByText("2026년 11월 1일 (일)")).toBeInTheDocument();
    expect(screen.getByDisplayValue("지원")).toBeInTheDocument();
    expect(screen.getByDisplayValue("백엔드 개발자")).toBeInTheDocument();
    expect(screen.getByLabelText("경력 수준")).toHaveValue("JUNIOR_DEVELOPER");
    expect(screen.getByLabelText("경력 연차")).toHaveValue(2);
    expect(screen.getByRole("button", { name: "Node.js 선택 해제" })).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it("수정한 값으로 저장하고, 성공 토스트를 띄운 뒤 me 캐시를 응답으로 바꾼다", async () => {
    const user = userEvent.setup();
    const updated: Me = { ...ME, nickname: "새닉네임", interestedStack: ["Node.js", "Docker", "React"] };
    // 저장 뒤 다시 조회하면 서버에는 바뀐 값이 있다
    vi.mocked(authApi.getMe).mockResolvedValueOnce(ok(ME)).mockResolvedValue(ok(updated));
    vi.mocked(authApi.updateProfile).mockResolvedValue(ok(updated));
    const queryClient = renderPage();

    const nickname = await screen.findByDisplayValue("지원");
    await user.clear(nickname);
    await user.type(nickname, "새닉네임");
    await user.click(screen.getByRole("button", { name: "React" }));
    await user.click(saveButton());

    await waitFor(() => expect(authApi.updateProfile).toHaveBeenCalledTimes(1));
    expect(vi.mocked(authApi.updateProfile).mock.calls[0]?.[0]).toEqual({
      name: "김지원",
      nickname: "새닉네임",
      jobTitle: "백엔드 개발자",
      experienceLevel: "JUNIOR_DEVELOPER",
      yearsOfExperience: 2,
      interestedStack: ["Node.js", "Docker", "React"],
    });
    expect(await screen.findByText("프로필을 저장했습니다.")).toBeInTheDocument();
    expect(queryClient.getQueryData(["me"])).toEqual(ok(updated));
  });

  it("선택 항목을 비우면 null 로 보내고, 연차 입력이 없는 경력 수준이면 연차도 지운다", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getMe).mockResolvedValue(ok(ME));
    vi.mocked(authApi.updateProfile).mockResolvedValue(ok(ME));
    renderPage();

    await user.clear(await screen.findByDisplayValue("백엔드 개발자"));
    await user.selectOptions(screen.getByLabelText("경력 수준"), "JOB_SEEKER");
    expect(screen.queryByLabelText("경력 연차")).not.toBeInTheDocument();
    await user.click(saveButton());

    await waitFor(() => expect(authApi.updateProfile).toHaveBeenCalledTimes(1));
    expect(vi.mocked(authApi.updateProfile).mock.calls[0]?.[0]).toMatchObject({
      jobTitle: null,
      experienceLevel: "JOB_SEEKER",
      yearsOfExperience: null,
    });
  });

  it("이름을 비우면 저장 요청 없이 오류를 보여 준다", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getMe).mockResolvedValue(ok(ME));
    renderPage();

    await user.clear(await screen.findByDisplayValue("김지원"));
    await user.click(saveButton());

    expect(await screen.findByText("이름을 입력해주세요.")).toBeInTheDocument();
    expect(authApi.updateProfile).not.toHaveBeenCalled();
  });

  it("경력 연차가 범위를 벗어나면 저장 요청 없이 오류를 보여 준다", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getMe).mockResolvedValue(ok(ME));
    renderPage();

    const years = await screen.findByLabelText("경력 연차");
    await user.clear(years);
    await user.type(years, "61");
    await user.click(saveButton());

    expect(await screen.findByText("경력 연차는 0~60 사이 정수로 입력해주세요.")).toBeInTheDocument();
    expect(authApi.updateProfile).not.toHaveBeenCalled();
  });

  it("저장에 실패하면 서버 메시지를 오류 토스트로 보여 준다", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getMe).mockResolvedValue(ok(ME));
    vi.mocked(authApi.updateProfile).mockRejectedValue(
      new AxiosError("Not Found", "ERR_BAD_REQUEST", undefined, undefined, {
        status: 404,
        statusText: "Not Found",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { success: false, message: "사용자를 찾을 수 없습니다." },
      }),
    );
    renderPage();

    const nickname = await screen.findByDisplayValue("지원");
    await user.type(nickname, "2");
    await user.click(saveButton());

    expect(await screen.findByText("사용자를 찾을 수 없습니다.")).toBeInTheDocument();
  });

  it("되돌리기를 누르면 저장된 값으로 돌아간다", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getMe).mockResolvedValue(ok(ME));
    renderPage();

    const nickname = await screen.findByDisplayValue("지원");
    await user.type(nickname, "수정");
    expect(saveButton()).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "되돌리기" }));

    expect(screen.getByDisplayValue("지원")).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });
});
