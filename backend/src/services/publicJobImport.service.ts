import { z } from "zod";
import { prisma } from "../prisma/prisma";
import { EMPLOYMENT_TYPES } from "../validations/publicJob.validation";

/**
 * 운영자 가져오기 한 행의 검증 규칙.
 * - sourceKey: 소문자·숫자·하이픈 (중복 방지 키, 같은 키는 갱신)
 * - 출처는 SAMPLE(샘플) 또는 MANUAL(운영자 직접 등록)만 허용. 크롤링 결과를 넣는 경로는 없다
 */
const SOURCE_KEY_PATTERN = /^[a-z0-9][a-z0-9-]{1,99}$/;

export const publicJobImportRowSchema = z
  .object({
    sourceKey: z.string().regex(SOURCE_KEY_PATTERN, "sourceKey 는 소문자·숫자·하이픈 2~100자로 입력해주세요."),
    source: z.enum(["SAMPLE", "MANUAL"], { error: "source 는 SAMPLE 또는 MANUAL 이어야 합니다." }),
    sourceName: z.string().trim().min(1).max(100).nullable().optional(),
    sourceUpdatedAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "sourceUpdatedAt 날짜가 올바르지 않습니다.").nullable().optional(),
    companyName: z.string().trim().min(1, "회사명은 필수입니다.").max(100),
    position: z.string().trim().min(1, "직무명은 필수입니다.").max(100),
    url: z
      .string()
      .trim()
      .max(2000)
      .refine((v) => /^https?:\/\/\S+$/i.test(v), "http 또는 https 주소만 입력할 수 있습니다.")
      .nullable()
      .optional(),
    content: z.string().trim().min(1, "공고 본문은 필수입니다.").max(6000, "공고 본문은 6,000자 이하로 입력해주세요."),
    region: z.string().trim().min(1).max(50).nullable().optional(),
    employmentType: z.enum(EMPLOYMENT_TYPES).nullable().optional(),
    careerMin: z.number().int().min(0).max(50).nullable().optional(),
    careerMax: z.number().int().min(0).max(50).nullable().optional(),
    techStacks: z.array(z.string().trim().min(1).max(30)).max(20).optional(),
    deadlineAt: z.string().refine((v) => !Number.isNaN(Date.parse(v)), "deadlineAt 날짜가 올바르지 않습니다.").nullable().optional(),
  })
  .superRefine((row, ctx) => {
    if (row.careerMin != null && row.careerMax != null && row.careerMin > row.careerMax) {
      ctx.addIssue({ code: "custom", message: "careerMin 은 careerMax 보다 클 수 없습니다.", path: ["careerMin"] });
    }
  });

export type ImportError = { index: number; sourceKey: string | null; message: string };

export type ImportResult = {
  /** 저장(생성 또는 갱신)된 행 수 */
  saved: number;
  errors: ImportError[];
};

/** 입력 배열을 검증하고 sourceKey 기준으로 저장한다. 잘못된 행은 건너뛰고 오류로 보고한다 */
export const importPublicJobs = async (rows: unknown[]): Promise<ImportResult> => {
  const errors: ImportError[] = [];
  const valid: z.infer<typeof publicJobImportRowSchema>[] = [];
  const seenKeys = new Set<string>();

  rows.forEach((raw, index) => {
    const key = typeof (raw as { sourceKey?: unknown })?.sourceKey === "string"
      ? (raw as { sourceKey: string }).sourceKey
      : null;
    const parsed = publicJobImportRowSchema.safeParse(raw);
    if (!parsed.success) {
      errors.push({ index, sourceKey: key, message: parsed.error.issues[0]?.message ?? "입력값이 올바르지 않습니다." });
      return;
    }
    // 같은 파일 안에서 같은 키가 두 번 나오면 뒤의 행을 건너뛴다 (순서에 따라 덮어쓰는 혼란 방지)
    if (seenKeys.has(parsed.data.sourceKey)) {
      errors.push({ index, sourceKey: key, message: "같은 sourceKey 가 파일 안에 여러 번 있습니다." });
      return;
    }
    seenKeys.add(parsed.data.sourceKey);
    valid.push(parsed.data);
  });

  for (const row of valid) {
    const data = {
      source: row.source,
      sourceName: row.sourceName ?? null,
      sourceUpdatedAt: row.sourceUpdatedAt ? new Date(row.sourceUpdatedAt) : null,
      companyName: row.companyName,
      position: row.position,
      url: row.url ?? null,
      content: row.content,
      region: row.region ?? null,
      employmentType: row.employmentType ?? null,
      careerMin: row.careerMin ?? null,
      careerMax: row.careerMax ?? null,
      techStacks: row.techStacks ?? [],
      deadlineAt: row.deadlineAt ? new Date(row.deadlineAt) : null,
    };
    await prisma.publicJobPosting.upsert({
      where: { sourceKey: row.sourceKey },
      create: { sourceKey: row.sourceKey, ...data },
      update: data,
    });
  }

  return { saved: valid.length, errors };
};
