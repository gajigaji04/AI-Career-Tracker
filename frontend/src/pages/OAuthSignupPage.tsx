import { Link } from "react-router-dom";
import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";

import { OAUTH_PROVIDER_LABELS, toProviderKey } from "../api/oauth";
import { getErrorMessage } from "../api/queryClient";
import { useCompleteOAuthSignup, usePendingOAuthSignup } from "../hooks/useOAuth";
import AuthLayout from "../components/layouts/AuthLayout";
import PageState from "../components/common/PageState";
import Button from "../components/common/Button";
import Icon from "../components/common/Icon";
import Input from "../components/common/Input";
import loginStyles from "./LoginPage.module.css";
import styles from "./OAuthSignupPage.module.css";

// 길이 제한·필수 동의는 서버 oauthCompleteSchema 와 같다
const signupSchema = z.object({
  name: z.string().trim().min(1, "이름을 입력해주세요.").max(50, "이름은 50자 이하로 입력해주세요."),
  nickname: z.string().trim().min(1, "닉네임을 입력해주세요.").max(30, "닉네임은 30자 이하로 입력해주세요."),
  agreeTerms: z.boolean().refine((value) => value, "이용약관에 동의해주세요."),
  agreePrivacy: z.boolean().refine((value) => value, "개인정보처리방침에 동의해주세요."),
});

type SignupFormValues = z.infer<typeof signupSchema>;

/**
 * 소셜 가입 완료 (/oauth/signup). 제공자가 확인한 이메일은 서버가 보관하고(가입 대기 쿠키 15분),
 * 여기서는 이름·닉네임·필수 약관 동의만 받는다. 완료하면 me 가 갱신돼 GuestOnly 가 앱으로 보낸다.
 */
export default function OAuthSignupPage() {
  const pendingQuery = usePendingOAuthSignup();
  const complete = useCompleteOAuthSignup();
  const pending = pendingQuery.data?.data;

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<SignupFormValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: "", nickname: "", agreeTerms: false, agreePrivacy: false },
  });

  // 제공자가 준 이름으로 미리 채운다
  useEffect(() => {
    if (pending?.name) reset({ name: pending.name, nickname: "", agreeTerms: false, agreePrivacy: false });
  }, [pending?.name, reset]);

  const onSubmit = (values: SignupFormValues) => {
    complete.mutate({ name: values.name, nickname: values.nickname, agreeTerms: true, agreePrivacy: true });
  };

  return (
    <AuthLayout>
      <div className={loginStyles.card}>
        <div className={loginStyles.header}>
          <h1 className={loginStyles.title}>소셜 계정으로 가입</h1>
          <p className={loginStyles.subtitle}>몇 가지만 입력하면 가입이 끝나요.</p>
        </div>

        <PageState
          isLoading={pendingQuery.isPending}
          isError={pendingQuery.isError}
          errorMessage="가입 정보가 없거나 만료되었습니다. 소셜 로그인을 다시 시도해주세요."
        >
          {pending && (
            <form noValidate className={loginStyles.form} onSubmit={(e) => void handleSubmit(onSubmit)(e)}>
              <dl className={styles.summary}>
                <div>
                  <dt>로그인 방식</dt>
                  <dd>{OAUTH_PROVIDER_LABELS[toProviderKey(pending.provider)]}</dd>
                </div>
                <div>
                  <dt>이메일</dt>
                  <dd>{pending.email}</dd>
                </div>
              </dl>

              <Input large label="이름" autoComplete="name" error={errors.name?.message} {...register("name")} />
              <Input
                large
                label="닉네임"
                autoComplete="nickname"
                error={errors.nickname?.message}
                {...register("nickname")}
              />

              <div className={styles.agreements}>
                <div className={styles.agreement}>
                  <label className={styles.checkRow}>
                    <input type="checkbox" className={styles.checkbox} {...register("agreeTerms")} />
                    <span>[필수] 이용약관에 동의합니다</span>
                  </label>
                  <Link to="/terms" target="_blank" rel="noopener noreferrer" className={loginStyles.link}>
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
                  <Link to="/privacy" target="_blank" rel="noopener noreferrer" className={loginStyles.link}>
                    보기 <span className="sr-only">(개인정보처리방침, 새 창)</span>
                  </Link>
                </div>
                {errors.agreePrivacy && (
                  <p className={styles.fieldError} role="alert">
                    {errors.agreePrivacy.message}
                  </p>
                )}
              </div>

              {complete.isError && (
                <p className={loginStyles.error} role="alert">
                  <Icon name="alertCircle" size={16} />
                  {getErrorMessage(complete.error, "가입에 실패했습니다. 다시 시도해주세요.")}
                </p>
              )}

              <Button type="submit" fullWidth loading={complete.isPending} className={loginStyles.submit}>
                가입하기
              </Button>
            </form>
          )}
        </PageState>

        <p className={loginStyles.footer}>
          <Link to="/login" className={loginStyles.link}>
            로그인 화면으로
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
