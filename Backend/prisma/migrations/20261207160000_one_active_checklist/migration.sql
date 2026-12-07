-- A lifecycle runs at most once at a time: one in-progress checklist per
-- employee and type. Partial, so completed and cancelled ones stay as history.
-- Prisma cannot express a partial unique index, so it lives here; the route
-- turns its violation into the same 409 a repeat attempt gets.
CREATE UNIQUE INDEX "employee_checklists_one_active"
  ON "employee_checklists" ("orgId", "userId", "type")
  WHERE "status" = 'in_progress';
