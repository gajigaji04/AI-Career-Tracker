import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, renderHook, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { UseMutationResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ToastProvider } from "../components/common/Toast";
import * as aiApi from "../api/ai";
import * as applicationApi from "../api/application";
import * as calendarApi from "../api/calendar";
import * as dashboardApi from "../api/dashboard";
import * as projectApi from "../api/project";
import * as resumeApi from "../api/resume";
import * as studyApi from "../api/study";
import {
  aiRevisionsKey,
  useAiAnalyses,
  useAiAnalysisRevisions,
  useGenerateCoverLetter,
  useGenerateInterviewQuestions,
  useUpdateAiAnalysis,
} from "../hooks/useAI";
import {
  useApplication,
  useApplicationStatusCounts,
  useCreateApplication,
  useDeleteApplication,
  useUpdateApplication,
} from "../hooks/useApplication";
import { useDashboard } from "../hooks/useDashboard";
import { useCreateProject, useDeleteProject, useProjectTechStacks, useUpdateProject } from "../hooks/useProject";
import { useDeleteResume, useUploadResume } from "../hooks/useResume";
import { useCreateStudy, useDeleteStudy, useUpdateStudy } from "../hooks/useStudies";
import { useCountUp } from "../hooks/useCountUp";
import { useCalendarEvents } from "../hooks/useCalendar";

vi.mock("../api/ai");
vi.mock("../api/application");
vi.mock("../api/calendar");
vi.mock("../api/dashboard");
vi.mock("../api/project");
vi.mock("../api/resume");
vi.mock("../api/study");

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
  return { wrapper, invalidateSpy };
}

const OK = { success: true as const, data: {} };
const RESUME_FILE = new File(["%PDF"], "resume.pdf", { type: "application/pdf" });

type MutationCase = {
  name: string;
  useHook: () => UseMutationResult<unknown, Error, never>;
  apiFn: (...args: never[]) => Promise<unknown>;
  variables: unknown;
  /** API 함수가 받아야 하는 인자 */
  expectedArgs: unknown[];
  invalidatedKey: unknown[];
  successMessage: string;
  errorMessage: string;
};

