-- 지원 내역에 공고 마감일·면접 일시 추가 (캘린더 표시용, 둘 다 선택 입력)
-- nullable 컬럼 추가라 기존 행은 NULL 로 채워지고 데이터 변경은 없다.
-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "deadlineAt" TIMESTAMP(3),
ADD COLUMN     "interviewAt" TIMESTAMP(3);
