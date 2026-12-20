import { useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Link, useNavigate } from "react-router-dom";

import { register as registerUser } from "../api/auth";
import { getErrorMessage } from "../api/queryClient";
import type { ExperienceLevel } from "../types/auth";
import { EXPERIENCE_LEVELS, JOB_TITLE_OPTIONS, PROFILE_STACK_MAX, YEARS_INPUT_LEVELS } from "../constants/profile";
import AuthLayout from "../components/layouts/AuthLayout";
import Button from "../components/common/Button";
import Icon from "../components/common/Icon";
import Input from "../components/common/Input";
import PasswordInput from "../components/common/PasswordInput";
import SearchableCombobox from "../components/common/SearchableCombobox";
import Select from "../components/common/Select";
import StackPicker from "../components/common/StackPicker";
import styles from "./RegisterPage.module.css";

const registerSchema = z
  .object({
    email: z.string().email("올바른 이메일 형식을 입력해주세요."),
    password: z.string().min(8, "비밀번호는 8자 이상이어야 합니다."),
    passwordConfirm: z.string().min(1, "비밀번호를 다시 입력해주세요."),
    name: z.string().min(1, "이름을 입력해주세요."),
    nickname: z.string().min(1, "닉네임을 입력해주세요."),
    phone: z
      .string()
      .regex(/^01[0-9]{8,9}$/, "휴대폰 번호 형식이 올바르지 않습니다. (예: 01012345678)")
      .optional()
      .or(z.literal("")),
    jobTitle: z.string().optional(),
    experienceLevel: z.string().optional(),
    yearsOfExperience: z.string().optional(),
    interestedStack: z.array(z.string()).max(PROFILE_STACK_MAX).optional(),
    agreeTerms: z.boolean().refine((value) => value, "이용약관에 동의해주세요."),
    agreePrivacy: z.boolean().refine((value) => value, "개인정보처리방침에 동의해주세요."),
  })
  .refine((data) => data.password === data.passwordConfirm, {
    message: "비밀번호가 일치하지 않습니다.",
    path: ["passwordConfirm"],
  });

type RegisterFormValues = z.infer<typeof registerSchema>;

type PasswordStrength = { score: 0 | 1 | 2 | 3; label: string };

const getPasswordStrength = (password: string): PasswordStrength => {
  if (!password) return { score: 0, label: "" };

  const varietyCount = [
    /[a-z]/.test(password),
    /[A-Z]/.test(password),
    /[0-9]/.test(password),
    /[^a-zA-Z0-9]/.test(password),
  ].filter(Boolean).length;

  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12 && varietyCount >= 2) score += 1;
  if (varietyCount >= 3) score += 1;

  if (score <= 1) return { score: 1, label: "약함" };
  if (score === 2) return { score: 2, label: "보통" };
  return { score: 3, label: "강함" };
};

/** 화면 안내용. 필수 규칙은 registerSchema(8자 이상)이고 나머지는 권장 */
const PASSWORD_GUIDES: { label: string; test: (pw: string) => boolean; required?: boolean }[] = [
  { label: "8자 이상", test: (pw) => pw.length >= 8, required: true },
  { label: "영문 포함", test: (pw) => /[a-zA-Z]/.test(pw) },
  { label: "숫자 포함", test: (pw) => /[0-9]/.test(pw) },
];

