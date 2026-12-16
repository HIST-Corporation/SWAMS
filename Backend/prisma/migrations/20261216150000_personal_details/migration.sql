-- Personal details HR edits on the employee profile Personal tab.
ALTER TABLE "users"
    ADD COLUMN "phone" TEXT,
    ADD COLUMN "address" TEXT,
    ADD COLUMN "dateOfBirth" TEXT,
    ADD COLUMN "citizenshipNo" TEXT,
    ADD COLUMN "panNo" TEXT,
    ADD COLUMN "emergencyName" TEXT,
    ADD COLUMN "emergencyPhone" TEXT;
