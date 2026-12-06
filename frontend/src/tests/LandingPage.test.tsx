import { describe, it, expect, vi, beforeAll, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import LandingPage from "../pages/LandingPage";
import { getPublicJobs } from "../api/publicJob";

vi.mock("../api/publicJob", () => ({
  getPublicJobs: vi.fn(),
  getPublicJob: vi.fn(),
}));

const IMPLEMENTED_PATHS = ["/jobs", "/app/applications", "/app/ai", "/app/mock-interview", "/app/resumes"];

beforeAll(() => {
  // Hero 의 카운트업 훅이 matchMedia 를 쓴다. 테스트에서는 동작 줄이기 설정으로 두어 최종 값을 바로 보여 준다
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addListener: vi.fn(), removeListener: vi.fn() }) as never;
});

beforeEach(() => {
  vi.mocked(getPublicJobs).mockResolvedValue({ success: true, data: [], nextCursor: null });
});

function renderLanding() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("LandingPage (Phase 3)", () => {
  it("검색창을 두지 않는다 (검색은 Phase 4 에서 결과 페이지와 함께)", () => {
    renderLanding();

    expect(screen.queryByRole("searchbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("메뉴 링크는 구현된 경로만 가리킨다", () => {
    renderLanding();
    const nav = screen.getByRole("navigation", { name: "주요 메뉴" });
    const hrefs = within(nav)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));

    expect(hrefs).toEqual(IMPLEMENTED_PATHS);
  });

  it("공개 공고가 없으면 최신 공고는 빈 상태, 인기 공고는 집계 없음 문구만 보여 준다", async () => {
    renderLanding();
    const section = screen.getByRole("region", { name: "채용 공고" });

    expect(within(section).getByText("최신 채용 공고")).toBeInTheDocument();
    expect(within(section).getByText("인기 채용 공고")).toBeInTheDocument();
    expect(await within(section).findByText(/아직 등록된 공개 공고가 없습니다/)).toBeInTheDocument();
    expect(within(section).getByText(/집계된 데이터가 없습니다/)).toBeInTheDocument();
    expect(within(section).queryAllByRole("link")).toHaveLength(0);
  });

  it("최신 공개 공고가 있으면 실제 공고 상세로 연결한다", async () => {
    vi.mocked(getPublicJobs).mockResolvedValue({
      success: true,
      nextCursor: null,
      data: [
        {
          id: "job-1",
          companyName: "샘플소프트 A",
          position: "백엔드 개발자",
          region: "서울 강남구",
          employmentType: "FULL_TIME",
          careerMin: 1,
          careerMax: 3,
          techStacks: ["Java"],
          deadlineAt: null,
          source: "SAMPLE",
          createdAt: "2026-12-01T00:00:00.000Z",
        },
      ],
    });
    renderLanding();

    const link = await screen.findByRole("link", { name: /백엔드 개발자/ });
    expect(link).toHaveAttribute("href", "/jobs/job-1");
    expect(screen.getByRole("link", { name: "전체 보기" })).toHaveAttribute("href", "/jobs");
  });

  it("기능 소개 섹션에는 AI 분석 카드를 두지 않는다 (AI 소개 섹션과 중복)", () => {
    renderLanding();

    expect(screen.queryByRole("heading", { name: "AI 분석" })).not.toBeInTheDocument();
    ["학습 기록 관리", "프로젝트 관리", "지원 현황 관리"].forEach((title) =>
      expect(screen.getByRole("heading", { name: title })).toBeInTheDocument(),
    );
  });

  it("직무 카테고리는 정적 표시이며 링크나 버튼이 없다", () => {
    renderLanding();
    const section = screen.getByRole("region", { name: "직무별로 찾아보기" });

    expect(within(section).getByText("백엔드")).toBeInTheDocument();
    expect(within(section).getByText("DevOps·인프라")).toBeInTheDocument();
    expect(within(section).queryAllByRole("link")).toHaveLength(0);
    expect(within(section).queryAllByRole("button")).toHaveLength(0);
  });

  it("AI 소개는 구현된 기능만 설명하고, 추천 기능은 언급하지 않는다", () => {
    renderLanding();
    const section = screen.getByRole("region", { name: "AI로 취업 준비하기" });

    ["자기소개서 초안", "예상 면접 질문", "모의 면접", "공고 적합도 분석", "이력서 분석"].forEach((title) =>
      expect(within(section).getByRole("heading", { name: title })).toBeInTheDocument(),
    );
    expect(within(section).queryByText(/추천/)).not.toBeInTheDocument();
  });

  it("모바일 메뉴 버튼으로 메뉴를 열고, 링크를 누르면 닫힌다", async () => {
    const user = userEvent.setup();
    renderLanding();
    const toggle = screen.getByRole("button", { name: "메뉴 열기" });

    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("navigation", { name: "모바일 메뉴" })).not.toBeInTheDocument();

    await user.click(toggle);
    expect(screen.getByRole("button", { name: "메뉴 닫기" })).toHaveAttribute("aria-expanded", "true");
    const mobileNav = screen.getByRole("navigation", { name: "모바일 메뉴" });
    expect(within(mobileNav).getByRole("link", { name: "로그인" })).toBeInTheDocument();

    await user.click(within(mobileNav).getByRole("link", { name: "모의 면접" }));
    expect(screen.queryByRole("navigation", { name: "모바일 메뉴" })).not.toBeInTheDocument();
  });
});