const MUTATIONS: MutationCase[] = [
  {
    name: "useCreateApplication",
    useHook: useCreateApplication as never,
    apiFn: applicationApi.createApplication,
    variables: { companyName: "회사", position: "FE", status: "APPLIED" },
    expectedArgs: [{ companyName: "회사", position: "FE", status: "APPLIED" }],
    invalidatedKey: ["applications"],
    successMessage: "지원 내역을 추가했습니다.",
    errorMessage: "지원 내역 추가에 실패했습니다. 다시 시도해주세요.",
  },
  {
    name: "useUpdateApplication",
    useHook: useUpdateApplication as never,
    apiFn: applicationApi.updateApplication,
    variables: { id: "a1", data: { status: "INTERVIEW" } },
    expectedArgs: ["a1", { status: "INTERVIEW" }],
    invalidatedKey: ["applications"],
    successMessage: "지원 내역을 수정했습니다.",
    errorMessage: "지원 내역 수정에 실패했습니다. 다시 시도해주세요.",
  },
  {
    name: "useDeleteApplication",
    useHook: useDeleteApplication as never,
    apiFn: applicationApi.deleteApplication,
    variables: "a1",
    expectedArgs: ["a1"],
    invalidatedKey: ["applications"],
    successMessage: "지원 내역을 삭제했습니다.",
    errorMessage: "지원 내역 삭제에 실패했습니다. 다시 시도해주세요.",
  },
  {
    name: "useCreateProject",
    useHook: useCreateProject as never,
    apiFn: projectApi.createProject,
    variables: { title: "P", description: "D", techStack: "React" },
    expectedArgs: [{ title: "P", description: "D", techStack: "React" }],
    invalidatedKey: ["projects"],
    successMessage: "프로젝트를 추가했습니다.",
    errorMessage: "프로젝트 추가에 실패했습니다. 다시 시도해주세요.",
  },
  {
    name: "useUpdateProject",
    useHook: useUpdateProject as never,
    apiFn: projectApi.updateProject,
    variables: { id: "p1", data: { title: "P2" } },
    expectedArgs: ["p1", { title: "P2" }],
    invalidatedKey: ["projects"],
    successMessage: "프로젝트를 수정했습니다.",
    errorMessage: "프로젝트 수정에 실패했습니다. 다시 시도해주세요.",
  },
  {
    name: "useDeleteProject",
    useHook: useDeleteProject as never,
    apiFn: projectApi.deleteProject,
    variables: "p1",
    expectedArgs: ["p1"],
    invalidatedKey: ["projects"],
    successMessage: "프로젝트를 삭제했습니다.",
    errorMessage: "프로젝트 삭제에 실패했습니다. 다시 시도해주세요.",
  },
  {
    name: "useUploadResume",
    useHook: useUploadResume as never,
    apiFn: resumeApi.uploadResume,
    variables: RESUME_FILE,
    expectedArgs: [RESUME_FILE],
    invalidatedKey: ["resumes"],
    successMessage: "이력서를 업로드했습니다.",
    errorMessage: "이력서 업로드에 실패했습니다. 다시 시도해주세요.",
  },
  {
    name: "useDeleteResume",
    useHook: useDeleteResume as never,
    apiFn: resumeApi.deleteResume,
    variables: "r1",
    expectedArgs: ["r1"],
    invalidatedKey: ["resumes"],
    successMessage: "이력서를 삭제했습니다.",
    errorMessage: "이력서 삭제에 실패했습니다. 다시 시도해주세요.",
  },
  {
    name: "useCreateStudy",
    useHook: useCreateStudy as never,
    apiFn: studyApi.createStudy,
    variables: { title: "T", content: "C", category: "FE", studyTime: 30, studyDate: "2026-11-20" },
    expectedArgs: [{ title: "T", content: "C", category: "FE", studyTime: 30, studyDate: "2026-11-20" }],
    invalidatedKey: ["studies"],
    successMessage: "학습 기록을 추가했습니다.",
    errorMessage: "학습 기록 추가에 실패했습니다. 다시 시도해주세요.",
  },
  {
    name: "useUpdateStudy",
    useHook: useUpdateStudy as never,
    apiFn: studyApi.updateStudy,
    variables: { id: "s1", data: { studyTime: 45 } },
    expectedArgs: ["s1", { studyTime: 45 }],
    invalidatedKey: ["studies"],
    successMessage: "학습 기록을 수정했습니다.",
    errorMessage: "학습 기록 수정에 실패했습니다. 다시 시도해주세요.",
  },
  {
    name: "useDeleteStudy",
    useHook: useDeleteStudy as never,
    apiFn: studyApi.deleteStudy,
    variables: "s1",
    expectedArgs: ["s1"],
    invalidatedKey: ["studies"],
    successMessage: "학습 기록을 삭제했습니다.",
    errorMessage: "학습 기록 삭제에 실패했습니다. 다시 시도해주세요.",
  },
  {
    name: "useGenerateCoverLetter",
    useHook: useGenerateCoverLetter as never,
    apiFn: aiApi.generateCoverLetter,
    variables: "app1",
    expectedArgs: ["app1"],
    invalidatedKey: ["ai-analyses", "app1"],
    successMessage: "자기소개서 초안을 생성했습니다.",
    errorMessage: "자기소개서 생성에 실패했습니다. 잠시 후 다시 시도해주세요.",
  },
  {
    name: "useGenerateInterviewQuestions",
    useHook: useGenerateInterviewQuestions as never,
    apiFn: aiApi.generateInterviewQuestions,
    variables: "app1",
    expectedArgs: ["app1"],
    invalidatedKey: ["ai-analyses", "app1"],
    successMessage: "예상 면접 질문을 생성했습니다.",
    errorMessage: "면접 질문 생성에 실패했습니다. 잠시 후 다시 시도해주세요.",
  },
];

