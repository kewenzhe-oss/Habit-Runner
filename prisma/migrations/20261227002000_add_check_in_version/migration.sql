ALTER TABLE "check_ins"
    ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;

UPDATE "check_ins"
SET "version" = 1
WHERE "version" < 1;

ALTER TABLE "check_ins"
    ADD CONSTRAINT "check_ins_version_positive_check"
    CHECK ("version" >= 1);
