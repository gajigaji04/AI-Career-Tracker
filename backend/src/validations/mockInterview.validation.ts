import { z } from "zod";

export const startMockInterviewSchema = z
  .object({
    applicationId: z.string().min(1, "지원 내역 ID는 필수입니다."),
  })
  .strict();

// 답변은 빈 값 불가. 공백만 있으면 trim 뒤 빈 값이 되어 거부된다
export const answerMockInterviewSchema = z
  .object({
    answer: z
      .string()
      .trim()
      .min(1, "답변을 입력해주세요.")
      .max(3000, "답변은 3,000자 이하로 입력해주세요."),
  })
  .strict();
