import { Link } from "react-router-dom";
import BrandLogo from "../common/BrandLogo";
import styles from "./AuthLayout.module.css";

type AuthLayoutProps = {
  children: React.ReactNode;
  /** 입력 항목이 많은 화면(회원가입)은 카드를 넓게 */
  wide?: boolean;
};

/** 로그인·회원가입·계정 찾기 공용 레이아웃: 상단 로고 + 가운데 카드 한 장 */
export default function AuthLayout({ children, wide = false }: AuthLayoutProps) {
  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <Link to="/">
          <BrandLogo size="lg" />
        </Link>
      </header>

      <main className={styles.main}>
        <div className={`${styles.panel} ${wide ? styles.wide : ""}`}>{children}</div>
      </main>

      <footer className={styles.footer}>개발자 취업 준비를 한곳에서 · CareerHub</footer>
    </div>
  );
}
