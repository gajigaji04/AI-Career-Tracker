import AuthLayout from "../components/layouts/AuthLayout";
import Icon from "../components/common/Icon";
import styles from "./LegalPage.module.css";

type LegalPageProps = {
  title: string;
  /** 문서 버전 (constants/legal.ts). 가입·재동의 때 이 버전으로 동의가 기록된다 */
  version: string;
  /** 정식 본문 전에 미리 알려 둘 현재 운영 방식 (예: 탈퇴 후 보관 기간) */
  notes?: string[];
};

/**
 * 약관·개인정보처리방침 자리 표시 화면 (D1).
 * 정식 본문은 외부 공개 전에 작성·검토해서 이 자리에 넣는다. 지금은 준비 중 문구만 보여 준다.
 */
export default function LegalPage({ title, version, notes }: LegalPageProps) {
  return (
    <AuthLayout wide>
      <div className={styles.body}>
        <h1 className={styles.title}>{title}</h1>
        <p className={`${styles.version} num`}>버전 {version}</p>
        <p className={styles.notice} role="status">
          <Icon name="info" size={16} />
          정식 {title} 본문은 준비 중입니다. 서비스 공개 전에 작성·검토한 뒤 이 자리에 게시합니다.
        </p>
        {notes && notes.length > 0 && (
          <section aria-label="현재 운영 방식">
            <h2 className={styles.subtitle}>현재 운영 방식</h2>
            <ul className={styles.notes}>
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </AuthLayout>
  );
}
