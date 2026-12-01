import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Input from "../common/Input";
import Select from "../common/Select";
import Button from "../common/Button";
import type { ApplicationStatus } from "../../api/application";
import { APPLICATION_STATUSES, APPLICATION_STATUS_LABEL } from "../../constants/application";
import { toDateKey } from "../../utils/date";
import styles from "./ApplicationForm.module.css";

const STATUS_OPTIONS = APPLICATION_STATUSES.map((value) => ({
  value,
  label: APPLICATION_STATUS_LABEL[value],
}));

const applicationSchema = z.object({
  companyName: z.string().min(1, "회사명을 입력해주세요."),
  position: z.string().min(1, "포지션을 입력해주세요."),
  status: z.enum(["APPLIED", "DOCUMENT_PASS", "INTERVIEW", "FINAL_PASS", "REJECTED"]),
  // <input type="date"> "YYYY-MM-DD" (한국 날짜)
  deadlineAt: z.string(),
  memo: z.string().optional(),
  statusMemo: z.string().trim().max(500, "단계 변경 메모는 500자 이하로 입력해주세요."),
});

type ApplicationFormValues = z.infer<typeof applicationSchema>;

/**
 * 제출 값. 날짜는 서버로 보낼 형태로 바꿔서 준다.
 * - 새로 만들 때: 비운 날짜는 undefined (보내지 않음)
 * - 수정할 때: 비운 날짜는 null (입력했던 날짜를 지움)
 * 면접 일정은 지원 내역 상세 화면에서 여러 건 관리한다.
 */
export type ApplicationFormData = {
  companyName: string;
  position: string;
  status: ApplicationStatus;
  deadlineAt?: string | null;
  memo?: string;
  /** 수정 때 단계를 바꾸면 변경 기록에 남길 메모 */
  statusMemo?: string;
};

/** 수정할 지원 내역 (서버 값 그대로: 날짜는 ISO 또는 null) */
type ApplicationInitialData = {
  companyName: string;
  position: string;
  status: ApplicationStatus;
  deadlineAt?: string | null;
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
  memo: data?.memo ?? "",
  statusMemo: "",
});

export default function ApplicationForm({
  onSubmit: onFormSubmit,
  onCancel,
  initialData,
}: ApplicationFormProps) {
  const isEdit = !!initialData;
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ApplicationFormValues>({
    resolver: zodResolver(applicationSchema),
    defaultValues: toFormValues(initialData),
  });

  // 수정 중 단계를 바꾸면 변경 기록에 남길 메모 칸을 보여 준다
  const status = useWatch({ control, name: "status" });
  const isStatusChanged = isEdit && status !== initialData?.status;

  const submit = (values: ApplicationFormValues) => {
    const empty = isEdit ? null : undefined;
    onFormSubmit({
      companyName: values.companyName,
      position: values.position,
      status: values.status,
      deadlineAt: values.deadlineAt || empty,
      memo: values.memo || undefined,
      ...(isStatusChanged && values.statusMemo ? { statusMemo: values.statusMemo } : {}),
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
      <div className={styles.row}>
        <Select label="전형 단계" options={STATUS_OPTIONS} {...register("status")} />
        <Input label="공고 마감일" labelHint="선택" type="date" {...register("deadlineAt")} />
      </div>
      {isStatusChanged && (
        <Input
          label="단계 변경 메모"
          labelHint="선택"
          placeholder="예: 서류 합격 메일 받음"
          hint="단계 변경 기록에 함께 남습니다."
          error={errors.statusMemo?.message}
          {...register("statusMemo")}
        />
      )}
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
