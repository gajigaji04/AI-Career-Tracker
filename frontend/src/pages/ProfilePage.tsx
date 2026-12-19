import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import type { Me, UpdateProfileInput } from "../api/auth";
import type { ExperienceLevel } from "../types/auth";
import { EXPERIENCE_LEVELS, JOB_TITLE_OPTIONS, PROFILE_STACK_MAX, YEARS_INPUT_LEVELS } from "../constants/profile";
import { useMe, useUpdateProfile } from "../hooks/useMe";
import { formatDateLabel, toDateKey } from "../utils/date";
import PageHeader from "../components/common/PageHeader";
import PageState from "../components/common/PageState";
import Card from "../components/common/Card";
import Input from "../components/common/Input";
import Select from "../components/common/Select";
import SearchableCombobox from "../components/common/SearchableCombobox";
import StackPicker from "../components/common/StackPicker";
import Button from "../components/common/Button";
import ChangePasswordCard from "../components/profile/ChangePasswordCard";
import DeleteAccountCard from "../components/profile/DeleteAccountCard";
import DataExportCard from "../components/profile/DataExportCard";
import OAuthAccountsCard from "../components/profile/OAuthAccountsCard";
import styles from "./ProfilePage.module.css";

// 길이 제한은 서버 updateProfileSchema 와 같다
const profileSchema = z
  .object({
    name: z.string().trim().min(1, "이름을 입력해주세요.").max(50, "이름은 50자 이하로 입력해주세요."),
    nickname: z.string().trim().min(1, "닉네임을 입력해주세요.").max(30, "닉네임은 30자 이하로 입력해주세요."),
    jobTitle: z.string().trim().max(100, "희망 직무는 100자 이하로 입력해주세요."),
    experienceLevel: z.string(),
    yearsOfExperience: z.string().trim(),
    interestedStack: z.array(z.string()).max(PROFILE_STACK_MAX),
    reminderEnabled: z.boolean(),
  })
  .superRefine((values, ctx) => {
    if (!YEARS_INPUT_LEVELS.includes(values.experienceLevel as ExperienceLevel) || !values.yearsOfExperience) return;
    const years = Number(values.yearsOfExperience);
    if (!Number.isInteger(years) || years < 0 || years > 60) {
      ctx.addIssue({
        code: "custom",
        path: ["yearsOfExperience"],
        message: "경력 연차는 0~60 사이 정수로 입력해주세요.",
      });
    }
  });

type ProfileFormValues = z.infer<typeof profileSchema>;

const toFormValues = (me: Me): ProfileFormValues => ({
  name: me.name,
  nickname: me.nickname,
  jobTitle: me.jobTitle ?? "",
  experienceLevel: me.experienceLevel ?? "",
  yearsOfExperience: me.yearsOfExperience != null ? String(me.yearsOfExperience) : "",
  interestedStack: me.interestedStack,
  reminderEnabled: me.reminderEnabled,
});

/** 폼 값 → PATCH /auth/me 요청. 비운 선택 항목은 null 로 보내 지운다 */
const toRequest = (values: ProfileFormValues): UpdateProfileInput => {
  const level = values.experienceLevel ? (values.experienceLevel as ExperienceLevel) : null;
  const hasYears = level !== null && YEARS_INPUT_LEVELS.includes(level) && values.yearsOfExperience !== "";

  return {
    name: values.name,
    nickname: values.nickname,
    jobTitle: values.jobTitle || null,
    experienceLevel: level,
    // 연차 입력칸이 없는 경력 수준으로 바꾸면 저장된 연차도 지운다
    yearsOfExperience: hasYears ? Number(values.yearsOfExperience) : null,
    interestedStack: values.interestedStack,
    reminderEnabled: values.reminderEnabled,
  };
};

