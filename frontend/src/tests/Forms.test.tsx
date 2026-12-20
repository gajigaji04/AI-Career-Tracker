import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ApplicationForm from "../components/applications/ApplicationForm";
import StudyForm from "../components/studies/StudyForm";
import ProjectForm from "../components/projects/ProjectForm";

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
      memo: undefined,
    });
  });

  it("면접 일시 입력칸은 없다 (면접은 상세 화면에서 차수별로 관리)", () => {
    render(<ApplicationForm onSubmit={vi.fn()} />);

    expect(screen.queryByLabelText(/면접 일시/)).not.toBeInTheDocument();
  });

  it("수정: 서버 값을 한국 날짜로 채우고, 지운 날짜는 null 로 보낸다", async () => {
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
        }}
      />,
    );

    expect(screen.getByLabelText(/공고 마감일/)).toHaveValue("2026-11-30");

    await user.clear(screen.getByLabelText(/공고 마감일/));
    await user.click(screen.getByRole("button", { name: "저장" }));

    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ deadlineAt: null }));
    expect(onSubmit.mock.calls[0]?.[0]).not.toHaveProperty("statusMemo");
  });

  it("수정: 단계를 바꿀 때만 단계 변경 메모 칸이 나오고, 입력하면 함께 보낸다", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <ApplicationForm
        onSubmit={onSubmit}
        initialData={{ companyName: "카카오", position: "FE", status: "APPLIED" }}
      />,
    );

    expect(screen.queryByLabelText(/단계 변경 메모/)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("전형 단계"), "DOCUMENT_PASS");
    await user.type(screen.getByLabelText(/단계 변경 메모/), "서류 합격 메일");
    await user.click(screen.getByRole("button", { name: "저장" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ status: "DOCUMENT_PASS", statusMemo: "서류 합격 메일" }),
    );
  });

  it("새로 추가할 때는 단계 변경 메모 칸이 없다", async () => {
    const user = userEvent.setup();
    render(<ApplicationForm onSubmit={vi.fn()} />);

    await user.selectOptions(screen.getByLabelText("전형 단계"), "INTERVIEW");

    expect(screen.queryByLabelText(/단계 변경 메모/)).not.toBeInTheDocument();
  });
});

describe("ProjectForm - GitHub·배포 URL", () => {
  const filled = {
    title: "CareerHub",
    description: "취업 준비 관리",
    techStack: "React, Node.js",
    githubUrl: "https://github.com/example/repo",
    deployUrl: "https://example.com",
  };

  it("새로 추가: 비운 URL 은 보내지 않는다", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ProjectForm onSubmit={onSubmit} />);

    await user.type(screen.getByLabelText("프로젝트 이름"), "CareerHub");
    await user.type(screen.getByLabelText("설명"), "취업 준비 관리");
    await user.type(screen.getByLabelText("기술 스택"), "React");
    await user.click(screen.getByRole("button", { name: "추가" }));

    expect(onSubmit).toHaveBeenCalledWith({
      title: "CareerHub",
      description: "취업 준비 관리",
      techStack: "React",
      githubUrl: undefined,
      deployUrl: undefined,
    });
  });

  it("수정: 비운 URL 은 null 로, 남긴 URL 은 그대로 보낸다", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(<ProjectForm onSubmit={onSubmit} initialData={filled} />);

    await user.clear(screen.getByLabelText("GitHub URL"));
    await user.click(screen.getByRole("button", { name: "저장" }));

    expect(onSubmit).toHaveBeenCalledWith({
      title: "CareerHub",
      description: "취업 준비 관리",
      techStack: "React, Node.js",
      githubUrl: null,
      deployUrl: "https://example.com",
    });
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
