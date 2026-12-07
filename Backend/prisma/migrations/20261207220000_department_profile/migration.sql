-- Department profile: an optional description and the manager who owns it.
ALTER TABLE "departments" ADD COLUMN "description" TEXT,
ADD COLUMN "managerId" TEXT;

ALTER TABLE "departments" ADD CONSTRAINT "departments_managerId_fkey"
  FOREIGN KEY ("managerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
