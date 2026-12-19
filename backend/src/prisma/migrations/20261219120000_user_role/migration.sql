-- 관리자 화면(D3) 접근 권한. 기존 사용자는 모두 USER (DEFAULT 로 채워져 NOT NULL 추가가 안전)
-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'ADMIN');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "role" "UserRole" NOT NULL DEFAULT 'USER';
