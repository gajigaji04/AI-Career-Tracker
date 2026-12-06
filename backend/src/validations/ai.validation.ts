import { z } from "zod";

export const generateAnalysisSchema = z.object({
  applicationId: z.string().min(1, "지원 내역 ID는 필수입니다."),
});

// 편집본. null 을 보내면 편집을 지우고 원본으로 되돌린다. 원본은 바꿀 수 없다
export const updateAnalysisSchema = z
  .object({
    editedContent: z
      .string()
      .trim()
      .min(1, "편집 내용을 입력해주세요.")
      .max(10000, "편집 내용은 10,000자 이하로 입력해주세요.")
      .nullable(),
  })
  .strict();

export type UpdateAnalysisInput = z.infer<typeof updateAnalysisSchema>;
