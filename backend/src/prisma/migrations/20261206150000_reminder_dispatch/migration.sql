-- B7 리마인더 발송 기록 (opt-in 설정 User.reminderEnabled 기본 false). 데이터 변경 없음.

-- CreateEnum
CREATE TYPE "ReminderKind" AS ENUM ('DEADLINE', 'INTERVIEW');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "reminderEnabled" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "ReminderDispatch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "ReminderKind" NOT NULL,
    "targetId" TEXT NOT NULL,
    "targetAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReminderDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReminderDispatch_userId_kind_targetId_targetAt_key" ON "ReminderDispatch"("userId", "kind", "targetId", "targetAt");

-- AddForeignKey
ALTER TABLE "ReminderDispatch" ADD CONSTRAINT "ReminderDispatch_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
