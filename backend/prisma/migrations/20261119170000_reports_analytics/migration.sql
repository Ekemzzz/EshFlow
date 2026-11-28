-- CreateIndex
CREATE INDEX "tasks_project_id_completed_at_idx" ON "tasks"("project_id", "completed_at");

-- CreateIndex
CREATE INDEX "tasks_project_id_due_date_idx" ON "tasks"("project_id", "due_date");