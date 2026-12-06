import { Outlet } from "react-router-dom";
import LandingHeader from "../landing/LandingHeader";
import LandingFooter from "../landing/LandingFooter";
import styles from "./PublicLayout.module.css";

/** 로그인 없이 보는 공개 화면(채용 공고 목록·상세)의 틀. 랜딩과 같은 머리글·바닥글을 쓴다 */
export default function PublicLayout() {
  return (
    <div className={styles.layout}>
      <LandingHeader />
      <main className={styles.main}>
        <Outlet />
      </main>
      <LandingFooter />
    </div>
  );
}
