-- Employee directory facts on the person record
ALTER TABLE "users" ADD COLUMN "employeeNo" TEXT,
ADD COLUMN "employmentType" TEXT NOT NULL DEFAULT 'full_time',
ADD COLUMN "employmentStatus" TEXT NOT NULL DEFAULT 'active',
ADD COLUMN "joinDate" TEXT,
ADD COLUMN "phone" TEXT,
ADD COLUMN "address" TEXT,
ADD COLUMN "managerId" TEXT;

-- Who an employee reports to (self-relation)
CREATE INDEX "users_managerId_idx" ON "users"("managerId");
ALTER TABLE "users" ADD CONSTRAINT "users_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Onboarding / offboarding register
CREATE TABLE "employee_checklists" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "startDate" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "employee_checklists_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "employee_checklist_items" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "owner" TEXT NOT NULL,
    "dueDate" TEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "doneAt" TEXT,
    "doneBy" TEXT,

    CONSTRAINT "employee_checklist_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "employee_checklists_orgId_type_status_idx" ON "employee_checklists"("orgId", "type", "status");
CREATE INDEX "employee_checklists_userId_idx" ON "employee_checklists"("userId");
CREATE UNIQUE INDEX "employee_checklist_items_checklistId_key_key" ON "employee_checklist_items"("checklistId", "key");

ALTER TABLE "employee_checklists" ADD CONSTRAINT "employee_checklists_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "orgs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "employee_checklists" ADD CONSTRAINT "employee_checklists_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "employee_checklist_items" ADD CONSTRAINT "employee_checklist_items_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "employee_checklists"("id") ON DELETE CASCADE ON UPDATE CASCADE;
