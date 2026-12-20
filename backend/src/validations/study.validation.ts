import { z } from "zod";
import { dateString } from "./common";
import { dateOnlyString, listQueryShape } from "./listQuery";

export const createStudySchema = z.object({
  title: z.string().min(1, "제목은 필수입니다."),
  content: z.string().min(1, "내용은 필수입니다."),
  category: z.string().min(1),
  studyTime: z.number().positive(),
  studyDate: dateString,
});

// 수정은 부분 업데이트. 스키마에 없는 필드(userId 등)가 오면 400
export const updateStudySchema = createStudySchema.partial().strict();

/** GET /studies?cursor=&limit=&q=&from=&to= — 기간은 학습 날짜 기준, from·to 모두 포함 */
export const studyListQuerySchema = z
  .object({
    ...listQueryShape,
    from: dateOnlyString.optional(),
    to: dateOnlyString.optional(),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    message: "기간의 끝 날짜는 시작 날짜와 같거나 뒤여야 합니다.",
    path: ["to"],
  });

export type StudyListQuery = z.infer<typeof studyListQuerySchema>;