export default function RegisterPage() {
  const navigate = useNavigate();
  const [submitError, setSubmitError] = useState("");

  const {
    register,
    handleSubmit,
    control,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { interestedStack: [], agreeTerms: false, agreePrivacy: false },
  });

  const password = watch("password") ?? "";
  const experienceLevel = watch("experienceLevel");
  const strength = getPasswordStrength(password);

  const onSubmit = async (values: RegisterFormValues) => {
    setSubmitError("");
    try {
      await registerUser({
        email: values.email,
        password: values.password,
        name: values.name,
        nickname: values.nickname,
        phone: values.phone || undefined,
        jobTitle: values.jobTitle || undefined,
        experienceLevel: values.experienceLevel
          ? (values.experienceLevel as ExperienceLevel)
          : undefined,
        yearsOfExperience: values.yearsOfExperience
          ? Number(values.yearsOfExperience)
          : undefined,
        interestedStack: values.interestedStack,
        // 스키마에서 둘 다 true 인지 확인했다
        agreeTerms: true,
        agreePrivacy: true,
      });
      navigate("/login", { state: { registered: true } });
    } catch (error) {
      // 서버 안내(중복 이메일·탈퇴 처리 중인 계정의 복구 안내 등)를 그대로 보여 준다
      setSubmitError(getErrorMessage(error, "이미 사용 중인 이메일이거나 요청 처리 중 오류가 발생했습니다."));
    }
  };

  return (
    <AuthLayout wide>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1 className={styles.title}>회원가입</h1>
          <p className={styles.subtitle}>몇 가지 정보만 입력하면 바로 시작할 수 있어요.</p>
        </div>

        <form
          noValidate
          onSubmit={(e) => void handleSubmit(onSubmit)(e)}
          className={styles.form}
        >
          {/* ── 1. 계정 정보 ── */}
          <fieldset className={styles.section}>
            <legend className={styles.sectionTitle}>
              <span className={`${styles.sectionStep} num`}>1</span>
              계정 정보
            </legend>

            <Input
              label="이메일"
              type="email"
              icon="mail"
              autoComplete="email"
              placeholder="example@email.com"
              error={errors.email?.message}
              {...register("email")}
            />

            <div className={styles.field}>
              <PasswordInput
                label="비밀번호"
                icon="lock"
                autoComplete="new-password"
                placeholder="8자 이상"
                error={errors.password?.message}
                {...register("password")}
              />
              {password && (
                <div className={styles.strengthMeter}>
                  <div className={styles.strengthBars} aria-hidden="true">
                    {[1, 2, 3].map((level) => (
                      <span
                        key={level}
                        className={`${styles.strengthBar} ${
                          level <= strength.score ? styles[`strength${strength.score}`] : ""
                        }`}
                      />
                    ))}
                  </div>
                  <span className={styles.strengthLabel}>보안 강도 {strength.label}</span>
                </div>
              )}
              <ul className={styles.guides} aria-label="비밀번호 안내">
                {PASSWORD_GUIDES.map((guide) => {
                  const met = guide.test(password);
                  return (
                    <li key={guide.label} className={`${styles.guide} ${met ? styles.guideMet : ""}`}>
                      <Icon name={met ? "checkCircle" : "info"} size={14} />
                      {guide.label}
                      {!guide.required && <span className={styles.guideOptional}>(권장)</span>}
                      <span className="sr-only">{met ? " 충족" : " 미충족"}</span>
                    </li>
                  );
                })}
              </ul>
            </div>

            <PasswordInput
              label="비밀번호 확인"
              icon="lock"
              autoComplete="new-password"
              placeholder="비밀번호 재입력"
              error={errors.passwordConfirm?.message}
              {...register("passwordConfirm")}
            />
          </fieldset>

          {/* ── 2. 기본 정보 ── */}
          <fieldset className={styles.section}>
            <legend className={styles.sectionTitle}>
              <span className={`${styles.sectionStep} num`}>2</span>
              기본 정보
            </legend>

            <div className={styles.row}>
              <Input
                label="이름"
                autoComplete="name"
                placeholder="홍길동"
                error={errors.name?.message}
                {...register("name")}
              />
              <Input
                label="닉네임"
                autoComplete="nickname"
                placeholder="다른 사용자에게 보일 이름"
                error={errors.nickname?.message}
                {...register("nickname")}
              />
            </div>

            <Input
              label="휴대폰 번호"
              labelHint="선택"
              type="tel"
              icon="phone"
              autoComplete="tel"
              inputMode="numeric"
              placeholder="01012345678"
              error={errors.phone?.message}
              hint="등록해두면 이메일(아이디)을 잊었을 때 문자 인증으로 찾을 수 있습니다."
              {...register("phone")}
            />
          </fieldset>

          {/* ── 3. 커리어 정보 (선택) ── */}
          <fieldset className={styles.section}>
            <legend className={styles.sectionTitle}>
              <span className={`${styles.sectionStep} num`}>3</span>
              커리어 정보
              <span className={styles.sectionOptional}>선택</span>
            </legend>
            <p className={styles.sectionDesc}>지금 건너뛰고 나중에 입력해도 됩니다.</p>

            <div className={styles.field}>
              <label htmlFor="register-job-title" className={styles.label}>
                현재/희망 직무
              </label>
              <Controller
                control={control}
                name="jobTitle"
                render={({ field }) => (
                  <SearchableCombobox
                    id="register-job-title"
                    options={JOB_TITLE_OPTIONS}
                    value={field.value ?? ""}
                    onChange={field.onChange}
                    placeholder="검색하거나 직접 입력하세요"
                  />
                )}
              />
            </div>

            <div className={styles.row}>
              <Controller
                control={control}
                name="experienceLevel"
                render={({ field }) => (
                  <Select
                    {...field}
                    value={field.value ?? ""}
                    label="경력 수준"
                    placeholder="선택 안 함"
                    options={EXPERIENCE_LEVELS}
                  />
                )}
              />

              {YEARS_INPUT_LEVELS.includes(experienceLevel as ExperienceLevel) && (
                <Input
                  label="경력 연차"
                  type="number"
                  min={0}
                  max={60}
                  placeholder="예: 3"
                  {...register("yearsOfExperience")}
                />
              )}
            </div>

            <Controller
              control={control}
              name="interestedStack"
              render={({ field }) => (
                <StackPicker value={field.value ?? []} onChange={field.onChange} max={PROFILE_STACK_MAX} />
              )}
            />
          </fieldset>

          {/* ── 4. 약관 동의 (필수) ── */}
          <fieldset className={styles.section}>
            <legend className={styles.sectionTitle}>
              <span className={`${styles.sectionStep} num`}>4</span>
              약관 동의
            </legend>

            <div className={styles.agreements}>
              <div className={styles.agreement}>
                <label className={styles.checkRow}>
                  <input type="checkbox" className={styles.checkbox} {...register("agreeTerms")} />
                  <span>[필수] 이용약관에 동의합니다</span>
                </label>
                <Link to="/terms" target="_blank" rel="noopener noreferrer" className={styles.link}>
                  보기 <span className="sr-only">(이용약관, 새 창)</span>
                </Link>
              </div>
              {errors.agreeTerms && (
                <p className={styles.fieldError} role="alert">
                  {errors.agreeTerms.message}
                </p>
              )}
              <div className={styles.agreement}>
                <label className={styles.checkRow}>
                  <input type="checkbox" className={styles.checkbox} {...register("agreePrivacy")} />
                  <span>[필수] 개인정보처리방침에 동의합니다</span>
                </label>
                <Link to="/privacy" target="_blank" rel="noopener noreferrer" className={styles.link}>
                  보기 <span className="sr-only">(개인정보처리방침, 새 창)</span>
                </Link>
              </div>
              {errors.agreePrivacy && (
                <p className={styles.fieldError} role="alert">
                  {errors.agreePrivacy.message}
                </p>
              )}
            </div>
          </fieldset>

          {submitError && (
            <p className={styles.error} role="alert">
              <Icon name="alertCircle" size={16} />
              {submitError}
            </p>
          )}

          <Button type="submit" fullWidth loading={isSubmitting} className={styles.submit}>
            회원가입
          </Button>
        </form>

        <p className={styles.footer}>
          이미 계정이 있으신가요?{" "}
          <Link to="/login" className={styles.link}>
            로그인
          </Link>
        </p>
        <p className={styles.footer}>
          <Link to="/terms" className={styles.link}>
            이용약관
          </Link>
          {" · "}
          <Link to="/privacy" className={styles.link}>
            개인정보처리방침
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
