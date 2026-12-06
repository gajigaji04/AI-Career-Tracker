import type { AiFeature } from "../../api/ai";
import { useAiUsage } from "../../hooks/useAI";
import styles from "./AiUsageNote.module.css";

const FEATURE_LABELS: Record<AiFeature, string> = {
  COVER_LETTER: "자기소개서",
  INTERVIEW_QUESTIONS: "면접 질문",
  JOB_FIT: "공고 적합도",
  RESUME_ANALYSIS: "이력서 분석",
  MOCK_INTERVIEW: "모의 면접",
};

type AiUsageNoteProps = {
  /** 이 화면에서 쓰는 AI 기능 */
  features: AiFeature[];
};

/**
 * 기능별 오늘 남은 AI 사용 횟수. 조회 중이거나 실패하면 아무것도 보여 주지 않는다
 * (사용량 표시가 실패해도 AI 기능 자체는 서버 한도에 따라 동작한다).
 */
export default function AiUsageNote({ features }: AiUsageNoteProps) {
  const usageQuery = useAiUsage();
  const usage = usageQuery.data?.data;
  if (!usage) return null;

  const items = usage.features.filter((item) => features.includes(item.feature));

  return (
    <p className={styles.note}>
      <span>오늘 남은 횟수</span>
      {items.map((item) => (
        <span key={item.feature} className={item.remaining === 0 ? styles.exhausted : styles.item}>
          {FEATURE_LABELS[item.feature]}{" "}
          <strong className="num">{item.remaining}</strong>/{usage.limit}
        </span>
      ))}
      <span className={styles.reset}>매일 0시(한국 시간) 초기화</span>
    </p>
  );
}
