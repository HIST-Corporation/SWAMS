-- Staff record change requests (salary, bank account, document) reviewed by HR
CREATE TABLE "staff_change_requests" (
    "id" TEXT NOT NULL,
    "orgId" TEXT NOT NULL,
    "employeeId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "note" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewNote" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "staff_change_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "staff_change_requests_orgId_status_idx" ON "staff_change_requests"("orgId", "status");
CREATE INDEX "staff_change_requests_employeeId_idx" ON "staff_change_requests"("employeeId");

ALTER TABLE "staff_change_requests" ADD CONSTRAINT "staff_change_requests_orgId_fkey" FOREIGN KEY ("orgId") REFERENCES "orgs"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "staff_change_requests" ADD CONSTRAINT "staff_change_requests_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
