import { Link } from "react-router-dom";
import AuthLayout from "../components/layouts/AuthLayout";
import Icon from "../components/common/Icon";
import styles from "./LoginPage.module.css";

/**
 * 소셜 로그인 완료 후 서버가 보내는 화면 (/oauth/callback).
 * GuestOnly 아래에 있어서 로그인 쿠키가 생겼으면 세션 확인 뒤 바로 앱으로 이동하고,
 * 이 화면이 보인다는 것은 세션을 확인하지 못했다는 뜻이다.
 */
export default function OAuthCallbackPage() {
  return (
    <AuthLayout>
      <div className={styles.card}>
        <div className={styles.header}>
          <h1 className={styles.title}>소셜 로그인</h1>
        </div>
        <p className={styles.error} role="alert">
          <Icon name="alertCircle" size={16} />
          로그인을 완료하지 못했습니다. 브라우저 쿠키가 차단되지 않았는지 확인한 뒤 다시 시도해주세요.
        </p>
        <p className={styles.footer}>
          <Link to="/login" className={styles.link}>
            로그인 화면으로
          </Link>
        </p>
      </div>
    </AuthLayout>
  );
}
