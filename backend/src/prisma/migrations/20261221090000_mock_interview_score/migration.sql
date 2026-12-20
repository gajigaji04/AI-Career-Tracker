-- 모의 면접 숫자 점수 (P3-6). nullable 컬럼 추가라 기존 데이터에 영향 없음 (기존 기록은 null)
-- AlterTable
ALTER TABLE "MockInterviewSession" ADD COLUMN     "score" INTEGER;

-- AlterTable
ALTER TABLE "MockInterviewTurn" ADD COLUMN     "score" INTEGER;
