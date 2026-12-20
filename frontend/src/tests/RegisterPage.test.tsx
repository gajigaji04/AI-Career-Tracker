import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { AxiosError, AxiosHeaders } from "axios";
import RegisterPage from "../pages/RegisterPage";
import * as authApi from "../api/auth";

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock("../api/auth");

function renderPage() {
  return render(
    <MemoryRouter>
      <RegisterPage />
    </MemoryRouter>,
  );
}

async function fillValidForm(user: ReturnType<typeof userEvent.setup>, overrides?: {
  email?: string;
  password?: string;
  passwordConfirm?: string;
  /** false 면 약관 동의를 체크하지 않는다 */
  agree?: boolean;
}) {
  await user.type(
    screen.getByPlaceholderText("example@email.com"),
    overrides?.email ?? "test@example.com",
  );
  await user.type(
    screen.getByPlaceholderText("8자 이상"),
    overrides?.password ?? "password1234",
  );
  await user.type(
    screen.getByPlaceholderText("비밀번호 재입력"),
    overrides?.passwordConfirm ?? "password1234",
  );
  await user.type(screen.getByPlaceholderText("홍길동"), "테스터");
  await user.type(screen.getByPlaceholderText("다른 사용자에게 보일 이름"), "닉네임");
  if (overrides?.agree !== false) {
    await user.click(screen.getByLabelText("[필수] 이용약관에 동의합니다"));
    await user.click(screen.getByLabelText("[필수] 개인정보처리방침에 동의합니다"));
  }
}

// 입력 칸이 많아 테스트 하나가 1초 넘게 걸린다. 전체 병렬 실행 때 기본 5초를 넘기지 않게 늘린다
const SLOW_FORM_TIMEOUT = 15_000;

describe("RegisterPage - 유효성 검증", { timeout: SLOW_FORM_TIMEOUT }, () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("잘못된 이메일 형식이면 에러 메시지를 보여주고 API를 호출하지 않는다", async () => {
    const user = userEvent.setup();
    renderPage();

    await fillValidForm(user, { email: "invalid-email" });
    await user.click(screen.getByRole("button", { name: "회원가입" }));

    expect(await screen.findByText("올바른 이메일 형식을 입력해주세요.")).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it("비밀번호가 8자 미만이면 에러 메시지를 보여준다", async () => {
    const user = userEvent.setup();
    renderPage();

    await fillValidForm(user, { password: "123", passwordConfirm: "123" });
    await user.click(screen.getByRole("button", { name: "회원가입" }));

    expect(
      await screen.findByText("비밀번호는 8자 이상이어야 합니다."),
    ).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it("비밀번호와 비밀번호 확인이 다르면 에러 메시지를 보여준다", async () => {
    const user = userEvent.setup();
    renderPage();

    await fillValidForm(user, { passwordConfirm: "differentpassword" });
    await user.click(screen.getByRole("button", { name: "회원가입" }));

    expect(await screen.findByText("비밀번호가 일치하지 않습니다.")).toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it("유효한 입력이면 register API를 호출하고 로그인 페이지로 이동한다", async () => {
    vi.mocked(authApi.register).mockResolvedValue({ success: true, data: { id: "u1", email: "new@example.com", name: "새사용자", nickname: "새싹" } });
    const user = userEvent.setup();
    renderPage();

    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "회원가입" }));

    await waitFor(() =>
      expect(authApi.register).toHaveBeenCalledWith(
        expect.objectContaining({
          email: "test@example.com",
          name: "테스터",
          nickname: "닉네임",
          agreeTerms: true,
          agreePrivacy: true,
        }),
      ),
    );
    expect(mockNavigate).toHaveBeenCalledWith("/login", { state: { registered: true } });
  });

  it("필수 약관에 동의하지 않으면 안내를 보여주고 API를 호출하지 않는다 (D1)", async () => {
    const user = userEvent.setup();
    renderPage();

    await fillValidForm(user, { agree: false });
    await user.click(screen.getByLabelText("[필수] 이용약관에 동의합니다"));
    await user.click(screen.getByRole("button", { name: "회원가입" }));

    expect(await screen.findByText("개인정보처리방침에 동의해주세요.")).toBeInTheDocument();
    expect(screen.queryByText("이용약관에 동의해주세요.")).not.toBeInTheDocument();
    expect(authApi.register).not.toHaveBeenCalled();
  });

  it("API가 실패하면(이메일 중복 등) 에러 메시지를 보여준다", async () => {
    vi.mocked(authApi.register).mockRejectedValue(new Error("Conflict"));
    const user = userEvent.setup();
    renderPage();

    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "회원가입" }));

    expect(
      await screen.findByText("이미 사용 중인 이메일이거나 요청 처리 중 오류가 발생했습니다."),
    ).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it("서버가 안내 메시지를 주면(탈퇴 처리 중인 계정의 이메일 등) 그 메시지를 보여 준다", async () => {
    const message = "탈퇴 처리 중인 계정의 이메일입니다. 30일 안에 기존 계정으로 로그인하면 계정을 복구할 수 있습니다.";
    vi.mocked(authApi.register).mockRejectedValue(
      new AxiosError("error", "409", undefined, undefined, {
        status: 409,
        statusText: "",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { success: false, message },
      }),
    );
    const user = userEvent.setup();
    renderPage();

    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "회원가입" }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

describe("RegisterPage - 입력 도움 UI", { timeout: SLOW_FORM_TIMEOUT }, () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("비밀번호 안내 체크리스트가 입력에 따라 충족 여부를 표시한다", async () => {
    const user = userEvent.setup();
    renderPage();

    const guides = screen.getByRole("list", { name: "비밀번호 안내" });
    expect(within(guides).getByText("8자 이상").closest("li")).toHaveTextContent("미충족");

    await user.type(screen.getByPlaceholderText("8자 이상"), "abcdefgh");

    const items = within(guides).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("충족"); // 8자 이상
    expect(items[0]).not.toHaveTextContent("미충족");
    expect(items[1]).not.toHaveTextContent("미충족"); // 영문 포함
    expect(items[2]).toHaveTextContent("미충족"); // 숫자 포함
  });

  it("관심 기술 스택을 고르면 선택 목록에 보이고, × 로 해제하며, 가입 요청에 담긴다", async () => {
    vi.mocked(authApi.register).mockResolvedValue({ success: true, data: { id: "u1", email: "new@example.com", name: "새사용자", nickname: "새싹" } });
    const user = userEvent.setup();
    renderPage();

    await user.click(screen.getByRole("button", { name: "React" }));
    await user.click(screen.getByRole("button", { name: "Docker" }));
    expect(screen.getByText("2개 선택")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "React" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Docker 선택 해제" }));
    expect(screen.getByText("1개 선택")).toBeInTheDocument();

    await fillValidForm(user);
    await user.click(screen.getByRole("button", { name: "회원가입" }));

    await waitFor(() =>
      expect(authApi.register).toHaveBeenCalledWith(
        expect.objectContaining({ interestedStack: ["React"] }),
      ),
    );
  });
});
