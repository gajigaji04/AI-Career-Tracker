import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import StudiesPage from "../pages/StudiesPage";
import ProjectsPage from "../pages/ProjectsPage";
import { ToastProvider } from "../components/common/Toast";
import * as studyApi from "../api/study";
import * as projectApi from "../api/project";
import * as githubApi from "../api/github";
import type { Study } from "../api/study";
import type { Project } from "../api/project";
import { LIST_PAGE_SIZE } from "../hooks/useCursorList";
import { studyPeriodRange } from "../constants/study";

vi.mock("../api/study");
vi.mock("../api/project");
vi.mock("../api/github");

function renderWithProviders(ui: React.ReactNode) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

const study = (id: string, title: string): Study => ({
  id,
  title,
  content: "내용",
  category: "Frontend",
  studyTime: 60,
  studyDate: "2026-11-20T00:00:00.000Z",
  createdAt: "2026-11-20T00:00:00.000Z",
});

const project = (id: string, title: string, techStack: string[]): Project => ({
  id,
  title,
  description: "설명",
  techStack,
  githubUrl: null,
  deployUrl: null,
  createdAt: "2026-11-20T00:00:00.000Z",
  updatedAt: "2026-11-20T00:00:00.000Z",
});

describe("studyPeriodRange - 학습 기간 필터 (한국 날짜)", () => {
  // 2026-12-01 00:30 한국 시간 (UTC 로는 11-30)
  const NOW = new Date("2026-11-30T15:30:00.000Z");

  it.each([
    ["all", {}],
    ["week", { from: "2026-11-25", to: "2026-12-01" }],
    ["month", { from: "2026-12-01", to: "2026-12-31" }],
    ["quarter", { from: "2026-09-02", to: "2026-12-01" }],
  ] as const)("%s", (period, expected) => {
    expect(studyPeriodRange(period, NOW)).toEqual(expected);
  });
});

describe("StudiesPage - 검색·기간·더 보기", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(studyApi.getStudies).mockImplementation(async (params = {}) => ({
      success: true,
      data: params.q === "없음" ? [] : [study("s1", "React 훅 정리")],
      nextCursor: null,
    }));
  });

  it("기간을 고르면 한국 날짜 범위로 다시 조회한다", async () => {
    const user = userEvent.setup();
    renderWithProviders(<StudiesPage />);
    await screen.findByText("React 훅 정리");
    expect(vi.mocked(studyApi.getStudies).mock.calls[0]?.[0]).toEqual({ limit: LIST_PAGE_SIZE });

    await user.click(screen.getByRole("button", { name: "최근 7일" }));

    await waitFor(() =>
      expect(vi.mocked(studyApi.getStudies).mock.calls.at(-1)?.[0]).toEqual({
        ...studyPeriodRange("week"),
        limit: LIST_PAGE_SIZE,
      }),
    );
    expect(screen.getByRole("button", { name: "최근 7일" })).toHaveAttribute("aria-pressed", "true");
  });

  it("검색 결과가 없으면 안내와 필터 초기화를 보여주고, 초기화하면 다시 전체를 조회한다", async () => {
    const user = userEvent.setup();
    renderWithProviders(<StudiesPage />);
    await screen.findByText("React 훅 정리");

    await user.type(screen.getByLabelText("학습 기록 검색"), "없음");
    expect(await screen.findByText("조건에 맞는 학습 기록이 없습니다")).toBeInTheDocument();
    expect(vi.mocked(studyApi.getStudies).mock.calls.at(-1)?.[0]).toEqual({ q: "없음", limit: LIST_PAGE_SIZE });

    await user.click(screen.getByRole("button", { name: "필터 초기화" }));
    expect(await screen.findByText("React 훅 정리")).toBeInTheDocument();
    expect(screen.getByLabelText("학습 기록 검색")).toHaveValue("");
  });

  it("더 보기로 다음 페이지를 이어 붙인다", async () => {
    const user = userEvent.setup();
    vi.mocked(studyApi.getStudies)
      .mockResolvedValueOnce({ success: true, data: [study("s2", "두 번째")], nextCursor: "c1" })
      .mockResolvedValueOnce({ success: true, data: [study("s1", "첫 번째")], nextCursor: null });
    renderWithProviders(<StudiesPage />);
    await screen.findByText("두 번째");

    await user.click(screen.getByRole("button", { name: "더 보기" }));

    expect(await screen.findByText("첫 번째")).toBeInTheDocument();
    expect(screen.getByText("두 번째")).toBeInTheDocument();
    expect(vi.mocked(studyApi.getStudies).mock.calls[1]?.[0]).toEqual({ limit: LIST_PAGE_SIZE, cursor: "c1" });
    expect(screen.queryByRole("button", { name: "더 보기" })).not.toBeInTheDocument();
  });

  it("기록이 하나도 없으면 첫 기록 추가 안내를 보여준다", async () => {
    vi.mocked(studyApi.getStudies).mockResolvedValue({ success: true, data: [], nextCursor: null });
    renderWithProviders(<StudiesPage />);

    expect(await screen.findByText("아직 학습 기록이 없습니다")).toBeInTheDocument();
    expect(screen.queryByLabelText("학습 기록 검색")).not.toBeInTheDocument();
  });

  it("조회가 실패하면 오류 화면에서 다시 시도할 수 있다", async () => {
    const user = userEvent.setup();
    vi.mocked(studyApi.getStudies)
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce({ success: true, data: [study("s1", "복구됨")], nextCursor: null });
    renderWithProviders(<StudiesPage />);

    await user.click(await screen.findByRole("button", { name: "다시 시도" }));

    expect(await screen.findByText("복구됨")).toBeInTheDocument();
  });
});

