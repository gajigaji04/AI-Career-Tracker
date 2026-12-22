import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { ToastProvider } from "../components/common/Toast";
import GithubImportModal from "../components/projects/GithubImportModal";
import * as githubApi from "../api/github";
import type { GithubRepo } from "../api/github";

vi.mock("../api/github");

const REPO: GithubRepo = {
  id: "1296269",
  name: "Hello-World",
  fullName: "octocat/Hello-World",
  description: "My first repository",
  htmlUrl: "https://github.com/octocat/Hello-World",
  language: "TypeScript",
  topics: [],
  stars: 12,
  fork: false,
  archived: false,
  updatedAt: "2026-12-01T00:00:00Z",
  importedProjectId: null,
};

const httpError = (status: number, message: string) =>
  new AxiosError("error", String(status), undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { success: false, message },
  });

function renderModal(isOpen = true) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter>
          <GithubImportModal isOpen={isOpen} onClose={onClose} />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
  return { invalidateSpy, onClose };
}

describe("GithubImportModal — GitHub 저장소 가져오기 (P5-1)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("닫혀 있으면 저장소 목록을 요청하지 않는다 (GitHub API 한도 절약)", () => {
    renderModal(false);
    expect(githubApi.getGithubRepos).not.toHaveBeenCalled();
  });

  it("GitHub 계정이 연결되지 않았으면 프로필로 안내한다", async () => {
    vi.mocked(githubApi.getGithubRepos).mockResolvedValue({ success: true, data: { connected: false, login: null, repos: [] } });
    const { onClose } = renderModal();

    expect(await screen.findByText("GitHub 계정이 연결되어 있지 않습니다")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: "프로필로 이동" });
    expect(link).toHaveAttribute("href", "/app/profile");
    await userEvent.click(link);
    expect(onClose).toHaveBeenCalled();
  });

  it("공개 저장소가 없으면 빈 상태를 보여 준다", async () => {
    vi.mocked(githubApi.getGithubRepos).mockResolvedValue({ success: true, data: { connected: true, login: "octocat", repos: [] } });
    renderModal();
    expect(await screen.findByText("가져올 공개 저장소가 없습니다")).toBeInTheDocument();
  });

  it("불러오지 못하면 서버 메시지와 다시 시도를 보여 준다", async () => {
    const user = userEvent.setup();
    vi.mocked(githubApi.getGithubRepos)
      .mockRejectedValueOnce(httpError(503, "GitHub 요청 한도를 넘었습니다. 잠시 후 다시 시도해주세요."))
      .mockResolvedValueOnce({ success: true, data: { connected: true, login: "octocat", repos: [REPO] } });
    renderModal();

    expect(await screen.findByText("GitHub 요청 한도를 넘었습니다. 잠시 후 다시 시도해주세요.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "다시 시도" }));
    expect(await screen.findByRole("link", { name: /Hello-World/ })).toBeInTheDocument();
  });

  it("저장소 목록을 보여 주고, 이미 가져온 저장소는 '가져옴' 으로 표시한다", async () => {
    vi.mocked(githubApi.getGithubRepos).mockResolvedValue({
      success: true,
      data: {
        connected: true,
        login: "octocat",
        repos: [REPO, { ...REPO, id: "2", name: "Spoon-Knife", fork: true, archived: true, importedProjectId: "p-1" }],
      },
    });
    renderModal();

    const items = await screen.findAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByRole("link", { name: /Hello-World/ })).toHaveAttribute("href", REPO.htmlUrl);
    expect(within(items[0]!).getByText("My first repository")).toBeInTheDocument();
    expect(within(items[0]!).getByText("2026년 12월 1일 (화) 업데이트")).toBeInTheDocument();
    expect(within(items[0]!).getByRole("button", { name: "Hello-World 가져오기" })).toBeEnabled();
    expect(within(items[1]!).getByText("가져옴")).toBeInTheDocument();
    expect(within(items[1]!).getByText("포크")).toBeInTheDocument();
    expect(within(items[1]!).getByText("보관됨")).toBeInTheDocument();
    expect(within(items[1]!).queryByRole("button")).not.toBeInTheDocument();
  });

  it("가져오기를 누르면 저장소 ID 로 요청하고, 프로젝트·저장소 목록을 갱신한다", async () => {
    const user = userEvent.setup();
    vi.mocked(githubApi.getGithubRepos).mockResolvedValue({ success: true, data: { connected: true, login: "octocat", repos: [REPO] } });
    vi.mocked(githubApi.importGithubRepo).mockResolvedValue({ success: true, data: {} as never });
    const { invalidateSpy } = renderModal();

    await user.click(await screen.findByRole("button", { name: "Hello-World 가져오기" }));

    expect(vi.mocked(githubApi.importGithubRepo).mock.calls[0]?.[0]).toBe("1296269");
    expect(await screen.findByText("저장소를 프로젝트로 가져왔습니다.")).toBeInTheDocument();
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["projects"] }));
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["github-repos"] });
  });

  it("이미 가져온 저장소(409) 등 실패는 서버 메시지를 알리고 목록을 서버 상태로 다시 맞춘다", async () => {
    const user = userEvent.setup();
    vi.mocked(githubApi.getGithubRepos).mockResolvedValue({ success: true, data: { connected: true, login: "octocat", repos: [REPO] } });
    vi.mocked(githubApi.importGithubRepo).mockRejectedValue(httpError(409, "이미 가져온 저장소입니다."));
    const { invalidateSpy } = renderModal();

    await user.click(await screen.findByRole("button", { name: "Hello-World 가져오기" }));

    expect(await screen.findByText("이미 가져온 저장소입니다.")).toBeInTheDocument();
    await waitFor(() => expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["github-repos"] }));
  });
});
