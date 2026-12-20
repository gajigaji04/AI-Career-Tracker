-- CreateEnum
CREATE TYPE "EmploymentType" AS ENUM ('FULL_TIME', 'CONTRACT', 'INTERN', 'PART_TIME', 'OTHER');

-- CreateEnum
CREATE TYPE "PublicJobSource" AS ENUM ('SAMPLE', 'MANUAL');

-- CreateTable
CREATE TABLE "PublicJobPosting" (
    "id" TEXT NOT NULL,
    "sourceKey" TEXT NOT NULL,
    "source" "PublicJobSource" NOT NULL,
    "sourceName" TEXT,
    "sourceUpdatedAt" TIMESTAMP(3),
    "companyName" TEXT NOT NULL,
    "position" TEXT NOT NULL,
    "url" TEXT,
    "content" TEXT NOT NULL,
    "region" TEXT,
    "employmentType" "EmploymentType",
    "careerMin" INTEGER,
    "careerMax" INTEGER,
    "techStacks" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "deadlineAt" TIMESTAMP(3),
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PublicJobPosting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PublicJobPosting_sourceKey_key" ON "PublicJobPosting"("sourceKey");

-- CreateIndex
CREATE INDEX "PublicJobPosting_isPublished_createdAt_id_idx" ON "PublicJobPosting"("isPublished", "createdAt", "id");

-- CreateIndex
CREATE INDEX "PublicJobPosting_isPublished_deadlineAt_idx" ON "PublicJobPosting"("isPublished", "deadlineAt");

