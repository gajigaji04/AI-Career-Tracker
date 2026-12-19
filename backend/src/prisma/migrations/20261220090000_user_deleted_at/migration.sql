-- 회원 탈퇴 30일 유예. 값이 비어도 되는 컬럼과 인덱스 추가라 기존 행은 deletedAt = NULL(정상 계정)로 남고 다른 값은 바뀌지 않는다
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "deletedAt" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "User_deletedAt_idx" ON "User"("deletedAt");
