-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('low', 'medium', 'high', 'urgent');

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN "description" VARCHAR(2000),
ADD COLUMN "priority" "TaskPriority" NOT NULL DEFAULT 'medium',
ADD COLUMN "archived_at" TIMESTAMP(3),
ADD COLUMN "assignee_id" UUID;

-- AlterTable
ALTER TABLE "activities" ADD COLUMN "task_id" UUID;

-- CreateIndex
CREATE INDEX "tasks_project_id_archived_at_idx" ON "tasks"("project_id", "archived_at");

-- CreateIndex
CREATE INDEX "tasks_assignee_id_idx" ON "tasks"("assignee_id");

-- CreateIndex
CREATE INDEX "activities_task_id_created_at_idx" ON "activities"("task_id", "created_at");

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_assignee_id_fkey" FOREIGN KEY ("assignee_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "activities" ADD CONSTRAINT "activities_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "tasks"("id") ON DELETE SET NULL ON UPDATE CASCADE;