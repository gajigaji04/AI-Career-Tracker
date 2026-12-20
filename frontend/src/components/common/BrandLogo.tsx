import Icon from "./Icon";
import styles from "./BrandLogo.module.css";

type BrandLogoProps = {
  /** sm: 모바일 상단바·푸터, md: 헤더·사이드바, lg: 인증 화면 */
  size?: "sm" | "md" | "lg";
};

const ICON_SIZE = { sm: 13, md: 15, lg: 18 } as const;

/** 서비스 로고 (마크 + 이름). 헤더·사이드바·푸터·인증 화면이 같은 모양을 쓴다 */
export default function BrandLogo({ size = "md" }: BrandLogoProps) {
  return (
    <span className={`${styles.brand} ${styles[size]}`}>
      <span className={styles.mark} aria-hidden="true">
        <Icon name="target" size={ICON_SIZE[size]} strokeWidth={2} />
      </span>
      CareerHub
    </span>
  );
}
