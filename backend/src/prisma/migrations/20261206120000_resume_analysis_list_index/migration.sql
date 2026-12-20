-- 이력서 분석 목록 cursor 페이지네이션(createdAt desc → id desc)용 인덱스
-- 기존 (resumeId, createdAt) 인덱스는 새 인덱스의 앞부분과 같아 교체한다. 데이터 변경 없음.

-- DropIndex
DROP INDEX "ResumeAnalysis_resumeId_createdAt_idx";

-- CreateIndex
CREATE INDEX "ResumeAnalysis_resumeId_createdAt_id_idx" ON "ResumeAnalysis"("resumeId", "createdAt", "id");
