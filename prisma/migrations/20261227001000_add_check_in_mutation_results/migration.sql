ALTER TABLE "check_in_mutations" ADD COLUMN "operation" TEXT;
ALTER TABLE "check_in_mutations" ADD COLUMN "result_json" TEXT;
ALTER TABLE "check_in_mutations" ADD COLUMN "result_updated_at" TIMESTAMP(3);

UPDATE "check_in_mutations"
SET "operation" = 'UPSERT'
WHERE "operation" IS NULL;

ALTER TABLE "check_in_mutations" ALTER COLUMN "operation" SET NOT NULL;

ALTER TABLE "check_in_mutations"
    ADD CONSTRAINT "check_in_mutations_operation_check"
    CHECK ("operation" IN ('UPSERT', 'DELETE'));

ALTER TABLE "check_in_mutations"
    ADD CONSTRAINT "check_in_mutations_result_pair_check"
    CHECK (
        ("result_json" IS NULL AND "result_updated_at" IS NULL)
        OR
        ("result_json" IS NOT NULL AND "result_updated_at" IS NOT NULL)
    );