describe("ProjectsPage - 기술 스택 필터", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(projectApi.getProjectTechStacks).mockResolvedValue({ success: true, data: ["Express", "React"] });
    vi.mocked(projectApi.getProjects).mockImplementation(async (params = {}) => ({
      success: true,
      data: [project("p1", "CareerHub", ["React", "Express"]), project("p2", "Blog", ["Next.js"])].filter(
        (p) => !params.techStack || p.techStack.includes(params.techStack),
      ),
      nextCursor: null,
    }));
  });

  it("내 프로젝트의 기술 스택을 선택지로 보여주고, 고르면 그 스택으로 조회한다", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ProjectsPage />);
    await screen.findByText("Blog");

    const select = screen.getByLabelText("기술 스택 필터");
    await waitFor(() => expect(screen.getByRole("option", { name: "React" })).toBeInTheDocument());
    await user.selectOptions(select, "React");

    await waitFor(() => expect(screen.queryByText("Blog")).not.toBeInTheDocument());
    expect(screen.getByText("CareerHub")).toBeInTheDocument();
    expect(vi.mocked(projectApi.getProjects).mock.calls.at(-1)?.[0]).toEqual({
      techStack: "React",
      limit: LIST_PAGE_SIZE,
    });
  });

  it("검색어는 제목·설명 검색으로 서버에 보낸다", async () => {
    const user = userEvent.setup();
    renderWithProviders(<ProjectsPage />);
    await screen.findByText("Blog");

    await user.type(screen.getByLabelText("프로젝트 검색"), "career");

    await waitFor(() =>
      expect(vi.mocked(projectApi.getProjects).mock.calls.at(-1)?.[0]).toEqual({ q: "career", limit: LIST_PAGE_SIZE }),
    );
  });

  it("'GitHub에서 가져오기' 를 누르면 가져오기 창을 열고 그때 저장소 목록을 요청한다", async () => {
    const user = userEvent.setup();
    vi.mocked(githubApi.getGithubRepos).mockResolvedValue({ success: true, data: { connected: false, login: null, repos: [] } });
    renderWithProviders(<ProjectsPage />);
    await screen.findByText("Blog");
    expect(githubApi.getGithubRepos).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "GitHub에서 가져오기" }));

    expect(await screen.findByRole("dialog", { name: "GitHub에서 가져오기" })).toBeInTheDocument();
    expect(await screen.findByText("GitHub 계정이 연결되어 있지 않습니다")).toBeInTheDocument();
    expect(githubApi.getGithubRepos).toHaveBeenCalledTimes(1);
  });
});
