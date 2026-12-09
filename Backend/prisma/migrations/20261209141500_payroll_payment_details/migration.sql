-- Payroll disbursement details: how each person is paid, and how each payslip
-- was paid.

ALTER TABLE "users"
  ADD COLUMN "bankAccount" TEXT,
  ADD COLUMN "paymentMethod" TEXT NOT NULL DEFAULT 'bank_transfer';

ALTER TABLE "payslips"
  ADD COLUMN "paymentMethod" TEXT,
  ADD COLUMN "paymentReference" TEXT;
