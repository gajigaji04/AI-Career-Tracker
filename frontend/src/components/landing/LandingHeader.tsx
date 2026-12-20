import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Button from "../common/Button";
import BrandLogo from "../common/BrandLogo";
import Icon from "../common/Icon";
import styles from "./LandingHeader.module.css";

/** 구현된 경로만 둔다 */
const NAV_ITEMS = [
  { to: "/jobs", label: "채용 공고" },
  { to: "/app/applications", label: "지원 관리" },
  { to: "/app/ai", label: "AI 도우미" },
  { to: "/app/mock-interview", label: "모의 면접" },
  { to: "/app/resumes", label: "이력서" },
] as const;

const MOBILE_MENU_ID = "landing-mobile-menu";

export default function LandingHeader() {
  const navigate = useNavigate();
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <Link to="/">
          <BrandLogo size="md" />
        </Link>

        <nav className={styles.nav} aria-label="주요 메뉴">
          {NAV_ITEMS.map((item) => (
            <Link key={item.to} to={item.to} className={styles.navLink}>
              {item.label}
            </Link>
          ))}
        </nav>

        <div className={styles.actions}>
          <Link to="/login" className={styles.loginLink}>
            로그인
          </Link>
          <Button variant="primary" onClick={() => navigate("/register")}>
            무료 시작하기
          </Button>
          <button
            type="button"
            className={styles.menuBtn}
            aria-label={isMenuOpen ? "메뉴 닫기" : "메뉴 열기"}
            aria-expanded={isMenuOpen}
            aria-controls={MOBILE_MENU_ID}
            onClick={() => setIsMenuOpen((open) => !open)}
          >
            <Icon name={isMenuOpen ? "close" : "menu"} size={20} />
          </button>
        </div>
      </div>

      {isMenuOpen && (
        <nav id={MOBILE_MENU_ID} className={styles.mobileNav} aria-label="모바일 메뉴">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={styles.mobileNavLink}
              onClick={() => setIsMenuOpen(false)}
            >
              {item.label}
            </Link>
          ))}
          <Link to="/login" className={styles.mobileNavLink} onClick={() => setIsMenuOpen(false)}>
            로그인
          </Link>
        </nav>
      )}
    </header>
  );
}
