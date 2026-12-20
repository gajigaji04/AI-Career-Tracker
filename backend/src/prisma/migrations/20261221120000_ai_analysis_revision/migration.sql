-- AI 결과 편집 이력 (P3-3). 새 테이블 추가 + 기존 편집본을 첫 이력으로 옮김 (AiAnalysis 컬럼은 그대로)
-- CreateTable
CREATE TABLE "AiAnalysisRevision" (
    "id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "analysisId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiAnalysisRevision_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiAnalysisRevision_analysisId_createdAt_id_idx" ON "AiAnalysisRevision"("analysisId", "createdAt", "id");

-- AddForeignKey
ALTER TABLE "AiAnalysisRevision" ADD CONSTRAINT "AiAnalysisRevision_analysisId_fkey" FOREIGN KEY ("analysisId") REFERENCES "AiAnalysis"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: 이미 편집된 결과는 현재 편집본을 첫 이력으로 남긴다 (시각은 editedAt, 없으면 지금)
INSERT INTO "AiAnalysisRevision" ("id", "content", "analysisId", "createdAt")
SELECT gen_random_uuid()::text, "editedContent", "id", COALESCE("editedAt", CURRENT_TIMESTAMP)
FROM "AiAnalysis"
WHERE "editedContent" IS NOT NULL;
