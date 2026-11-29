import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ApplicationForm from "../components/applications/ApplicationForm";
import StudyForm from "../components/studies/StudyForm";

describe("ApplicationForm - 공고 마감일·면접 일시", () => {
  it("새로 추가: 입력한 날짜는 서버 형식으로, 비운 날짜는 보내지 않는다", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ApplicationForm onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText("회사명"), "카카오");
    await user.type(screen.getByLabelText("포지션"), "FE");
    await user.type(screen.getByLabelText(/공고 마감일/), "2026-12-01");
    await user.click(screen.getByRole("button", { name: "추가" }));

    expect(onSubmit).toHaveBeenCalledWith({
      companyName: "카카오",
      position: "FE",
      status: "APPLIED",
      deadlineAt: "2026-12-01",
      interviewAt: undefined,
      memo: undefined,
    });
  });

  it("면접 일시는 한국 시각으로 해석되도록 시간대를 붙여 보낸다", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ApplicationForm onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText("회사명"), "카카오");
    await user.type(screen.getByLabelText("포지션"), "FE");
    await user.type(screen.getByLabelText(/면접 일시/), "2026-12-03T14:00");
    await user.click(screen.getByRole("button", { name: "추가" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ interviewAt: "2026-12-03T14:00:00+09:00", deadlineAt: undefined }),
    );
  });

  it("수정: 서버 값을 한국 날짜·시각으로 채우고, 지운 날짜는 null 로 보낸다", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <ApplicationForm
        onSubmit={onSubmit}
        initialData={{
          companyName: "카카오",
          position: "FE",
          status: "INTERVIEW",
          deadlineAt: "2026-11-30T00:00:00.000Z",
          interviewAt: "2026-12-03T05:00:00.000Z",
        }}
      />,
    );

    expect(screen.getByLabelText(/공고 마감일/)).toHaveValue("2026-11-30");
    expect(screen.getByLabelText(/면접 일시/)).toHaveValue("2026-12-03T14:00");

    await user.clear(screen.getByLabelText(/공고 마감일/));
    await user.click(screen.getByRole("button", { name: "저장" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ deadlineAt: null, interviewAt: "2026-12-03T14:00:00+09:00" }),
    );
  });
});

describe("StudyForm - 학습한 날짜", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("새로 추가: 기본값은 오늘(한국 날짜)이고 고른 날짜로 보낸다", async () => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    // UTC 로는 11-28 이지만 한국은 11-29
    vi.setSystemTime(new Date("2026-11-28T16:00:00.000Z"));
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<StudyForm onSubmit={onSubmit} />);

    const dateInput = screen.getByLabelText("학습한 날짜");
    expect(dateInput).toHaveValue("2026-11-29");
    expect(dateInput).toHaveAttribute("max", "2026-11-29");

    await user.type(screen.getByLabelText("제목"), "React Query");
    await user.type(screen.getByLabelText("내용"), "캐시 무효화");
    await user.type(screen.getByLabelText("카테고리"), "Frontend");
    await user.clear(dateInput);
    await user.type(dateInput, "2026-11-20");
    await user.click(screen.getByRole("button", { name: "추가" }));

    expect(onSubmit).toHaveBeenCalledWith({
      title: "React Query",
      content: "캐시 무효화",
      category: "Frontend",
      studyTime: 60,
      studyDate: "2026-11-20",
    });
  });

  it("날짜를 비우면 제출하지 않고 안내한다", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <StudyForm
        onSubmit={onSubmit}
        initialData={{
          title: "T",
          content: "C",
          category: "FE",
          studyTime: 30,
          studyDate: "2026-11-20T00:00:00.000Z",
        }}
      />,
    );

    expect(screen.getByLabelText("학습한 날짜")).toHaveValue("2026-11-20");
    await user.clear(screen.getByLabelText("학습한 날짜"));
    await user.click(screen.getByRole("button", { name: "저장" }));

    expect(await screen.findByText("학습한 날짜를 선택해주세요.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
