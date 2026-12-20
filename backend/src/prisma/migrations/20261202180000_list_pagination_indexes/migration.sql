-- CreateIndex
CREATE INDEX "Application_userId_appliedAt_id_idx" ON "Application"("userId", "appliedAt", "id");

-- CreateIndex
CREATE INDEX "Project_userId_createdAt_id_idx" ON "Project"("userId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "Study_userId_studyDate_id_idx" ON "Study"("userId", "studyDate", "id");

