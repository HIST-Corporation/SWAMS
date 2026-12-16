-- Optional file bytes for staff document requests and employee documents
ALTER TABLE "staff_change_requests"
    ADD COLUMN "fileName" TEXT,
    ADD COLUMN "fileMime" TEXT,
    ADD COLUMN "fileSize" INTEGER,
    ADD COLUMN "fileData" BYTEA;

ALTER TABLE "employee_documents"
    ADD COLUMN "fileName" TEXT,
    ADD COLUMN "fileMime" TEXT,
    ADD COLUMN "fileSize" INTEGER,
    ADD COLUMN "fileData" BYTEA;
