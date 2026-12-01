import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import Input from "../common/Input";
import Select from "../common/Select";
import Textarea from "../common/Textarea";
import Button from "../common/Button";
import type { Interview, InterviewInput } from "../../api/application";
import { INTERVIEW_TYPES, INTERVIEW_TYPE_LABEL } from "../../constants/application";
import { fromDateTimeInputValue, toDateTimeInputValue } from "../../utils/date";
import styles from "./ApplicationForm.module.css";

const TYPE_OPTIONS = INTERVIEW_TYPES.map((value) => ({ value, label: INTERVIEW_TYPE_LABEL[value] }));

// 길이·범위 제한은 서버 createInterviewSchema 와 같다
const interviewSchema = z.object({
  round: z
    .string()
    .min(1, "면접 차수를 입력해주세요.")
    .refine((value) => {
      const round = Number(value);
      return Number.isInteger(round) && round >= 1 && round <= 20;
    }, "면접 차수는 1~20 사이 정수로 입력해주세요."),
  type: z.enum(["ONLINE", "OFFLINE", "PHONE", "OTHER"]),
  // <input type="datetime-local"> "YYYY-MM-DDTHH:mm" (한국 시각)
  scheduledAt: z.string().min(1, "면접 일시를 입력해주세요."),
  location: z.string().trim().max(200, "장소는 200자 이하로 입력해주세요."),
  memo: z.string().trim().max(1000, "메모는 1000자 이하로 입력해주세요."),
});

type InterviewFormValues = z.infer<typeof interviewSchema>;

type InterviewFormProps = {
  /** 수정할 면접. 없으면 새로 추가 */
  initialData?: Interview;
  /** 새로 추가할 때 미리 채울 차수 */
  defaultRound?: number;
  submitting?: boolean;
  onSubmit: (data: InterviewInput) => void;
  onCancel: () => void;
};

const toFormValues = (data: Interview | undefined, defaultRound: number): InterviewFormValues => ({
  round: String(data?.round ?? defaultRound),
  type: data?.type ?? "ONLINE",
  scheduledAt: data ? toDateTimeInputValue(data.scheduledAt) : "",
  location: data?.location ?? "",
  memo: data?.memo ?? "",
});

export default function InterviewForm({
  initialData,
  defaultRound = 1,
  submitting = false,
  onSubmit,
  onCancel,
}: InterviewFormProps) {
  const isEdit = !!initialData;
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<InterviewFormValues>({
    resolver: zodResolver(interviewSchema),
    defaultValues: toFormValues(initialData, defaultRound),
  });

  const submit = (values: InterviewFormValues) => {
    onSubmit({
      round: Number(values.round),
      type: values.type,
      scheduledAt: fromDateTimeInputValue(values.scheduledAt),
      // 비운 칸은 null 로 보내 수정 때 기존 값을 지운다
      location: values.location || null,
      memo: values.memo || null,
    });
  };

  return (
    <form noValidate className={styles.form} onSubmit={(e) => void handleSubmit(submit)(e)}>
      <div className={styles.row}>
        <Input
          label="면접 차수"
          type="number"
          min={1}
          max={20}
          inputMode="numeric"
          error={errors.round?.message}
          {...register("round")}
        />
        <Select label="면접 유형" options={TYPE_OPTIONS} {...register("type")} />
      </div>
      <Input
        label="면접 일시"
        type="datetime-local"
        error={errors.scheduledAt?.message}
        {...register("scheduledAt")}
      />
      <Input
        label="장소"
        labelHint="선택"
        placeholder="예: 판교 본사 3층, 화상 링크"
        error={errors.location?.message}
        {...register("location")}
      />
      <Textarea
        label="메모"
        labelHint="선택"
        rows={3}
        placeholder="준비할 내용, 면접관 정보 등"
        error={errors.memo?.message}
        {...register("memo")}
      />
      <div className={styles.actions}>
        <Button type="button" variant="secondary" onClick={onCancel}>
          취소
        </Button>
        <Button type="submit" loading={submitting}>
          {isEdit ? "저장" : "추가"}
        </Button>
      </div>
    </form>
  );
}