describe("변경 요청 훅 (생성·수정·삭제·AI 생성)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each(MUTATIONS)("$name: 성공하면 목록을 다시 불러오고 성공 알림을 띄운다", async (c) => {
    vi.mocked(c.apiFn).mockResolvedValue(OK);
    const { wrapper, invalidateSpy } = setup();
    const { result } = renderHook(() => c.useHook(), { wrapper });

    act(() => result.current.mutate(c.variables as never));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    // React Query v5 는 mutationFn 에 컨텍스트를 두 번째 인자로 더 넘기므로 앞쪽 인자만 비교한다
    const [call] = vi.mocked(c.apiFn).mock.calls;
    expect(call?.slice(0, c.expectedArgs.length)).toEqual(c.expectedArgs);
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: c.invalidatedKey });
    expect(await screen.findByText(c.successMessage)).toBeInTheDocument();
  });

  const CALENDAR_SOURCES = MUTATIONS.filter((c) => ["applications", "studies"].includes(c.invalidatedKey[0] as string));

  it.each(CALENDAR_SOURCES)("$name: 성공하면 캘린더 일정도 다시 불러온다", async (c) => {
    vi.mocked(c.apiFn).mockResolvedValue(OK);
    const { wrapper, invalidateSpy } = setup();
    const { result } = renderHook(() => c.useHook(), { wrapper });

    act(() => result.current.mutate(c.variables as never));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["calendar"] });
  });

  it.each(MUTATIONS)("$name: 실패하면 목록은 그대로 두고 오류 알림을 띄운다", async (c) => {
    vi.mocked(c.apiFn).mockRejectedValue(new Error("server"));
    const { wrapper, invalidateSpy } = setup();
    const { result } = renderHook(() => c.useHook(), { wrapper });

    act(() => result.current.mutate(c.variables as never));

    await waitFor(() => expect(result.current.isError).toBe(true));
    // 목록은 다시 받지 않는다. AI 생성은 시도 횟수 갱신을 위해 사용량(ai-usage)만 무효화한다
    const invalidatedKeys = invalidateSpy.mock.calls.map(([filters]) => JSON.stringify(filters?.queryKey));
    expect(invalidatedKeys.every((key) => key === '["ai-usage"]')).toBe(true);
    expect(await screen.findByText(c.errorMessage)).toBeInTheDocument();
  });
});

