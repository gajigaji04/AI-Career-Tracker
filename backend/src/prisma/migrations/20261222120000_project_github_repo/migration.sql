-- P5-1 GitHub 저장소 가져오기: 가져온 저장소 ID (직접 만든 프로젝트는 null, 기존 행 변경 없음)
ALTER TABLE "Project" ADD COLUMN     "githubRepoId" TEXT;

-- 같은 사용자가 같은 저장소를 두 번 가져오지 못하게 한다 (기존 행은 모두 null 이라 충돌 없음)
CREATE UNIQUE INDEX "Project_userId_githubRepoId_key" ON "Project"("userId", "githubRepoId");
