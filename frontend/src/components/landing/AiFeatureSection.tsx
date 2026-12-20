import Button from "../common/Button";
import Icon from "../common/Icon";
import type { IconName } from "../common/Icon";
import { useNavigate } from "react-router-dom";
import styles from "./AiFeatureSection.module.css";

/** 실제로 제공 중인 AI 기능만 설명한다 (추천 기능은 Phase 6) */
const AI_FEATURES: { icon: IconName; title: string; description: string }[] = [
  {
    icon: "fileText",
    title: "자기소개서 초안",
    description: "지원 회사·포지션과 학습·프로젝트 기록으로 초안을 씁니다. 연결된 공고 본문이 있으면 함께 반영합니다.",
  },
  {
    icon: "message",
    title: "예상 면접 질문",
    description: "지원 정보와 공고 본문을 바탕으로 예상 질문과 모범 답변을 만듭니다.",
  },
  {
    icon: "target",
    title: "모의 면접",
    description: "AI 면접관이 질문하고, 답변마다 피드백과 다음 질문을 줍니다. 한 번에 최대 5문항입니다.",
  },
  {
    icon: "chart",
    title: "공고 적합도 분석",
    description: "공고 요구사항과 내 정보를 비교해 충족한 항목과 부족한 항목을 보여 줍니다.",
  },
  {
    icon: "clipboard",
    title: "이력서 분석",
    description: "PDF·DOCX 이력서를 읽고 총평, 강점, 보완할 점을 정리합니다.",
  },
];

export default function AiFeatureSection() {
  const navigate = useNavigate();

  return (
    <section className={styles.section} aria-labelledby="ai-feature-title">
      <div className={styles.inner}>
        <div className={styles.heading}>
          <h2 id="ai-feature-title" className={styles.title}>
            AI로 취업 준비하기
          </h2>
          <p className={styles.subtitle}>계정을 만들면 지원 기록을 바탕으로 AI 기능을 바로 쓸 수 있습니다.</p>
        </div>

        <ul className={styles.grid}>
          {AI_FEATURES.map((feature) => (
            <li key={feature.title} className={styles.card}>
              <span className={styles.icon} aria-hidden="true">
                <Icon name={feature.icon} size={20} />
              </span>
              <h3 className={styles.cardTitle}>{feature.title}</h3>
              <p className={styles.cardDesc}>{feature.description}</p>
            </li>
          ))}
        </ul>

        <div className={styles.footer}>
          <p className={styles.note}>
            AI 기능은 로그인 후 사용할 수 있고, 기능별 하루 사용 횟수 제한이 있습니다.
          </p>
          <Button variant="primary" onClick={() => navigate("/register")}>
            무료로 시작하기
          </Button>
        </div>
      </div>
    </section>
  );
}
