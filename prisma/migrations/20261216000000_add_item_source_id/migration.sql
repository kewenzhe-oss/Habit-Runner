-- Stable client identifiers make local migrations and backups retry-safe.
ALTER TABLE "items" ADD COLUMN "source_id" TEXT;

CREATE UNIQUE INDEX "items_user_id_source_id_key"
ON "items"("user_id", "source_id");
