-- The org's working week, stored with its shift (Saturday off by default).
ALTER TABLE "shifts" ADD COLUMN "workdays" TEXT NOT NULL DEFAULT 'sun,mon,tue,wed,thu,fri';
