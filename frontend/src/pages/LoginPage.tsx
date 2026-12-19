import { useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { login } from "../api/auth";
import { oauthErrorMessage } from "../api/oauth";
import SocialLoginButtons from "../components/auth/SocialLoginButtons";
import { ME_QUERY_KEY } from "../hooks/useMe";
import { getRedirectPath } from "../routes/redirect";
import type { LoginRedirectState } from "../routes/redirect";
import AuthLayout from "../components/layouts/AuthLayout";
import Button from "../components/common/Button";
import Icon from "../components/common/Icon";
import Input from "../components/common/Input";
import PasswordInput from "../components/common/PasswordInput";
import styles from "./LoginPage.module.css";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const state = location.state as
    | ({ registered?: boolean; passwordReset?: boolean; accountDeleted?: boolean } & LoginRedirectState)
    | null;
  const redirectPath = getRedirectPath(state?.from);
  const justRegistered = Boolean(state?.registered);
  const justResetPassword = Boolean(state?.passwordReset);
  const justDeletedAccount = Boolean(state?.accountDeleted);
  // 소셜 로그인 실패는 서버가 /login?oauthError=<코드> 로 돌려보낸다
  const [searchParams] = useSearchParams();
  const oauthError = oauthErrorMessage(searchParams.get("oauthError"));

  const handleSubmit = async () => {
    setError("");
    setIsLoading(true);

    try {
      await login(email, password);
      // 로그인 전에 받은 "세션 없음" 결과를 새 세션으로 갱신해야 라우트 가드가 통과시킨다
      await queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
      navigate(redirectPath, { replace: true });
    } catch {
      setError("이메일 또는 비밀번호가 올바르지 않습니다.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthLayout>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1 className={styles.title}>로그인</h1>
          <p className={styles.subtitle}>다시 오신 걸 환영해요. 계정 정보를 입력해주세요.</p>
        </div>

        {justRegistered && (
          <p className={styles.success} role="status">
            <Icon name="checkCircle" size={16} />
            회원가입이 완료됐습니다. 로그인해주세요.
          </p>
        )}
        {justResetPassword && (
          <p className={styles.success} role="status">
            <Icon name="checkCircle" size={16} />
            비밀번호가 재설정됐습니다. 새 비밀번호로 로그인해주세요.
          </p>
        )}
        {oauthError && (
          <p className={`${styles.error} ${styles.notice}`} role="alert">
            <Icon name="alertCircle" size={16} />
            {oauthError}
          </p>
        )}
        {justDeletedAccount && (
          <p className={styles.success} role="status">
            <Icon name="checkCircle" size={16} />
            회원 탈퇴가 완료됐습니다. 그동안 이용해 주셔서 감사합니다.
          </p>
        )}

        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void handleSubmit();
          }}
          className={styles.form}
        >
          <Input
            large
            label="이메일"
            type="email"
            icon="mail"
            autoComplete="email"
            placeholder="example@email.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />

          <PasswordInput
            large
            label="비밀번호"
            icon="lock"
            placeholder="비밀번호를 입력하세요"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <div className={styles.helperLinks}>
            <Link to="/find-email" className={styles.forgotLink}>
              아이디 찾기
            </Link>
            <span className={styles.helperDivider} aria-hidden="true" />
            <Link to="/forgot-password" className={styles.forgotLink}>
              비밀번호 찾기
            </Link>
          </div>

          {error && (
            <p className={styles.error} role="alert">
              <Icon name="alertCircle" size={16} />
              {error}
            </p>
          )}

          <Button type="submit" fullWidth loading={isLoading} className={styles.submit}>
            로그인
          </Button>
        </form>

        <SocialLoginButtons />

        <p className={styles.footer}>
          아직 계정이 없으신가요?{" "}
          <Link to="/register" className={styles.link}>
            회원가입
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
