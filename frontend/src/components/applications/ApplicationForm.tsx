import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Input from "../common/Input";
import Select from "../common/Select";
import Button from "../common/Button";
import type { ApplicationStatus } from "../../api/application";
import { APPLICATION_STATUSES, APPLICATION_STATUS_LABEL } from "../../constants/application";
import { fromDateTimeInputValue, toDateKey, toDateTimeInputValue } from "../../utils/date";
import styles from "./ApplicationForm.module.css";

const STATUS_OPTIONS = APPLICATION_STATUSES.map((value) => ({
  value,
  label: APPLICATION_STATUS_LABEL[value],
}));

const applicationSchema = z.object({
  companyName: z.string().min(1, "회사명을 입력해주세요."),
  position: z.string().min(1, "포지션을 입력해주세요."),
  status: z.enum(["APPLIED", "DOCUMENT_PASS", "INTERVIEW", "FINAL_PASS", "REJECTED"]),
  // <input type="date"> "YYYY-MM-DD", <input type="datetime-local"> "YYYY-MM-DDTHH:mm" (한국 시각)
  deadlineAt: z.string(),
  interviewAt: z.string(),
  memo: z.string().optional(),
});

type ApplicationFormValues = z.infer<typeof applicationSchema>;

/**
 * 제출 값. 날짜는 서버로 보낼 형태로 바꿔서 준다.
 * - 새로 만들 때: 비운 날짜는 undefined (보내지 않음)
 * - 수정할 때: 비운 날짜는 null (입력했던 날짜를 지움)
 */
export type ApplicationFormData = {
  companyName: string;
  position: string;
  status: ApplicationStatus;
  deadlineAt?: string | null;
  interviewAt?: string | null;
  memo?: string;
};

/** 수정할 지원 내역 (서버 값 그대로: 날짜는 ISO 또는 null) */
type ApplicationInitialData = {
  companyName: string;
  position: string;
  status: ApplicationStatus;
  deadlineAt?: string | null;
  interviewAt?: string | null;
  memo?: string;
};

type ApplicationFormProps = {
  onSubmit: (data: ApplicationFormData) => void;
  onCancel?: () => void;
  initialData?: ApplicationInitialData;
};

const toFormValues = (data?: ApplicationInitialData): ApplicationFormValues => ({
  companyName: data?.companyName ?? "",
  position: data?.position ?? "",
  status: data?.status ?? "APPLIED",
  deadlineAt: data?.deadlineAt ? toDateKey(data.deadlineAt) : "",
  interviewAt: data?.interviewAt ? toDateTimeInputValue(data.interviewAt) : "",
  memo: data?.memo ?? "",
});

export default function ApplicationForm({
  onSubmit: onFormSubmit,
  onCancel,
  initialData,
}: ApplicationFormProps) {
  const isEdit = !!initialData;
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ApplicationFormValues>({
    resolver: zodResolver(applicationSchema),
    defaultValues: toFormValues(initialData),
  });

  const submit = (values: ApplicationFormValues) => {
    const empty = isEdit ? null : undefined;
    onFormSubmit({
      companyName: values.companyName,
      position: values.position,
      status: values.status,
      deadlineAt: values.deadlineAt || empty,
      interviewAt: values.interviewAt ? fromDateTimeInputValue(values.interviewAt) : empty,
      memo: values.memo || undefined,
    });
  };

  return (
    <form noValidate className={styles.form} onSubmit={(e) => void handleSubmit(submit)(e)}>
      <div className={styles.row}>
        <Input
          label="회사명"
          placeholder="회사명을 입력하세요"
          error={errors.companyName?.message}
          {...register("companyName")}
        />
        <Input
          label="포지션"
          placeholder="예: 프론트엔드 개발자"
          error={errors.position?.message}
          {...register("position")}
        />
      </div>
      <Select label="전형 단계" options={STATUS_OPTIONS} {...register("status")} />
      <div className={styles.row}>
        <Input label="공고 마감일" labelHint="선택" type="date" {...register("deadlineAt")} />
        <Input label="면접 일시" labelHint="선택" type="datetime-local" {...register("interviewAt")} />
      </div>
      <Input
        label="메모"
        placeholder="메모 (선택)"
        error={errors.memo?.message}
        {...register("memo")}
      />
      <div className={styles.actions}>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            취소
          </Button>
        )}
        <Button type="submit">{isEdit ? "저장" : "추가"}</Button>
      </div>
    </form>
  );
}