export default function ProfilePage() {
  const meQuery = useMe();
  const updateMutation = useUpdateProfile();
  const me = meQuery.data?.data;

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isDirty },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      name: "",
      nickname: "",
      jobTitle: "",
      experienceLevel: "",
      yearsOfExperience: "",
      interestedStack: [],
      reminderEnabled: false,
    },
  });

  // 서버 값이 들어오거나 바뀌면(저장 후 다시 조회) 폼을 그 값으로 맞춘다
  useEffect(() => {
    if (me) reset(toFormValues(me));
  }, [me, reset]);

  const experienceLevel = useWatch({ control, name: "experienceLevel" });

  const onSubmit = (values: ProfileFormValues) => {
    updateMutation.mutate(toRequest(values));
  };

  return (
    <div className={styles.page}>
      <PageHeader
        title="내 프로필"
        description="커리어 정보는 AI 자기소개서·면접 질문·공고 적합도 분석에 반영됩니다."
      />

      <PageState
        isLoading={meQuery.isLoading}
        isError={meQuery.isError || (!meQuery.isLoading && !me)}
        onRetry={() => void meQuery.refetch()}
      >
        {me && (
          <div className={styles.sections}>
            <form noValidate onSubmit={(e) => void handleSubmit(onSubmit)(e)} className={styles.form}>
              <Card title="계정 정보" description="이메일은 로그인 아이디라 여기서 바꿀 수 없습니다.">
                <dl className={styles.accountList}>
                  <div className={styles.accountItem}>
                    <dt>이메일</dt>
                    <dd>{me.email}</dd>
                  </div>
                  <div className={styles.accountItem}>
                    <dt>가입일</dt>
                    <dd className="num">{formatDateLabel(toDateKey(me.createdAt))}</dd>
                  </div>
                </dl>
              </Card>

              <Card title="기본 정보">
                <div className={styles.row}>
                  <Input
                    label="이름"
                    autoComplete="name"
                    error={errors.name?.message}
                    {...register("name")}
                  />
                  <Input
                    label="닉네임"
                    autoComplete="nickname"
                    error={errors.nickname?.message}
                    {...register("nickname")}
                  />
                </div>
              </Card>

              <Card title="커리어 정보" description="비워 두어도 AI 기능은 그대로 쓸 수 있습니다.">
                <div className={styles.fields}>
                  <div className={styles.field}>
                    <label htmlFor="profile-job-title" className={styles.label}>
                      현재/희망 직무
                    </label>
                    <Controller
                      control={control}
                      name="jobTitle"
                      render={({ field }) => (
                        <SearchableCombobox
                          id="profile-job-title"
                          options={JOB_TITLE_OPTIONS}
                          value={field.value}
                          onChange={field.onChange}
                          placeholder="검색하거나 직접 입력하세요"
                        />
                      )}
                    />
                    {errors.jobTitle?.message && (
                      <p className={styles.error} role="alert">
                        {errors.jobTitle.message}
                      </p>
                    )}
                  </div>

                  <div className={styles.row}>
                    <Select
                      label="경력 수준"
                      placeholder="선택 안 함"
                      options={EXPERIENCE_LEVELS}
                      {...register("experienceLevel")}
                    />
                    {YEARS_INPUT_LEVELS.includes(experienceLevel as ExperienceLevel) && (
                      <Input
                        label="경력 연차"
                        type="number"
                        min={0}
                        max={60}
                        placeholder="예: 3"
                        error={errors.yearsOfExperience?.message}
                        {...register("yearsOfExperience")}
                      />
                    )}
                  </div>

                  <Controller
                    control={control}
                    name="interestedStack"
                    render={({ field }) => (
                      <StackPicker value={field.value} onChange={field.onChange} max={PROFILE_STACK_MAX} />
                    )}
                  />
                </div>
              </Card>

              <Card
                title="알림"
                description="켜면 지원 마감일·면접 하루 전에 알림을 받도록 설정합니다. 기본은 꺼짐입니다."
              >
                <label className={styles.checkRow}>
                  <input type="checkbox" className={styles.checkbox} {...register("reminderEnabled")} />
                  <span>마감일·면접 D-1 리마인더 받기</span>
                </label>
                <p className={styles.hint}>메일 발송 기능은 아직 준비 중이라 지금은 발송되지 않습니다.</p>
              </Card>

              <div className={styles.actions}>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={!isDirty || updateMutation.isPending}
                  onClick={() => reset(toFormValues(me))}
                >
                  되돌리기
                </Button>
                <Button type="submit" loading={updateMutation.isPending} disabled={!isDirty}>
                  저장
                </Button>
              </div>
            </form>

            {/* 프로필 폼과 따로 저장되므로 폼 밖에 둔다 */}
            <DataExportCard />
            <OAuthAccountsCard hasPassword={me.hasPassword} />
            {/* 비밀번호를 처음 설정하면 폼 규칙이 바뀌므로 key 로 새로 만든다 */}
            <ChangePasswordCard key={String(me.hasPassword)} hasPassword={me.hasPassword} />
            <DeleteAccountCard email={me.email} hasPassword={me.hasPassword} />
          </div>
        )}
      </PageState>
    </div>
  );
}