describe("조회 훅", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it.each([
    ["useApplication", useApplication, applicationApi.getApplications],
    ["useApplicationStatusCounts", useApplicationStatusCounts, applicationApi.getApplicationStatusCounts],
    ["useDashboard", useDashboard, dashboardApi.getDashboard],
    ["useProjectTechStacks", useProjectTechStacks, projectApi.getProjectTechStacks],
  ] as const)("%s: API 응답을 그대로 데이터로 준다", async (_name, useHook, apiFn) => {
    const body = { success: true as const, data: [] };
    vi.mocked(apiFn).mockResolvedValue(body as never);
    const { wrapper } = setup();

    const { result } = renderHook(() => useHook(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual(body);
  });

  it("useApplication: 조회 조건 없이 전체 목록을 요청한다 (대시보드·AI 화면)", async () => {
    vi.mocked(applicationApi.getApplications).mockResolvedValue({ success: true, data: [], nextCursor: null });
    const { wrapper } = setup();

    const { result } = renderHook(() => useApplication(), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(applicationApi.getApplications).mock.calls[0]).toEqual([]);
  });

  it("useCalendarEvents: 기간으로 조회하고, 기간을 바꾸는 동안 이전 결과를 유지한다", async () => {
    const november = { success: true as const, data: [] };
    const december = {
      success: true as const,
      data: [
        {
          type: "STUDY" as const,
          date: "2026-12-01T00:00:00.000Z",
          studyId: "s1",
          title: "T",
          category: "FE",
          studyTime: 30,
        },
      ],
    };
    let resolveDecember!: (value: typeof december) => void;
    vi.mocked(calendarApi.getCalendarEvents)
      .mockResolvedValueOnce(november)
      .mockReturnValueOnce(new Promise((resolve) => (resolveDecember = resolve)));
    const { wrapper } = setup();

    const { result, rerender } = renderHook(({ from, to }) => useCalendarEvents(from, to), {
      wrapper,
      initialProps: { from: "2026-11-01", to: "2026-12-01" },
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(calendarApi.getCalendarEvents).toHaveBeenCalledWith("2026-11-01", "2026-12-01");

    rerender({ from: "2026-12-01", to: "2027-01-01" });
    // 12월을 불러오는 동안 11월 결과를 보여 준다
    expect(result.current.isPlaceholderData).toBe(true);
    expect(result.current.data).toEqual(november);

    resolveDecember(december);
    await waitFor(() => expect(result.current.data).toEqual(december));
    expect(result.current.isPlaceholderData).toBe(false);
  });

  it("useAiAnalyses: 지원 내역을 고르기 전에는 요청하지 않는다", async () => {
    vi.mocked(aiApi.getAiAnalyses).mockResolvedValue({ success: true, data: [], nextCursor: null });
    const { wrapper } = setup();

    const { result, rerender } = renderHook(({ id }) => useAiAnalyses(id), {
      wrapper,
      initialProps: { id: "" },
    });
    expect(result.current.fetchStatus).toBe("idle");
    expect(aiApi.getAiAnalyses).not.toHaveBeenCalled();

    rerender({ id: "app1" });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(aiApi.getAiAnalyses).toHaveBeenCalledWith("app1", { limit: 20 });
  });

  it("useAiAnalysisRevisions: 창을 열기 전에는 요청하지 않고, 열면 limit 20 으로 받는다", async () => {
    vi.mocked(aiApi.getAiAnalysisRevisions).mockResolvedValue({ success: true, data: [], nextCursor: null });
    const { wrapper } = setup();

    const { result, rerender } = renderHook(({ open }) => useAiAnalysisRevisions("an1", open), {
      wrapper,
      initialProps: { open: false },
    });
    expect(result.current.fetchStatus).toBe("idle");
    expect(aiApi.getAiAnalysisRevisions).not.toHaveBeenCalled();

    rerender({ open: true });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(vi.mocked(aiApi.getAiAnalysisRevisions).mock.calls[0]).toEqual(["an1", { limit: 20 }]);
  });

  it("useUpdateAiAnalysis: 저장하면 기록 목록과 그 결과의 편집 이력을 새로 받는다", async () => {
    vi.mocked(aiApi.updateAiAnalysis).mockResolvedValue({ success: true, data: {} as never });
    const { wrapper, invalidateSpy } = setup();
    const { result } = renderHook(() => useUpdateAiAnalysis("app1"), { wrapper });

    act(() => result.current.mutate({ id: "an1", editedContent: "고친 글" }));

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(aiApi.updateAiAnalysis).toHaveBeenCalledWith("an1", "고친 글");
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["ai-analyses", "app1"] });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: aiRevisionsKey("an1") });
  });
});

describe("useCountUp", () => {
  const originalMatchMedia = window.matchMedia;
  const mockReducedMotion = (reduce: boolean) => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: reduce }) as never;
  };

  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.unstubAllGlobals();
  });

  it("모션 최소화 설정이면 애니메이션 없이 바로 목표값을 보여 준다", () => {
    mockReducedMotion(true);
    const { result } = renderHook(() => useCountUp(42));
    expect(result.current).toBe(42);
  });

  it("0 에서 목표값까지 올라가고, 언마운트하면 애니메이션을 멈춘다", () => {
    mockReducedMotion(false);
    const frames: FrameRequestCallback[] = [];
    const cancel = vi.fn();
    vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal("cancelAnimationFrame", cancel);
    const start = performance.now();

    const { result, unmount } = renderHook(() => useCountUp(100, 1000));
    expect(result.current).toBe(0);

    act(() => frames.shift()!(start + 500)); // 절반 경과: ease-out 이라 절반보다 크다
    expect(result.current).toBeGreaterThan(50);
    expect(result.current).toBeLessThan(100);

    // 끝 (hook 의 시작 시각이 여기서 잡은 start 보다 조금 늦으므로 여유를 둔다)
    act(() => frames.shift()!(start + 2000));
    expect(result.current).toBe(100);
    expect(frames).toHaveLength(0); // 끝나면 다음 프레임을 요청하지 않는다

    unmount();
    expect(cancel).toHaveBeenCalled();
  });
});
