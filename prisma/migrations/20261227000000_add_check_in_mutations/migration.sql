CREATE TABLE "check_in_mutations" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "request_fingerprint" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "check_in_mutations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "check_in_mutations_item_id_date_created_at_idx"
    ON "check_in_mutations"("item_id", "date", "created_at");

CREATE INDEX "check_in_mutations_created_at_idx"
    ON "check_in_mutations"("created_at");

ALTER TABLE "check_in_mutations"
    ADD CONSTRAINT "check_in_mutations_user_id_fkey"
    FOREIGN KEY ("user_id") REFERENCES "users"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "check_in_mutations"
    ADD CONSTRAINT "check_in_mutations_item_id_fkey"
    FOREIGN KEY ("item_id") REFERENCES "items"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
