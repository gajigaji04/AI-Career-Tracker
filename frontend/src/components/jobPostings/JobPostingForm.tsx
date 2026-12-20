import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Input from "../common/Input";
import Textarea from "../common/Textarea";
import Button from "../common/Button";
import { JOB_POSTING_CONTENT_MAX } from "../../api/jobPosting";
import { toDateKey } from "../../utils/date";
import styles from "./JobPostingForm.module.css";

// 서버 검증(jobPosting.validation.ts)과 같은 규칙
const jobPostingSchema = z.object({
  companyName: z.string().trim().min(1, "회사명을 입력해주세요.").max(100, "100자 이하로 입력해주세요."),
  position: z.string().trim().min(1, "직무명을 입력해주세요.").max(100, "100자 이하로 입력해주세요."),
  url: z
    .string()
    .trim()
    .max(2000, "URL 은 2000자 이하로 입력해주세요.")
    .refine((value) => value === "" || /^https?:\/\/\S+$/i.test(value), "http:// 또는 https:// 로 시작하는 주소를 입력해주세요."),
  // <input type="date"> "YYYY-MM-DD"
  deadlineAt: z.string(),
  content: z
    .string()
    .trim()
    .min(1, "공고 본문을 입력해주세요.")
    .max(JOB_POSTING_CONTENT_MAX, `공고 본문은 ${JOB_POSTING_CONTENT_MAX.toLocaleString("ko-KR")}자 이하로 입력해주세요.`),
});

type JobPostingFormValues = z.infer<typeof jobPostingSchema>;

/**
 * 제출 값.
 * - 새로 만들 때: 비운 URL·마감일은 undefined (보내지 않음)
 * - 수정할 때: 비운 URL·마감일은 null (입력했던 값을 지움)
 */
export type JobPostingFormData = {
  companyName: string;
  position: string;
  url?: string | null;
  deadlineAt?: string | null;
  content: string;
};

/** 수정할 공고 (서버 값 그대로) */
type JobPostingInitialData = {
  companyName: string;
  position: string;
  url: string | null;
  deadlineAt: string | null;
  content: string;
};

type JobPostingFormProps = {
  onSubmit: (data: JobPostingFormData) => void;
  onCancel?: () => void;
  initialData?: JobPostingInitialData;
  submitting?: boolean;
};

const toFormValues = (data?: JobPostingInitialData): JobPostingFormValues => ({
  companyName: data?.companyName ?? "",
  position: data?.position ?? "",
  url: data?.url ?? "",
  deadlineAt: data?.deadlineAt ? toDateKey(data.deadlineAt) : "",
  content: data?.content ?? "",
});

export default function JobPostingForm({ onSubmit, onCancel, initialData, submitting = false }: JobPostingFormProps) {
  const isEdit = !!initialData;
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<JobPostingFormValues>({
    resolver: zodResolver(jobPostingSchema),
    defaultValues: toFormValues(initialData),
  });

  const contentLength = useWatch({ control, name: "content" }).trim().length;

  const submit = (values: JobPostingFormValues) => {
    const empty = isEdit ? null : undefined;
    onSubmit({
      companyName: values.companyName,
      position: values.position,
      url: values.url || empty,
      deadlineAt: values.deadlineAt || empty,
      content: values.content,
    });
  };

  return (
    <form noValidate className={styles.form} onSubmit={(e) => void handleSubmit(submit)(e)}>
      <div className={styles.row}>
        <Input label="회사명" placeholder="회사명을 입력하세요" error={errors.companyName?.message} {...register("companyName")} />
        <Input label="직무명" placeholder="예: 프론트엔드 개발자" error={errors.position?.message} {...register("position")} />
      </div>
      <div className={styles.row}>
        <Input
          label="공고 URL"
          labelHint="선택"
          type="url"
          placeholder="https://"
          error={errors.url?.message}
          {...register("url")}
        />
        <Input label="마감일" labelHint="선택" type="date" {...register("deadlineAt")} />
      </div>
      <Textarea
        label="공고 본문"
        placeholder="자격 요건·우대 사항·기술 스택 등 공고 내용을 붙여 넣으세요."
        rows={10}
        error={errors.content?.message}
        hint={
          <span className="num">
            {contentLength.toLocaleString("ko-KR")} / {JOB_POSTING_CONTENT_MAX.toLocaleString("ko-KR")}자 · AI 적합도
            분석에 본문 전체가 사용됩니다.
          </span>
        }
        {...register("content")}
      />
      <div className={styles.actions}>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            취소
          </Button>
        )}
        <Button type="submit" loading={submitting}>
          {isEdit ? "저장" : "등록"}
        </Button>
      </div>
    </form>
  );
}
