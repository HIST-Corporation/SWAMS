-- No route serves these yet, so the database should not hold them.
ALTER TABLE "users" DROP COLUMN "phone", DROP COLUMN "address";
