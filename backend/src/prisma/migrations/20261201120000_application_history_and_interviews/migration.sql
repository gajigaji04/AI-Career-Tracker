-- 지원 내역 단계 변경 기록(ApplicationStatusHistory)과 면접 일정(Interview) 추가
-- 기존 데이터 이관 (컬럼 삭제 전에 실행):
--   1. Application.interviewAt 이 있는 행은 1차 면접(유형 OTHER)으로 옮긴 뒤 컬럼을 삭제한다.
--   2. 기존 지원 내역마다 현재 단계를 첫 기록(fromStatus = NULL)으로 남긴다. 이전 변경 과정은 알 수 없으므로 메모로 표시한다.

-- CreateEnum
CREATE TYPE "InterviewType" AS ENUM ('ONLINE', 'OFFLINE', 'PHONE', 'OTHER');

-- CreateTable
CREATE TABLE "ApplicationStatusHistory" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "fromStatus" "ApplicationStatus",
    "toStatus" "ApplicationStatus" NOT NULL,
    "memo" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApplicationStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Interview" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "round" INTEGER NOT NULL,
    "type" "InterviewType" NOT NULL,
    "scheduledAt" TIMESTAMP(3) NOT NULL,
    "location" TEXT,
    "memo" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Interview_pkey" PRIMARY KEY ("id")
);

-- 데이터 이관 1: 면접 일시 → 1차 면접
INSERT INTO "Interview" ("id", "applicationId", "round", "type", "scheduledAt", "createdAt", "updatedAt")
SELECT gen_random_uuid()::text, "id", 1, 'OTHER', "interviewAt", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Application"
WHERE "interviewAt" IS NOT NULL;

-- 데이터 이관 2: 현재 단계를 첫 기록으로
INSERT INTO "ApplicationStatusHistory" ("id", "applicationId", "fromStatus", "toStatus", "memo", "changedAt")
SELECT gen_random_uuid()::text, "id", NULL, "status", '단계 기록 기능 도입 전 마지막 단계', "updatedAt"
FROM "Application";

-- AlterTable
ALTER TABLE "Application" DROP COLUMN "interviewAt";

-- CreateIndex
CREATE INDEX "ApplicationStatusHistory_applicationId_changedAt_idx" ON "ApplicationStatusHistory"("applicationId", "changedAt");

-- CreateIndex
CREATE INDEX "Interview_applicationId_scheduledAt_idx" ON "Interview"("applicationId", "scheduledAt");

-- CreateIndex
CREATE INDEX "Interview_scheduledAt_idx" ON "Interview"("scheduledAt");

-- AddForeignKey
ALTER TABLE "ApplicationStatusHistory" ADD CONSTRAINT "ApplicationStatusHistory_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Interview" ADD CONSTRAINT "Interview_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE CASCADE ON UPDATE CASCADE;
