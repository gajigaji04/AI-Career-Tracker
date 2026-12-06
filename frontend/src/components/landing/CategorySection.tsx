import styles from "./CategorySection.module.css";

/** 직무 카테고리 (정적 표시). 실제 검색·필터 동작은 Phase 4 에서 연결한다 */
const CATEGORIES = ["백엔드", "프론트엔드", "풀스택", "DevOps·인프라", "데이터 엔지니어", "AI·ML", "기타"];

export default function CategorySection() {
  return (
    <section className={styles.section} aria-labelledby="category-title">
      <div className={styles.inner}>
        <div className={styles.heading}>
          <h2 id="category-title" className={styles.title}>
            직무별로 찾아보기
          </h2>
          <p className={styles.subtitle}>직무별 공고 탐색은 준비 중입니다.</p>
        </div>

        <ul className={styles.list}>
          {CATEGORIES.map((name) => (
            <li key={name} className={styles.item}>
              {name}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
