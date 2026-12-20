import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AiUsageNote from "../components/ai/AiUsageNote";
import * as aiApi from "../api/ai";

vi.mock("../api/ai");

const USAGE = {
  limit: 10,
  resetsAt: "2026-12-02T15:00:00.000Z",
  features: [
    { feature: "COVER_LETTER", used: 3, remaining: 7 },
    { feature: "INTERVIEW_QUESTIONS", used: 10, remaining: 0 },
    { feature: "JOB_FIT", used: 0, remaining: 10 },
    { feature: "RESUME_ANALYSIS", used: 0, remaining: 10 },
  ],
} as const;

function renderNote(features: Parameters<typeof AiUsageNote>[0]["features"]) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <AiUsageNote features={features} />
    </QueryClientProvider>,
  );
}

describe("AiUsageNote", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("이 화면의 기능별 남은 횟수만 보여 준다", async () => {
    vi.mocked(aiApi.getAiUsage).mockResolvedValue({ success: true, data: USAGE as never });

    const { container } = renderNote(["COVER_LETTER", "INTERVIEW_QUESTIONS"]);

    // 데이터가 올라오면 "오늘 남은 횟수" 라벨이 보인다 (조회 전에는 아무것도 그리지 않음)
    await screen.findByText("오늘 남은 횟수");
    // 항목 사이는 flex gap 으로 띄우므로 DOM 텍스트에는 공백이 없다 → 항목별로 확인
    expect(container).toHaveTextContent("자기소개서 7/10");
    expect(container).toHaveTextContent("면접 질문 0/10");
    expect(container).not.toHaveTextContent("공고 적합도");
    expect(container).toHaveTextContent("매일 0시(한국 시간) 초기화");
  });

  it("남은 횟수가 0이면 강조 스타일을 쓴다", async () => {
    vi.mocked(aiApi.getAiUsage).mockResolvedValue({ success: true, data: USAGE as never });

    renderNote(["INTERVIEW_QUESTIONS"]);

    // 항목 span 의 직접 텍스트는 "면접 질문 " + "/10" 이라 정규식으로 찾는다
    const exhausted = (await screen.findByText(/면접 질문/)).closest("span");
    expect(exhausted).not.toBeNull();
    expect(exhausted!.className).toMatch(/exhausted/);
  });

  it("조회가 실패하면 아무것도 보여 주지 않는다", async () => {
    vi.mocked(aiApi.getAiUsage).mockRejectedValue(new Error("network"));

    const { container } = renderNote(["JOB_FIT"]);

    await waitFor(() => expect(aiApi.getAiUsage).toHaveBeenCalledTimes(1));
    expect(container).toBeEmptyDOMElement();
  });

  it("사용량 조회는 쿼리 파라미터 없이 한 번 호출한다", async () => {
    vi.mocked(aiApi.getAiUsage).mockResolvedValue({ success: true, data: USAGE as never });

    renderNote(["JOB_FIT"]);

    await screen.findByText("오늘 남은 횟수");
    expect(aiApi.getAiUsage).toHaveBeenCalledWith();
  });
});
