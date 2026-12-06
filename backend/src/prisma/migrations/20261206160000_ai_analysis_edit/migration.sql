-- B4 JD 기반 AI 결과: 편집본 분리(editedContent·editedAt) + 생성에 쓴 공고 연결(jobPostingId). 기존 행은 null 로 남는다 (데이터 변경 없음).

-- AlterTable
ALTER TABLE "AiAnalysis" ADD COLUMN     "editedAt" TIMESTAMP(3),
ADD COLUMN     "editedContent" TEXT,
ADD COLUMN     "jobPostingId" TEXT;

-- AddForeignKey
ALTER TABLE "AiAnalysis" ADD CONSTRAINT "AiAnalysis_jobPostingId_fkey" FOREIGN KEY ("jobPostingId") REFERENCES "JobPosting"("id") ON DELETE SET NULL ON UPDATE CASCADE;
