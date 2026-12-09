-- Drop redundant indexes already backed by unique constraints
DROP INDEX IF EXISTS "daily_energy_states_user_id_date_idx";
DROP INDEX IF EXISTS "check_ins_item_id_date_idx";

-- Add missing foreign key & query-path indexes
CREATE INDEX IF NOT EXISTS "accounts_user_id_idx" ON "accounts"("user_id");
CREATE INDEX IF NOT EXISTS "sessions_user_id_idx" ON "sessions"("user_id");
CREATE INDEX IF NOT EXISTS "items_user_id_category_id_idx" ON "items"("user_id", "category_id");
CREATE INDEX IF NOT EXISTS "tool_links_item_id_sort_order_idx" ON "tool_links"("item_id", "sort_order");
